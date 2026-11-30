const DIRECTORY = 0x10;
const COM_NAME = /^[A-Z0-9!#$%&'()@^_{}~-]{1,8}\.COM$/;
const DOS_DEVICE = /^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])$/;

export function dosComName(filename) {
  const stem = filename.replace(/\.com$/i, '').toUpperCase().replace(/[^A-Z0-9_]/g, '_').slice(0, 8) || 'PROGRAM';
  return (stem === 'COMMAND' || DOS_DEVICE.test(stem) ? stem + '_' : stem) + '.COM';
}

export class Floppy {
  constructor(buffer) {
    if (buffer.byteLength !== 1474560) throw new Error('Expected a bootable 1.44 MB FAT12 image.');
    this.bytes = new Uint8Array(buffer);
    this.view = new DataView(buffer);
    this.sectorSize = this.view.getUint16(11, true);
    this.clusterSize = this.sectorSize * this.bytes[13];
    this.fatStart = this.view.getUint16(14, true) * this.sectorSize;
    this.fatCount = this.bytes[16];
    this.fatSize = this.view.getUint16(22, true) * this.sectorSize;
    this.rootSize = this.view.getUint16(17, true) * 32;
    this.rootStart = this.fatStart + this.fatCount * this.fatSize;
    this.dataStart = this.rootStart + Math.ceil(this.rootSize / this.sectorSize) * this.sectorSize;
    this.clusterCount = Math.floor((buffer.byteLength - this.dataStart) / this.clusterSize);
    if (this.view.getUint16(510, true) !== 0xaa55 ||
        this.sectorSize !== 512 || !this.fatSize || !this.fatCount || !this.rootSize ||
        !(this.clusterCount > 0 && this.clusterCount < 4085) ||
        Math.ceil((this.clusterCount + 2) * 1.5) > this.fatSize) {
      throw new Error('Expected a bootable 1.44 MB FAT12 image.');
    }
  }

  fat(cluster, value) {
    const index = Math.floor(cluster * 1.5);
    const odd = cluster % 2;
    if (value === undefined) {
      const pair = this.view.getUint16(this.fatStart + index, true);
      return odd ? pair >> 4 : pair & 0xfff;
    }
    for (let copy = 0; copy < this.fatCount; copy++) {
      const offset = this.fatStart + copy * this.fatSize + index;
      const pair = this.view.getUint16(offset, true);
      this.view.setUint16(offset, odd ? (pair & 0xf) | (value << 4) : (pair & 0xf000) | value, true);
    }
  }

  clusterOffset(cluster) {
    return this.dataStart + (cluster - 2) * this.clusterSize;
  }

  *chain(cluster) {
    const seen = new Set();
    while (cluster < 0xff8) {
      if (cluster < 2 || cluster >= this.clusterCount + 2 || seen.has(cluster)) {
        throw new Error('Invalid FAT12 cluster chain.');
      }
      seen.add(cluster);
      yield cluster;
      cluster = this.fat(cluster);
    }
  }

  *directoryOffsets(cluster) {
    if (cluster === 0) {
      for (let index = 0; index < this.rootSize; index += 32) yield this.rootStart + index;
      return;
    }
    for (const part of this.chain(cluster)) {
      const start = this.clusterOffset(part);
      for (let index = 0; index < this.clusterSize; index += 32) yield start + index;
    }
  }

  list(cluster = 0) {
    const entries = [];
    for (const offset of this.directoryOffsets(cluster)) {
      const first = this.bytes[offset];
      const attributes = this.bytes[offset + 11];
      if (!first) break;
      if (first === 0xe5 || attributes & 0x08) continue;
      const stem = String.fromCharCode(...this.bytes.subarray(offset, offset + 8)).trimEnd();
      const extension = String.fromCharCode(...this.bytes.subarray(offset + 8, offset + 11)).trimEnd();
      if (stem === '.' || stem === '..') continue;
      entries.push({
        offset,
        name: extension ? stem + '.' + extension : stem,
        directory: Boolean(attributes & DIRECTORY),
        cluster: this.view.getUint16(offset + 26, true),
        size: this.view.getUint32(offset + 28, true),
      });
    }
    return entries;
  }

  read(entry) {
    if (entry.directory || entry.size > this.bytes.length) throw new Error('Invalid file entry.');
    const data = new Uint8Array(entry.size);
    let written = 0;
    if (!entry.size) return data;
    for (const cluster of this.chain(entry.cluster)) {
      const start = this.clusterOffset(cluster);
      const length = Math.min(data.length - written, this.clusterSize);
      data.set(this.bytes.subarray(start, start + length), written);
      written += length;
      if (written === data.length) return data;
    }
    throw new Error('Incomplete FAT12 file.');
  }

  addCom(name, data, { replace = false } = {}) {
    name = name.toUpperCase();
    if (!COM_NAME.test(name) || DOS_DEVICE.test(name.slice(0, -4))) {
      throw new Error('Use a DOS 8.3 file name, for example HELLO.COM.');
    }
    if (!data.length || data.length > 0xff00) throw new Error('A DOS COM file must contain 1 to 65,280 bytes.');
    const existing = this.list().find(entry => entry.name.toUpperCase() === name);
    if (existing && (!replace || existing.directory || name === 'COMMAND.COM')) {
      throw new Error(name + ' already exists on the floppy.');
    }
    const offsets = [...this.directoryOffsets(0)];
    const offset = existing?.offset ?? offsets.find(index => !this.bytes[index]) ??
      offsets.find(index => this.bytes[index] === 0xe5);
    if (offset === undefined) throw new Error('The floppy root directory is full.');
    const count = Math.ceil(data.length / this.clusterSize);
    const previous = existing?.cluster ? [...this.chain(existing.cluster)] : [];
    const clusters = previous.slice(0, count);
    for (let cluster = 2; cluster < this.clusterCount + 2 && clusters.length < count; cluster++) {
      if (this.fat(cluster) === 0) clusters.push(cluster);
    }
    if (clusters.length !== count) throw new Error('There is not enough space on the floppy.');

    for (const cluster of previous.slice(count)) this.fat(cluster, 0);
    for (const [index, cluster] of clusters.entries()) {
      const start = this.clusterOffset(cluster);
      this.bytes.fill(0, start, start + this.clusterSize);
      this.bytes.set(data.subarray(index * this.clusterSize, (index + 1) * this.clusterSize), start);
      this.fat(cluster, clusters[index + 1] ?? 0xfff);
    }
    if (!this.bytes[offset] && offset + 32 < this.rootStart + this.rootSize) this.bytes[offset + 32] = 0;
    this.bytes.fill(0, offset, offset + 32);
    this.bytes.set(new TextEncoder().encode(name.slice(0, -4).padEnd(8) + 'COM'), offset);
    this.bytes[offset + 11] = 0x20;
    this.view.setUint16(offset + 24, 33, true); // 1980-01-01
    this.view.setUint16(offset + 26, clusters[0], true);
    this.view.setUint32(offset + 28, data.length, true);
    return name;
  }
}

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { dosComName, Floppy } from './floppy.js';

function originalImage() {
  return Uint8Array.from(readFileSync(new URL('../GASPARDOSDISK', import.meta.url)));
}

test('inserting a multi-cluster COM preserves the boot sector and existing files', () => {
  const original = originalImage();
  const floppy = new Floppy(original.slice().buffer);
  const system = floppy.list().find(entry => entry.name === 'IO.SYS');
  const systemBytes = floppy.read(system);
  const program = Uint8Array.from({ length: 1500 }, (_, index) => (index * 13) % 256);

  assert.equal(floppy.addCom('hello.com', program), 'HELLO.COM');
  const entry = floppy.list().find(file => file.name === 'HELLO.COM');
  assert.deepEqual(floppy.read(entry), program);
  assert.deepEqual(floppy.bytes.subarray(0, floppy.sectorSize), original.subarray(0, floppy.sectorSize));
  assert.deepEqual(floppy.read(system), systemBytes);
  assert.deepEqual(
    floppy.bytes.subarray(floppy.fatStart, floppy.fatStart + floppy.fatSize),
    floppy.bytes.subarray(floppy.fatStart + floppy.fatSize, floppy.rootStart),
  );
});

test('rejects a duplicate or invalid COM name without modifying the image', () => {
  const original = originalImage();
  const floppy = new Floppy(original.slice().buffer);
  const program = Uint8Array.of(0xcd, 0x20);
  assert.throws(() => floppy.addCom('command.com', program), /already exists/);
  assert.throws(() => floppy.addCom('../hello.com', program), /DOS 8\.3/);
  assert.deepEqual(floppy.bytes, original);
});

test('truncates the build name and overwrites the same DOS entry without leaking clusters', () => {
  const floppy = new Floppy(originalImage().buffer);
  const name = dosComName('long-example.com');
  assert.equal(name, 'LONG_EXA.COM');
  assert.equal(dosComName('command.com'), 'COMMAND_.COM');
  floppy.addCom(name, new Uint8Array(1500));
  const original = floppy.list().find(entry => entry.name === name);
  const originalClusters = [...floppy.chain(original.cluster)];
  const program = Uint8Array.of(0xcd, 0x20);

  floppy.addCom(name, program, { replace: true });

  const matches = floppy.list().filter(entry => entry.name === name);
  assert.equal(matches.length, 1);
  assert.equal(matches[0].cluster, original.cluster);
  assert.deepEqual(floppy.read(matches[0]), program);
  for (const cluster of originalClusters.slice(1)) assert.equal(floppy.fat(cluster), 0);
});

export const formats = {
  omf:   { label: 'OMF',     flag: '-omf',   extension: 'obj', bits: 32 },
  coff:  { label: 'COFF 32', flag: '-coff',  extension: 'obj', bits: 32 },
  win64: { label: 'COFF 64', flag: '-win64', extension: 'obj', bits: 64 },
  elf:   { label: 'ELF 32',  flag: '-elf',   extension: 'o',   bits: 32 },
  elf64: { label: 'ELF 64',  flag: '-elf64', extension: 'o',   bits: 64 },
  com:   { label: 'DOS COM', flag: '-bin',   extension: 'com', bits: 16 },
};

export function isSourcePath(path) {
  return typeof path === 'string' && /\.(asm|inc)$/i.test(path) &&
    path.split('/').every(part => part && part !== '.' && part !== '..' && !/[\\:\x00-\x1f\x7f]/.test(part));
}

export function example(bits) {
  return bits === 64
    ? ['; x86-64 function that returns 42', '.code', 'public answer', 'answer proc',
       '    mov eax, 42', '    ret', 'answer endp', 'end', ''].join('\n')
    : ['; x86 function that returns 42', '.386', '.model flat', '.code', 'public answer',
       'answer proc', '    mov eax, 42', '    ret', 'answer endp', 'end', ''].join('\n');
}

export async function compile(createModule, { source, name, path, format, includes = [] }) {
  const { flag, extension } = formats[format];
  const stem = name.replace(/\.[^.]*$/, '').replace(/[^a-zA-Z0-9_.-]/g, '_').replace(/^[.-]+/, '').slice(0, 100) || 'source';
  if (path !== undefined && !isSourcePath(path)) throw new Error('Invalid ASM source path.');
  const input = path ? path.split('/').at(-1) : stem + '.asm';
  const output = stem + '.' + extension;
  const diagnostics = [];
  const print = line => {
    if (diagnostics.length < 1000) diagnostics.push(line);
  };
  const module = await createModule({ print, printErr: print, noInitialRun: true });
  module.FS.mkdir('/project');
  for (const file of [...includes, { name: path ?? input, source }]) {
    if (!isSourcePath(file.name)) throw new Error('Invalid include file name: ' + file.name);
    const parts = file.name.split('/');
    let directory = '/project';
    for (const part of parts.slice(0, -1)) {
      directory += '/' + part;
      if (!module.FS.analyzePath(directory).exists) module.FS.mkdir(directory);
    }
    module.FS.writeFile('/project/' + file.name, file.source);
  }
  module.FS.chdir('/project/' + (path?.split('/').slice(0, -1).join('/') ?? ''));
  const destination = '/project/' + output;
  const status = module.callMain([flag, '-nologo', '-I/project', '-Fo' + destination, './' + input]);
  const bytes = status === 0 && module.FS.analyzePath(destination).exists
    ? module.FS.readFile(destination)
    : null;
  return { diagnostics, output, bytes };
}

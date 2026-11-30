import assert from 'node:assert/strict';
import test from 'node:test';
import { compile, example, formats } from './compiler.js';
import createModule from './public/wasm/jwasm.mjs';

const signatures = {
  omf: [0x80],
  coff: [0x4c, 0x01],
  win64: [0x64, 0x86],
  elf: [0x7f, 0x45, 0x4c, 0x46, 1],
  elf64: [0x7f, 0x45, 0x4c, 0x46, 2],
};

for (const [format, { bits, extension }] of Object.entries(formats)) {
  if (format === 'com') continue;
  test('génère un véritable objet ' + format, async () => {
    const result = await compile(createModule, { source: example(bits), name: 'exemple.asm', format });
    assert.ok(result.bytes, result.diagnostics.join('\n'));
    assert.equal(result.output, 'exemple.' + extension);
    assert.deepEqual([...result.bytes.slice(0, signatures[format].length)], signatures[format]);
    assert.notEqual(Buffer.from(result.bytes).indexOf(Buffer.from([0xb8, 42, 0, 0, 0, 0xc3])), -1);
  });
}

test('assembles a DOS COM with a relative include and an edited dependency', async () => {
  const result = await compile(createModule, {
    source: 'include ../shared/value.inc\ncode segment\norg 100h\nstart: mov ax, VALUE\nint 20h\ncode ends\nend start\n',
    path: 'src/HELLO.ASM',
    name: 'HELLO.ASM',
    format: 'com',
    includes: [{ name: 'shared/value.inc', source: 'VALUE EQU 42\n' }],
  });
  assert.ok(result.bytes, result.diagnostics.join('\n'));
  assert.equal(result.output, 'HELLO.com');
  assert.deepEqual([...result.bytes], [0xb8, 42, 0, 0xcd, 0x20]);
});

test('assemble un fichier qui inclut un autre onglet', async () => {
  const result = await compile(createModule, {
    source: example(32).replace('.code', 'include values.inc\n.code').replace('eax, 42', 'eax, VALUE'),
    name: 'main.asm',
    format: 'coff',
    includes: [{ name: 'values.inc', source: 'VALUE EQU 73\n' }],
  });
  assert.ok(result.bytes, result.diagnostics.join('\n'));
  assert.notEqual(Buffer.from(result.bytes).indexOf(Buffer.from([0xb8, 73, 0, 0, 0, 0xc3])), -1);
});

test('signale les erreurs ASM sans produire de fichier objet', async () => {
  const exitCode = process.exitCode;
  try {
    const result = await compile(createModule, {
      source: '.386\n.model flat\n.code\ninstruction_inconnue eax\nend\n',
      name: 'erreur.asm',
      format: 'coff',
    });
    assert.equal(result.bytes, null);
    assert.match(result.diagnostics.join('\n'), /erreur\.asm\(4\).*Error/);
  } finally {
    // The Emscripten Node runtime also sets the host exit code on ASM errors.
    process.exitCode = exitCode;
  }
});

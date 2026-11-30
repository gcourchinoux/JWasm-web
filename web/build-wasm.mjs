import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const sources = readdirSync(root).filter(name => /^[a-z0-9_]+\.c$/i.test(name) && name !== 'trmem.c');
mkdirSync(new URL('./public/wasm/', import.meta.url), { recursive: true });

const windows = process.platform === 'win32';
const args = [
  '-O2', '-std=gnu11', '-D__UNIX__', '-DNDEBUG', '-IH',
  ...sources,
  '-sMODULARIZE=1', '-sEXPORT_ES6=1',
  '-sENVIRONMENT=worker,node',
  '-sEXPORTED_RUNTIME_METHODS=FS,callMain',
  '-sINVOKE_RUN=0', '-sALLOW_MEMORY_GROWTH=1', '-sSTACK_SIZE=1048576',
  '-o', 'web/public/wasm/jwasm.mjs',
];
// Windows runs the SDK's batch wrapper through cmd. The arguments are fixed
// except for source basenames, which are restricted to shell-safe characters.
const result = windows
  ? spawnSync(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', 'emcc.bat ' + args.join(' ')], {
      cwd: root, stdio: 'inherit', windowsVerbatimArguments: true,
    })
  : spawnSync('emcc', args, { cwd: root, stdio: 'inherit' });

if (result.status !== 0) {
  console.error(result.error?.message || 'Échec de la compilation WebAssembly.');
  process.exit(result.status || 1);
}
copyFileSync(new URL('../License.txt', import.meta.url), new URL('./public/License.txt', import.meta.url));
copyFileSync(new URL('./node_modules/monaco-editor/LICENSE', import.meta.url), new URL('./public/Monaco-License.txt', import.meta.url));
copyFileSync(new URL('./node_modules/monaco-editor/ThirdPartyNotices.txt', import.meta.url), new URL('./public/Monaco-ThirdPartyNotices.txt', import.meta.url));

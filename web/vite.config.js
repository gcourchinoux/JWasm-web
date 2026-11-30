import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const instructions = ['instruct.h', 'instr64.h', 'instravx.h'];
const vocabulary = '\0jwasm-vocabulary';
const pcAssets = new Map([
  ['GASPARDOSDISK.img', new URL('../GASPARDOSDISK', import.meta.url)],
  ['v86/v86.wasm', new URL('./node_modules/v86/build/v86.wasm', import.meta.url)],
  ['v86/v86-fallback.wasm', new URL('./node_modules/v86/build/v86-fallback.wasm', import.meta.url)],
  ['v86/LICENSE', new URL('./node_modules/v86/LICENSE', import.meta.url)],
]);

function readVocabulary() {
  const groups = { instructions: [], directives: [], registers: [], types: [], operators: [], keywords: [] };
  const categories = {
    RWT_REG: 'registers', RWT_STYPE: 'types', RWT_UNARY_OP: 'operators',
    RWT_BINARY_OP: 'operators', RWT_RES_ID: 'keywords',
  };
  for (const filename of [...instructions, 'directve.h', 'special.h']) {
    const file = fileURLToPath(new URL('../H/' + filename, import.meta.url));
    this.addWatchFile(file);
    const source = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, '');
    if (instructions.includes(filename)) {
      const macros = new Map();
      const entries = source.replace(/^#define (\w+)\(([^)]*)\)[^\S\r\n]*\\\r?\n((?:[^\n]*\\\r?\n)*[^\n]*)/gm,
        (_, name, parameters, body) => {
          macros.set(name, {
            parameters: parameters.split(',').map(value => value.trim()),
            words: [...body.matchAll(/^\s*ins\s*\([^,]+,\s*([^,]+),/gm)].map(match => match[1]),
          });
          return '';
        });
      for (const [, word] of entries.matchAll(/^\s*(?:insx?|avxins)\s*\([^,]+,\s*(\w+)\s*,/gm)) {
        groups.instructions.push(word);
      }
      for (const [name, { parameters, words }] of macros) {
        for (const [, args] of entries.matchAll(new RegExp('^\\s*' + name + '\\s*\\(([^)]*)\\)', 'gm'))) {
          const values = args.split(',').map(value => value.trim());
          for (const word of words) {
            groups.instructions.push(word.trim().split(/\s*##\s*/)
              .map(part => values[parameters.indexOf(part)] ?? part).join(''));
          }
        }
      }
    } else {
      for (const [, word, kind] of source.matchAll(/^\s*res\s*\([^,]+,\s*([^,\s]+)\s*,\s*(\w+)/gm)) {
        groups[filename === 'directve.h' ? 'directives' : categories[kind]].push(word);
      }
    }
  }
  return 'export default ' + JSON.stringify(Object.fromEntries(
    Object.entries(groups).map(([key, words]) => [key, [...new Set(words.map(word => word.toLowerCase()))]]),
  ));
}

export default {
  base: './',
  plugins: [{
    name: 'jwasm-vocabulary',
    resolveId(id) {
      if (id === 'virtual:jwasm-vocabulary') return vocabulary;
    },
    load(id) {
      if (id === vocabulary) return readVocabulary.call(this);
    },
  }, {
    name: 'virtual-pc-assets',
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const name = request.url.split('?', 1)[0].slice(1);
        const source = pcAssets.get(name);
        if (!source || !['GET', 'HEAD'].includes(request.method)) return next();
        try {
          const bytes = readFileSync(source);
          response.setHeader('Content-Type', name.endsWith('.wasm') ? 'application/wasm' : 'application/octet-stream');
          response.setHeader('Content-Length', bytes.length);
          response.end(bytes);
        } catch (error) {
          next(error);
        }
      });
    },
    generateBundle() {
      for (const [fileName, source] of pcAssets) {
        this.addWatchFile(fileURLToPath(source));
        this.emitFile({ type: 'asset', fileName, source: readFileSync(source) });
      }
    },
  }],
};

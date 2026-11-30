import { editor, languages, KeyCode, KeyMod } from 'monaco-editor/editor/editor.api.js';
import './node_modules/monaco-editor/esm/vs/base/browser/ui/codicons/codicon/codicon.css';
import 'monaco-editor/editor/contrib/comment/browser/comment.js';
import 'monaco-editor/editor/contrib/contextmenu/browser/contextmenu.js';
import 'monaco-editor/editor/contrib/find/browser/findController.js';
import 'monaco-editor/editor/contrib/folding/browser/folding.js';
import 'monaco-editor/editor/contrib/linesOperations/browser/linesOperations.js';
import 'monaco-editor/editor/contrib/multicursor/browser/multicursor.js';
import 'monaco-editor/editor/standalone/browser/quickAccess/standaloneCommandsQuickAccess.js';
import 'monaco-editor/editor/standalone/browser/quickAccess/standaloneGotoLineQuickAccess.js';
import EditorWorker from 'monaco-editor/editor/editor.worker.js?worker';
import { masmConfiguration, masmTokens } from './masm.js';
import { Uri } from 'monaco-editor/editor/editor.api.js';

globalThis.MonacoEnvironment = { getWorker: () => new EditorWorker() };

languages.register({ id: 'masm', extensions: ['.asm', '.inc'] });
languages.setLanguageConfiguration('masm', masmConfiguration);
languages.setMonarchTokensProvider('masm', masmTokens);

editor.defineTheme('jwasm-dark', {
  base: 'vs-dark',
  inherit: true,
  rules: [
    { token: 'variable.predefined', foreground: '9DDBFF' },
    { token: 'keyword.instruction', foreground: 'E1C0FF' },
    { token: 'keyword.directive', foreground: 'FFCB91' },
    { token: 'type.identifier', foreground: '83DFC6' },
  ],
  colors: {
    'editor.background': '#1b202a',
    'editorGutter.background': '#1b202a',
    'editor.lineHighlightBackground': '#252c3a',
  },
});

export function createModel(name, source, language = 'masm') {
  return editor.createModel(source, language, Uri.from({ scheme: 'jwasm', path: '/' + name }));
}

export function createEditor(container, assemble) {
  const instance = editor.create(container, {
    model: null,
    theme: 'jwasm-dark',
    ariaLabel: 'ASM source code',
    automaticLayout: true,
    fontFamily: "'Cascadia Code', Consolas, monospace",
    fontSize: 15,
    tabSize: 4,
    insertSpaces: true,
    detectIndentation: false,
    padding: { top: 10 },
  });
  instance.addAction({
    id: 'jwasm.assemble',
    label: 'JWasm: Assemble',
    keybindings: [KeyMod.CtrlCmd | KeyCode.Enter],
    run: assemble,
  });
  return instance;
}

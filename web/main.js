import { createEditor, createModel } from './editor.js';
import { example, formats, isSourcePath } from './compiler.js';
import './style.css';
import { setupVirtualPc } from './virtual-pc.js';
import { loadRepositoryFile, repositoryIncludes, setupGitHub } from './github.js';
import { createExplorer } from './explorer.js';

const byId = id => document.getElementById(id);
const diagnostics = byId('diagnostics');
const downloads = byId('downloads');
const status = byId('status');
const build = byId('build');
const outputPanel = byId('output');
const toggleOutput = byId('toggle-output');
const outputShortcut = byId('output-shortcut');
const templateDialog = byId('template-dialog');
const menus = [...document.querySelectorAll('.menubar details')];
const objectUrls = [];
const editor = createEditor(byId('editor'), assemble);
const files = [];
const localFolders = new Set();
let selectedFolder = '';
let remoteSelection = 0;
let activeFile;
let latestCom;
let nextFileId = 0;
let selectedLocalItem;

function selectLocalItem(path, folder) {
  selectedFolder = folder ? path : path.split('/').slice(0, -1).join('/');
  selectedLocalItem = path ? { path, folder } : undefined;
  explorer.selectFolder(selectedFolder);
  byId('explorer-rename').disabled = !selectedLocalItem;
  byId('explorer-remove').disabled = !selectedLocalItem;
  for (const [id, label] of [['explorer-new-file', 'New file'], ['explorer-new-folder', 'New folder']]) {
    byId(id).title = label + ' in ' + (selectedFolder || 'Local files');
  }
}

const explorer = createExplorer(byId('explorer-tree'), {
  openLocal(path) {
    remoteSelection++;
    selectLocalItem(path, false);
    selectFile(files.find(file => !file.origin && file.path === path));
    editor.focus();
  },
  async openRemote(repository, path) {
    const selection = ++remoteSelection;
    const existing = findRemoteFile(repository, path);
    if (existing) {
      openRemoteFile(repository, path);
      return;
    }
    status.textContent = 'Loading ' + path + '…';
    try {
      const source = await loadRepositoryFile(repository, path);
      if (selection === remoteSelection) openRemoteFile(repository, path, source);
    } catch (error) {
      if (selection === remoteSelection) status.textContent = error.message;
    }
  },
  selectFolder(path) {
    selectLocalItem(path, true);
  },
});

function renderExplorer(revealFolder) {
  explorer.render(files.filter(file => !file.origin).map(file => file.path), [...localFolders], revealFolder);
}

function selectFile(file) {
  if (activeFile === file) return;
  if (activeFile) {
    activeFile.view = editor.saveViewState();
    activeFile.tab.setAttribute('aria-selected', 'false');
    activeFile.tab.tabIndex = -1;
  }
  activeFile = file;
  explorer.select(file?.origin?.repository, file?.path);
  byId('download-source').disabled = !file;
  if (!file) {
    editor.setModel(null);
    byId('editor-panel').removeAttribute('aria-labelledby');
    byId('editor-language').textContent = '';
    return;
  }
  byId('editor-language').textContent = isSourcePath(file.path) ? 'MASM' : 'Plain text';
  editor.setModel(file.model);
  if (file.view) editor.restoreViewState(file.view);
  file.tab.setAttribute('aria-selected', 'true');
  file.tab.tabIndex = 0;
  byId('editor-panel').setAttribute('aria-labelledby', file.tab.id);
  file.tab.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  const { lineNumber, column } = editor.getPosition();
  byId('cursor').textContent = 'Ln ' + lineNumber + ', Col ' + column;
}

function addFile(path, source = '', origin) {
  const name = path.split('/').at(-1);
  const tab = document.createElement('button');
  tab.type = 'button';
  tab.id = 'source-file-' + nextFileId++;
  tab.setAttribute('role', 'tab');
  tab.setAttribute('aria-controls', 'editor-panel');
  tab.textContent = name;
  tab.title = origin ? origin.repository.id + '/' + path : path;
  const modelName = origin ? origin.repository.id + '/' + origin.repository.revision + '/' + path : 'local/' + tab.id + '/' + path;
  const file = { name, path, origin, model: createModel(modelName, source, isSourcePath(path) ? 'masm' : 'plaintext'), tab };
  tab.addEventListener('click', () => {
    remoteSelection++;
    selectLocalItem(file.origin ? '' : file.path, Boolean(file.origin));
    selectFile(file);
  });
  byId('files').append(tab);
  files.push(file);
  selectFile(file);
  if (!origin) renderExplorer(path.split('/').slice(0, -1).join('/'));
}

addFile('example.asm', example(32));

byId('files').addEventListener('keydown', event => {
  const index = files.indexOf(activeFile);
  const target = {
    ArrowLeft: (index + files.length - 1) % files.length,
    ArrowRight: (index + 1) % files.length,
    Home: 0,
    End: files.length - 1,
  }[event.key];
  if (!Number.isInteger(target)) return;
  event.preventDefault();
  files[target]?.tab.click();
  files[target]?.tab.focus();
});

const fileDialog = byId('file-dialog');
const fileName = byId('file-name');
const fileError = byId('file-error');
let createFolder = false;
let creationParent = '';
let renameTarget;
function openCreate(folder, target) {
  remoteSelection++;
  createFolder = folder;
  renameTarget = target;
  creationParent = target ? target.path.split('/').slice(0, -1).join('/') : selectedFolder;
  byId('file-title').textContent = (target ? 'Rename ' : 'New ') + (folder ? 'folder' : 'file');
  byId('file-submit').textContent = target ? 'Rename' : folder ? 'Create folder' : 'Create file';
  byId('file-location').textContent = 'Local files' + (creationParent ? '/' + creationParent : '');
  fileName.placeholder = folder ? 'folder' : 'source.asm';
  fileName.value = target?.path.split('/').at(-1) ?? '';
  fileError.hidden = true;
  fileDialog.showModal();
}

byId('add-file').addEventListener('click', () => openCreate(false));
byId('explorer-new-file').addEventListener('click', () => openCreate(false));
byId('explorer-new-folder').addEventListener('click', () => openCreate(true));
byId('explorer-rename').addEventListener('click', () => openCreate(selectedLocalItem.folder, selectedLocalItem));
byId('explorer-remove').addEventListener('click', () => {
  const target = selectedLocalItem;
  if (!target || !window.confirm('Delete ' + target.path + (target.folder ? ' and its contents?' : '?'))) return;
  remoteSelection++;
  const belongs = path => path === target.path || target.folder && path.startsWith(target.path + '/');
  const removed = files.filter(file => !file.origin && belongs(file.path));
  const previous = activeFile;
  for (const file of removed) files.splice(files.indexOf(file), 1);
  if (removed.includes(previous)) selectFile(files.at(-1));
  for (const file of removed) {
    file.tab.remove();
    file.model.dispose();
  }
  for (const path of localFolders) if (belongs(path)) localFolders.delete(path);
  selectLocalItem(target.path.split('/').slice(0, -1).join('/'), true);
  renderExplorer();
  status.textContent = 'Deleted ' + target.path + '.';
});
byId('new-file').addEventListener('click', event => {
  closeMenu(event.currentTarget);
  openCreate(false);
});
byId('cancel-file').addEventListener('click', () => fileDialog.close());
byId('create-file').addEventListener('submit', event => {
  event.preventDefault();
  const typedName = fileName.value.trim();
  const name = createFolder || typedName.includes('.') ? typedName : typedName + '.asm';
  const path = creationParent ? creationParent + '/' + name : name;
  const occupied = [...localFolders, ...files.filter(file => !file.origin).map(file => file.path)];
  if (createFolder && !/^[a-z0-9_][a-z0-9_.-]*$/i.test(name)) {
    fileError.textContent = 'Use letters, numbers, underscores, dots or hyphens in the folder name.';
  } else if (!createFolder && (!/^[a-z0-9_][a-z0-9_.-]*\.(?:asm|inc)$/i.test(name) || name.length > 100)) {
    fileError.textContent = 'Enter a file name ending in .asm or .inc.';
  } else if (occupied.some(existing => existing !== renameTarget?.path && existing.toLowerCase() === path.toLowerCase())) {
    fileError.textContent = 'This name is already in use here.';
  } else {
    fileDialog.close();
    if (renameTarget) {
      const oldPath = renameTarget.path;
      const belongs = entry => entry === oldPath || renameTarget.folder && entry.startsWith(oldPath + '/');
      for (const folder of [...localFolders].filter(belongs)) {
        localFolders.delete(folder);
        localFolders.add(path + folder.slice(oldPath.length));
      }
      for (const file of files.filter(file => !file.origin && belongs(file.path))) {
        file.path = path + file.path.slice(oldPath.length);
        file.name = file.path.split('/').at(-1);
        file.tab.textContent = file.name;
        file.tab.title = file.path;
      }
      explorer.select(activeFile?.origin?.repository, activeFile?.path);
      selectLocalItem(path, renameTarget.folder);
      renderExplorer(selectedFolder);
    } else if (createFolder) {
      localFolders.add(path);
      selectLocalItem(path, true);
      renderExplorer(selectedFolder);
    } else {
      addFile(path);
      selectLocalItem(path, false);
      editor.focus();
    }
    return;
  }
  fileError.hidden = false;
  fileName.focus();
});

byId('download-source').addEventListener('click', event => {
  closeMenu(event.currentTarget);
  if (!activeFile) return;
  const url = URL.createObjectURL(new Blob([editor.getValue()], { type: 'text/plain;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = activeFile.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
editor.onDidChangeCursorPosition(({ position }) => {
  byId('cursor').textContent = 'Ln ' + position.lineNumber + ', Col ' + position.column;
});
for (const menu of menus) {
  menu.addEventListener('toggle', () => {
    if (menu.open) for (const other of menus) if (other !== menu) other.open = false;
  });
}
document.addEventListener('click', event => {
  for (const menu of menus) {
    if (!menu.contains(event.target)) menu.open = false;
  }
});
document.querySelector('.menubar').addEventListener('keydown', event => {
  if (event.key !== 'Escape') return;
  const active = event.target.closest('details[open]');
  if (!active) return;
  active.open = false;
  active.querySelector('summary').focus();
});

function closeMenu(element) {
  const menu = element.closest('details');
  menu.open = false;
  menu.querySelector('summary').focus();
}

setupVirtualPc(closeMenu, () => latestCom);
function findRemoteFile(repository, path) {
  return files.find(file => file.origin?.repository === repository && file.path === path);
}

function openRemoteFile(repository, path, source) {
  selectLocalItem('', true);
  const existing = findRemoteFile(repository, path);
  if (existing) selectFile(existing);
  else addFile(path, source, { repository });
  if (repository.id.toLowerCase() === 'gcourchinoux/gaspardpop-' && /^(?:PMTERM|PWTERM64)\.ASM$/i.test(path)) {
    for (const checkbox of byId('formats').querySelectorAll('input')) checkbox.checked = checkbox.value === 'com';
  }
  status.textContent = 'Opened ' + path + ' from ' + repository.id + '.';
  editor.focus();
}

setupGitHub(closeMenu, (...args) => {
  remoteSelection++;
  openRemoteFile(...args);
}, repository => {
  explorer.addRepository(repository);
  renderExplorer();
});

for (const button of document.querySelectorAll('[data-command]')) {
  button.addEventListener('click', () => {
    closeMenu(button);
    editor.focus();
    editor.trigger('menubar', button.dataset.command);
  });
}

function showOutput(visible) {
  outputPanel.hidden = !visible;
  for (const control of [toggleOutput, outputShortcut]) {
    control.setAttribute('aria-expanded', String(visible));
    control.textContent = visible ? 'Hide Output' : 'Show Output';
  }
}

toggleOutput.addEventListener('click', () => {
  closeMenu(toggleOutput);
  showOutput(outputPanel.hidden);
});
outputShortcut.addEventListener('click', () => showOutput(outputPanel.hidden));
byId('close-output').addEventListener('click', () => {
  showOutput(false);
  outputShortcut.focus();
});

for (const [id, format] of Object.entries(formats)) {
  const checkbox = document.createElement('input');
  checkbox.type = 'checkbox';
  checkbox.value = id;
  checkbox.checked = id === 'coff';
  const label = document.createElement('label');
  label.append(checkbox, format.label);
  byId('formats').append(label);
}

function loadSource(source, name) {
  const stem = name.replace(/\.[^.]*$/, '').replace(/[^a-z0-9_.-]/gi, '_').replace(/^[.-]+/, '').slice(0, 86) || 'source';
  const extension = /\.inc$/i.test(name) ? '.inc' : '.asm';
  let candidate = stem + extension;
  const occupied = [...localFolders, ...files.filter(file => !file.origin).map(file => file.path)];
  for (let suffix = 2; occupied.some(path => path.toLowerCase() === candidate.toLowerCase()); suffix++) {
    candidate = stem + '-' + suffix + extension;
  }
  addFile(candidate, source);
  editor.focus();
}

for (const button of document.querySelectorAll('[data-template]')) {
  button.addEventListener('click', () => {
    closeMenu(button);
    const bits = Number(button.dataset.template);
    loadSource(example(bits), bits === 64 ? 'example64.asm' : 'example.asm');
    for (const checkbox of byId('formats').querySelectorAll('input')) {
      checkbox.checked = checkbox.value === (bits === 64 ? 'win64' : 'coff');
    }
    status.textContent = 'Template loaded.';
  });
}

let templateRequest;
byId('open-template').addEventListener('click', event => {
  closeMenu(event.currentTarget);
  byId('import-status').textContent = '';
  templateDialog.showModal();
});
byId('cancel-import').addEventListener('click', () => templateDialog.close());
templateDialog.addEventListener('close', () => {
  if (!templateDialog.open) templateRequest?.abort();
});

byId('import').addEventListener('submit', async event => {
  event.preventDefault();
  const load = byId('load');
  const message = byId('import-status');
  const request = new AbortController();
  templateRequest = request;
  load.disabled = true;
  message.textContent = 'Loading…';
  try {
    const url = new URL(byId('url').value);
    if (!['https:', 'http:'].includes(url.protocol)) throw new Error('Enter an HTTP or HTTPS URL.');
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(15000)]);
    const response = await fetch(url, { credentials: 'omit', signal });
    if (!response.ok) throw new Error('The server returned HTTP ' + response.status + '.');
    if (response.headers.get('content-type')?.includes('text/html')) {
      throw new Error('Use the raw URL of an ASM file.');
    }
    const source = await response.text();
    if (!templateDialog.open || request.signal.aborted) return;
    const name = decodeURIComponent(url.pathname.split('/').pop() || 'source.asm').split(/[\\/]/).pop() || 'source.asm';
    templateDialog.close();
    loadSource(source, name);
    status.textContent = 'Template loaded.';
  } catch (error) {
    if (request.signal.aborted) return;
    message.textContent = error instanceof TypeError
      ? 'Could not load the template. Check the raw URL and the server’s CORS settings.'
      : error.message;
  } finally {
    templateRequest = undefined;
    load.disabled = false;
  }
});

function runCompiler(input) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./compiler-worker.js', import.meta.url), { type: 'module' });
    const stop = () => {
      clearTimeout(timer);
      worker.terminate();
    };
    const timer = setTimeout(() => {
      stop();
      reject(new Error('Assembly timed out.'));
    }, 30000);
    worker.onmessage = ({ data }) => {
      stop();
      if (data.error) reject(new Error(data.error));
      else resolve(data);
    };
    worker.onerror = event => {
      stop();
      reject(new Error(event.message || 'The assembly worker failed.'));
    };
    worker.postMessage({ ...input, moduleUrl: new URL('./wasm/jwasm.mjs', document.baseURI).href });
  });
}

async function assemble() {
  if (build.disabled || !activeFile) return;
  const selected = [...byId('formats').querySelectorAll('input:checked')].map(input => input.value);
  if (!selected.length) {
    status.textContent = 'Select at least one object format.';
    byId('build-menu').open = true;
    return;
  }
  const source = editor.getValue();
  const { name, path, origin } = activeFile;
  if (!/\.asm$/i.test(name)) {
    status.textContent = 'Select an ASM file to assemble. INC files can be included.';
    return;
  }
  const relatedFiles = files.filter(file => file !== activeFile &&
    file.origin?.repository === origin?.repository && isSourcePath(file.path));
  const edits = relatedFiles.map(file => [file.path, file.model.getValue()]);
  build.disabled = true;
  showOutput(true);
  downloads.replaceChildren();
  byId('download-count').hidden = true;
  byId('empty-downloads').hidden = false;
  byId('empty-downloads').textContent = 'Assembly in progress…';
  for (const url of objectUrls.splice(0)) URL.revokeObjectURL(url);
  diagnostics.textContent = name + '\n';
  let generated = 0;
  try {
    status.textContent = 'Preparing build…';
    const includes = origin
      ? await repositoryIncludes(origin.repository, path, source, edits)
      : edits.map(([name, source]) => ({ name, source }));
    for (const format of selected) {
      const { label } = formats[format];
      status.textContent = 'Assembling ' + label + '…';
      try {
        const { bytes, output, diagnostics: lines } = await runCompiler({ source, name, path, format, includes });
        diagnostics.textContent += '[' + label + '] ' + (lines.join('\n') || (bytes ? 'Assembly succeeded.' : 'No object file generated.')) + '\n';
        if (!bytes) continue;
        if (format === 'com') latestCom = { name: output, bytes };
        const url = URL.createObjectURL(new Blob([bytes], { type: 'application/octet-stream' }));
        objectUrls.push(url);
        const link = document.createElement('a');
        link.href = url;
        link.download = output.replace(/\.(obj|o)$/, '-' + format + '.$1');
        link.textContent = link.download;
        link.addEventListener('click', () => closeMenu(link));
        const item = document.createElement('li');
        item.append(link);
        downloads.append(item);
        generated++;
      } catch (error) {
        diagnostics.textContent += '[' + label + '] ' + error.message + '\n';
      }
    }
  } catch (error) {
    diagnostics.textContent += error.message + '\n';
  } finally {
    build.disabled = false;
    byId('download-count').hidden = generated === 0;
    byId('download-count').textContent = '(' + generated + ')';
    byId('empty-downloads').hidden = generated > 0;
    byId('empty-downloads').textContent = 'No object files generated.';
    status.textContent = generated + '/' + selected.length + ' object files generated';
  }
}

build.addEventListener('click', () => {
  closeMenu(build);
  assemble();
});

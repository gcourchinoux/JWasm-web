import { isSourcePath } from './compiler.js';

const gaspardPop = 'https://github.com/gcourchinoux/GaspardPOP-';
const maxSourceSize = 1024 * 1024;

function repositoryId(value) {
  const match = /^https:\/\/github\.com\/([\w-]+)\/([\w.-]+?)\/?$/i.exec(value.trim());
  const name = match?.[2].replace(/\.git$/i, '');
  if (!name || name === '.' || name === '..') {
    throw new Error('Enter a public repository URL such as https://github.com/owner/repo.');
  }
  return match[1] + '/' + name;
}

async function request(url, signal) {
  const response = await fetch(url, {
    credentials: 'omit',
    signal: AbortSignal.any([AbortSignal.timeout(15000), ...(signal ? [signal] : [])]),
  });
  if (response.status === 429 || response.headers.get('x-ratelimit-remaining') === '0' && !response.ok) {
    throw new Error('GitHub’s public API limit was reached. Try again later.');
  }
  if (response.status === 404) throw new Error('GitHub could not find this public repository or file.');
  if (!response.ok) throw new Error('GitHub returned HTTP ' + response.status + '.');
  return response;
}

export async function openRepository(value, signal) {
  const id = repositoryId(value);
  const api = 'https://api.github.com/repos/' + id;
  const commit = await (await request(api + '/commits/HEAD', signal)).json();
  const tree = await (await request(api + '/git/trees/' + commit.commit.tree.sha + '?recursive=1', signal)).json();
  const entries = tree.tree.filter(item => item.type === 'blob');
  const paths = entries
    .filter(item => item.mode !== '120000' && isSourcePath(item.path) && item.size <= maxSourceSize)
    .map(item => item.path)
    .sort((a, b) => a.split('/').length - b.split('/').length || a.localeCompare(b));
  return { id, revision: commit.sha, entries, paths: new Set(paths), truncated: tree.truncated, sources: new Map() };
}

export function isEditableRepositoryFile(file) {
  return file.mode !== '120000' && file.size <= maxSourceSize &&
    (isSourcePath(file.path) || /(?:\.(?:md|txt|c|h|json|ini|cfg|def|rc|bat|ya?ml|toml|js|css|html|xml|py|sh|gitignore)|(?:^|\/)(?:readme|license|makefile))$/i.test(file.path));
}

export function repositoryFileUrl(repository, path) {
  return 'https://github.com/' + repository.id + '/blob/' + repository.revision + '/' +
    path.split('/').map(encodeURIComponent).join('/');
}

export async function loadRepositoryFile(repository, path, signal) {
  if (repository.sources.has(path)) return repository.sources.get(path);
  const address = path.split('/').map(encodeURIComponent).join('/');
  const url = 'https://raw.githubusercontent.com/' + repository.id + '/' + repository.revision + '/' + address;
  const source = await (await request(url, signal)).text();
  repository.sources.set(path, source);
  return source;
}

function includePaths(source) {
  return [...source.matchAll(/^\s*include[ \t]+(?:"([^"\r\n]+)"|'([^'\r\n]+)'|<([^>\r\n]+)>|([^;\s]+))/gim)]
    .map(match => (match[1] ?? match[2] ?? match[3] ?? match[4]).replaceAll('\\', '/'));
}

function resolveInclude(repository, parent, include) {
  if (include.startsWith('/')) return;
  for (const base of [parent.split('/').slice(0, -1), []]) {
    const parts = [...base];
    let valid = true;
    for (const part of include.split('/')) {
      if (part === '..' && !parts.length) { valid = false; break; }
      if (part === '..') parts.pop();
      else if (part && part !== '.') parts.push(part);
    }
    const path = parts.join('/');
    if (valid && repository.paths.has(path)) return path;
  }
}

export async function repositoryIncludes(repository, path, source, edits) {
  const found = new Map(edits);
  const visited = new Set([path]);
  const pending = [{ path, source }];
  for (const current of pending) {
    for (const include of includePaths(current.source)) {
      const target = resolveInclude(repository, current.path, include);
      if (!target || visited.has(target)) continue;
      visited.add(target);
      if (visited.size > 128) throw new Error('This source references more than 127 repository files.');
      const text = found.get(target) ?? await loadRepositoryFile(repository, target);
      found.set(target, text);
      pending.push({ path: target, source: text });
    }
  }
  found.delete(path);
  return [...found].map(([name, source]) => ({ name, source }));
}

export function setupGitHub(closeMenu, openFile, showRepository) {
  const byId = id => document.getElementById(id);
  const dialog = byId('github-dialog');
  const url = byId('github-url');
  const filter = byId('github-filter');
  const list = byId('github-files');
  const message = byId('github-status');
  const submit = byId('github-load');
  const showExplorer = byId('github-show-explorer');
  const repositories = new Map();
  let repository;
  let controller;

  function render() {
    const query = filter.value.trim().toLowerCase();
    const matches = [...repository.paths].filter(path => path.toLowerCase().includes(query));
    const rows = matches.slice(0, 300).map(path => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = path;
      button.dataset.path = path;
      const row = document.createElement('li');
      row.append(button);
      return row;
    });
    list.replaceChildren(...rows);
    message.textContent = (matches.length ? matches.length + ' ASM/INC files.' : 'No matching ASM/INC files.') +
      (matches.length > rows.length ? ' Refine the search to find more files.' : '') +
      (repository.truncated ? ' GitHub returned a partial repository listing.' : '');
  }

  async function loadRepository() {
    controller?.abort();
    const request = new AbortController();
    controller = request;
    submit.disabled = true;
    showExplorer.hidden = true;
    filter.disabled = true;
    filter.value = '';
    list.replaceChildren();
    message.textContent = 'Loading repository…';
    try {
      const id = repositoryId(url.value).toLowerCase();
      const loaded = repositories.get(id) ?? await openRepository(url.value, request.signal);
      if (request.signal.aborted) return;
      repository = loaded;
      repositories.set(id, loaded);
      showRepository(loaded);
      showExplorer.hidden = false;
      filter.disabled = false;
      render();
    } catch (error) {
      if (!request.signal.aborted) message.textContent = error.message;
    } finally {
      if (controller === request) submit.disabled = false;
    }
  }

  for (const [id, value] of [['github-gaspardpop', gaspardPop], ['github-custom', '']]) {
    byId(id).addEventListener('click', event => {
      closeMenu(event.currentTarget);
      url.value = value;
      list.replaceChildren();
      message.textContent = '';
      filter.value = '';
      filter.disabled = true;
      submit.disabled = false;
      showExplorer.hidden = true;
      dialog.showModal();
      if (value) loadRepository();
    });
  }
  byId('github-close').addEventListener('click', () => dialog.close());
  showExplorer.addEventListener('click', () => {
    const summary = [...document.querySelectorAll('#explorer-tree > details > summary')]
      .find(item => item.textContent === repository.id);
    if (summary) summary.parentElement.open = true;
    dialog.close();
    summary?.focus();
  });
  dialog.addEventListener('close', () => {
    if (!dialog.open) controller?.abort();
  });
  byId('github-form').addEventListener('submit', event => {
    event.preventDefault();
    loadRepository();
  });
  filter.addEventListener('input', render);
  list.addEventListener('click', async event => {
    const button = event.target.closest('button[data-path]');
    if (!button) return;
    const request = controller;
    const selected = repository;
    const path = button.dataset.path;
    button.disabled = true;
    try {
      const source = await loadRepositoryFile(selected, path, request.signal);
      if (request.signal.aborted || !dialog.open) return;
      dialog.close();
      openFile(selected, path, source);
    } catch (error) {
      if (!request.signal.aborted) message.textContent = error.message;
    } finally {
      button.disabled = false;
    }
  });
}

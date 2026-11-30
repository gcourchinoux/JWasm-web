import { isEditableRepositoryFile, repositoryFileUrl } from './github.js';

export function createExplorer(container, { openLocal, openRemote, selectFolder }) {
  const repositories = new Map();
  const expanded = new Map();
  let active;
  let selectedFolder = '';

  function treeFor(entries) {
    const root = { folders: new Map(), files: [] };
    for (const entry of entries) {
      const parts = entry.path.split('/');
      const name = parts.pop();
      if (entry.folder) parts.push(name);
      let node = root;
      for (const part of parts) {
        if (!node.folders.has(part)) node.folders.set(part, { folders: new Map(), files: [] });
        node = node.folders.get(part);
      }
      if (!entry.folder) node.files.push({ name, entry });
    }
    return root;
  }

  function isActive(repository, path) {
    return active?.repository === repository && active?.path === path;
  }

  function branch(name, path, node, repository) {
    const details = document.createElement('details');
    const label = document.createElement('summary');
    label.textContent = name;
    label.title = path || name;
    if (!repository) {
      label.dataset.localFolder = path;
      if (path === selectedFolder) label.classList.add('selected-folder');
      label.addEventListener('click', () => selectFolder(path));
    }
    details.append(label);
    const key = (repository?.id ?? 'local') + ':' + path;
    details.dataset.branch = key;
    details.open = expanded.get(key) ?? !path;

    function renderChildren() {
      if (!details.open || details.childElementCount > 1) return;
      const group = document.createElement('div');
      group.className = 'explorer-children';
      const folders = [...node.folders].sort(([a], [b]) => a.localeCompare(b));
      const files = [...node.files].sort((a, b) => a.name.localeCompare(b.name));
      for (const [child, folder] of folders) {
        group.append(branch(child, path ? path + '/' + child : child, folder, repository));
      }
      for (const { name, entry } of files) {
        const editable = !repository || isEditableRepositoryFile(entry);
        const item = document.createElement(editable ? 'button' : 'a');
        item.textContent = name;
        item.title = entry.path;
        item.className = 'explorer-file';
        if (editable) {
          item.type = 'button';
          item.dataset.repository = repository?.id ?? '';
          item.dataset.path = entry.path;
          if (isActive(repository, entry.path)) item.setAttribute('aria-current', 'true');
          item.addEventListener('click', () => {
            if (repository) openRemote(repository, entry.path);
            else openLocal(entry.path);
          });
        } else {
          item.href = repositoryFileUrl(repository, entry.path);
          item.target = '_blank';
          item.rel = 'noopener noreferrer';
          item.title = entry.path + ' (GitHub)';
        }
        group.append(item);
      }
      details.append(group);
    }

    details.addEventListener('toggle', renderChildren);
    renderChildren();
    return details;
  }

  function render(files, folders, revealFolder) {
    for (const details of container.querySelectorAll('details[data-branch]')) {
      expanded.set(details.dataset.branch, details.open);
    }
    if (revealFolder !== undefined) {
      expanded.set('local:', true);
      let prefix = '';
      for (const part of revealFolder.split('/').filter(Boolean)) {
        prefix = prefix ? prefix + '/' + part : part;
        expanded.set('local:' + prefix, true);
      }
    }
    const local = treeFor([
      ...files.map(path => ({ path })),
      ...folders.map(path => ({ path, folder: true })),
    ]);
    container.replaceChildren(branch('Local files', '', local));
    for (const { repository, tree } of repositories.values()) {
      container.append(branch(repository.id, '', tree, repository));
    }
  }

  return {
    render,
    addRepository(repository) {
      repositories.set(repository.id.toLowerCase(), { repository, tree: treeFor(repository.entries) });
    },
    selectFolder(path) {
      selectedFolder = path;
      for (const label of container.querySelectorAll('[data-local-folder]')) {
        label.classList.toggle('selected-folder', label.dataset.localFolder === path);
      }
    },
    select(repository, path) {
      active = { repository, path };
      for (const item of container.querySelectorAll('button[data-path]')) {
        if (item.dataset.repository === (repository?.id ?? '') && item.dataset.path === path) {
          item.setAttribute('aria-current', 'true');
        } else {
          item.removeAttribute('aria-current');
        }
      }
    },
  };
}

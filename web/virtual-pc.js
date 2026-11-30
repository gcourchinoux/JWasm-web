import { dosComName, Floppy } from './floppy.js';

const byId = id => document.getElementById(id);

async function fetchBuffer(url, options) {
  const response = await fetch(url, options);
  if (!response.ok) throw new Error('Could not load ' + url + ' (HTTP ' + response.status + ').');
  return response.arrayBuffer();
}

function download(name, bytes) {
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/octet-stream' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function setupVirtualPc(closeMenu, getLatestCom) {
  const explorer = byId('floppy-dialog');
  const pc = byId('pc-dialog');
  const explorerStatus = byId('floppy-status');
  const pcStatus = byId('pc-status');
  const pcProgram = byId('pc-program');
  const settings = byId('pc-settings');
  const start = byId('start-pc');
  const stop = byId('stop-pc');
  const closePc = byId('close-pc');
  const display = byId('pc-display');
  const screen = byId('screen_container');
  const path = [];
  let floppyRequest;
  let emulator;
  let changingPower = false;

  function loadFloppy() {
    floppyRequest ??= fetchBuffer(new URL('./GASPARDOSDISK.img', document.baseURI), { cache: 'no-cache' })
      .then(buffer => new Floppy(buffer))
      .catch(error => {
        floppyRequest = undefined;
        throw error;
      });
    return floppyRequest;
  }

  loadFloppy().catch(error => { byId('status').textContent = error.message; });

  function render(floppy) {
    const directory = path.at(-1);
    byId('floppy-path').textContent = 'A:\\' + path.map(entry => entry.name).join('\\');
    byId('floppy-up').disabled = !directory;
    byId('add-com').disabled = Boolean(directory);
    const entries = floppy.list(directory?.cluster ?? 0)
      .sort((a, b) => Number(b.directory) - Number(a.directory) || a.name.localeCompare(b.name));
    const rows = entries.map(entry => {
      const row = document.createElement('tr');
      const name = document.createElement('button');
      name.type = 'button';
      name.title = entry.directory ? 'Open folder' : 'Download file';
      name.textContent = entry.name;
      name.addEventListener('click', () => {
        try {
          if (entry.directory) {
            path.push(entry);
            try { render(floppy); } catch (error) { path.pop(); throw error; }
          } else {
            download(entry.name, floppy.read(entry));
          }
          explorerStatus.textContent = '';
        } catch (error) {
          explorerStatus.textContent = error.message;
        }
      });
      row.insertCell().append(name);
      row.insertCell().textContent = entry.directory ? 'Folder' : 'File';
      row.insertCell().textContent = entry.directory ? '—' : entry.size.toLocaleString() + ' B';
      return row;
    });
    byId('floppy-entries').replaceChildren(...rows);
  }

  byId('open-floppy').addEventListener('click', async event => {
    closeMenu(event.currentTarget);
    explorer.showModal();
    explorerStatus.textContent = 'Loading floppy…';
    try {
      render(await loadFloppy());
      explorerStatus.textContent = '';
    } catch (error) {
      explorerStatus.textContent = error.message;
    }
  });

  byId('close-floppy').addEventListener('click', () => explorer.close());
  byId('floppy-up').addEventListener('click', async () => {
    path.pop();
    render(await loadFloppy());
    explorerStatus.textContent = '';
  });
  const picker = byId('com-picker');
  byId('add-com').addEventListener('click', () => picker.click());
  picker.addEventListener('change', async () => {
    const [file] = picker.files;
    picker.value = '';
    if (!file) return;
    try {
      if (file.size > 0xff00) throw new Error('A DOS COM file must fit in 65,280 bytes.');
      const floppy = await loadFloppy();
      const name = floppy.addCom(file.name, new Uint8Array(await file.arrayBuffer()));
      render(floppy);
      explorerStatus.textContent = name + ' was added to A:\\.';
    } catch (error) {
      explorerStatus.textContent = error.message;
    }
  });
  byId('download-floppy').addEventListener('click', async event => {
    closeMenu(event.currentTarget);
    try {
      download('GASPARDOSDISK.img', (await loadFloppy()).bytes);
    } catch (error) {
      byId('status').textContent = error.message;
    }
  });

  function updateControls() {
    start.disabled = changingPower || Boolean(emulator);
    settings.disabled = start.disabled;
    stop.disabled = changingPower || !emulator;
    closePc.disabled = changingPower;
  }

  async function powerOff() {
    if (changingPower || !emulator) return;
    changingPower = true;
    updateControls();
    try {
      await emulator.destroy();
      pcStatus.textContent = 'Powered off.';
    } finally {
      emulator = undefined;
      changingPower = false;
      display.hidden = true;
      updateControls();
    }
  }

  byId('open-pc').addEventListener('click', event => {
    closeMenu(event.currentTarget);
    pcProgram.hidden = true;
    pc.showModal();
  });
  byId('pc-form').addEventListener('submit', async event => {
    event.preventDefault();
    if (changingPower || emulator) return;
    const config = new FormData(event.currentTarget);
    const program = getLatestCom();
    changingPower = true;
    updateControls();
    pcStatus.textContent = 'Starting v86…';
    pcProgram.hidden = true;
    try {
      const [floppy, { boot }] = await Promise.all([loadFloppy(), import('./v86-pc.js')]);
      const name = program && floppy.addCom(dosComName(program.name), program.bytes, { replace: true });
      display.hidden = false;
      emulator = await boot(screen, floppy.bytes.buffer.slice(0), config);
      pcStatus.textContent = 'Running from a floppy copy.';
      if (name) {
        pcProgram.querySelector('code').textContent = 'A:\\' + name;
        pcProgram.hidden = false;
      }
      screen.focus();
    } catch (error) {
      pcStatus.textContent = error.message;
      display.hidden = true;
    } finally {
      changingPower = false;
      updateControls();
    }
  });
  stop.addEventListener('click', () => powerOff().catch(error => { pcStatus.textContent = error.message; }));
  closePc.addEventListener('click', async () => {
    try {
      await powerOff();
      pc.close();
    } catch (error) {
      pcStatus.textContent = error.message;
    }
  });
  pc.addEventListener('cancel', event => {
    if (emulator || changingPower) event.preventDefault();
  });
}

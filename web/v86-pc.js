import { V86 } from 'v86';

export async function boot(screen, floppy, config) {
  const base = new URL('./v86/', document.baseURI);
  const machine = new V86({
    wasm_path: new URL('v86.wasm', base).href,
    bios: { url: new URL('seabios.bin', base).href },
    vga_bios: { url: new URL('vgabios.bin', base).href },
    fda: { buffer: floppy },
    screen_container: screen,
    memory_size: Number(config.get('ram')) * 2 ** 20,
    vga_memory_size: Number(config.get('vram')) * 2 ** 20,
    cpuid_level: Number(config.get('cpu')) || undefined,
    disable_jit: !config.has('jit'),
    disable_keyboard: !config.has('keyboard'),
    disable_mouse: !config.has('mouse'),
    disable_speaker: !config.has('speaker'),
    uart1: config.has('serial'),
  });
  try {
    await new Promise((resolve, reject) => {
      const done = error => {
        clearTimeout(timer);
        machine.remove_listener('emulator-ready', ready);
        machine.remove_listener('download-error', failed);
        if (error) reject(error);
        else resolve();
      };
      const ready = () => done();
      const failed = ({ file_name }) => done(new Error('Could not load ' + file_name + '.'));
      const timer = setTimeout(() => done(new Error('v86 startup timed out.')), 30000);
      machine.add_listener('emulator-ready', ready);
      machine.add_listener('download-error', failed);
    });
    await machine.run();
    return machine;
  } catch (error) {
    await machine.destroy().catch(() => {});
    throw error;
  }
}

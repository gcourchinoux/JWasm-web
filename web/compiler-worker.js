import { compile } from './compiler.js';

self.onmessage = async ({ data }) => {
  try {
    const { default: createModule } = await import(/* @vite-ignore */ data.moduleUrl);
    const result = await compile(createModule, data);
    self.postMessage(result, result.bytes ? [result.bytes.buffer] : []);
  } catch (error) {
    self.postMessage({ error: error.message });
  }
};

// Keep both the expected cells and the UI out of the compute worker.
import init, { carve } from './pkg/carve.js';

async function start() {
  const begin = performance.now();
  // Vite resolves wasm-bindgen's default new URL relative to this worker.
  const { memory } = await init();
  const footprint = () => memory.buffer.byteLength;
  self.onmessage = ({ data: { id, bytes } }) => {
    try {
      const before = performance.now();
      // wasm-bindgen returns an owned Uint8Array. Transfer its backing store to the host.
      const result = carve(bytes);
      const computeMs = performance.now() - before;
      self.postMessage({ id, result, computeMs, memoryBytes: footprint() }, [result.buffer]);
    } catch (error) {
      self.postMessage({ failure: String(error) });
    }
  };
  self.postMessage({ id: 0, initMs: performance.now() - begin, memoryBytes: footprint() });
}
start().catch(error => self.postMessage({ failure: String(error) }));

import { CarveWorker, loadCases } from './runtime.js';

const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', {fatal: true});

// Object key order is immaterial. View order and numeric cell tuple order must match.
function equal(a, b) {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  if (Array.isArray(a)) {
    return Array.isArray(b) && a.length === b.length && a.every((v, i) => equal(v, b[i]));
  }
  const keys = Object.keys(a);
  return !Array.isArray(b) && keys.length === Object.keys(b).length &&
    keys.every(k => Object.hasOwn(b, k) && equal(a[k], b[k]));
}

export async function startLab() {
  const cases = await loadCases();
  if (!cases.length || !cases.every(c => c.input && c.expected)) {
    throw new Error('Missing native reference results');
  }
  const start = performance.now();
  const worker = new CarveWorker();
  let closed = false;
  let nextId = 0;
  const pending = new Map();
  function close(message = 'Worker closed') {
    if (closed) return;
    closed = true;
    worker.terminate();
    for (const {reject, timer} of pending.values()) {
      clearTimeout(timer);
      reject(new Error(message));
    }
    pending.clear();
  }
  function waitFor(id) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => close('WASM worker timed out'), 15000);
      pending.set(id, {resolve, reject, timer});
    });
  }
  worker.onerror = event => close(event.message || 'Failed to start WASM worker');
  worker.onmessageerror = () => close('Invalid worker response');
  worker.onmessage = ({data}) => {
    if (data.failure) return close(data.failure);
    const job = pending.get(data.id);
    if (!job) return close('Unexpected worker response');
    clearTimeout(job.timer);
    pending.delete(data.id);
    job.resolve(data);
  };
  const ready = await waitFor(0);
  const coldMs = performance.now() - start;

  async function execute(input) {
    if (closed) throw new Error('Worker closed');
    const bytes = encoder.encode(JSON.stringify(input));
    if (bytes.byteLength > 256 * 1024) throw new RangeError('request exceeds 256 KiB');
    const inputBytes = bytes.byteLength;
    const id = ++nextId;
    const reply = waitFor(id);
    const sentAt = performance.now();
    worker.postMessage({id, bytes}, [bytes.buffer]);
    const {result, computeMs, memoryBytes} = await reply;
    const roundTripMs = performance.now() - sentAt;
    return {actual: JSON.parse(decoder.decode(result)), computeMs, memoryBytes,
      roundTripMs, inputBytes, outputBytes: result.byteLength};
  }
  async function run(index) {
    const { input, expected } = cases[index];
    const result = await execute(input);
    return { ...result, match: equal(result.actual, expected) };
  }
  const lab = { cases, run, close, coldMs, initMs: ready.initMs, initialBytes: ready.memoryBytes };
  if (new URLSearchParams(location.search).has('qa')) window.carveQA = {...lab, execute};
  return lab;
}

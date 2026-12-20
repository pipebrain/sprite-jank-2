// file:// build. The JavaScript, WASM, native cases and notices travel together.
export { default as CarveWorker } from './worker.js?worker&inline';
import cases from './public/reference.json';
import notices from './public/NOTICES.txt?raw';

export function loadCases() {
  const link = document.querySelector('footer a');
  link.href = URL.createObjectURL(new Blob([notices], {type: 'text/plain;charset=utf-8'}));
  link.download = 'NOTICES.txt';
  return cases;
}

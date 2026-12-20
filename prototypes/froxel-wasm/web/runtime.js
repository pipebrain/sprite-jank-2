export { default as CarveWorker } from './worker.js?worker';

export async function loadCases() {
  const response = await fetch('./reference.json');
  if (!response.ok) throw new Error('Could not load native reference cases');
  return response.json();
}

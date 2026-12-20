import { fileURLToPath } from 'node:url';

export default ({ mode }) => {
  const portable = mode === 'portable';
  return {
    publicDir: portable ? false : 'public',
    resolve: { alias: portable ? { './runtime.js': fileURLToPath(new URL('./portable.js', import.meta.url)) } : {} },
    // A file:// page has an opaque origin. Use a classic self-contained blob
    // worker there, and a regular ES module under HTTP.
    worker: { format: portable ? 'iife' : 'es' },
    build: {
      target: 'es2022', modulePreload: false,
      assetsInlineLimit: portable ? () => true : 0,
    },
  };
};

import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  // A build id: the offline cache is named after it, so each release gets a fresh cache.
  define: { __BUILD__: JSON.stringify(Date.now().toString(36)) },
});

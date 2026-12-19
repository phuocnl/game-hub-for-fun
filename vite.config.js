import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  server: { host: true }, // reachable from another device on the LAN (camera still needs https there)
  build: { chunkSizeWarningLimit: 1500 },
});

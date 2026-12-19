import { defineConfig } from 'vite';
import { readdirSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

// Every games/<id>/index.html is its own page, next to the hub at index.html.
const root = import.meta.dirname;
const games = readdirSync(resolve(root, 'games'), { withFileTypes: true })
  .filter((d) => d.isDirectory() && existsSync(resolve(root, 'games', d.name, 'index.html')))
  .map((d) => d.name);

export default defineConfig({
  base: './',
  server: { host: true }, // reachable from another device on the LAN (camera still needs https there)
  build: {
    chunkSizeWarningLimit: 1500,
    rollupOptions: {
      input: {
        hub: resolve(root, 'index.html'),
        ...Object.fromEntries(games.map((id) => [id, resolve(root, 'games', id, 'index.html')])),
      },
    },
  },
});

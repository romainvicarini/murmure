import { resolve } from 'node:path';
import { defineConfig } from 'electron-vite';

export default defineConfig({
  main: {},
  preload: {},
  renderer: {
    root: 'src/renderer',
    build: {
      rollupOptions: {
        input: {
          pill: resolve(__dirname, 'src/renderer/pill/index.html'),
          keys: resolve(__dirname, 'src/renderer/keys/index.html'),
          history: resolve(__dirname, 'src/renderer/history/index.html'),
        },
      },
    },
  },
});

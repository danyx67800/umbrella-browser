import { resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

/**
 * The React UI now runs inside the companion extension: a new tab page, the
 * side panel/settings window and nothing else. The browser chrome itself is
 * ungoogled-chromium's own.
 */
export default defineConfig({
  root: resolve(__dirname, 'src/pages'),
  base: './',
  publicDir: resolve(__dirname, 'public'),
  plugins: [react()],
  build: {
    outDir: resolve(__dirname, 'extension/pages'),
    emptyOutDir: true,
    target: 'chrome120',
    rollupOptions: {
      input: {
        newtab: resolve(__dirname, 'src/pages/newtab.html'),
        panel: resolve(__dirname, 'src/pages/panel.html')
      }
    }
  }
});

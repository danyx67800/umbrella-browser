import { resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

/**
 * The React UI is served by Umbrella's own loopback server and opened by the
 * browser: a new tab page and the panel/settings page. There is no extension
 * and the browser chrome itself is ungoogled-chromium's own.
 */
export default defineConfig({
  root: resolve(__dirname, 'src/pages'),
  base: './',
  publicDir: resolve(__dirname, 'public'),
  plugins: [react()],
  build: {
    outDir: resolve(__dirname, 'ui'),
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

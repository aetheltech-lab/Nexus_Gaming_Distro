import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path'; // 🟢 THIS WAS MISSING

export default defineConfig({
  base: './', // Ensures relative paths for Electron
  plugins: [react()],
  define: {
    'process.env': {},
  },
  resolve: {
    alias: {
      // 🟢 Redirect 'util' to our local file
      util: path.resolve(__dirname, 'src/util-polyfill.js'),
    },
  },
  build: {
    commonjsOptions: {
      transformMixedEsModules: true,
    },
  },
  optimizeDeps: {
    exclude: ['electron'],
  },
});
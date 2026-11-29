import { resolve } from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  build: {
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        rules: resolve(import.meta.dirname, 'pages/rules.html'),
        situations: resolve(import.meta.dirname, 'pages/situations.html'),
        audit: resolve(import.meta.dirname, 'pages/audit.html'),
        validation: resolve(import.meta.dirname, 'pages/validation.html')
      }
    }
  }
});

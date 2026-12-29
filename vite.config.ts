import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  server: { port: 5273, strictPort: false },
  preview: { port: 4273, strictPort: false },
  build: { target: 'es2022', assetsInlineLimit: 0, chunkSizeWarningLimit: 1200 },
});

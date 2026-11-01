import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
// The pure modules of the project (the grammar, the body's data layer, the camera features, the dots of the garden) are plain ES modules in ../web, shared with the pages that have no build.
export default defineConfig({
  base: './',
  plugins: [react()],
  resolve: { alias: { '@yas': path.resolve(here, '../web') } },
  server: { port: 5173, fs: { allow: [path.resolve(here, '..')] } },
  build: { outDir: path.resolve(here, '../web/body-app'), emptyOutDir: true, chunkSizeWarningLimit: 2500 },
});

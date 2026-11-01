import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// The body as one ES module for the Quiet Garden page (web/garden.html): npm run build:embed writes web/embed/body-embed.js (React, three and R3F bundled in; MediaPipe too, its WASM and
// model being fetched from the page's side: mountBody's mediapipeBase).
const here = path.dirname(fileURLToPath(import.meta.url));
export default defineConfig({
  base: './',
  publicDir: false,
  plugins: [react()],
  resolve: { alias: { '@yas': path.resolve(here, '../web') } },
  define: { 'process.env.NODE_ENV': '"production"' },
  build: { lib: { entry: path.resolve(here, 'src/embed.jsx'), formats: ['es'], fileName: () => 'body-embed.js' }, outDir: path.resolve(here, '../web/embed'), emptyOutDir: true, rollupOptions: { output: { codeSplitting: false } }, chunkSizeWarningLimit: 3000 },
});

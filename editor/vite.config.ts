import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// The editor imports ../core, ../reader and the fonts in node_modules, which
// sit outside this folder, so the dev server is allowed to serve the repo root.
export default defineConfig({
  plugins: [react()],
  server: { port: 4410, strictPort: true, fs: { allow: ['..'] } },
  build: { outDir: '../dist-editor', emptyOutDir: true },
});

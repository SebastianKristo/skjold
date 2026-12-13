import { defineConfig } from 'vite';

// Oppsettsiden (serveradressen). Tauri laster dist/ i utgivelsesbygg og localhost:5181 i utvikling.
export default defineConfig({
  clearScreen: false,
  server: { port: 5181, strictPort: true },
  build: { outDir: 'dist', target: 'es2021', emptyOutDir: true },
});

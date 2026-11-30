import { defineConfig } from 'vite';

// Web-UI-en til innstillingsvinduet. Tauri laster dist/ i utgivelsesbygg og localhost:5178 i utvikling.
export default defineConfig({
  clearScreen: false,
  server: { port: 5178, strictPort: true },
  build: { outDir: 'dist', target: 'es2021', emptyOutDir: true },
});

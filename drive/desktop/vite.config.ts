import { defineConfig } from 'vite';

// Web-UI-en til innstillingsvinduet. Tauri laster dist/ i utgivelsesbygg og localhost:5178 i utvikling.
export default defineConfig({
  clearScreen: false,
  // Logoen hentes fra drive/merke/, utenfor denne mappa.
  server: { port: 5178, strictPort: true, fs: { allow: ['..'] } },
  build: { outDir: 'dist', target: 'es2021', emptyOutDir: true },
});

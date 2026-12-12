import { defineConfig } from 'vite';

// Startvinduet og innloggingen. Tauri laster dist/ i utgivelsesbygg og localhost:5179 i utvikling.
// Startvinduet er det samme som i Drive-web (drive/web/src/startvindu), så Vite må få lese den mappa.
export default defineConfig({
  clearScreen: false,
  server: { port: 5179, strictPort: true, fs: { allow: ['.', '../../drive/web/src/startvindu', '../merke'] } },
  // To sider: startvinduet (index.html) og lagre-dialogen i dokumentvinduene (lagre.html).
  build: { outDir: 'dist', target: 'es2021', emptyOutDir: true, rollupOptions: { input: { index: 'index.html', lagre: 'lagre.html' } } },
});

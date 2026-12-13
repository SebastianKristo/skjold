import { defineConfig } from 'vite';

// Startvinduet og innloggingen. Tauri laster dist/ i utgivelsesbygg og localhost:5179 i utvikling.
// Startvinduet og «Hva er nytt»-arket er de samme som i Drive-web (drive/web/src/startvindu og drive/web/src/nyheter), så
// Vite må få lese de mappene.
export default defineConfig({
  clearScreen: false,
  server: { port: 5179, strictPort: true, fs: { allow: ['.', '../../drive/web/src/startvindu', '../../drive/web/src/nyheter', '../merke'] } },
  // To sider: startvinduet (index.html) og lagre-dialogen i dokumentvinduene (lagre.html).
  build: { outDir: 'dist', target: 'es2021', emptyOutDir: true, rollupOptions: { input: { index: 'index.html', lagre: 'lagre.html' } } },
});

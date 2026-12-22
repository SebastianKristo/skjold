import { notatStart } from "./src/notatStart.mjs";
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base './': appene laster filene fra disk (Electron: file://, Capacitor: capacitor://localhost og https://localhost),
// så alle stier (også KaTeX-skriftene) må være relative.
export default defineConfig({
  plugins: [react(), { name: "skjold-start", transformIndexHtml: html => html.replace("<body>", "<body>" + notatStart()) }],
  base: './',
  build: {
    rollupOptions: {
      output: {
        // React i en egen fil: mindre hovedfil, og den endres sjelden
        manualChunks: id => /node_modules\/(react|react-dom|scheduler)\//.test(id) ? 'react' : undefined
      }
    }
  }
});

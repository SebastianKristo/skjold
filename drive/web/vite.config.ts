import bilder from './bilder-lokalt.mjs';
import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';

// Under utvikling: `npm run dev` her og serveren (drive/server) på port 8484. API, WebDAV og delte lenker går dit.
const server = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env.DRIVE_SERVER ?? 'http://127.0.0.1:8484';

export default defineConfig({
  plugins: [preact(), bilder()],
  build: { outDir: 'dist', sourcemap: false, chunkSizeWarningLimit: 600 },
  server: { proxy: { '/api': server, '/dav': server } },
});

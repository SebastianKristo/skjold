// Samme kilder ved lokal utvikling og lokal Vite-bygging. Drive kan fortsatt bygges alene.
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
export default function bilder() {
  const root = [process.env.BILDER_WEB, '../../bilder/web-m3', '../../../bilder-fase-2/bilder/web-m3']
    .find(dir => dir && existsSync(resolve(dir, 'shared/viewer.js')));
  if (!root) return null;
  const files = new Map([
    ['shared/viewer.js','text/javascript'], ['shared/editor.js','text/javascript'],
    ['shared/viewer.css','text/css'], ['assets/0.woff2','font/woff2'],
    ['assets/1.woff2','font/woff2'], ['assets/logo.ttf','font/ttf'],
  ]);
  const read = file => readFileSync(resolve(root, file));
  return {
    name: 'skjold-bilder',
    configureServer(server) {
      server.middlewares.use('/bildeverktoy', (req, res, next) => {
        const file = req.url.split('?')[0].slice(1);
        if (!files.has(file)) return next();
        res.setHeader('Content-Type', files.get(file));
        res.end(read(file));
      });
    },
    generateBundle() {
      for (const file of files.keys()) this.emitFile({ type: 'asset', fileName: 'bildeverktoy/' + file, source: read(file) });
    },
    transformIndexHtml() {
      return [
        { tag:'link', attrs:{ rel:'stylesheet', href:'/bildeverktoy/shared/viewer.css' } },
        ...['viewer','editor'].map(name => ({ tag:'script', attrs:{ src:'/bildeverktoy/shared/' + name + '.js' } })),
      ];
    },
  };
}

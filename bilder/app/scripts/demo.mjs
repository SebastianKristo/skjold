// Lokalt demobygg. Bare eksporterte ressurser er tilgjengelige i nettleseren.
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import serveStatic from 'serve-static';

const filer = serveStatic(fileURLToPath(new URL('../web-build/', import.meta.url)));
const port = Number(process.env.PORT ?? 8246);
createServer((req, res) => {
  if (req.url === '/vis') {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    return res.end(readFileSync(new URL('./demo.html', import.meta.url)));
  }
  filer(req, res, () => res.writeHead(404).end());
}).listen(port, '127.0.0.1', () => console.log('Skjold Bilder • http://127.0.0.1:' + port + '/vis'));

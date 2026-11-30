import { existsSync } from 'node:fs';
import { join } from 'node:path';
import fastifyStatic from '@fastify/static';
import type { FastifyInstance } from 'fastify';

/**
 * Web-appen (drive/web bygget med Vite) serveres fra WEB_DIR. Ukjente stier som ikke er /api eller /dav gir
 * index.html, så appens egne ruter (også /s/<token> for delte lenker) virker ved oppfrisking.
 */
export async function registerWeb(f: FastifyInstance, webDir: string | undefined, version: string) {
  const hasWeb = Boolean(webDir && existsSync(join(webDir, 'index.html')));
  if (hasWeb) {
    await f.register(fastifyStatic, {
      root: webDir!,
      prefix: '/',
      index: ['index.html'],
      wildcard: false,
      setHeaders: (res, path) => {
        // Filene i assets/ har hash i navnet og kan lagres lenge. index.html sjekkes hver gang.
        res.header('cache-control', /[\\/]assets[\\/]/.test(path) ? 'public, max-age=31536000, immutable' : 'no-cache');
      },
    });
  }
  f.setNotFoundHandler((req, reply) => {
    const path = req.url.split('?')[0];
    if (path.startsWith('/api/') || path === '/api' || path.startsWith('/dav') || (req.method !== 'GET' && req.method !== 'HEAD')) {
      return reply.code(404).send({ error: 'Finnes ikke' });
    }
    if (hasWeb) return reply.header('cache-control', 'no-cache').type('text/html; charset=utf-8').sendFile('index.html');
    return reply.type('text/html; charset=utf-8').send(placeholder(version));
  });
}

function placeholder(version: string) {
  return `<!doctype html><html lang="nb"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Skjold Drive</title><style>
:root{--bg:#0b0b0c;--kort:#141415;--linje:#242426;--tekst:#f2f2ee;--dempet:#8b8b86;--gull:#f0c46a}
body{margin:0;background:var(--bg);color:var(--tekst);font-family:Sora,system-ui,sans-serif}
main{max-width:760px;margin:0 auto;padding:48px 16px}.merke{font-family:'IBM Plex Mono',monospace;letter-spacing:.3em;font-weight:600}
.merke b{color:var(--gull)}.kort{background:var(--kort);border:1px solid var(--linje);border-radius:14px;padding:20px;margin-top:24px}
p{color:var(--dempet);line-height:1.6}code{font-family:'IBM Plex Mono',monospace;color:var(--tekst)}
</style></head><body><main><div class="merke">SKJOLD <b>Drive</b></div>
<div class="kort"><h1>Serveren kjører</h1><p>Skjold Drive ${version} er i gang, men web-appen er ikke lagt inn.
Bygg <code>drive/web</code> og pek <code>WEB_DIR</code> til mappa <code>dist</code>.</p>
<p>API-et ligger under <code>/api</code>, WebDAV under <code>/dav</code>. Helsesjekk: <code>/api/health</code>.</p></div></main></body></html>`;
}

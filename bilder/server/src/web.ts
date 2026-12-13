import { existsSync } from 'node:fs';
import { join } from 'node:path';
import fastifyStatic from '@fastify/static';
import type { FastifyInstance } from 'fastify';
import { gjestSide } from './gjestSide.js';

/**
 * Web-appen (bilder/app eksportert til web) serveres fra WEB_DIR. Ukjente stier som ikke er /api gir
 * index.html, så appens egne ruter virker ved oppfrisking. Mangler mappen, vises en enkel plassholder.
 */
export async function registerWeb(f: FastifyInstance, webDir: string | undefined, version: string) {
  const hasWeb = Boolean(webDir && existsSync(join(webDir, 'index.html')));
  if (hasWeb) {
    await f.register(fastifyStatic, { root: webDir!, prefix: '/', extensions: ['html'], index: ['index.html'] });
  }
  f.setNotFoundHandler((req, reply) => {
    const path = req.url.split('?')[0];
    if (path.startsWith('/api/') || path === '/api' || req.method !== 'GET') {
      return reply.code(404).send({ error: 'Finnes ikke' });
    }
    // Invitasjon på e-post (gjest.ts): egen side, også når web-appen er lagt inn.
    if (/^\/g\/[A-Za-z0-9_.-]+$/.test(path)) {
      return reply.header('cache-control', 'no-store').header('referrer-policy', 'no-referrer').header('x-frame-options', 'DENY').type('text/html; charset=utf-8').send(gjestSide());
    }
    if (hasWeb) return reply.type('text/html; charset=utf-8').sendFile('index.html');
    const share = path.match(/^\/s\/([A-Za-z0-9_-]+)$/);
    return reply.type('text/html; charset=utf-8').send(share ? sharePage(share[1]) : placeholder(version));
  });
}

const STYLE = `
  :root { --bg:#0b0b0c; --kort:#141415; --linje:#242426; --tekst:#f2f2ee; --dempet:#8b8b86; --gull:#f0c46a; }
  * { box-sizing: border-box; }
  body { margin:0; background:var(--bg); color:var(--tekst); font-family:Sora, system-ui, sans-serif; }
  main { max-width: 1100px; margin: 0 auto; padding: 48px 16px; }
  .merke { font-family:'IBM Plex Mono', ui-monospace, monospace; letter-spacing:.3em; font-weight:600; }
  .merke b { color:var(--gull); }
  .kort { background:var(--kort); border:1px solid var(--linje); border-radius:14px; padding:20px; margin-top:24px; }
  p { color:var(--dempet); line-height:1.6; }
  code { font-family:'IBM Plex Mono', monospace; color:var(--tekst); }
  .rutenett { display:grid; grid-template-columns:repeat(auto-fill, minmax(160px, 1fr)); gap:6px; margin-top:24px; }
  .rutenett img { width:100%; aspect-ratio:1; object-fit:cover; border-radius:6px; background:var(--kort); }
  input, button { font:inherit; padding:10px 14px; border-radius:10px; border:1px solid var(--linje); background:var(--kort); color:var(--tekst); }
  button { background:var(--gull); color:#0b0b0c; border:0; font-weight:600; }
`;

function placeholder(version: string) {
  return `<!doctype html><html lang="nb"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Skjold Bilder</title><style>${STYLE}</style></head><body><main>
<div class="merke">SKJOLD <b>Bilder</b></div>
<div class="kort"><h1>Serveren kjører</h1>
<p>Skjold Bilder ${version} er i gang, men web-appen er ikke lagt inn ennå. Bruk appen på telefonen,
eller bygg web-appen (<code>bilder/app</code>) og pek <code>WEB_DIR</code> til mappen.</p>
<p>API-et ligger under <code>/api</code>. Helsesjekk: <code>/api/health</code>.</p></div>
</main></body></html>`;
}

function sharePage(key: string) {
  return `<!doctype html><html lang="nb"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Delt med deg – Skjold Bilder</title><style>${STYLE}</style></head><body><main>
<div class="merke">SKJOLD <b>Bilder</b></div><h1 id="tittel">Delt med deg</h1><p id="info"></p>
<form id="pw" hidden><input type="password" id="passord" placeholder="Passord"> <button>Åpne</button></form>
<div class="rutenett" id="bilder"></div>
<script>
const key = ${JSON.stringify(key)};
async function last(pw) {
  const r = await fetch('/api/shared/' + key + (pw ? '?password=' + encodeURIComponent(pw) : ''));
  const j = await r.json();
  if (r.status === 401) { document.getElementById('pw').hidden = false; document.getElementById('info').textContent = j.error; return; }
  if (!r.ok) { document.getElementById('info').textContent = j.error || 'Noe gikk galt'; return; }
  document.getElementById('pw').hidden = true;
  if (j.album) document.getElementById('tittel').textContent = j.album.name;
  document.getElementById('info').textContent = (j.owner_name ? 'Fra ' + j.owner_name + ' · ' : '') + j.assets.length + ' bilder';
  const g = document.getElementById('bilder'); g.innerHTML = '';
  for (const a of j.assets) {
    const link = document.createElement('a');
    link.href = '/api/shared/' + key + '/assets/' + a.id + '/' + (a.type === 'video' ? 'video' : 'preview') + '?access=' + j.access;
    const img = document.createElement('img'); img.loading = 'lazy'; img.alt = a.original_name || '';
    img.src = '/api/shared/' + key + '/assets/' + a.id + '/thumb?access=' + j.access;
    link.appendChild(img); g.appendChild(link);
  }
}
document.getElementById('pw').onsubmit = (e) => { e.preventDefault(); last(document.getElementById('passord').value); };
last();
</script></main></body></html>`;
}

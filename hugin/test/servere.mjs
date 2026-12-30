// Kildene (9443) og en etterlignet Skjold OS (8443) med Hugin (18300) for enhet.mjs. Alt er oppdiktet.
// Egen prosess: enhet.mjs venter på adb og ville ellers holdt svarene igjen. Styres på 127.0.0.1:9444.
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer as http } from 'node:http';
import { createServer } from 'node:https';
const [, , m, VERT] = process.argv, tls = { key: readFileSync(m + '/s.key'), cert: readFileSync(m + '/s.pem') }, hex = n => randomBytes(n).toString('hex');
const setning = 'Dette er et helt avsnitt om en oppdiktet sak som bare finnes i prøven. ', trust = { pin: 'sha256:' + 'a'.repeat(64), short: 'AAAA AAAA', issuer: '/skjold-ca.crt' };
const BILDE = Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDABQODxIPDRQSEBIXFRQYHjIhHhwcHj0sLiQySUBMS0dARkVQWnNiUFVtVkVGZIhlbXd7gYKBTmCNl4x9lnN+gXz/2wBDARUXFx4aHjshITt8U0ZTfHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHz/wAARCAAQABADASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAT/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAAAAX/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwCEAS3/2Q==', 'base64');
let spurt = [], par, nokkel = '';
const les = async q => { let b = ''; for await (const d of q) b += d; return b ? JSON.parse(b) : {}; };
const svar = (s, st, d) => { s.writeHead(st, { 'content-type': 'application/json' }); s.end(JSON.stringify(d)); };

createServer(tls, (q, s) => {
  spurt.push(q.url + ' ' + (q.headers.authorization ? 'NØKKEL' : ''));
  if (q.url === '/rss') { s.setHeader('content-type', 'application/rss+xml'); return s.end(`<?xml version="1.0"?><rss version="2.0"><channel><title>Avisa</title>${[1, 2, 3].map(i => `<item><title>Avisa sak ${i}</title><link>https://${VERT}:9443/sak/${i}</link><guid>${i}</guid><pubDate>${new Date(Date.now() - i * 6e4).toUTCString()}</pubDate><description>Ingress ${i}.</description></item>`).join('')}</channel></rss>`); }
  if (q.url.startsWith('/sak/')) { s.setHeader('content-type', 'text/html'); return s.end(`<html><body><article><h1>Sak</h1><p>Fulltekst nummer ${q.url.slice(5)}. ${setning.repeat(6)}</p><p>Andre avsnitt. ${setning.repeat(5)}</p><p>Tredje avsnitt. ${setning.repeat(5)}</p></article></body></html>`); }
  s.statusCode = 404; s.end();
}).listen(9443, '0.0.0.0');

createServer(tls, async (q, s) => {
  const d = await les(q);
  if (q.url === '/api/trust') return svar(s, 200, trust);
  if (q.url === '/session/hugin') { const inne = nokkel && q.headers.authorization === 'Bearer ' + nokkel; if (inne && q.method === 'DELETE') nokkel = ''; return svar(s, inne ? 200 : 401, inne ? { app: 'hugin' } : {}); }
  if (q.url === '/avatar/hugin') { if (!nokkel || q.headers.authorization !== 'Bearer ' + nokkel) return svar(s, 401, {}); s.writeHead(200, { 'content-type': 'image/jpeg' }); return s.end(BILDE); }
  if (q.method === 'POST' && q.headers.origin) return svar(s, 403, {});
  if (q.url === '/api/pair-start') { par = { ref: hex(16), proof: hex(32), code: '012345' }; return svar(s, 200, { ...par, trust }); }
  if (q.url === '/api/pair-claim') {
    if (d.ref !== par?.ref || d.proof !== par?.proof) return svar(s, 404, {});
    if (!par.ok) return svar(s, 202, {});
    nokkel = 'skm_' + hex(32); par = null; return svar(s, 200, { token: nokkel, app: 'hugin', addresses: { local: `https://${VERT}:18300/`, external: '' }, trust });
  }
  if (q.url.startsWith('/mobil/')) { s.setHeader('content-type', 'text/html'); return s.end('<title>Skjold OS</title>'); }
  svar(s, 404, {});
}).listen(8443, '0.0.0.0');

// Hugin på serveren: én konto med versjon. Prøven bruker den også som «PC-en».
let konto = { version: 0, data: null };
const lagre = d => d.version === konto.version && !!(konto = { version: konto.version + 1, data: d.data });
createServer(tls, async (q, s) => {
  const d = await les(q), u = new URL(q.url, 'https://x');
  if (!nokkel || q.headers.authorization !== 'Bearer ' + nokkel) return svar(s, 401, {});
  if (u.pathname === '/studio/me') return svar(s, 200, { id: 'os-1', app: 'hugin' });
  if (u.pathname !== '/sync' || u.searchParams.get('konto') !== 'os-1') return svar(s, 403, {});
  if (q.method === 'PUT') return lagre(d) ? svar(s, 200, { version: konto.version }) : svar(s, 409, {});
  if (u.searchParams.get('v') === '' + konto.version) { s.writeHead(204); return s.end(); }
  svar(s, 200, konto);
}).listen(18300, '0.0.0.0');

http(async (q, s) => {
  if (q.url === '/konto') return svar(s, 200, q.method === 'POST' ? lagre(await les(q)) : konto);
  if (q.url === '/spurt') return svar(s, 200, spurt);
  if (q.url === '/nullstill') { spurt = []; return svar(s, 200, {}); }
  if (q.url === '/ref') return svar(s, 200, par?.ref || '');
  if (q.url === '/okter') return svar(s, 200, nokkel ? 1 : 0);
  if (q.url === '/godkjenn') { const d = await les(q), ja = par && d.ref === par.ref && d.kode === par.code; if (ja) par.ok = true; return svar(s, 200, ja ? 200 : 403); }
  svar(s, 404, {});
}).listen(9444, '127.0.0.1');

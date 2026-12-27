// Etterligner Skjold OS (8443), Hugin bak porten (18300) og en fremmed side (9443) for enhet.mjs.
// Svarene har samme form som Skjold-OS/beta2 i SebastianKristo/skjold-os. Alt er oppdiktet.
import { readFileSync } from 'node:fs';
import { createServer } from 'node:https';
import { randomBytes } from 'node:crypto';

export const VERT = '10.0.2.2', OS = VERT + ':8443', HUGIN = VERT + ':18300', FREMMED = VERT + ':9443';
const hex = n => randomBytes(n).toString('hex');

export function start(mappe) {
  const tls = { key: readFileSync(mappe + '/server.key'), cert: readFileSync(mappe + '/server.pem') };
  const app = readFileSync(new URL('../app/src/main/assets/Hugin.html', import.meta.url), 'utf8');
  const s = { par: null, godkjent: false, nokkel: '', trukket: false, adresse: `https://${HUGIN}/`, lagret: { version: 0, data: null } };
  const svar = (res, status, kropp, hode = {}) => {
    res.writeHead(status, { 'Content-Type': typeof kropp === 'string' ? 'text/html; charset=utf-8' : 'application/json', ...hode });
    res.end(typeof kropp === 'string' ? kropp : JSON.stringify(kropp));
  };
  const les = async req => { let b = ''; for await (const d of req) b += d; return b ? JSON.parse(b) : {}; };

  createServer(tls, async (req, res) => {
    if (req.url === '/api/trust') return svar(res, 200, { pin: 'sha256:' + 'a'.repeat(64), short: 'AAAA AAAA', issuer: '/skjold-ca.crt' });
    if (req.url === '/session/hugin' && req.method === 'DELETE') { s.trukket = req.headers.authorization === 'Bearer ' + s.nokkel; s.nokkel = ''; return svar(res, 200, {}); }
    if (req.method === 'POST' && (req.headers.origin || req.headers.cookie)) return svar(res, 403, {});
    if (req.url === '/api/pair-start') {
      if ((await les(req)).app !== 'hugin') return svar(res, 400, {});
      s.par = { ref: hex(16), proof: hex(32), code: '012345' }; s.godkjent = false;
      return svar(res, 200, { ...s.par, trust: null });
    }
    if (req.url === '/api/pair-claim') {
      const d = await les(req);
      if (d.ref !== s.par?.ref || d.proof !== s.par?.proof) return svar(res, 404, {});
      if (!s.godkjent) return svar(res, 202, {});
      s.nokkel = 'skm_' + hex(32); s.par = null;
      return svar(res, 200, { token: s.nokkel, app: 'hugin', addresses: { local: s.adresse, external: '' }, trust: null });
    }
    svar(res, 200, '<title>Skjold OS</title>');
  }).listen(8443);

  createServer(tls, async (req, res) => {
    const url = new URL(req.url, 'https://' + HUGIN);
    const inne = s.nokkel && (req.headers.cookie || '').includes('__Host-skjold-app=' + s.nokkel);
    if (!inne) return url.pathname === '/'
      ? svar(res, 200, `<!doctype html><title>Skjold · Velkomst</title><button style="font-size:40px" onclick="location.assign('https://${OS}/mobil/Hugin#connect')">Logg inn</button>`, { 'X-Skjold-App': 'hugin' })
      : svar(res, 401, {});
    if (url.pathname === '/') return svar(res, 200, app.replace('<title>', '<meta name="skjold-konto" content="os-7" data-epost="ada@example.org"><title>'), { 'X-Skjold-App': 'hugin' });
    if (url.pathname === '/feed') return svar(res, 200, '<?xml version="1.0"?><rss version="2.0"><channel><title>Avisa</title><item><title>Avisa sak 1</title><link>https://example.org/1</link><guid>1</guid><description>Ingress.</description></item></channel></rss>', { 'Content-Type': 'text/xml' });
    if (url.pathname === '/logout') { s.nokkel = ''; return svar(res, 200, {}); }
    if (url.pathname === '/sync') {
      if (req.method === 'PUT') { const d = await les(req); s.lagret = { version: s.lagret.version + 1, data: d.data }; }
      return svar(res, 200, s.lagret);
    }
    svar(res, 404, {});
  }).listen(18300);

  createServer(tls, (req, res) => svar(res, 200, '<title>Noe annet</title>')).listen(9443);
  return s;
}

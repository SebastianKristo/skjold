// Skjold-adressen (lab.skjold-lab.com, kalender.skjold-lab.com): én cloudflared per tjeneste, med tunnel-tokenet fra Skjold Cloud.
// Tokenet kommer fra kobling.js og sendes bare til cloudflared (miljøvariabelen TUNNEL_TOKEN), aldri til nettleseren eller loggen.
// Trafikk gjennom tunnelen kommer fra 127.0.0.1 med CF-Connecting-IP satt av Cloudflare, så den regnes aldri som lokal
// (trustIp i server/auth/session.js): internett krever passord som før.
import { spawn as nodeSpawn } from 'node:child_process';

let spawnFn = nodeSpawn;
/** Tester: bytt ut spawn (falsk cloudflared). */
export const _setSpawn = (fn) => { spawnFn = fn ?? nodeSpawn; };

const T = {}; // hvem → {token, child, tilstand: av|starter|oppe|nede, feil, forsok, timer, mangler}
const MAKS_VENT = 5 * 60_000;

/** Status uten tokenet. */
export function tunnelStatus(hvem) {
  const t = T[hvem];
  return t ? { tilstand: t.tilstand, feil: t.feil || '' } : { tilstand: 'av', feil: '' };
}

/** Start, bytt eller stopp tunnelen for en tjeneste. Uten token stoppes den. */
export function settTunnel(hvem, token) {
  const t = (T[hvem] ??= { tilstand: 'av', forsok: 0, feil: '' });
  if (!token) { stopp(t); t.token = null; t.tilstand = 'av'; t.feil = ''; return; }
  if (t.token === token && (t.child || t.timer || t.mangler)) return;
  stopp(t);
  Object.assign(t, { token, forsok: 0, feil: '', mangler: false });
  start(t);
}

/** Stopp alle (koble fra, og testene). */
export function stoppAlle() {
  for (const t of Object.values(T)) { stopp(t); t.token = null; t.tilstand = 'av'; t.feil = ''; }
}

function stopp(t) {
  clearTimeout(t.timer);
  t.timer = null;
  const c = t.child;
  t.child = null;
  if (c) { c.removeAllListeners('exit'); c.removeAllListeners('error'); try { c.kill('SIGTERM'); } catch { /* allerede borte */ } }
}

function start(t) {
  let c;
  try {
    c = spawnFn('cloudflared', ['tunnel', '--no-autoupdate', 'run'], { env: { ...process.env, TUNNEL_TOKEN: t.token }, stdio: ['ignore', 'ignore', 'pipe'] });
  } catch (e) {
    t.tilstand = 'nede'; t.feil = `Fikk ikke startet cloudflared (${e?.code ?? 'feil'})`;
    return;
  }
  t.child = c; t.tilstand = 'starter';
  let sist = '';
  c.stderr?.on('data', (d) => {
    const s = String(d);
    if (/Registered tunnel connection/i.test(s)) { t.tilstand = 'oppe'; t.forsok = 0; t.feil = ''; }
    const linje = s.trim().split('\n').pop() ?? '';
    if (/\bERR\b/.test(linje)) sist = linje.replace(/\S*token\S*/gi, '').slice(0, 200);
  });
  c.on('error', (e) => {
    if (t.child !== c) return;
    t.child = null;
    t.tilstand = 'nede';
    if (e?.code === 'ENOENT') { t.mangler = true; t.feil = 'cloudflared finnes ikke i containeren. Bruk det nyeste imaget.'; return; }
    t.feil = `cloudflared: ${e?.message ?? 'feil'}`;
    igjen(t);
  });
  c.on('exit', () => {
    if (t.child !== c) return;
    t.child = null;
    t.tilstand = 'nede';
    t.feil = sist || 'cloudflared stoppet';
    igjen(t);
  });
}

/** Nytt forsøk etter 5 s, 10 s, 20 s … høyst 5 min. */
function igjen(t) {
  if (!t.token) return;
  const ms = Math.min(5_000 * 2 ** t.forsok, MAKS_VENT);
  t.forsok++;
  t.timer = setTimeout(() => { t.timer = null; if (t.token) start(t); }, ms);
  t.timer.unref?.();
}

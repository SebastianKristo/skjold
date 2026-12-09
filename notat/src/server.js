// Serveradressen: hvilken Skjold Notat-server appen snakker med.
//
// I nettleseren er standard den adressen appen er servert fra (window.location.origin).
// Mac-appen (Electron) og mobilappene (Capacitor) har ingen slik adresse. Der skriver brukeren den inn selv.

export const SERVER_EKSEMPEL = 'https://notat.eksempel.no';
const AUTO_KEY = 'marg:server-auto';   // '1' når adressen er satt av appen, ikke av brukeren

// Mac-appen lastes fra file:, mobilappene fra capacitor:// eller https://localhost.
export const isNativeApp = () => !!(window.Capacitor?.isNativePlatform?.() || window.margDesktop || !/^https?:$/.test(location.protocol));
export const webOrigin = () => isNativeApp() ? '' : location.origin;

// Den gamle innebygde standardadressen er lagret som en sjekksum, så det private domenet ikke står i koden.
const fnv = s => { let h = 0x811c9dc5; for (const c of s) { h ^= c.codePointAt(0); h = Math.imul(h, 0x01000193) >>> 0; } return h; };
const OLD_DEFAULTS = [0xbba6e60d];
const hostOf = u => { try { return new URL(u).host.toLowerCase(); } catch { return ''; } };
export const isOldDefault = u => !!u && OLD_DEFAULTS.includes(fnv(hostOf(u)));

const getAuto = () => { try { return localStorage.getItem(AUTO_KEY) === '1'; } catch { return false; } };
const setAuto = on => { try { on ? localStorage.setItem(AUTO_KEY, '1') : localStorage.removeItem(AUTO_KEY); } catch { /* ignore */ } };
const hasToken = () => { try { return !!JSON.parse(localStorage.getItem('marg:auth') || '{}').token; } catch { return false; } };

// Gir adressen appen skal bruke ved oppstart, ut fra det som er lagret.
// Bare adresser appen har satt selv (eller den gamle standarden) byttes ut. Det brukeren har skrevet inn, beholdes.
export function startServer(stored) {
  const origin = webOrigin();
  const s = (stored || '').trim();
  if (origin) {
    if (!s || getAuto() || isOldDefault(s)) { setAuto(true); return origin; }
    return s;
  }
  // Mac og mobil: den gamle standarden fjernes bare hvis ingen er logget inn med den.
  if (isOldDefault(s) && !hasToken()) { setAuto(false); return ''; }
  return s;
}

// Kalles når brukeren skriver inn en adresse selv.
export const chooseServer = () => setAuto(false);
// Viser adressen uten http(s)://
export const shortServer = u => (u || '').replace(/^https?:\/\//, '').replace(/\/$/, '');

// ---------- To adresser: lokal (hjemme) og ekstern (ute) ----------
// Mobilappene og Mac-appen kan ha to adresser til samme server. Hjemme brukes den lokale når den svarer,
// ellers den eksterne. Appen sjekker på nytt når den kommer frem igjen (App.jsx).

const LOKAL_KEY = 'marg:server-lokal';
const EKSTERN_KEY = 'marg:server-ekstern';
const les = k => { try { return localStorage.getItem(k) || ''; } catch { return ''; } };
const skriv = (k, v) => { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); } catch { /* ignore */ } };

export const lagredeAdresser = () => ({ lokal: les(LOKAL_KEY), ekstern: les(EKSTERN_KEY) });
export function lagreAdresser(lokal, ekstern) { skriv(LOKAL_KEY, (lokal || '').replace(/\/+$/, '')); skriv(EKSTERN_KEY, (ekstern || '').replace(/\/+$/, '')); }

// Adressen er en privat adresse på hjemmenettet (10/8, 172.16/12, 192.168/16, *.local, localhost)
export const erLokal = u => /^(https?:\/\/)?(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)|\.local(:\d+)?(\/|$)/i.test((u || '').trim());

// Svarer Skjold Notat på adressen? Gir { url, navn, publicUrl } eller null.
export async function provNotat(url, ms = 1500) {
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(url.replace(/\/+$/, '') + '/api/health', { signal: ctl.signal });
    if (!r.ok) return null;
    const j = await r.json().catch(() => null);
    // /api/health i Skjold Notat har ollama og signup (se server/index.js)
    return j && j.ok && 'ollama' in j && 'signup' in j ? { url: url.replace(/\/+$/, ''), navn: j.name || '', publicUrl: j.public_url || '', version: j.version || '' } : null;
  } catch { return null; } finally { clearTimeout(t); }
}

// Hjemme eller ute: den lokale adressen når den svarer, ellers den eksterne. Null når appen ikke har to adresser.
export async function velgAdresse() {
  const { lokal, ekstern } = lagredeAdresser();
  if (!lokal) return null;
  const hjemme = await provNotat(lokal, 1500);
  return hjemme ? hjemme.url : ekstern || null;
}

// De vanligste hjemmenettene. Nettleseren kan ikke lese telefonens IP-adresse, så søket prøver disse.
const VANLIGE = ['192.168.1', '192.168.0', '10.0.0', '192.168.10', '10.0.1'];

// Let etter Skjold Notat på hjemmenettet: kjente navn, så de vanligste nettene (port `port`).
// `funnet` kalles for hver server som svarer. Stopper i det første nettet der noe svarte, eller når `avbrutt()`.
export async function sokEtterNotat(port, funnet, avbrutt) {
  const sett = new Set();
  const treff = f => { if (f && !sett.has(f.url) && !avbrutt()) { sett.add(f.url); funnet(f); } };
  await Promise.all(['skjold-notat.local', 'notat.local', 'skjold.local'].map(n => provNotat(`http://${n}:${port}`, 1500).then(treff)));
  for (const n of VANLIGE) {
    for (let i = 1; i < 255; i += 32) {
      if (avbrutt()) return;
      const verter = Array.from({ length: Math.min(32, 255 - i) }, (_, k) => `http://${n}.${i + k}:${port}`);
      await Promise.all(verter.map(u => provNotat(u, 900).then(treff)));
    }
    if (sett.size) return;
  }
}

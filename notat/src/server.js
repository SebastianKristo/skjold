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

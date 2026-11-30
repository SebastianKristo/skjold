// Skjold Drive: dokumentene i Skriv kan ligge i Drive som snarveier (som Google Dokumenter i Google Disk).
// Trykker du på snarveien i Drive, åpnes dokumentet her. Kontrakten står i skjold-repoet: drive/docs/KONTRAKT.md
// («Snarveier til Skriv og Notat»). Fase 1: nettleseren bærer snarveien til Drive (ingen ny tillit mellom serverne).
//
// Rene funksjoner uten React, så de kan testes med node (apps/server/test/drive.test.js).

const KEY = 'skriv:drive';            // Drive-adressen brukeren har valgt
const OK_KEY = 'skriv:drive-ok';      // Drive-adresser brukeren har sagt ja til (fra «Ny» i Drive)

const les = k => { try { return localStorage.getItem(k) || ''; } catch { return ''; } };
const skriv = (k, v) => { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); } catch { /* ingen lagring */ } };

// Bare http(s) uten brukernavn/passord. Gir adressen uten avsluttende skråstrek, søk og fragment, eller ''.
export function rensAdresse(v) {
  try {
    let s = String(v || '').trim();
    if (s && !/^https?:\/\//i.test(s)) s = 'https://' + s;
    const u = new URL(s);
    if ((u.protocol !== 'https:' && u.protocol !== 'http:') || u.username || u.password) return '';
    return u.origin + u.pathname.replace(/\/+$/, '');
  } catch { return ''; }
}

// Standard: Drive ved siden av appen (skriv.eksempel.no → drive.eksempel.no, skriv-hytta.… → drive-hytta.…), slik Skjold
// Cloud gir tjenestene navn. Da trenger ingen å skrive inn Drive-adressen. Gir '' når appen ikke kjører på en slik adresse.
export function standardDrive(host = (typeof location !== 'undefined' ? location.hostname : ''), proto = (typeof location !== 'undefined' ? location.protocol : '')) {
  if (proto !== 'https:' || !/^skriv(?=[.-])/.test(host)) return '';
  return 'https://' + host.replace(/^skriv/, 'drive');
}

export const driveAdresse = () => rensAdresse(les(KEY)) || standardDrive();
export const huskDrive = v => skriv(KEY, rensAdresse(v));

// Har brukeren sagt ja til denne Drive-adressen før? (Hindrer at en lenke sender deg til en fremmed side.)
export function godkjentDrive(drive) {
  const d = rensAdresse(drive); if (!d) return false;
  if (d === standardDrive()) return true;   // Drive ved siden av appen er alltid godkjent
  try { return JSON.parse(les(OK_KEY) || '[]').includes(d); } catch { return false; }
}
export function godkjennDrive(drive) {
  const d = rensAdresse(drive); if (!d) return;
  let l = []; try { l = JSON.parse(les(OK_KEY) || '[]'); } catch { /* */ }
  skriv(OK_KEY, JSON.stringify([d, ...l.filter(x => x !== d)].slice(0, 10)));
}

// «Ny → Skriv-dokument» i Drive åpner Skriv med ?ny=1&tittel=…&drive_mappe=…&drive=…
export function lesNy(search) {
  const q = new URLSearchParams(search || '');
  if (q.get('ny') !== '1') return null;
  const drive = rensAdresse(q.get('drive'));
  return { tittel: (q.get('tittel') || '').trim().slice(0, 200), mappe: (q.get('drive_mappe') || '').slice(0, 64), drive };
}

// Adressen som åpner dokumentet: <server>/?doc=<id>. Virker også etter innlogging (return_to i Skjold-flyten).
export const docUrl = (base, id) => `${String(base).replace(/\/+$/, '')}/?doc=${encodeURIComponent(id)}`;

// Et kort utdrag av teksten (uten LaTeX-kommandoer), vist på kortet i Drive.
export function utdragAv(blocks) {
  const t = (Array.isArray(blocks) ? blocks : []).map(b => (b && typeof b.text === 'string' ? b.text : '')).join(' ');
  return t.replace(/\\[a-zA-Z]+\*?(\[[^\]]*\])?/g, ' ').replace(/[{}$%&_^~\\]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200);
}

// Adressen i Drive som lager (eller oppdaterer) snarveien. Med `tilbake` sender Drive brukeren tilbake etterpå.
export function snarveiUrl(drive, { id, url, tittel, mappe, tilbake, utdrag, endret }) {
  const u = new URL(rensAdresse(drive) + '/api/snarvei/ny');
  u.searchParams.set('app', 'skriv');
  u.searchParams.set('id', id);
  u.searchParams.set('url', url);
  u.searchParams.set('tittel', (tittel || '').trim() || 'Uten tittel');
  if (endret) u.searchParams.set('endret', new Date(endret).toISOString());
  if (utdrag) u.searchParams.set('utdrag', String(utdrag).replace(/\s+/g, ' ').trim().slice(0, 200));
  if (mappe) u.searchParams.set('mappe', mappe);
  if (tilbake) u.searchParams.set('tilbake', tilbake);
  return u.href;
}

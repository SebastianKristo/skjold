/**
 * Snarveier til dokumenter i Skjold Skriv og Skjold Notat (som Google Dokumenter i Google Disk).
 *
 * En snarvei er en liten JSON-fil i Drive, for eksempel «Rapport.skjold-skriv»:
 *   {"skjold":"snarvei","v":1,"app":"skriv","id":"…","url":"https://skriv.eksempel.no/?doc=…","tittel":"Rapport","endret":"2026-11-30T12:00:00.000Z"}
 * Drive viser den som et dokument og åpner `url` i riktig app. Se docs/KONTRAKT.md («Snarveier»).
 *
 * Alt her er rene funksjoner (ingen database), så de er enkle å teste.
 */

export const SNARVEI_APPER = {
  skriv: { id: 'skriv', navn: 'Skriv', produkt: 'Skjold Skriv', ext: '.skjold-skriv', mime: 'application/vnd.skjold.skriv+json', farge: '#7a8cff', mappe: 'Skjold Skriv' },
  notat: { id: 'notat', navn: 'Notat', produkt: 'Skjold Notat', ext: '.skjold-notat', mime: 'application/vnd.skjold.notat+json', farge: '#5fb3a1', mappe: 'Skjold Notat' },
} as const;

export type SnarveiApp = keyof typeof SNARVEI_APPER;
export const erSnarveiApp = (v: unknown): v is SnarveiApp => v === 'skriv' || v === 'notat';

export interface Snarvei {
  skjold: 'snarvei';
  v: 1;
  app: SnarveiApp;
  /** Dokumentets ID i appen (Skriv: dokument-ID, Notat: side-ID). Sammen med `app` er det nøkkelen. */
  id: string;
  /** Adressen som åpner dokumentet i appen. */
  url: string;
  tittel: string;
  /** ISO-tidspunkt for siste endring i appen (det appen sendte, ellers da snarveien ble skrevet). */
  endret: string;
  /** Valgfritt: et kort utdrag av teksten, vist på kortet i Drive. */
  utdrag?: string;
}

/** Største snarveifil vi leser. Ekte snarveier er under 2 kB. */
export const MAKS_BYTES = 16 * 1024;
const MAKS_TITTEL = 200;
const MAKS_UTDRAG = 500;
const MAKS_URL = 2000;
const MAKS_ID = 200;

/** Hvilken app en fil hører til, ut fra endelsen (eller MIME-typen). */
export function snarveiAppFor(name: string, mime?: string | null): SnarveiApp | null {
  const n = name.toLowerCase();
  for (const a of Object.values(SNARVEI_APPER)) if (n.endsWith(a.ext) || mime === a.mime) return a.id;
  return null;
}

/** Bare http(s), ingen brukernavn/passord i adressen. Gir den normaliserte adressen, eller null. */
export function trygAdresse(v: unknown): URL | null {
  if (typeof v !== 'string' || !v || v.length > MAKS_URL) return null;
  let u: URL;
  try {
    u = new URL(v);
  } catch {
    return null;
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
  if (u.username || u.password) return null;
  return u;
}

const ren = (s: string, max: number) => s.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

/** Leser og sjekker en snarvei (fra filinnhold eller et objekt). Gir null hvis den ikke er gyldig. */
export function lesSnarvei(input: string | Buffer | unknown): Snarvei | null {
  let o: any = input;
  if (typeof input === 'string' || Buffer.isBuffer(input)) {
    const s = String(input);
    if (s.length > MAKS_BYTES) return null;
    try {
      o = JSON.parse(s);
    } catch {
      return null;
    }
  }
  if (!o || typeof o !== 'object' || Array.isArray(o)) return null;
  if (o.skjold !== 'snarvei' || o.v !== 1 || !erSnarveiApp(o.app)) return null;
  if (typeof o.id !== 'string' || !o.id.trim() || o.id.length > MAKS_ID) return null;
  const url = trygAdresse(o.url);
  if (!url) return null;
  const tittel = typeof o.tittel === 'string' ? ren(o.tittel, MAKS_TITTEL) : '';
  const endret = typeof o.endret === 'string' && !Number.isNaN(Date.parse(o.endret)) ? new Date(o.endret).toISOString() : new Date(0).toISOString();
  const s: Snarvei = { skjold: 'snarvei', v: 1, app: o.app, id: o.id.trim(), url: url.href, tittel: tittel || 'Uten tittel', endret };
  if (typeof o.utdrag === 'string' && o.utdrag.trim()) s.utdrag = ren(o.utdrag, MAKS_UTDRAG);
  return s;
}

/** Innholdet i snarveifilen (pen JSON med linjeskift på slutten, så den er lesbar på disken). */
export function skrivSnarvei(s: Snarvei): string {
  const { skjold, v, app, id, url, tittel, endret, utdrag } = s;
  return `${JSON.stringify({ skjold, v, app, id, url, tittel, endret, ...(utdrag ? { utdrag } : {}) }, null, 2)}\n`;
}

/** Filnavnet for en tittel: tegn som ikke virker i filnavn byttes ut, og endelsen legges til. */
export function snarveiFilnavn(tittel: string, app: SnarveiApp): string {
  const ext = SNARVEI_APPER[app].ext;
  let n = ren(tittel, 120).replace(/[/\\:*?"<>|]/g, '-').replace(/^\.+/, '').trim();
  if (!n || n === '.' || n === '..') n = 'Uten tittel';
  return n + ext;
}

/** Tittelen som vises: filnavnet uten endelsen. */
export function snarveiTittel(name: string): string {
  const app = snarveiAppFor(name);
  return app ? name.slice(0, -SNARVEI_APPER[app].ext.length) : name;
}

/**
 * Listen med adresser der en app kjører (fra innstillingene eller miljøet), normalisert: bare http(s), uten
 * avsluttende skråstrek, uten søk og fragment. Ugyldige linjer hoppes over.
 */
export function adresseliste(v: unknown): string[] {
  const raw = Array.isArray(v) ? v : typeof v === 'string' ? v.split(/[\s,]+/) : [];
  const out: string[] = [];
  for (const x of raw) {
    const u = trygAdresse(typeof x === 'string' ? x.trim() : '');
    if (!u) continue;
    const s = `${u.origin}${u.pathname.replace(/\/+$/, '')}`;
    if (!out.includes(s)) out.push(s);
  }
  return out.slice(0, 10);
}

/**
 * Hører adressen til en av appens kjente adresser? Samme opphav (protokoll, vert og port) og samme sti eller under.
 * Slik kan ingen lage snarveier (eller bli sendt videre) til fremmede sider.
 */
export function adresseTillatt(url: string, baser: string[]): boolean {
  const u = trygAdresse(url);
  if (!u) return false;
  for (const b of baser) {
    const base = trygAdresse(b);
    if (!base || base.origin !== u.origin) continue;
    const sti = base.pathname.replace(/\/+$/, '');
    if (!sti || u.pathname === sti || u.pathname.startsWith(`${sti}/`)) return true;
  }
  return false;
}

/** Adressen som lager et nytt dokument i appen og legger snarveien i mappa (Drive → appen). */
export function nyDokumentAdresse(base: string, o: { tittel?: string; mappe?: string; drive: string }): string {
  const u = new URL(`${base.replace(/\/+$/, '')}/`);
  u.searchParams.set('ny', '1');
  if (o.tittel) u.searchParams.set('tittel', o.tittel);
  if (o.mappe) u.searchParams.set('drive_mappe', o.mappe);
  u.searchParams.set('drive', o.drive);
  return u.href;
}

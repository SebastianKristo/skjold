import type { Entry } from './types';

// Snarveier til Skjold Skriv og Skjold Notat (docs/KONTRAKT.md, «Snarveier til Skriv og Notat»).
// En snarvei er en liten JSON-fil. Appen viser den som et dokument og åpner det i riktig app.

export const SNARVEI = {
  skriv: { ext: '.skjold-skriv', mime: 'application/vnd.skjold.skriv+json', navn: 'Skriv', produkt: 'Skjold Skriv', farge: '#7a8cff' },
  notat: { ext: '.skjold-notat', mime: 'application/vnd.skjold.notat+json', navn: 'Notat', produkt: 'Skjold Notat', farge: '#5fb3a1' },
} as const;
export type SnarveiApp = keyof typeof SNARVEI;

export function snarveiApp(e: Pick<Entry, 'type' | 'name' | 'mime'>): SnarveiApp | null {
  if (e.type !== 'file') return null;
  const n = e.name.toLowerCase();
  for (const k of ['skriv', 'notat'] as const) if (n.endsWith(SNARVEI[k].ext) || e.mime === SNARVEI[k].mime) return k;
  return null;
}

/** Navnet som vises: «Rapport», ikke «Rapport.skjold-skriv». */
export function visNavn(e: Pick<Entry, 'type' | 'name' | 'mime'>): string {
  const a = snarveiApp(e);
  return a && e.name.toLowerCase().endsWith(SNARVEI[a].ext) ? e.name.slice(0, -SNARVEI[a].ext.length) : e.name;
}

/** Bare http(s) uten brukernavn/passord. */
export function trygUrl(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  try {
    const u = new URL(v);
    return (u.protocol === 'https:' || u.protocol === 'http:') && !u.username && !u.password ? u.href : null;
  } catch {
    return null;
  }
}

export interface SnarveiSvar { app: SnarveiApp; url: string; tittel: string; kjent: boolean; produkt: string }

/** Svaret fra GET /api/snarvei, sjekket. Null hvis adressen ikke kan åpnes. */
export function lesSnarveiSvar(r: unknown): SnarveiSvar | null {
  const o = r as Record<string, unknown> | null;
  if (!o || (o.app !== 'skriv' && o.app !== 'notat')) return null;
  const url = trygUrl(o.url);
  if (!url) return null;
  const app = o.app as SnarveiApp;
  return { app, url, tittel: typeof o.tittel === 'string' ? o.tittel : 'Uten tittel', kjent: o.kjent === true, produkt: SNARVEI[app].produkt };
}

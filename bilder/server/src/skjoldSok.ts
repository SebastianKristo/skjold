/**
 * Søk i hele Skjold: ren logikk for GET /api/skjold/search (routes/skjoldSok.ts). Uten database.
 * Formatet er felles for appene: {"items":[{"title","sub","why","url","at"}]}. Bilder har ingen opptak med
 * tidspunkt, så «at» er aldri med.
 */

export interface Treff { title: string; sub: string; why: string; url: string }

export const STANDARD = 6;
export const HOYST = 20;

/** Antall treff: standard 6, høyst 20. Alt annet enn et positivt tall gir standarden. */
export function antall(limit: unknown): number {
  const n = Math.floor(Number(limit));
  return Number.isFinite(n) && n >= 1 ? Math.min(HOYST, n) : STANDARD;
}

const MANEDER = ['januar', 'februar', 'mars', 'april', 'mai', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'desember'];
const KORT = ['jan.', 'feb.', 'mars', 'apr.', 'mai', 'juni', 'juli', 'aug.', 'sep.', 'okt.', 'nov.', 'des.'];
const to = (n: number) => String(n).padStart(2, '0');
const dag = (y: number, m: number, d: number) => `${y}-${to(m)}-${to(d)}`;

/**
 * Er søket en dato? Gir perioden som [fra, til) i lokal tid, eller null.
 * Kjenner: «2024», «2024-12», «2024-12-24», «24.12.2024», «desember 2024» og «24. desember 2024».
 */
export function periode(q: string): { fra: string; til: string } | null {
  const s = q.trim().toLowerCase().replace(/\s+/g, ' ');
  let y = 0, m = 0, d = 0, t: RegExpExecArray | null;
  if ((t = /^(\d{4})(?:-(\d{1,2})(?:-(\d{1,2}))?)?$/.exec(s))) { y = +t[1]!; m = +(t[2] ?? 0); d = +(t[3] ?? 0); if ((t[2] && !m) || (t[3] && !d)) return null; }
  else if ((t = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(s))) { d = +t[1]!; m = +t[2]!; y = +t[3]!; if (!d || !m) return null; }
  else if ((t = /^(?:(\d{1,2})\.? )?([a-zæøå]+) (\d{4})$/.exec(s))) {
    m = MANEDER.indexOf(t[2]!) + 1;
    if (!m) return null;
    d = +(t[1] ?? 0); y = +t[3]!;
    if (t[1] && !d) return null;
  } else return null;
  if (y < 1900 || y > 2100 || m > 12) return null;
  if (!m) return { fra: dag(y, 1, 1), til: dag(y + 1, 1, 1) };
  if (!d) return { fra: dag(y, m, 1), til: m === 12 ? dag(y + 1, 1, 1) : dag(y, m + 1, 1) };
  const neste = new Date(Date.UTC(y, m - 1, d));
  if (neste.getUTCMonth() !== m - 1) return null; // 31. februar finnes ikke.
  neste.setUTCDate(d + 1);
  return { fra: dag(y, m, d), til: neste.toISOString().slice(0, 10) };
}

/** «24. des. 2024» fra en lokal dato («2024-12-24 …»). Tom når datoen mangler. */
export function datotekst(lokal: unknown): string {
  const t = /^(\d{4})-(\d{2})-(\d{2})/.exec(lokal instanceof Date ? lokal.toISOString() : String(lokal ?? ''));
  return t ? `${+t[3]!}. ${KORT[+t[2]! - 1]} ${t[1]}` : '';
}

/** Linjen under tittelen: delene som finnes, med prikk mellom. */
export const linje = (...deler: (string | null | undefined | false)[]) => deler.filter(Boolean).join(' · ');

export const bilderTekst = (n: number) => (n === 1 ? '1 bilde' : `${n} bilder`);

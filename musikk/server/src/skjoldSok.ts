/*
 * Søk i hele Skjold (SKJOLD-SOK-15): gjør Musikk sitt eget søk om til det felles svaret
 * {"items":[{"title","sub","why","url","at"}]}.
 *
 * Ren logikk uten nett og database. Den som kaller, henter treffene som den innloggede brukeren,
 * så et svar aldri inneholder noe brukeren ikke selv kan åpne. Søkeord og innhold logges ikke.
 * Ruta er ikke registrert ennå: Musikk-serveren kan ikke kontrollere nøkkelen fra Skjold OS i dag.
 */

export interface SokTreff { title: string; sub: string; why: 'navn' | 'tekst'; url: string; at?: number }
export interface SokSvar { items: SokTreff[] }

export interface SokGrunnlag {
  tracks?: { id: string; title: string; artist?: string; album?: string; albumId?: string }[];
  albums?: { id: string; title: string; artist?: string }[];
  artists?: { id: string; name: string }[];
  playlists?: { id: string; name: string; owner?: string }[];
  episodes?: { podcastId: string; title: string; podcast?: string }[];
}

export const STANDARD = 6;
export const MAKS = 20;

/** Antall treff: standard 6, høyst 20. Ugyldig verdi gir standarden. */
export function grense(limit: unknown): number {
  const n = Math.floor(Number(limit));
  return Number.isFinite(n) && n >= 1 ? Math.min(n, MAKS) : STANDARD;
}

/** Søkeordet slik det brukes. Tomt betyr tom liste. */
export const sokeord = (q: unknown): string => (typeof q === 'string' ? q.trim().slice(0, 200) : '');

const linje = (...deler: (string | undefined)[]) => deler.map((d) => (d ?? '').trim()).filter(Boolean).join(' · ');
const sti = (del: string, id: string) => `/${del}/${encodeURIComponent(id)}`;

/**
 * Setter sammen svaret. Rekkefølgen er én av hver type om gangen (sang, album, artist, spilleliste, episode),
 * så et kort svar ikke fylles av bare sanger. `base` er adressen appen åpnes på, uten skråstrek til slutt.
 */
export function byggSvar(q: unknown, limit: unknown, funn: SokGrunnlag, base = ''): SokSvar {
  if (!sokeord(q)) return { items: [] };
  const rot = base.replace(/\/+$/, '');
  const lister: SokTreff[][] = [
    (funn.tracks ?? []).map((t) => ({ title: t.title, sub: linje(t.artist, t.album), why: 'navn' as const, url: rot + (t.albumId ? sti('album', t.albumId) : `/search?q=${encodeURIComponent(t.title)}`) })),
    (funn.albums ?? []).map((a) => ({ title: a.title, sub: linje(a.artist, 'Album'), why: 'navn' as const, url: rot + sti('album', a.id) })),
    (funn.artists ?? []).map((a) => ({ title: a.name, sub: 'Artist', why: 'navn' as const, url: rot + sti('artist', a.id) })),
    (funn.playlists ?? []).map((p) => ({ title: p.name, sub: linje('Spilleliste', p.owner), why: 'navn' as const, url: rot + sti('playlist', p.id) })),
    (funn.episodes ?? []).map((e) => ({ title: e.title, sub: linje(e.podcast, 'Podkast'), why: 'navn' as const, url: rot + sti('podcast', e.podcastId) })),
  ];
  const maks = grense(limit);
  const items: SokTreff[] = [];
  for (let i = 0; items.length < maks && lister.some((l) => i < l.length); i++) {
    for (const l of lister) if (i < l.length && items.length < maks && l[i]!.title.trim()) items.push(l[i]!);
  }
  return { items };
}

import { SLAG, type Slag } from './filtyper';

// «Ny» i appen: Dokument, Regneark og Presentasjon, og malene Drive har for hver (GET /api/kontor/maler).
// Den tomme malen står alltid først, også når serveren er eldre og ikke har galleriet.

export interface Mal {
  id: string;
  slag: Slag;
  navn: string;
  beskrivelse?: string;
  /** Adressen til bildet av første side, relativ til serveren (/api/kontor/maler/<id>/bilde). */
  bilde?: string | null;
}

export const NY: Slag[] = ['dokument', 'regneark', 'presentasjon'];

/** Den tomme malen for et slag (samme id som i Drive: «dokument-tom»). */
export const tomMal = (slag: Slag): Mal => ({
  id: `${slag}-tom`,
  slag,
  navn: slag === 'presentasjon' ? 'Tom presentasjon' : slag === 'regneark' ? 'Tomt regneark' : 'Tomt dokument',
  bilde: null,
});

/** Navnet filen får når du ikke skriver noe (Drive legger til «(2)» osv. når det er tatt). */
export const standardNavn = (mal: Mal) => (mal.id === tomMal(mal.slag).id ? `${SLAG[mal.slag].navn} uten navn` : mal.navn);

/** Malene for et slag, med den tomme først. Svaret fra serveren kan mangle, være for et annet slag eller ha dubletter. */
export function malerFor(slag: Slag, fraServer: unknown): Mal[] {
  const liste = Array.isArray((fraServer as { maler?: unknown })?.maler) ? (fraServer as { maler: unknown[] }).maler : [];
  const sett = new Set<string>();
  const ut: Mal[] = [];
  const tom = tomMal(slag);
  for (const x of liste) {
    const m = x as Partial<Mal>;
    if (!m || typeof m.id !== 'string' || m.slag !== slag || sett.has(m.id)) continue;
    sett.add(m.id);
    ut.push({ id: m.id, slag, navn: String(m.navn ?? m.id), beskrivelse: m.beskrivelse ? String(m.beskrivelse) : undefined, bilde: typeof m.bilde === 'string' ? m.bilde : null });
  }
  const i = ut.findIndex((m) => m.id === tom.id);
  if (i > 0) ut.unshift(...ut.splice(i, 1));
  return i === -1 ? [tom, ...ut] : ut;
}

/** Kroppen til POST /api/kontor/ny. Den tomme malen sendes uten `mal`, så eldre servere forstår den. */
export function nyKropp(mal: Mal, mappe: string, navn?: string) {
  const n = navn?.trim();
  return { slag: mal.slag, mappe, ...(mal.id !== tomMal(mal.slag).id ? { mal: mal.id } : {}), ...(n ? { navn: n } : {}) };
}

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

// ---------- «Ny»-fanen: kategoriene ----------

/** Er dette den tomme malen (kortet med +)? */
export const erTom = (m: Mal) => m.id === tomMal(m.slag).id;

export interface Kategori { id: string; tittel: string; maler: Mal[] }

/**
 * Kategoriene for hvert program, og ordene i id-en eller navnet som hører til dem. Malene selv kommer fra Drive.
 * Første som passer, gjelder (rekkefølgen betyr noe: «prosjektplan» er Planlegging i Regneark, Rapport i Presentasjon).
 */
export const KATEGORIER: Record<Slag, { id: string; tittel: string; ord: RegExp }[]> = {
  dokument: [
    { id: 'brev', tittel: 'Brev', ord: /brev|søknad|soknad|invitasjon|takk/i },
    { id: 'rapporter', tittel: 'Rapporter', ord: /rapport|status|referat|analyse|oppgave|prosjekt/i },
    { id: 'cv', tittel: 'CV', ord: /(^|[-\s])cv($|[-\s])|resym/i },
    { id: 'planlegging', tittel: 'Planlegging', ord: /kalender|plan|notat|møte|mote|timeliste|budsjett|gjøremål|gjoremal|agenda/i },
  ],
  regneark: [
    { id: 'budsjett', tittel: 'Budsjett', ord: /budsjett|økonomi|okonomi|faktura|regnskap|kostnad|utgift|inntekt|lån|lan|sparing/i },
    { id: 'lister', tittel: 'Lister', ord: /(^|[-\s])liste|gjøremål|gjoremal|oversikt|inventar|kontakt|handle|sjekk|logg/i },
    { id: 'planlegging', tittel: 'Planlegging', ord: /plan|kalender|timeliste|tidsplan|vakt|møte|mote|prosjekt|uke|måned|maned|skjema/i },
  ],
  presentasjon: [
    { id: 'rapport', tittel: 'Rapport', ord: /rapport|status|prosjekt|resultat|kvartal|årsmøte|arsmote|oppsummering/i },
    { id: 'pitch', tittel: 'Pitch', ord: /pitch|salg|idé|(^|[-\s])ide($|[-\s])|investor|lansering|produkt|forslag/i },
    { id: 'undervisning', tittel: 'Undervisning', ord: /undervisning|kurs|leksjon|foredrag|skole|time|opplæring|opplaering|workshop/i },
    { id: 'temaer', tittel: 'Temaer', ord: /mørk|mork|(^|[-\s])lys($|[-\s])|tema/i },
  ],
};

/** Kategorien til en mal i programmet sitt (første som passer), ellers «andre». */
export function kategoriFor(m: Mal): string {
  const tekst = `${m.id.replace(/^(dokument|regneark|presentasjon)-/, '')} ${m.navn}`;
  return (KATEGORIER[m.slag] ?? []).find((k) => k.ord.test(tekst))?.id ?? 'andre';
}

/** Anbefalt: de tomme først, så de første malene fra hvert program (høyst fire per program). */
function anbefalt(maler: Mal[], slag: Slag[]): Mal[] {
  const ut: Mal[] = [];
  for (const s of slag) {
    const egne = maler.filter((m) => m.slag === s);
    ut.push(...egne.filter(erTom), ...egne.filter((m) => !erTom(m)).slice(0, slag.length > 1 ? 2 : 4));
  }
  return ut;
}

/**
 * Radene i «Ny»: Anbefalt først. Appene med ett program får kategoriene til programmet (Dokument: Brev, Rapporter,
 * CV, Planlegging; Regneark: Budsjett, Lister, Planlegging; Presentasjon: Rapport, Pitch, Undervisning, Temaer) som
 * har maler, og Flere maler. Skjold Kontor (alle tre) får én rad per program. Tomme kategorier vises ikke.
 */
export function kategorier(maler: Mal[], slag: Slag[]): Kategori[] {
  const ut: Kategori[] = [{ id: 'anbefalt', tittel: 'Anbefalt', maler: anbefalt(maler, slag) }];
  if (slag.length > 1) {
    const flertall: Record<Slag, string> = { dokument: 'Dokumenter', regneark: 'Regneark', presentasjon: 'Presentasjoner' };
    for (const s of slag) ut.push({ id: s, tittel: flertall[s], maler: maler.filter((m) => m.slag === s) });
  } else {
    const ekte = maler.filter((m) => !erTom(m));
    for (const k of KATEGORIER[slag[0]!] ?? []) ut.push({ id: k.id, tittel: k.tittel, maler: ekte.filter((m) => kategoriFor(m) === k.id) });
    ut.push({ id: 'andre', tittel: 'Flere maler', maler: ekte.filter((m) => kategoriFor(m) === 'andre') });
  }
  return ut.filter((k) => k.maler.length > 0);
}

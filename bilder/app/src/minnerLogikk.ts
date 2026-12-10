// Minner og deling: skjermspareren «På denne dagen», automatisk deling med personer og fotobok som PDF.
// Tolking av svarene fra serveren (bilder/docs/KONTRAKT.md, «Minner og deling») og valgene i skjermene.
// Ingen React Native her, så det kan testes med node --test.

/* eslint-disable @typescript-eslint/no-explicit-any */
type Raw = any;

export interface Skjermsparer {
  id: string;
  navn: string;
  albumIds: string[];
  personIds: string[];
  skjulPrivate: boolean;
  intervallS: number;
  sistSett: string | null;
  /** Bare når enheten nettopp er laget, eller har fått ny nøkkel. */
  token?: string;
  /** «/skjermsparer?enhet=…&token=…» (bare sammen med token). */
  side?: string;
}

export interface SkjermsparerBilde {
  id: string;
  tekst: string;
  kilde: 'dagen' | 'favoritt' | 'nylig';
}

export interface Delingsregel {
  id: string;
  navn: string;
  personIds: string[];
  personer: { id: string; navn: string }[];
  krav: 'noen' | 'alle';
  album: { id: string; navn: string } | null;
  mottakere: { id: string; navn: string }[];
  pauset: boolean;
  delt: number;
  sistKjort: string | null;
  lagtTil?: number;
}

const ider = (v: Raw): string[] => (Array.isArray(v) ? v.map(String).filter(Boolean) : []);
const tekst = (v: Raw): string | null => (v === undefined || v === null || v === '' ? null : String(v));

export function normSkjermsparer(r: Raw): Skjermsparer {
  return {
    id: String(r?.id ?? ''),
    navn: tekst(r?.name) ?? 'Skjermsparer',
    albumIds: ider(r?.album_ids),
    personIds: ider(r?.person_ids),
    skjulPrivate: r?.skjul_private !== false,
    intervallS: Number(r?.intervall_s) > 0 ? Number(r.intervall_s) : 15,
    sistSett: tekst(r?.last_seen_at),
    ...(r?.token ? { token: String(r.token), side: tekst(r.side) ?? undefined } : {}),
  };
}

export function normSkjermsparerBilder(r: Raw): SkjermsparerBilde[] {
  const liste = Array.isArray(r?.bilder) ? r.bilder : [];
  return liste
    .filter((b: Raw) => b?.id)
    .map((b: Raw) => ({ id: String(b.id), tekst: String(b.tekst ?? ''), kilde: b.kilde === 'favoritt' || b.kilde === 'nylig' ? b.kilde : 'dagen' }));
}

export function normRegel(r: Raw): Delingsregel {
  const personer = (Array.isArray(r?.personer) ? r.personer : []).map((p: Raw) => ({ id: String(p.id), navn: tekst(p.name)?.trim() || 'Uten navn' }));
  return {
    id: String(r?.id ?? ''),
    navn: tekst(r?.name) ?? 'Automatisk deling',
    personIds: ider(r?.person_ids),
    personer,
    krav: r?.krav === 'alle' ? 'alle' : 'noen',
    album: r?.album?.id ? { id: String(r.album.id), navn: String(r.album.name ?? 'Album') } : null,
    mottakere: (Array.isArray(r?.mottakere) ? r.mottakere : []).map((m: Raw) => ({ id: String(m.user_id ?? m.id), navn: tekst(m.name) || tekst(m.email) || 'Bruker' })),
    pauset: Boolean(r?.pauset),
    delt: Number(r?.delt) || 0,
    sistKjort: tekst(r?.sist_kjort),
    ...(r?.lagt_til !== undefined ? { lagtTil: Number(r.lagt_til) || 0 } : {}),
  };
}

/** Linja under regelen: «Deles med Kari og Per · 12 bilder · på pause». */
export function regelUndertekst(r: Delingsregel): string {
  const hvem = r.mottakere.length ? `Deles med ${listeTekst(r.mottakere.map((m) => m.navn))}` : r.album ? `I «${r.album.navn}»` : 'Albumet er slettet';
  const antall = `${r.delt} ${r.delt === 1 ? 'bilde' : 'bilder'}`;
  return [hvem, antall, r.pauset ? 'på pause' : null].filter(Boolean).join(' · ');
}

/** «Kari», «Kari og Per», «Kari, Per og Ola». */
export function listeTekst(navn: string[]): string {
  if (navn.length <= 1) return navn[0] ?? '';
  return `${navn.slice(0, -1).join(', ')} og ${navn[navn.length - 1]}`;
}

/** Hele adressen til skjermsparer-siden (for TV-en), fra serveradressen og `side` fra serveren. */
export function skjermsparerAdresse(server: string, side: string): string {
  return `${server.replace(/\/+$/, '')}${side.startsWith('/') ? side : `/${side}`}`;
}

// ---------- fotobok ----------

export type FotobokMal = 'enkel' | 'kollasj' | 'ett-per-side';
export type FotobokFormat = 'a4' | 'kvadrat';

export const MALER: { id: FotobokMal; navn: string; om: string }[] = [
  { id: 'enkel', navn: 'Enkel', om: 'To bilder per side, med dato og sted' },
  { id: 'kollasj', navn: 'Kollasj', om: 'Mange bilder i et rutenett' },
  { id: 'ett-per-side', navn: 'Ett per side', om: 'Store bilder, ett på hver side' },
];

export const FORMATER: { id: FotobokFormat; navn: string }[] = [
  { id: 'a4', navn: 'A4' },
  { id: 'kvadrat', navn: 'Kvadrat' },
];

export interface FotobokValg {
  kilde: 'album' | 'tidsrom';
  albumId?: string | null;
  fra?: string;
  til?: string;
  mal: FotobokMal;
  format: FotobokFormat;
  tittel?: string;
}

const DATO = /^\d{4}-\d{2}-\d{2}$/;

/** Feilen i valgene (vises under knappen), eller null når de er gode nok. */
export function fotobokFeil(v: FotobokValg): string | null {
  if (v.kilde === 'album') return v.albumId ? null : 'Velg et album.';
  const fra = (v.fra ?? '').trim();
  const til = (v.til ?? '').trim();
  if (!DATO.test(fra) || !DATO.test(til) || !Number.isFinite(Date.parse(fra)) || !Number.isFinite(Date.parse(til))) return 'Skriv datoene som ÅÅÅÅ-MM-DD.';
  if (fra > til) return 'Fra-datoen må være før til-datoen.';
  return null;
}

/** Spørringen til GET /api/fotobok.pdf. */
export function fotobokQuery(v: FotobokValg): Record<string, string> {
  const q: Record<string, string> = { mal: v.mal, format: v.format };
  if (v.kilde === 'album' && v.albumId) q.album_id = v.albumId;
  else {
    q.fra = (v.fra ?? '').trim();
    q.til = (v.til ?? '').trim();
  }
  const t = v.tittel?.trim();
  if (t) q.tittel = t;
  return q;
}

/** Filnavnet PDF-en lagres som på telefonen. */
export function fotobokFilnavn(tittel: string | undefined): string {
  const t = (tittel ?? '').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim();
  return `${t || 'Fotobok'}.pdf`;
}

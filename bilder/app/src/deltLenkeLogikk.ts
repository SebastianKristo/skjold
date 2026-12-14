// Delte lenker (/s/<nøkkel>): det som kan testes uten React. Siden ligger i app/s/[token].tsx.
// Serverens offentlige delings-API: GET /api/shared/<nøkkel> og /api/shared/<nøkkel>/assets/<id>/<thumb|preview|video|original>
// (bilder/server/src/routes/shared.ts). Svaret har `access`, som må med på bildeadressene når lenken har passord.

export interface DeltBilde {
  id: string;
  type: 'image' | 'video';
  navn: string;
  bredde: number | null;
  hoyde: number | null;
  tatt: string | null;
}

export interface DeltInnhold {
  tittel: string;
  beskrivelse: string;
  eier: string;
  nedlasting: boolean;
  utloper: string | null;
  access: string;
  bilder: DeltBilde[];
}

/** Nøkkelen i adressen: bare tegnene serveren lager (randomKey), ellers null. */
export function rensNokkel(token: unknown): string | null {
  const t = Array.isArray(token) ? token[0] : token;
  return typeof t === 'string' && /^[A-Za-z0-9_-]{6,128}$/.test(t) ? t : null;
}

const tall = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null);

/** Gjør svaret fra GET /api/shared/<nøkkel> om til det siden viser. Tåler felt som mangler. */
export function lesDelt(j: unknown): DeltInnhold {
  const o = (j && typeof j === 'object' ? j : {}) as Record<string, unknown>;
  const album = (o.album && typeof o.album === 'object' ? o.album : null) as { name?: unknown; description?: unknown } | null;
  const liste = Array.isArray(o.assets) ? o.assets : [];
  const bilder: DeltBilde[] = liste
    .filter((a): a is Record<string, unknown> => Boolean(a) && typeof a === 'object' && typeof (a as { id?: unknown }).id === 'string')
    .map((a) => ({
      id: String(a.id),
      type: a.type === 'video' ? 'video' : 'image',
      navn: typeof a.original_name === 'string' ? a.original_name : '',
      bredde: tall(a.width),
      hoyde: tall(a.height),
      tatt: typeof a.local_taken_at === 'string' ? a.local_taken_at : typeof a.taken_at === 'string' ? a.taken_at : null,
    }));
  const albumNavn = album && typeof album.name === 'string' ? album.name.trim() : '';
  const beskrivelse = typeof o.description === 'string' && o.description.trim() ? o.description.trim()
    : album && typeof album.description === 'string' ? album.description.trim() : '';
  return {
    tittel: albumNavn || antallTekst(bilder),
    beskrivelse,
    eier: typeof o.owner_name === 'string' ? o.owner_name.trim() : '',
    nedlasting: o.allow_download !== false,
    utloper: typeof o.expires_at === 'string' ? o.expires_at : null,
    access: typeof o.access === 'string' ? o.access : '',
    bilder,
  };
}

/** «Et bilde», «3 bilder», «2 bilder og 1 video». */
export function antallTekst(bilder: { type: string }[]): string {
  const v = bilder.filter((b) => b.type === 'video').length;
  const b = bilder.length - v;
  if (!bilder.length) return 'Ingen bilder';
  if (!v) return b === 1 ? 'Et bilde' : `${b} bilder`;
  if (!b) return v === 1 ? 'En video' : `${v} videoer`;
  return `${b} ${b === 1 ? 'bilde' : 'bilder'} og ${v} ${v === 1 ? 'video' : 'videoer'}`;
}

export type Fil = 'thumb' | 'preview' | 'video' | 'original';

/** Adressen til et delt bilde. `access` er med alltid (den er tom og ufarlig når lenken er uten passord). */
export function filAdresse(base: string, nokkel: string, id: string, fil: Fil, access: string): string {
  const a = access ? `?access=${encodeURIComponent(access)}` : '';
  return `${base}/api/shared/${encodeURIComponent(nokkel)}/assets/${encodeURIComponent(id)}/${fil}${a}`;
}

/** Adressen til selve delingen, med passord når det er skrevet inn. */
export function deltAdresse(base: string, nokkel: string, passord?: string): string {
  return `${base}/api/shared/${encodeURIComponent(nokkel)}${passord ? `?password=${encodeURIComponent(passord)}` : ''}`;
}

export type DeltFeil = { slag: 'passord'; melding: string } | { slag: 'borte' | 'utlopt' | 'nett' | 'annet'; melding: string };

/** Feilsvar fra serveren som tekst på norsk. 401 med password_required betyr at siden skal be om passord. */
export function tolkFeil(status: number, body: unknown): DeltFeil {
  const b = (body && typeof body === 'object' ? body : {}) as { error?: unknown; password_required?: unknown };
  const m = typeof b.error === 'string' ? b.error : '';
  if (status === 401 || (status === 429 && b.password_required)) return { slag: 'passord', melding: m || 'Lenken er beskyttet med passord' };
  if (status === 404) return { slag: 'borte', melding: 'Lenken finnes ikke lenger. Kanskje den er slettet, eller adressen er skrevet feil.' };
  if (status === 410) return { slag: 'utlopt', melding: 'Lenken er utløpt. Be den som delte den om en ny.' };
  if (status === 0) return { slag: 'nett', melding: 'Får ikke kontakt med serveren. Sjekk nettet og prøv igjen.' };
  return { slag: 'annet', melding: m || `Serveren svarte ${status}. Prøv igjen om litt.` };
}

/** «Lenken virker til 1. januar 2027.», eller ''. */
export function utloperTekst(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return '';
  try {
    return `Lenken virker til ${new Intl.DateTimeFormat('nb-NO', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Oslo' }).format(d)}.`;
  } catch {
    return `Lenken virker til ${d.toISOString().slice(0, 10)}.`;
  }
}

/** Antall kolonner i rutenettet for en bredde (minst 3, ruter på rundt 140–220 punkter). */
export function kolonner(bredde: number): number {
  if (!Number.isFinite(bredde) || bredde <= 0) return 3;
  return Math.max(3, Math.min(8, Math.round(bredde / (bredde < 700 ? 130 : 210))));
}

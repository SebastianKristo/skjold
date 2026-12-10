import { HttpError } from '../http.js';
import { normPath } from '../store.js';

/**
 * Sortering i skanne-innboksen: hvilke ord i teksten som sender et dokument til hvilken mappe, og hva fila skal
 * hete (`<dato> - <type> - <avsender>.pdf`). Ren logikk uten disk og database, så den er lett å teste.
 */

export interface Regel {
  id: string;
  /** Typen dokument, brukes i filnavnet («Faktura»). */
  navn: string;
  /** Ord eller uttrykk som peker på typen. Store og små bokstaver er likegyldig. */
  nokkelord: string[];
  /** Mappa i Drive, f.eks. «/Økonomi/Fakturaer». */
  mappe: string;
}

export interface SkannOppsett {
  regler: Regel[];
  /** Hit går alt som ikke passer noen regel. */
  standard_mappe: string;
}

export const STANDARD_INNBOKS = '/Innboks';

export const STANDARD_REGLER: Regel[] = [
  { id: 'faktura', navn: 'Faktura', nokkelord: ['faktura', 'fakturanr', 'kid', 'forfallsdato', 'å betale', 'betalingsfrist'], mappe: '/Økonomi/Fakturaer' },
  { id: 'kvittering', navn: 'Kvittering', nokkelord: ['kvittering', 'kassalapp', 'salgskvittering', 'bankterminal', 'kortbetaling', 'vekslepenger'], mappe: '/Økonomi/Kvitteringer' },
  { id: 'lonnsslipp', navn: 'Lønnsslipp', nokkelord: ['lønnsslipp', 'lønnsspesifikasjon', 'feriepenger', 'forskuddstrekk', 'skattetrekk', 'brutto lønn'], mappe: '/Økonomi/Lønn' },
  { id: 'forsikring', navn: 'Forsikring', nokkelord: ['forsikring', 'forsikringsbevis', 'polise', 'egenandel', 'skademelding'], mappe: '/Forsikring' },
  { id: 'skatt', navn: 'Skatt', nokkelord: ['skattemelding', 'skatteoppgjør', 'skatteetaten', 'skattekort'], mappe: '/Økonomi/Skatt' },
];

export const standardOppsett = (): SkannOppsett => ({ regler: STANDARD_REGLER.map((r) => ({ ...r, nokkelord: [...r.nokkelord] })), standard_mappe: STANDARD_INNBOKS });

const MAKS_REGLER = 100;
const MAKS_ORD = 50;

/** Sjekker og rydder et oppsett fra web. Kaster 400 med en forklaring ved feil. */
export function sjekkOppsett(v: unknown): SkannOppsett {
  const o = (v ?? {}) as Record<string, unknown>;
  if (!Array.isArray(o.regler)) throw new HttpError(400, 'regler må være en liste');
  if (o.regler.length > MAKS_REGLER) throw new HttpError(400, `Høyst ${MAKS_REGLER} regler`);
  const brukt = new Set<string>();
  const regler = o.regler.map((x, i): Regel => {
    const r = (x ?? {}) as Record<string, unknown>;
    const navn = String(r.navn ?? '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
    if (!navn) throw new HttpError(400, `Regel ${i + 1} mangler navn`);
    const ord = (Array.isArray(r.nokkelord) ? r.nokkelord : String(r.nokkelord ?? '').split(','))
      .map((w) => String(w).replace(/\s+/g, ' ').trim().toLowerCase().slice(0, 60))
      .filter(Boolean);
    const unike = [...new Set(ord)].slice(0, MAKS_ORD);
    if (!unike.length) throw new HttpError(400, `Regelen «${navn}» trenger minst ett nøkkelord`);
    const mappe = String(r.mappe ?? '').trim();
    if (!mappe) throw new HttpError(400, `Regelen «${navn}» mangler mappe`);
    let id = String(r.id ?? '').replace(/[^a-z0-9-]/gi, '').toLowerCase().slice(0, 40) || slugg(navn) || `regel-${i + 1}`;
    while (brukt.has(id)) id = `${id}-${i + 1}`;
    brukt.add(id);
    return { id, navn, nokkelord: unike, mappe: mappeSti(mappe) };
  });
  const std = String(o.standard_mappe ?? '').trim();
  return { regler, standard_mappe: std ? mappeSti(std) : STANDARD_INNBOKS };
}

function mappeSti(v: string) {
  const p = normPath(v.startsWith('/') ? v : `/${v}`);
  if (p === '/') throw new HttpError(400, 'Velg en mappe, ikke roten');
  return p;
}

const slugg = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/æ/g, 'ae').replace(/ø/g, 'o').replace(/å/g, 'a').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** Tekst for søk: små bokstaver, én mellomrom, og vanlige OCR-feil i norske bokstaver rettet litt opp. */
export const normaliser = (t: string) => t.toLowerCase().replace(/[­]/g, '').replace(/\s+/g, ' ');

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Antall treff for ett nøkkelord. Ord matches i starten av et ord («faktura» treffer «fakturadato»). */
function treff(tekst: string, ord: string): number {
  const re = new RegExp(`(^|[^\\p{L}\\p{N}])${esc(ord)}`, 'gu');
  return tekst.match(re)?.length ?? 0;
}

/**
 * Regelen som gjelder: den øverste i lista der minst ett nøkkelord treffer. Brukeren styrer rekkefølgen i web, så
 * en smal regel («Strøm») kan stå over en bred («Faktura»). Ingen treff: null.
 */
export function velgRegel(tekst: string, regler: Regel[]): Regel | null {
  const t = normaliser(tekst);
  return regler.find((r) => r.nokkelord.some((o) => treff(t, o) > 0)) ?? null;
}

const MÅNED: Record<string, number> = {
  jan: 1, januar: 1, feb: 2, februar: 2, mar: 3, mars: 3, apr: 4, april: 4, mai: 5, jun: 6, juni: 6, jul: 7, juli: 7,
  aug: 8, august: 8, sep: 9, sept: 9, september: 9, okt: 10, oktober: 10, nov: 11, november: 11, des: 12, desember: 12,
};

const iso = (å: number, m: number, d: number) => {
  if (å < 100) å += 2000;
  if (å < 1990 || å > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(å, m - 1, d));
  if (dt.getUTCMonth() !== m - 1) return null;
  return `${å}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
};

/** Alle datoer i en tekstlinje som ISO (åååå-mm-dd), i rekkefølge. */
function datoerILinje(l: string): string[] {
  const ut: { i: number; d: string }[] = [];
  for (const m of l.matchAll(/\b(\d{1,2})[./-](\d{1,2})[./-](\d{4}|\d{2})\b/g)) {
    const d = iso(Number(m[3]), Number(m[2]), Number(m[1]));
    if (d) ut.push({ i: m.index!, d });
  }
  for (const m of l.matchAll(/\b(\d{4})-(\d{2})-(\d{2})\b/g)) {
    const d = iso(Number(m[1]), Number(m[2]), Number(m[3]));
    if (d) ut.push({ i: m.index!, d });
  }
  for (const m of l.matchAll(/\b(\d{1,2})\.?\s+([a-zæøå]{3,9})\.?\s+(\d{4})\b/gi)) {
    const mnd = MÅNED[m[2]!.toLowerCase()];
    const d = mnd ? iso(Number(m[3]), mnd, Number(m[1])) : null;
    if (d) ut.push({ i: m.index!, d });
  }
  return ut.sort((a, b) => a.i - b.i).map((x) => x.d);
}

/**
 * Datoen dokumentet gjelder: først en dato på en linje med «fakturadato», «dato» eller «utstedt», ellers den
 * første datoen i teksten. Forfallsdatoer hoppes over når det finnes en annen. Gir null når ingen dato finnes.
 */
export function finnDato(tekst: string): string | null {
  const linjer = tekst.split(/\r?\n/);
  const alle: string[] = [];
  const forfall = new Set<string>();
  for (const l of linjer) {
    const d = datoerILinje(l);
    if (!d.length) continue;
    const ll = l.toLowerCase();
    if (/(faktura|utstedt|kjøps|bilags|lønns|utbetalings)dato|^\s*dato\b|\bdato\s*:/.test(ll) && !/forfall/.test(ll)) return d[0]!;
    if (/forfall|betal(es)? innen|frist/.test(ll)) d.forEach((x) => forfall.add(x));
    alle.push(...d);
  }
  return alle.find((d) => !forfall.has(d)) ?? alle[0] ?? null;
}

const SELSKAP = /\b(AS|ASA|ANS|DA|SA|BA|NUF|ENK|KF|IKS)\b\.?$/;
const IKKE_AVSENDER = /(faktura|kvittering|dato|side \d|kid|konto|org\.? ?nr|organisasjonsnummer|mva|telefon|tlf|e-?post|www\.|https?:|@|beløp|sum|totalt|kunde|til:|postboks|\d{4} [a-zæøå]+$)/i;

/**
 * Avsenderen: en linje som slutter på en selskapsform (AS, ASA, ANS …) i toppen av dokumentet, ellers linja før
 * «Org.nr», ellers den første linja med bokstaver som ikke ser ut som en etikett, adresse eller et tall.
 */
export function finnAvsender(tekst: string): string | null {
  const linjer = tekst.split(/\r?\n/).map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 40);
  const rydd = (l: string) => {
    const s = l.replace(/[\\/:*?"<>|]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 50);
    return s.length >= 2 ? s : null;
  };
  for (const l of linjer.slice(0, 25)) if (SELSKAP.test(l) && l.length <= 60 && !/^(til|kunde|mottaker)\b/i.test(l)) return rydd(l);
  const org = linjer.findIndex((l) => /org\.? ?nr|organisasjonsnummer/i.test(l));
  if (org > 0 && !IKKE_AVSENDER.test(linjer[org - 1]!)) return rydd(linjer[org - 1]!);
  for (const l of linjer.slice(0, 8)) {
    if (l.length < 3 || l.length > 50 || IKKE_AVSENDER.test(l)) continue;
    const bokstaver = (l.match(/\p{L}/gu) ?? []).length;
    if (bokstaver < 3 || bokstaver < l.length * 0.6) continue;
    return rydd(l);
  }
  return null;
}

/** Datoen i dag som åååå-mm-dd (lokal tid). */
export const iDag = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/**
 * Filnavnet: «2026-11-03 - Faktura - Strømselskapet Nord AS.pdf». Uten avsender: «2026-11-03 - Faktura.pdf».
 * Uten regel: typen er «Skannet». `tittel` fra brukeren går foran typen og avsenderen.
 */
export function lagFilnavn(o: { dato: string | null; type: string | null; avsender: string | null; tittel?: string | null; nå?: Date }): string {
  const dato = o.dato ?? iDag(o.nå);
  const rens = (s: string) => s.replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().replace(/^\.+/, '').slice(0, 80);
  const tittel = o.tittel ? rens(o.tittel) : '';
  const deler = tittel ? [dato, tittel] : [dato, rens(o.type ?? 'Skannet') || 'Skannet', ...(o.avsender ? [rens(o.avsender)] : [])];
  return `${deler.filter(Boolean).join(' - ')}.pdf`;
}

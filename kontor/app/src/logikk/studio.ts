import type { AppId } from './variant.ts';

// Oppstart, velkomst og innlogging fra Studio (Skjold-OS/Studio/Oppstart.html, Velkomst.html og Innlogging.html):
// verdiene for Kontor, Dokument, Regneark og Presentasjon, og den rene logikken rundt (adresse, svar fra paringen,
// glidebryteren, nedtellingen). Ren TypeScript uten React Native, så testene leser de samme verdiene som appen.
// Originalene i Studio er fasiten. Endres de, endres verdiene her; ikke omvendt.

export interface Lag {
  /** Innholdet i <svg viewBox="0 0 200 200">. */
  svg: string;
  /** Hvor langt laget står unna sin plass når det kommer inn (piksler og grader i et merke på 136 × 136). */
  y: number;
  r: number;
  /** Start i millisekunder. Hvert lag bruker LAG_VARIGHET på å falle på plass. */
  start: number;
}

export interface StudioDesign {
  /** Navnet etter «Skjold»: Kontor, Dokument, Regneark eller Presentasjon. Også navnet i /mobil/<navn> på Skjold OS. */
  navn: string;
  /** Fargen i oppstarten, velkomsten og innloggingen. */
  farge: string;
  /** Den dype fargen bak (--bg i velkomsten, --scene i innloggingen). */
  bakgrunn: string;
  /** De tre linjene i overskriften. */
  ord: [string, string, string];
  /** Tegnet i den lyse brikken etter første linje, og i den fargede brikken før andre linje. */
  brikker: [string, string];
  /** Setningen under overskriften. */
  beskrivelse: string;
  /** Teksten på arket i illustrasjonen. */
  ark: string;
  lag: Lag[];
}

/** Oppstarten varer så lenge, og så lenge med «Reduser bevegelse». */
export const OPPSTART_MS = 1350;
export const OPPSTART_REDUSERT_MS = 180;
export const LAG_VARIGHET = 420;

const lag = (svg: string, y: number, r: number, start: number): Lag => ({ svg, y, r, start });
const strek = (d: string) => `<path d="${d}" fill="none" stroke="#f2f2ee" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>`;

export const STUDIO: Record<AppId, StudioDesign> = {
  kontor: {
    navn: 'Kontor',
    farge: '#d9a441',
    bakgrunn: '#624525',
    ord: ['Alt', 'på ett', 'sted'],
    brikker: ['▦', '+'],
    beskrivelse: 'Samle dokumenter, regneark og presentasjoner.',
    ark: 'Prosjekt',
    lag: [
      lag('<rect x="66" y="50" width="68" height="96" rx="16" transform="rotate(-16 100 206)" fill="#7a8cff" fill-opacity="0.8"/>', 16, 16, 135),
      lag('<rect x="66" y="50" width="68" height="96" rx="16" transform="rotate(0 100 206)" fill="#5fb3a1" fill-opacity="0.88"/>', 8, 0, 195),
      lag('<rect x="66" y="50" width="68" height="96" rx="16" transform="rotate(16 100 206)" fill="#e0705a" fill-opacity="0.95"/>', 10, -16, 255),
    ],
  },
  dokument: {
    navn: 'Dokument',
    farge: '#7a8cff',
    bakgrunn: '#333e91',
    ord: ['Skriv', 'del og', 'skap'],
    brikker: ['Aa', '✎'],
    beskrivelse: 'Fortsett å skrive og del utkastet med andre.',
    ark: 'Aa',
    lag: [
      lag('<rect x="46" y="48" width="82" height="108" rx="16" fill="#b04a9a" fill-opacity="0.6"/>', 16, 0, 135),
      lag('<rect x="62" y="38" width="92" height="124" rx="16" fill="#7a8cff" fill-opacity="0.9"/>', 8, 0, 195),
      lag(['M78 64h60', 'M78 82h60', 'M78 100h44', 'M78 118h54', 'M78 136h34'].map(strek).join(''), 10, 0, 255),
    ],
  },
  regneark: {
    navn: 'Regneark',
    farge: '#5fb3a1',
    bakgrunn: '#195948',
    ord: ['Se', 'tallene', 'klart'],
    brikker: ['Σ', '%'],
    beskrivelse: 'Gjør tallene oversiktlige med tabeller og diagrammer.',
    ark: 'Σ  1 280',
    lag: [
      lag('<rect x="38" y="49" width="112" height="92" rx="16" fill="#f0c46a" fill-opacity="0.55"/>', 16, 0, 135),
      lag('<rect x="50" y="59" width="112" height="92" rx="16" fill="#5fb3a1" fill-opacity="0.95"/>', 8, 0, 195),
      lag('<path d="M50 89h112M50 120h112M88 59v92M125 59v92" fill="none" stroke="#f2f2ee" stroke-width="5" stroke-opacity=".85"/>', 10, 0, 255),
    ],
  },
  presentasjon: {
    navn: 'Presentasjon',
    farge: '#d9a441',
    bakgrunn: '#83321d',
    ord: ['Vis', 'ideene', 'dine'],
    brikker: ['▶', '↗'],
    beskrivelse: 'Gjør ideene dine om til lysbilder.',
    ark: '▶  01',
    lag: [
      lag('<rect x="34" y="41" width="116" height="76" rx="16" fill="#b04a9a" fill-opacity="0.55"/>', 16, 0, 135),
      lag('<rect x="50" y="57" width="116" height="76" rx="16" fill="#e0705a" fill-opacity="0.95"/>', 8, 0, 195),
      lag('<path d="M97 78.5v33a3 3 0 0 0 4.5 2.6l27.5-16.5a3 3 0 0 0 0-5.2L103.5 75.9a3 3 0 0 0-4.5 2.6z" fill="#f2f2ee"/><rect x="78" y="150" width="60" height="10" rx="5" fill="#f0c46a" fill-opacity="0.9"/>', 10, 0, 255),
    ],
  },
};

/** Ett lag som eget SVG-dokument (hvert lag beveger seg for seg). */
export const lagXml = (l: Lag) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200">${l.svg}</svg>`;

/** Hele merket i ett SVG-dokument (ved navnet øverst i velkomsten og innloggingen). */
export const merkeXml = (d: StudioDesign) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200">${d.lag.map((l) => l.svg).join('')}</svg>`;

// ── Illustrasjonen øverst i innloggingen (illustration() i Innlogging.html, viewBox 0 0 320 110) ─────────────────

const GULL = '#ffdb79';
const BLEKK = '#24243a';
const gjenta = (n: number, f: (i: number) => string) => Array.from({ length: n }, (_, i) => f(i)).join('');
const r = (x: number, y: number, w: number, h: number, c = 'white', a = 6) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${c}" rx="${a}"/>`;
const sirkel = (x: number, y: number, s: number, c = 'white') => `<circle cx="${x}" cy="${y}" r="${s}" fill="${c}"/>`;
const linje = (d: string, c = 'white', w = 3) => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;

/** Illustrasjonen for appen, som SVG. Stillestående her; appen lar hele bildet sveve. */
export function sceneXml(id: AppId): string {
  const farge = STUDIO[id].bakgrunn;
  const arket = r(124, 12, 72, 86) + r(134, 24, 32, 6, farge) + gjenta(4, (i) => r(134, 41 + i * 10, i === 3 ? 34 : 52, 3, '#d1d5e1', 2));
  const scener: Record<AppId, () => string> = {
    kontor: () => gjenta(3, (i) => `<g transform="rotate(${[-19, 19, 0][i]} 160 97) translate(${[-29, 29, 0][i]} 0)">`
      + r(129, 22, 62, 74, ['#99ebcb', GULL, 'white'][i]) + r(138, 32, 43, 19, ['#178664', '#f18048', '#5483ef'][i])
      + gjenta(3, (j) => r(138, 60 + j * 9, 41 - j * 6, 3, BLEKK)) + '</g>'),
    dokument: () => arket + linje('M135 83q8-16 9-4t11-4l2 6 16-2', farge, 2),
    regneark: () => r(90, 14, 140, 82, 'white', 9) + gjenta(4, (i) => r(100, 28 + i * 15, 21, 8, '#c2dfd9', 2))
      + gjenta(6, (i) => { const h = [18, 32, 24, 41, 36, 53][i]!; return r(132 + i * 10, 77 - h, 7, h, i === 5 ? GULL : '#68cfab', 2); }),
    presentasjon: () => linje('M160 79v17m-25 0h50') + r(88, 12, 144, 71, BLEKK, 8) + sirkel(197, 47, 21, '#ff886d')
      + `<path d="M197 47V26A21 21 0 0 1 218 47Z" fill="${GULL}"/>` + gjenta(3, (i) => r(104, 32 + i * 12, 54 - i * 8, 5, 'white', 2)),
  };
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 110">${scener[id]()}</svg>`;
}

// ── Farger ────────────────────────────────────────────────────────────────────────────────────────────────────────

const tall = (hex: string): [number, number, number] => {
  const h = hex.replace('#', '');
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
};

/** color-mix(in srgb, a, b andel%): `andel` er hvor mye av b (0–1). */
export function bland(a: string, b: string, andel: number): string {
  const [x, y] = [tall(a), tall(b)];
  return '#' + x.map((v, i) => Math.round(v * (1 - andel) + y[i]! * andel).toString(16).padStart(2, '0')).join('');
}

/** Fargen med gjennomsiktighet (0–1), som #rrggbbaa. */
export const medAlfa = (hex: string, alfa: number) => hex + Math.round(Math.max(0, Math.min(1, alfa)) * 255).toString(16).padStart(2, '0');

// ── Adressen til Skjold OS ────────────────────────────────────────────────────────────────────────────────────────

/**
 * Det brukeren skrev, som vert (og port) uten protokoll og sti. Null når det ikke er et domene eller en IP-adresse.
 * Appen legger alltid «https://» foran: paringen går aldri over vanlig http, og aldri til en adresse med sti.
 */
export function osVert(skrevet: string): string | null {
  const vert = skrevet.trim().toLowerCase().replace(/^https:\/\//, '').replace(/\/$/, '');
  if (!/^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?(?::[0-9]{1,5})?$/.test(vert) || vert.includes('..')) return null;
  const port = Number(vert.split(':')[1] ?? 443);
  if (port < 1 || port > 65535) return null;
  return vert;
}

// Adressene som regnes ut fra domenet, og lenken til godkjenningen, ligger i src/innlogging/plassholder.ts.

export interface ParStart { code: string; proof: string; ref: string }

/** Svaret fra /api/pair-start: seks sifre (med nuller først), bevis og referanse i riktig form. */
export function gyldigParStart(svar: unknown): svar is ParStart {
  const s = svar as Partial<ParStart> | null;
  return !!s && typeof s.code === 'string' && /^[0-9]{6}$/.test(s.code)
    && typeof s.proof === 'string' && /^[a-f0-9]{64}$/.test(s.proof)
    && typeof s.ref === 'string' && /^[a-f0-9]{32}$/.test(s.ref);
}

/** Svaret fra /api/pair-claim: tilgangen må gjelde tjenesten appen ba om, og nøkkelen må ha riktig form. */
export function gyldigTilgang(svar: unknown, app: string): svar is { app: string; token: string } {
  const s = svar as { app?: unknown; token?: unknown } | null;
  return !!s && s.app === app && typeof s.token === 'string' && /^skm_[a-f0-9]{64}$/.test(s.token);
}

/** Koden er gyldig i tre minutter. */
export const PARING_MS = 180_000;

/** «2:59» igjen av fristen. */
export function gjenstår(frist: number, nå: number): string {
  const s = Math.max(0, Math.ceil((frist - nå) / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

// ── Glidebryteren «Logg inn med Skjold» ───────────────────────────────────────────────────────────────────────────

/** Hvor langt du må dra før det teller som innlogging. */
export const DRA_FERDIG = 0.8;

/** Trinnet (0–3) for hvor langt knappen er dratt. Hvert nye trinn gir et lite dunk, det siste et kraftigere. */
export const draTrinn = (andel: number): 0 | 1 | 2 | 3 => (andel >= DRA_FERDIG ? 3 : andel >= 0.48 ? 2 : andel >= 0.16 ? 1 : 0);

/** Pil nummer `i` (0–2) mens du drar: forskyvning (i hundredeler av bredden), størrelse og synlighet. */
export function draPil(andel: number, i: number): { flytt: number; skala: number; alfa: number } {
  const fase = Math.max(0, Math.min(1, (andel - i * 0.24) / 0.32));
  return { flytt: fase * 2, skala: 1 + 0.24 * Math.sin(fase * Math.PI) - 0.4 * fase, alfa: 1 - fase * fase };
}

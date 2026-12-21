// Redigeringen av et bilde, som ren logikk (uten React Native), så den kan testes med npm test.
// Fargene blir én fargematrise (4×5, som feColorMatrix i SVG). Beskjæringen er en rotasjon i kvarte omdreininger,
// speilvending, en liten vinkel (rett opp) og et utsnitt. Samme tall brukes til forhåndsvisningen og til filen som lagres.

/** Skyvene i «Juster». Alle går fra -100 til 100, unntatt skarphet og vignett (0 til 100). */
export interface Justeringer {
  eksponering: number;
  lys: number;
  kontrast: number;
  hoylys: number;
  skygger: number;
  metning: number;
  varme: number;
  skarphet: number;
  vignett: number;
}

export type JusteringNavn = keyof Justeringer;

export const NULL_JUSTERING: Justeringer = {
  eksponering: 0, lys: 0, kontrast: 0, hoylys: 0, skygger: 0, metning: 0, varme: 0, skarphet: 0, vignett: 0,
};

/** Rekkefølgen og navnene i «Juster». `min` er 0 for de som bare går én vei. */
export const JUSTERINGER: { navn: JusteringNavn; tittel: string; min: number }[] = [
  { navn: 'eksponering', tittel: 'Eksponering', min: -100 },
  { navn: 'lys', tittel: 'Lysstyrke', min: -100 },
  { navn: 'kontrast', tittel: 'Kontrast', min: -100 },
  { navn: 'hoylys', tittel: 'Høylys', min: -100 },
  { navn: 'skygger', tittel: 'Skygger', min: -100 },
  { navn: 'metning', tittel: 'Metning', min: -100 },
  { navn: 'varme', tittel: 'Varme', min: -100 },
  { navn: 'skarphet', tittel: 'Skarphet', min: 0 },
  { navn: 'vignett', tittel: 'Vignett', min: 0 },
];

/** 0, 1, 2 eller 3 kvarte omdreininger med klokka. */
export type Kvart = 0 | 1 | 2 | 3;

/** Utsnittet, 0–1 av bildet etter rotasjon og speilvending. */
export interface Utsnitt { x: number; y: number; w: number; h: number }

/** Sideforholdet: «original» (bildets eget), «fri» eller bredde/høyde. */
export type Forhold = 'original' | 'fri' | '1:1' | '16:9' | '9:16' | '4:3' | '3:4' | '3:2' | '2:3' | '5:4' | '4:5';

export interface Geometri {
  kvart: Kvart;
  speil: boolean;
  /** Rett opp: grader, -45 til 45. */
  vinkel: number;
  utsnitt: Utsnitt;
  forhold: Forhold;
}

export const FULLT_UTSNITT: Utsnitt = { x: 0, y: 0, w: 1, h: 1 };
export const NULL_GEOMETRI: Geometri = { kvart: 0, speil: false, vinkel: 0, utsnitt: FULLT_UTSNITT, forhold: 'original' };

export interface Redigering {
  justering: Justeringer;
  geometri: Geometri;
  /** Stilen som er valgt (id fra STILER), eller null. */
  stil: string | null;
}

export const NY_REDIGERING: Redigering = { justering: NULL_JUSTERING, geometri: NULL_GEOMETRI, stil: null };

// ---------- Fargene ----------

/** 4×5-matrise (rad for rad: R, G, B, A), som i feColorMatrix. Fargene er 0–1. */
export type Matrise = number[];

export const IDENTITET: Matrise = [
  1, 0, 0, 0, 0,
  0, 1, 0, 0, 0,
  0, 0, 1, 0, 0,
  0, 0, 0, 1, 0,
];

/** `b` etter `a`: resultatet gjør først a, så b. */
export function etter(a: Matrise, b: Matrise): Matrise {
  const ut: number[] = new Array(20).fill(0);
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 5; c++) {
      let v = c === 4 ? b[r * 5 + 4] : 0;
      for (let k = 0; k < 4; k++) v += b[r * 5 + k] * a[k * 5 + c];
      ut[r * 5 + c] = v;
    }
  }
  return ut;
}

const skaler = (r: number, g: number, b: number, off = 0): Matrise => [
  r, 0, 0, 0, off,
  0, g, 0, 0, off,
  0, 0, b, 0, off,
  0, 0, 0, 1, 0,
];

// Luminans (Rec. 709).
const LR = 0.2126;
const LG = 0.7152;
const LB = 0.0722;

export function metningMatrise(s: number): Matrise {
  const a = 1 - s;
  return [
    a * LR + s, a * LG, a * LB, 0, 0,
    a * LR, a * LG + s, a * LB, 0, 0,
    a * LR, a * LG, a * LB + s, 0, 0,
    0, 0, 0, 1, 0,
  ];
}

const klem = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));

/**
 * Fargematrisen for skyvene. Alt er lineært, så det kan gjøres likt overalt (SVG-filter på telefon og web):
 * - eksponering: ±1 blendertrinn (ganger lyset)
 * - lysstyrke: løfter eller senker alt litt
 * - kontrast: strekker rundt midten
 * - høylys: demper eller løfter de lyseste delene mest
 * - skygger: løfter eller senker de mørkeste delene mest
 * - metning: 0 er gråtoner, 2 er dobbelt
 * - varme: mer rødt og mindre blått (eller omvendt)
 */
export function fargeMatrise(j: Justeringer): Matrise {
  let m = IDENTITET;
  const f = (v: number) => klem(v, -100, 100) / 100;
  if (j.eksponering) { const k = 2 ** f(j.eksponering); m = etter(m, skaler(k, k, k)); }
  if (j.skygger) { const s = f(j.skygger) * 0.22; m = etter(m, skaler(1 - s, 1 - s, 1 - s, s)); }
  if (j.hoylys) { const h = 1 + f(j.hoylys) * 0.2; m = etter(m, skaler(h, h, h)); }
  if (j.lys) { const b = f(j.lys) * 0.14; m = etter(m, skaler(1, 1, 1, b)); }
  if (j.kontrast) {
    const c = f(j.kontrast);
    const k = c >= 0 ? 1 + c * 0.6 : 1 + c * 0.5;
    m = etter(m, skaler(k, k, k, 0.5 * (1 - k)));
  }
  if (j.metning) m = etter(m, metningMatrise(1 + f(j.metning)));
  if (j.varme) { const w = f(j.varme) * 0.12; m = etter(m, skaler(1 + w, 1 + w * 0.15, 1 - w)); }
  return m.map((v) => Math.round(v * 10000) / 10000);
}

/** Bruk matrisen på én farge (0–1). Brukes i testene og til å sjekke forhåndsvisningene. */
export function brukMatrise(m: Matrise, [r, g, b]: [number, number, number]): [number, number, number] {
  const ut = [0, 1, 2].map((i) => klem(m[i * 5] * r + m[i * 5 + 1] * g + m[i * 5 + 2] * b + m[i * 5 + 4], 0, 1));
  return [ut[0], ut[1], ut[2]];
}

/** Er matrisen (nesten) uendret? Da trengs ikke filteret. */
export function erIdentitet(m: Matrise): boolean {
  return m.every((v, i) => Math.abs(v - IDENTITET[i]) < 1e-4);
}

/** Skarphet som «uskarp maske»: originalen ganger (1 + a) minus en uskarp kopi ganger a. 0 betyr av. */
export function skarphetMengde(j: Justeringer): number {
  return (klem(j.skarphet, 0, 100) / 100) * 1.6;
}

/** Hvor mørke hjørnene blir (0–1). */
export function vignettStyrke(j: Justeringer): number {
  return (klem(j.vignett, 0, 100) / 100) * 0.75;
}

// ---------- Stiler (forhåndsvalg) ----------

export interface Stil {
  id: string;
  navn: string;
  justering: Partial<Justeringer>;
}

/** «Forbedre» er det samme som Forbedre automatisk i Verktøy. Navnene er Skjolds egne. */
export const FORBEDRE: Partial<Justeringer> = { eksponering: 8, kontrast: 14, hoylys: -22, skygger: 26, metning: 12, skarphet: 18 };

export const STILER: Stil[] = [
  { id: 'original', navn: 'Original', justering: {} },
  { id: 'forbedre', navn: 'Forbedre', justering: FORBEDRE },
  { id: 'dynamisk', navn: 'Dynamisk', justering: { kontrast: 34, hoylys: -30, skygger: 34, metning: 26, skarphet: 25, vignett: 18 } },
  { id: 'gyllen', navn: 'Gyllen', justering: { varme: 42, metning: 10, skygger: 10, lys: 4 } },
  { id: 'fjord', navn: 'Fjord', justering: { varme: -40, kontrast: 10, metning: -6 } },
  { id: 'klar', navn: 'Klar', justering: { eksponering: 12, lys: 8, kontrast: -8, metning: 18 } },
  { id: 'falmet', navn: 'Falmet', justering: { kontrast: -36, skygger: 40, metning: -32, varme: 10 } },
  { id: 'grafitt', navn: 'Grafitt', justering: { metning: -100, kontrast: 18 } },
  { id: 'kull', navn: 'Kull', justering: { metning: -100, kontrast: 55, skygger: -25, vignett: 35 } },
];

export function medStil(id: string): Justeringer {
  const s = STILER.find((x) => x.id === id);
  return { ...NULL_JUSTERING, ...(s?.justering ?? {}) };
}

// ---------- Beskjæring ----------

/** Bildets størrelse etter kvarte omdreininger. */
export function orientert(w: number, h: number, kvart: Kvart): { w: number; h: number } {
  return kvart % 2 ? { w: h, h: w } : { w, h };
}

/** Tallet for et sideforhold (bredde/høyde), eller null for «fri». `bilde` er forholdet til bildet som vises. */
export function forholdTall(f: Forhold, bilde: number): number | null {
  if (f === 'fri') return null;
  if (f === 'original') return bilde;
  const [a, b] = f.split(':').map(Number);
  return a / b;
}

/** Det største utsnittet med dette forholdet, midt i bildet (0–1 av bildet). */
export function utsnittForForhold(ratio: number | null, bildeW: number, bildeH: number): Utsnitt {
  if (!ratio) return FULLT_UTSNITT;
  const bilde = bildeW / bildeH;
  if (ratio >= bilde) {
    const h = bilde / ratio;
    return { x: 0, y: (1 - h) / 2, w: 1, h };
  }
  const w = ratio / bilde;
  return { x: (1 - w) / 2, y: 0, w, h: 1 };
}

/** Hvor mye bildet må forstørres når det roteres litt, så det fortsatt dekker hele rammen (ingen tomme hjørner). */
export function dekkSkala(w: number, h: number, grader: number): number {
  const a = Math.abs((grader * Math.PI) / 180);
  const c = Math.cos(a);
  const s = Math.sin(a);
  return Math.max((w * c + h * s) / w, (w * s + h * c) / h);
}

export type Hjorne = 'tv' | 'th' | 'nv' | 'nh';

/** Minste utsnitt (andel av bildet). */
export const MIN_UTSNITT = 0.08;

/**
 * Dra et hjørne av utsnittet. `dx`/`dy` er 0–1 av bildet. Med et fast forhold følger den andre siden med,
 * og utsnittet holdes inne i bildet.
 */
export function dragHjorne(u: Utsnitt, hj: Hjorne, dx: number, dy: number, ratio: number | null, bildeW: number, bildeH: number): Utsnitt {
  const venstre = hj === 'tv' || hj === 'nv';
  const topp = hj === 'tv' || hj === 'th';
  // Det motsatte hjørnet står fast.
  const fastX = venstre ? u.x + u.w : u.x;
  const fastY = topp ? u.y + u.h : u.y;
  let w = klem(venstre ? u.w - dx : u.w + dx, MIN_UTSNITT, venstre ? fastX : 1 - fastX);
  let h = klem(topp ? u.h - dy : u.h + dy, MIN_UTSNITT, topp ? fastY : 1 - fastY);
  if (ratio) {
    // Forholdet i bildets andeler: (w * bildeW) / (h * bildeH) = ratio.
    const r = ratio * (bildeH / bildeW);
    const maxW = venstre ? fastX : 1 - fastX;
    const maxH = topp ? fastY : 1 - fastY;
    // Følg den siden som er dratt mest, og krymp hvis den andre ikke får plass.
    if (Math.abs(dx) * bildeW >= Math.abs(dy) * bildeH) h = w / r;
    else w = h * r;
    if (w > maxW) { w = maxW; h = w / r; }
    if (h > maxH) { h = maxH; w = h * r; }
  }
  return { x: venstre ? fastX - w : fastX, y: topp ? fastY - h : fastY, w, h };
}

/** Flytt hele utsnittet (dra midt i rammen). */
export function flyttUtsnitt(u: Utsnitt, dx: number, dy: number): Utsnitt {
  return { ...u, x: klem(u.x + dx, 0, 1 - u.w), y: klem(u.y + dy, 0, 1 - u.h) };
}

/** Roter 90° mot klokka: utsnittet følger med. */
export function roterVenstre(g: Geometri): Geometri {
  const u = g.utsnitt;
  const flipF = (f: Forhold): Forhold => (f.includes(':') ? (f.split(':').reverse().join(':') as Forhold) : f);
  return { ...g, kvart: (((g.kvart + 3) % 4) as Kvart), utsnitt: { x: u.y, y: 1 - u.x - u.w, w: u.h, h: u.w }, forhold: flipF(g.forhold) };
}

/** Speilvend vannrett: utsnittet speiles også. */
export function speilvend(g: Geometri): Geometri {
  const u = g.utsnitt;
  return { ...g, speil: !g.speil, utsnitt: { ...u, x: 1 - u.x - u.w } };
}

/**
 * Målt størrelse på originalen kan være rå (noen plattformer) eller rettet (iOS). Forhåndsvisningen står alltid rett,
 * så snu målingen hvis formen (stående/liggende) ikke stemmer med den.
 */
export function rettStorrelse(malt: { w: number; h: number }, forhandsvisning: { w: number; h: number }): { w: number; h: number } {
  const a = malt.w / malt.h;
  const b = forhandsvisning.w / forhandsvisning.h;
  if (Math.abs(a - 1) < 0.02 || Math.abs(b - 1) < 0.02) return malt;
  return (a > 1) === (b > 1) ? malt : { w: malt.h, h: malt.w };
}

/** Kvarte omdreininger og speiling som gjør rå piksler rette. */
export interface Retting { kvart: Kvart; speil: boolean }

export const INGEN_RETTING: Retting = { kvart: 0, speil: false };

/**
 * EXIF-orienteringen (1–8) som en retting: først speil vannrett, så kvarte omdreininger med klokka.
 * Telefonene tegner rå piksler i SVG-bildet (react-native-svg ser bort fra orienteringen), så originalen
 * må rettes opp her. Forhåndsvisningen fra serveren er alltid rett fra før.
 */
export function exifRetting(o: number | null | undefined): Retting {
  switch (o) {
    case 2: return { kvart: 0, speil: true };
    case 3: return { kvart: 2, speil: false };
    case 4: return { kvart: 2, speil: true };
    case 5: return { kvart: 3, speil: true };
    case 6: return { kvart: 1, speil: false };
    case 7: return { kvart: 1, speil: true };
    case 8: return { kvart: 3, speil: false };
    default: return INGEN_RETTING;
  }
}

/** Størrelsen på de rå pikslene, når `w` × `h` er bildet som står rett. */
export function raStorrelse(w: number, h: number, retting: Retting = INGEN_RETTING): { w: number; h: number } {
  return orientert(w, h, retting.kvart);
}

/**
 * SVG-transformen som legger bildet (rå piksler i 0,0) inn i rammen for det orienterte bildet.
 * `w` × `h` er bildet når det står rett. Rekkefølgen (lest fra høyre): flytt midten til 0,0 → speil → kvarte
 * omdreininger → rett opp (med dekkskala) → flytt til midten av rammen. Rettingen fra EXIF slås sammen med
 * brukerens rotasjon og speiling: speiling foran en rotasjon snur rotasjonen.
 */
export function transform(w: number, h: number, g: Geometri, retting: Retting = INGEN_RETTING): string {
  const o = orientert(w, h, g.kvart);
  const ra = raStorrelse(w, h, retting);
  const s = g.vinkel ? dekkSkala(o.w, o.h, g.vinkel) : 1;
  const kvart = ((((g.speil ? g.kvart - retting.kvart : g.kvart + retting.kvart) % 4) + 4) % 4) as Kvart;
  const speil = g.speil !== retting.speil;
  const deler = [`translate(${r3(o.w / 2)} ${r3(o.h / 2)})`];
  if (g.vinkel) deler.push(`rotate(${r3(g.vinkel)})`, `scale(${r3(s)})`);
  if (kvart) deler.push(`rotate(${kvart * 90})`);
  if (speil) deler.push('scale(-1 1)');
  deler.push(`translate(${r3(-ra.w / 2)} ${r3(-ra.h / 2)})`);
  return deler.join(' ');
}

const r3 = (v: number) => Math.round(v * 1000) / 1000;

/** Størrelsen på filen som lagres: utsnittet av originalen, høyst `maks` på den lengste siden. */
export function utdata(w: number, h: number, g: Geometri, maks = 4096): { w: number; h: number } {
  const o = orientert(w, h, g.kvart);
  let ow = o.w * g.utsnitt.w;
  let oh = o.h * g.utsnitt.h;
  const k = Math.min(1, maks / Math.max(ow, oh));
  ow = Math.max(1, Math.round(ow * k));
  oh = Math.max(1, Math.round(oh * k));
  return { w: ow, h: oh };
}

/** Er noe endret? Da kan «Ferdig» trykkes. */
export function erEndret(r: Redigering): boolean {
  const j = r.justering;
  const g = r.geometri;
  const u = g.utsnitt;
  const utsnittEndret = Math.abs(u.x) > 1e-4 || Math.abs(u.y) > 1e-4 || Math.abs(u.w - 1) > 1e-4 || Math.abs(u.h - 1) > 1e-4;
  return Object.values(j).some((v) => v !== 0) || g.kvart !== 0 || g.speil || g.vinkel !== 0 || utsnittEndret;
}

/** Hjulet: trinnene som gir et lite dunk (haptikk), og om verdien skal snappe til 0. */
export function hjulVerdi(start: number, dx: number, pxPerEnhet: number, min: number, max: number): number {
  const v = Math.round(start - dx / pxPerEnhet);
  const k = klem(v, min, max);
  // Snapp til 0 når du er nær.
  return Math.abs(k) <= 2 && Math.abs(start) > 2 ? 0 : k;
}

// ---------- SVG som tekst (lagring på web) ----------

/** Escape for XML-attributter. */
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

/**
 * Hele det redigerte bildet som én SVG: bildet med transformen, fargefilteret, skarphet og vignett,
 * med viewBox lik utsnittet. Nettleseren tegner den til en canvas når bildet lagres på web.
 */
export function svgTekst(href: string, w: number, h: number, r: Redigering, ut: { w: number; h: number }): string {
  const g = r.geometri;
  const o = orientert(w, h, g.kvart);
  const vb = { x: g.utsnitt.x * o.w, y: g.utsnitt.y * o.h, w: g.utsnitt.w * o.w, h: g.utsnitt.h * o.h };
  const m = fargeMatrise(r.justering);
  const sk = skarphetMengde(r.justering);
  const vig = vignettStyrke(r.justering);
  const blur = Math.max(0.6, Math.max(w, h) / 1600);
  const filter = !erIdentitet(m) || sk > 0
    ? `<filter id="f" x="0" y="0" width="1" height="1" color-interpolation-filters="sRGB">` +
      `<feColorMatrix type="matrix" values="${m.join(' ')}" result="farge"/>` +
      (sk > 0 ? `<feGaussianBlur in="farge" stdDeviation="${r3(blur)}" result="uskarp"/><feComposite in="farge" in2="uskarp" operator="arithmetic" k1="0" k2="${r3(1 + sk)}" k3="${r3(-sk)}" k4="0"/>` : '') +
      `</filter>`
    : '';
  const vigDef = vig > 0
    ? `<radialGradient id="v" cx="50%" cy="50%" r="72%"><stop offset="0.45" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="${r3(vig)}"/></radialGradient>`
    : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${ut.w}" height="${ut.h}" viewBox="${r3(vb.x)} ${r3(vb.y)} ${r3(vb.w)} ${r3(vb.h)}" preserveAspectRatio="none">` +
    `<defs>${filter}${vigDef}</defs>` +
    `<rect x="${r3(vb.x)}" y="${r3(vb.y)}" width="${r3(vb.w)}" height="${r3(vb.h)}" fill="#000"/>` +
    `<g transform="${transform(w, h, g)}"><image href="${esc(href)}" xlink:href="${esc(href)}" x="0" y="0" width="${w}" height="${h}" preserveAspectRatio="none"${filter ? ' filter="url(#f)"' : ''}/></g>` +
    (vig > 0 ? `<rect x="${r3(vb.x)}" y="${r3(vb.y)}" width="${r3(vb.w)}" height="${r3(vb.h)}" fill="url(#v)"/>` : '') +
    `</svg>`;
}

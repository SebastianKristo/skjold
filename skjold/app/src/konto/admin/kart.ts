// Kartmatematikk for «Innlogginger i verden»: Equal Earth-projeksjonen (Šavrič, Patterson og Jenny 2018), gradnett,
// landnavn og hjelpere for zoom. Ingen biblioteker. Formelen må være lik den i tools/lag-verdenskart.mjs.
const A1 = 1.340264, A2 = -0.081106, A3 = 0.000893, A4 = 0.003796, M = Math.sqrt(3) / 2;
export const BREDDE = 1000;
const K = BREDDE / (2 * Math.PI / (M * A1)), Y_TOPP = 1.3173627591574133;
/** Sørgrensen for kartet (Antarktis er utelatt). */
export const SOR = -60;

/** Lengde- og breddegrad → punkt i kartets koordinater (0–1000 bredt, nord øverst). */
export function prosjekter(lon: number, lat: number): [number, number] {
  const l = (lon * Math.PI) / 180, t = Math.asin(M * Math.sin((Math.max(-90, Math.min(90, lat)) * Math.PI) / 180)), t2 = t * t, t6 = t2 * t2 * t2;
  const x = (l * Math.cos(t)) / (M * (A1 + 3 * A2 * t2 + t6 * (7 * A3 + 9 * A4 * t2)));
  const y = t * (A1 + A2 * t2 + t6 * (A3 + A4 * t2));
  return [BREDDE / 2 + x * K, (Y_TOPP - y) * K];
}

const f = (n: number) => n.toFixed(1);
/** Omrisset av jordkloden (lengdegrad ±180 fra nordpolen til sørgrensen). */
export function omriss(): string {
  const v: string[] = [], h: string[] = [];
  for (let lat = 90; lat >= SOR; lat -= 2) { const [x, y] = prosjekter(-180, lat); v.push(f(x) + ' ' + f(y)); const [x2, y2] = prosjekter(180, lat); h.push(f(x2) + ' ' + f(y2)); }
  return 'M' + v.join('L') + 'L' + h.reverse().join('L') + 'Z';
}
/** Gradnett hvert 30. grad (lengde) og 30. grad (bredde). */
export function gradnett(): string {
  let d = '';
  for (let lon = -150; lon <= 150; lon += 30) {
    const p: string[] = [];
    for (let lat = 90; lat >= SOR; lat -= 3) { const [x, y] = prosjekter(lon, lat); p.push(f(x) + ' ' + f(y)); }
    d += 'M' + p.join('L');
  }
  for (let lat = -30; lat <= 60; lat += 30) {
    const [x1, y] = prosjekter(-180, lat), [x2] = prosjekter(180, lat);
    d += `M${f(x1)} ${f(y)}H${f(x2)}`;
  }
  return d;
}

let NAVN: Intl.DisplayNames | null = null;
/** Norsk landnavn fra ISO-2-koden (nettleserens egen liste). */
export function landNavn(kode: string): string {
  if (!kode || kode === 'XX') return 'Ukjent land';
  if (kode === 'T1') return 'Tor-nettverket';
  try {
    NAVN = NAVN || new Intl.DisplayNames(['nb', 'no', 'en'], { type: 'region' });
    return NAVN.of(kode) || kode;
  } catch { return kode; }
}
export const stedNavn = (land: string, by: string) => (by ? by + ', ' : '') + landNavn(land);

export interface Visning { s: number; x: number; y: number }
export const START: Visning = { s: 1, x: 0, y: 0 };
export const MAKS_ZOOM = 10;   // kartdataene er grove (1:110 mill.), mer zoom gir ikke mer
/** Hold kartet innenfor rammen: aldri mindre enn hele kartet, og ikke dra det ut av syne. */
export function begrens(v: Visning, h: number): Visning {
  const s = Math.max(1, Math.min(MAKS_ZOOM, v.s));
  const x = Math.min(0, Math.max(BREDDE - BREDDE * s, v.x)), y = Math.min(0, Math.max(h - h * s, v.y));
  return { s, x, y };
}
/** Zoom med faktoren `k` rundt punktet (px, py) i kartets koordinater. */
export function zoomRundt(v: Visning, k: number, px: number, py: number, h: number): Visning {
  const s = Math.max(1, Math.min(MAKS_ZOOM, v.s * k)), r = s / v.s;
  return begrens({ s, x: px - (px - v.x) * r, y: py - (py - v.y) * r }, h);
}
/** Visningen som viser rektangelet (x, y, b, h) i kartkoordinater, med litt luft rundt. */
export function tilRamme(x: number, y: number, b: number, hh: number, h: number, maks = 8): Visning {
  const s = Math.max(1, Math.min(maks, Math.min(BREDDE / (b * 1.4 || 1), h / (hh * 1.4 || 1))));
  return begrens({ s, x: BREDDE / 2 - (x + b / 2) * s, y: h / 2 - (y + hh / 2) * s }, h);
}

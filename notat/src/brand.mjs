// Skjold-merket: fem avrundede loddrette streker som henger ned fra en felles topplinje (Skjold Lab-familien).
// Geometrien følger fasiten i Skjold-designfilene (skjold-merke-*.svg og skjold-app-ikon.svg).
// Brukes både av React-komponentene og av scripts/icons.mjs, som lager logo og app-ikoner.

// Frittstående merke (skjold-merke-*.svg), skalert til 28 høyt: strek 5.25, avstand 3.5, høyder 14/21/28.
const K = 28 / 117.65;
const MARK = { w: 22.06, gap: 14.70, heights: [58.82, 88.24, 117.65, 88.24, 58.82] };
export const MARK_W = +((MARK.w * 5 + MARK.gap * 4) * K).toFixed(3), MARK_H = 28;
export const BARS = MARK.heights.map((h, i) => ({ x: i * (MARK.w + MARK.gap) * K, y: 0, w: MARK.w * K, h: h * K, rx: MARK.w * K / 2, mid: i === 2 }));

export const COLORS = { ink: '#0b0b0c', paper: '#f2f2ee', gold: '#f0c46a', goldDark: '#d9a441' };

const f = n => +n.toFixed(3);
const rects = (list, bar, mid) => list.map(b => `<rect x="${f(b.x)}" y="${f(b.y)}" width="${f(b.w)}" height="${f(b.h)}" rx="${f(b.rx)}" fill="${b.mid ? mid : bar}"/>`).join('');

// Bare merket, uten bakgrunn
export const markSvg = (bar = COLORS.paper, mid = COLORS.goldDark) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${MARK_W} ${MARK_H}" width="${f(MARK_W * 4)}" height="${MARK_H * 4}">${rects(BARS, bar, mid)}</svg>`;

// App-ikonet til Skjold Notat, «E · Skjold-boksen» (valgt av eieren 11.12.2026): en litt skjev hvit boks med tykk
// svart kant og svarte sider nede og til høyre (en kloss), med Skjold-merket inni, på en hvit flis.
// 1024 × 1024 med runde hjørner (rx 230). Samme tegning som `notat` i assets/brand/logoer.mjs.
// Klossen er den konvekse hylla av forsiden og forsiden flyttet 61,44 px ned og til høyre, med samme strek,
// så sidene møter forsiden rent i hjørnene. Tegnet fra kilden i viewBox 200 (strek 8, merket rotert -2°).
export const ICON_BOX = 1024;
const KLOSS = 'M225.3 276.5 L225.5 270.3 L226.3 264.7 L227.5 259.5 L229.3 254.9 L231 251.5 L233.1 248.5 L235.5 245.8 L238.2 243.4 L241.3 241.3 L244.6 239.5 L248.3 238.1 L253.4 236.7 L258.9 235.9 L747.5 204.8 L753.7 205 L759.3 205.8 L764.5 207.1 L769.1 208.8 L772.5 210.6 L775.5 212.6 L778.2 215 L840.9 277.8 L843.2 280.7 L845.1 283.9 L846.7 287.4 L848.2 292.3 L849.3 297.6 L849.8 303.5 L870.4 788.5 L870.2 794.6 L869.4 800.3 L868.1 805.4 L866.4 810.1 L864.6 813.4 L862.6 816.5 L860.2 819.2 L857.4 821.6 L854.4 823.7 L851 825.4 L847.4 826.9 L842.3 828.2 L836.8 829.1 L348.2 860.2 L342 859.9 L336.4 859.2 L331.2 857.9 L326.6 856.2 L323.2 854.4 L320.2 852.3 L317.4 849.9 L254.8 787.2 L252.5 784.3 L250.6 781.1 L249 777.6 L247.5 772.7 L246.4 767.4 L245.9 761.5Z';
const FORSIDE = 'M266.2 235.5 L747.5 204.8 Q788.5 204.8 788.5 245.8 L809 727 Q809 768 768 768 L286.7 798.7 Q245.8 798.7 245.8 757.8 L225.3 276.5 Q225.3 235.5 266.2 235.5Z';
const STREK = 40.96;
// Merket: [x, y, bredde, høyde] for de fem strekene, før rotasjonen
const MERKE = [[327.7,370.0,49.4,131.8],[410.0,370.0,49.4,197.7],[492.4,370.0,49.4,263.6],[574.8,370.0,49.4,197.7],[657.1,370.0,49.4,131.8]];
const ROT = 'rotate(-2 517.12 501.76)';

// Fargevarianter for appikonet. Nøklene (a, b, c) og de interne navnene (Ark, Krystall, Marg)
// beholdes slik at ikonvalget til eksisterende installasjoner fortsatt virker etter oppdatering.
// Standard (b) er den valgte tegningen; Mørk er den samme i omvendte farger, Gull har gull midtstrek.
export const ICON_VARIANTS = {
  b: { label: 'Standard', base: '#fbfbf8', ink: '#111113', face: '#fbfbf8', mid: '#111113', edge: '#000' },
  a: { label: 'Mørk', base: '#111113', ink: '#fbfbf8', face: '#111113', mid: '#fbfbf8', edge: '#fff' },
  c: { label: 'Gull', base: '#fbfbf8', ink: '#111113', face: '#fbfbf8', mid: COLORS.goldDark, edge: '#000' }
};

// Klossen og merket (innholdet i en viewBox på 0 0 1024 1024). p (forstavelse for id-er) brukes ikke lenger,
// men står igjen så kallene er de samme som før.
export const iconMotif = (v, p = '') =>
  `<path d="${KLOSS}" fill="${v.ink}" stroke="${v.ink}" stroke-width="${STREK}" stroke-linejoin="round"/>` +
  `<path d="${FORSIDE}" fill="${v.face}" stroke="${v.ink}" stroke-width="${STREK}" stroke-linejoin="round"/>` +
  `<g transform="${ROT}">${MERKE.map(([x, y, w, h], i) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${f(w / 2)}" fill="${i === 2 ? v.mid : v.ink}"/>`).join('')}</g>`;
// Flisen: avrundet (med en svak kant, så den hvite flisen synes på hvit bakgrunn), eller (rounded: false) helt ut
// i kantene uten kant, til steder der systemet runder selv (iOS, Android, maskable).
export function iconInner(variant = 'b', { rounded = true } = {}) {
  const v = ICON_VARIANTS[variant] || ICON_VARIANTS.b;
  return rounded
    ? `<rect width="1024" height="1024" rx="230" fill="${v.base}"/><rect x="5" y="5" width="1014" height="1014" rx="225" fill="none" stroke="${v.edge}" stroke-opacity=".08" stroke-width="10"/>`
    : `<rect width="1024" height="1024" fill="${v.base}"/>`;
}

// Logo: app-ikonet (Skjold-boksen) fulgt av ordmerket «SKJOLD Notat» (Sora 600 med sperring, og Sora 300 i gull)
export const logoSvg = ({ text, gold }) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="310" height="44" viewBox="0 0 310 44">` +
  `<svg x="2" y="2" width="40" height="40" viewBox="0 0 1024 1024">${iconInner('b')}${iconMotif(ICON_VARIANTS.b)}</svg>` +
  `<text x="56" y="30" font-family="Sora, system-ui, sans-serif" font-size="22" fill="${text}"><tspan font-weight="600" letter-spacing="3.5">SKJOLD</tspan><tspan dx="8" font-weight="300" fill="${gold}">Notat</tspan></text></svg>`;

// Appikon som SVG. rounded: avrundet flis (Mac, PWA, i appen); ellers fylt firkant (iOS/Android maskerer selv).
// zoom < 1 krymper motivet rundt midten, for adaptive/maskable ikoner som beskjæres. bg: false gir bare motivet.
export function iconSvg(variant = 'b', { rounded = true, zoom = 1, size = 1024, bg = true, motif = true, id = '' } = {}) {
  const v = ICON_VARIANTS[variant] || ICON_VARIANTS.b;
  const t = f(512 - 512 * zoom);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 1024 1024">` +
    (bg ? iconInner(variant, { rounded }) : '') +
    (motif ? (zoom === 1 ? iconMotif(v, id) : `<g transform="translate(${t} ${t}) scale(${zoom})">${iconMotif(v, id)}</g>`) : '') + '</svg>';
}

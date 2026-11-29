// Skjold-merket: fem avrundede loddrette streker som henger ned fra en felles topplinje (Skjold Lab-familien).
// Geometrien følger fasiten i Skjold-designfilene (skjold-merke-*.svg og skjold-app-ikon.svg).
// Brukes både av React-komponentene og av scripts/icons.mjs, som lager logo og app-ikoner.

// Frittstående merke (skjold-merke-*.svg), skalert til 28 høyt: strek 5.25, avstand 3.5, høyder 14/21/28.
const K = 28 / 117.65;
const MARK = { w: 22.06, gap: 14.70, heights: [58.82, 88.24, 117.65, 88.24, 58.82] };
export const MARK_W = +((MARK.w * 5 + MARK.gap * 4) * K).toFixed(3), MARK_H = 28;
export const BARS = MARK.heights.map((h, i) => ({ x: i * (MARK.w + MARK.gap) * K, y: 0, w: MARK.w * K, h: h * K, rx: MARK.w * K / 2, mid: i === 2 }));

// App-ikonet (skjold-app-ikon.svg) i en 64×64-boks: smalere streker, topp på y = 15.2
export const ICON_BOX = 64;
export const ICON_BARS = [[17.36, 17.6], [23.76, 26.4], [30.16, 33.6], [36.56, 26.4], [42.96, 17.6]]
  .map(([x, h], i) => ({ x, y: 15.2, w: 3.68, h, rx: 1.84, mid: i === 2 }));

export const COLORS = { ink: '#0b0b0c', paper: '#f2f2ee', gold: '#f0c46a', goldDark: '#d9a441' };

// Fargevarianter for appikonet. Nøklene (a, b, c) og de interne navnene (Ark, Krystall, Marg)
// beholdes slik at ikonvalget til eksisterende installasjoner fortsatt virker etter oppdatering.
export const ICON_VARIANTS = {
  b: { label: 'Mørk', bg: COLORS.ink, bar: COLORS.paper, mid: COLORS.goldDark },
  a: { label: 'Lys', bg: COLORS.paper, bar: COLORS.ink, mid: COLORS.goldDark },
  c: { label: 'Gull', bg: COLORS.ink, bar: COLORS.goldDark, mid: COLORS.gold }
};

const f = n => +n.toFixed(3);
const rects = (list, bar, mid) => list.map(b => `<rect x="${f(b.x)}" y="${f(b.y)}" width="${f(b.w)}" height="${f(b.h)}" rx="${f(b.rx)}" fill="${b.mid ? mid : bar}"/>`).join('');

// Bare merket, uten bakgrunn
export const markSvg = (bar = COLORS.paper, mid = COLORS.goldDark) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${MARK_W} ${MARK_H}" width="${f(MARK_W * 4)}" height="${MARK_H * 4}">${rects(BARS, bar, mid)}</svg>`;

// Logo: merket fulgt av ordmerket «SKJOLD Notat» (Sora 600 med sperring, og Sora 300 i gull)
export const logoSvg = ({ bar, mid, text, gold }) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="310" height="44" viewBox="0 0 310 44">` +
  `<g transform="translate(2 8)">${rects(BARS, bar, mid)}</g>` +
  `<text x="58" y="30" font-family="Sora, system-ui, sans-serif" font-size="22" fill="${text}"><tspan font-weight="600" letter-spacing="3.5">SKJOLD</tspan><tspan dx="8" font-weight="300" fill="${gold}">Notat</tspan></text></svg>`;

// Appikon. rounded: avrundede hjørner (Mac, PWA, i appen); ellers fylt firkant (iOS/Android maskerer selv).
// zoom < 1 krymper merket rundt midten, for adaptive/maskable ikoner som beskjæres.
export function iconSvg(variant = 'b', { rounded = true, zoom = 1, size = 1024 } = {}) {
  const v = ICON_VARIANTS[variant] || ICON_VARIANTS.b;
  const s = size / ICON_BOX, c = ICON_BOX / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">` +
    `<rect width="${size}" height="${size}" rx="${rounded ? f(size * 0.2227) : 0}" fill="${v.bg}"/>` +
    `<g transform="scale(${f(s)}) translate(${f(c - c * zoom)} ${f(c - c * zoom)}) scale(${zoom})">${rects(ICON_BARS, v.bar, v.mid)}</g></svg>`;
}

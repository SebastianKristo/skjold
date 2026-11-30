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

// App-ikonet til Skjold Notat (assets/brand/skjold-notat-ikon.svg, godkjent 30.11.2026): stablede notatkort i mint og
// hvitt, med en hake og tre linjer, på en mørk flis på 1024 × 1024 med runde hjørner (rx 230), skygge og glans.
// Tegningen er den samme som i assets/brand/logoer.mjs (felles for Skjold Drive, Kontor, Skriv og Notat).
export const ICON_BOX = 1024;

// Fargevarianter for appikonet. Nøklene (a, b, c) og de interne navnene (Ark, Krystall, Marg)
// beholdes slik at ikonvalget til eksisterende installasjoner fortsatt virker etter oppdatering.
// Mørk (b) er den godkjente tegningen; Lys og Gull er samme tegning i andre farger.
export const ICON_VARIANTS = {
  b: { label: 'Mørk', base: '#081816', bg: ['#0f2a26', '#081816'], back: ['#3fd1b0', '#1f9e85'], card: ['#ffffff', '#e4f3ef'], accent: '#1f9e85' },
  a: { label: 'Lys', base: COLORS.paper, bg: [COLORS.paper, '#dcebe6'], back: ['#3fd1b0', '#1f9e85'], card: ['#ffffff', '#f3f9f7'], accent: '#1f9e85' },
  c: { label: 'Gull', base: COLORS.ink, bg: ['#1c1709', COLORS.ink], back: [COLORS.gold, COLORS.goldDark], card: ['#ffffff', '#f6efe0'], accent: '#b8862a' }
};

const grad = (id, a, b) => `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`;
const blank = (d, fill, p) => `<g filter="url(#${p}sh)"><path d="${d}" fill="${fill}"/><path d="${d}" fill="url(#${p}gl)"/></g>`;
const BACK = 'M260,300 h420 q40,0 40,40 v380 q0,40 -40,40 h-420 q-40,0 -40,-40 v-380 q0,-40 40,-40z';
const CARD = 'M330,260 h400 q44,0 44,44 v420 q0,44 -44,44 h-400 q-44,0 -44,-44 v-420 q0,-44 44,-44z';

// Gradientene, skyggen og glansen. id er en forstavelse som må være unik når flere ikoner står på samme side.
export const iconDefs = (v, p = '') =>
  `<defs><filter id="${p}sh" x="-30%" y="-30%" width="160%" height="170%"><feDropShadow dx="0" dy="18" stdDeviation="18" flood-color="#000" flood-opacity=".45"/></filter>` +
  `<linearGradient id="${p}gl" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".45"/><stop offset=".5" stop-color="#fff" stop-opacity=".04"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>` +
  grad(p + 'n1', ...v.back) + grad(p + 'n2', ...v.card) + grad(p + 'bg', ...v.bg) + '</defs>';
// Notatkortene (innholdet i en viewBox på 0 0 1024 1024)
export const iconMotif = (v, p = '') =>
  `<g transform="rotate(-10 512 560)">${blank(BACK, `url(#${p}n1)`, p)}</g>` + blank(CARD, `url(#${p}n2)`, p) +
  `<path d="M370,370 l40,40 l80,-80" fill="none" stroke="${v.accent}" stroke-width="34" stroke-linecap="round" stroke-linejoin="round"/>` +
  [0, 1, 2].map(i => `<rect x="370" y="${470 + i * 70}" width="${i == 2 ? 220 : 330}" height="30" rx="15" fill="${v.accent}" fill-opacity="${i == 0 ? .9 : .55}"/>`).join('');
// Flisen: avrundet, eller (rounded: false) helt ut i kantene, til steder der systemet runder selv (iOS, Android, maskable).
export function iconInner(variant = 'b', { rounded = true, id = '' } = {}) {
  const v = ICON_VARIANTS[variant] || ICON_VARIANTS.b;
  return iconDefs(v, id) + `<rect width="1024" height="1024"${rounded ? ' rx="230"' : ''} fill="url(#${id}bg)"/>`;
}

// Logo: app-ikonet fulgt av ordmerket «SKJOLD Notat» (Sora 600 med sperring, og Sora 300 i gull)
export const logoSvg = ({ text, gold }) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="310" height="44" viewBox="0 0 310 44">` +
  `<svg x="2" y="2" width="40" height="40" viewBox="0 0 1024 1024">${iconInner('b', { id: 'logo-' })}${iconMotif(ICON_VARIANTS.b, 'logo-')}</svg>` +
  `<text x="56" y="30" font-family="Sora, system-ui, sans-serif" font-size="22" fill="${text}"><tspan font-weight="600" letter-spacing="3.5">SKJOLD</tspan><tspan dx="8" font-weight="300" fill="${gold}">Notat</tspan></text></svg>`;

// Appikon som SVG. rounded: avrundet flis (Mac, PWA, i appen); ellers fylt firkant (iOS/Android maskerer selv).
// zoom < 1 krymper motivet rundt midten, for adaptive/maskable ikoner som beskjæres. bg: false gir bare motivet.
export function iconSvg(variant = 'b', { rounded = true, zoom = 1, size = 1024, bg = true, motif = true, id = '' } = {}) {
  const v = ICON_VARIANTS[variant] || ICON_VARIANTS.b;
  const t = f(512 - 512 * zoom);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 1024 1024">` +
    (bg ? iconInner(variant, { rounded, id }) : iconDefs(v, id)) +
    (motif ? (zoom === 1 ? iconMotif(v, id) : `<g transform="translate(${t} ${t}) scale(${zoom})">${iconMotif(v, id)}</g>`) : '') + '</svg>';
}

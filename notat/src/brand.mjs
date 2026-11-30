// Skjold-merket: fem avrundede loddrette streker som henger ned fra en felles topplinje (Skjold Lab-familien).
// Geometrien følger fasiten i Skjold-designfilene (skjold-merke-*.svg og skjold-app-ikon.svg).
// Brukes både av React-komponentene og av scripts/icons.mjs, som lager logo og app-ikoner.

// Frittstående merke (skjold-merke-*.svg), skalert til 28 høyt: strek 5.25, avstand 3.5, høyder 14/21/28.
const K = 28 / 117.65;
const MARK = { w: 22.06, gap: 14.70, heights: [58.82, 88.24, 117.65, 88.24, 58.82] };
export const MARK_W = +((MARK.w * 5 + MARK.gap * 4) * K).toFixed(3), MARK_H = 28;
export const BARS = MARK.heights.map((h, i) => ({ x: i * (MARK.w + MARK.gap) * K, y: 0, w: MARK.w * K, h: h * K, rx: MARK.w * K / 2, mid: i === 2 }));

export const COLORS = { ink: '#0b0b0c', paper: '#f2f2ee', gold: '#f0c46a', goldDark: '#d9a441' };

// App-ikonet til Skjold Notat (assets/brand/skjold-notat-ikon.svg): en flis på 200 × 200 med gradient,
// et ark med brettet hjørne og fem linjer, der den midterste er uthevet.
export const ICON_BOX = 200;

// Fargevarianter for appikonet. Nøklene (a, b, c) og de interne navnene (Ark, Krystall, Marg)
// beholdes slik at ikonvalget til eksisterende installasjoner fortsatt virker etter oppdatering.
// Mørk (b) er tegningen fra merket; Lys og Gull er samme tegning i andre farger.
export const ICON_VARIANTS = {
  b: { label: 'Mørk', base: COLORS.ink, tint: '#5fb3a1', mid: '#18181a', end: COLORS.ink, line: COLORS.paper, accent: '#5fb3a1', edge: '#fff' },
  a: { label: 'Lys', base: COLORS.paper, tint: '#5fb3a1', mid: COLORS.paper, end: '#e4e4de', line: COLORS.ink, accent: '#2f8a77', edge: '#000' },
  c: { label: 'Gull', base: COLORS.ink, tint: COLORS.goldDark, mid: '#18181a', end: COLORS.ink, line: COLORS.paper, accent: COLORS.gold, edge: '#fff' }
};

const f = n => +n.toFixed(3);
const rects = (list, bar, mid) => list.map(b => `<rect x="${f(b.x)}" y="${f(b.y)}" width="${f(b.w)}" height="${f(b.h)}" rx="${f(b.rx)}" fill="${b.mid ? mid : bar}"/>`).join('');

// Bare merket, uten bakgrunn
export const markSvg = (bar = COLORS.paper, mid = COLORS.goldDark) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${MARK_W} ${MARK_H}" width="${f(MARK_W * 4)}" height="${MARK_H * 4}">${rects(BARS, bar, mid)}</svg>`;

// Delene av app-ikonet (innholdet i en viewBox på 0 0 200 200). id er id-en til gradienten, som må være
// unik når flere ikoner står på samme side.
export const iconGradient = (v, id) =>
  `<linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${v.tint}" stop-opacity=".38"/><stop offset=".55" stop-color="${v.mid}"/><stop offset="1" stop-color="${v.end}"/></linearGradient>`;
export const iconMotif = v =>
  `<path d="M52 36 h70 l28 28 v96 a12 12 0 0 1 -12 12 h-86 a12 12 0 0 1 -12 -12 v-112 a12 12 0 0 1 12 -12z" fill="${v.line}" fill-opacity=".06" stroke="${v.line}" stroke-opacity=".9" stroke-width="5" stroke-linejoin="round"/>` +
  `<path d="M122 36 v28 h28" fill="none" stroke="${v.line}" stroke-opacity=".9" stroke-width="5" stroke-linejoin="round"/>` +
  [[74, 44], [91, 66], [108, 84], [125, 66], [142, 44]].map(([y, w], i) =>
    `<rect x="62" y="${y}" width="${w}" height="10" rx="5" fill="${i === 2 ? v.accent : v.line}" opacity="${i === 2 ? 1 : 0.85}"/>`).join('');
// Flisen: avrundet med en svak kant, eller (rounded: false) helt ut i kantene uten kant, til steder der
// systemet runder selv (iOS, Android, maskable). Bunnen er alltid ugjennomsiktig.
export function iconInner(variant = 'b', { rounded = true, id = 'g' } = {}) {
  const v = ICON_VARIANTS[variant] || ICON_VARIANTS.b;
  const rx = rounded ? ' rx="46"' : '';
  return `<defs>${iconGradient(v, id)}</defs><rect width="200" height="200"${rx} fill="${v.base}"/><rect width="200" height="200"${rx} fill="url(#${id})"/>` +
    (rounded ? `<rect x="1" y="1" width="198" height="198" rx="45" fill="none" stroke="${v.edge}" stroke-opacity=".08" stroke-width="2"/>` : '');
}

// Logo: app-ikonet fulgt av ordmerket «SKJOLD Notat» (Sora 600 med sperring, og Sora 300 i gull)
export const logoSvg = ({ text, gold }) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="310" height="44" viewBox="0 0 310 44">` +
  `<g transform="translate(2 2) scale(.2)">${iconInner('b', { id: 'logo-g' })}${iconMotif(ICON_VARIANTS.b)}</g>` +
  `<text x="56" y="30" font-family="Sora, system-ui, sans-serif" font-size="22" fill="${text}"><tspan font-weight="600" letter-spacing="3.5">SKJOLD</tspan><tspan dx="8" font-weight="300" fill="${gold}">Notat</tspan></text></svg>`;

// Appikon som SVG. rounded: avrundet flis (Mac, PWA, i appen); ellers fylt firkant (iOS/Android maskerer selv).
// zoom < 1 krymper motivet rundt midten, for adaptive/maskable ikoner som beskjæres. bg: false gir bare motivet.
export function iconSvg(variant = 'b', { rounded = true, zoom = 1, size = 1024, bg = true, motif = true } = {}) {
  const v = ICON_VARIANTS[variant] || ICON_VARIANTS.b;
  const t = f(100 - 100 * zoom);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 200 200">` +
    (bg ? iconInner(variant, { rounded }) : '') +
    (motif ? `<g transform="translate(${t} ${t}) scale(${zoom})">${iconMotif(v)}</g>` : '') + '</svg>';
}

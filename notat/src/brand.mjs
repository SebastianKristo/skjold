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

// App-ikonet til Skjold Notat (nytt 16.12.2026): en notatblokk med spiral, linjer og en blyant, i samme flate stil som
// Notat-ikonet i Skjold Ikoner (ikoner/svg/skjold_notat.svg, tegnet etter designreglene til Delta Icons). Vår egen tegning.
// Tegnet i en viewBox på 192 og skalert opp til flisen på 1024 × 1024 med runde hjørner (rx 230).
export const ICON_BOX = 1024;
// Notatblokken (192-rutenett). Bytt arkfargen med {ARK} og linjene med {LINJE}.
const BLOKK = `<path d="M48 36H136Q148 36 148 48V156Q148 168 136 168H48Q36 168 36 156V48Q36 36 48 36Z" fill="#FDF5D9"/><path d="M48 36H136Q148 36 148 48V64H36V48Q36 36 48 36Z" fill="#F9DE81"/><path d="M56 26.0A4.0 4.0 0 0 1 64 26.0V46.0A4.0 4.0 0 0 1 56 46.0Z" fill="#83868C"/><path d="M78 26.0A4.0 4.0 0 0 1 86 26.0V46.0A4.0 4.0 0 0 1 78 46.0Z" fill="#83868C"/><path d="M100 26.0A4.0 4.0 0 0 1 108 26.0V46.0A4.0 4.0 0 0 1 100 46.0Z" fill="#83868C"/><path d="M122 26.0A4.0 4.0 0 0 1 130 26.0V46.0A4.0 4.0 0 0 1 122 46.0Z" fill="#83868C"/><path d="M55.5 84H124.5A3.5 3.5 0 0 1 124.5 91H55.5A3.5 3.5 0 0 1 55.5 84Z" fill="#E2C9B0"/><path d="M55.5 104H124.5A3.5 3.5 0 0 1 124.5 111H55.5A3.5 3.5 0 0 1 55.5 104Z" fill="#E2C9B0"/><path d="M55.5 124H124.5A3.5 3.5 0 0 1 124.5 131H55.5A3.5 3.5 0 0 1 55.5 124Z" fill="#E2C9B0"/><path d="M55.5 144H96.5A3.5 3.5 0 0 1 96.5 151H55.5A3.5 3.5 0 0 1 55.5 144Z" fill="#E2C9B0"/><path d="M36 148H148V156Q148 168 136 168H48Q36 168 36 156Z" fill="#000000" fill-opacity="0.06"/><g transform="rotate(38 140 118)"><path d="M134 62H146Q150 62 150 66V76Q150 80 146 80H134Q130 80 130 76V66Q130 62 134 62Z" fill="#FF837D"/><path d="M130 78H150V88H130Z" fill="#B1B5BD"/><path d="M130 88H150V140H130Z" fill="#F8C18C"/><path d="M140 88H150V140H140Z" fill="#000000" fill-opacity="0.08"/><path d="M130 140H150L140 164Z" fill="#FCECDC"/><path d="M136.25 155H143.75L140 164Z" fill="#4A4A4A"/></g>`;
// Plassering på flisen: midten av motivet (inkludert blyanten) havner midt på flisen, og det fyller omtrent 61 %.
const PLASS = 'translate(512 512) scale(4.3) translate(-109 -95)';

// Fargevarianter for appikonet. Nøklene (a, b, c) og de interne navnene (Ark, Krystall, Marg)
// beholdes slik at ikonvalget til eksisterende installasjoner fortsatt virker etter oppdatering.
// Standard (b) er mørk Skjold-flis, Lys er hvit flis, Gull er gull flis.
export const ICON_VARIANTS = {
  b: { label: 'Standard', base: '#16161a', edge: '#fff', ark: '#FDF5D9', linje: '#E2C9B0' },
  a: { label: 'Lys', base: '#fbfbf8', edge: '#000', ark: '#FDF5D9', linje: '#E2C9B0' },
  c: { label: 'Gull', base: COLORS.gold, edge: '#000', ark: '#FFFBEF', linje: '#E2C9B0' }
};

// Notatblokken (innholdet i en viewBox på 0 0 1024 1024). p (forstavelse for id-er) brukes ikke, men står igjen
// så kallene er de samme som før.
export const iconMotif = (v, p = '') =>
  `<g transform="${PLASS}">${BLOKK.replace('#FDF5D9', v.ark).replaceAll('#E2C9B0', v.linje)}</g>`;
// Flisen: avrundet (med en svak kant, så den hvite flisen synes på hvit bakgrunn), eller (rounded: false) helt ut
// i kantene uten kant, til steder der systemet runder selv (iOS, Android, maskable).
export function iconInner(variant = 'b', { rounded = true } = {}) {
  const v = ICON_VARIANTS[variant] || ICON_VARIANTS.b;
  return rounded
    ? `<rect width="1024" height="1024" rx="230" fill="${v.base}"/><rect x="5" y="5" width="1014" height="1014" rx="225" fill="none" stroke="${v.edge}" stroke-opacity=".08" stroke-width="10"/>`
    : `<rect width="1024" height="1024" fill="${v.base}"/>`;
}

// Logo: app-ikonet (notatblokken) fulgt av ordmerket «SKJOLD Notat» (Sora 600 med sperring, og Sora 300 i gull)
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

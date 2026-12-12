// De fire logoene: Skjold Drive, Skjold Kontor, Skjold Skriv og Skjold Notat (godkjent av eieren 30.11.2026;
// Notat har fått nytt ikon 11.12.2026: «E · Skjold-boksen», en hvit flis med en svart-hvit kloss og Skjold-merket).
// Drive og Kontor har fått nye, fargerike fliser (11.12.2026, docs/produkter/logo/flis.mjs); de gamle tegningene står
// her fortsatt fordi fila er felles med de gamle repoene.
// Samme fil ligger i skjold, pult-forsterker, latex-editor og notat-program. Endrer du tegningen, endre den overalt.
//
// Alle er tegnet på en flis på 1024 × 1024 med runde hjørner (rx 230). Drive og Kontor har gradient, skygge og glans; Skriv er
// i flis-stilen (mørk flis, gjennomsiktige former, valgt 12.12.2026);
// Notat er flat svart på hvitt, med en svak kant rundt den avrundede flisen.
//   ikon(navn)                                  flisen slik den er godkjent (SVG-tekst)
//   ikon(navn, { rund: false })                 helt ut i kantene, for iOS og andre steder systemet runder selv
//   ikon(navn, { motiv: false, rund: false })   bare bakgrunnen (bakgrunnen i et adaptivt Android-ikon)
//   ikon(navn, { bakgrunn: false, skala: 2/3 }) bare motivet, krympet rundt midten (forgrunnen i et adaptivt ikon)
//   flat(navn, farge)                           motivet i én farge på gjennomsiktig bakgrunn (menylinje og maler)
//   await tegner()                              lager PNG med Chromium (Playwright): png(svg, størrelse, fil, { fyll })
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

const g = (id, a, b, v = true) => `<linearGradient id="${id}" x1="0" y1="0" x2="${v ? 0 : 1}" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`;
const D = `<filter id="sh" x="-30%" y="-30%" width="160%" height="170%"><feDropShadow dx="0" dy="18" stdDeviation="18" flood-color="#000" flood-opacity=".45"/></filter><linearGradient id="gl" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".45"/><stop offset=".5" stop-color="#fff" stop-opacity=".04"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>`;
const blank = (d, f) => `<g filter="url(#sh)"><path d="${d}" fill="${f}"/><path d="${d}" fill="url(#gl)"/></g>`;
// Mappe med fane (Drive) og ark med brettet hjørne (Kontor)
const mappe = (x, y, w, h, r = 46) => { const t = w * .38, th = h * .16; return `M${x + r},${y} H${x + t - 20} Q${x + t},${y} ${x + t + 20},${y + th * .6} L${x + t + 40},${y + th} H${x + w - r} Q${x + w},${y + th} ${x + w},${y + th + r} V${y + h - r} Q${x + w},${y + h} ${x + w - r},${y + h} H${x + r} Q${x},${y + h} ${x},${y + h - r} V${y + r} Q${x},${y} ${x + r},${y} Z`; };
const ark = (x, y, w, h, r = 40, f = 90) => `M${x + r},${y} H${x + w - f} L${x + w},${y + f} V${y + h - r} Q${x + w},${y + h} ${x + w - r},${y + h} H${x + r} Q${x},${y + h} ${x},${y + h - r} V${y + r} Q${x},${y} ${x + r},${y} Z`;

// ---------- tegningene ----------
const DRIVE = [mappe(200, 250, 560, 420), mappe(240, 330, 560, 420), mappe(280, 410, 560, 420)];
const linjer = (x, y, f = 'fill="#fff" fill-opacity=".9"') => [0, 1, 2, 3].map((i) => `<rect x="${x}" y="${y + i * 48}" width="${i == 3 ? 150 : 230}" height="20" rx="10" ${f}/>`).join('');
const rutenett = (f = (r) => `fill="#fff" fill-opacity="${r == 0 ? .95 : .7}"`) => `<g transform="translate(372,410)">${[0, 1, 2].map((r) => [0, 1, 2].map((c) => `<rect x="${c * 92}" y="${r * 72}" width="80" height="60" rx="10" ${f(r)}/>`).join('')).join('')}</g>`;
const KONTOR = [['rotate(-14 512 600)', ark(230, 260, 380, 500)], ['rotate(-2 512 600)', ark(320, 250, 380, 500)], ['rotate(10 512 600)', ark(410, 280, 380, 500)]];
const SIGMA = 'M136 64 H90 L118 96 L90 128 H136';
// (Den gamle Skriv-tegningen, en fyllepennspiss med blekkstrek, er byttet ut 12.12.2026.)
// Notat: kloss (konveks hylle av forsiden og forsiden flyttet ned til høyre, med samme strek) og forside, med
// Skjold-merket inni (fem streker fra en felles topplinje, rotert -2°). Merket: [x, y, bredde, høyde] per strek.
const KLOSS = 'M225.3 276.5 L225.5 270.3 L226.3 264.7 L227.5 259.5 L229.3 254.9 L231 251.5 L233.1 248.5 L235.5 245.8 L238.2 243.4 L241.3 241.3 L244.6 239.5 L248.3 238.1 L253.4 236.7 L258.9 235.9 L747.5 204.8 L753.7 205 L759.3 205.8 L764.5 207.1 L769.1 208.8 L772.5 210.6 L775.5 212.6 L778.2 215 L840.9 277.8 L843.2 280.7 L845.1 283.9 L846.7 287.4 L848.2 292.3 L849.3 297.6 L849.8 303.5 L870.4 788.5 L870.2 794.6 L869.4 800.3 L868.1 805.4 L866.4 810.1 L864.6 813.4 L862.6 816.5 L860.2 819.2 L857.4 821.6 L854.4 823.7 L851 825.4 L847.4 826.9 L842.3 828.2 L836.8 829.1 L348.2 860.2 L342 859.9 L336.4 859.2 L331.2 857.9 L326.6 856.2 L323.2 854.4 L320.2 852.3 L317.4 849.9 L254.8 787.2 L252.5 784.3 L250.6 781.1 L249 777.6 L247.5 772.7 L246.4 767.4 L245.9 761.5Z';
const FORSIDE = 'M266.2 235.5 L747.5 204.8 Q788.5 204.8 788.5 245.8 L809 727 Q809 768 768 768 L286.7 798.7 Q245.8 798.7 245.8 757.8 L225.3 276.5 Q225.3 235.5 266.2 235.5Z';
const STREK = 40.96;
const MERKE = [[327.7,370.0,49.4,131.8],[410.0,370.0,49.4,197.7],[492.4,370.0,49.4,263.6],[574.8,370.0,49.4,197.7],[657.1,370.0,49.4,131.8]];
const notatMerke = (f) => `<g transform="rotate(-2 517.12 501.76)">${MERKE.map(([x, y, w, h]) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${+(w / 2).toFixed(1)}" ${f}/>`).join('')}</g>`;
const NK = '#111113', NH = '#fbfbf8';

export const LOGOER = {
  // Drive: tre mapper stablet i vifte, fra rust bak til korall foran, på mørk bakgrunn
  drive: {
    navn: 'Skjold Drive', bg: ['#1c1412', '#0e0b0a'],
    defs: g('d1', '#7a3b2c', '#5a2a20') + g('d2', '#c95b3f', '#a8432c') + g('d3', '#f08a5d', '#e0705a'),
    motiv: blank(DRIVE[0], 'url(#d1)') + blank(DRIVE[1], 'url(#d2)') + blank(DRIVE[2], 'url(#d3)'),
  },
  // Kontor: tre ark i vifte – presentasjon (oransje), regneark (grønt rutenett) og dokument (blå med linjer)
  kontor: {
    navn: 'Skjold Kontor', bg: ['#2a2210', '#120f08'],
    defs: g('k1', '#ff9a4d', '#f06a2a') + g('k2', '#3ccf8e', '#1f9e6a') + g('k3', '#5b8cff', '#3a62e0'),
    motiv: `<g transform="${KONTOR[0][0]}">${blank(KONTOR[0][1], 'url(#k1)')}</g>` +
      `<g transform="${KONTOR[1][0]}">${blank(KONTOR[1][1], 'url(#k2)')}${rutenett()}</g>` +
      `<g transform="${KONTOR[2][0]}">${blank(KONTOR[2][1], 'url(#k3)')}${linjer(462, 440)}</g>`,
  },
  // Skriv (valgt av eieren 12.12.2026): to ark, gull bak og indigo foran, med en stor hvit Σ (LaTeX-preg).
  // Flis-stilen fra docs/produkter/logo/flis.mjs: mørk flis på skrå og motivet tegnet på et rutenett på 200 × 200.
  skriv: {
    navn: 'Skjold Skriv', bg: ['#26262a', '#0b0b0c'], skraa: true, kant: '#fff',
    defs: '',
    motiv: `<g transform="scale(5.12)"><rect x="40" y="46" width="96" height="120" rx="18" fill="#f0c46a" fill-opacity=".6"/>` +
      `<rect x="64" y="34" width="96" height="124" rx="18" fill="#7a8cff" fill-opacity=".95"/>` +
      `<path d="${SIGMA}" fill="none" stroke="#f2f2ee" stroke-width="11" stroke-linecap="round" stroke-linejoin="round"/></g>`,
  },
  // Notat: «E · Skjold-boksen». Hvit boks med tykk svart kant, litt skjev, med svarte sider (en kloss) og Skjold-merket
  notat: {
    navn: 'Skjold Notat', bg: [NH, NH], kant: '#000',
    defs: '',
    motiv: `<path d="${KLOSS}" fill="${NK}" stroke="${NK}" stroke-width="${STREK}" stroke-linejoin="round"/>` +
      `<path d="${FORSIDE}" fill="${NH}" stroke="${NK}" stroke-width="${STREK}" stroke-linejoin="round"/>` + notatMerke(`fill="${NK}"`),
  },
};

/** Gir alle id-ene i SVG-en et forstavelse, så flere ikoner kan stå på samme side. */
export const medId = (svg, pre) => pre ? svg.replace(/id="([^"]+)"/g, `id="${pre}$1"`).replace(/url\(#([^)]+)\)/g, `url(#${pre}$1)`) : svg;

/**
 * Ikonet som SVG-tekst. Standardvalgene gir nøyaktig den godkjente tegningen.
 *   rund: runde hjørner (rx 230) eller helt ut i kantene · bakgrunn/motiv: ta med flisen og/eller tegningen
 *   skala: krymp motivet rundt midten · str: width/height på svg-en · id: forstavelse på id-ene
 */
export function ikon(navn, { rund = true, bakgrunn = true, motiv = true, skala = 1, str, id = '' } = {}) {
  const l = LOGOER[navn];
  if (!l) throw new Error(`Ukjent logo «${navn}»`);
  const wh = str ? ` width="${str}" height="${str}"` : '';
  const t = +(512 - 512 * skala).toFixed(3);
  const m = skala === 1 ? l.motiv : `<g transform="translate(${t} ${t}) scale(${skala})">${l.motiv}</g>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024"${wh}><defs>${D}${l.defs}${g('bg', l.bg[0], l.bg[1], !l.skraa)}</defs>` +
    (bakgrunn ? `<rect width="1024" height="1024"${rund ? ' rx="230"' : ''} fill="url(#bg)"/>` : '') +
    // Lyse fliser (Notat) får en svak kant, så de synes på hvit bakgrunn
    (bakgrunn && rund && l.kant ? `<rect x="5" y="5" width="1014" height="1014" rx="225" fill="none" stroke="${l.kant}" stroke-opacity=".08" stroke-width="10"/>` : '') + (motiv ? m : '') + '</svg>';
  return medId(svg, id);
}

/** Innholdet i svg-en (uten <svg>-taggen), til å legge inn i en annen SVG. */
export const indre = (svg) => svg.replace(/^<svg[^>]*>|<\/svg>$/g, '');

// ---------- flat utgave: én farge, delene skilles med luft (masker) ----------
const KUTT = 'fill="#000" stroke="#000" stroke-width="40" stroke-linejoin="round"';
const lag = (id, form, kutt, farge) =>
  `<mask id="${id}" maskUnits="userSpaceOnUse" x="0" y="0" width="1024" height="1024"><rect width="1024" height="1024" fill="#fff"/>${kutt}</mask><g mask="url(#${id})">${form(`fill="${farge}"`)}</g>`;
const FLAT = {
  drive: (c) => DRIVE.map((d, i) => lag('m' + i, (f) => `<path d="${d}" ${f}/>`, DRIVE.slice(i + 1).map((n) => `<path d="${n}" ${KUTT}/>`).join(''), c)).join(''),
  kontor: (c) => {
    const ark = (i, f) => `<g transform="${KONTOR[i][0]}"><path d="${KONTOR[i][1]}" ${f}/></g>`;
    const hull = ['', `<g transform="${KONTOR[1][0]}">${rutenett(() => 'fill="#000"')}</g>`, `<g transform="${KONTOR[2][0]}">${linjer(462, 440, 'fill="#000"')}</g>`];
    return [0, 1, 2].map((i) => lag('m' + i, (f) => ark(i, f), [1, 2].filter((j) => j > i).map((j) => ark(j, KUTT)).join('') + hull[i], c)).join('');
  },
  skriv: (c) => `<g transform="scale(5.12)"><mask id="m0" maskUnits="userSpaceOnUse" x="0" y="0" width="200" height="200"><rect width="200" height="200" fill="#fff"/>` +
    `<rect x="64" y="34" width="96" height="124" rx="18" fill="#000" stroke="#000" stroke-width="8"/></mask>` +
    `<rect x="40" y="46" width="96" height="120" rx="18" fill="${c}" mask="url(#m0)"/><mask id="m1" maskUnits="userSpaceOnUse" x="0" y="0" width="200" height="200">` +
    `<rect width="200" height="200" fill="#fff"/><path d="${SIGMA}" fill="none" stroke="#000" stroke-width="11" stroke-linecap="round" stroke-linejoin="round"/></mask>` +
    `<rect x="64" y="34" width="96" height="124" rx="18" fill="${c}" mask="url(#m1)"/></g>`,
  // Kanten og sidene i fargen, forsiden gjennomsiktig, merket i fargen
  notat: (c) => lag('m0', (f) => `<path d="${KLOSS}" ${f} stroke="${c}" stroke-width="${STREK}" stroke-linejoin="round"/><path d="${FORSIDE}" ${f} stroke="${c}" stroke-width="${STREK}" stroke-linejoin="round"/>` + notatMerke(f),
    `<path d="${FORSIDE}" fill="#000"/><path d="${FORSIDE}" fill="none" stroke="#fff" stroke-width="${STREK}" stroke-linejoin="round"/>` + notatMerke('fill="#fff"'), c),
};
/** Motivet i én farge på gjennomsiktig bakgrunn, beskåret til motivet (luft 12 % rundt). */
export const flat = (navn, farge = '#f2f2ee', str) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="128 128 768 768"${str ? ` width="${str}" height="${str}"` : ''}>${FLAT[navn](farge)}</svg>`;

/** Ordmerket «SKJOLD <Navn>» med ikonet foran (lys: til lys bakgrunn). */
export const ordmerke = (navn, lys) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 560 120" width="560" height="120">
<svg x="8" y="12" width="96" height="96" viewBox="0 0 1024 1024">${indre(ikon(navn, { id: 'o' }))}</svg>
<text x="124" y="62" font-family="'IBM Plex Mono', ui-monospace, monospace" font-weight="600" font-size="20" letter-spacing="7" fill="${lys ? '#5a5a56' : '#8b8b86'}">SKJOLD</text>
<text x="122" y="100" font-family="Sora, Helvetica, Arial, sans-serif" font-weight="800" font-size="40" letter-spacing="-1" fill="${lys ? '#0b0b0c' : '#f2f2ee'}">${LOGOER[navn].navn.replace('Skjold ', '')}</text></svg>`;

/** Splash: flisen midt på en flate (gjennomsiktig, eller fylt med `fyll`). andel = flisens bredde av den korteste siden. */
export const splash = (navn, b, h, andel = 0.28, fyll) => {
  const t = Math.min(b, h) * andel;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${b}" height="${h}" viewBox="0 0 ${b} ${h}">${fyll ? `<rect width="${b}" height="${h}" fill="${fyll}"/>` : ''}` +
    `<svg x="${(b - t) / 2}" y="${(h - t) / 2}" width="${t}" height="${t}" viewBox="0 0 1024 1024">${indre(ikon(navn))}</svg></svg>`;
};

/**
 * Starter Chromium (Playwright) og gir png(svg, størrelse, fil, { fyll, h }) og lukk().
 * Playwright hentes fra prosjektet eller den globale installasjonen (npm i -g playwright).
 */
export async function tegner() {
  let pw;
  try { pw = createRequire(import.meta.url)('playwright'); } catch {
    pw = createRequire(process.execPath.replace(/bin\/node(\.exe)?$/, 'lib/node_modules/'))('playwright');
  }
  const b = await pw.chromium.launch();
  const p = await b.newPage({ viewport: { width: 1024, height: 1024 } });
  return {
    async png(svg, str, fil, { fyll, h = str } = {}) {
      const s = svg.replace(/^<svg[^>]*>/, (t) => t.replace(/ (width|height)="[^"]*"/g, '').replace(/>$/, ` width="${str}" height="${h}">`));
      await p.setViewportSize({ width: Math.max(str, 16), height: Math.max(h, 16) });
      await p.setContent(`<!doctype html><html><body style="margin:0;background:${fyll || 'transparent'}">${s}</body></html>`);
      mkdirSync(dirname(fil), { recursive: true });
      await p.screenshot({ path: fil, omitBackground: !fyll, clip: { x: 0, y: 0, width: str, height: h } });
    },
    lukk: () => b.close(),
  };
}

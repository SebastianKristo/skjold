// De fargerike flisene: Skjold Drive, Skjold Kontor (Kontor, Dokument, Regneark og Presentasjon), Skjold Lyd og
// Skjold Cloud (laget 12.12.2026, til tjenestetabellen i README), Skjold Backup og Skjold Torget (valgt av eieren 12.12.2026),
// i samme stil som Skjold Bilder (bilder/merke/). Drive og Kontor er godkjent av eieren 11.12.2026. Tegningene er våre egne.
//
// Mørk flis (gradient fra #26262a til #0b0b0c, tynn lys kant) med gjennomsiktige, fargede former og hvite symboler.
// Fargene er Skjold-familien: indigo, grønn, gull, korall og magenta.
// Motivet er tegnet på et rutenett på 200 × 200 og skaleres opp til 1024 × 1024 (rx 230, som de andre logoene).
//
//   flis(navn)                                  flisen med runde hjørner (SVG-tekst)
//   flis(navn, { rund: false })                 helt ut i kantene, uten kant (iOS og Android runder selv)
//   flis(navn, { motiv: false, rund: false })   bare bakgrunnen (bakgrunnen i et adaptivt Android-ikon)
//   flis(navn, { bakgrunn: false, skala: 2/3 }) bare motivet, krympet rundt midten (forgrunnen i et adaptivt ikon)
//   flat(navn, farge)                           motivet i én farge på gjennomsiktig bakgrunn (menylinje og lys bakgrunn)
//   ordmerke(navn, lys) · splash(navn, b, h, andel)
// PNG lages med tegner() fra logoer.mjs (Chromium via Playwright).
import { medId, indre } from './logoer.mjs';

export const FARGE = { indigo: '#7a8cff', gronn: '#5fb3a1', gull: '#f0c46a', korall: '#e0705a', magenta: '#b04a9a', teal: '#3fb8a0' };
const HVIT = '#f2f2ee';
const { indigo, gronn, gull, korall, magenta, teal } = FARGE;

// Et lag er én form: el(attributter) tegner den, fyll er fargen i den fargede utgaven, og symbol(farge) er det hvite
// symbolet som ligger oppå formen (i den flate utgaven skjæres symbolet ut av formen).
const kort = (x, y, b, h, r = 16) => (a) => `<rect x="${x}" y="${y}" width="${b}" height="${h}" rx="${r}" ${a}/>`;
const fyll = (f, op) => `fill="${f}" fill-opacity="${op}"`;
const strek = (d, b = 7) => (f) => `<path d="${d}" fill="none" stroke="${f}" stroke-width="${b}" stroke-linecap="round" stroke-linejoin="round"/>`;
// Bue: en ringbit rundt (cx, cy) fra radius r1 til r2, ± v grader fra vannrett (lydbølge)
const bue = (cx, cy, r1, r2, v) => (a) => {
  const p = (r, s) => { const t = (s * v * Math.PI) / 180; return `${+(cx + r * Math.cos(t)).toFixed(2)} ${+(cy + r * Math.sin(t)).toFixed(2)}`; };
  return `<path d="M${p(r2, -1)} A${r2} ${r2} 0 0 1 ${p(r2, 1)} L${p(r1, 1)} A${r1} ${r1} 0 0 0 ${p(r1, -1)} Z" stroke-linejoin="round" ${a}/>`;
};
// Sky: flat bunn og tre runde topper (sirkler rundt (34, 62), (62, 46) og (90, 62)), 96 × 64 med midten i (62, 50).
// sky(k, x, y): skalert med k og flyttet så midten havner i (x, y).
const SKY = 'M34 82A20 20 0 0 1 34.29 42A28 28 0 0 1 89.71 42A20 20 0 0 1 90 82Z';
const skyFlytt = (k, x, y) => `translate(${+(x - 62 * k).toFixed(2)} ${+(y - 50 * k).toFixed(2)}) scale(${k})`;
const sky = (k, x, y) => (a) => `<path d="${SKY}" transform="${skyFlytt(k, x, y)}" ${a}/>`;
// Strek som lag: fargen fra fyll-attributtene blir strekfarge. I kuttet (flat utgave) blir streken litt bredere.
const strekLag = (d, b) => (a) => a.includes('stroke=')
  ? `<path d="${d}" fill="none" stroke="#000" stroke-width="${b + 8}" stroke-linecap="round" stroke-linejoin="round"/>`
  : `<path d="${d}" fill="none" ${a.replace(/fill/g, 'stroke')} stroke-width="${b}" stroke-linecap="round" stroke-linejoin="round"/>`;
// Fylt form med avrundede hjørner (en strek i samme farge rundt)
const rundForm = (d, b) => (a) => a.includes('stroke=') ? `<path d="${d}" ${a}/>`
  : `<path d="${d}" ${a} ${a.replace(/fill/g, 'stroke')} stroke-width="${b}" stroke-linejoin="round"/>`;
// Skjold-merket: fem toppjusterte stolper, den midterste i gull
const stolper = (x0, y, k) => (f) => [[0, 13], [11, 20], [22, 26], [33, 20], [44, 13]].map(([dx, h], i) =>
  `<rect x="${+(x0 + dx * k).toFixed(2)}" y="${y}" width="${+(7 * k).toFixed(2)}" height="${+(h * k).toFixed(2)}" rx="${+(3.5 * k).toFixed(2)}" fill="${i === 2 && f !== '#000' ? gull : f}"/>`).join('');
const SPILL ='M97 78.5v33a3 3 0 0 0 4.5 2.6l27.5-16.5a3 3 0 0 0 0-5.2L103.5 75.9a3 3 0 0 0-4.5 2.6z';

export const MOTIV = {
  // Drive: tre stablede kort på skrå trapp, indigo bakerst (nede til venstre), grønn i midten og gull forrest
  // (oppe til høyre). Kontor har kortene i vifte; Drive har dem i trapp. Midten av motivet er (100, 100).
  drive: {
    navn: 'Skjold Drive',
    lag: [[indigo, 38, 74, 0.75], [gronn, 50, 60, 0.7], [gull, 62, 46, 0.75]]
      .map(([f, x, y, op]) => ({ el: kort(x, y, 100, 80), fyll: fyll(f, op) })),
  },
  // Dokument: to kort, magenta bak og indigo foran, med tekstlinjer
  dokument: {
    navn: 'Skjold Dokument',
    lag: [
      { el: kort(46, 48, 82, 108), fyll: fyll(magenta, 0.6) },
      { el: kort(62, 38, 92, 124), fyll: fyll(indigo, 0.9),
        symbol: (f) => [[64, 60], [82, 60], [100, 44], [118, 54], [136, 34]].map(([y, l]) => strek(`M78 ${y}h${l}`)(f)).join('') },
    ],
  },
  // Regneark: to kort, gull bak og grønt foran, med rutenett
  regneark: {
    navn: 'Skjold Regneark',
    lag: [
      { el: kort(38, 49, 112, 92), fyll: fyll(gull, 0.55) },
      { el: kort(50, 59, 112, 92), fyll: fyll(gronn, 0.95),
        symbol: (f) => `<path d="M50 89h112M50 120h112M88 59v92M125 59v92" fill="none" stroke="${f}" stroke-width="5"${f === '#000' ? '' : ' stroke-opacity=".85"'}/>` },
    ],
  },
  // Presentasjon: to lysbilder, magenta bak og korall foran, med spilleknapp og en fot i gull
  presentasjon: {
    navn: 'Skjold Presentasjon',
    lag: [
      { el: kort(34, 41, 116, 76), fyll: fyll(magenta, 0.55) },
      { el: kort(50, 57, 116, 76), fyll: fyll(korall, 0.95), symbol: (f) => `<path d="${SPILL}" fill="${f}"/>` },
      { el: kort(78, 150, 60, 10, 5), fyll: fyll(gull, 0.9) },
    ],
  },
  // Lyd (12.12.2026): en høyttaler i gull med hvit membran, og to lydbuer ut til høyre (korall og indigo)
  lyd: {
    navn: 'Skjold Lyd',
    lag: [
      { el: bue(70, 100, 66, 84, 50), fyll: fyll(indigo, 0.85) },
      { el: bue(70, 100, 44, 60, 50), fyll: fyll(korall, 0.9) },
      { el: kort(38, 46, 64, 108, 18), fyll: fyll(gull, 0.95),
        symbol: (f) => `<circle cx="70" cy="114" r="18" fill="none" stroke="${f}" stroke-width="7"/><circle cx="70" cy="114" r="5" fill="${f}"/><circle cx="70" cy="72" r="8" fill="${f}"/>` },
    ],
  },
  // Cloud (12.12.2026): to skyer, grønn bak og indigo foran, med Skjold-merket (fem toppjusterte stolper, gull i midten) i den fremste
  cloud: {
    navn: 'Skjold Cloud',
    lag: [
      { el: sky(1, 124, 74), fyll: fyll(gronn, 0.65) },
      { el: sky(1.3, 96, 112), fyll: fyll(indigo, 0.92),
        symbol: (f) => `<g transform="${skyFlytt(1.3, 96, 112)}">${[[36, 13], [47, 20], [58, 26], [69, 20], [80, 13]]
          .map(([x, h]) => `<rect x="${x}" y="50" width="8" height="${h}" rx="4" fill="${x === 58 && f !== '#000' ? gull : f}"/>`).join('')}</g>` },
    ],
  },
  // Backup (valgt av eieren 12.12.2026): en sirkelpil i teal rundt en boks i gull. Pilspissen er gull.
  backup: {
    navn: 'Skjold Backup',
    lag: [
      { el: strekLag('M100 42 A58 58 0 1 1 49.8 71', 16), fyll: fyll(teal, 0.9) },
      { el: rundForm('M34 50 L66 52 L50 82 Z', 6), fyll: fyll(gull, 1) },
      { el: kort(72, 74, 56, 52, 12), fyll: fyll(gull, 0.95),
        symbol: (f) => `<path d="M72 92 H128" fill="none" stroke="${f === '#000' ? f : '#0b0b0c'}"${f === '#000' ? '' : ' stroke-opacity=".35"'} stroke-width="6"/><rect x="90" y="81" width="20" height="6" rx="3" fill="${f}"/>` },
    ],
  },
  // Torget (valgt av eieren 12.12.2026): en handlepose i korall med hank i gull og Skjold-merket på posen
  torget: {
    navn: 'Skjold Torget',
    lag: [
      { el: strekLag('M78 70 V58 A22 22 0 0 1 122 58 V70', 10), fyll: fyll(gull, 1) },
      { el: rundForm('M50 72 H150 L144 152 Q143 164 131 164 H69 Q57 164 56 152 Z', 6), fyll: fyll(korall, 0.95), symbol: stolper(64.3, 92, 1.4) },
    ],
  },
  // Kontor: de tre kortene i vifte (indigo, grønn og korall), som en hånd med kort
  kontor: {
    navn: 'Skjold Kontor',
    lag: [[indigo, -16, 0.8], [gronn, 0, 0.88], [korall, 16, 0.95]].map(([f, v, op]) => ({
      el: (a) => `<rect x="66" y="50" width="68" height="96" rx="16" transform="rotate(${v} 100 206)" ${a}/>`, fyll: fyll(f, op),
    })),
  },
};

const tegnMotiv = (m) => {
  const s = m.lag.map((l) => l.el(l.fyll) + (l.symbol ? l.symbol(HVIT) : '')).join('');
  return m.flytt ? `<g transform="translate(${m.flytt[0]} ${m.flytt[1]})">${s}</g>` : s;
};

/**
 * Flisen som SVG-tekst (viewBox 1024).
 *   rund: runde hjørner og kant · bakgrunn/motiv: ta med flisen og/eller tegningen · skala: krymp motivet rundt midten
 *   str: width/height på svg-en · id: forstavelse på id-ene · lys: lys flis (til lys bakgrunn)
 */
export function flis(navn, { rund = true, bakgrunn = true, motiv = true, skala = 1, str, id = '', lys = false } = {}) {
  const m = MOTIV[navn];
  if (!m) throw new Error(`Ukjent flis «${navn}»`);
  const wh = str ? ` width="${str}" height="${str}"` : '';
  const k = 5.12 * skala;
  const t = +(512 - 512 * skala).toFixed(3);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024"${wh}>` +
    (bakgrunn ? `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${lys ? '#ffffff' : '#26262a'}"/><stop offset="1" stop-color="${lys ? '#ecebe5' : '#0b0b0c'}"/></linearGradient></defs>` +
      `<rect width="1024" height="1024"${rund ? ' rx="230"' : ''} fill="url(#g)"/>` +
      (rund ? `<rect x="2" y="2" width="1020" height="1020" rx="228" fill="none" stroke="${lys ? '#000' : '#fff'}" stroke-opacity=".08" stroke-width="4"/>` : '') : '') +
    (motiv ? `<g transform="translate(${t} ${t}) scale(${+k.toFixed(5)})">${tegnMotiv(m)}</g>` : '') + '</svg>';
  return medId(svg, id);
}

// ---------- flat utgave: én farge, formene skilles med luft (masker), symbolene skjæres ut ----------
const KUTT = 'fill="#000" stroke="#000" stroke-width="8" stroke-linejoin="round"';
/** Motivet i én farge på gjennomsiktig bakgrunn, beskåret til motivet. */
export const flat = (navn, farge = HVIT, str) => {
  const m = MOTIV[navn];
  const lag = m.lag.map((l, i) => {
    const kutt = m.lag.slice(i + 1).map((n) => n.el(n.kutt || KUTT)).join('') + (l.symbol ? l.symbol('#000') : '');
    const form = l.el(l.flat ? l.flat(farge) : `fill="${farge}"`);
    return kutt ? `<mask id="m${i}" maskUnits="userSpaceOnUse" x="0" y="0" width="200" height="200"><rect width="200" height="200" fill="#fff"/>${kutt}</mask><g mask="url(#m${i})">${form}</g>` : form;
  }).join('');
  const f = m.flytt ? `<g transform="translate(${m.flytt[0]} ${m.flytt[1]})">${lag}</g>` : lag;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="26 26 148 148"${str ? ` width="${str}" height="${str}"` : ''}>${f}</svg>`;
};

/** Ordmerket «SKJOLD <Navn>» med flisen foran (lys: til lys bakgrunn). */
export const ordmerke = (navn, lys) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 560 120" width="560" height="120">
<svg x="8" y="12" width="96" height="96" viewBox="0 0 1024 1024">${indre(flis(navn, { id: 'o' }))}</svg>
<text x="124" y="62" font-family="'IBM Plex Mono', ui-monospace, monospace" font-weight="600" font-size="20" letter-spacing="7" fill="${lys ? '#5a5a56' : '#8b8b86'}">SKJOLD</text>
<text x="122" y="100" font-family="Sora, Helvetica, Arial, sans-serif" font-weight="800" font-size="40" letter-spacing="-1" fill="${lys ? '#0b0b0c' : HVIT}">${MOTIV[navn].navn.replace('Skjold ', '')}</text></svg>`;

/** Splash: flisen midt på en gjennomsiktig flate. andel = flisens bredde av den korteste siden. */
export const splash = (navn, b, h, andel = 0.28) => {
  const t = Math.min(b, h) * andel;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${b}" height="${h}" viewBox="0 0 ${b} ${h}">` +
    `<svg x="${(b - t) / 2}" y="${(h - t) / 2}" width="${t}" height="${t}" viewBox="0 0 1024 1024">${indre(flis(navn))}</svg></svg>`;
};

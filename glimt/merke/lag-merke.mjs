// Skjold Glimt-merket: det samme merket som Glimt har i Skjoldlab (public/js/glimt.js der, fasit «Glimt AI.dc.html»),
// i tilstanden «klar» og stående stille. Ring med konisk gradient #b23a2a → #e8794a → #7a5ad6 → #3fbf9a (strek 6 % av
// størrelsen), firespisset stjerne i gradient #ffb38a → #ff5a3c (58 % av størrelsen, samme bane som i Skjoldlab), to små
// glimt (oppe til høyre og nede til venstre) og en myk glød bak. På mørk bunn er det store glimtet hvitt med lys rundt.
// Appen viser det levende merket (tenker, svarer, ferdig) med public/glimt-merke.js, som er samme kode som i Skjoldlab.
//
// SVG har ikke konisk gradient, så ringen tegnes som 180 smale buer med fargen regnet ut slik CSS gjør det.
//   node glimt/merke/lag-merke.mjs        (trenger Playwright med Chromium, lokalt eller globalt)
// Lager merket her, ikonene i appen (glimt/public), Unraid-ikonet, flisen i appvelgeren og ikonet på produktsiden.
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tegner, medId, indre } from '../../docs/produkter/logo/logoer.mjs';

const D = dirname(fileURLToPath(import.meta.url));
const R = join(D, '..', '..');

// ---------- fargene og formene fra Skjoldlab ----------
const RING = ['#b23a2a', '#e8794a', '#7a5ad6', '#3fbf9a', '#b23a2a'];
const STJERNE_FRA = '#ffb38a', STJERNE_TIL = '#ff5a3c';
const FERSKEN = '#ffd9c2';
const STJERNE = 'M12 1.5c.6 4.9 4.6 8.9 9.5 9.5v2c-4.9.6-8.9 4.6-9.5 9.5h-0c-.6-4.9-4.6-8.9-9.5-9.5v-2C7.4 10.4 11.4 6.4 12 1.5z';
const BG = ['#1e1c18', '#0b0b0c'];   // flisen, som de andre Skjold-flisene

const f = (n) => +n.toFixed(2);
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const hex = (c) => '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
/** Fargen i den koniske gradienten ved t (0–1, med klokka fra toppen). */
function ringFarge(t) {
  const n = RING.length - 1, i = Math.min(n - 1, Math.floor(t * n)), u = t * n - i;
  const a = rgb(RING[i]), b = rgb(RING[i + 1]);
  return hex(a.map((v, k) => v + (b[k] - v) * u));
}

/**
 * Merket som SVG-elementer i en rute på S × S med øvre venstre hjørne i (x, y), slik glimt(S, 'klar') i Skjoldlab
 * tegner det. mork: hvitt glimt med lys rundt (merket på mørk bunn). glod: den myke gløden bak (Skjoldlab: over 60 px).
 */
export function merke({ S, x = 0, y = 0, mork = true, glod = true, id = 'g' }) {
  const cx = x + S / 2, cy = y + S / 2, R0 = S / 2, bw = Math.max(2, S * 0.06), R1 = R0 - bw;
  const defs = [];
  const deler = [];
  if (glod) {
    // .glm-gl: inset −35 %, radial-gradient(closest-side, rgba(232,121,74,.4), rgba(122,90,214,.18) 55%, transparent).
    // Animasjonen går mellom opasitet .35 og .7; stille står den midt imellom.
    defs.push(`<radialGradient id="${id}gl"><stop offset="0" stop-color="#e8794a" stop-opacity=".4"/><stop offset=".55" stop-color="#7a5ad6" stop-opacity=".18"/><stop offset="1" stop-color="#7a5ad6" stop-opacity="0"/></radialGradient>`);
    deler.push(`<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(S * 0.85)}" fill="url(#${id}gl)" opacity=".5"/>`);
  }
  // Ringen: conic-gradient(from 0deg, …) maskert til en strek på bw.
  const N = 180, buer = [];
  for (let i = 0; i < N; i++) {
    const a0 = (i / N) * 2 * Math.PI, a1 = ((i + 1.6) / N) * 2 * Math.PI;   // overlapper neste bue, så skjøtene ikke synes
    const p = (r, a) => `${f(cx + r * Math.sin(a))},${f(cy - r * Math.cos(a))}`;
    buer.push(`<path d="M${p(R0, a0)}A${f(R0)},${f(R0)} 0 0 1 ${p(R0, a1)}L${p(R1, a1)}A${f(R1)},${f(R1)} 0 0 0 ${p(R1, a0)}Z" fill="${ringFarge((i + 0.5) / N)}"/>`);
  }
  deler.push(`<g>${buer.join('')}</g>`);
  // Stjernen: 58 % av ruta, midt i, gradient på skrå.
  const ss = S * 0.58;
  defs.push(`<linearGradient id="${id}st" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${STJERNE_FRA}"/><stop offset="1" stop-color="${STJERNE_TIL}"/></linearGradient>`);
  deler.push(`<path transform="translate(${f(cx - ss / 2)} ${f(cy - ss / 2)}) scale(${f(ss / 24)})" d="${STJERNE}" fill="url(#${id}st)"/>`);
  // Det store glimtet: top −2 %, right −2 %, 16 % stort. Det lille: bottom 2 %, left −4 %, 10 % stort.
  const t1 = S * 0.16, t2 = S * 0.1;
  if (mork) {
    defs.push(`<filter id="${id}ly" x="-150%" y="-150%" width="400%" height="400%"><feGaussianBlur stdDeviation="${f(S * 0.05)}"/></filter>`);
    deler.push(`<circle cx="${f(x + S * 1.02 - t1 / 2)}" cy="${f(y - S * 0.02 + t1 / 2)}" r="${f(t1 / 2)}" fill="#fff" filter="url(#${id}ly)"/>`);
  }
  deler.push(`<circle cx="${f(x + S * 1.02 - t1 / 2)}" cy="${f(y - S * 0.02 + t1 / 2)}" r="${f(t1 / 2)}" fill="${mork ? '#fff' : FERSKEN}"/>`);
  deler.push(`<circle cx="${f(x - S * 0.04 + t2 / 2)}" cy="${f(y + S * 0.98 - t2 / 2)}" r="${f(t2 / 2)}" fill="${FERSKEN}"/>`);
  return { defs: defs.join(''), svg: deler.join('') };
}

/** Flisen som SVG-tekst: merket på en mørk flis med runde hjørner (rx 230), som de andre Skjold-flisene. */
export function ikon({ rund = true, bakgrunn = true, motiv = true, skala = 1, str, id = '' } = {}) {
  const wh = str ? ` width="${str}" height="${str}"` : '';
  const S = 600 * skala, o = 512 - S / 2 + S * 0.01;   // litt mot høyre: glimtene stikker ut på begge sider
  const m = merke({ S, x: o, y: 512 - S / 2 });
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024"${wh}><defs><linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${BG[0]}"/><stop offset="1" stop-color="${BG[1]}"/></linearGradient>${m.defs}</defs>` +
    (bakgrunn ? `<rect width="1024" height="1024"${rund ? ' rx="230"' : ''} fill="url(#bg)"/>` : '') + (motiv ? m.svg : '') + '</svg>';
  return medId(svg, id);
}

/** Bare merket, uten flis (gjennomsiktig bakgrunn). */
export function bareMerke({ mork = true, glod = false, str } = {}) {
  const S = 100, pad = glod ? 35 : 6;
  const m = merke({ S, x: pad, y: pad, mork, glod });
  const v = S + pad * 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${v} ${v}"${str ? ` width="${str}" height="${str}"` : ''}><defs>${m.defs}</defs>${m.svg}</svg>`;
}

/** Én farge på gjennomsiktig bakgrunn: ringen, stjernen og de to glimtene. */
export const flat = (farge = '#f2f2ee', str) => {
  const S = 100, bw = 6, c = 56, ss = S * 0.58;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 112 112"${str ? ` width="${str}" height="${str}"` : ''}>` +
    `<circle cx="${c}" cy="${c}" r="${S / 2 - bw / 2}" fill="none" stroke="${farge}" stroke-width="${bw}"/>` +
    `<path transform="translate(${f(c - ss / 2)} ${f(c - ss / 2)}) scale(${f(ss / 24)})" d="${STJERNE}" fill="${farge}"/>` +
    `<circle cx="${6 + S * 1.02 - 8}" cy="${6 - S * 0.02 + 8}" r="8" fill="${farge}"/>` +
    `<circle cx="${6 - S * 0.04 + 5}" cy="${6 + S * 0.98 - 5}" r="5" fill="${farge}" fill-opacity=".7"/></svg>`;
};

export const ordmerke = (lys) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 560 120" width="560" height="120">
<svg x="8" y="12" width="96" height="96" viewBox="0 0 1024 1024">${indre(ikon({ id: 'o' }))}</svg>
<text x="124" y="62" font-family="'IBM Plex Mono', ui-monospace, monospace" font-weight="600" font-size="20" letter-spacing="7" fill="${lys ? '#5a5a56' : '#8b8b86'}">SKJOLD</text>
<text x="122" y="100" font-family="Sora, Helvetica, Arial, sans-serif" font-weight="800" font-size="40" letter-spacing="-1" fill="${lys ? '#0b0b0c' : '#f2f2ee'}">Glimt</text></svg>`;

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const filer = {
    'glimt/merke/skjold-glimt-ikon.svg': ikon({ str: 1024 }),
    'glimt/merke/skjold-glimt-merke.svg': bareMerke({ glod: true, str: 170 }),
    'glimt/merke/skjold-glimt-merke-lys-bakgrunn.svg': bareMerke({ mork: false, str: 112 }),
    'glimt/merke/skjold-glimt-ikon-flat.svg': flat('#f2f2ee', 120),
    'glimt/merke/skjold-glimt-ikon-flat-mork.svg': flat('#0b0b0c', 120),
    'glimt/merke/skjold-glimt-ordmerke-mork-bakgrunn.svg': ordmerke(false),
    'glimt/merke/skjold-glimt-ordmerke-lys-bakgrunn.svg': ordmerke(true),
    'glimt/public/icon.svg': ikon().replace('>', '><title>Skjold Glimt</title>'),
    'glimt/public/merke.svg': bareMerke(),
  };
  for (const [n, s] of Object.entries(filer)) { writeFileSync(join(R, n), s + '\n'); console.log(n); }

  const t = await tegner();
  const png = async (svg, str, fil, o) => { await t.png(svg, str, join(R, fil), o); console.log(fil); };
  for (const s of [192, 512, 1024]) await png(ikon(), s, `glimt/merke/skjold-glimt-${s}.png`);
  await png(ikon({ rund: false }), 1024, 'glimt/merke/skjold-glimt-app-ikon.png');
  // Appen (PWA): vanlige ikoner, maskerbart (Android legger på egen form, så motivet holdes i den trygge sonen) og Apple.
  await png(ikon(), 192, 'glimt/public/pwa/ikon-192.png');
  await png(ikon(), 512, 'glimt/public/pwa/ikon-512.png');
  await png(ikon({ rund: false, skala: 0.8 }), 512, 'glimt/public/pwa/ikon-maskable-512.png');
  await png(ikon({ rund: false }), 180, 'glimt/public/icon-180.png');
  await png(ikon(), 512, 'install/unraid/skjold-glimt.png');
  await png(ikon(), 72, 'scripts/appvelger/logo/glimt.png');
  await png(ikon(), 192, 'docs/produkter/img/glimt-ikon.png');
  await t.lukk();
}

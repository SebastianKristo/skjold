// Lager alle app-ikonene for Skjold Media fra én kilde.
//
//   node media/brand/lag-ikoner.mjs        (fra hvor som helst i repoet)
//
// Trenger Playwright med Chromium (npm i -D playwright && npx playwright install chromium). Ikonene er tegnet her i koden
// som SVG, så alt er vårt eget design. Chromium tegner SVG-en på et lerret, og skriptet lager PNG-filene selv
// (RGB uten alfa der Apple krever det).
//
// Ikonene:
//   1 «Vifte»         fem blanke play-trekanter i vifte (gul → oransje → rosa → lilla → hvit) på dyp lilla. Standard.
//   5 «Stor og liten» oransje play foran en mindre blå play, på marineblå.
//   6 «Skjermstabel»  tre stablede skjermer (mørk blå, rosa, gul) med play på den fremste, på petrol.
//
// Skriver:
//   media/brand/appikon/                         SVG + 1024-PNG av hvert ikon (full flate og avrundet), merket alene
//                                                (også ikon-N-merke-lys.svg: merket til hvit bakgrunn)
//   media/web/public/                            favicon.svg, apple-touch-icon.png, icon-192.png, icon-512.png
//   media/apps/apple/Resources/Assets.xcassets   AppIcon, AppIcon-StorOgLiten, AppIcon-Skjermstabel: mørk og tonet
//                                                utgave for iOS 18+ og Contents.json
//
// Etter lag-hvite-ikoner.mjs kjøres dette skriptet med --apple-standard for å beholde lilla Vifte på Apple.
// De to alternative ikonene beholder sine egne lyse, mørke og tonede varianter.
//   media/apps/apple/Resources/TVAssets.xcassets lagdelt tvOS-ikon (tre lag), Top Shelf og Appikon-Vifte
//   media/apps/android/{app,tv}/src/main/res     adaptive ikoner (bakgrunn, monokrom; forgrunn bare på TV), logo og TV-banner
//   install/unraid/skjold-media.png              512 × 512
//   docs/produkter/logo/skjold-media-ikon.svg og docs/produkter/img/media-ikon.png
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const MEDIA = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REPO = path.resolve(MEDIA, '..');
const p = (...deler) => path.join(MEDIA, ...deler);

// ── Tegningen ────────────────────────────────────────────────────────────────────────────────────

const lg = (id, a, b) => `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`;
const DEFS = `<filter id="sh" x="-30%" y="-30%" width="160%" height="170%"><feDropShadow dx="0" dy="20" stdDeviation="20" flood-color="#000" flood-opacity=".4"/></filter><linearGradient id="glans" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".5"/><stop offset=".45" stop-color="#fff" stop-opacity=".06"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>`;

/** Mangekant med avrundede hjørner (kvadratiske kurver), som SVG-sti. */
function rp(pts, r) {
  let d = '';
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const a = pts[(i - 1 + n) % n], b = pts[i], c = pts[(i + 1) % n];
    const u = (q) => {
      const v = [q[0] - b[0], q[1] - b[1]], l = Math.hypot(...v);
      return [b[0] + (v[0] / l) * r, b[1] + (v[1] / l) * r];
    };
    d += (i ? 'L' : 'M') + u(a) + 'Q' + b + ' ' + u(c);
  }
  return d + 'Z';
}
const play = (x, y, w, h, r) => rp([[x, y], [x + w, y + h / 2], [x, y + h]], r);
const blank = (d, fill) => `<g filter="url(#sh)"><path d="${d}" fill="${fill}"/><path d="${d}" fill="url(#glans)"/></g>`;

const NAVN = { 1: 'Vifte', 5: 'Stor og liten', 6: 'Skjermstabel' };

/** Bakgrunnsfarger, delene (bakerst først) og geometrien som trengs til de monokrome Android-ikonene. */
function ikon(n, { lys = false } = {}) {
  let gid = 0;
  const G = [];
  const g = (a, b) => {
    const id = 'g' + gid++;
    G.push(lg(id, a, b));
    return `url(#${id})`;
  };
  if (n === 1) {
    // Den fremste trekanten er hvit; på hvit bakgrunn (lys) er den dyp lilla, som flaten ellers.
    const farger = [['#ffe66d', '#ffb627'], ['#ffb627', '#ff7b00'], ['#ff7096', '#ff3d6e'], ['#c77dff', '#9d4edd'], lys ? ['#5b2bd6', '#3a0ca3'] : ['#ffffff', '#e7dcff']];
    const former = farger.map((_, i) => play(190 + i * 62, 262, 420, 500, 60));
    return { bg: ['#3a0ca3', '#240572'], deler: farger.map(([a, b], i) => blank(former[i], g(a, b))), G, mono: former.map((d, i) => ({ d, alfa: [0.4, 0.55, 0.7, 0.85, 1][i] })) };
  }
  if (n === 5) {
    const liten = play(240, 352, 300, 320, 44), stor = play(390, 252, 420, 520, 64);
    return { bg: ['#14213d', '#0b1226'], deler: [blank(liten, g('#4cc9f0', '#4361ee')), blank(stor, g('#ffb703', '#fb8500'))], G, mono: [{ d: liten, alfa: 0.55 }, { d: stor, alfa: 1 }] };
  }
  if (n === 6) {
    const farger = [['#073b4c', '#05293a'], ['#ef476f', '#c9184a'], ['#ffd166', '#f7b32b']];
    const deler = farger.map(([a, b], i) => `<g filter="url(#sh)"><rect x="${282 + i * 0}" y="${250 + i * 90}" width="460" height="330" rx="70" fill="${g(a, b)}"/><rect x="282" y="${250 + i * 90}" width="460" height="330" rx="70" fill="url(#glans)"/></g>`);
    const knapp = play(462, 500, 130, 160, 20);
    deler.push(`<path d="${knapp}" fill="#0a5c78"/>`);
    const skjerm = (y) => rrect(282, y, 460, 330, 70);
    return { bg: ['#118ab2', '#0a5c78'], deler, G, mono: [{ d: skjerm(250), alfa: 0.4 }, { d: skjerm(340), alfa: 0.65 }, { d: skjerm(430) + knapp, alfa: 1, hull: true }] };
  }
  throw new Error(`ukjent ikon ${n}`);
}
const rrect = (x, y, w, h, r) => `M${x + r},${y}h${w - 2 * r}a${r},${r} 0 0 1 ${r},${r}v${h - 2 * r}a${r},${r} 0 0 1 ${-r},${r}h${-(w - 2 * r)}a${r},${r} 0 0 1 ${-r},${-r}v${-(h - 2 * r)}a${r},${r} 0 0 1 ${r},${-r}z`;

/**
 * Selve SVG-innholdet (uten <svg>-rammen) i ikonets 1024-koordinater.
 * rx: 0 = full flate, 230 = avrundet, null = ingen bakgrunn. deler: hvilke deler som tas med (indekser).
 */
function innhold(n, { rx = 0, deler = null, flate = null, lys = false } = {}) {
  const k = ikon(n, { lys });
  const valgt = deler ? deler.map((i) => k.deler[i]) : k.deler;
  const bak = rx === null ? '' : flate ? `<rect x="${flate[0]}" y="${flate[1]}" width="${flate[2]}" height="${flate[3]}" fill="url(#bgg)"/>` : `<rect width="1024" height="1024" rx="${rx}" fill="url(#bgg)"/>`;
  return `<defs>${DEFS}${lg('bgg', k.bg[0], k.bg[1])}${k.G.join('')}</defs>${bak}${valgt.join('')}`;
}
const svg = (body, viewBox = '0 0 1024 1024') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}">${body}</svg>`;
const fullSvg = (n) => svg(innhold(n, { rx: 0 }));
const avrundetSvg = (n) => svg(innhold(n, { rx: 230 }));
/** Merket alene (gjennomsiktig), beskåret rundt merket med plass til skyggen. */
const MERKE_BOKS = { 1: '150 222 720 600', 5: '200 212 650 600', 6: '242 210 540 600' };
const merkeSvg = (n, lys = false) => svg(innhold(n, { rx: null, lys }), MERKE_BOKS[n]);

/**
 * iOS 18+: mørk utgave. Merket alene på gjennomsiktig bakgrunn (iOS legger på sin egen mørke bakgrunn), litt lysere og
 * mer mettet. Samme filter som docs/produkter/logo/lag-ios-varianter.mjs.
 */
const IOS_MORK = '<filter id="iosv" color-interpolation-filters="sRGB"><feColorMatrix type="saturate" values="1.12"/>' +
  '<feComponentTransfer><feFuncR type="linear" slope="1.08"/><feFuncG type="linear" slope="1.08"/><feFuncB type="linear" slope="1.08"/></feComponentTransfer></filter>';
const morkSvg = (n) => svg(`<defs>${IOS_MORK}</defs><g filter="url(#iosv)">${innhold(n, { rx: null })}</g>`);
/** iOS 18+: tonet utgave. Formene i hvitt med ulik dekkevne på svart (som det monokrome Android-ikonet), uten alfa. */
const tonetSvg = (n) => svg('<rect width="1024" height="1024" fill="#000"/>' +
  ikon(n).mono.map(({ d, alfa, hull }) => `<path d="${d}" fill="#fff" fill-opacity="${alfa}"${hull ? ' fill-rule="evenodd"' : ''}/>`).join(''));
/** Contents.json-linjene for iOS: lys (standard), mørk og tonet. */
const iosBilder = () => [
  { filename: 'icon-ios-1024.png', idiom: 'universal', platform: 'ios', size: '1024x1024' },
  { appearances: [{ appearance: 'luminosity', value: 'dark' }], filename: 'icon-ios-1024-dark.png', idiom: 'universal', platform: 'ios', size: '1024x1024' },
  { appearances: [{ appearance: 'luminosity', value: 'tinted' }], filename: 'icon-ios-1024-tinted.png', idiom: 'universal', platform: 'ios', size: '1024x1024' },
];
async function iosVarianter(mappe, n) {
  skriv(path.join(mappe, 'icon-ios-1024-dark.png'), await png(morkSvg(n), 1024, 1024));
  skriv(path.join(mappe, 'icon-ios-1024-tinted.png'), await png(tonetSvg(n), 1024, 1024, { alfa: false }));
}

/**
 * Android adaptivt ikon: 108 dp lerret der de midterste 72 dp er det synlige ikonet. 1024 ikon-enheter = 72 dp,
 * så hele lerretet er 1536 enheter. Merkene holder seg innenfor den sikre sirkelen (66 dp).
 */
const ANDROID_BOKS = '-256 -256 1536 1536';
const androidForgrunn = (n) => svg(innhold(n, { rx: null }), ANDROID_BOKS);

// ── PNG ──────────────────────────────────────────────────────────────────────────────────────────

function lagPng(rgba, w, h, alfa) {
  const ch = alfa ? 4 : 3;
  const rad = w * ch;
  const rå = Buffer.alloc((rad + 1) * h);
  const forrige = Buffer.alloc(rad);
  const linje = Buffer.alloc(rad);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const s = (y * w + x) * 4;
      if (!alfa && rgba[s + 3] !== 255) throw new Error('bildet har gjennomsiktige piksler, men skal være uten alfa');
      for (let c = 0; c < ch; c++) linje[x * ch + c] = rgba[s + c];
    }
    // Paeth-filter: gir små filer for jevne fargeoverganger.
    const ut = (rad + 1) * y;
    rå[ut] = 4;
    for (let i = 0; i < rad; i++) {
      const a = i >= ch ? linje[i - ch] : 0, b = forrige[i], c = i >= ch ? forrige[i - ch] : 0;
      const pp = a + b - c, pa = Math.abs(pp - a), pb = Math.abs(pp - b), pc = Math.abs(pp - c);
      const pred = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      rå[ut + 1 + i] = (linje[i] - pred) & 0xff;
    }
    linje.copy(forrige);
  }
  const bit = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(zlib.crc32(td) >>> 0);
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = alfa ? 6 : 2;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    bit('IHDR', ihdr),
    bit('IDAT', zlib.deflateSync(rå, { level: 9 })),
    bit('IEND', Buffer.alloc(0)),
  ]);
}

let side;
const fonter = {};

/** Tegner en SVG i w × h piksler og returnerer PNG. alfa: false gir RGB (krever helt dekkende bilde). */
async function png(kilde, w, h, { alfa = true } = {}) {
  const b64 = await side.evaluate(async ({ kilde, w, h }) => {
    const img = new Image();
    img.src = 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(kilde.replace('<svg ', `<svg width="${w}" height="${h}" `))));
    await img.decode();
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    ctx.drawImage(img, 0, 0, w, h);
    const d = ctx.getImageData(0, 0, w, h).data;
    let s = '';
    for (let i = 0; i < d.length; i += 0x8000) s += String.fromCharCode.apply(null, d.subarray(i, i + 0x8000));
    return btoa(s);
  }, { kilde, w, h });
  return lagPng(Buffer.from(b64, 'base64'), w, h, alfa);
}

/** Merket + «SKJOLD MEDIA» på lilla flate (Top Shelf og Android TV-banner). Alltid uten alfa. */
async function lockup(w, h) {
  const merke = merkeSvg(1);
  const b64 = await side.evaluate(async ({ merke, w, h, fonter }) => {
    for (const [navn, data] of Object.entries(fonter)) {
      const f = new FontFace(navn, Uint8Array.from(atob(data), (c) => c.charCodeAt(0)));
      await f.load();
      document.fonts.add(f);
    }
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#3a0ca3');
    bg.addColorStop(1, '#240572');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    // Myk, lys glød bak merket.
    const glod = ctx.createRadialGradient(w * 0.3, h * 0.2, 0, w * 0.3, h * 0.2, h * 1.1);
    glod.addColorStop(0, 'rgba(199,125,255,.28)');
    glod.addColorStop(1, 'rgba(199,125,255,0)');
    ctx.fillStyle = glod;
    ctx.fillRect(0, 0, w, h);

    let skala = 1;
    const mål = (s) => {
      const merkeH = h * 0.34 * s, merkeB = (merkeH * 720) / 600;
      const str = h * 0.15 * s;
      ctx.font = `600 ${str}px SoraSemi`;
      ctx.letterSpacing = `${str * 0.2}px`;
      const b1 = ctx.measureText('SKJOLD').width;
      ctx.font = `300 ${str}px SoraLett`;
      const b2 = ctx.measureText('MEDIA').width;
      const gap1 = str * 0.55, gap2 = str * 0.35;
      return { merkeH, merkeB, str, b1, b2, gap1, gap2, total: merkeB + gap1 + b1 + gap2 + b2 };
    };
    let m = mål(1);
    if (m.total > w * 0.84) m = mål((skala = (w * 0.84) / m.total));
    const img = new Image();
    img.src = 'data:image/svg+xml;base64,' + btoa(merke.replace('<svg ', `<svg width="${Math.round(m.merkeB)}" height="${Math.round(m.merkeH)}" `));
    await img.decode();
    let x = (w - m.total) / 2;
    ctx.drawImage(img, x, (h - m.merkeH) / 2, m.merkeB, m.merkeH);
    x += m.merkeB + m.gap1;
    const grunnlinje = h / 2 + m.str * 0.36;
    ctx.fillStyle = '#f2f2ee';
    ctx.font = `600 ${m.str}px SoraSemi`;
    ctx.letterSpacing = `${m.str * 0.2}px`;
    ctx.fillText('SKJOLD', x, grunnlinje);
    x += m.b1 + m.gap2;
    ctx.fillStyle = '#d9c8ff';
    ctx.font = `300 ${m.str}px SoraLett`;
    ctx.fillText('MEDIA', x, grunnlinje);
    const d = ctx.getImageData(0, 0, w, h).data;
    let s = '';
    for (let i = 0; i < d.length; i += 0x8000) s += String.fromCharCode.apply(null, d.subarray(i, i + 0x8000));
    return btoa(s);
  }, { merke, w, h, fonter });
  return lagPng(Buffer.from(b64, 'base64'), w, h, false);
}

// ── Skriving ─────────────────────────────────────────────────────────────────────────────────────

const skrevet = [];
function skriv(fil, data) {
  fs.mkdirSync(path.dirname(fil), { recursive: true });
  fs.writeFileSync(fil, data);
  skrevet.push(path.relative(REPO, fil));
}
const INFO = { author: 'xcode', version: 1 };
const json = (fil, data) => skriv(fil, JSON.stringify(data, null, 2) + '\n');

async function merkevare() {
  for (const n of [1, 5, 6]) {
    skriv(p('brand/appikon', `ikon-${n}-full.svg`), fullSvg(n));
    skriv(p('brand/appikon', `ikon-${n}-avrundet.svg`), avrundetSvg(n));
    skriv(p('brand/appikon', `ikon-${n}-merke.svg`), merkeSvg(n));
    skriv(p('brand/appikon', `ikon-${n}-merke-lys.svg`), merkeSvg(n, true));
    skriv(p('brand/appikon', `ikon-${n}-full.png`), await png(fullSvg(n), 1024, 1024, { alfa: false }));
    skriv(p('brand/appikon', `ikon-${n}-avrundet.png`), await png(avrundetSvg(n), 1024, 1024));
  }
}

async function web() {
  skriv(p('web/public/favicon.svg'), avrundetSvg(1));
  // iOS runder av hjørnene selv, så hjem-skjerm-ikonet er full flate.
  skriv(p('web/public/apple-touch-icon.png'), await png(fullSvg(1), 180, 180, { alfa: false }));
  skriv(p('web/public/icon-192.png'), await png(avrundetSvg(1), 192, 192));
  skriv(p('web/public/icon-512.png'), await png(avrundetSvg(1), 512, 512));
}

// Apple: navnet på ikonsettet, forhåndsvisningen i Innstillinger og Dock-ikonet på Mac.
const APPLE = { 1: { sett: 'AppIcon', vis: 'Appikon-Vifte' }, 5: { sett: 'AppIcon-StorOgLiten', vis: 'Appikon-StorOgLiten', dokk: 'Dokkikon-StorOgLiten' }, 6: { sett: 'AppIcon-Skjermstabel', vis: 'Appikon-Skjermstabel', dokk: 'Dokkikon-Skjermstabel' } };

async function appleStandard() {
  const kat = p('apps/apple/Resources/Assets.xcassets');
  const app = path.join(kat, 'AppIcon.appiconset');
  const standard = fs.readFileSync(p('brand/appikon/ikon-1-full.png'));
  for (const suffix of ['', '-dark']) skriv(path.join(app, `icon-ios-1024${suffix}.png`), standard);
  skriv(path.join(kat, 'Appikon-Vifte.imageset/appikon.png'), standard);
  const mac = svg(`<g transform="translate(100 100) scale(.8046875)">${innhold(1, { rx: 230 })}</g>`);
  for (const size of [16, 32, 64, 128, 256, 512, 1024]) {
    skriv(path.join(app, `icon-mac-${size}.png`), await png(mac, size, size));
  }
}

async function apple() {
  const kat = p('apps/apple/Resources/Assets.xcassets');
  const app = path.join(kat, 'AppIcon.appiconset');
  await appleStandard();
  skriv(path.join(app, 'icon-ios-1024-tinted.png'), await png(tonetSvg(1), 1024, 1024, { alfa: false }));
  const mac = [[16, 1, 16], [16, 2, 32], [32, 1, 32], [32, 2, 64], [128, 1, 128], [128, 2, 256], [256, 1, 256], [256, 2, 512], [512, 1, 512], [512, 2, 1024]];
  json(path.join(app, 'Contents.json'), {
    images: [...iosBilder(), ...mac.map(([s, k, f]) => ({ filename: `icon-mac-${f}.png`, idiom: 'mac', scale: `${k}x`, size: `${s}x${s}` }))],
    info: INFO,
  });
  // Alternative ikoner (bare iOS/iPadOS). Navnene står også i project.yml og AppIconChoice.swift.
  for (const n of [5, 6]) {
    const mappe = path.join(kat, `${APPLE[n].sett}.appiconset`);
    await iosVarianter(mappe, n);
    json(path.join(mappe, 'Contents.json'), { images: iosBilder(), info: INFO });
  }
  // Forhåndsvisninger (full flate, appen runder av hjørnene) og Dock-ikoner for Mac (macOS-malen). Bildene (hvit flis)
  // lages av docs/produkter/logo/lag-hvite-ikoner.mjs.
  for (const n of [1, 5, 6]) {
    const mappe = path.join(kat, `${APPLE[n].vis}.imageset`);
    json(path.join(mappe, 'Contents.json'), { images: [{ filename: 'appikon.png', idiom: 'universal' }], info: INFO });
    if (APPLE[n].dokk) {
      const dokk = path.join(kat, `${APPLE[n].dokk}.imageset`);
      json(path.join(dokk, 'Contents.json'), { images: [{ filename: 'dokkikon.png', idiom: 'mac' }], info: INFO });
    }
  }

  // tvOS: lagdelt ikon med parallakse. Bak: lilla flate. Midten: de fire fargede trekantene. Foran: den hvite.
  const tv = p('apps/apple/Resources/TVAssets.xcassets');
  const merke = path.join(tv, 'App Icon & Top Shelf Image.brandassets');
  const LAG = { Front: [4], Middle: [0, 1, 2, 3], Back: null };
  async function stabel(navn, w, h, skalaer) {
    // Merket fyller om lag halve høyden, midt på flaten.
    const H = 960, W = (H * w) / h, x0 = 510 - W / 2, y0 = 512 - H / 2;
    const boks = `${x0} ${y0} ${W} ${H}`;
    const mappe = path.join(merke, `${navn}.imagestack`);
    for (const [lag, deler] of Object.entries(LAG)) {
      const innh = deler ? innhold(1, { rx: null, deler }) : innhold(1, { flate: [x0, y0, W, H], deler: [] });
      const bilder = [];
      for (const s of skalaer) {
        const fil = `${lag.toLowerCase()}${s === 1 ? '' : `@${s}x`}.png`;
        skriv(path.join(mappe, `${lag}.imagestacklayer/Content.imageset`, fil), await png(svg(innh, boks), w * s, h * s, { alfa: !!deler }));
        bilder.push({ filename: fil, idiom: 'tv', scale: `${s}x` });
      }
      json(path.join(mappe, `${lag}.imagestacklayer/Content.imageset/Contents.json`), { images: bilder, info: INFO });
      json(path.join(mappe, `${lag}.imagestacklayer/Contents.json`), { info: INFO });
    }
    // Lagene listes forfra og bakover.
    json(path.join(mappe, 'Contents.json'), { info: INFO, layers: Object.keys(LAG).map((l) => ({ filename: `${l}.imagestacklayer` })) });
  }
  await stabel('App Icon', 400, 240, [1, 2]);
  await stabel('App Icon - App Store', 1280, 768, [1]);
  for (const [navn, fil, w, h] of [['Top Shelf Image', 'top-shelf', 1920, 720], ['Top Shelf Image Wide', 'top-shelf-wide', 2320, 720]]) {
    const mappe = path.join(merke, `${navn}.imageset`);
    skriv(path.join(mappe, `${fil}.png`), await lockup(w, h));
    skriv(path.join(mappe, `${fil}@2x.png`), await lockup(w * 2, h * 2));
    json(path.join(mappe, 'Contents.json'), { images: [{ filename: `${fil}.png`, idiom: 'tv', scale: '1x' }, { filename: `${fil}@2x.png`, idiom: 'tv', scale: '2x' }, { idiom: 'tv-marketing', scale: '1x' }, { idiom: 'tv-marketing', scale: '2x' }], info: INFO });
  }
  // Forhåndsvisningen brukes også i serverbrikken på innloggingen (SkjoldAppIcon), også på Apple TV.
  const vis = path.join(tv, 'Appikon-Vifte.imageset');
  skriv(path.join(vis, 'appikon.png'), await png(fullSvg(1), 256, 256, { alfa: false }));
  json(path.join(vis, 'Contents.json'), { images: [{ filename: 'appikon.png', idiom: 'universal' }], info: INFO });
}

// Android: filendelse per ikon (ic_launcher, ic_launcher_stor_og_liten, ic_launcher_skjermstabel).
const ANDROID = { 1: '', 5: '_stor_og_liten', 6: '_skjermstabel' };
const TETTHET = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
const tall = (s) => s.replace(/-?\d+\.\d+/g, (t) => String(Math.round(parseFloat(t) * 100) / 100));

/** Bakgrunnen i et adaptivt ikon. hvit: appikonet på telefonen (hvit flis, som de andre Skjold-appene). */
function androidBakgrunn(n, hvit = false) {
  const [a, b] = hvit ? ['#FFFFFFFF', '#FFFFFFFF'] : ikon(n).bg.map((c) => '#FF' + c.slice(1).toUpperCase());
  return `<?xml version="1.0" encoding="utf-8"?>
<!-- Laget av media/brand/lag-ikoner.mjs. Bakgrunnen til «${NAVN[n]}»${hvit ? ' (hvit)' : ': fargeovergangen dekker de synlige 72 dp (18–90)'}. -->
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    xmlns:aapt="http://schemas.android.com/aapt"
    android:width="108dp"
    android:height="108dp"
    android:viewportWidth="108"
    android:viewportHeight="108">
    <path android:pathData="M0,0h108v108h-108z">
        <aapt:attr name="android:fillColor">
            <gradient
                android:type="linear"
                android:startX="54"
                android:startY="18"
                android:endX="54"
                android:endY="90"
                android:startColor="${a}"
                android:endColor="${b}"
                android:tileMode="clamp" />
        </aapt:attr>
    </path>
</vector>
`;
}

function androidMonokrom(n) {
  const stier = ikon(n)
    .mono.map(({ d, alfa, hull }) => `        <path
            android:fillColor="#FFFFFFFF"
            android:fillAlpha="${alfa}"${hull ? '\n            android:fillType="evenOdd"' : ''}
            android:pathData="${tall(d)}" />`)
    .join('\n');
  return `<?xml version="1.0" encoding="utf-8"?>
<!-- Laget av media/brand/lag-ikoner.mjs. Monokromt ikon (tema-ikoner, Android 13+) for «${NAVN[n]}». -->
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp"
    android:height="108dp"
    android:viewportWidth="1536"
    android:viewportHeight="1536">
    <group
        android:translateX="256"
        android:translateY="256">
${stier}
    </group>
</vector>
`;
}

const androidAdaptiv = (n) => `<?xml version="1.0" encoding="utf-8"?>
<!-- Laget av media/brand/lag-ikoner.mjs. Appikonet «${NAVN[n]}». -->
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@drawable/ic_launcher_background${ANDROID[n]}" />
    <foreground android:drawable="@mipmap/ic_launcher_foreground${ANDROID[n]}" />
    <monochrome android:drawable="@drawable/ic_launcher_monochrome${ANDROID[n]}" />
</adaptive-icon>
`;

async function android() {
  for (const [modul, ikoner] of [['app', [1, 5, 6]], ['tv', [1]]]) {
    const res = p('apps/android', modul, 'src/main/res');
    for (const n of ikoner) {
      const s = ANDROID[n];
      skriv(path.join(res, 'mipmap-anydpi-v26', `ic_launcher${s}.xml`), androidAdaptiv(n));
      // Telefonen: hvit bakgrunn, og forgrunnen lages av docs/produkter/logo/lag-hvite-ikoner.mjs. TV: lilla, som før.
      skriv(path.join(res, 'drawable', `ic_launcher_background${s}.xml`), androidBakgrunn(n, modul === 'app'));
      skriv(path.join(res, 'drawable', `ic_launcher_monochrome${s}.xml`), androidMonokrom(n));
      if (modul === 'tv') for (const [t, k] of Object.entries(TETTHET)) {
        skriv(path.join(res, `mipmap-${t}`, `ic_launcher_foreground${s}.png`), await png(androidForgrunn(n), 108 * k, 108 * k));
      }
    }
    // Logoen i appen (innlogging og oppsett), 96 dp ved xxxhdpi.
    skriv(path.join(res, 'drawable-nodpi', 'ic_skjold_logo.png'), await png(avrundetSvg(1), 384, 384));
  }
  // Forhåndsvisningene i Innstillinger → Appikon (drawable-nodpi/appikon_*.png) lages av docs/produkter/logo/lag-hvite-ikoner.mjs.
  // Android TV-banner: 320 × 180 dp, xhdpi.
  skriv(p('apps/android/tv/src/main/res/drawable-xhdpi/tv_banner.png'), await lockup(640, 360));
}

async function andre() {
  // Unraid-malen viser ikonet i 512 × 512 (samme størrelse som før).
  skriv(path.join(REPO, 'install/unraid/skjold-media.png'), await png(avrundetSvg(1), 512, 512));
  // Produktsidene (docs/produkter/lag-bannere.mjs bruker logoen herfra).
  skriv(path.join(REPO, 'docs/produkter/logo/skjold-media-ikon.svg'), avrundetSvg(1));
  skriv(path.join(REPO, 'docs/produkter/img/media-ikon.png'), await png(avrundetSvg(1), 192, 192));
}

// ── Kjør ─────────────────────────────────────────────────────────────────────────────────────────

const ttf = (f) => fs.readFileSync(p('brand/fonts/ttf', f)).toString('base64');
fonter.SoraSemi = ttf('sora_semibold.ttf');
fonter.SoraLett = ttf('sora_light.ttf');

const nettleser = await chromium.launch();
try {
  side = await nettleser.newPage();
  if (process.argv.includes('--apple-standard')) {
    await appleStandard();
  } else {
    await merkevare();
    await web();
    await apple();
    await android();
    await andre();
  }
} finally {
  await nettleser.close();
}
console.log(`Ferdig: ${skrevet.length} filer.`);

// Den felles hvite flisen til app-ikonene (bestemt av eieren 14.12.2026: app-ikonene på Hjem-skjermen skal ha hvit
// bakgrunn, ikke sort). Alle Skjold-appene bruker den samme flisen, så merket får samme størrelse og plass overalt:
//   - bakgrunnen er helt hvit (#ffffff)
//   - merket er midt på, og den lengste siden av merket er ANDEL (70 %) av flisen
//   - på runde ikoner (Android) er merket litt mindre (ANDEL_SIRKEL), så det holder seg inne i sirkelen
//   - i et adaptivt Android-ikon (108 dp) er flisen de midterste 72 dp, og merket er ANDEL_SIRKEL × 72 dp, så det holder
//     seg inne i den trygge sirkelen (66 dp) også når telefonen gjør ikonet rundt
//   - flis med runde hjørner (Mac, Windows, Linux) får en svak grå kant, så den synes på hvit bakgrunn
// Merket skal være i utgaven for lys bakgrunn (mørkt og gull, ikke hvitt).
// Mørk og tonet utgave for iOS lages fortsatt av lag-ios-varianter.mjs (merket alene, iOS legger på mørk bakgrunn).
//
//   lysFlis(motiv, boks, valg)   SVG-tekst (1024 × 1024): hvit flis med merket
//   forgrunn(motiv, boks)        SVG-tekst (1024 × 1024): bare merket, i riktig størrelse for et adaptivt Android-ikon
//   await lagTegner()            Chromium (Playwright): png(svg, str, fil, { h }), boks(svg), form(fil), lukk()
//
// motiv er en SVG med viewBox 0 0 1024 1024 og gjennomsiktig bakgrunn. boks er der merket faktisk er tegnet
// ({ x, y, b, h } i 1024-enheter), målt med tegner.boks(motiv).
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

export const HVIT = '#ffffff';
export const ANDEL = 0.7;
export const ANDEL_SIRKEL = 0.6;
const KANT = '<rect x="X" y="Y" width="W" height="W" rx="R" fill="none" stroke="#000" stroke-opacity=".1" stroke-width="S"/>';

/** Innholdet i en SVG (uten <svg>-taggen). */
export const indre = (svg) => svg.replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '');

/** Legger en hel SVG (med egen viewBox) inn i en 1024-SVG, på plassen (x, y, bredde, høyde). */
export const plasser = (svg, x = 0, y = 0, b = 1024, h = 1024) => '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024">' +
  svg.trim().replace(/^[\s\S]*?<svg[^>]*?(viewBox="[^"]*")[^>]*>/, `<svg x="${x}" y="${y}" width="${b}" height="${h}" $1 overflow="visible">`) + '</svg>';

/** Merket som 1024-SVG, flyttet og skalert så den lengste siden er `str` og midten havner i (cx, cy). */
function merket(motiv, boks, str, cx = 512, cy = 512) {
  const k = str / Math.max(boks.b, boks.h);
  const tx = cx - (boks.x + boks.b / 2) * k, ty = cy - (boks.y + boks.h / 2) * k;
  return `<g transform="translate(${+tx.toFixed(3)} ${+ty.toFixed(3)}) scale(${+k.toFixed(5)})">${indre(motiv)}</g>`;
}

/**
 * Hvit flis med merket.
 *   flate: [x, y, bredde] for flisen i 1024-lerretet (standard hele lerretet)
 *   form:  'firkant' (helt ut i kantene, iOS og Android runder selv), 'rund' (runde hjørner, 22,5 %) eller 'sirkel'
 */
export function lysFlis(motiv, boks, { flate = [0, 0, 1024], form = 'firkant', andel } = {}) {
  const [x, y, w] = flate;
  const a = andel ?? (form === 'sirkel' ? ANDEL_SIRKEL : ANDEL);
  const r = form === 'sirkel' ? w / 2 : form === 'rund' ? w * 0.225 : 0;
  const s = Math.max(2, w / 256);
  const kant = form === 'firkant' ? '' : KANT.replace('X', x + s / 2).replace('Y', y + s / 2).replace(/W/g, w - s)
    .replace('R', Math.max(0, r - s / 2)).replace('S', s);
  // Flis med luft rundt (macOS-malen, 824 av 1024): myk skygge under, som de andre Mac-ikonene.
  const skygge = form === 'rund' && x >= 40 ? `<defs><filter id="hfs" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="${w / 60}"/></filter></defs>` +
    `<rect x="${x}" y="${y + w / 80}" width="${w}" height="${w}" rx="${r}" fill="#000" opacity=".3" filter="url(#hfs)"/>` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024">${skygge}<rect x="${x}" y="${y}" width="${w}" height="${w}"${r ? ` rx="${r}"` : ''} fill="${HVIT}"/>` +
    `${kant}${merket(motiv, boks, w * a, x + w / 2, y + w / 2)}</svg>`;
}

/** Forgrunnen i et adaptivt Android-ikon: 108 dp lerret, flisen er de midterste 72 dp. */
export const forgrunn = (motiv, boks) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024">${merket(motiv, boks, 1024 * ANDEL_SIRKEL * (72 / 108))}</svg>`;

/** Bare den hvite bakgrunnen. */
export const bakgrunn = () => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024"><rect width="1024" height="1024" fill="${HVIT}"/></svg>`;

const b64 = (s) => Buffer.from(s).toString('base64');

/** Chromium via Playwright (fra prosjektet eller den globale installasjonen). */
export async function lagTegner() {
  let pw;
  try { pw = createRequire(import.meta.url)('playwright'); } catch {
    pw = createRequire(process.execPath.replace(/bin\/node(\.exe)?$/, 'lib/node_modules/'))('playwright');
  }
  const nettleser = await pw.chromium.launch();
  const side = await nettleser.newPage();
  await side.setContent('<!doctype html><html><body style="margin:0"></body></html>');
  // Tegner en SVG eller PNG (data-URL) på et lerret og gir pikslene tilbake.
  const lerret = (url, w, h, skann) => side.evaluate(async ({ url, w, h, skann }) => {
    const img = new Image();
    img.src = url;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    ctx.drawImage(img, 0, 0, w, h);
    if (!skann) return c.toDataURL('image/png').split(',')[1];
    const d = ctx.getImageData(0, 0, w, h).data;
    const a = (x, y) => d[(y * w + x) * 4 + 3];
    let x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (a(x, y) > 128) {
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
    return {
      x: x0, y: y0, b: bw, h: bh,
      // Gjennomsiktig hjørne: runde hjørner. Gjennomsiktig 10 % inn på diagonalen: sirkel.
      hjorne: a(x0, y0), diagonal: a(Math.round(x0 + bw * 0.1), Math.round(y0 + bh * 0.1)),
      opak: [...Array(w * h).keys()].every((i) => d[i * 4 + 3] === 255),
    };
  }, { url, w, h, skann });
  const svgUrl = (svg, w, h) => 'data:image/svg+xml;base64,' +
    b64(svg.replace(/^<svg([^>]*)>/, (t, a) => `<svg${a.replace(/ (width|height)="[^"]*"/g, '')} width="${w}" height="${h}">`));
  return {
    /** Skriver SVG-en som PNG (str × h piksler). */
    async png(svg, str, fil, { h = str } = {}) {
      mkdirSync(dirname(fil), { recursive: true });
      writeFileSync(fil, Buffer.from(await lerret(svgUrl(svg, str, h), str, h, false), 'base64'));
    },
    /** Der motivet er tegnet, i 1024-enheter. */
    async boks(svg) {
      const b = await lerret(svgUrl(svg, 1024, 1024), 1024, 1024, true);
      return { x: b.x, y: b.y, b: b.b, h: b.h };
    },
    /** Formen på et ikon som finnes fra før: størrelse, flisen (x, y, bredde), form og om det er helt uten gjennomsiktighet. */
    async form(fil) {
      const buf = readFileSync(fil);
      const str = buf.readUInt32BE(16), h = buf.readUInt32BE(20);
      const b = await lerret('data:image/png;base64,' + buf.toString('base64'), str, h, true);
      const form = b.diagonal < 128 ? 'sirkel' : b.hjorne < 128 ? 'rund' : 'firkant';
      // Flisen er kvadratisk; en skygge under (macOS) gjør boksen litt høyere enn bred.
      const w = Math.min(b.b, b.h);
      return { str, h, flate: [b.x * 1024 / str, b.y * 1024 / str, w * 1024 / str], form, opak: b.opak };
    },
    lukk: () => nettleser.close(),
  };
}

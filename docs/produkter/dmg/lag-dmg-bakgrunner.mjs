// Lager bakgrunnene til installasjonsvinduet (.dmg) for Skjold-appene på Mac, i 1x og 2x (Retina).
//   node docs/produkter/dmg/lag-dmg-bakgrunner.mjs                  alle
//   node docs/produkter/dmg/lag-dmg-bakgrunner.mjs notat dokument   bare noen
//   node docs/produkter/dmg/lag-dmg-bakgrunner.mjs --vis /tmp/dmg   også forhåndsvisninger (PNG med ikonene på plass)
// Trenger Playwright med Chromium (lokalt eller globalt, som logoene) og for .tiff enten tiffutil (Mac) eller
// ImageMagick (convert/magick). Tegningen og målene står i dmg.mjs.
//
// electron-builder (Notat) får background.png og background@2x.png; den slår dem sammen selv.
// Tauri og dmgbuild får én .tiff med begge størrelsene, så Finder velger riktig på Retina-skjermer.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { OPPSETT, bakgrunn, forhandsvisning } from './dmg.mjs';

const D = dirname(fileURLToPath(import.meta.url));
const R = join(D, '..', '..', '..');

// Én rad per app: navnet i teksten, hvor bakgrunnen skal, og ikonet til forhåndsvisningen.
const APPER = {
  notat: { navn: 'Skjold Notat', png: 'notat/build/background', ikon: 'notat/build/icon.png' },
  dokument: { navn: 'Skjold Dokument', tiff: 'kontor/desktop/src-tauri/dmg/dokument.tiff', ikon: 'kontor/merke/skjold-dokument-1024.png' },
  regneark: { navn: 'Skjold Regneark', tiff: 'kontor/desktop/src-tauri/dmg/regneark.tiff', ikon: 'kontor/merke/skjold-regneark-1024.png' },
  presentasjon: { navn: 'Skjold Presentasjon', tiff: 'kontor/desktop/src-tauri/dmg/presentasjon.tiff', ikon: 'kontor/merke/skjold-presentasjon-1024.png' },
  kontor: { navn: 'Skjold Kontor', tiff: 'kontor/desktop/src-tauri/dmg/kontor.tiff', ikon: 'kontor/merke/skjold-kontor-1024.png' },
  drive: { navn: 'Skjold Drive', tiff: 'drive/desktop/src-tauri/dmg/bakgrunn.tiff', ikon: 'drive/merke/skjold-drive-1024.png' },
  bifrost: { navn: 'Skjold Bifrost', tiff: 'nettleser/merke/dmg-bakgrunn.tiff', ikon: 'nettleser/merke/ikon-1024.png', lesmeg: true },
  skriv: { navn: 'Skjold Skriv', tiff: 'skriv/apps/desktop/src-tauri/dmg/bakgrunn.tiff', ikon: 'skriv/merke/skjold-skriv-ikon-1024.png' },
};

const args = process.argv.slice(2);
const vi = args.indexOf('--vis');
const vis = vi >= 0 ? args.splice(vi, 2)[1] : null;
const valgt = args.length ? args : Object.keys(APPER);
for (const a of valgt) if (!APPER[a]) { console.error(`Ukjent app «${a}». Velg blant: ${Object.keys(APPER).join(', ')}`); process.exit(2); }

let pw;
try { pw = createRequire(import.meta.url)('playwright'); } catch {
  pw = createRequire(process.execPath.replace(/bin\/node(\.exe)?$/, 'lib/node_modules/'))('playwright');
}
const nett = await pw.chromium.launch();
const sider = {};
const side = async (skala) => (sider[skala] ||= await nett.newPage({ viewport: { width: OPPSETT.bredde, height: OPPSETT.hoyde }, deviceScaleFactor: skala }));
/** SVG → PNG i 1x eller 2x (bredde × hoyde punkter). */
async function tegn(svg, skala, fil) {
  const p = await side(skala);
  await p.setContent(`<!doctype html><html><body style="margin:0;background:#0b0b0c">${svg}</body></html>`);
  await p.evaluate(() => document.fonts.ready);
  mkdirSync(dirname(fil), { recursive: true });
  await p.screenshot({ path: fil, clip: { x: 0, y: 0, width: OPPSETT.bredde, height: OPPSETT.hoyde }, omitBackground: true });
}

const har = (k) => { try { execFileSync('which', [k], { stdio: 'ignore' }); return true; } catch { return false; } };
/** To PNG-er (1x og 2x) → én TIFF der begge har samme størrelse i punkter (72 og 144 dpi). */
function tiff(en, to, ut) {
  mkdirSync(dirname(ut), { recursive: true });
  if (har('tiffutil')) return execFileSync('tiffutil', ['-cathidpicheck', en, to, '-out', ut]);
  const im = har('magick') ? 'magick' : har('convert') ? 'convert' : null;
  if (!im) throw new Error('Fant verken tiffutil eller ImageMagick (convert/magick) til å lage .tiff');
  execFileSync(im, ['(', en, '-units', 'PixelsPerInch', '-density', '72', ')', '(', to, '-units', 'PixelsPerInch', '-density', '144', ')',
    '-strip', '-compress', 'zip', ut]);
}

const tmp = join(tmpdir(), `skjold-dmg-${process.pid}`);
mkdirSync(tmp, { recursive: true });
for (const a of valgt) {
  const app = APPER[a];
  const svg = bakgrunn(app.navn);
  if (app.png) {
    await tegn(svg, 1, join(R, `${app.png}.png`));
    await tegn(svg, 2, join(R, `${app.png}@2x.png`));
    console.log(`${app.png}.png og ${app.png}@2x.png`);
  }
  if (app.tiff) {
    const en = join(tmp, `${a}.png`), to = join(tmp, `${a}@2x.png`);
    await tegn(svg, 1, en);
    await tegn(svg, 2, to);
    tiff(en, to, join(R, app.tiff));
    console.log(app.tiff);
  }
  if (vis) {
    const png = readFileSync(join(R, app.ikon));
    const f = join(vis, `${a}.png`);
    await tegn(forhandsvisning(app.navn, png, { lesmeg: app.lesmeg }), 2, f);
    console.log(f);
  }
}
// Målene til dmgbuild (nettleser/lag.sh og nettleser/chromium/lag.sh)
writeFileSync(join(D, 'oppsett.json'), JSON.stringify(OPPSETT, null, 2) + '\n');
rmSync(tmp, { recursive: true, force: true });
await nett.close();

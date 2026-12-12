// Lager Skjold-kontomerket («Logg inn med Skjold») som SVG og PNG (1x, 2x, 3x).
// Kjør: node docs/merke/skjold-konto/lag.mjs  (PNG-ene krever Playwright med Chromium)
// Merket er det felles Skjold-merket: fem avrundede stolper som henger fra en felles topp og danner et skjold.
// Spesifikasjonen står i docs/logg-inn-med-skjold.md.
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const her = dirname(fileURLToPath(import.meta.url));
export const B = 169.12, H = 117.65, STAV = 22.06;
export const STAVER = [[0, 58.82], [36.76, 88.24], [73.53, 117.65], [110.29, 88.24], [147.06, 58.82]];

/** Merket som SVG-tekst. `farge` på stolpene, `midt` på den midterste. */
export const merke = (farge, midt = farge, hoyde) => {
  const wh = hoyde ? ` width="${+(hoyde * B / H).toFixed(2)}" height="${hoyde}"` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${B} ${H}"${wh} role="img" aria-label="Skjold">` +
    STAVER.map(([x, h], i) => `<rect x="${x}" y="0" width="${STAV}" height="${h}" rx="${STAV / 2}" fill="${i === 2 ? midt : farge}"/>`).join('') + '</svg>\n';
};

export const UTGAVER = {
  // På den gylne (primære) knappen: hele merket mørkt
  'skjold-konto-merke-mork': merke('#0B0B0C'),
  // På mørk bakgrunn (sekundær knapp): lyse stolper, gull i midten
  'skjold-konto-merke': merke('#F2F2EE', '#F0C46A'),
  // Én farge (menyer, maler): currentColor
  'skjold-konto-merke-flat': merke('currentColor'),
};

for (const [navn, svg] of Object.entries(UTGAVER)) writeFileSync(join(her, navn + '.svg'), svg);

// PNG: høyde 16 pt (knappen på mobil), i 1x, 2x og 3x
let chromium;
try { ({ chromium } = await import('playwright')); } catch { console.log('Playwright mangler: lagde bare SVG.'); process.exit(0); }
const nett = await chromium.launch();
const side = await nett.newPage();
for (const [navn, svg] of Object.entries(UTGAVER)) {
  if (navn.endsWith('-flat')) continue;
  for (const x of [1, 2, 3]) {
    const h = 16 * x, w = Math.round(h * B / H);
    await side.setViewportSize({ width: w, height: h });
    await side.setContent(`<style>html,body{margin:0;background:transparent}svg{display:block;width:${w}px;height:${h}px}</style>${svg}`);
    await side.screenshot({ path: join(her, `${navn}${x > 1 ? `@${x}x` : ''}.png`), omitBackground: true });
  }
}
await nett.close();
console.log('Ferdig.');

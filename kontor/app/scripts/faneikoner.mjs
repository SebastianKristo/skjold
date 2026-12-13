// Lager ikonene til systemets fanelinje på iPhone med iOS 26 (NativeTabs i app/(faner)/_layout.tsx):
//   node scripts/faneikoner.mjs
// Ikonene er Skjolds egne strektegninger fra src/ui.tsx (STI), tegnet svart på gjennomsiktig bunn. Fanelinja bruker dem
// som maler (renderingMode «template»), så systemet farger dem selv (gull for den valgte fanen). 25 pt, @2x og @3x.
// Søk har ikke eget ikon: den er systemets søkefane (role «search»).
import { readFileSync } from 'node:fs';
import sharp from 'sharp';

const ui = readFileSync(new URL('../src/ui.tsx', import.meta.url), 'utf8');
const sti = (navn) => {
  const m = ui.match(new RegExp(`\\n\\s*${navn}: '([^']+)'`));
  if (!m) throw new Error(`Fant ikke ikonet ${navn} i src/ui.tsx`);
  return m[1];
};

const PT = 25;
for (const navn of ['hjem', 'nyfil', 'mappe']) {
  for (const skala of [1, 2, 3]) {
    const px = PT * skala;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}" viewBox="0 0 24 24" fill="none" stroke="#000" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${sti(navn)}"/></svg>`;
    const fil = new URL(`../assets/faner/${navn}${skala > 1 ? `@${skala}x` : ''}.png`, import.meta.url);
    await sharp(Buffer.from(svg)).png().toFile(fil.pathname);
    console.log(fil.pathname);
  }
}

// Kjør fra app med node --experimental-strip-types scripts/ios-start.mjs.
import { mkdirSync, writeFileSync } from 'node:fs';
import { glod } from '../src/startanimasjon.ts';
import sharp from 'sharp';
import { MUSIC_START } from '../src/logos.ts';

const mappe = 'ios/SkjoldKlang/Images.xcassets/MusikkStart.imageset';
mkdirSync(mappe, { recursive: true });
const images = [];
for (const mørk of [false, true]) {
  const farge = '#FF6B5A';
  const stopp = glod.map((v, i) =>
    `<stop offset="${i / 100}" stop-color="${farge}" stop-opacity="${v * (mørk ? .18 : .12)}"/>`).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1140" height="1140" viewBox="0 0 380 380">
    <defs><radialGradient id="lys">${stopp}</radialGradient></defs>
    <circle cx="190" cy="190" r="190" fill="url(#lys)"/>
    <g transform="translate(190 190) scale(.884) translate(-50 -50)">${MUSIC_START[0]}</g>
  </svg>`;
  const filename = mørk ? 'mork.png' : 'lys.png';
  await sharp(Buffer.from(svg)).png().toFile(mappe + '/' + filename);
  images.push({ idiom: 'universal', scale: '3x', filename,
    ...(mørk ? { appearances: [{ appearance: 'luminosity', value: 'dark' }] } : {}) });
}
writeFileSync(mappe + '/Contents.json', JSON.stringify({ images, info: { author: 'xcode', version: 1 } }, null, 2) + '\n');

// Android setter ikonet på en egen, maskert flate. La gløden ligge i appen.
await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400" viewBox="0 0 100 100">${MUSIC_START[0]}</svg>`))
  .png().toFile('assets/musikk-start.png');

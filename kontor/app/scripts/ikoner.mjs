// Lager app-ikonet, det adaptive Android-ikonet, splash og favicon for appene fra logoene i kontor/merke/.
//   npm run icons                 Dokument, Regneark og Presentasjon
//   Skjold Kontor (assets/) lages av kontor/merke/lag-merke.mjs, fordi logoen har skygge og glans som tegnes i Chromium.
//   npm run icons -- dokument     bare én
//
//   ../merke/skjold-<app>-ikon.svg  flisen med runde hjørner. iOS og Android legger på sine egne hjørner, så
//                                   app-ikonet tegnes med en firkantet bakgrunn i samme farge bak flisen.
//   Appene havner i assets/<app>/ (samme mapper som i src/logikk/variant.ts).
import sharp from 'sharp';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const APPER = { dokument: 'assets/dokument', regneark: 'assets/regneark', presentasjon: 'assets/presentasjon' };
const valgt = process.argv.slice(2);
for (const a of valgt) if (!APPER[a]) { console.error(`Ukjent app «${a}». Bruk ${Object.keys(APPER).join(', ')}.`); process.exit(1); }

const svg = (s, size) => sharp(Buffer.from(s), { density: Math.ceil((size / 200) * 72 * 1.2) }).resize(size, size);
const tom = () => sharp({ create: { width: 1024, height: 1024, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } });

for (const [app, mappe] of Object.entries(APPER)) {
  if (valgt.length && !valgt.includes(app)) continue;
  const OUT = join(ROOT, mappe);
  const SVG = join(ROOT, '..', 'merke', `skjold-${app}-ikon.svg`);
  if (!existsSync(SVG)) {
    console.error(`Fant ikke ${SVG}.`);
    process.exit(1);
  }
  mkdirSync(OUT, { recursive: true });
  const lagre = async (img, fil) => { await img.png().toFile(join(OUT, fil)); console.log(`${mappe}/${fil}`); };

  const kilde = readFileSync(SVG, 'utf8');
  // Uten runde hjørner: rx="45"/rx="44" → 0, og uten den tynne kanten (systemet tegner formen selv).
  const firkant = kilde.replace(/ rx="4[45]"/g, ' rx="0"').replace(/<rect x="1" y="1"[^>]*\/>/, '');
  // Bare motivet for forgrunnen i det adaptive Android-ikonet.
  const motiv = firkant.replace(/<rect width="200" height="200"[^>]*\/>/g, '');

  // iOS (og Expo): ikonet kan ikke være gjennomsiktig.
  await lagre(svg(firkant, 1024).flatten({ background: '#0b0b0c' }), 'icon.png');
  // Android: motivet innenfor den sikre sonen (66 %) på gjennomsiktig flate; bakgrunnsfargen settes i app.config.ts.
  const inner = await svg(motiv, 680).png().toBuffer();
  await lagre(tom().composite([{ input: inner, gravity: 'center' }]), 'adaptive-icon.png');
  // Splash: flisen med runde hjørner, med luft rundt.
  const flis = await svg(kilde, 880).png().toBuffer();
  await lagre(tom().composite([{ input: flis, gravity: 'center' }]), 'splash-icon.png');
  // Favicon for web-eksporten.
  await lagre(svg(kilde, 96), 'favicon.png');
}

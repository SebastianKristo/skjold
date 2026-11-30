// Lager app-ikonet, det adaptive Android-ikonet, splash og favicon for Skjold Kontor fra logoen i kontor/merke/.
//   npm run icons
//
//   ../merke/skjold-kontor-ikon.svg  flisen med runde hjørner. iOS og Android legger på sine egne hjørner, så
//                                    app-ikonet tegnes med en firkantet bakgrunn i samme farge bak flisen.
import sharp from 'sharp';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'assets');
const SVG = join(ROOT, '..', 'merke', 'skjold-kontor-ikon.svg');
mkdirSync(OUT, { recursive: true });
if (!existsSync(SVG)) {
  console.error(`Fant ikke ${SVG}.`);
  process.exit(1);
}

const kilde = readFileSync(SVG, 'utf8');
// Uten runde hjørner: rx="45"/rx="44" → 0, og uten den tynne kanten (systemet tegner formen selv).
const firkant = kilde.replace(/ rx="4[45]"/g, ' rx="0"').replace(/<rect x="1" y="1"[^>]*\/>/, '');
// Bare motivet (arket og regnearket) for forgrunnen i det adaptive Android-ikonet.
const motiv = firkant.replace(/<rect width="200" height="200"[^>]*\/>/g, '');

const svg = (s, size) => sharp(Buffer.from(s), { density: Math.ceil((size / 200) * 72 * 1.2) }).resize(size, size);
const lagre = async (img, fil) => { await img.png().toFile(join(OUT, fil)); console.log(`assets/${fil}`); };

// iOS (og Expo): ikonet kan ikke være gjennomsiktig.
await lagre(svg(firkant, 1024).flatten({ background: '#0b0b0c' }), 'icon.png');
// Android: motivet innenfor den sikre sonen (66 %) på gjennomsiktig flate; bakgrunnsfargen settes i app.config.ts.
const inner = await svg(motiv, 680).png().toBuffer();
await lagre(sharp({ create: { width: 1024, height: 1024, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite([{ input: inner, gravity: 'center' }]), 'adaptive-icon.png');
// Splash: flisen med runde hjørner, med luft rundt.
const flis = await svg(kilde, 880).png().toBuffer();
await lagre(sharp({ create: { width: 1024, height: 1024, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite([{ input: flis, gravity: 'center' }]), 'splash-icon.png');
// Favicon for web-eksporten.
await lagre(svg(kilde, 96), 'favicon.png');

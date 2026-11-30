// Lager app-ikonene til Skjold Stack og Skjold Backup som PWA («Legg til på startskjermen» på Android).
// Kilden er merket: stack/public/favicon.svg og backup/merke/skjold-backup-ikon.svg.
//   - ikon-192.png og ikon-512.png: vanlige ikoner (avrundet flis)
//   - ikon-maskable-512.png: fyller hele flata, motivet innenfor den trygge sirkelen (Android skjærer til selv)
//
//   npm i --no-save --prefix /tmp/pwa sharp && NODE_PATH=/tmp/pwa/node_modules node scripts/lag-pwa-ikoner.mjs
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const sharp = createRequire(import.meta.url)('sharp');
const ROT = join(dirname(fileURLToPath(import.meta.url)), '..');

const lag = (svg, fil, str) => sharp(Buffer.from(svg), { density: 600 }).resize(str, str).png({ compressionLevel: 9 }).toFile(fil);

// Skjold Stack: søylene og stakken på mørk flis.
const stack = readFileSync(join(ROT, 'stack/public/favicon.svg'), 'utf8');
const stackMotiv = stack.replace(/^[\s\S]*?<rect width="64" height="64"[^>]*\/>/, '').replace(/<\/svg>\s*$/, '');
const stackMaskable = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#151516"/>` +
  `<g transform="translate(32 33) scale(.78) translate(-32 -33)">${stackMotiv}</g></svg>`;

// Skjold Backup: samme flis som merket, uten avrunding i den maskerbare.
const backup = readFileSync(join(ROT, 'backup/merke/skjold-backup-ikon.svg'), 'utf8');
const backupMaskable = backup.replace(/ rx="\d+"/g, '').replace(/<rect x="5" y="5"[^>]*\/>/, '');

for (const [navn, svg, maskable] of [['stack/public/pwa', stack, stackMaskable], ['backup/public/pwa', backup, backupMaskable]]) {
  await lag(svg, join(ROT, navn, 'ikon-192.png'), 192);
  await lag(svg, join(ROT, navn, 'ikon-512.png'), 512);
  await lag(maskable, join(ROT, navn, 'ikon-maskable-512.png'), 512);
  console.log('Laget ikonene i', navn);
}

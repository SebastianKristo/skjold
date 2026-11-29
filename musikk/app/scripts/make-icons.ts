// Lager app-ikoner (PNG) fra logoene i src/logos.ts.  Kjør: npm run icons
import sharp from 'sharp';
import { mkdirSync } from 'node:fs';
import { writeFileSync } from 'node:fs';
// @ts-ignore – kjøres med node --experimental-strip-types
import { LOGOS, DEFAULT_LOGO, logoSvg, nativeIconName } from '../src/logos.ts';

const BG = '#0E0B14';
mkdirSync('assets/icons', { recursive: true });

async function png(svg: string, size: number, file: string) {
  await sharp(Buffer.from(svg), { density: 600 }).resize(size, size).png().toFile(file);
}

for (const l of LOGOS) {
  // iOS: fyller hele flaten (ingen gjennomsiktighet), logoen tar ca. 80 % (stor og tydelig på Hjem-skjermen).
  await png(logoSvg(l.id, { background: BG, padding: 6 }), 1024, `assets/icons/${l.id}.png`);
  // Android adaptivt ikon: forgrunn med god margin (sikker sone ~66 %).
  await png(logoSvg(l.id, { padding: 30 }), 1024, `assets/icons/${l.id}-fg.png`);
}
await png(logoSvg(DEFAULT_LOGO, { background: BG, padding: 6 }), 1024, 'assets/icon.png');
await png(logoSvg(DEFAULT_LOGO, { padding: 30 }), 1024, 'assets/adaptive-icon.png');
await png(logoSvg(DEFAULT_LOGO), 512, 'assets/splash-icon.png');
await png(logoSvg(DEFAULT_LOGO, { background: BG, padding: 8 }), 96, 'assets/favicon.png');
writeFileSync('assets/icons/manifest.json', JSON.stringify(LOGOS.map((l) => ({ id: l.id, name: l.name, native: nativeIconName(l.id), isDefault: l.id === DEFAULT_LOGO })), null, 2) + '\n');
console.log(`Laget ${LOGOS.length} ikonsett + standardikon`);

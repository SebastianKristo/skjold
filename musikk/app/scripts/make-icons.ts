// Lager splash, favicon og assets/icons/manifest.json fra logoene i src/logos.ts.  Kjør: npm run icons
// App-ikonene (assets/icon.png, adaptive-icon.png og assets/icons/<id>.png og <id>-fg.png) har hvit bakgrunn og lages av
// docs/produkter/logo/lag-hvite-ikoner.mjs, med samme hvite flis som de andre Skjold-appene.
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

await png(logoSvg(DEFAULT_LOGO), 512, 'assets/splash-icon.png');
await png(logoSvg(DEFAULT_LOGO, { background: BG, padding: 8 }), 96, 'assets/favicon.png');
writeFileSync('assets/icons/manifest.json', JSON.stringify(LOGOS.map((l) => ({ id: l.id, name: l.name, native: nativeIconName(l.id), isDefault: l.id === DEFAULT_LOGO })), null, 2) + '\n');
console.log('Laget splash, favicon og manifest.json');

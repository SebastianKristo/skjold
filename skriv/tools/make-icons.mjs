// Lager Skjold Skriv-ikonene (favicon, PWA, Tauri, Capacitor, Unraid) fra Skjold-merket.
// Bruk: node tools/make-icons.mjs   (krever sharp, som ligger i devDependencies i roten)
// Tauri-ikonene (.icns, .ico og Windows-størrelsene) lages etterpå fra apps/desktop/assets/icon.png:
//   pnpm --filter @kobling/desktop tauri icon assets/icon.png
import sharp from 'sharp';
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const BG = '#0b0b0c', BAR = '#f2f2ee', GOLD = '#d9a441';

// App-ikonet fra Skjold-profilen (skjold-app-ikon.svg): i en 64-boks henger stolpene fra y = 15,2,
// 3,68 brede med 6,4 mellom starten på hver, høyder 17,6 / 26,4 / 33,6 / 26,4 / 17,6.
const ICON_BARS = [17.6, 26.4, 33.6, 26.4, 17.6]
  .map((h, i) => `<rect x="${(17.36 + i * 6.4).toFixed(2)}" y="15.20" width="3.68" height="${h.toFixed(2)}" rx="1.84" fill="${i === 2 ? GOLD : BAR}"/>`)
  .join('');

// shape: 'square' (helt ut i kantene), 'rounded', 'circle' eller 'none' (gjennomsiktig, bare merket).
// scale: hvor stor 64-boksen er i forhold til bildet (mindre enn 1 gir mer luft rundt merket).
function iconSvg({ size, shape = 'square', scale = 1, radius = 0.22 }) {
  const bg =
    shape === 'square' ? `<rect width="64" height="64" fill="${BG}"/>`
    : shape === 'rounded' ? `<rect width="64" height="64" rx="${64 * radius}" fill="${BG}"/>`
    : shape === 'circle' ? `<circle cx="32" cy="32" r="32" fill="${BG}"/>`
    : '';
  const t = (64 - 64 * scale) / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 64 64">${bg}<g transform="translate(${t} ${t}) scale(${scale})">${ICON_BARS}</g></svg>`;
}

// macOS-ikon: avrundet flate med luft rundt, som Apples mal (824 av 1024 px).
function macSvg(size) {
  const s = 824 / 1024, o = (64 - 64 * s) / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 64 64"><rect x="${o}" y="${o}" width="${64 * s}" height="${64 * s}" rx="${64 * s * 0.225}" fill="${BG}"/><g transform="translate(${o} ${o}) scale(${s})">${ICON_BARS}</g></svg>`;
}

function splashSvg(w, h) {
  const m = Math.min(w, h) * 0.42; // 64-boksen
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect width="${w}" height="${h}" fill="${BG}"/><g transform="translate(${(w - m) / 2} ${(h - m) / 2}) scale(${m / 64})">${ICON_BARS}</g></svg>`;
}

async function png(svg, file, { flatten = false } = {}) {
  let img = sharp(Buffer.from(svg));
  if (flatten) img = img.flatten({ background: BG });
  await img.png().toFile(join(root, file));
  console.log('✓', file);
}

const W = 'apps/web/public', A = 'apps/mobile/android/app/src/main/res', I = 'apps/mobile/ios/App/App/Assets.xcassets';

// Nett: favicon, apple-touch-icon og PWA-ikoner
writeFileSync(join(root, W, 'favicon.svg'), iconSvg({ size: 64, shape: 'rounded' }).replace(/ width="64" height="64" viewBox/, ' viewBox') + '\n');
await png(iconSvg({ size: 32, shape: 'rounded' }), W + '/favicon-32.png');
await png(iconSvg({ size: 180 }), W + '/apple-touch-icon.png', { flatten: true });
await png(iconSvg({ size: 192, shape: 'rounded' }), W + '/icon-192.png');
await png(iconSvg({ size: 512, shape: 'rounded' }), W + '/icon-512.png');
await png(iconSvg({ size: 512, scale: 0.8 }), W + '/icon-maskable-512.png', { flatten: true });

// Desktop (Tauri): kildebildet
await png(macSvg(1024), 'apps/desktop/assets/icon.png');

// Mobil (Capacitor): kildebildene i apps/mobile/assets
await png(iconSvg({ size: 1024 }), 'apps/mobile/assets/icon-only.png', { flatten: true });
await png(iconSvg({ size: 1024, shape: 'none', scale: 0.667 }), 'apps/mobile/assets/icon-foreground.png');
await png(`<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024"><rect width="1024" height="1024" fill="${BG}"/></svg>`, 'apps/mobile/assets/icon-background.png');
await png(splashSvg(2732, 2732), 'apps/mobile/assets/splash.png');
await png(splashSvg(2732, 2732), 'apps/mobile/assets/splash-dark.png');

// Android: ikoner per tetthet (forgrunnen er 108 dp, merket holder seg innenfor den trygge sonen)
const DENS = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
for (const [d, f] of Object.entries(DENS)) {
  await png(iconSvg({ size: 48 * f, shape: 'rounded', radius: 0.18 }), `${A}/mipmap-${d}/ic_launcher.png`);
  await png(iconSvg({ size: 48 * f, shape: 'circle' }), `${A}/mipmap-${d}/ic_launcher_round.png`);
  await png(iconSvg({ size: 108 * f, shape: 'none', scale: 72 / 108 }), `${A}/mipmap-${d}/ic_launcher_foreground.png`);
}
const SPLASH = {
  drawable: [480, 320], 'drawable-land-mdpi': [480, 320], 'drawable-land-hdpi': [800, 480], 'drawable-land-xhdpi': [1280, 720],
  'drawable-land-xxhdpi': [1600, 960], 'drawable-land-xxxhdpi': [1920, 1280], 'drawable-port-mdpi': [320, 480], 'drawable-port-hdpi': [480, 800],
  'drawable-port-xhdpi': [720, 1280], 'drawable-port-xxhdpi': [960, 1600], 'drawable-port-xxxhdpi': [1280, 1920]
};
for (const [d, [w, h]] of Object.entries(SPLASH)) await png(splashSvg(w, h), `${A}/${d}/splash.png`);

// iOS: app-ikonet må være uten gjennomsiktighet
await png(iconSvg({ size: 1024 }), `${I}/AppIcon.appiconset/AppIcon-512@2x.png`, { flatten: true });
for (const f of ['splash-2732x2732.png', 'splash-2732x2732-1.png', 'splash-2732x2732-2.png']) await png(splashSvg(2732, 2732), `${I}/Splash.imageset/${f}`);

// Unraid-malen
await png(iconSvg({ size: 256, shape: 'rounded' }), 'deploy/unraid/icon.png');

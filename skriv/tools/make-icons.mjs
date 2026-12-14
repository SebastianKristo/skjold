// Lager Skjold Skriv-ikonene (merket, favicon, PWA, Tauri, Capacitor, Unraid) fra logoen i merke/logoer.mjs:
// to ark, gull bak og indigo foran, med en stor hvit Σ, på en mørk flis (valgt 12.12.2026).
// Bruk: node tools/make-icons.mjs   (trenger Playwright med Chromium, lokalt eller globalt: npm i -g playwright)
// App-ikonene har hvit bakgrunn (bestemt av eieren 14.12.2026) og lages av docs/produkter/logo/lag-hvite-ikoner.mjs, med
// samme hvite flis som de andre Skjold-appene: apps/mobile/assets/icon-*.png, Android (mipmap-*/ic_launcher*.png),
// iOS (AppIcon-512@2x.png), skrivebordet (apps/desktop/assets/icon.png og icon-flis.png) og Tauri (src-tauri/icons/,
// også .icns og .ico). Her lages merket, nett-ikonene, splash og Unraid-ikonet.
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ikon, indre, splash, tegner } from '../merke/logoer.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const N = 'skriv', BG = '#0b0c1f';
const W = 'apps/web/public', A = 'apps/mobile/android/app/src/main/res', I = 'apps/mobile/ios/App/App/Assets.xcassets';

// Variantene
const tile = (s = 1) => s === 1 ? ikon(N) : `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024"><g transform="translate(${512 - 512 * s} ${512 - 512 * s}) scale(${s})">${indre(ikon(N))}</g></svg>`;
// Uten avrundede hjørner, for steder der systemet runder selv (iOS, Android, maskable). m krymper motivet.
const flat = (m = 1) => ikon(N, { rund: false, skala: m });

const t = await tegner();
const png = async (svg, size, file, { flatten = false, h } = {}) => {
  await t.png(svg, size, join(root, file), { fyll: flatten ? BG : undefined, h });
  console.log('✓', file);
};

// Merket: SVG med og uten avrundede hjørner, PNG i fire størrelser og ordmerket
writeFileSync(join(root, 'merke/skjold-skriv-ikon.svg'), ikon(N, { str: 1024 }) + '\n');
writeFileSync(join(root, 'merke/skjold-skriv-ikon-flat.svg'), flat() + '\n');
for (const s of [96, 128, 512, 1024]) await png(tile(), s, `merke/skjold-skriv-ikon-${s}.png`);
writeFileSync(join(root, W, 'skjold-skriv-logo.svg'), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 760 200" width="760" height="200">
<title>Skjold Skriv</title>
<rect width="760" height="200" rx="24" fill="#0b0b0c"/>
<svg x="30" y="30" width="140" height="140" viewBox="0 0 1024 1024">${indre(ikon(N))}</svg>
<text x="200" y="122" font-family="Sora, sans-serif" font-size="60" fill="#f2f2ee"><tspan font-weight="600" letter-spacing="14">SKJOLD</tspan><tspan dx="16" font-weight="300" fill="#f0c46a">Skriv</tspan></text>
</svg>
`);

// Nett: favicon, apple-touch-icon og PWA-ikoner
writeFileSync(join(root, W, 'favicon.svg'), ikon(N) + '\n');
writeFileSync(join(root, W, 'skjold-skriv-ikon.svg'), ikon(N, { str: 1024 }) + '\n');
await png(tile(), 32, W + '/favicon-32.png');
await png(flat(), 180, W + '/apple-touch-icon.png', { flatten: true });
await png(tile(), 192, W + '/icon-192.png');
await png(tile(), 512, W + '/icon-512.png');
// Maskable: den trygge sonen er en sirkel med radius 40 % av bildet
await png(flat(0.85), 512, W + '/icon-maskable-512.png', { flatten: true });

// Mobil (Capacitor): splash i apps/mobile/assets
await png(splash(N, 2732, 2732, 0.28, '#0b0b0c'), 2732, 'apps/mobile/assets/splash.png');
await png(splash(N, 2732, 2732, 0.28, '#0b0b0c'), 2732, 'apps/mobile/assets/splash-dark.png');

// Android: splash per tetthet (app-ikonene lages av docs/produkter/logo/lag-hvite-ikoner.mjs)
const SPLASH = {
  drawable: [480, 320], 'drawable-land-mdpi': [480, 320], 'drawable-land-hdpi': [800, 480], 'drawable-land-xhdpi': [1280, 720],
  'drawable-land-xxhdpi': [1600, 960], 'drawable-land-xxxhdpi': [1920, 1280], 'drawable-port-mdpi': [320, 480], 'drawable-port-hdpi': [480, 800],
  'drawable-port-xhdpi': [720, 1280], 'drawable-port-xxhdpi': [960, 1600], 'drawable-port-xxxhdpi': [1280, 1920]
};
for (const [d, [w, h]] of Object.entries(SPLASH)) await png(splash(N, w, h, 0.28, '#0b0b0c'), w, `${A}/${d}/splash.png`, { h });

// iOS: splash (app-ikonet lages av docs/produkter/logo/lag-hvite-ikoner.mjs)
for (const f of ['splash-2732x2732.png', 'splash-2732x2732-1.png', 'splash-2732x2732-2.png']) await png(splash(N, 2732, 2732, 0.28, '#0b0b0c'), 2732, `${I}/Splash.imageset/${f}`);

// Unraid-malen
await png(tile(), 256, 'deploy/unraid/icon.png');
await t.lukk();

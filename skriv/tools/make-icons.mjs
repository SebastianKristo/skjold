// Lager Skjold Skriv-ikonene (merket, favicon, PWA, Tauri, Capacitor, Unraid) fra logoen i merke/logoer.mjs:
// en fylt fyllepennspiss i indigo og lilla med en gyllen blekkstrek, på en mørk flis.
// Bruk: node tools/make-icons.mjs   (trenger Playwright med Chromium, lokalt eller globalt: npm i -g playwright)
// Logoen har skygge og glans, så den tegnes i Chromium og ikke med sharp.
// Tauri-ikonene (.icns, .ico og Windows-størrelsene) lages etterpå med Tauri sitt verktøy:
//   cd apps/desktop && npx tauri icon assets/icon.png        (macOS-varianten, gir icon.icns)
//   npx tauri icon assets/icon-flis.png -o /tmp/tauri-ikon  (flisen helt ut, til .ico og PNG-ene)
//   og kopier alt unntatt icon.icns fra /tmp/tauri-ikon til src-tauri/icons.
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
const round = (m = 1) => ikon(N, { rund: false, skala: m }).replace('<rect width="1024" height="1024"', '<rect width="1024" height="1024" rx="512"');
const bgOnly = () => ikon(N, { rund: false, motiv: false });
const motifOnly = (m) => ikon(N, { bakgrunn: false, skala: m });
// macOS: flisen med luft rundt, som Apples mal (824 av 1024 px).
const mac = () => tile(824 / 1024);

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

// Desktop (Tauri): kildebildene
await png(mac(), 1024, 'apps/desktop/assets/icon.png');
await png(tile(), 1024, 'apps/desktop/assets/icon-flis.png');

// Mobil (Capacitor): kildebildene i apps/mobile/assets
await png(flat(), 1024, 'apps/mobile/assets/icon-only.png', { flatten: true });
await png(motifOnly(72 / 108), 1024, 'apps/mobile/assets/icon-foreground.png');
await png(bgOnly(), 1024, 'apps/mobile/assets/icon-background.png');
await png(splash(N, 2732, 2732, 0.28, '#0b0b0c'), 2732, 'apps/mobile/assets/splash.png');
await png(splash(N, 2732, 2732, 0.28, '#0b0b0c'), 2732, 'apps/mobile/assets/splash-dark.png');

// Android: ikoner per tetthet. Adaptive-ikonet er 108 dp: flisen tilsvarer de midterste 72 dp,
// så motivet holder seg innenfor den trygge sirkelen på 66 dp.
const DENS = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
for (const [d, f] of Object.entries(DENS)) {
  await png(tile(), 48 * f, `${A}/mipmap-${d}/ic_launcher.png`);
  await png(round(0.85), 48 * f, `${A}/mipmap-${d}/ic_launcher_round.png`);
  await png(motifOnly(72 / 108), 108 * f, `${A}/mipmap-${d}/ic_launcher_foreground.png`);
  await png(bgOnly(), 108 * f, `${A}/mipmap-${d}/ic_launcher_background.png`);
}
const SPLASH = {
  drawable: [480, 320], 'drawable-land-mdpi': [480, 320], 'drawable-land-hdpi': [800, 480], 'drawable-land-xhdpi': [1280, 720],
  'drawable-land-xxhdpi': [1600, 960], 'drawable-land-xxxhdpi': [1920, 1280], 'drawable-port-mdpi': [320, 480], 'drawable-port-hdpi': [480, 800],
  'drawable-port-xhdpi': [720, 1280], 'drawable-port-xxhdpi': [960, 1600], 'drawable-port-xxxhdpi': [1280, 1920]
};
for (const [d, [w, h]] of Object.entries(SPLASH)) await png(splash(N, w, h, 0.28, '#0b0b0c'), w, `${A}/${d}/splash.png`, { h });

// iOS: app-ikonet må være uten gjennomsiktighet, og systemet runder hjørnene selv
await png(flat(), 1024, `${I}/AppIcon.appiconset/AppIcon-512@2x.png`, { flatten: true });
for (const f of ['splash-2732x2732.png', 'splash-2732x2732-1.png', 'splash-2732x2732-2.png']) await png(splash(N, 2732, 2732, 0.28, '#0b0b0c'), 2732, `${I}/Splash.imageset/${f}`);

// Unraid-malen
await png(tile(), 256, 'deploy/unraid/icon.png');
await t.lukk();

// Lager flisen til Konto (Skjold-kontoen) i appvelgeren: scripts/appvelger/logo/konto.png (og konto.svg).
// Skjold-stil: mørk flis, en person i gull med en tynn gullring rundt, og Skjold-merket (fem streker) som et lite
// merke nede til høyre. Kjør: node scripts/appvelger/lag-konto-logo.mjs  (trenger Playwright med Chromium)
// Etterpå: node scripts/appvelger/lag-appvelger.mjs (kopierer flisen ut til web-velgeren, Drive og Expo-appene).
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tegner } from '../../docs/produkter/logo/logoer.mjs';

const her = dirname(fileURLToPath(import.meta.url));

// Skjold-merket: fem avrundede streker fra en felles topplinje (som i Cloud-flisen).
const merke = (x, y, s) => [[0, .5], [1, .75], [2, 1], [3, .75], [4, .5]]
  .map(([i, h]) => `<rect x="${x + i * 1.6 * s}" y="${y}" width="${s}" height="${(h * 5 * s).toFixed(1)}" rx="${s / 2}" fill="${i === 2 ? '#f0c46a' : '#f2f2ee'}"/>`).join('');

export const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024">
<defs>
<linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#26211a"/><stop offset=".55" stop-color="#141311"/><stop offset="1" stop-color="#0b0b0c"/></linearGradient>
<linearGradient id="gull" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f6d488"/><stop offset=".55" stop-color="#f0c46a"/><stop offset="1" stop-color="#d9a441"/></linearGradient>
<radialGradient id="glod" cx=".5" cy=".38" r=".55"><stop offset="0" stop-color="#f0c46a" stop-opacity=".22"/><stop offset="1" stop-color="#f0c46a" stop-opacity="0"/></radialGradient>
<clipPath id="ring"><circle cx="512" cy="492" r="292"/></clipPath>
</defs>
<rect width="1024" height="1024" rx="230" fill="url(#bg)"/>
<rect x="6" y="6" width="1012" height="1012" rx="224" fill="none" stroke="#fff" stroke-opacity=".07" stroke-width="12"/>
<rect width="1024" height="1024" rx="230" fill="url(#glod)"/>
<circle cx="512" cy="492" r="300" fill="#0b0b0c" fill-opacity=".55" stroke="url(#gull)" stroke-width="22"/>
<g clip-path="url(#ring)">
<circle cx="512" cy="418" r="112" fill="url(#gull)"/>
<path d="M276 800 C 296 640 392 572 512 572 C 632 572 728 640 748 800 Z" fill="url(#gull)"/>
</g>
<circle cx="760" cy="760" r="118" fill="#0b0b0c" stroke="#f0c46a" stroke-opacity=".55" stroke-width="10"/>
${merke(679, 705, 22)}
</svg>`;

if (import.meta.url === `file://${process.argv[1]}`) {
  writeFileSync(join(her, 'logo', 'konto.svg'), svg + '\n');
  const t = await tegner();
  await t.png(svg, 72, join(her, 'logo', 'konto.png'));
  if (process.env.FORHANDSVIS) await t.png(svg, 512, process.env.FORHANDSVIS);
  await t.lukk();
  console.log('Laget logo/konto.png og logo/konto.svg');
}

// Skjold Bilder-merket: Skjold-merkets fem stolper (kort, lang, lengst, lang, kort) vifter ut fra ett punkt,
// som lys gjennom en blender. Fargene er hele Skjold-familien (Skriv, Notat, gull, Bilder, Media).
//   node bilder/merke/lag-merke.mjs
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const D = dirname(fileURLToPath(import.meta.url));
const FARGER = ['#7a8cff', '#5fb3a1', '#f0c46a', '#e0705a', '#b04a9a'];
const EN = ['#f2f2ee', '#f2f2ee', '#e0705a', '#f2f2ee', '#f2f2ee'];
const L = [46, 62, 74, 62, 46];
// Vifta er tegnet rundt (0,0); den er 172 bred og ~94 høy, med midten på y = -11.
const vifte = (f, op = 0.88) => `<g transform="translate(0 41)">${L.map((l, i) =>
  `<rect x="-13" y="${-l}" width="26" height="${l + 4}" rx="13" fill="${f[i]}" fill-opacity="${op}" transform="rotate(${(i - 2) * 36})"/>`).join('')}</g>`;
const flis = (lys) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024">
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${lys ? '#ffffff' : '#26262a'}"/><stop offset="1" stop-color="${lys ? '#ecebe5' : '#0b0b0c'}"/></linearGradient></defs>
<rect width="1024" height="1024" rx="230" fill="url(#g)"/>
<rect x="2" y="2" width="1020" height="1020" rx="228" fill="none" stroke="${lys ? '#000' : '#fff'}" stroke-opacity=".08" stroke-width="4"/>
<g transform="translate(512 432) scale(7.4)">${vifte(FARGER, lys ? 0.85 : 0.88)}</g></svg>`;
const bar = (f) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-64 -38 128 100" width="128" height="100">${vifte(f)}</svg>`;
const ordmerke = (lys) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 560 120" width="560" height="120">
<g transform="translate(56 52) scale(.78)">${vifte(FARGER)}</g>
<text x="122" y="78" font-family="Sora, Helvetica, Arial, sans-serif" font-weight="800" font-size="52" letter-spacing="-1.5" fill="${lys ? '#0b0b0c' : '#f2f2ee'}">Skjold <tspan fill="#e0705a">Bilder</tspan></text></svg>`;
const filer = {
  'skjold-bilder-ikon.svg': flis(false), 'skjold-bilder-ikon-lys.svg': flis(true),
  'skjold-bilder-merke.svg': bar(FARGER), 'skjold-bilder-merke-enfarget.svg': bar(EN),
  'skjold-bilder-ordmerke-mork-bakgrunn.svg': ordmerke(false), 'skjold-bilder-ordmerke-lys-bakgrunn.svg': ordmerke(true),
};
for (const [n, s] of Object.entries(filer)) writeFileSync(join(D, n), s);
console.log(Object.keys(filer).join('\n'));

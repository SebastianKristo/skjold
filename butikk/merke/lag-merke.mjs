// Lager merket til Skjold Torget (valgt av eieren 12.12.2026): en handlepose i korall med hank i gull og Skjold-merket
// (fem stolper, den midterste i gull) på posen, på en mørk flis. Tegningen ligger i docs/produkter/logo/flis.mjs («torget»).
//
//   node butikk/merke/lag-merke.mjs      (trenger Playwright med Chromium for PNG-ene)
//
// Skriver
//   butikk/merke/skjold-torget-ikon.svg        appikonet (mørk flis)
//   butikk/merke/skjold-torget-merke.svg       bare motivet (gjennomsiktig)
//   butikk/merke/skjold-torget-1024.png        appikonet som PNG
//   butikk/ikoner/torget.png                   192 px, til katalogen
//   butikk/android/app/src/main/res/drawable/ic_ikon_*.xml, ic_merke.xml og ic_varsel.xml (Android-vektorer)
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { flis, FARGE } from '../../docs/produkter/logo/flis.mjs';
import { tegner } from '../../docs/produkter/logo/logoer.mjs';

const HER = dirname(fileURLToPath(import.meta.url));
const BUTIKK = join(HER, '..');
const RES = join(BUTIKK, 'android/app/src/main/res/drawable');
const KOMMENTAR = 'Laget av butikk/merke/lag-merke.mjs. Ikke rediger for hånd.';

// Samme geometri som i flis.mjs, på rutenettet 200 × 200.
const HANK = 'M78 70 V58 A22 22 0 0 1 122 58 V70';
const POSE = 'M50 72 H150 L144 152 Q143 164 131 164 H69 Q57 164 56 152 Z';
const STOLPER = [[0, 13], [11, 20], [22, 26], [33, 20], [44, 13]].map(([dx, h]) => {
  const k = 1.4, x = 64.3 + dx * k, y = 92, b = 7 * k, hh = h * k, r = b / 2;
  const f = (n) => +n.toFixed(2);
  return `M${f(x + r)} ${y} A${f(r)} ${f(r)} 0 0 1 ${f(x + b)} ${f(y + r)} V${f(y + hh - r)} A${f(r)} ${f(r)} 0 0 1 ${f(x)} ${f(y + hh - r)} V${f(y + r)} A${f(r)} ${f(r)} 0 0 1 ${f(x + r)} ${y} Z`;
});
const argb = (hex, a = 1) => '#' + Math.round(a * 255).toString(16).padStart(2, '0').toUpperCase() + hex.slice(1).toUpperCase();
const GULL = FARGE.gull, KORALL = FARGE.korall, HVIT = '#f2f2ee';

const vektor = (innhold, dp, vb) => `<?xml version="1.0" encoding="utf-8"?>
<!-- ${KOMMENTAR} -->
<vector xmlns:android="http://schemas.android.com/apk/res/android" xmlns:aapt="http://schemas.android.com/aapt"
    android:width="${dp}dp" android:height="${dp}dp" android:viewportWidth="${vb}" android:viewportHeight="${vb}">
${innhold}
</vector>
`;
// Motivet i farger
const farget = () => [
  `<path android:pathData="${HANK}" android:strokeColor="${argb(GULL)}" android:strokeWidth="10" android:strokeLineCap="round" android:strokeLineJoin="round" />`,
  `<path android:pathData="${POSE}" android:fillColor="${argb(KORALL, 0.95)}" android:strokeColor="${argb(KORALL, 0.95)}" android:strokeWidth="6" android:strokeLineJoin="round" />`,
  ...STOLPER.map((d, i) => `<path android:pathData="${d}" android:fillColor="${argb(i === 2 ? GULL : HVIT)}" />`),
].map((l) => '        ' + l).join('\n');
// Motivet i én farge: stolpene er hull i posen (evenOdd)
const enfarget = (c) => [
  `<path android:pathData="${HANK}" android:strokeColor="${c}" android:strokeWidth="10" android:strokeLineCap="round" android:strokeLineJoin="round" />`,
  `<path android:pathData="${POSE} ${STOLPER.join(' ')}" android:fillColor="${c}" android:fillType="evenOdd" />`,
].map((l) => '        ' + l).join('\n');
// Forgrunnen i et adaptivt ikon (108 dp): flisen tilsvarer de midterste 72 dp, som i appikonene til de andre appene.
const adaptiv = (s) => `    <group android:scaleX="0.36" android:scaleY="0.36" android:translateX="18" android:translateY="18">\n${s}\n    </group>`;
// Merket i appen (toppfeltet og varselet): beskåret til motivet (x 47–153, y 31–167)
const merke = (s) => `    <group android:translateX="-30" android:translateY="-29">\n${s}\n    </group>`;

writeFileSync(join(RES, 'ic_ikon_forgrunn.xml'), vektor(adaptiv(farget()), 108, 108));
writeFileSync(join(RES, 'ic_ikon_bakgrunn.xml'), vektor(
  '    <path android:pathData="M0,0h108v108h-108z"><aapt:attr name="android:fillColor"><gradient android:type="linear" ' +
  'android:startX="0" android:startY="0" android:endX="108" android:endY="108">' +
  '<item android:offset="0" android:color="#FF26262A" /><item android:offset="1" android:color="#FF0B0B0C" /></gradient></aapt:attr></path>', 108, 108));
writeFileSync(join(RES, 'ic_ikon_mono.xml'), vektor(adaptiv(enfarget('#FFFFFFFF')), 108, 108));
writeFileSync(join(RES, 'ic_merke.xml'), vektor(merke(farget()), 24, 140));
writeFileSync(join(RES, 'ic_varsel.xml'), vektor(merke(enfarget('#FFFFFFFF')), 24, 140));

const ikon = flis('torget', { str: 1024 });
writeFileSync(join(HER, 'skjold-torget-ikon.svg'), ikon.replace('>', `>\n<!-- Skjold Torget. ${KOMMENTAR} -->`) + '\n');
writeFileSync(join(HER, 'skjold-torget-merke.svg'), flis('torget', { bakgrunn: false, str: 512 }).replace('>', `>\n<!-- Skjold Torget, merket uten bakgrunn. ${KOMMENTAR} -->`) + '\n');
const t = await tegner();
await t.png(flis('torget'), 1024, join(HER, 'skjold-torget-1024.png'));
await t.png(flis('torget'), 192, join(BUTIKK, 'ikoner/torget.png'));
await t.lukk();
console.log('Laget merket, appikonet, ikoner/torget.png og Android-vektorene.');

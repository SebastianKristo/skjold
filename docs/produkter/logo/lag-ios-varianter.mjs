// Mørk og tonet utgave av app-ikonene for iPhone og iPad (iOS 18 og nyere). Den lyse utgaven (merket på hvit flis) lages av
// lag-hvite-ikoner.mjs, og den endres ikke her.
//   mørk   motivet alene på gjennomsiktig bakgrunn, litt lysere og mer mettet. iOS legger på sin egen mørke bakgrunn
//          (Apple anbefaler gjennomsiktig bakgrunn i den mørke utgaven).
//   tonet  motivet i gråtoner på svart, uten farge og uten gjennomsiktighet. iOS farger det med fargen brukeren velger.
// Alle er 1024 × 1024 uten runde hjørner (iOS runder selv). Samme stil som Skjoldlab og Skjold Kalender
// (lab/apps/ios/*/AppIcon.appiconset).
//
//   node docs/produkter/logo/lag-ios-varianter.mjs   (Node 22.18 eller nyere, og Playwright med Chromium)
//
// Hvordan appene henter ikonene:
//   Expo (Bilder, Drive, Kontor med Dokument, Regneark og Presentasjon, Musikk): ios.icon = { light, dark, tinted } i
//     app.config.ts. Expo legger dem i AppIcon.appiconset ved «expo prebuild».
//   Skjold Musikk har også et innsjekket iOS-prosjekt (musikk/app/ios). Der skrives bildene og Contents.json direkte.
//   Skjold Skriv (skriv/apps/mobile/ios) og Skjold-appen (skjold/app/ios) er Capacitor-prosjekter som er sjekket inn:
//     bildene og Contents.json skrives direkte i AppIcon.appiconset.
//   Skjold Notat lager iOS-prosjektet i CI (npx cap add ios). notat/scripts/native-icons.py legger bildene fra
//     notat/assets/ inn i AppIcon.appiconset etter «capacitor-assets generate».
//   Skjold Media lager sine egne i media/brand/lag-ikoner.mjs.
// Tegningene hentes fra de samme kildene som de lyse ikonene (flis.mjs, logoer.mjs, bilder/merke, musikk/app/src/logos.ts).
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tegner, ikon, flat as flatLogo, indre } from './logoer.mjs';
import { flis } from './flis.mjs';

const D = dirname(fileURLToPath(import.meta.url));
const R = join(D, '..', '..', '..');
const HVIT = '#f2f2ee';

// Legger en hel SVG inn på en plass i 1024-flaten.
const plasser = (svg, x, y, b, h) => svg.replace(/^<svg[^>]*?(viewBox="[^"]*")[^>]*>/, `<svg x="${x}" y="${y}" width="${b}" height="${h}" $1 overflow="visible">`);

// ---------- motivene (1024 × 1024, uten bakgrunn) ----------
const flisMotiv = (navn) => indre(flis(navn, { bakgrunn: false, rund: false }));

// Skjold Bilder: vifta fra bilder/merke (samme plass som i bilder/app/scripts/lag-ikoner.mjs: skala 7,4, midten 10,8 over).
const bilder = () => {
  const s = 7.4;
  return plasser(readFileSync(join(R, 'bilder/merke/skjold-bilder-merke.svg'), 'utf8'), 512 - 64 * s, 512 - 10.8 * s - 38 * s, 128 * s, 100 * s);
};

// Skjold Musikk: Skjold-play (standardlogoen i musikk/app/src/logos.ts, med samme luft som i scripts/make-icons.ts).
const musikk = async () => {
  const { logoSvg, DEFAULT_LOGO } = await import('../../../musikk/app/src/logos.ts');
  return plasser(logoSvg(DEFAULT_LOGO, { padding: 6 }), 0, 0, 1024, 1024);
};

// Skjold Notat: den flate utgaven av Skjold-boksen (kanten, sidene og merket i én farge, forsiden gjennomsiktig).
// flat() er beskåret til 128–896, så den legges tilbake på samme plass som i det lyse ikonet.
const notat = (farge) => plasser(flatLogo('notat', farge), 128, 128, 768, 768);

// Skjold-appen (skjold/app): fem stolper som står på samme linje, den midterste i gull (som AppIcon-512@2x.png).
const skjoldApp = (hvit, gull) => [230, 332, 460, 332, 230].map((h, i) =>
  `<rect x="${194.6 + i * 140}" y="${742 - h}" width="74.3" height="${h}" rx="37.15" fill="${i === 2 ? gull : hvit}"/>`).join('');

// ---------- utgavene ----------
// sRGB i filtrene, så fargene ikke forskyves.
const MORK = '<filter id="iosv" color-interpolation-filters="sRGB"><feColorMatrix type="saturate" values="1.12"/>' +
  '<feComponentTransfer><feFuncR type="linear" slope="1.08"/><feFuncG type="linear" slope="1.08"/><feFuncB type="linear" slope="1.08"/></feComponentTransfer></filter>';
// Gråtoner, strukket så det lyseste blir nesten hvitt (iOS bruker lysheten som maske når ikonet farges).
const TONET = '<filter id="iosv" color-interpolation-filters="sRGB"><feColorMatrix type="saturate" values="0"/>' +
  '<feComponentTransfer><feFuncR type="linear" slope="1.3"/><feFuncG type="linear" slope="1.3"/><feFuncB type="linear" slope="1.3"/></feComponentTransfer></filter>';
const mork = (motiv) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024"><defs>${MORK}</defs><g filter="url(#iosv)">${motiv}</g></svg>`;
const tonet = (motiv) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024"><defs>${TONET}</defs><rect width="1024" height="1024" fill="#000"/><g filter="url(#iosv)">${motiv}</g></svg>`;

// app → motivet i mørk og tonet utgave, og filene de skal til (uten -dark.png / -tinted.png)
const APPER = [
  { navn: 'Skjold Bilder', motiv: bilder, ut: ['bilder/app/assets/icon'] },
  { navn: 'Skjold Drive', motiv: () => flisMotiv('drive'), ut: ['drive/app/assets/icon'] },
  { navn: 'Skjold Kontor', motiv: () => flisMotiv('kontor'), ut: ['kontor/app/assets/icon'] },
  ...['dokument', 'regneark', 'presentasjon'].map((a) => ({ navn: `Skjold ${a[0].toUpperCase()}${a.slice(1)}`, motiv: () => flisMotiv(a), ut: [`kontor/app/assets/${a}/icon`] })),
  { navn: 'Skjold Musikk', motiv: musikk, ut: ['musikk/app/assets/icon'],
    sett: { mappe: 'musikk/app/ios/SkjoldKlang/Images.xcassets/AppIcon.appiconset', mork: 'App-Icon-dark-1024x1024@1x.png', tonet: 'App-Icon-tinted-1024x1024@1x.png' } },
  { navn: 'Skjold Skriv', motiv: () => indre(ikon('skriv', { bakgrunn: false })),
    sett: { mappe: 'skriv/apps/mobile/ios/App/App/Assets.xcassets/AppIcon.appiconset', mork: 'AppIcon-dark-1024.png', tonet: 'AppIcon-tinted-1024.png' } },
  { navn: 'Skjold Notat', motiv: { mork: () => notat('#fbfbf8'), tonet: () => notat('#ffffff') }, ut: ['notat/assets/icon'] },
  { navn: 'Skjold (skjold/app)', motiv: { mork: () => skjoldApp(HVIT, '#f0c46a'), tonet: () => skjoldApp('#ffffff', '#d9a441') },
    sett: { mappe: 'skjold/app/ios/App/App/Assets.xcassets/AppIcon.appiconset', mork: 'AppIcon-dark-1024.png', tonet: 'AppIcon-tinted-1024.png' } },
];

/** Legger mørk og tonet utgave inn i Contents.json i et ikonsett (beholder det som står der fra før). */
function oppdaterSett(mappe, morkFil, tonetFil) {
  const fil = join(R, mappe, 'Contents.json');
  const c = JSON.parse(readFileSync(fil, 'utf8'));
  c.images = c.images.filter((b) => !b.appearances);
  for (const [verdi, filnavn] of [['dark', morkFil], ['tinted', tonetFil]]) {
    c.images.push({ appearances: [{ appearance: 'luminosity', value: verdi }], filename: filnavn, idiom: 'universal', platform: 'ios', size: '1024x1024' });
  }
  writeFileSync(fil, JSON.stringify(c, null, 2) + '\n');
  console.log(`${mappe}/Contents.json`);
}

const t = await tegner();
const png = async (svg, fil, o) => { await t.png(svg, 1024, join(R, fil), o); console.log(fil); };
for (const a of APPER) {
  const m = typeof a.motiv === 'function' ? await a.motiv() : null;
  const morkSvg = mork(m ?? await a.motiv.mork());
  const tonetSvg = tonet(m ?? await a.motiv.tonet());
  for (const f of a.ut ?? []) {
    await png(morkSvg, `${f}-dark.png`);
    await png(tonetSvg, `${f}-tinted.png`, { fyll: '#000' });
  }
  if (a.sett) {
    await png(morkSvg, `${a.sett.mappe}/${a.sett.mork}`);
    await png(tonetSvg, `${a.sett.mappe}/${a.sett.tonet}`, { fyll: '#000' });
    oppdaterSett(a.sett.mappe, a.sett.mork, a.sett.tonet);
  }
}
await t.lukk();

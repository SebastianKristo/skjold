#!/usr/bin/env node
// Skjold Ikoner: lager alt fra SVG-ene i ikoner/svg/ og lista i ikoner/komponenter.json.
//
//   node ikoner/lag.mjs
//
// Lager
//   ikoner/png/<navn>.png                      192 × 192
//   ikoner/forhandsvisning.png                 rutenett med alle ikonene på mørk og lys bakgrunn
//   ikoner/delta/icons/<navn>.svg og .png      klart til innsending (se README.md)
//   ikoner/delta/icons.yml                     navn: [pakke/aktivitet]
//   ikoner/android/app/src/main/res/drawable-nodpi/<navn>.png
//   ikoner/android/app/src/main/res/xml/appfilter.xml og drawable.xml (og like kopier i assets/)
//   ikoner/android/app/src/main/res/mipmap-*/  app-ikonet til pakken (skjold_ikoner)
//   butikk/ikoner/ikoner.png                   ikonet i Skjold Torget
//
// Bruker Playwright med Chromium (forhåndsinstallert, ingen nye avhengigheter i repoet).
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync, mkdirSync, readdirSync, rmSync, copyFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
let chromium;
try {
  ({ chromium } = require('playwright'));
} catch {
  console.error('Fant ikke Playwright. Kjør med NODE_PATH satt til mappen der playwright er installert globalt.');
  process.exit(1);
}

const MAPPE = dirname(fileURLToPath(import.meta.url));
const ROT = join(MAPPE, '..');
const SVG = join(MAPPE, 'svg');
const PNG = join(MAPPE, 'png');
const DELTA = join(MAPPE, 'delta');
const RES = join(MAPPE, 'android', 'app', 'src', 'main', 'res');
const ASSETS = join(MAPPE, 'android', 'app', 'src', 'main', 'assets');

// Paletten fra designreglene. Alle farger i SVG-ene må være herfra.
const PALETT = new Set([
  '#FFFFFF', '#ECECEC', '#D8D8D8', '#D2D2D2', '#CCCCCC', '#B1B5BD', '#A0A5AF', '#979797', '#83868C', '#56595B', '#4A4A4A', '#000000',
  '#FFD6D4', '#FF837D', '#BA6561', '#D3B69A', '#8E6F60', '#FCECDC', '#F8C18C', '#FDF5D9', '#F9DE81', '#C39A54', '#E0F4E0',
  '#98DC9A', '#71A372', '#96DFD3', '#73ADA4', '#9ABEFF', '#728DBE', '#54688C', '#ABABFF', '#BD9AFF', '#8C72BD',
  '#FFB0AC', '#F58F8A', '#F4806D', '#E85E5C', '#DC505E', '#B02A3C', '#7A1B1C', '#511119',
  '#F1E9E0', '#D6C8BA', '#D4C6B8', '#D7D0B8', '#E2C9B0', '#D4B79A', '#BF9E73',
]);

const liste = JSON.parse(readFileSync(join(MAPPE, 'komponenter.json'), 'utf8')).ikoner;
const filer = readdirSync(SVG).filter((f) => f.endsWith('.svg')).map((f) => f.slice(0, -4)).sort();

// Sjekk: navn, at lista og mappa stemmer, og at SVG-ene følger reglene.
const feil = [];
const navnILista = liste.map((i) => i.navn);
for (const n of navnILista) {
  if (!/^[a-z][a-z0-9_]*$/.test(n)) feil.push(`${n}: ugyldig navn (små bokstaver, tall og understrek)`);
  if (!filer.includes(n)) feil.push(`${n}: mangler svg/${n}.svg`);
}
for (const n of filer) if (!navnILista.includes(n)) feil.push(`svg/${n}.svg: mangler i komponenter.json`);
const sett = new Set();
for (const i of liste) {
  for (const k of i.komponenter) {
    if (!/^[A-Za-z0-9_.]+\/[A-Za-z0-9_.$]+$/.test(k)) feil.push(`${i.navn}: ugyldig komponent ${k}`);
    if (sett.has(k)) feil.push(`${k}: står to ganger`);
    sett.add(k);
  }
}
for (const n of filer) {
  const tekst = readFileSync(join(SVG, `${n}.svg`), 'utf8');
  if (!tekst.includes('viewBox="0 0 192 192"')) feil.push(`${n}.svg: viewBox må være 0 0 192 192`);
  for (const ord of ['<text', '<image', 'href', '<filter', 'stroke', 'url(', '<style']) {
    if (tekst.includes(ord)) feil.push(`${n}.svg: «${ord}» er ikke lov (bare rene baner)`);
  }
  for (const [, farge] of tekst.matchAll(/fill="(#[0-9A-Fa-f]{6})"/g)) {
    if (!PALETT.has(farge.toUpperCase())) feil.push(`${n}.svg: ${farge} er ikke i paletten`);
  }
}
if (feil.length) {
  console.error(feil.map((f) => `- ${f}`).join('\n'));
  process.exit(1);
}

const ren = (mappe) => { rmSync(mappe, { recursive: true, force: true }); mkdirSync(mappe, { recursive: true }); };
const xml = (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const dataUrl = (n) => `data:image/svg+xml;base64,${readFileSync(join(SVG, `${n}.svg`)).toString('base64')}`;

const nettleser = await chromium.launch();
const side = await nettleser.newPage({ deviceScaleFactor: 1 });

// Tegner én SVG til PNG i gitt størrelse (ikonet tar «andel» av flaten, sentrert, gjennomsiktig rundt).
async function tegn(n, storrelse, fil, andel = 1, bakgrunn = 'transparent') {
  await side.setViewportSize({ width: storrelse, height: storrelse });
  const s = Math.round(storrelse * andel);
  await side.setContent(`<html><body style="margin:0;background:${bakgrunn}"><img src="${dataUrl(n)}" style="position:absolute;left:${(storrelse - s) / 2}px;top:${(storrelse - s) / 2}px;width:${s}px;height:${s}px"></body></html>`);
  await side.waitForFunction(() => [...document.images].every((i) => i.complete));
  await side.screenshot({ path: fil, omitBackground: bakgrunn === 'transparent' });
}

// 1. PNG-ene
ren(PNG);
for (const n of filer) await tegn(n, 192, join(PNG, `${n}.png`));

// 2. Innsendingen (SVG, PNG og icons.yml)
ren(join(DELTA, 'icons'));
for (const n of filer) {
  copyFileSync(join(SVG, `${n}.svg`), join(DELTA, 'icons', `${n}.svg`));
  copyFileSync(join(PNG, `${n}.png`), join(DELTA, 'icons', `${n}.png`));
}
const yml = liste.map((i) => (i.komponenter.length
  ? `${i.navn}:\n${i.komponenter.map((k) => `  - ${k}`).join('\n')}`
  : `${i.navn}: {}`)).join('\n');
writeFileSync(join(DELTA, 'icons.yml'), `${yml}\n`);

// 3. Android-appen
ren(join(RES, 'drawable-nodpi'));
for (const n of filer) copyFileSync(join(PNG, `${n}.png`), join(RES, 'drawable-nodpi', `${n}.png`));
const appfilter = [
  '<?xml version="1.0" encoding="utf-8"?>',
  '<!-- Lages av ikoner/lag.mjs fra ikoner/komponenter.json. Ikke rediger for hånd. -->',
  '<resources>',
  '    <scale factor="1.0" />',
  ...liste.flatMap((i) => [
    `    <!-- ${xml(i.tittel)} -->`,
    ...i.komponenter.map((k) => `    <item component="ComponentInfo{${xml(k)}}" drawable="${i.navn}" />`),
  ]),
  '</resources>',
  '',
].join('\n');
const sortert = [...liste].sort((a, b) => a.tittel.localeCompare(b.tittel, 'nb'));
const drawable = [
  '<?xml version="1.0" encoding="utf-8"?>',
  '<!-- Lages av ikoner/lag.mjs fra ikoner/komponenter.json. Ikke rediger for hånd. -->',
  '<resources>',
  '    <version>1</version>',
  '    <category title="Nye" />',
  ...sortert.map((i) => `    <item drawable="${i.navn}" />`),
  '    <category title="Skjold" />',
  ...sortert.map((i) => `    <item drawable="${i.navn}" />`),
  '</resources>',
  '',
].join('\n');
mkdirSync(join(RES, 'xml'), { recursive: true });
mkdirSync(ASSETS, { recursive: true });
for (const mappe of [join(RES, 'xml'), ASSETS]) {
  writeFileSync(join(mappe, 'appfilter.xml'), appfilter);
  writeFileSync(join(mappe, 'drawable.xml'), drawable);
}
// Titlene i startskjermen (samme rekkefølge som drawable.xml)
const titler = [
  '<?xml version="1.0" encoding="utf-8"?>',
  '<!-- Lages av ikoner/lag.mjs fra ikoner/komponenter.json. Ikke rediger for hånd. -->',
  '<resources>',
  '    <string-array name="ikon_navn" translatable="false">',
  ...sortert.map((i) => `        <item>${i.navn}</item>`),
  '    </string-array>',
  '    <string-array name="ikon_titler" translatable="false">',
  ...sortert.map((i) => `        <item>${xml(i.tittel)}</item>`),
  '    </string-array>',
  '</resources>',
  '',
].join('\n');
mkdirSync(join(RES, 'values'), { recursive: true });
writeFileSync(join(RES, 'values', 'ikoner.xml'), titler);

// App-ikonet: vanlig (192 px i xxxhdpi) og adaptivt forgrunnslag (432 px, ikonet innenfor den trygge sonen).
mkdirSync(join(RES, 'mipmap-xxxhdpi'), { recursive: true });
copyFileSync(join(PNG, 'skjold_ikoner.png'), join(RES, 'mipmap-xxxhdpi', 'ic_launcher.png'));
await tegn('skjold_ikoner', 432, join(RES, 'mipmap-xxxhdpi', 'ic_launcher_forgrunn.png'), 0.62);

// 4. Skjold Torget
if (existsSync(join(ROT, 'butikk', 'ikoner'))) copyFileSync(join(PNG, 'skjold_ikoner.png'), join(ROT, 'butikk', 'ikoner', 'ikoner.png'));

// 5. Forhåndsvisningen
const kol = 7;
const celle = (i, farge) => `<div class="c"><img src="${dataUrl(i.navn)}"><p style="color:${farge}">${xml(i.navn)}</p></div>`;
const rutenett = (bg, farge) => `<section style="background:${bg}">${sortert.map((i) => celle(i, farge)).join('')}</section>`;
const bredde = kol * 150 + 32;
await side.setViewportSize({ width: bredde, height: 400 });
await side.setContent(`<html><body style="margin:0;font:12px/1.3 'IBM Plex Mono',monospace">
<style>section{display:flex;flex-wrap:wrap;padding:16px;width:${kol * 150}px}.c{width:150px;height:150px;text-align:center}
img{width:96px;height:96px;margin-top:14px}p{margin:8px 0 0}</style>
${rutenett('#0B0B0C', '#D9A441')}${rutenett('#ECECEC', '#56595B')}</body></html>`);
await side.waitForFunction(() => [...document.images].every((i) => i.complete));
await side.screenshot({ path: join(MAPPE, 'forhandsvisning.png'), fullPage: true });

await nettleser.close();
console.log(`${filer.length} ikoner, ${sett.size} komponenter. Ferdig.`);

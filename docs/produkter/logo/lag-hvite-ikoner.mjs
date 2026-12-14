// Lager de lyse app-ikonene til alle Skjold-appene: merket på den felles hvite flisen (hvit-flis.mjs).
// Bestemt av eieren 14.12.2026: ikonene på Hjem-skjermen (iPhone, iPad, Android og Mac) skal ha hvit bakgrunn.
//
//   node docs/produkter/logo/lag-hvite-ikoner.mjs              alle appene
//   node docs/produkter/logo/lag-hvite-ikoner.mjs musikk drive  bare noen
//   node docs/produkter/logo/lag-hvite-ikoner.mjs --prov <mappe> bare en forhåndsvisning (1024 px per app) i <mappe>
//
// Trenger Node 22.18 eller nyere, Playwright med Chromium og Python 3 med Pillow (uten alfa, .icns og .ico).
//
// Skriptet bytter ut ikonfilene som finnes fra før, med samme størrelse og form (firkant, runde hjørner eller sirkel,
// og samme plass i lerretet). Formen leses fra fila som ligger der. Filer uten gjennomsiktighet får ingen alfa
// (iOS krever det). Forgrunnene i adaptive Android-ikoner og de hvite bakgrunnene står for seg.
// Mørk og tonet utgave for iOS lages av lag-ios-varianter.mjs og endres ikke her.
// Fargen bak de adaptive Android-ikonene står i app.config.ts (Expo) og i XML-filene (de andre), og er hvit.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { flis } from './flis.mjs';
import { ikon } from './logoer.mjs';
import { lagTegner, lysFlis, forgrunn, bakgrunn, indre, plasser } from './hvit-flis.mjs';

const R = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const les = (f) => readFileSync(join(R, f), 'utf8');
const GULL = '#D9A441', MORK = '#151516';

// ---------- merkene i utgaven for lys bakgrunn (1024 × 1024, gjennomsiktig) ----------
const svg = (s) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024">${s}</svg>`;
// De gjennomsiktige formene blir bleke på hvitt. Her dekker de mer: halvparten av det som slapp gjennom, slipper gjennom.
const tydelig = (s) => s.replace(/fill-opacity="([\d.]+)"/g, (_, o) => `fill-opacity="${+(1 - (1 - o) / 2).toFixed(3)}"`);
const flisMotiv = (navn) => svg(tydelig(indre(flis(navn, { bakgrunn: false, rund: false }))));
const musikk = async (id) => {
  const { logoSvg } = await import('../../../musikk/app/src/logos.ts');
  return plasser(logoSvg(id));
};
// Skjold-appen (skjold/app): fem stolper som står på samme linje, den midterste i gull (som lag-ios-varianter.mjs).
const skjoldApp = () => svg([230, 332, 460, 332, 230].map((h, i) =>
  `<rect x="${194.6 + i * 140}" y="${742 - h}" width="74.3" height="${h}" rx="37.15" fill="${i === 2 ? GULL : MORK}"/>`).join(''));
// Skjold Huske: ring og bokmerke i gull, haken og streken over bokmerket mørke (samme tegning som det mørke ikonet).
const huske = () => svg('<defs><linearGradient id="hg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#F0C46A"/><stop offset="1" stop-color="#D9A441"/></linearGradient></defs>' +
  '<circle cx="477" cy="545" r="219" fill="none" stroke="url(#hg)" stroke-width="52"/>' +
  '<path d="M678 196H762V390L720 360L678 390Z" fill="url(#hg)"/>' +
  `<rect x="640" y="168" width="160" height="28" rx="14" fill="${MORK}"/>` +
  `<path d="M378 553L450 623L598 466" fill="none" stroke="${MORK}" stroke-width="70" stroke-linecap="round" stroke-linejoin="round"/>`);

// ---------- appene: merket og filene ----------
// ikoner: filer og mapper (alle PNG-ene i mappa) som byttes ut med den hvite flisen, i samme form som før
// forgrunn: forgrunnen i et adaptivt Android-ikon · bakgrunn: hvit flate · ny: nye filer [fil, str, form]
// icns/ico: [fil, kilde-PNG] (lages med Pillow etter PNG-ene)
const MIPMAP = (rot, ...navn) => ['mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi'].flatMap((d) => navn.map((n) => `${rot}/mipmap-${d}/${n}.png`));
const TAURI = (mappe) => readdirSync(join(R, mappe)).filter((f) => f.endsWith('.png') && f !== 'meny-mal.png').map((f) => `${mappe}/${f}`);
const TAURI_SETT = (mappe, kilde) => ({ icns: [[`${mappe}/icon.icns`, kilde]], ico: [[`${mappe}/icon.ico`, kilde]] });
const KONTOR = ['kontor', 'dokument', 'regneark', 'presentasjon'];
const MEDIA = { 1: ['AppIcon', 'Appikon-Vifte', '', '_vifte'], 5: ['AppIcon-StorOgLiten', 'Appikon-StorOgLiten', '_stor_og_liten', '_stor_og_liten', 'Dokkikon-StorOgLiten'], 6: ['AppIcon-Skjermstabel', 'Appikon-Skjermstabel', '_skjermstabel', '_skjermstabel', 'Dokkikon-Skjermstabel'] };
const MXC = 'media/apps/apple/Resources/Assets.xcassets';

const APPER = {
  musikk: async () => {
    const { LOGOS, DEFAULT_LOGO, nativeIconName } = await import('../../../musikk/app/src/logos.ts');
    const ios = 'musikk/app/ios/SkjoldKlang/Images.xcassets';
    return [
      { navn: 'Skjold Musikk', motiv: await musikk(DEFAULT_LOGO),
        ikoner: ['musikk/app/assets/icon.png', `${ios}/AppIcon.appiconset/App-Icon-1024x1024@1x.png`,
          'musikk/app/ios/SkjoldWatch/Assets.xcassets/AppIcon.appiconset/watch-icon.png', 'musikk/desktop/ikon-1024.png',
          ...TAURI('musikk/desktop/src-tauri/icons'), `musikk/app/assets/icons/${DEFAULT_LOGO}.png`],
        forgrunn: ['musikk/app/assets/adaptive-icon.png', `musikk/app/assets/icons/${DEFAULT_LOGO}-fg.png`],
        ...TAURI_SETT('musikk/desktop/src-tauri/icons', 'musikk/desktop/ikon-1024.png') },
      // De alternative ikonene (Innstillinger → Appikon)
      ...await Promise.all(LOGOS.filter((l) => l.id !== DEFAULT_LOGO).map(async (l) => ({
        navn: `Skjold Musikk · ${l.name}`, motiv: await musikk(l.id),
        ikoner: [`musikk/app/assets/icons/${l.id}.png`, `${ios}/${nativeIconName(l.id)}.appiconset/${l.id}.png`],
        forgrunn: [`musikk/app/assets/icons/${l.id}-fg.png`],
      }))),
    ];
  },
  bilder: () => {
    const s = 7.4;
    const motiv = plasser(tydelig(les('bilder/merke/skjold-bilder-merke.svg')), 512 - 64 * s, 512 - 10.8 * s - 38 * s, 128 * s, 100 * s);
    return [{ navn: 'Skjold Bilder', motiv, ikoner: ['bilder/app/assets/icon.png', 'bilder/desktop/ikon-1024.png', ...TAURI('bilder/desktop/src-tauri/icons')],
      forgrunn: ['bilder/app/assets/adaptive-icon.png'], ...TAURI_SETT('bilder/desktop/src-tauri/icons', 'bilder/desktop/ikon-1024.png') }];
  },
  drive: () => [{ navn: 'Skjold Drive', motiv: flisMotiv('drive'),
    ikoner: ['drive/app/assets/icon.png', 'drive/mac/Ressurser/Assets.xcassets/AppIcon.appiconset', ...TAURI('drive/desktop/src-tauri/icons')],
    ny: [['drive/desktop/ikon-1024.png', 1024, 'rund']],
    forgrunn: ['drive/app/assets/adaptive-icon.png'], bakgrunn: ['drive/app/assets/adaptive-bakgrunn.png'],
    ...TAURI_SETT('drive/desktop/src-tauri/icons', 'drive/desktop/ikon-1024.png') }],
  kontor: () => KONTOR.map((a) => {
    const ut = a === 'kontor' ? 'kontor/app/assets' : `kontor/app/assets/${a}`;
    const tauri = a === 'kontor' ? 'kontor/desktop/src-tauri/icons' : `kontor/desktop/src-tauri/icons/${a}`;
    return { navn: `Skjold ${a[0].toUpperCase()}${a.slice(1)}`, motiv: flisMotiv(a),
      ikoner: [`${ut}/icon.png`, ...TAURI(tauri)], ny: [[`kontor/desktop/ikon-${a}-1024.png`, 1024, 'rund']],
      forgrunn: [`${ut}/adaptive-icon.png`], bakgrunn: [`${ut}/adaptive-bakgrunn.png`],
      ...TAURI_SETT(tauri, `kontor/desktop/ikon-${a}-1024.png`) };
  }),
  skriv: () => {
    const A = 'skriv/apps/mobile/android/app/src/main/res';
    return [{ navn: 'Skjold Skriv', motiv: svg(tydelig(indre(ikon('skriv', { bakgrunn: false })))),
      ikoner: ['skriv/apps/mobile/assets/icon-only.png', 'skriv/apps/mobile/ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png',
        ...MIPMAP(A, 'ic_launcher', 'ic_launcher_round'), 'skriv/apps/desktop/assets/icon.png', 'skriv/apps/desktop/assets/icon-flis.png',
        ...TAURI('skriv/apps/desktop/src-tauri/icons')],
      forgrunn: ['skriv/apps/mobile/assets/icon-foreground.png', ...MIPMAP(A, 'ic_launcher_foreground')],
      bakgrunn: ['skriv/apps/mobile/assets/icon-background.png', ...MIPMAP(A, 'ic_launcher_background')],
      // .icns fra macOS-utgaven (luft rundt), .ico fra flisen helt ut (som før)
      icns: [['skriv/apps/desktop/src-tauri/icons/icon.icns', 'skriv/apps/desktop/assets/icon.png']],
      ico: [['skriv/apps/desktop/src-tauri/icons/icon.ico', 'skriv/apps/desktop/assets/icon-flis.png']] }];
  },
  media: () => Object.entries(MEDIA).map(([n, [sett, vis, a, b, dokk]]) => ({
    navn: `Skjold Media · ${sett}`, motiv: plasser(les(`media/brand/appikon/ikon-${n}-merke-lys.svg`)),
    ikoner: [`${MXC}/${sett}.appiconset/icon-ios-1024.png`, `${MXC}/${vis}.imageset/appikon.png`,
      `media/apps/android/app/src/main/res/drawable-nodpi/appikon${b}.png`,
      // Mac har bare standardikonet (de to andre er Dock-ikoner)
      ...(n === '1' ? [16, 32, 64, 128, 256, 512, 1024].map((s) => `${MXC}/AppIcon.appiconset/icon-mac-${s}.png`) : []),
      ...(dokk ? [`${MXC}/${dokk}.imageset/dokkikon.png`] : [])],
    forgrunn: MIPMAP('media/apps/android/app/src/main/res', `ic_launcher_foreground${a}`),
  })),
  huske: () => {
    const A = 'lab/apps/android/huske/src/main/res', I = 'lab/apps/ios/Huske/Resources/HuskeAssets.xcassets';
    return [{ navn: 'Skjold Huske', motiv: huske(), ikoner: [`${I}/AppIcon.appiconset/icon-1024.png`, `${I}/MacIcon.appiconset`, ...MIPMAP(A, 'ic_launcher', 'ic_launcher_round')],
      forgrunn: MIPMAP(A, 'ic_launcher_fg') }];
  },
  torden: () => {
    const I = 'torden/apps/apple/Torden/Resources/TordenAssets.xcassets';
    return [{ navn: 'Skjold Torden', motiv: plasser(les('torden/merke/skjold-torden-merke-lys-bakgrunn.svg')),
      ikoner: [`${I}/AppIcon.appiconset/icon-1024.png`, `${I}/MacIcon.appiconset`] }];
  },
  // Torget og Bifrost har vektor-ikoner på Android (bakgrunnen er hvit i XML). Her lages bare ikonet til katalogen i Torget.
  torget: () => [{ navn: 'Skjold Torget', motiv: flisMotiv('torget'), ny: [['butikk/merke/skjold-torget-app-ikon.png', 1024, 'firkant']] }],
  bifrost: () => [{ navn: 'Skjold Bifrost', motiv: plasser(les('nettleser/merke/merke.svg')), ny: [['nettleser/merke/ikon-android-1024.png', 1024, 'firkant']] }],
  skjold: () => {
    const A = 'skjold/android/app/src/main/res', C = 'skjold/app/android/app/src/main/res';
    return [
      { navn: 'Skjold', motiv: plasser(les('skjold/design/merke/logo/svg/skjold-merke-lys-bakgrunn.svg')),
        ikoner: ['skjold/ios/Skjold/Assets.xcassets/AppIcon.appiconset/AppIcon-1024.png', 'skjold/ios/SkjoldWatch/Assets.xcassets/AppIcon.appiconset/AppIcon-1024.png',
          ...MIPMAP(A, 'ic_launcher')],
        forgrunn: MIPMAP(A, 'ic_launcher_foreground') },
      { navn: 'Skjold (skjold/app)', motiv: skjoldApp(),
        ikoner: ['skjold/app/ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png', ...MIPMAP(C, 'ic_launcher', 'ic_launcher_round')],
        forgrunn: MIPMAP(C, 'ic_launcher_foreground') },
    ];
  },
};

// ---------- kjør ----------
const arg = process.argv.slice(2);
const prov = arg[0] === '--prov' ? arg[1] : null;
const valgt = (prov ? arg.slice(2) : arg).filter(Boolean);
const t = await lagTegner();
const utenAlfa = [], icns = [], ico = [];
const filer = (liste = []) => liste.flatMap((f) => f.endsWith('.png') ? [f] : readdirSync(join(R, f)).filter((n) => n.endsWith('.png')).map((n) => `${f}/${n}`));
try {
  for (const id of Object.keys(APPER)) {
    if (valgt.length && !valgt.includes(id)) continue;
    for (const a of await APPER[id]()) {
      const boks = await t.boks(a.motiv);
      if (prov) {
        await t.png(lysFlis(a.motiv, boks), 512, join(prov, `${a.navn.replace(/[^\wæøåÆØÅ]+/g, '-')}.png`));
        continue;
      }
      for (const f of filer(a.ikoner)) {
        const fil = join(R, f);
        if (!existsSync(fil)) throw new Error(`Fant ikke ${f}`);
        let { str, h, flate, form, opak } = await t.form(fil);
        // De minste bildene i et Mac- eller skrivebordssett er for små til å lese formen av. Alle i settet har samme form,
        // så den hentes fra det største bildet i mappa.
        if (str < 64 && /(\.appiconset|src-tauri\/icons[^/]*(\/[a-z]+)?)$/.test(dirname(f))) {
          const familie = (n) => n.replace(/\d.*$/, '');
          const storst = readdirSync(dirname(fil)).filter((n) => n.endsWith('.png') && familie(n) === familie(basename(f)))
            .map((n) => join(dirname(fil), n)).sort((a, b) => readFileSync(b).readUInt32BE(16) - readFileSync(a).readUInt32BE(16))[0];
          ({ flate, form, opak } = await t.form(storst));
        }
        await t.png(lysFlis(a.motiv, boks, { flate, form }), str, fil, { h });
        if (opak) utenAlfa.push(fil);
        console.log(`${f}  (${str} px, ${form})`);
      }
      for (const [f, str, form] of a.ny ?? []) {
        await t.png(lysFlis(a.motiv, boks, { form }), str, join(R, f));
        if (form === 'firkant') utenAlfa.push(join(R, f));
        console.log(`${f}  (${str} px, ${form}, ny)`);
      }
      for (const f of a.forgrunn ?? []) {
        const { str } = await t.form(join(R, f));
        await t.png(forgrunn(a.motiv, boks), str, join(R, f));
        console.log(`${f}  (${str} px, forgrunn)`);
      }
      for (const f of a.bakgrunn ?? []) {
        const { str } = await t.form(join(R, f));
        await t.png(bakgrunn(), str, join(R, f));
        utenAlfa.push(join(R, f));
        console.log(`${f}  (${str} px, hvit bakgrunn)`);
      }
      icns.push(...(a.icns ?? []).map(([u, k]) => [join(R, u), join(R, k)]));
      ico.push(...(a.ico ?? []).map(([u, k]) => [join(R, u), join(R, k)]));
    }
  }
} finally {
  await t.lukk();
}

// Uten alfa (iOS krever det), og .icns og .ico til skrivebordet, med Pillow.
if (!prov) {
  const py = `
import json, sys
from PIL import Image
d = json.loads(sys.argv[1])
for f in d['utenAlfa']:
    Image.open(f).convert('RGB').save(f, optimize=True)
for ut, kilde in d['icns']:
    Image.open(kilde).convert('RGBA').resize((1024, 1024), Image.LANCZOS).save(ut)
for ut, kilde in d['ico']:
    Image.open(kilde).convert('RGBA').save(ut, sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (256, 256)])
`;
  execFileSync('python3', ['-c', py, JSON.stringify({ utenAlfa, icns, ico })], { stdio: 'inherit' });
  for (const [u] of [...icns, ...ico]) console.log(u.slice(R.length + 1));
}

// Lager skjold-appvelger.js (appvelgeren for web) fra malen og logoene, og kopierer den dit den brukes.
// Lager også tabellen over Skjold-appene på telefon og nettbrett (APP_LENKER under) for Expo-appene og Mac-appen.
// Kjør: node scripts/appvelger/lag-appvelger.mjs           (skriver filene)
//       node scripts/appvelger/lag-appvelger.mjs --sjekk   (feiler hvis en kopi ikke stemmer med malen)
// Kopiene: Backup, Stack, Glimt, Torden, Huske, Notat, Lab, Skriv og Media web. Logoene (logo/*.png) kopieres også til
// Expo-appene (Bilder, Musikk: assets/apper/) og Drive web (drive/web/public/logo/), så en ny logo (f.eks. fra
// torden/merke/lag-merke.mjs) kommer med overalt. Lista over tjenestene på serverne står i SKJOLD_APPER (appvelger.js/.ts).
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const her = dirname(fileURLToPath(import.meta.url));
const rot = join(her, '..', '..');
const sjekk = process.argv.includes('--sjekk');

/**
 * Skjold-appene på telefon og nettbrett: id i appvelgeren → skjemaet som åpner appen, bundle-ID (iOS) og pakkenavn
 * (Android). Nettadressen kommer fra serveren (GET /api/apps, adressene i Skjold Cloud) og brukes når appen ikke er
 * installert. En tjeneste som ikke står her (Glimt, Torden, Stack, Backup, Cloud, Konto), åpnes alltid som nettside.
 * `reserve`: andre skjemaer som også åpner tjenesten (prøves etter det første).
 * Skjemaene står også i appenes eget oppsett (app.config.ts, Info.plist / project.yml, AndroidManifest.xml).
 */
const APP_LENKER = {
  musikk: { skjema: 'skjoldklang', ios: 'no.kristo.skjold.musikk', android: 'no.kristo.skjold.musikk' },
  media: { skjema: 'skjoldmedia', ios: 'no.kristo.skjold.media.app', android: 'no.kristo.skjold.media', mac: 'no.kristo.skjold.media.mac' },
  bilder: { skjema: 'skjoldbilder', ios: 'no.kristo.skjold.bilder', android: 'no.kristo.skjold.bilder' },
  drive: { skjema: 'skjolddrive', ios: 'no.kristo.skjold.drive', android: 'no.kristo.skjold.drive' },
  kontor: {
    skjema: 'skjoldkontor', ios: 'no.kristo.skjold.kontor', android: 'no.kristo.skjold.kontor',
    reserve: ['skjolddokument', 'skjoldregneark', 'skjoldpresentasjon'],
  },
  skriv: { skjema: 'skjoldskriv', ios: 'no.kristo.skjold.skriv', android: 'no.kristo.skjold.skriv' },
  notat: { skjema: 'skjoldnotat', ios: 'no.kristo.skjold.notat', android: 'no.kristo.skjold.notat' },
  lab: { skjema: 'homelab', ios: 'no.kristo.finanshub', android: 'no.kristo.finanshub' },
  kalender: { skjema: 'kalender', ios: 'no.kristo.kalender', android: 'no.kristo.kalender' },
};
const SKJEMAER = [...new Set(Object.values(APP_LENKER).flatMap((l) => [l.skjema, ...(l.reserve ?? [])]))];

const OBS = 'Lages av scripts/appvelger/lag-appvelger.mjs (tabellen APP_LENKER). Ikke endre for hånd.';

// Web: id → [skjema, Android-pakke] (det appvelgeren trenger for å prøve appen først).
const webLenker = `{\n${Object.entries(APP_LENKER).map(([id, l]) => `  ${id}: { skjema: '${l.skjema}', android: '${l.android}' },`).join('\n')}\n}`;

const ider = ['musikk', 'media', 'bilder', 'drive', 'kontor', 'skriv', 'notat', 'glimt', 'torden', 'stack', 'backup', 'lab', 'kalender', 'huske', 'cloud', 'konto'];
const logoer = ider.map((id) => `  ${id}: 'data:image/png;base64,${readFileSync(join(her, 'logo', `${id}.png`)).toString('base64')}',`).join('\n');
const web = readFileSync(join(her, 'skjold-appvelger.mal.js'), 'utf8').replace('__LOGOER__', `{\n${logoer}\n}`).replace('__LENKER__', webLenker);
const typer = readFileSync(join(her, 'skjold-appvelger.d.ts'), 'utf8');

// Expo-appene (TypeScript uten React Native, så app.config.ts og testene kan bruke den).
const ts = `// ${OBS}
// Skjold-appene på telefon og nettbrett: skjemaet som åpner appen, bundle-ID (iOS) og pakkenavn (Android).
// Appvelgeren åpner appen når den er installert (Linking.canOpenURL), ellers nettadressen fra /api/apps.

export interface SkjoldAppLenke {
  /** Skjemaet som åpner appen (\`<skjema>://\`). */
  skjema: string;
  /** Andre skjemaer som også åpner tjenesten (prøves etter det første). */
  reserve?: string[];
  ios: string;
  android: string;
  mac?: string;
}

export const SKJOLD_APP_LENKER: Record<string, SkjoldAppLenke> = {
${Object.entries(APP_LENKER).map(([id, l]) => `  ${id}: { ${Object.entries(l).map(([k, v]) => `${k}: ${Array.isArray(v) ? `[${v.map((x) => `'${x}'`).join(', ')}]` : `'${v}'`}`).join(', ')} },`).join('\n')}
};

/** Alle skjemaene (LSApplicationQueriesSchemes på iOS og <queries> på Android, så appen får spørre om dem). */
export const SKJOLD_SKJEMAER: string[] = ${JSON.stringify(SKJEMAER).replace(/"/g, "'").replace(/,/g, ', ')};

/** Adressene som åpner appen for en tjeneste, i den rekkefølgen de prøves. Tom liste: bare nettsiden. */
export function skjoldAppAdresser(id: string): string[] {
  const l = SKJOLD_APP_LENKER[id];
  return l ? [l.skjema, ...(l.reserve ?? [])].map((s) => \`\${s}://\`) : [];
}
`;

// Mac-appen til Skjold Media (appvelgeren i toppfeltet).
const swift = `// ${OBS}
// Skjold-appene: id i appvelgeren → skjemaene som åpner appen (det første som er installert, brukes).
// Appvelgeren åpner appen når den er installert, ellers nettadressen fra /api/apps.

enum SkjoldAppLenker {
    static let skjemaer: [String: [String]] = [
${Object.entries(APP_LENKER).map(([id, l]) => `        "${id}": [${[l.skjema, ...(l.reserve ?? [])].map((s) => `"${s}"`).join(', ')}],`).join('\n')}
    ]
}
`;

const filer = new Map([[join(her, 'skjold-appvelger.js'), web]]);
const medTyper = ['media/web/src/skjold', 'skriv/apps/web/src'];
for (const mål of ['backup/public', 'stack/public', 'glimt/public', 'torden/public', 'huske/public/assets/js', 'notat/src', 'lab/public/js', ...medTyper]) {
  filer.set(join(rot, mål, 'skjold-appvelger.js'), web);
  if (medTyper.includes(mål)) filer.set(join(rot, mål, 'skjold-appvelger.d.ts'), typer);
}
for (const app of ['musikk/app/src', 'bilder/app/src', 'drive/app/src', 'kontor/app/src']) filer.set(join(rot, app, 'skjoldApper.ts'), ts);
filer.set(join(rot, 'media/apps/apple/Shared/Mac/SkjoldAppLenker.swift'), swift);
// Musikk har Xcode-prosjektet i repoet (ikke expo prebuild på iOS), så skjemaene skrives rett i Info.plist der.
const plist = join(rot, 'musikk/app/ios/SkjoldKlang/Info.plist');
if (existsSync(plist)) {
  const liste = `<key>LSApplicationQueriesSchemes</key>\n    <array>\n${SKJEMAER.map((s) => `      <string>${s}</string>\n`).join('')}    </array>`;
  filer.set(plist, readFileSync(plist, 'utf8').replace(/<key>LSApplicationQueriesSchemes<\/key>\s*<array>[\s\S]*?<\/array>/, liste));
}

// Logoene som filer: Expo-appene (require i Appvelger.tsx) og Drive web (/logo/<id>.png).
const binære = new Map();
for (const mål of ['musikk/app/assets/apper', 'bilder/app/assets/apper', 'drive/app/assets/apper', 'drive/web/public/logo']) {
  for (const id of ider) {
    // Drive har egne logoer i 128 px for de fleste; herfra kommer bare de som ikke finnes der (Torden, Huske, Konto).
    if (mål.startsWith('drive/web/') && !['torden', 'huske', 'konto'].includes(id)) continue;
    binære.set(join(rot, mål, `${id}.png`), readFileSync(join(her, 'logo', `${id}.png`)));
  }
}

const ulike = [];
for (const [fil, innhold] of binære) {
  if (!existsSync(dirname(fil))) continue;
  if (existsSync(fil) && readFileSync(fil).equals(innhold)) continue;
  if (sjekk) ulike.push(fil.slice(rot.length + 1));
  else writeFileSync(fil, innhold);
}
for (const [fil, innhold] of filer) {
  // En sparsom utsjekk (bare noen av mappene) hopper over det som ikke er der.
  if (!existsSync(dirname(fil))) continue;
  const nå = existsSync(fil) ? readFileSync(fil, 'utf8') : null;
  if (nå === innhold) continue;
  if (sjekk) ulike.push(fil.slice(rot.length + 1));
  else writeFileSync(fil, innhold);
}
if (sjekk) {
  if (ulike.length) {
    console.error(`Ikke oppdatert (kjør node scripts/appvelger/lag-appvelger.mjs):\n  ${ulike.join('\n  ')}`);
    process.exit(1);
  }
  console.log('Appvelgeren er oppdatert overalt.');
} else console.log('Laget', filer.size, 'filer og', binære.size, 'logoer');

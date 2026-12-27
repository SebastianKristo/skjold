import type { ExpoConfig } from 'expo/config';
import { AndroidConfig, withAndroidManifest, withStringsXml } from 'expo/config-plugins';
import { SKJOLD_SKJEMAER } from './src/skjoldApper.ts';
import { androidIntentFiltre, iosDokumenttyper } from './src/logikk/filtyper.ts';
import { hvaTekst, variantFor } from './src/logikk/variant.ts';

// Skjold Dokument, Skjold Regneark og Skjold Presentasjon for iPhone, iPad og Android: tre egne apper fra samme kode
// (som tre egne apper i App Store). Den samlede Skjold Kontor (alle tre i én app) er standard, og brukes også til
// web-utgaven av samme kode.
//
//   KONTOR_APP=dokument      Skjold Dokument      no.kristo.skjold.dokument      .docx .odt .doc .rtf .txt
//   KONTOR_APP=regneark      Skjold Regneark      no.kristo.skjold.regneark      .xlsx .ods .xls .csv
//   KONTOR_APP=presentasjon  Skjold Presentasjon  no.kristo.skjold.presentasjon  .pptx .odp .ppt
//   KONTOR_APP=kontor        Skjold Kontor        no.kristo.skjold.kontor        alle (standard)
//
// Redigeringen skjer i motoren på serveren (Skjold Kontor bak Skjold Drive), så appene trenger nett.
// Ikonene lages av «npm run icons» (scripts/ikoner.mjs) ut fra logoene i kontor/merke/. App-ikonene (hvit flis) lages av
// docs/produkter/logo/lag-hvite-ikoner.mjs.

// Fra miljøet, ellers fra .kontor-app (skrevet av scripts/xcode.sh). Fila trengs fordi Xcode leser dette oppsettet på
// nytt når appen bygges (expo-constants), og da er ikke miljøvariabelen fra terminalen med.
// (Appen har ikke @types/node, så det lille vi trenger fra Node, er beskrevet her.)
declare const __dirname: string;
declare const require: (id: 'node:fs') => { existsSync(p: string): boolean; readFileSync(p: string, enc: 'utf8'): string };
const fs = require('node:fs');
const MERKE = `${__dirname}/.kontor-app`;
const V = variantFor(process.env.KONTOR_APP || (fs.existsSync(MERKE) ? fs.readFileSync(MERKE, 'utf8') : ''));
const BG = '#0b0b0c';
// Bak app-ikonet på Android (adaptivt ikon): hvit, som på iPhone og iPad (docs/produkter/logo/hvit-flis.mjs).
const IKON_BG = '#ffffff';
// Apple-teamet til Skjold Lab. Kan overstyres fra miljøet i byggejobben.
const APPLE_TEAM = process.env.APPLE_TEAM_ID || '23A28PYU2U';

// Navnet under ikonet (iPhone, iPad og Android). App Store-navnet og teksten inne i appen er fortsatt det fulle navnet.
const KORT_NAVN = V.ord;

// Kort navn under ikonet på hjemskjermen (uten «Skjold» først). `name` under styrer prosjekt- og målnavnet i
// expo prebuild (xcodebuild -scheme i CI), så det står urørt. iOS: CFBundleDisplayName i infoPlist.
// Android: app_name i strings.xml (android:label), satt etter Expo sin egen verdi fra `name`.
function medKortNavn(c: ExpoConfig, kort: string): ExpoConfig {
  return withStringsXml(c, (m) => {
    m.modResults = AndroidConfig.Strings.setStringItem([{ $: { name: 'app_name', translatable: 'false' }, _: kort }], m.modResults);
    return m;
  });
}

// Appvelgeren («Skjold-tjenestene») åpner de andre Skjold-appene når de er installert (src/skjoldApper.ts). iOS må få
// spørre om skjemaene (LSApplicationQueriesSchemes under), og Android 11 og nyere må ha dem i <queries>, ellers svarer
// Linking.canOpenURL alltid nei.
function medSkjoldQueries(c: ExpoConfig): ExpoConfig {
  return withAndroidManifest(c, (m) => {
    const manifest = m.modResults.manifest as typeof m.modResults.manifest & { queries?: { intent?: unknown[] }[] };
    const queries = manifest.queries ?? [];
    const første = queries[0] ?? {};
    const finnes = JSON.stringify(første.intent ?? []);
    const nye = SKJOLD_SKJEMAER.filter((skjema) => !finnes.includes(`"${skjema}"`)).map((skjema) => ({
      action: [{ $: { 'android:name': 'android.intent.action.VIEW' } }],
      data: [{ $: { 'android:scheme': skjema } }],
    }));
    første.intent = [...(første.intent ?? []), ...nye];
    manifest.queries = [første, ...queries.slice(1)];
    return m;
  });
}

const config: ExpoConfig = {
  name: V.navn,
  slug: V.slug,
  scheme: V.skjema,
  version: '0.1.10',
  orientation: 'default',
  icon: `${V.ikoner}/icon.png`,
  userInterfaceStyle: 'automatic',
  backgroundColor: BG,
  ios: {
    bundleIdentifier: V.bundleId,
    // iOS 18+: lyst (vanlig), mørkt og tonet ikon. Mørkt og tonet lages av docs/produkter/logo/lag-ios-varianter.mjs.
    icon: { light: `${V.ikoner}/icon.png`, dark: `${V.ikoner}/icon-dark.png`, tinted: `${V.ikoner}/icon-tinted.png` },
    buildNumber: '1',
    supportsTablet: true,
    requireFullScreen: false,
    appleTeamId: APPLE_TEAM,
    infoPlist: {
      CFBundleDisplayName: KORT_NAVN,
      // De andre Skjold-appene, så appvelgeren kan åpne dem (medSkjoldQueries over).
      LSApplicationQueriesSchemes: SKJOLD_SKJEMAER,
      CFBundleDevelopmentRegion: 'nb',
      CFBundleLocalizations: ['nb'],
      // Hjemme snakker appen med Drive over vanlig http på hjemmenettet.
      NSAppTransportSecurity: { NSAllowsLocalNetworking: true },
      NSLocalNetworkUsageDescription: `${V.navn} kobler til Skjold Drive på hjemmenettet.`,
      // «Åpne i Skjold Dokument» (osv.) fra Filer, Mail og delingsarket: bare filtypene til programmet appen har
      // (systemets egne typer, se src/logikk/filtyper.ts).
      CFBundleDocumentTypes: iosDokumenttyper(V.slag),
      // Av med vilje: iOS gir appen en kopi i Inbox, som lastes opp til Drive. Redigeringen skjer i Drive-kopien,
      // ikke i originalfilen der den lå (det ville krevd at motoren kunne skrive tilbake til telefonen).
      LSSupportsOpeningDocumentsInPlace: false,
      UIFileSharingEnabled: false,
      ITSAppUsesNonExemptEncryption: false,
    },
  },
  android: {
    package: V.bundleId,
    versionCode: Number(process.env.ANDROID_VERSION_CODE ?? 1),
    // Forgrunnen (motivet) og bakgrunnen (den mørke flisen) lages av kontor/merke/lag-merke.mjs.
    adaptiveIcon: { foregroundImage: `${V.ikoner}/adaptive-icon.png`, backgroundImage: `${V.ikoner}/adaptive-bakgrunn.png`, backgroundColor: IKON_BG },
    // «Åpne med» fra filbehandlere, e-post og nettlesere, bare for filtypene til programmet.
    intentFilters: androidIntentFiltre(V.slag),
    permissions: [],
  },
  web: {
    bundler: 'metro',
    output: 'single',
    favicon: `${V.ikoner}/favicon.png`,
    name: V.navn,
    shortName: V.ord,
    description: `${V.navn}: ${hvaTekst(V)} i Skjold Drive.`,
    lang: 'nb',
    themeColor: BG,
    backgroundColor: BG,
  },
  plugins: [
    '../../sdk/android-login/withPasskey.js',
    'expo-router',
    'expo-secure-store',
    'expo-web-browser',
    ['expo-document-picker', { iCloudContainerEnvironment: 'Production' }],
    ['expo-splash-screen', { image: `${V.ikoner}/splash-icon.png`, imageWidth: 180, backgroundColor: BG, resizeMode: 'contain' }],
    // Tillat http til serveren på hjemmenettet også på Android.
    ['expo-build-properties', { android: { usesCleartextTraffic: true } }],
  ],
  // Appen leser varianten herfra (src/variant.ts).
  extra: { domeneGruppe: (process.env.APPLE_TEAM_ID || process.env.TEAM_ID || '23A28PYU2U') + '.no.kristo.skjold.installasjon', kontorApp: V.id },
  experiments: { typedRoutes: false },
};

export default medSkjoldQueries(medKortNavn(config, KORT_NAVN));

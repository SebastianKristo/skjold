import { SKJOLD_SKJEMAER } from './src/skjoldApper.ts';
import type { ExpoConfig } from 'expo/config';
import { AndroidConfig, withAndroidManifest, withStringsXml } from 'expo/config-plugins';
import { KONTOR_SKJEMAER } from './src/core/kontorApper.ts';

// Skjold Drive: appen for iPhone, iPad og Android (og en web-utgave av samme kode).
// Ikonene lages av «npm run icons» (scripts/ikoner.mjs) ut fra logoen i drive/merke/. App-ikonet (hvit flis) lages av
// docs/produkter/logo/lag-hvite-ikoner.mjs.

const BUNDLE_ID = 'no.kristo.skjold.drive';
const BG = '#0b0b0c';
// Bak app-ikonet på Android (adaptivt ikon): hvit, som på iPhone og iPad (docs/produkter/logo/hvit-flis.mjs).
const IKON_BG = '#ffffff';
// Apple-teamet til Skjold Lab. Kan overstyres fra miljøet i byggejobben.
const APPLE_TEAM = process.env.APPLE_TEAM_ID || '23A28PYU2U';

const PHOTOS = 'Skjold Drive leser bildene og videoene du velger, for å laste dem opp til din egen server.';
const PHOTOS_ADD = 'Skjold Drive lagrer bilder og videoer du laster ned fra Drive i bildebiblioteket ditt.';
const CAMERA = 'Skjold Drive bruker kameraet når du vil ta et bilde eller en video og laste det rett opp.';

// Navnet under ikonet (iPhone, iPad og Android). App Store-navnet og teksten inne i appen er fortsatt det fulle navnet.
const KORT_NAVN = 'Drive';

// Kort navn under ikonet på hjemskjermen (uten «Skjold» først). `name` under styrer prosjekt- og målnavnet i
// expo prebuild (xcodebuild -scheme i CI), så det står urørt. iOS: CFBundleDisplayName i infoPlist.
// Android: app_name i strings.xml (android:label), satt etter Expo sin egen verdi fra `name`.
function medKortNavn(c: ExpoConfig, kort: string): ExpoConfig {
  return withStringsXml(c, (m) => {
    m.modResults = AndroidConfig.Strings.setStringItem([{ $: { name: 'app_name', translatable: 'false' }, _: kort }], m.modResults);
    return m;
  });
}

// Android 11 og nyere: Drive må si fra hvilke apper den vil se etter, ellers svarer canOpenURL alltid nei.
// Kontor-appene og tjenestene i appvelgeren legges i <queries> i manifestet.
function medKontorQueries(c: ExpoConfig): ExpoConfig {
  return withAndroidManifest(c, (m) => {
    const manifest = m.modResults.manifest as typeof m.modResults.manifest & { queries?: { intent?: unknown[] }[] };
    const intents = [...new Set([...KONTOR_SKJEMAER, ...SKJOLD_SKJEMAER])].map((skjema) => ({
      action: [{ $: { 'android:name': 'android.intent.action.VIEW' } }],
      data: [{ $: { 'android:scheme': skjema } }],
    }));
    const queries = manifest.queries ?? [];
    const første = queries[0] ?? {};
    const finnes = new Set(JSON.stringify(første.intent ?? []).match(/skjold[a-z]+/g) ?? []);
    første.intent = [...(første.intent ?? []), ...intents.filter((i) => !finnes.has(i.data[0]!.$['android:scheme']))];
    manifest.queries = [første, ...queries.slice(1)];
    return m;
  });
}

const config: ExpoConfig = {
  name: 'Skjold Drive',
  slug: 'skjold-drive',
  scheme: 'skjolddrive',
  version: '0.1.14',
  orientation: 'default',
  icon: './assets/icon.png',
  userInterfaceStyle: 'automatic',
  backgroundColor: BG,
  ios: {
    bundleIdentifier: BUNDLE_ID,
    entitlements: { 'com.apple.security.application-groups': ['group.no.kristo.skjold.drive.widgets'] },
    // iOS 18+: lyst (vanlig), mørkt og tonet ikon. Mørkt og tonet lages av docs/produkter/logo/lag-ios-varianter.mjs.
    icon: { light: './assets/icon.png', dark: './assets/icon-dark.png', tinted: './assets/icon-tinted.png' },
    buildNumber: '1',
    supportsTablet: true,
    requireFullScreen: false,
    appleTeamId: APPLE_TEAM,
    infoPlist: {
      CFBundleDisplayName: KORT_NAVN,
      // Hjemme snakker appen med serveren over vanlig http på hjemmenettet.
      NSAppTransportSecurity: { NSAllowsLocalNetworking: true, NSAllowsArbitraryLoadsForMedia: true },
      NSLocalNetworkUsageDescription: 'Skjold Drive kobler til serveren din på hjemmenettet.',
      NSPhotoLibraryUsageDescription: PHOTOS,
      NSPhotoLibraryAddUsageDescription: PHOTOS_ADD,
      NSCameraUsageDescription: CAMERA,
      NSMicrophoneUsageDescription: 'Skjold Drive bruker mikrofonen når du filmer en video for å laste den opp.',
      // Filene appen har offline, kan ses i Filer-appen under «På min iPhone/iPad».
      UIFileSharingEnabled: false,
      LSSupportsOpeningDocumentsInPlace: false,
      ITSAppUsesNonExemptEncryption: false,
      // «Åpne Office-filer i Skjold-appene»: Drive spør om Skjold Dokument, Regneark, Presentasjon eller Kontor er
      // installert (canOpenURL) før filen åpnes der i stedet for i nettleseren.
      LSApplicationQueriesSchemes: KONTOR_SKJEMAER,
    },
  },
  android: {
    package: BUNDLE_ID,
    // Tastaturet skal krympe vinduet, ikke dekke feltene (oppsett og innlogging).
    softwareKeyboardLayoutMode: 'resize',
    versionCode: Number(process.env.ANDROID_VERSION_CODE ?? 1),
    adaptiveIcon: { foregroundImage: './assets/adaptive-icon.png', backgroundImage: './assets/adaptive-bakgrunn.png', backgroundColor: IKON_BG },
    permissions: ['android.permission.CAMERA', 'android.permission.RECORD_AUDIO', 'android.permission.READ_MEDIA_IMAGES', 'android.permission.READ_MEDIA_VIDEO', 'android.permission.READ_MEDIA_VISUAL_USER_SELECTED'],
  },
  web: {
    bundler: 'metro',
    output: 'single',
    favicon: './assets/favicon.png',
    name: 'Skjold Drive',
    shortName: 'Drive',
    lang: 'nb',
    themeColor: BG,
    backgroundColor: BG,
  },
  extra: { domeneGruppe: (process.env.APPLE_TEAM_ID || process.env.TEAM_ID || '23A28PYU2U') + '.no.kristo.skjold.installasjon',},
  plugins: [
    './widgets/plugin.js',
    '../../sdk/android-login/withPasskey.js',
    'expo-router',
    // Face ID låser opp låste mapper (passordet ligger i nøkkelringen, bak Face ID).
    ['expo-secure-store', { faceIDPermission: 'Skjold Drive bruker Face ID til å låse opp låste mapper.' }],
    'expo-web-browser',
    'expo-sharing',
    ['expo-image-picker', { photosPermission: PHOTOS, cameraPermission: CAMERA, microphonePermission: 'Skjold Drive bruker mikrofonen når du filmer en video for å laste den opp.' }],
    ['expo-document-picker', { iCloudContainerEnvironment: 'Production' }],
    ['expo-video', { supportsBackgroundPlayback: false, supportsPictureInPicture: true }],
    ['expo-audio', { microphonePermission: false }],
    ['expo-splash-screen', { image: './assets/splash-icon.png', imageWidth: 180, backgroundColor: BG, resizeMode: 'contain' }],
    // Tillat http til serveren på hjemmenettet også på Android.
    ['expo-build-properties', { android: { usesCleartextTraffic: true } }],
  ],
  experiments: { typedRoutes: false },
};

export default medKontorQueries(medKortNavn(config, KORT_NAVN));

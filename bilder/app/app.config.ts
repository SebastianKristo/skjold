import type { ExpoConfig } from 'expo/config';
import { AndroidConfig, withAndroidManifest, withStringsXml } from 'expo/config-plugins';
import { SKJOLD_SKJEMAER } from './src/skjoldApper.ts';

// Skjold Bilder: appen for iPhone, iPad og Android, og web-appen som serveren leverer fra WEB_DIR.
// App-ikonet (hvit flis) lages av docs/produkter/logo/lag-hvite-ikoner.mjs; splash og favicon av «npm run icons»
// (scripts/lag-ikoner.mjs). Mørk og tonet utgave for iOS: docs/produkter/logo/lag-ios-varianter.mjs.

const BUNDLE_ID = 'no.kristo.skjold.bilder';
const BG = '#1d1d1e';
// Bak app-ikonet på Android (adaptivt ikon): hvit, som på iPhone og iPad (docs/produkter/logo/hvit-flis.mjs).
const IKON_BG = '#ffffff';

// Google Maps-nøkkelen til Android (og eventuelt iOS) kommer fra miljøet i byggejobben, aldri fra koden.
// Uten nøkkel bruker iOS Apple Maps. Android bruker da OpenStreetMap (Google Maps krasjer appen uten nøkkel), se src/kart.ts.
const MAPS_ANDROID = process.env.GOOGLE_MAPS_ANDROID_API_KEY;

const PHOTOS = 'Skjold Bilder viser bilder og videoer på denne enheten. Velger du backup, lastes de valgte albumene opp til din egen server.';
const PHOTOS_ADD = 'Skjold Bilder lagrer bilder og videoer du laster ned fra serveren i bildebiblioteket ditt.';
const LOCATION = 'Skjold Bilder viser hvor du er på kartet over bildene dine. Posisjonen lagres ikke i bildebiblioteket.';

// Navnet under ikonet (iPhone, iPad og Android). App Store-navnet og teksten inne i appen er fortsatt det fulle navnet.
const KORT_NAVN = 'Bilder';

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
  name: 'Skjold Bilder',
  slug: 'skjold-bilder',
  scheme: 'skjoldbilder',
  version: '0.2.44',
  orientation: 'default',
  icon: './assets/icon.png',
  userInterfaceStyle: 'automatic',
  backgroundColor: BG,
  ios: {
    bundleIdentifier: BUNDLE_ID,
    // iOS 18+: lyst (vanlig), mørkt og tonet ikon. Mørkt og tonet lages av docs/produkter/logo/lag-ios-varianter.mjs.
    icon: { light: './assets/icon.png', dark: './assets/icon-dark.png', tinted: './assets/icon-tinted.png' },
    buildNumber: '1',
    supportsTablet: true,
    requireFullScreen: false,
    appleTeamId: process.env.APPLE_TEAM_ID,
    infoPlist: {
      CADisableMinimumFrameDurationOnPhone: true,
      CFBundleDisplayName: KORT_NAVN,
      // De andre Skjold-appene, så appvelgeren kan åpne dem (medSkjoldQueries over).
      LSApplicationQueriesSchemes: SKJOLD_SKJEMAER,
      // Appen er på norsk. Da bruker også systemets egne deler norsk, f.eks. Søk-fanen (role="search") i fanelinja.
      CFBundleDevelopmentRegion: 'nb',
      CFBundleLocalizations: ['nb'],
      // Hjemme snakker appen med serveren over vanlig http på hjemmenettet.
      NSAppTransportSecurity: { NSAllowsLocalNetworking: true, NSAllowsArbitraryLoadsForMedia: true },
      NSLocalNetworkUsageDescription: 'Skjold Bilder kobler til bildeserveren din på hjemmenettet.',
      NSPhotoLibraryUsageDescription: PHOTOS,
      NSPhotoLibraryAddUsageDescription: PHOTOS_ADD,
      NSLocationWhenInUseUsageDescription: LOCATION,
      ITSAppUsesNonExemptEncryption: false,
      // Bakgrunnsopplasting: iOS bestemmer selv når den får kjøre (se Backup i appen).
      UIBackgroundModes: ['fetch', 'processing'],
    },
  },
  android: {
    package: BUNDLE_ID,
    // Tastaturet skal krympe vinduet, ikke dekke feltene (oppsett og innlogging).
    softwareKeyboardLayoutMode: 'resize',
    versionCode: Number(process.env.ANDROID_VERSION_CODE ?? 1),
    adaptiveIcon: { foregroundImage: './assets/adaptive-icon.png', backgroundColor: IKON_BG },
    permissions: [
      'android.permission.READ_MEDIA_IMAGES',
      'android.permission.READ_MEDIA_VIDEO',
      'android.permission.READ_MEDIA_VISUAL_USER_SELECTED',
      'android.permission.ACCESS_MEDIA_LOCATION',
      'android.permission.POST_NOTIFICATIONS',
      'android.permission.ACCESS_COARSE_LOCATION',
      'android.permission.ACCESS_FINE_LOCATION',
    ],
  },
  web: {
    bundler: 'metro',
    output: 'single',
    favicon: './assets/favicon.png',
    name: 'Skjold Bilder',
    shortName: 'Bilder',
    lang: 'nb',
    themeColor: BG,
    backgroundColor: BG,
  },
  plugins: [
    ...(process.env.BILDER_WEB_BUILD === '1' ? [] : ['../../sdk/android-login/withPasskey.js']),
    './scripts/medWifiBackup.js',
    './scripts/medWidget.js',
    'expo-router',
    ['expo-location', {
      locationWhenInUsePermission: LOCATION, locationAlwaysAndWhenInUsePermission: false,
      locationAlwaysPermission: false, locationFullAccuracyPermission: false, motionUsagePermission: false,
    }],
    'expo-secure-store',
    'expo-web-browser',
    'expo-sharing',
    'expo-background-task',
    // «Krev Face ID/PIN for å åpne» på avlukkede mapper.
    ['expo-local-authentication', { faceIDPermission: 'Skjold Bilder bruker Face ID for å åpne låste mapper.' }],
    [
      'expo-media-library',
      { photosPermission: PHOTOS, savePhotosPermission: PHOTOS_ADD, isAccessMediaLocationEnabled: true, granularPermissions: ['photo', 'video'] },
    ],
    ['expo-notifications', { color: '#e0705a', defaultChannel: 'backup' }],
    ['expo-video', { supportsBackgroundPlayback: false, supportsPictureInPicture: true }],
    ['react-native-maps', MAPS_ANDROID ? { androidGoogleMapsApiKey: MAPS_ANDROID } : {}],
    ['expo-splash-screen', { backgroundColor: '#ffffff', dark: { backgroundColor: '#0C0C0E' } }],
    // Tillat http til serveren på hjemmenettet også på Android.
    // R8 (krymping i release) fjernet konstruktøren WorkManager henter med refleksjon (Room: WorkDatabase_Impl), og
    // appen krasjet ved oppstart på Android (bakgrunnsbackupen bruker expo-background-task → WorkManager).
    ['expo-build-properties', {
      android: {
        usesCleartextTraffic: true,
        extraProguardRules: [
          '-keep class androidx.work.impl.WorkDatabase_Impl { <init>(...); }',
          '-keep class * extends androidx.room.RoomDatabase { <init>(...); }',
          '-keep class androidx.work.** { *; }',
          '-keep class expo.modules.backgroundtask.** { *; }',
          '-keep class expo.modules.taskManager.** { *; }',
        ].join('\n'),
      },
    }],
  ],
  experiments: { typedRoutes: false },
  // Leses av src/kart.ts: uten nøkkelen tegnes ingen Google-kart på Android (det ville krasjet appen).
  extra: { domeneGruppe: (process.env.APPLE_TEAM_ID || process.env.TEAM_ID || '23A28PYU2U') + '.no.kristo.skjold.installasjon', androidKart: Boolean(MAPS_ANDROID) },
};

export default medSkjoldQueries(medKortNavn(config, KORT_NAVN));

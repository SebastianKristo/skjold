import type { ExpoConfig } from 'expo/config';
import { AndroidConfig, withAndroidManifest, withStringsXml } from 'expo/config-plugins';
import { SKJOLD_SKJEMAER } from './src/skjoldApper.ts';
// Lages av «npm run icons» ut fra src/logos.ts. Ikonbildene (hvit flis) lages av docs/produkter/logo/lag-hvite-ikoner.mjs.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const ICONS: { id: string; native: string; isDefault: boolean }[] = require('./assets/icons/manifest.json');

// Bundle-ID (iOS) og pakkenavn (Android). Byttet fra no.kristo.skjoldklang 30.11.2026, da appen ble laget på nytt
// som «Skjold Musikk» i App Store Connect. Skjemaet skjoldklang:// er det samme (innlogging, QR og widgets).
const BUNDLE_ID = 'no.kristo.skjold.musikk';
const BG = '#111111';
// Bak app-ikonet på Android (adaptivt ikon): hvit, som på iPhone og iPad (docs/produkter/logo/hvit-flis.mjs).
const IKON_BG = '#ffffff';

// Navnet under ikonet (iPhone, iPad og Android). App Store-navnet og teksten inne i appen er fortsatt det fulle navnet.
const KORT_NAVN = 'Musikk';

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
  name: 'Skjold Musikk',
  slug: 'skjold-klang',
  scheme: 'skjoldklang',
  version: '0.3.94',
  extra: { domeneGruppe: (process.env.APPLE_TEAM_ID || process.env.TEAM_ID || '23A28PYU2U') + '.no.kristo.skjold.installasjon', musikkFcm: !!process.env.MUSIKK_GOOGLE_SERVICES_FILE },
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
    associatedDomains: process.env.SKJOLD_QR_HOST ? ['applinks:' + process.env.SKJOLD_QR_HOST] : [],
    entitlements: { 'aps-environment': 'production', 'com.apple.developer.networking.HotspotConfiguration': true, 'com.apple.developer.networking.multicast': true },
    requireFullScreen: false,
    appleTeamId: process.env.APPLE_TEAM_ID,
    infoPlist: {
      NSBluetoothAlwaysUsageDescription: 'Skjold Musikk finner Skjold-enheter i nærheten for Wi-Fi-oppsett og søker etter Chromecast- og Cast-enheter.',
      // Hjemme snakker appen med serveren over vanlig http på LAN (f.eks. 192.168.1.x).
      NSAppTransportSecurity: { NSAllowsLocalNetworking: true, NSAllowsArbitraryLoadsForMedia: true },
      NSLocalNetworkUsageDescription: 'Skjold Musikk finner musikkserveren din, Skjold-enhetene, UPnP-radioer og Lyrion-spillerne på nettet du er på, så du kan spille på dem.',
      // Skjold-enhetene (_kipultamp._tcp, port 8765) og Lyrion (_slimhttp._tcp) på nettet telefonen er på (modules/klang-lan).
      // Chromecast-tjenestene legges til av react-native-google-cast.
      NSBonjourServices: ['_kipultamp._tcp', '_slimhttp._tcp', '_http._tcp'],
      ITSAppUsesNonExemptEncryption: false,
      CFBundleDisplayName: KORT_NAVN,
      // De andre Skjold-appene, så appvelgeren kan åpne dem (medSkjoldQueries over).
      LSApplicationQueriesSchemes: SKJOLD_SKJEMAER,
    },
  },
  android: {
    package: BUNDLE_ID,
    intentFilters: process.env.SKJOLD_QR_HOST ? [{ action: 'VIEW', autoVerify: true, category: ['BROWSABLE', 'DEFAULT'],
      data: [{ scheme: 'https', host: process.env.SKJOLD_QR_HOST, path: '/inn/qr' }] }] : [],
    ...(process.env.MUSIKK_GOOGLE_SERVICES_FILE ? { googleServicesFile: process.env.MUSIKK_GOOGLE_SERVICES_FILE } : {}),
    // GitHub Actions setter et stigende nummer per bygg, så nye APK-er kan installeres over de gamle.
    versionCode: Number(process.env.ANDROID_VERSION_CODE ?? 1),
    adaptiveIcon: { foregroundImage: './assets/adaptive-icon.png', backgroundColor: IKON_BG },
    // Tastaturet krymper vinduet, så oppsett- og innloggingssiden kan rulles opp over det (login.tsx regner med begge deler).
    softwareKeyboardLayoutMode: 'resize',
    // Appen kan installere sine egne oppdateringer (Innstillinger → Appen → Oppdatering).
    permissions: ['android.permission.WAKE_LOCK', 'android.permission.REQUEST_INSTALL_PACKAGES'],
  },
  web: {
    bundler: 'metro',
    output: 'single',
    favicon: './assets/favicon.png',
    name: 'Skjold Musikk',
    themeColor: BG,
    backgroundColor: BG,
  },
  plugins: [
    ...(process.env.MUSIKK_WEB_BUILD === '1' ? [] : ['../../sdk/android-login/withPasskey.js']),
    './scripts/withAndroidPlaylist.cjs',
    'expo-router',
    'expo-notifications',
    'expo-background-task',
    // Android- og Samsung-widgetene (Hjem-skjermen): «Spilles nå» og «Hør på nytt».
    ['react-native-android-widget', {
      widgets: [
        { name: 'NowPlaying', label: 'Spilles nå', description: 'Det som spilles i Skjold Musikk', minWidth: '250dp', minHeight: '110dp', targetCellWidth: 4, targetCellHeight: 2, previewImage: './assets/widget-preview.png', updatePeriodMillis: 1800000, resizeMode: 'horizontal|vertical' },
        ...[
          ['Recent', 'Hør på nytt · Google', 4, 4, 'Musikk med snarveier til nylig spilte album'],
          ['SamsungRecent', 'Hør på nytt · Samsung', 4, 5, 'Høyere musikkort med en rolig, mørk bakgrunn'],
          ['Podcast', 'Podkast · Google', 2, 2, 'Spill en ny episode eller fortsett der du slapp'],
          ['SamsungPodcast', 'Podkast · Samsung', 2, 3, 'Et luftig podkastkort med spilletid'],
        ].map(([name, label, targetCellWidth, targetCellHeight, description]) => ({
          name, label, description, targetCellWidth, targetCellHeight, minWidth: '110dp', minHeight: '130dp',
          previewImage: `./assets/widgets/${name}.png`, updatePeriodMillis: 1800000, resizeMode: 'horizontal|vertical',
        })),
      ],
    }],
    // Chromecast i Android-appen (Standard Media Receiver: ingen egen mottaker-app trengs). Låst til 22.1.0:
    // 23.x er bygget med en nyere Kotlin enn React Native bruker.
    ['react-native-google-cast', { receiverAppId: 'CC1AD845', expandedController: false, androidPlayServicesCastFrameworkVersion: '22.1.0' }],
    'expo-secure-store',
    ['expo-camera', { cameraPermission: 'Skjold Musikk bruker kameraet til å skanne QR-koden på Skjold-enheten.', recordAudioAndroid: false, barcodeScannerEnabled: true }],
    ['expo-image-picker', { photosPermission: 'Klang bruker et bilde du velger som profilbilde.', cameraPermission: 'Skjold Musikk bruker kameraet til å skanne QR-koden på Skjold-enheten.', microphonePermission: false }],
    ['expo-audio', { microphonePermission: 'Skjold Musikk bruker mikrofonen når du søker med stemmen eller måler rom og høyttalere.', recordAudioAndroid: true, enableBackgroundPlayback: true }],
    // Søk med stemmen (mikrofonen i søkefeltet): systemets egen talegjenkjenning.
    ['expo-speech-recognition', { microphonePermission: 'Skjold Musikk bruker mikrofonen når du søker med stemmen eller måler rom og høyttalere.', speechRecognitionPermission: 'Skjold Musikk gjør om det du sier til søketekst.', androidSpeechServicePackages: ['com.google.android.googlequicksearchbox', 'com.google.android.tts'] }],
    ['expo-splash-screen', {
      backgroundColor: '#FFFFFF', dark: { backgroundColor: '#0C0C0E' },
      android: { imageWidth: 88, image: './assets/musikk-start.png', dark: { image: './assets/musikk-start.png' } },
    }],
    // Tillat http til serveren på hjemmenettet også på Android.
    ['expo-build-properties', { android: { usesCleartextTraffic: true } }],
    [
      'expo-alternate-app-icons',
      ICONS.filter((l) => !l.isDefault).map((l) => ({
        name: l.native,
        ios: `./assets/icons/${l.id}.png`,
        android: { foregroundImage: `./assets/icons/${l.id}-fg.png`, backgroundColor: IKON_BG },
      })),
    ],
  ],
  experiments: { typedRoutes: false },
};

export default medSkjoldQueries(medKortNavn(config, KORT_NAVN));

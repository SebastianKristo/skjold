import type { ExpoConfig } from 'expo/config';
import { androidIntentFiltre, iosDokumenttyper } from './src/logikk/filtyper.ts';

// Skjold Kontor: Dokument, Regneark og Presentasjon for iPhone, iPad og Android (og en web-utgave av samme kode).
// Redigeringen skjer i motoren på serveren (Skjold Kontor bak Skjold Drive), så appen trenger nett.
// Ikonene lages av «npm run icons» (scripts/ikoner.mjs) ut fra logoen i kontor/merke/.

const BUNDLE_ID = 'no.kristo.skjold.kontor';
const BG = '#0b0b0c';
// Apple-teamet til Skjold Lab. Kan overstyres fra miljøet i byggejobben.
const APPLE_TEAM = process.env.APPLE_TEAM_ID || '23A28PYU2U';

const config: ExpoConfig = {
  name: 'Skjold Kontor',
  slug: 'skjold-kontor',
  scheme: 'skjoldkontor',
  version: '0.1.0',
  orientation: 'default',
  icon: './assets/icon.png',
  userInterfaceStyle: 'automatic',
  backgroundColor: BG,
  ios: {
    bundleIdentifier: BUNDLE_ID,
    buildNumber: '1',
    supportsTablet: true,
    requireFullScreen: false,
    appleTeamId: APPLE_TEAM,
    infoPlist: {
      CFBundleDisplayName: 'Skjold Kontor',
      CFBundleDevelopmentRegion: 'nb',
      CFBundleLocalizations: ['nb'],
      // Hjemme snakker appen med Drive over vanlig http på hjemmenettet.
      NSAppTransportSecurity: { NSAllowsLocalNetworking: true },
      NSLocalNetworkUsageDescription: 'Skjold Kontor kobler til Skjold Drive på hjemmenettet.',
      // «Åpne i Skjold Kontor» fra Filer, Mail og delingsarket: .docx, .xlsx, .pptx, .odt, .ods, .odp, .doc, .xls,
      // .ppt, .rtf og .csv (systemets egne typer, se src/logikk/filtyper.ts).
      CFBundleDocumentTypes: iosDokumenttyper(),
      // Av med vilje: iOS gir appen en kopi i Inbox, som lastes opp til Drive. Redigeringen skjer i Drive-kopien,
      // ikke i originalfilen der den lå (det ville krevd at motoren kunne skrive tilbake til telefonen).
      LSSupportsOpeningDocumentsInPlace: false,
      UIFileSharingEnabled: false,
      ITSAppUsesNonExemptEncryption: false,
    },
  },
  android: {
    package: BUNDLE_ID,
    versionCode: Number(process.env.ANDROID_VERSION_CODE ?? 1),
    adaptiveIcon: { foregroundImage: './assets/adaptive-icon.png', backgroundColor: BG },
    // «Åpne med Skjold Kontor» fra filbehandlere, e-post og nettlesere.
    intentFilters: androidIntentFiltre(),
    permissions: [],
  },
  web: {
    bundler: 'metro',
    output: 'single',
    favicon: './assets/favicon.png',
    name: 'Skjold Kontor',
    shortName: 'Kontor',
    lang: 'nb',
    themeColor: BG,
    backgroundColor: BG,
  },
  plugins: [
    'expo-router',
    'expo-secure-store',
    'expo-web-browser',
    ['expo-document-picker', { iCloudContainerEnvironment: 'Production' }],
    ['expo-splash-screen', { image: './assets/splash-icon.png', imageWidth: 180, backgroundColor: BG, resizeMode: 'contain' }],
    // Tillat http til serveren på hjemmenettet også på Android.
    ['expo-build-properties', { android: { usesCleartextTraffic: true } }],
  ],
  experiments: { typedRoutes: false },
};

export default config;

import Constants from 'expo-constants';
import { Platform } from 'react-native';

// Kan appen vise kart (react-native-maps)?
// iOS bruker Apple Maps og trenger ingen nøkkel. Android bruker Google Maps, og Google Maps-SDK-en krasjer hele appen
// («API key not found») i det øyeblikket et kart tegnes uten nøkkelen GOOGLE_MAPS_ANDROID_API_KEY i AndroidManifest.
// app.config.ts sier fra i `extra.androidKart` om nøkkelen var med i bygget. Uten den viser vi en reserve i stedet.
const extra = (Constants.expoConfig?.extra ?? {}) as { androidKart?: boolean };

export const kartTilgjengelig = Platform.OS !== 'android' || extra.androidKart === true;

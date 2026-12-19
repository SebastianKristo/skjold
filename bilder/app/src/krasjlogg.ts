import { Alert, Platform } from 'react-native';
import Constants from 'expo-constants';
import { krasjTekst, lagKrasj, lesKrasj, type Krasj } from './krasjloggLogikk';

// Krasjloggen: den siste feilen lagres på enheten, så den kan vises neste gang appen åpnes og sendes til oss.
// - Feil under tegning fanges av feilgrensene (components/Feilgrense.tsx og ErrorBoundary i app/_layout.tsx).
// - Feil utenfor tegningen (et trykk, en tidtaker) går til den globale feilbehandleren. I et ferdig bygg lukker
//   React Native da appen. Her lagres feilen først, og appen viser en melding i stedet for å lukke seg.
// Lagres med en gang (synkront), så det står der selv om appen stopper rett etter.

const NOKKEL = 'bilder-siste-feil';
const versjon = () => Constants.expoConfig?.version ?? '?';

function fil() {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { File, Paths } = require('expo-file-system') as typeof import('expo-file-system');
  return new File(Paths.document, `${NOKKEL}.json`);
}

function skriv(k: Krasj | null) {
  try {
    if (Platform.OS === 'web') {
      if (k) globalThis.localStorage?.setItem(NOKKEL, JSON.stringify(k));
      else globalThis.localStorage?.removeItem(NOKKEL);
      return;
    }
    const f = fil();
    if (!k) { if (f.exists) f.delete(); return; }
    if (!f.exists) f.create();
    f.writeSync(JSON.stringify(k));
  } catch { /* loggen må aldri selv gi en feil */ }
}

/** Lagre en feil (fra en feilgrense eller den globale behandleren). Gir oppføringen tilbake. */
export function loggFeil(feil: unknown, hvor: string): Krasj {
  const k = lagKrasj(feil, hvor, versjon(), Platform.OS);
  skriv(k);
  return k;
}

/** Den siste lagrede feilen, eller null. */
export function sisteFeil(): Krasj | null {
  try {
    if (Platform.OS === 'web') {
      const v = globalThis.localStorage?.getItem(NOKKEL);
      return v ? lesKrasj(JSON.parse(v)) : null;
    }
    const f = fil();
    return f.exists ? lesKrasj(JSON.parse(f.textSync())) : null;
  } catch {
    return null;
  }
}

export function glemFeil() { skriv(null); }

type Behandler = (feil: unknown, fatal?: boolean) => void;
type FeilUtils = { getGlobalHandler: () => Behandler; setGlobalHandler: (h: Behandler) => void };
let installert = false;
let viser = false;

/**
 * Den globale feilbehandleren. I utvikling: som før (rød skjerm), men feilen lagres. I et ferdig bygg: en
 * feil som ellers ville lukket appen, lagres og vises som en melding, og appen fortsetter.
 */
export function installerKrasjlogg() {
  const eu = (globalThis as { ErrorUtils?: FeilUtils }).ErrorUtils;
  if (installert || !eu || Platform.OS === 'web') return;
  installert = true;
  const forrige = eu.getGlobalHandler();
  eu.setGlobalHandler((feil, fatal) => {
    const k = loggFeil(feil, fatal ? 'global' : 'global, ikke fatal');
    if (__DEV__ || !fatal) { forrige(feil, fatal); return; }
    if (viser) return;
    viser = true;
    try {
      Alert.alert('Noe gikk galt', `Skjold Bilder møtte en feil, men fortsetter. Skjer det igjen, send oss teksten under (Innstillinger → Om → Siste feil).\n\n${k.navn}: ${k.melding}`, [{ text: 'OK', onPress: () => { viser = false; } }], { cancelable: true, onDismiss: () => { viser = false; } });
    } catch {
      viser = false;
      forrige(feil, fatal);
    }
  });
}

export { krasjTekst };

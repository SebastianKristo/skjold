// Skjold Huske · lagring av Skjold-domenet. Én verdi, i lageret Skjold-appene på enheten deler.
// iPhone, iPad og Mac: delt nøkkelring (gruppen i app.json, extra.domeneGruppe). Web: per nettleser.
// Android: den delte innloggingsmodulen eier lageret og spør i sin egen dialog. Den kan ikke leses uten at
// dialogen kan komme, så Huske husker sist kjente domene selv og spør modulen når brukeren går videre.
import Constants from 'expo-constants'
import * as SecureStore from 'expo-secure-store'
import { NativeModules, Platform } from 'react-native'
import { NOKKEL, tolkDomene } from './domene'
import { skjoldCloud } from './innloggingPlassholder'

const web = Platform.OS === 'web'
const android = Platform.OS === 'android'
/** Android har ikke skrivefelt i appen for domenet; den delte modulen spør. */
export const domeneViaModul = android
const valg = {
  ...(!android && !web && { accessGroup: Constants.expoConfig?.extra?.domeneGruppe }),
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
}
const les = async () => (web ? globalThis.localStorage?.getItem(NOKKEL) ?? null : SecureStore.getItemAsync(NOKKEL, valg))
const skriv = async (v: string) => {
  if (web) globalThis.localStorage?.setItem(NOKKEL, v)
  else await SecureStore.setItemAsync(NOKKEL, v, valg)
}
type Svar = { domene: string } | { feil: 'ugyldig-adresse' | 'lagring-feilet' | 'avbrutt' }

/** Lagret Skjold-domene, eller null. */
export async function lesDomene(): Promise<string | null> {
  try {
    return tolkDomene(await les())
  } catch {
    return null
  }
}

/** F5: lagrer domenet brukeren skrev i appens felt. */
export async function lagreDomene(input: string): Promise<Svar> {
  const domene = tolkDomene(input)
  if (!domene) return { feil: 'ugyldig-adresse' }
  try {
    await skriv(domene)
    return { domene }
  } catch {
    return { feil: 'lagring-feilet' }
  }
}

/** F5 på Android: henter domenet fra den delte modulen. Den spør selv når det mangler eller skal endres. */
export async function hentFraModul(endre: boolean): Promise<Svar> {
  try {
    const svar = await NativeModules.SkjoldPasskey.domene(endre)
    if (svar == null) return { feil: 'avbrutt' }
    const domene = tolkDomene(svar)
    if (!domene) return { feil: 'ugyldig-adresse' }
    await skriv(domene).catch(() => {})
    return { domene }
  } catch {
    return { feil: 'lagring-feilet' }
  }
}

/** Adressen til Skjold Cloud for det lagrede domenet. Kaster «Mangler domene» når brukeren ikke har oppgitt noe. */
export async function skjoldAdresse() {
  const domene = await lesDomene()
  if (!domene) throw Error('Mangler domene')
  return skjoldCloud(domene)
}

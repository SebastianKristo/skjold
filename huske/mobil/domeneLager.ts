// Skjold Huske · lagring av Skjold-domenet. Kontrakt: SKJOLD-DOMENE-23.
// Domenet ligger to steder: i appen, og i lageret Skjold-appene på enheten deler. Bare domenet deles.
// Det delte lageret er nøkkelringgruppen på iPhone, iPad og Mac (extra.domeneGruppe i app.json) og innloggingsmodulen på Android.
// På nett finnes bare nettleserens eget lager. Feil i det delte lageret vises aldri; da brukes appens domene.
import Constants from 'expo-constants'
import * as SecureStore from 'expo-secure-store'
import { NativeModules, Platform } from 'react-native'
import { NOKKEL, tolkDomene } from './domene'
import { skjoldCloud } from './innloggingPlassholder'

const web = Platform.OS === 'web'
const android = Platform.OS === 'android'
/** Så lenge venter appen på det delte lageret. Etterpå regnes det som ukjent. */
export const DELT_MS = 2000
/** På iPhone har NOKKEL alltid vært den delte oppføringen, så appens egen kopi har sitt eget navn. */
const EGEN = android || web ? NOKKEL : 'huske.domene'
const sikker = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY }
const gruppe = { ...sikker, accessGroup: Constants.expoConfig?.extra?.domeneGruppe }

const lesEget = async () => (web ? globalThis.localStorage?.getItem(EGEN) ?? null : SecureStore.getItemAsync(EGEN, sikker))
const skrivEget = async (v: string) => {
  if (web) globalThis.localStorage?.setItem(EGEN, v)
  else await SecureStore.setItemAsync(EGEN, v, sikker)
}

/** Kaster når svaret uteblir, så «vet ikke» aldri forveksles med «tomt». */
function innen<T>(arbeid: Promise<T>): Promise<T> {
  return new Promise((ferdig, feil) => {
    const klokke = setTimeout(() => feil(Error('Ingen svar')), DELT_MS)
    arbeid.then(ferdig, feil).finally(() => clearTimeout(klokke))
  })
}
const lesDelt = async (): Promise<unknown> => innen(android ? NativeModules.SkjoldPasskey.lesDomene() : SecureStore.getItemAsync(NOKKEL, gruppe))
const skrivDelt = async (v: string) => {
  if (web) return
  if (!android) await innen(SecureStore.setItemAsync(NOKKEL, v, gruppe))
  else if (!(await innen(NativeModules.SkjoldPasskey.lagreDomene(v)))) throw Error('Ikke delt')
}

/** For et domene appen hadde fra før. På Android overstyrer det aldri noe brukeren har skrevet i en annen app. */
const leggInnDelt = async (v: string) => {
  const modul = android ? NativeModules.SkjoldPasskey : null
  if (!modul?.leggInnDomene) return skrivDelt(v)
  if (!(await innen(modul.leggInnDomene(v)))) throw Error('Ikke delt')
}

/** Domenet appen bruker nå. undefined betyr at det ikke er lest ennå. */
let kjent: string | null | undefined
/** Et domene brukeren nettopp lagret, som det delte lageret ikke tok imot. Det skal ikke tape for den gamle verdien der. */
let usendt = false
/** Øker når brukeren lagrer, så en lesing som alt var i gang, ikke legger den gamle verdien tilbake. */
let utgave = 0

export const kjentDomene = () => kjent

/** Domenet i appen, uten å se i det delte lageret når appen har ett. Innlogging og økter bruker dette. */
export async function egetDomene(): Promise<string | null> {
  if (kjent) return kjent
  const eget = tolkDomene(await lesEget().catch(() => null))
  if (!eget) return lesDomene()
  return (kjent = eget)
}

/**
 * Leser det delte lageret på nytt og tar domenet inn i appen. Kalles bare når brukeren er logget ut.
 * `gjelder` svarer nei når en innlogging er begynt i mellomtiden; da beholdes domenet innloggingen bruker.
 */
export async function lesDomene(gjelder: () => boolean = () => true): Promise<string | null> {
  const min = utgave
  const eget = kjent ?? tolkDomene(await lesEget().catch(() => null))
  let delt: string | null = null, svarte = false
  if (!web && !usendt)
    try {
      delt = tolkDomene(await lesDelt())
      svarte = true
    } catch {}
  if (min !== utgave || !gjelder()) return kjent ?? eget
  kjent = delt ?? eget
  if (delt && delt !== eget) await skrivEget(delt).catch(() => {})
  // Tomt delt lager får appens domene. Et lager som ikke svarte, røres ikke.
  if (!delt && eget && (svarte || usendt))
    await (usendt ? skrivDelt : leggInnDelt)(eget).then(() => { if (min === utgave) usendt = false }, () => {})
  return kjent
}

/** For den som alt er logget inn: legger appens domene i det delte lageret når det er tomt. Appens domene endres aldri her. */
export async function delDomene() {
  if (web) return
  try {
    const eget = kjent ?? tolkDomene(await lesEget())
    if (eget && !tolkDomene(await lesDelt())) await leggInnDelt(eget)
  } catch {}
}

/** F5: lagrer domenet brukeren skrev, i appen og i det delte lageret. */
export async function lagreDomene(input: string): Promise<{ domene: string } | { feil: 'ugyldig-adresse' | 'lagring-feilet' }> {
  const domene = tolkDomene(input)
  if (!domene) return { feil: 'ugyldig-adresse' }
  const min = ++utgave
  const [eget, delt] = await Promise.allSettled([skrivEget(domene), skrivDelt(domene)])
  if (eget.status === 'rejected' && (web || delt.status === 'rejected')) return { feil: 'lagring-feilet' }
  if (min === utgave) {
    kjent = domene
    usendt = delt.status === 'rejected'
  }
  return { domene }
}

/** Adressen til Skjold Cloud for domenet i appen. Kaster «Mangler domene» når brukeren ikke har oppgitt noe. */
export async function skjoldAdresse() {
  const domene = await egetDomene()
  if (!domene) throw Error('Mangler domene')
  return skjoldCloud(domene)
}

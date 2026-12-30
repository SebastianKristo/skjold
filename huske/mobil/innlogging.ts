// Skjold Huske · innloggingslaget. Skjermene kaller bare dette laget og login/logout fra useCalendar.ts.
// Laget har ingen farger, tekster til brukeren eller oppsett. Kontrakt: innloggingKontrakt.ts (versjon 0.4). Adresser og ruter: innloggingPlassholder.ts.
import * as Secure from 'expo-secure-store'
import { AppState, Linking, Platform } from 'react-native'
import { api, disconnect } from './account'
import type { Connection, Vei } from './calendar'
import type { Service } from './cloud'
import { egetDomene } from './domeneLager'
import { PARING_MS, erKjennemerke, hvemSvarte, paringsUtfall, utfall, veiFor, type Feil, type Utfall } from './innloggingKontrakt'
import { METODE, RUTER, TJENESTE, osFraTjeneste, skjoldCloud, skjoldOS, skySkjoldOS, tjenesteAdresse } from './innloggingPlassholder'
import { tolkSoknad } from './soknad'

export { KONTRAKT, FUNKSJONER, PARING_MS, harDemo, tilstand, utfall } from './innloggingKontrakt'
export type { Vei }
export type { Feil, Tilstand, Utfall } from './innloggingKontrakt'
export { delDomene, egetDomene, kjentDomene, lesDomene, lagreDomene } from './domeneLager'

/** F2, F3, F4 og F7: metoden som sendes til logginn. */
export function metode(funksjon: keyof typeof METODE) {
  return METODE[funksjon]
}

/** F6: søknad om konto hos Skjold, på domenet brukeren har valgt. */
export async function opprettKonto(): Promise<'ok' | Utfall> {
  const domene = await egetDomene()
  if (!domene) return 'ugyldig-adresse'
  try {
    await Linking.openURL(skjoldCloud(domene) + RUTER.konto)
    return 'ok'
  } catch {
    return 'ingen-kontakt'
  }
}

const SOKNAD = 'huske.soknad'

/** F6: søknaden brukeren har sagt er sendt til dette domenet. Ingen personopplysninger, bare domene og tidspunkt. */
export async function lesSoknad(domene: string | null | undefined) {
  if (Platform.OS === 'web') return null
  return tolkSoknad(await Secure.getItemAsync(SOKNAD).catch(() => null), domene)
}
export async function lagreSoknad(domene: string) {
  if (Platform.OS === 'web') return
  await Secure.setItemAsync(SOKNAD, JSON.stringify({ domene, sendt: Date.now() }), {
    keychainAccessible: Secure.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  }).catch(() => {})
}
export async function glemSoknad() {
  if (Platform.OS !== 'web') await Secure.deleteItemAsync(SOKNAD).catch(() => {})
}

const VEI = 'huske.vei'
/** Hva domenet viste seg å være sist. Ikke hemmelig; brukes bare til å vise valgene som virker der. */
export async function lesVei(domene: string | null | undefined): Promise<'os' | 'cloud' | null> {
  if (Platform.OS === 'web' || !domene) return null
  try {
    const v = JSON.parse((await Secure.getItemAsync(VEI)) ?? 'null')
    return v?.domene === domene && (v.vei === 'os' || v.vei === 'cloud') ? v.vei : null
  } catch {
    return null
  }
}
async function lagreVei(domene: string, vei: 'os' | 'cloud') {
  if (Platform.OS !== 'web') await Secure.setItemAsync(VEI, JSON.stringify({ domene, vei })).catch(() => {})
}

/** Ett kall med egen tidsgrense. Uten den ville en server som ikke svarer, latt brukeren vente for alltid. */
async function send(url: string, body: Record<string, string> | null, signal: AbortSignal, redirect: RequestRedirect = 'error', frist = 15000) {
  const egen = new AbortController(), stopp = () => egen.abort()
  const klokke = setTimeout(stopp, frist)
  signal.addEventListener('abort', stopp)
  try {
    return await fetch(url, {
      ...(body ? { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(body) } : { method: 'GET', headers: { Accept: 'application/json' } }),
      credentials: 'omit', redirect, signal: egen.signal,
    })
  } catch (e) {
    throw signal.aborted ? e : new TypeError('Network request failed')
  } finally {
    clearTimeout(klokke)
    signal.removeEventListener('abort', stopp)
  }
}

type Svar = ReturnType<typeof hvemSvarte>

/** React Native følger omdirigeringer selv. Da viser adressen i svaret at vi havnet et annet sted. */
const flyttet = (r: Response, url: string) => r.redirected || (!!r.url && r.url !== url)

async function startParing(base: string, signal: AbortSignal, frist = 15000): Promise<Svar> {
  const url = base + RUTER.parStart, r = await send(url, { app: TJENESTE }, signal, 'manual', frist)
  return hvemSvarte(r.status, flyttet(r, url), r.status === 200 ? await r.json().catch(() => undefined) : null)
}

/** Er dette Skjold OS? En adresse uten kontakt er ikke en feil her, for mange domener har ikke «sky.». */
async function erSkjoldOS(base: string, signal: AbortSignal): Promise<boolean | Feil> {
  const url = base + RUTER.kjennemerke
  try {
    const r = await send(url, null, signal, 'manual', 8000)
    if (flyttet(r, url)) return false
    if (r.status === 429) return 'for-mange-forsok'
    if (r.status >= 500) return 'serverfeil'
    return r.status === 200 && erKjennemerke(await r.json().catch(() => undefined))
  } catch (e) {
    if (signal.aborted) throw e
    return false
  }
}

/** Finner Skjold OS på domenet slik det er skrevet, og ellers på «sky.» foran det. Et svar fra Skjold OS gjelder alltid foran et som ikke er det. */
async function finnSkjoldOS(domene: string, signal: AbortSignal): Promise<{ base: string; svar: Svar }> {
  const base = skjoldOS(domene), sky = skySkjoldOS(domene)
  if (!sky) return { base, svar: await startParing(base, signal) }
  let svar: Svar
  try {
    svar = await startParing(base, signal, 8000)
  } catch (e) {
    if (signal.aborted) throw e
    svar = 'ingen-kontakt'
  }
  if (typeof svar === 'object') return { base, svar }
  const funn = await erSkjoldOS(sky, signal)
  if (funn === true) {
    const nytt = await startParing(sky, signal)
    return { base: sky, svar: nytt === 'cloud' ? 'ugyldig-svar' : nytt }
  }
  return { base, svar: funn && svar === 'cloud' ? funn : svar }
}

/**
 * F1 på Skjold-domenet. Spør alltid Skjold OS først. Svarer domenet som Skjold OS, viser skjermen koden og sier fra når
 * brukeren vil fortsette. Er det ikke Skjold OS, er svaret «cloud», og skjermen starter login() mot Skjold Cloud.
 * `os` er Skjold OS-adressen fra forrige innlogging (F8). Kan ikke kalles fra web, som avvises på grunn av Origin.
 */
export async function loggInn(signal: AbortSignal, visKode: (kode: string, vert: string) => Promise<boolean>, os?: string): Promise<'ok' | 'cloud' | Utfall> {
  const domene = await egetDomene()
  if (!os && !domene) return 'ugyldig-adresse'
  try {
    const { base, svar } = os ? { base: os, svar: await startParing(os, signal) } : await finnSkjoldOS(domene!, signal)
    const vert = base.replace('https://', '')
    if (signal.aborted) return 'avbrutt'
    if (svar === 'cloud') {
      // Kontoen kom fra Skjold OS sist. Da skal den ikke havne et annet sted uten at brukeren har valgt det.
      if (os) return 'ugyldig-svar'
      await lagreVei(domene!, 'cloud')
      return 'cloud'
    }
    if (typeof svar === 'string') return svar
    if (!os) await lagreVei(domene!, 'os')
    const startet = Date.now()
    if (!(await visKode(svar.code, vert)) || signal.aborted) return 'avbrutt'
    await Linking.openURL(base + RUTER.godkjenn + '#pair-' + svar.ref)
    let brudd = 0
    while (!signal.aborted) {
      if (Date.now() - startet >= PARING_MS) return 'utlopt'
      await new Promise<void>((ferdig) => setTimeout(ferdig, 1800))
      if (AppState.currentState !== 'active' || signal.aborted) continue
      let claim: Response
      try {
        claim = await send(base + RUTER.parHent, { ref: svar.ref, proof: svar.proof }, signal)
        brudd = 0
      } catch (e) {
        // Nettet kan være borte et øyeblikk når brukeren kommer tilbake fra nettleseren.
        if (signal.aborted || ++brudd > 3) throw e
        continue
      }
      const stopp = paringsUtfall('claim', claim.status, Date.now() - startet)
      if (stopp) return stopp
      if (claim.status === 202) continue
      const tilgang = await claim.json().catch(() => null)
      if (tilgang?.app !== TJENESTE || !/^skm_[a-f0-9]{64}$/.test(tilgang.token)) return 'ugyldig-svar'
      // Tilgangen sendes bare til adressen Skjold OS oppgir.
      const funnet = tjenesteAdresse(base, tilgang.addresses)
      if ('feil' in funnet) return funnet.feil
      const tjeneste = funnet.adresse
      const meg = await fetch(tjeneste + RUTER.meg, {
        headers: { Authorization: 'Bearer ' + tilgang.token }, credentials: 'omit', redirect: 'error', signal,
      })
      if (!meg.ok) return meg.status >= 500 ? 'serverfeil' : meg.status === 429 ? 'for-mange-forsok' : 'ingen-tilgang'
      const profil = await meg.json().catch(() => null)
      if (signal.aborted) return 'avbrutt'
      try {
        // Tilgangen lagres i enhetens sikre lager av account.ts.
        await api.useSkjoldDevice(tjeneste, tilgang.token, profil, base)
      } catch (e) {
        return e instanceof Error && e.message === 'Ugyldig enhetsøkt' ? 'ugyldig-svar' : 'lagring-feilet'
      }
      return 'ok'
    }
    return 'avbrutt'
  } catch (e) {
    return signal.aborted ? 'avbrutt' : utfall(e)
  }
}

/**
 * F9: sletter alltid tilgangen på enheten, trekker en paret tilgang tilbake på Skjold-domenet den ble gitt av,
 * og logger ut av egen server. Svaret sier om serveren bekreftet; det lokale er slettet uansett.
 */
export async function loggUt(c: Connection, service: Service): Promise<boolean> {
  // Begge kallene starter med en gang, så et svar som uteblir, ikke hindrer det andre.
  const lokalt = disconnect(c, service)
  if (veiFor(c) !== 'os') return lokalt
  const trukket = fetch((c.os ?? osFraTjeneste(c.origin)) + RUTER.okt, {
    method: 'DELETE', headers: { Authorization: 'Bearer ' + c.token }, credentials: 'omit', redirect: 'error',
  }).then((svar) => svar.ok || svar.status === 401, () => false)
  await lokalt
  return trukket
}

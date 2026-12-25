// Skjold Huske · innloggingslaget. Skjermene kaller bare dette laget og login/logout fra useCalendar.ts.
// Laget har ingen farger, tekster til brukeren eller oppsett. Kontrakt: innloggingKontrakt.ts (versjon 0.4). Adresser og ruter: innloggingPlassholder.ts.
import * as Secure from 'expo-secure-store'
import { AppState, Linking, Platform } from 'react-native'
import { api, disconnect } from './account'
import type { Connection } from './calendar'
import type { Service } from './cloud'
import { lesDomene } from './domeneLager'
import { PARING_MS, paringsUtfall, utfall, type Utfall } from './innloggingKontrakt'
import { METODE, RUTER, TJENESTE, osFraTjeneste, skjoldCloud, skjoldOS, tjenesteAdresse } from './innloggingPlassholder'
import { tolkSoknad } from './soknad'

export { KONTRAKT, FUNKSJONER, PARING_MS, harDemo, tilstand, utfall } from './innloggingKontrakt'
export type { Feil, Tilstand, Utfall } from './innloggingKontrakt'
export { domeneViaModul, hentFraModul, lesDomene, lagreDomene } from './domeneLager'

/** F2, F3, F4 og F7: metoden som sendes til logginn. */
export function metode(funksjon: keyof typeof METODE) {
  return METODE[funksjon]
}

/** F6: søknad om konto hos Skjold, på domenet brukeren har valgt. */
export async function opprettKonto(): Promise<'ok' | Utfall> {
  const domene = await lesDomene()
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

async function send(url: string, body: Record<string, string>, signal: AbortSignal) {
  return fetch(url, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    credentials: 'omit', redirect: 'error', signal,
  })
}

/**
 * F1 via paring med Skjold OS på det lagrede Skjold-domenet. Skjermen viser koden og svarer om brukeren vil fortsette.
 * Gir «ok», «avbrutt» eller en av kontraktens feil. Kan ikke kalles fra web, som avvises på grunn av Origin.
 */
export async function kobleSkjoldOS(signal: AbortSignal, visKode: (kode: string, vert: string) => Promise<boolean>): Promise<'ok' | Utfall> {
  const domene = await lesDomene()
  if (!domene) return 'ugyldig-adresse'
  const base = skjoldOS(domene)
  const vert = base.replace('https://', '')
  try {
    const start = await send(base + RUTER.parStart, { app: TJENESTE }, signal)
    const feil = paringsUtfall('start', start.status)
    if (feil) return feil
    const { code, proof, ref } = await start.json().catch(() => ({}))
    if (!/^[0-9]{6}$/.test(code) || !/^[a-f0-9]{64}$/.test(proof) || !/^[a-f0-9]{32}$/.test(ref)) return 'ugyldig-svar'
    const startet = Date.now()
    if (!(await visKode(code, vert)) || signal.aborted) return 'avbrutt'
    await Linking.openURL(base + RUTER.godkjenn + '#pair-' + ref)
    while (!signal.aborted) {
      if (Date.now() - startet >= PARING_MS) return 'utlopt'
      await new Promise<void>((ferdig) => setTimeout(ferdig, 1800))
      if (AppState.currentState !== 'active' || signal.aborted) continue
      const svar = await send(base + RUTER.parHent, { ref, proof }, signal)
      const stopp = paringsUtfall('claim', svar.status, Date.now() - startet)
      if (stopp) return stopp
      if (svar.status === 202) continue
      const tilgang = await svar.json().catch(() => null)
      if (tilgang?.app !== TJENESTE || !/^skm_[a-f0-9]{64}$/.test(tilgang.token)) return 'ugyldig-svar'
      const tjeneste = tjenesteAdresse(base)
      const meg = await fetch(tjeneste + RUTER.meg, {
        headers: { Authorization: 'Bearer ' + tilgang.token }, credentials: 'omit', redirect: 'error', signal,
      })
      if (!meg.ok) return 'ingen-tilgang'
      const profil = await meg.json().catch(() => null)
      if (signal.aborted) return 'avbrutt'
      try {
        // Tilgangen lagres i enhetens sikre lager av account.ts.
        await api.useSkjoldDevice(tjeneste, tilgang.token, profil)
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
  const lokalt = disconnect(c, service)
  if (!/^skm_[a-f0-9]{64}$/.test(c.token)) return lokalt
  const trukket = fetch(osFraTjeneste(c.origin) + RUTER.okt, {
    method: 'DELETE', headers: { Authorization: 'Bearer ' + c.token }, credentials: 'omit', redirect: 'error',
  }).then((svar) => svar.ok, () => false)
  await lokalt
  return trukket
}

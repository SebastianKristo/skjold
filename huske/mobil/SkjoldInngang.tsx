import React, { useEffect, useRef, useState } from 'react'
import { ActivityIndicator, AppState, Platform, ScrollView, StyleSheet, View } from 'react-native'
import * as Secure from 'expo-secure-store'
import Animated, { Easing, SlideInRight, useReducedMotion } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Felt, Ik, Kort, Linje, Rk, SkjoldLogo, Stor, T, TekstKnapp, midt, rad, useTema } from './ui/sett'
import {
  PARING_MS, egetDomene, glemSoknad, kjentDomene, lagreDomene, lagreSoknad, lesDomene, lesSoknad, lesVei, loggInn,
  metode as metodeFor, opprettKonto, type Vei,
} from './innlogging'
import { MELDING, SOKNAD } from './innloggingTekster'
import { feedback } from './feedback'
import { forrige, forsteSide, igjen, medDomene, tolkSist, vert, type Side, type Sist } from './inngang'
import { kanSoke, trinn, type Soknad } from './soknad'

/*
 * Innloggingen i Huske. Den glir inn fra høyre med blått hode, Skjold-logoen og én gul hovedknapp.
 * Skjermen kaller bare innloggingslaget (innlogging.ts) og login fra useCalendar.ts. Den kjenner bare domenet, aldri rutene.
 */

const web = Platform.OS === 'web'
const nokkel = 'huske.sist'

export async function lesSist(): Promise<Sist | null> {
  if (web) return null
  return tolkSist(await Secure.getItemAsync(nokkel).catch(() => null))
}
export async function lagreSist(s: Sist) {
  if (web) return
  await Secure.setItemAsync(nokkel, JSON.stringify(s), {
    keychainAccessible: Secure.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  }).catch(() => {})
  // Kontoen virker, så en søknad som ventet på svar er ferdig.
  await glemSoknad()
}
export async function glemSist() {
  if (!web) await Secure.deleteItemAsync(nokkel).catch(() => {})
}

export type InngangProps = {
  /** Kalender kobles til etter Huske og bruker samme flate. */
  kalender: boolean
  /** Huske er logget inn gjennom Skjold OS. Der finnes ikke oppslaget som finner Kalender. */
  medSkjoldOS: boolean
  opptatt: boolean
  feil: string
  sist: Sist | null
  logginn: (adresse?: string, metode?: string, vei?: Vei) => void
  /** Fjerner forrige feilmelding når brukeren går videre. */
  nullstill: () => void
  /** Lukker innloggingen og fortsetter uten konto. */
  lokalt: () => void
  annenKonto: () => void
}

type Paring = { kode: string; vert: string; til: number; apnet: boolean }

export function SkjoldInngang(p: InngangProps) {
  const rolig = useReducedMotion()
  const safe = useSafeAreaInsets()
  const t = useTema()
  // Skjold-domenet leses fra det delte lageret. undefined betyr at det ikke er lest ennå.
  const [domene, settDomene] = useState<string | null | undefined>(() => kjentDomene() || undefined)
  const harDomene = domene !== null
  const [side, vis] = useState<Side>(() => (p.kalender && p.medSkjoldOS ? 'domene' : forsteSide(p.kalender, p.sist)))
  /** Hva domenet viste seg å være. null til det er prøvd. Bare valgene som virker der, vises. */
  const [vei, settVei] = useState<'os' | 'cloud' | null>(null)
  const [adresse, skriv] = useState('')
  const [lokalFeil, meld] = useState('')
  const [soknad, settSoknad] = useState<Soknad>('ny')
  const [kode, settKode] = useState<Paring | null>(null)
  const [parer, par] = useState(false)
  const [naa, tikk] = useState(Date.now())
  const paring = useRef<AbortController | null>(null)
  const svarKode = useRef<((videre: boolean) => void) | null>(null)

  // Det siste skjermbildet viste, så lesingen under kan se om en innlogging er begynt eller noe er skrevet.
  const na = useRef({ opptatt: false, adresse: '', domene, lest: false })
  na.current = { ...na.current, opptatt: p.opptatt || parer, adresse, domene }
  useEffect(() => {
    let aktiv = true, leser = false
    const ledig = () => aktiv && !na.current.opptatt && !paring.current
    async function les() {
      const fri = () => !na.current.lest || ledig()
      if (leser || !fri()) return
      leser = true
      // Kalender hører til kontoen som alt er logget inn, og følger ikke et bytte i en annen app.
      const d = await (p.kalender ? egetDomene() : lesDomene(fri))
      const [lagret, v] = await Promise.all([lesSoknad(d), lesVei(d)])
      leser = false
      if (!aktiv || !fri()) return
      const { lest, domene: forrigeDomene, adresse: skrevet } = na.current
      na.current.lest = true
      if (lest && d === forrigeDomene) return
      settVei(v)
      settDomene(d)
      settSoknad(lagret ? 'sendt' : 'ny')
      if (!d) vis((s) => medDomene(s, p.kalender, false))
      // En annen Skjold-app fikk domenet mens feltet sto tomt her.
      else if (lest && !forrigeDomene && !skrevet && !p.kalender) vis((s) => (s === 'domene' ? 'logg' : s))
      // En søknad som venter på svar, er det første brukeren vil se igjen.
      else if (!lest && lagret && !p.kalender && v === 'cloud') vis((s) => (s === 'logg' ? 'soknad' : s))
    }
    void les()
    const app = AppState.addEventListener('change', (s) => { if (s === 'active') void les() })
    return () => { aktiv = false; app.remove() }
  }, [])
  // Lagret konto leses asynkront. Bytt til gjenopptakelse hvis den kommer før brukeren har begynt.
  useEffect(() => {
    if (p.sist && !p.kalender && !adresse) vis((s) => (s === 'domene' || s === 'logg' ? 'tilbake' : s))
  }, [p.sist])
  useEffect(() => stopp, [])
  useEffect(() => {
    if (!kode) return
    const klokke = setInterval(() => tikk(Date.now()), 1000)
    return () => clearInterval(klokke)
  }, [kode])
  useEffect(() => {
    // Koden kan gå ut før brukeren åpner Skjold. Innloggingslaget teller tiden etterpå.
    if (kode && !kode.apnet && naa >= kode.til) {
      stopp()
      vis(p.sist ? 'tilbake' : 'logg')
      meld(MELDING.utlopt)
    }
  }, [naa, kode])

  const opptatt = p.opptatt || parer
  const feil = lokalFeil || p.feil
  const bak = p.kalender && p.medSkjoldOS ? null : forrige(side, p.kalender, p.sist, harDomene)

  function stopp() {
    paring.current?.abort()
    svarKode.current?.(false)
    svarKode.current = null
    settKode(null)
  }
  function til(neste: Side) {
    feedback('choice')
    meld('')
    p.nullstill()
    stopp()
    const maal = medDomene(neste, p.kalender, harDomene)
    skriv(maal === 'domene' && !p.kalender ? domene ?? '' : '')
    vis(maal)
  }
  async function lagre() {
    const svar = await lagreDomene(adresse)
    if ('feil' in svar) return meld(MELDING[svar.feil])
    if (svar.domene !== domene) settSoknad((await lesSoknad(svar.domene)) ? 'sendt' : 'ny')
    settDomene(svar.domene)
    settVei(await lesVei(svar.domene))
    feedback('complete')
    meld('')
    skriv('')
    vis('logg')
  }
  async function sok() {
    feedback('action')
    meld('')
    const svar = await opprettKonto()
    if (svar === 'ok') settSoknad('apnet')
    else if (svar !== 'avbrutt') meld(MELDING[svar])
  }
  function sendt() {
    if (domene) void lagreSoknad(domene)
    feedback('complete')
    settSoknad('sendt')
  }
  function sokPaaNytt() {
    void glemSoknad()
    feedback('choice')
    settSoknad('ny')
  }
  function tilbake() {
    if (p.opptatt) return
    if (bak) til(bak)
    else {
      stopp()
      p.lokalt()
    }
  }
  function start(a?: string, metode?: string, vei?: Vei) {
    feedback('action')
    meld('')
    p.logginn(a, metode, vei)
  }
  /** Hovedknappen: laget finner ut om domenet er Skjold OS eller Skjold Cloud. Brukeren trenger ikke vite det. */
  async function skjold(sist?: Sist | null) {
    feedback('action')
    p.nullstill()
    if (web || sist?.vei === 'cloud' || sist?.vei === 'egen' || (sist && !sist.vei && !domene)) return start(sist?.origin, undefined, sist?.vei)
    const kontroll = new AbortController(), fra = side
    paring.current?.abort()
    paring.current = kontroll
    par(true)
    meld('')
    let svar: Awaited<ReturnType<typeof loggInn>> = 'avbrutt'
    try {
      svar = await loggInn(kontroll.signal, (ny, vertsnavn) => {
        if (kontroll.signal.aborted) return Promise.resolve(false)
        tikk(Date.now())
        settKode({ kode: ny, vert: vertsnavn, til: Date.now() + PARING_MS, apnet: false })
        vis('kode')
        return new Promise<boolean>((ferdig) => { svarKode.current = ferdig })
      }, sist?.vei === 'os' ? sist.os : undefined)
    } finally {
      if (paring.current === kontroll) {
        paring.current = null
        par(false)
      } else svar = 'avbrutt'
    }
    settVei(await lesVei(domene))
    if (svar === 'cloud') return start(sist?.origin, undefined, 'cloud')
    if (svar === 'ok' || svar === 'avbrutt') return
    settKode(null)
    vis((s) => (s === 'kode' ? fra === 'kode' ? 'logg' : fra : s))
    meld(MELDING[svar])
  }
  function apneSkjold() {
    feedback('action')
    settKode((k) => k && { ...k, apnet: true })
    svarKode.current?.(true)
    svarKode.current = null
  }

  const hoved = (tekst: string, go: () => void, foran?: React.ReactNode, venter = opptatt) => <Stor tekst={venter ? 'Venter på Skjold …' : tekst} av={venter} foran={venter ? <ActivityIndicator color={t.paaAcc} /> : foran} go={go} />
  const lenke = (tekst: string, go: () => void) => <TekstKnapp key={tekst} tekst={tekst} av={opptatt} go={go} stil={{ alignSelf: 'center', paddingHorizontal: 10 }} />
  const felt = (etikett: string, plassholder: string, send: () => void) => (
    <View style={{ gap: 8 }}>
      <T s={15} h>{etikett}</T>
      <Felt accessibilityLabel={etikett} flate="kort" autoCorrect={false} autoCapitalize="none" autoComplete="off" keyboardType="url" returnKeyType="go" editable={!opptatt} onSubmitEditing={send} placeholder={plassholder} value={adresse} onChangeText={(v) => { skriv(v); meld('') }} />
    </View>
  )
  const status = !!feil && !opptatt && <View accessibilityRole="alert" accessibilityLiveRegion="assertive" style={[rad, { gap: 8, alignItems: 'flex-start' }]}><Ik n="info" s={20} c={t.fare} /><T s={15} h c={t.fare} stil={{ flex: 1 }}>{feil}</T></View>
  const tjener = vert(p.sist?.origin ?? '')
  const [steg1, steg2, steg3] = trinn(soknad)

  let tittel = 'Logg inn med Skjold', ingress = 'Skriv inn domenet du har fått fra Skjold.'
  let innhold: React.ReactNode = null, knapp: React.ReactNode = null, under: React.ReactNode = null
  if (p.kalender) {
    const skrive = side === 'domene'
    tittel = 'Koble til Kalender'; ingress = 'Se avtalene fra Skjold Kalender sammen med oppgavene. Dette er valgfritt.'
    innhold = skrive ? felt('Adressen til Kalender', 'https://lab.eksempel.no', () => start(adresse)) : <T c={t.dim}>Huske finner Kalender med Skjold-kontoen din.</T>
    knapp = hoved(skrive ? 'Koble til' : 'Finn automatisk', () => (skrive ? start(adresse) : start()))
    under = !p.medSkjoldOS && lenke(skrive ? 'Finn automatisk' : 'Skriv adressen selv', () => til(skrive ? 'logg' : 'domene'))
  } else if (side === 'lokal') {
    tittel = 'Egen Huske-server'; ingress = 'Koble rett til serveren, uten Skjold-domene.'
    innhold = felt('Serveradresse', 'https://huske.eksempel.no', () => start(adresse))
    knapp = hoved('Koble til', () => start(adresse))
    under = lenke('Bruk Skjold-domene', () => til('domene'))
  } else if (side === 'domene') {
    // Domenet lagres i det delte lageret, så de andre Skjold-appene på telefonen kjenner det.
    innhold = felt('Skjold-domene', 'eksempel.no', () => void lagre())
    knapp = hoved('Fortsett', () => void lagre())
    under = lenke('Bruk egen server', () => til('lokal'))
  } else if (side === 'kode') {
    tittel = 'Godkjenn i Skjold'; ingress = kode ? 'Skriv koden på ' + kode.vert + ', og kom tilbake hit.' : ''
    innhold = kode && <>
      <View accessible accessibilityLabel={'Koden er ' + kode.kode.split('').join(' ')} style={{ flexDirection: 'row', gap: 6 }}>{kode.kode.split('').map((x, i) => <View key={i} style={[midt, { flex: 1, maxWidth: 54, height: 62, borderRadius: 16, backgroundColor: t.kort }, i === 3 && { marginLeft: 8 }]}><T s={28} f allowFontScaling={false}>{x}</T></View>)}</View>
      <T c={t.dim}>{'Gyldig i ' + igjen(kode.til - naa) + '. Du logger inn i Skjold med passnøkkel eller passord.'}</T>
    </>
    knapp = kode?.apnet ? <View accessibilityLiveRegion="polite" style={[rad, midt, { gap: 12, minHeight: 56 }]}><ActivityIndicator color={t.tone} /><T h>Venter på godkjenning</T></View> : kode && hoved('Åpne Skjold', apneSkjold, undefined, false)
    under = <TekstKnapp tekst="Avbryt" go={() => til(p.sist ? 'tilbake' : 'logg')} stil={{ alignSelf: 'center' }} />
  } else if (side === 'soknad') {
    const [navn, forklaring] = SOKNAD[soknad]
    tittel = 'Ny konto'; ingress = 'Søk, bli godkjent og logg inn.'
    innhold = <><Kort>{([['Send søknaden', steg1], ['Eieren godkjenner', steg2], ['Logg inn', steg3]] as const).map(([x, s], i) => <Linje key={x} siste={i === 2} tekst={x} under={s === 'na' ? forklaring : undefined} c={s === 'venter' ? t.dim : undefined} foran={<View style={[midt, { width: 28, height: 28, borderRadius: 14, borderWidth: s === 'ferdig' ? 0 : 2, borderColor: s === 'na' ? t.tone : t.dim, backgroundColor: s === 'ferdig' ? t.hak : 'transparent' }]}>{s === 'ferdig' ? <Ik n="hake" s={18} c="#FFFFFF" v={2.4} /> : <T s={14} h c={s === 'na' ? t.tone : t.dim}>{i + 1}</T>}</View>} />)}</Kort><T c={t.dim}>{navn}</T></>
    knapp = steg1 === 'na' ? (soknad === 'apnet' ? hoved('Ja, den er sendt', sendt) : hoved(soknad === 'ny' ? 'Åpne søknaden' : 'Søk på nytt', () => void sok())) : hoved(steg2 === 'na' ? 'Prøv å logge inn' : 'Logg inn', () => til('logg'))
    under = <>{soknad === 'apnet' && lenke('Åpne søknaden igjen', () => void sok())}{steg2 === 'na' && lenke('Send ny søknad', sokPaaNytt)}{kanSoke(soknad) && lenke('Jeg har allerede en konto', () => til('logg'))}</>
  } else if (side === 'tilbake' && p.sist) {
    tittel = 'Velkommen tilbake'; ingress = 'Oppgavene dine er der du slapp.'
    innhold = <Kort><Linje ik="person" tekst={p.sist.navn} under={tjener} siste /></Kort>
    knapp = hoved('Fortsett som ' + p.sist.navn.split(' ')[0], () => void skjold(p.sist))
    under = lenke('Bruk en annen konto', () => { p.annenKonto(); til('logg') })
  } else {
    ingress = 'Du godkjenner i Skjold. Huske ser aldri passordet ditt.'
    innhold = <><Kort>
      <Linje ik="hus" tekst={domene ?? 'Skjold-domene'} siste bak={<T s={15} h c={t.tone}>Bytt</T>} go={() => til('domene')} />
    </Kort>{vei === 'cloud' && <Kort>
      <Linje ik="nokkel" tekst="Bruk passnøkkel" av={opptatt} go={() => start(undefined, metodeFor('F2'))} />
      <Linje ik="qr" tekst="Skann QR-kode" av={opptatt} go={() => start(undefined, metodeFor('F3'))} />
      <Linje ik="laas" tekst="Bruk passord og engangskode" siste av={opptatt} go={() => start(undefined, metodeFor('F4'))} />
    </Kort>}</>
    knapp = hoved('Logg inn med Skjold', () => void skjold(), <SkjoldLogo h={17} c={t.paaAcc} />)
    under = vei === 'cloud' && <>{lenke('Glemt passordet?', () => start(undefined, metodeFor('F7')))}{lenke(soknad === 'sendt' ? 'Se søknaden din' : 'Søk om konto', () => til('soknad'))}</>
  }
  return (
    <Animated.View testID="innlogging" entering={rolig ? undefined : SlideInRight.duration(320).easing(Easing.bezier(0.22, 0.74, 0.22, 1))} style={[StyleSheet.absoluteFill, { backgroundColor: t.bg }]}>
      <ScrollView bounces={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1 }}>
        <View style={{ backgroundColor: t.hode, borderBottomLeftRadius: 34, borderBottomRightRadius: 34, paddingTop: safe.top + 12, paddingHorizontal: 20, paddingBottom: 28 }}>
          <View style={[rad, { justifyContent: 'space-between', minHeight: 48 }]}><Rk ik="til" art="hode" navn={bak ? 'Tilbake' : p.kalender ? 'Tilbake til Huske' : 'Lukk innloggingen'} go={tilbake} av={p.opptatt} /><View style={[rad, { gap: 9 }]} accessible accessibilityLabel="Skjold"><SkjoldLogo h={22} c="#FFFFFF" /><T s={21} f c="#FFFFFF">Skjold</T></View></View>
          <T s={28} f c="#FFFFFF" accessibilityRole="header" stil={{ marginTop: 26 }}>{tittel}</T><T c="#DDE3FF" stil={{ marginTop: 6 }}>{ingress}</T>
        </View>
        <View style={{ flexGrow: 1, width: '100%', maxWidth: 560, alignSelf: 'center', paddingHorizontal: 18, paddingTop: 22, paddingBottom: safe.bottom + 18, gap: 14 }}>
          {/* Tomt til domenet er lest, så feltet ikke blinker forbi for den som alt har et domene. */}
          {(domene !== undefined || p.kalender || side === 'tilbake') && <>{innhold}{status}<View style={{ flexGrow: 1 }} />{knapp}<View style={[rad, { flexWrap: 'wrap', justifyContent: 'center' }]}>{under}</View></>}
          {!p.kalender && (side === 'domene' || side === 'logg' || side === 'tilbake') && lenke('Fortsett uten konto', p.lokalt)}
        </View>
      </ScrollView>
    </Animated.View>
  )
}

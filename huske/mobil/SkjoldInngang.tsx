import React, { useEffect, useRef, useState } from 'react'
import {
  ActivityIndicator,
  Image,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useColorScheme,
  useWindowDimensions,
  View,
  type TextStyle,
} from 'react-native'
import * as Secure from 'expo-secure-store'
import Animated, { FadeIn, FadeInDown, LinearTransition, ZoomIn } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Icon } from './Art'
import {
  PARING_MS, domeneViaModul, glemSoknad, harDemo, hentFraModul, kobleSkjoldOS, lagreDomene, lagreSoknad, lesDomene, lesSoknad,
  metode as metodeFor, opprettKonto,
} from './innlogging'
import { MELDING, SOKNAD } from './innloggingTekster'
import { SkjoldKontoMerke } from './SkjoldLoginKnapp'
import { feedback } from './feedback'
import { forrige, forsteSide, igjen, medDomene, punkter, tolkSist, vert, type Punkt, type Side, type Sist } from './inngang'
import { kanSoke, trinn, type Soknad } from './soknad'
import { temaFor, type Tema } from './tema'

/*
 * Oppsettet i Huske: innloggingen er en huskeliste med tre punkter som krysses av underveis.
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

/** Feiltekst på signalfargen. Samme i begge temaer, fordi flaten er den samme. */
const FEIL = '#7A1712'

function Tekst({ children, stil, fet, ...rest }: { children: React.ReactNode; stil?: TextStyle; fet?: boolean } & React.ComponentProps<typeof Text>) {
  return (
    <Text maxFontSizeMultiplier={1.6} {...rest} style={[{ fontFamily: fet ? 'Sora_600SemiBold' : 'Sora_400Regular' }, stil]}>
      {children}
    </Text>
  )
}

/** Avkryssingen foran hvert punkt, lik den i huskelistene. */
function Ring({ punkt, t, paaSignal }: { punkt: Punkt; t: Tema; paaSignal?: boolean }) {
  const blekk = paaSignal ? t.onAcc : t.blek
  if (punkt === 'ferdig')
    return (
      <Animated.View entering={ZoomIn.springify().damping(14)} style={[stil.ring, { backgroundColor: paaSignal ? t.onAcc : t.acc }]}>
        <Icon name="check" size={16} color={paaSignal ? t.acc : t.onAcc} />
      </Animated.View>
    )
  return <View style={[stil.ring, { borderWidth: 2, borderColor: blekk }]}>{punkt === 'na' && <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: blekk }} />}</View>
}

/** Ett punkt i lista. Det åpne punktet er et stort kort i signalfargen, ferdige og kommende er lave rader. */
function PunktKort({ nr, tittel, under, punkt, t, handling, children }: {
  nr: number; tittel: string; under?: string; punkt: Punkt; t: Tema; handling?: React.ReactNode; children?: React.ReactNode
}) {
  const na = punkt === 'na'
  const blekk = na ? t.onAcc : t.ink
  const status = punkt === 'ferdig' ? 'ferdig' : na ? 'åpent nå' : 'kommer senere'
  return (
    <Animated.View
      entering={FadeInDown.delay(nr * 70).duration(320)}
      layout={LinearTransition.duration(260)}
      style={[
        stil.kort,
        { backgroundColor: na ? t.acc : punkt === 'ferdig' ? t.panel : 'transparent', borderColor: punkt === 'venter' ? t.linje : 'transparent' },
        na && { paddingTop: 20, paddingBottom: 14 },
      ]}
    >
      <View style={{ flexDirection: 'row', alignItems: na ? 'flex-start' : 'center', gap: 14 }}>
        <Ring punkt={punkt} t={t} paaSignal={na} />
        <View accessible accessibilityRole={na ? 'header' : 'text'} accessibilityLabel={`Punkt ${nr} av 3, ${status}. ${tittel}. ${under ?? ''}`} style={{ flex: 1, gap: na ? 6 : 1 }}>
          <Tekst fet maxFontSizeMultiplier={1.4} stil={{ color: punkt === 'venter' ? t.dim : blekk, fontSize: na ? 21 : 15, lineHeight: na ? 27 : 21, letterSpacing: na ? -0.5 : 0 }}>{tittel}</Tekst>
          {!!under && <Tekst stil={{ color: na ? t.onAcc : t.dim, fontSize: na ? 14 : 13, lineHeight: na ? 20 : 18 }}>{under}</Tekst>}
        </View>
        {handling}
      </View>
      {na && children && <Animated.View entering={FadeIn.delay(120).duration(220)} style={{ gap: 12, marginTop: 18 }}>{children}</Animated.View>}
    </Animated.View>
  )
}

export type InngangProps = {
  /** Kalender kobles til etter Huske og bruker samme flate. */
  kalender: boolean
  opptatt: boolean
  feil: string
  sist: Sist | null
  oppsettFerdig: boolean
  logginn: (adresse?: string, metode?: string) => void
  demo: () => void
  /** Fjerner forrige feilmelding når brukeren går videre. */
  nullstill: () => void
  /** Lukker innloggingen og fortsetter uten konto. */
  lokalt: () => void
  annenKonto: () => void
}

type Paring = { kode: string; vert: string; til: number; apnet: boolean }

export function SkjoldInngang(p: InngangProps) {
  const vindu = useWindowDimensions()
  const safe = useSafeAreaInsets()
  const t = temaFor(useColorScheme())
  // Skjold-domenet leses fra det delte lageret. undefined betyr at det ikke er lest ennå.
  const [domene, settDomene] = useState<string | null | undefined>(undefined)
  const harDomene = domene !== null
  const [side, vis] = useState<Side>(() => forsteSide(p.kalender, p.sist))
  const [adresse, skriv] = useState('')
  const [lokalFeil, meld] = useState('')
  const [soknad, settSoknad] = useState<Soknad>('ny')
  const [kode, settKode] = useState<Paring | null>(null)
  const [parer, par] = useState(false)
  const [naa, tikk] = useState(Date.now())
  const paring = useRef<AbortController | null>(null)
  const svarKode = useRef<((videre: boolean) => void) | null>(null)

  useEffect(() => {
    let aktiv = true
    void lesDomene().then(async (d) => {
      const lagret = await lesSoknad(d)
      if (!aktiv) return
      settDomene(d)
      if (lagret) settSoknad('sendt')
      if (!d) vis((s) => medDomene(s, p.kalender, false))
      // En søknad som venter på svar, er det første brukeren vil se igjen.
      else if (lagret && !p.kalender) vis((s) => (s === 'logg' ? 'soknad' : s))
    })
    return () => { aktiv = false }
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
      meld(MELDING.utlopt)
    }
  }, [naa, kode])

  const opptatt = p.opptatt || parer
  const feil = lokalFeil || p.feil
  const bak = forrige(side, p.kalender, p.sist, harDomene)
  const forst = !bak
  const bred = vindu.width >= 840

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
    if (maal === 'kode') void kobleOS()
  }
  async function lagre(endre = false) {
    // Android: den delte innloggingsmodulen eier domenet og spør i sin egen dialog.
    const svar = domeneViaModul ? await hentFraModul(endre) : await lagreDomene(adresse)
    if ('feil' in svar) return svar.feil === 'avbrutt' ? undefined : meld(MELDING[svar.feil])
    if (svar.domene !== domene) settSoknad((await lesSoknad(svar.domene)) ? 'sendt' : 'ny')
    settDomene(svar.domene)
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
  function start(a?: string, metode?: string) {
    feedback('action')
    meld('')
    p.logginn(a, metode)
  }
  async function kobleOS() {
    const kontroll = new AbortController()
    paring.current = kontroll
    par(true)
    meld('')
    try {
      const svar = await kobleSkjoldOS(kontroll.signal, (ny, vertsnavn) => {
        if (kontroll.signal.aborted) return Promise.resolve(false)
        tikk(Date.now())
        settKode({ kode: ny, vert: vertsnavn, til: Date.now() + PARING_MS, apnet: false })
        return new Promise<boolean>((ferdig) => { svarKode.current = ferdig })
      })
      if (paring.current === kontroll && svar !== 'ok' && svar !== 'avbrutt') {
        settKode(null)
        meld(MELDING[svar])
      }
    } finally {
      if (paring.current === kontroll) {
        paring.current = null
        par(false)
      }
    }
  }
  function apneSkjold() {
    feedback('action')
    settKode((k) => k && { ...k, apnet: true })
    svarKode.current?.(true)
    svarKode.current = null
  }

  // Alt i det åpne kortet står på signalfargen, så blekket er det samme i lyst og mørkt tema.
  const hoved = (tittel: string, go: () => void, foran?: React.ReactNode, venter = p.opptatt) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={tittel}
      accessibilityState={{ disabled: venter, busy: venter }}
      disabled={venter}
      onPress={go}
      style={({ pressed }) => [stil.hoved, { backgroundColor: t.onAcc, opacity: pressed ? 0.85 : 1 }, pressed && { transform: [{ scale: 0.98 }] }]}
    >
      {venter ? <ActivityIndicator color="#FFFFFF" /> : foran}
      <Tekst fet maxFontSizeMultiplier={1.3} stil={{ color: '#FFFFFF', fontSize: 16, flexShrink: 1, textAlign: 'center' }}>{venter ? 'Venter på Skjold …' : tittel}</Tekst>
    </Pressable>
  )
  const lenke = (tittel: string, go: () => void, farge = t.ink) => (
    <Pressable key={tittel} accessibilityRole="button" accessibilityLabel={tittel} disabled={p.opptatt} onPress={() => { feedback('choice'); go() }} style={({ pressed }) => [stil.lenke, { opacity: p.opptatt ? 0.45 : pressed ? 0.6 : 1 }]}>
      <Tekst fet stil={{ color: farge, fontSize: 14, textAlign: 'center' }}>{tittel}</Tekst>
    </Pressable>
  )
  const maate = (ikon: string, tittel: string, etikett: string, metode: string) => (
    <Pressable
      key={tittel}
      accessibilityRole="button"
      accessibilityLabel={etikett}
      disabled={p.opptatt}
      onPress={() => start(undefined, metode)}
      style={({ pressed }) => [stil.maate, { opacity: p.opptatt ? 0.45 : pressed ? 0.65 : 1 }]}
    >
      <Icon name={ikon} size={22} color={t.onAcc} />
      <Tekst fet numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.2} stil={{ color: t.onAcc, fontSize: 12 }}>{tittel}</Tekst>
    </Pressable>
  )
  const felt = (etikett: string, plassholder: string, send: () => void) => (
    <TextInput
      accessibilityLabel={etikett}
      autoCorrect={false}
      autoCapitalize="none"
      autoComplete="off"
      keyboardType="url"
      returnKeyType="go"
      editable={!opptatt}
      onSubmitEditing={send}
      placeholder={plassholder}
      placeholderTextColor="#5C6178"
      selectionColor="#2F55D4"
      value={adresse}
      onChangeText={(v) => { skriv(v); meld('') }}
      style={stil.felt}
    />
  )
  const status = !!feil && !opptatt && (
    <View accessibilityRole="alert" accessibilityLiveRegion="assertive" style={{ flexDirection: 'row', gap: 8 }}>
      <Icon name="info" size={18} color={FEIL} />
      <Tekst fet stil={{ color: FEIL, fontSize: 13.5, lineHeight: 19, flex: 1 }}>{feil}</Tekst>
    </View>
  )

  const tjener = vert(p.sist?.origin ?? '')
  const steg = punkter(side)
  const [tittel, ingress] =
    p.kalender ? ['Koble til Kalender', 'Se avtalene fra Skjold Kalender mellom påminnelsene. Dette er valgfritt.']
    : side === 'tilbake' ? ['Velkommen tilbake', 'Listene dine venter der du slapp.']
    : side === 'soknad' ? ['Ny konto', 'Søk, bli godkjent og logg inn.']
    : ['Tre ting å huske', 'Så er Huske klar til å huske resten.']

  /** Det åpne kontopunktet. */
  function konto() {
    if (side === 'kode')
      return (
        <PunktKort key="konto" nr={2} punkt="na" t={t} tittel="Godkjenn med kode" under={kode ? `Skriv koden på ${kode.vert}, og kom tilbake hit.` : `Huske henter en kode fra ${domene ?? 'Skjold'}.`}>
          {kode && (
            <>
              <View accessible accessibilityLabel={'Koden er ' + kode.kode.split('').join(' ')} style={{ flexDirection: 'row', gap: 6 }}>
                {kode.kode.split('').map((siffer, i) => (
                  <View key={i} style={[stil.siffer, i === 3 && { marginLeft: 8 }]}>
                    <Text allowFontScaling={false} style={{ color: t.onAcc, fontFamily: 'IBMPlexMono_500Medium', fontSize: 28 }}>{siffer}</Text>
                  </View>
                ))}
              </View>
              <Tekst stil={{ color: t.onAcc, fontSize: 13.5 }}>{'Gyldig i ' + igjen(kode.til - naa)}</Tekst>
            </>
          )}
          {status}
          {kode?.apnet || (parer && !kode)
            ? <View accessibilityLiveRegion="polite" style={[stil.vent]}><ActivityIndicator color={t.onAcc} /><Tekst fet stil={{ color: t.onAcc, fontSize: 15 }}>{kode ? 'Venter på godkjenning' : 'Henter kode'}</Tekst></View>
            : kode ? hoved('Åpne Skjold', apneSkjold) : hoved('Få ny kode', () => { feedback('action'); void kobleOS() })}
          {lenke('Logg inn på en annen måte', () => til('logg'), t.onAcc)}
        </PunktKort>
      )
    if (side === 'tilbake' && p.sist)
      return (
        <PunktKort key="konto" nr={2} punkt="na" t={t} tittel={p.sist.navn} under={tjener}>
          {hoved('Fortsett som ' + p.sist.navn.split(' ')[0], () => start(p.sist!.origin))}
          {status}
          {lenke('Bruk en annen konto', () => { p.annenKonto(); til('logg') }, t.onAcc)}
        </PunktKort>
      )
    return (
      <PunktKort key="konto" nr={2} punkt="na" t={t} tittel="Logg inn" under="Med Skjold-kontoen din.">
        {hoved('Logg inn med Skjold', () => start(), <SkjoldKontoMerke hoyde={16} farge="#FFFFFF" midt="#F0C46A" />)}
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {maate('key', 'Passnøkkel', 'Bruk passnøkkel', metodeFor('F2'))}
          {maate('qr', 'QR-kode', 'Skann QR-kode', metodeFor('F3'))}
          {maate('lock', 'Passord', 'Bruk passord og engangskode', metodeFor('F4'))}
        </View>
        {status}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: 8 }}>
          {!web && lenke('Godkjenn med kode', () => til('kode'), t.onAcc)}
          {lenke('Glemt passordet?', () => start(undefined, metodeFor('F7')), t.onAcc)}
        </View>
      </PunktKort>
    )
  }

  function soknadsliste() {
    const [send, godkjenn, inn] = trinn(soknad)
    const [navn, forklaring] = SOKNAD[soknad]
    return (
      <>
        <PunktKort key="send" nr={1} punkt={send} t={t} tittel={send === 'na' ? navn : 'Søknaden er sendt'} under={send === 'na' ? forklaring : domene ?? undefined}>
          {soknad === 'apnet' ? hoved('Ja, den er sendt', sendt) : hoved(soknad === 'ny' ? 'Åpne søknaden' : 'Søk på nytt', () => void sok())}
          {status}
          {soknad === 'apnet' && lenke('Åpne søknaden igjen', () => void sok(), t.onAcc)}
        </PunktKort>
        <PunktKort key="godkjenn" nr={2} punkt={godkjenn} t={t} tittel={godkjenn === 'na' ? navn : godkjenn === 'ferdig' ? 'Godkjent' : 'Eieren godkjenner'} under={godkjenn === 'na' ? forklaring : undefined}>
          {hoved('Prøv å logge inn', () => til('logg'))}
          {lenke('Send ny søknad', sokPaaNytt, t.onAcc)}
        </PunktKort>
        <PunktKort key="inn" nr={3} punkt={inn} t={t} tittel={inn === 'na' ? navn : 'Logg inn'} under={inn === 'na' ? forklaring : undefined}>
          {hoved('Logg inn', () => til('logg'))}
        </PunktKort>
        {kanSoke(soknad) && lenke('Jeg har allerede en konto', () => til('logg'))}
      </>
    )
  }

  function kalenderkort() {
    const skrive = side === 'domene'
    return (
      <PunktKort key="kalender" nr={1} punkt="na" t={t} tittel={skrive ? 'Adressen til Skjoldlab' : 'Finn Kalender'} under={skrive ? 'Serveren som har Kalender.' : 'Huske leter etter den med Skjold-kontoen din.'}>
        {skrive && felt('Skjoldlab-adresse', 'https://lab.eksempel.no', () => start(adresse))}
        {hoved(skrive ? 'Koble til' : 'Finn automatisk', () => (skrive ? start(adresse) : start()))}
        {status}
        {lenke(skrive ? 'Finn automatisk' : 'Skriv adressen selv', () => til(skrive ? 'logg' : 'domene'), t.onAcc)}
      </PunktKort>
    )
  }

  const liste = p.kalender ? kalenderkort() : side === 'soknad' ? soknadsliste() : (
    <>
      {steg[0] === 'na' ? (
        side === 'lokal' ? (
          <PunktKort key="domene" nr={1} punkt="na" t={t} tittel="Egen Huske-server" under="Koble rett til serveren, uten Skjold-domene.">
            {felt('Serveradresse', 'https://huske.eksempel.no', () => start(adresse))}
            {hoved('Koble til', () => start(adresse))}
            {status}
            {lenke('Bruk Skjold-domene', () => til('domene'), t.onAcc)}
          </PunktKort>
        ) : (
          // Domenet lagres i det delte lageret, så de andre Skjold-appene på enheten kjenner det.
          <PunktKort key="domene" nr={1} punkt="na" t={t} tittel="Skriv Skjold-domenet ditt" under="Du får det av den som eier serveren. Skjold-appene husker det etterpå.">
            {!domeneViaModul && felt('Skjold-domene', 'eksempel.no', () => void lagre())}
            {domeneViaModul && !!domene && <Tekst fet stil={{ color: t.onAcc, fontSize: 17 }}>{domene}</Tekst>}
            {hoved('Fortsett', () => void lagre())}
            {status}
            {domeneViaModul && !!domene && lenke('Endre domene', () => void lagre(true), t.onAcc)}
            {lenke('Bruk egen server', () => til('lokal'), t.onAcc)}
          </PunktKort>
        )
      ) : (
        <PunktKort
          key="domene" nr={1} punkt="ferdig" t={t} tittel="Skjold-domene" under={domene ?? (side === 'tilbake' ? tjener : undefined)}
          handling={side !== 'tilbake' && (
            <Pressable accessibilityRole="button" accessibilityLabel="Bytt Skjold-domene" disabled={p.opptatt} hitSlop={8} onPress={() => til('domene')} style={({ pressed }) => [stil.bytt, { backgroundColor: t.brikke, borderColor: t.linje, opacity: pressed ? 0.6 : 1 }]}>
              <Tekst fet maxFontSizeMultiplier={1.3} stil={{ color: t.ink, fontSize: 13 }}>Bytt</Tekst>
            </Pressable>
          )}
        />
      )}
      {steg[1] === 'na' ? konto() : <PunktKort key="konto" nr={2} punkt="venter" t={t} tittel="Logg inn" />}
      <PunktKort key="lister" nr={3} punkt="venter" t={t} tittel="Listene dine er klare" />
      {side === 'logg' && lenke(soknad === 'sendt' ? 'Se søknaden din' : 'Har du ikke konto? Søk om en', () => til('soknad'))}
    </>
  )

  const lukkbar = !!bak || p.oppsettFerdig || p.kalender
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <ScrollView
        bounces={false}
        automaticallyAdjustKeyboardInsets
        keyboardDismissMode="interactive"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ flexGrow: 1, alignItems: 'center', paddingTop: safe.top + 12, paddingBottom: safe.bottom + 16, paddingHorizontal: 16 }}
      >
        <View style={[{ width: '100%', maxWidth: 480, flexGrow: 1, gap: 22 }, bred && { maxWidth: 960, flexDirection: 'row', alignItems: 'center', gap: 56 }]}>
          <View style={[{ gap: 18 }, bred && { flex: 1 }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 48 }}>
              <Image accessible={false} source={require('./assets/icon.png')} style={{ width: 48, height: 48, borderRadius: 12 }} />
              {lukkbar && (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={bak ? 'Tilbake' : p.kalender ? 'Tilbake til Huske' : 'Lukk'}
                  onPress={tilbake}
                  style={({ pressed }) => [stil.rund, { backgroundColor: t.panel, opacity: pressed ? 0.7 : 1 }]}
                >
                  <Icon name={bak ? 'back' : 'close'} size={20} color={t.ink} />
                </Pressable>
              )}
            </View>
            <View style={{ gap: 8 }}>
              <Tekst fet accessibilityRole="header" maxFontSizeMultiplier={1.3} stil={{ color: t.ink, fontSize: 34, lineHeight: 40, letterSpacing: -1.2 }}>{tittel}</Tekst>
              <Tekst stil={{ color: t.dim, fontSize: 16, lineHeight: 23 }}>{ingress}</Tekst>
            </View>
          </View>
          <View style={[{ gap: 10, flexGrow: 1 }, bred && { flex: 1, flexGrow: 1 }]}>
            {/* Tomt til domenet er lest, så feltet ikke blinker forbi for den som alt har et domene. */}
            {(domene !== undefined || p.kalender || side === 'tilbake') && liste}
            <View style={{ flexGrow: 1 }} />
            {!p.kalender && (side === 'domene' || side === 'logg' || side === 'tilbake') && (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: 12 }}>
                {lenke('Bruk Huske uten konto', p.lokalt, t.dim)}
                {/* Demoen er isolert og uten konto. Den står bare på første skjerm, og ikke på Android. */}
                {forst && harDemo(Platform.OS) && lenke('Prøv demo', p.demo, t.dim)}
              </View>
            )}
          </View>
        </View>
      </ScrollView>
    </View>
  )
}

const stil = StyleSheet.create({
  ring: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  kort: { borderRadius: 26, borderWidth: 1, paddingHorizontal: 18, paddingVertical: 14 },
  hoved: { flexDirection: 'row', gap: 12, minHeight: 54, borderRadius: 27, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20, paddingVertical: 12 },
  vent: { flexDirection: 'row', gap: 12, minHeight: 54, alignItems: 'center', justifyContent: 'center' },
  lenke: { minHeight: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
  maate: { flex: 1, minHeight: 72, borderRadius: 20, backgroundColor: '#FFFFFF66', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 2, paddingVertical: 10 },
  siffer: { flex: 1, maxWidth: 52, height: 58, borderRadius: 14, backgroundColor: '#FFFFFF8C', alignItems: 'center', justifyContent: 'center' },
  felt: { minHeight: 54, borderRadius: 18, paddingHorizontal: 18, paddingVertical: 14, backgroundColor: '#FFFFFF', color: '#12131A', fontFamily: 'Sora_400Regular', fontSize: 17 },
  bytt: { minHeight: 36, borderRadius: 18, borderWidth: 1, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center' },
  rund: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
})

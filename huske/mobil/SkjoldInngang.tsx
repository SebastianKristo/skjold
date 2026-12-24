import React, { useEffect, useRef, useState } from 'react'
import {
  ActivityIndicator,
  Alert,
  Animated,
  Easing,
  Image,
  PanResponder,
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
  type ViewStyle,
} from 'react-native'
import { LinearGradient } from 'expo-linear-gradient'
import * as Secure from 'expo-secure-store'
import { useReducedMotion } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import Svg, { Circle, Defs, Path, RadialGradient, Rect, Stop } from 'react-native-svg'
import { domeneViaModul, harDemo, hentFraModul, kobleSkjoldOS, lagreDomene, lesDomene, metode as metodeFor, opprettKonto } from './innlogging'
import { MELDING } from './innloggingTekster'
import { SkjoldKontoMerke } from './SkjoldLoginKnapp'
import { feedback } from './feedback'
import { forrige, forsteSide, medDomene, tolkSist, vert, type Side, type Sist } from './inngang'

/*
 * Velkomst og innlogging for Huske, bygget etter Studio-originalene Velkomst.html og Innlogging.html.
 * Skjermene er vanlige React Native-flater. Selve godkjenningen skjer fortsatt i systemnettleseren
 * (PKCE) eller med paring mot Skjold OS. Appen ser aldri passordet.
 */

const aksent = '#478bff'
const dyp = '#273c9c'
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
}
export async function glemSist() {
  if (!web) await Secure.deleteItemAsync(nokkel).catch(() => {})
}

type Tema = ReturnType<typeof tema>
function tema(lys: boolean) {
  return lys
    ? { lys, ark: '#fffcf8', blekk: '#171822', dempet: '#575866', felt: '#eff0f3', kant: '#1723371c', hoved: '#17181f', hovedTekst: '#ffffff', feil: '#b3261e' }
    : { lys, ark: '#17181c', blekk: '#ffffff', dempet: '#b5bac6', felt: '#2b2c32', kant: '#ffffff1f', hoved: '#fafafa', hovedTekst: '#141419', feil: '#ff9d8f' }
}

function Tekst({ children, stil, fet, ...rest }: { children: React.ReactNode; stil?: TextStyle; fet?: boolean } & React.ComponentProps<typeof Text>) {
  return (
    <Text maxFontSizeMultiplier={1.6} {...rest} style={[{ fontFamily: fet ? 'Sora_600SemiBold' : 'Sora_400Regular' }, stil]}>
      {children}
    </Text>
  )
}

function Strek({ d, farge, storrelse = 22, tykk = 2 }: { d: string; farge: string; storrelse?: number; tykk?: number }) {
  return (
    <Svg width={storrelse} height={storrelse} viewBox="0 0 24 24" accessibilityElementsHidden importantForAccessibility="no">
      <Path d={d} stroke={farge} strokeWidth={tykk} strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </Svg>
  )
}
const pilTilbake = 'M19 12H5 M11 6l-6 6 6 6'
const pilFrem = 'M9 6l6 6-6 6'
const hake = 'M5 12.5l4.5 4.5L19 7'

function Merke({ u, lys, brikke }: { u: number; lys: boolean; brikke?: boolean }) {
  const pille = brikke || lys
  return (
    <View
      accessible
      accessibilityRole="header"
      accessibilityLabel="Skjold Huske"
      style={[
        { flexDirection: 'row', alignItems: 'center', gap: 2 * u, alignSelf: 'flex-start' },
        pille && { backgroundColor: '#111321eb', borderRadius: 18 * u, paddingVertical: 1.6 * u, paddingLeft: 2 * u, paddingRight: 3.5 * u },
      ]}
    >
      <Image accessible={false} source={require('./assets/icon.png')} style={{ width: (pille ? 7 : 9) * u, height: (pille ? 7 : 9) * u, borderRadius: 2 * u }} />
      <Tekst fet maxFontSizeMultiplier={1.2} stil={{ color: '#fff', fontSize: (pille ? 4.5 : 5.6) * u, letterSpacing: -0.6 }}>
        Huske
      </Tekst>
    </View>
  )
}

/** Arket med «I dag» som svever i velkomsten. Står stille ved redusert bevegelse. */
function Ark({ u, rolig }: { u: number; rolig: boolean }) {
  const t = useRef(new Animated.Value(0)).current
  useEffect(() => {
    if (rolig) return
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(t, { toValue: 1, duration: 5000, easing: Easing.inOut(Easing.ease), useNativeDriver: !web }),
        Animated.timing(t, { toValue: 0, duration: 5000, easing: Easing.inOut(Easing.ease), useNativeDriver: !web }),
      ])
    )
    loop.start()
    return () => loop.stop()
  }, [rolig, t])
  const flyt = rolig
    ? undefined
    : {
        transform: [
          { translateY: t.interpolate({ inputRange: [0, 1], outputRange: [2 * u, -2 * u] }) },
          { rotate: t.interpolate({ inputRange: [0, 1], outputRange: ['-4deg', '3deg'] }) },
        ],
      }
  return (
    <Animated.View accessible={false} importantForAccessibility="no-hide-descendants" style={[{ width: 68 * u, height: 61 * u }, flyt]}>
      <View
        style={{
          position: 'absolute', left: 6 * u, top: 3 * u, width: 55 * u, height: 54 * u, borderRadius: 5 * u, padding: 6 * u,
          backgroundColor: '#fff', transform: [{ rotate: '-8deg' }],
          shadowColor: '#030415', shadowOpacity: 0.3, shadowRadius: 5 * u, shadowOffset: { width: 0, height: 2 * u }, elevation: 12,
        }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 * u }}>
          <Strek d={hake} farge="#161728" storrelse={6 * u} tykk={3} />
          <Tekst fet allowFontScaling={false} stil={{ color: '#161728', fontSize: 6 * u, letterSpacing: -0.5 }}>I dag</Tekst>
        </View>
        {[100, 78, 100, 55].map((bredde, i) => (
          <View key={i} style={{ marginTop: 4 * u, height: 2.5 * u, borderRadius: 4 * u, width: (bredde + '%') as `${number}%`, backgroundColor: '#19172631' }} />
        ))}
      </View>
      <View
        pointerEvents="none"
        style={{ position: 'absolute', left: 6 * u, top: 3 * u, width: 55 * u, height: 54 * u, borderRadius: 5 * u, backgroundColor: aksent, opacity: 0.24, transform: [{ rotate: '9deg' }] }}
      />
    </Animated.View>
  )
}

/** Dra eller trykk for å logge inn. Skjermlesere og tastatur bruker den som en vanlig knapp. */
function Skyver({ u, lys, opptatt, rolig, go }: { u: number; lys: boolean; opptatt: boolean; rolig: boolean; go: () => void }) {
  const hoyde = Math.max(56, 17 * u)
  const [bredde, maal] = useState(0)
  const x = useRef(new Animated.Value(0)).current
  const hint = useRef(new Animated.Value(0)).current
  const vei = Math.max(0, bredde * 0.28 - 2.4 * u)
  const naa = useRef({ vei, opptatt, go })
  naa.current = { vei, opptatt, go }
  useEffect(() => {
    if (rolig) return
    const loop = Animated.loop(Animated.timing(hint, { toValue: 1, duration: 2300, easing: Easing.inOut(Easing.ease), useNativeDriver: !web }))
    loop.start()
    return () => loop.stop()
  }, [rolig, hint])
  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => !naa.current.opptatt,
      onMoveShouldSetPanResponder: (_, g) => !naa.current.opptatt && Math.abs(g.dx) > Math.abs(g.dy),
      onPanResponderMove: (_, g) => x.setValue(Math.max(0, Math.min(naa.current.vei, g.dx))),
      onPanResponderRelease: (_, g) => {
        const trykk = Math.abs(g.dx) < 6 && Math.abs(g.dy) < 6
        const fullfort = naa.current.vei > 0 && g.dx >= naa.current.vei * 0.6
        Animated.timing(x, { toValue: 0, duration: 240, easing: Easing.out(Easing.ease), useNativeDriver: false }).start()
        if (trykk || fullfort) naa.current.go()
      },
      onPanResponderTerminate: () => x.setValue(0),
    })
  ).current
  return (
    <View
      {...pan.panHandlers}
      onLayout={(e) => maal(e.nativeEvent.layout.width)}
      accessible
      accessibilityRole="button"
      accessibilityLabel="Logg inn med Skjold"
      accessibilityHint="Åpner innloggingen"
      accessibilityState={{ disabled: opptatt, busy: opptatt }}
      accessibilityActions={[{ name: 'activate' }]}
      onAccessibilityAction={() => !opptatt && go()}
      // @ts-expect-error Tastatur på nett.
      onKeyDown={web ? (e: { key: string }) => (e.key === 'Enter' || e.key === ' ') && !opptatt && go() : undefined}
      tabIndex={0}
      style={{ height: hoyde, borderRadius: hoyde / 2, padding: 1.2 * u, backgroundColor: lys ? '#202127' : '#ffffff32', flexDirection: 'row', alignItems: 'center', opacity: opptatt ? 0.7 : 1 }}
    >
      <Animated.View
        style={{
          width: '72%', height: '100%', borderRadius: hoyde / 2, backgroundColor: '#fff', flexDirection: 'row', alignItems: 'center',
          justifyContent: 'center', gap: 2.4 * u, paddingHorizontal: 3 * u, transform: [{ translateX: x }],
        }}
      >
        {opptatt ? <ActivityIndicator color="#101014" /> : <SkjoldKontoMerke hoyde={Math.max(14, 4.6 * u)} farge="#111219" midt="#F0C46A" />}
        <Tekst fet numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.3} stil={{ color: '#101014', fontSize: Math.max(13, 4.25 * u), letterSpacing: -0.5, flexShrink: 1 }}>
          Logg inn med Skjold
        </Tekst>
      </Animated.View>
      <View pointerEvents="none" style={{ position: 'absolute', right: 5.5 * u, flexDirection: 'row' }}>
        {[0, 1, 2].map((i) => (
          <Animated.View
            key={i}
            style={{
              opacity: rolig
                ? 1 - i * 0.25
                : hint.interpolate({ inputRange: [0, 0.08 * i + 0.01, 0.08 * i + 0.16, 0.08 * i + 0.34, 1], outputRange: [0.42, 0.42, 1, 0.42, 0.42], extrapolate: 'clamp' }),
            }}
          >
            <Strek d={pilFrem} farge="#fff" storrelse={Math.max(18, 5.4 * u)} tykk={2.6} />
          </Animated.View>
        ))}
      </View>
    </View>
  )
}

function Bakgrunn({ lys, bredde, hoyde }: { lys: boolean; bredde: number; hoyde: number }) {
  if (lys) return <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: '#fffcf8' }]} />
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <LinearGradient colors={['#090b14', dyp, '#090b14']} locations={[0, 0.65, 1]} start={{ x: 0.42, y: 0 }} end={{ x: 0.58, y: 1 }} style={StyleSheet.absoluteFill} />
      <Svg width={bredde} height={hoyde} style={StyleSheet.absoluteFill}>
        <Defs>
          <RadialGradient id="inngangLys" cx="60%" cy="62%" rx="62%" ry="34%">
            <Stop offset="0" stopColor={aksent} stopOpacity={0.52} />
            <Stop offset="1" stopColor={aksent} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect width={bredde} height={hoyde} fill="url(#inngangLys)" />
      </Svg>
    </View>
  )
}

/** Toppfeltet på innloggingssidene: en sjekkliste på blå bunn. */
function Topp({ u, bredde, topp }: { u: number; bredde: number; topp: number }) {
  const hoyde = 54 * u + topp
  return (
    <View style={{ height: hoyde, borderBottomLeftRadius: 9 * u, borderBottomRightRadius: 9 * u, overflow: 'hidden' }}>
      <LinearGradient colors={['#141c52', '#2f5fd6', '#1a2466']} locations={[0, 0.55, 1]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
      <Svg width={bredde} height={hoyde} style={StyleSheet.absoluteFill} pointerEvents="none">
        <Defs>
          <RadialGradient id="toppLys" cx="38%" cy="100%" rx="60%" ry="80%">
            <Stop offset="0" stopColor={aksent} stopOpacity={0.9} />
            <Stop offset="1" stopColor={aksent} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect width={bredde} height={hoyde} fill="url(#toppLys)" />
        <Circle cx={bredde * 0.2} cy={hoyde * 0.1} r={bredde * 0.6} stroke="#ffffff1c" strokeWidth={1} fill="none" />
        <Circle cx={bredde * 0.95} cy={hoyde * 1.2} r={bredde * 0.55} stroke="#ffffff1c" strokeWidth={1} fill="none" />
      </Svg>
      <View style={{ flex: 1, paddingTop: topp, alignItems: 'center', justifyContent: 'center' }} accessible={false} importantForAccessibility="no-hide-descendants">
        <View style={{ width: 40 * u, backgroundColor: '#fff', borderRadius: 4 * u, paddingVertical: 4 * u, paddingHorizontal: 4.5 * u, gap: 3.2 * u, marginTop: 9 * u }}>
          {[23, 19, 16].map((lengde, i) => (
            <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 3 * u }}>
              <View style={{ width: 4.6 * u, height: 4.6 * u, borderRadius: 1.3 * u, backgroundColor: aksent, alignItems: 'center', justifyContent: 'center' }}>
                <Strek d={hake} farge="#fff" storrelse={3.8 * u} tykk={3.4} />
              </View>
              <View style={{ width: lengde * u, height: 1.5 * u, borderRadius: u, backgroundColor: '#c3d0f0' }} />
            </View>
          ))}
        </View>
      </View>
    </View>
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

export function SkjoldInngang(p: InngangProps) {
  const vindu = useWindowDimensions()
  const safe = useSafeAreaInsets()
  const lys = useColorScheme() === 'light'
  const rolig = useReducedMotion()
  const f = tema(lys)
  const [side, vis] = useState<Side>(() => forsteSide(p.kalender, p.sist, p.oppsettFerdig))
  // Skjold-domenet leses fra det delte lageret. undefined betyr at det ikke er lest ennå.
  const [domene, settDomene] = useState<string | null | undefined>(undefined)
  const harDomene = domene !== null
  useEffect(() => {
    let aktiv = true
    void lesDomene().then((d) => {
      if (!aktiv) return
      settDomene(d)
      if (!d) vis((s) => medDomene(s, p.kalender, false))
    })
    return () => { aktiv = false }
  }, [])
  const [adresse, skriv] = useState('')
  const [lokalFeil, meld] = useState('')
  const [parer, par] = useState(false)
  const paring = useRef<AbortController | null>(null)
  useEffect(() => () => paring.current?.abort(), [])
  // Lagret konto leses asynkront. Bytt til gjenopptakelse hvis den kommer mens velkomsten står.
  useEffect(() => {
    if (p.sist && !p.kalender && side === 'velkomst') vis('tilbake')
  }, [p.sist])

  // Studio-flaten er 9:18,8. Kolonnen følger høyden på lave skjermer, så velkomsten får plass uten rulling.
  const kolonne = Math.min(vindu.width, 480, Math.max(280, vindu.height / 1.95))
  const u = kolonne / 100
  const opptatt = p.opptatt || parer
  const feil = lokalFeil || p.feil
  const bak = forrige(side, p.kalender, p.sist, p.oppsettFerdig, harDomene)
  const forst = !bak
  const demo = harDemo(Platform.OS) && !p.kalender

  function til(neste: Side) {
    feedback('choice')
    meld('')
    p.nullstill()
    const maal = medDomene(neste, p.kalender, harDomene)
    skriv(maal === 'server' && !p.kalender ? domene ?? '' : '')
    paring.current?.abort()
    vis(maal)
  }
  async function lagre(endre = false) {
    // Android: den delte innloggingsmodulen eier domenet og spør i sin egen dialog.
    const svar = domeneViaModul ? await hentFraModul(endre) : await lagreDomene(adresse)
    if ('feil' in svar) return svar.feil === 'avbrutt' ? undefined : meld(MELDING[svar.feil])
    settDomene(svar.domene)
    feedback('choice')
    meld('')
    skriv('')
    vis(p.sist ? 'tilbake' : 'start')
  }
  async function konto() {
    const svar = await opprettKonto()
    if (svar !== 'ok' && svar !== 'avbrutt') meld(MELDING[svar])
  }
  const visKode = (kode: string, vertsnavn: string) =>
    new Promise<boolean>((svar) => {
      Alert.alert('Koden din er ' + kode, 'Skriv inn koden på ' + vertsnavn + ' og gå tilbake til appen. Den er gyldig i tre minutter.', [
        { text: 'Avbryt', style: 'cancel', onPress: () => svar(false) },
        { text: 'Åpne Skjold', onPress: () => svar(true) },
      ], { cancelable: false })
    })
  function tilbake() {
    if (opptatt && !parer) return
    if (bak) til(bak)
    else {
      paring.current?.abort()
      p.lokalt()
    }
  }
  function start(a?: string, metode?: string) {
    feedback('action')
    meld('')
    p.logginn(a, metode)
  }
  async function kobleOS() {
    if (paring.current) return
    const kontroll = new AbortController()
    paring.current = kontroll
    par(true)
    meld('')
    try {
      const svar = await kobleSkjoldOS(kontroll.signal, visKode)
      if (svar !== 'ok' && svar !== 'avbrutt') meld(MELDING[svar])
    } finally {
      if (paring.current === kontroll) paring.current = null
      par(false)
    }
  }

  const hoved = (tittel: string, go: () => void) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={tittel}
      accessibilityState={{ disabled: opptatt, busy: opptatt }}
      disabled={opptatt}
      onPress={go}
      style={({ pressed }) => [stil.hoved, { minHeight: Math.max(52, 14 * u), backgroundColor: f.hoved, opacity: opptatt ? 0.6 : pressed ? 0.85 : 1 }, pressed && { transform: [{ scale: 0.98 }] }]}
    >
      {opptatt ? <ActivityIndicator color={f.hovedTekst} /> : <Tekst fet stil={{ color: f.hovedTekst, fontSize: 16, textAlign: 'center' }}>{tittel}</Tekst>}
    </Pressable>
  )
  const lenke = (tittel: string, go: () => void) => (
    <Pressable key={tittel} accessibilityRole="button" accessibilityLabel={tittel} disabled={opptatt} onPress={() => { feedback('choice'); go() }} style={({ pressed }) => [stil.lenke, { opacity: opptatt ? 0.45 : pressed ? 0.6 : 1 }]}>
      <Tekst fet stil={{ color: f.blekk, fontSize: 15, textAlign: 'center' }}>{tittel}</Tekst>
    </Pressable>
  )
  const valg = (tittel: string, go: () => void) => (
    <Pressable
      key={tittel}
      accessibilityRole="button"
      accessibilityLabel={tittel}
      disabled={opptatt}
      onPress={() => { feedback('choice'); go() }}
      style={({ pressed }) => [stil.valg, { backgroundColor: f.felt, borderColor: f.kant, opacity: opptatt ? 0.45 : pressed ? 0.7 : 1 }]}
    >
      <Tekst fet stil={{ color: f.blekk, fontSize: 15, flex: 1 }}>{tittel}</Tekst>
      <Strek d={pilFrem} farge={f.blekk} storrelse={18} tykk={2.4} />
    </Pressable>
  )
  const felt = (etikett: string, plassholder: string, send: () => void) => (
    <View style={{ gap: 8 }}>
      <Tekst fet stil={{ color: f.blekk, fontSize: 14 }}>{etikett}</Tekst>
      <TextInput
        accessibilityLabel={etikett}
        autoCorrect={false}
        autoCapitalize="none"
        keyboardType="url"
        returnKeyType="go"
        editable={!opptatt}
        onSubmitEditing={send}
        placeholder={plassholder}
        placeholderTextColor={f.dempet}
        value={adresse}
        onChangeText={(v) => { skriv(v); meld('') }}
        style={[stil.felt, { backgroundColor: f.felt, borderColor: f.kant, color: f.blekk }]}
      />
    </View>
  )
  const status = (
    <>
      {opptatt && (
        <Tekst accessibilityLiveRegion="polite" stil={{ color: f.dempet, fontSize: 14, textAlign: 'center' }}>
          {parer ? 'Venter på godkjenning i Skjold OS …' : 'Kobler til …'}
        </Tekst>
      )}
      {!!feil && !opptatt && (
        <View accessibilityRole="alert" accessibilityLiveRegion="assertive">
          <Tekst stil={{ color: f.feil, fontSize: 14, lineHeight: 20 }}>{feil}</Tekst>
        </View>
      )}
    </>
  )

  if (side === 'velkomst') {
    const andre = (
      <>
        <Pressable accessibilityRole="button" accessibilityLabel="Andre måter å komme i gang på" disabled={opptatt} onPress={() => til('start')} style={({ pressed }) => [stil.lenke, { opacity: pressed ? 0.6 : 1 }]}>
        <Tekst fet stil={{ color: f.blekk, fontSize: Math.max(14, 3.7 * u), textAlign: 'center' }}>Andre måter å komme i gang på</Tekst>
        </Pressable>
        {/* Demoen er isolert og uten konto. Den står bare på første skjerm, og ikke på Android. */}
        {demo && <Pressable accessibilityRole="button" accessibilityLabel="Prøv demo" disabled={opptatt} onPress={p.demo} style={({ pressed }) => [stil.lenke, { opacity: pressed ? 0.6 : 1 }]}>
          <Tekst stil={{ color: f.blekk, fontSize: Math.max(13, 3.4 * u), textAlign: 'center' }}>Prøv demo</Tekst>
        </Pressable>}
      </>
    )
    const skyver = <Skyver u={u} lys={lys} opptatt={opptatt} rolig={rolig} go={() => til('logg')} />
    return (
      <View style={{ flex: 1, backgroundColor: lys ? '#fffcf8' : '#090b14' }}>
        <Bakgrunn lys={lys} bredde={vindu.width} hoyde={vindu.height} />
        <ScrollView bounces={false} contentContainerStyle={{ flexGrow: 1, alignItems: 'center' }}>
          {lys ? (
            <View style={{ width: '100%', flexGrow: 1, alignItems: 'center' }}>
              <View style={{ width: '100%', height: Math.min(vindu.height * 0.54, 100 * u) + safe.top, borderBottomLeftRadius: 9 * u, borderBottomRightRadius: 9 * u, overflow: 'hidden' }}>
                <LinearGradient colors={[aksent, '#3b62c4']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
                <View style={{ width: kolonne, alignSelf: 'center', paddingTop: safe.top + 5 * u, paddingHorizontal: 6 * u }}>
                  <Merke u={u} lys />
                </View>
                <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
                  <Ark u={u} rolig={rolig} />
                </View>
              </View>
              <View style={{ width: kolonne, flexGrow: 1, paddingHorizontal: 6 * u, paddingTop: 7 * u, paddingBottom: safe.bottom + 3 * u, gap: 3 * u }}>
                <Tekst fet accessibilityRole="header" maxFontSizeMultiplier={1.3} stil={{ color: f.blekk, fontSize: 8.5 * u, lineHeight: 9.4 * u, letterSpacing: -1.4 }}>
                  Husk det som teller
                </Tekst>
                <Tekst stil={{ color: '#535362', fontSize: Math.max(14, 3.7 * u), lineHeight: Math.max(20, 5.4 * u) }}>
                  Få oversikt over dagens oppgaver og påminnelser.
                </Tekst>
                {status}
                <View style={{ flexGrow: 1, minHeight: 4 * u }} />
                {skyver}
                {andre}
              </View>
            </View>
          ) : (
            <View style={{ width: kolonne, flexGrow: 1, paddingTop: safe.top + 5 * u, paddingHorizontal: 6 * u, paddingBottom: safe.bottom + 5 * u }}>
              <Merke u={u} lys={false} />
              <View accessible accessibilityRole="header" accessibilityLabel="Husk det som teller" style={{ marginTop: 7 * u }}>
                <View style={stil.linje}>
                  <Tekst fet allowFontScaling={false} stil={{ color: '#fff', fontSize: 14 * u, lineHeight: 15 * u, letterSpacing: -3 }}>Husk</Tekst>
                  <View style={{ width: 31 * u, height: 13 * u, borderRadius: 18 * u, backgroundColor: '#f8f6ff', alignItems: 'center', justifyContent: 'center', marginLeft: 3 * u }}>
                    <Strek d={hake} farge="#11131a" storrelse={8 * u} tykk={3.2} />
                  </View>
                </View>
                <View style={stil.linje}>
                  <View style={{ width: 13 * u, height: 13 * u, borderRadius: 18 * u, backgroundColor: aksent, alignItems: 'center', justifyContent: 'center', marginRight: 3 * u }}>
                    <Strek d="M12 4a8 8 0 1 0 8 8 M12 4v8h8 M12 4a8 8 0 0 1 8 8" farge="#11131a" storrelse={8 * u} tykk={2.6} />
                  </View>
                  <Tekst fet allowFontScaling={false} stil={{ color: '#fff', fontSize: 14 * u, lineHeight: 15 * u, letterSpacing: -3 }}>det som</Tekst>
                </View>
                <Tekst fet allowFontScaling={false} stil={{ color: '#fff', fontSize: 14 * u, lineHeight: 15 * u, letterSpacing: -3 }}>teller</Tekst>
              </View>
              <View style={{ flexGrow: 1, minHeight: 66 * u, alignItems: 'center', justifyContent: 'center' }}>
                <Ark u={u} rolig={rolig} />
              </View>
              <View style={{ gap: 2 * u }}>
                {status}
                {andre}
                {skyver}
              </View>
            </View>
          )}
        </ScrollView>
      </View>
    )
  }

  const server = vert(p.sist?.origin ?? '')
  const tekster: Record<Exclude<Side, 'velkomst'>, [string, string]> = {
    start: ['Velg innlogging', 'Velg hvordan du vil koble til Skjold Huske.'],
    logg: p.kalender
      ? ['Koble til Kalender', 'Hent avtaler fra Skjold Kalender via Skjoldlab. Dette er valgfritt.']
      : ['Logg inn med Skjold', server ? 'Fortsett til Skjold Huske på ' + server + '.' : 'Fortsett til Skjold Huske.'],
    metoder: ['Hvordan vil du logge inn?', server || 'Godkjenningen åpnes i en sikker nettleser.'],
    server: p.kalender
      ? ['Finn Skjoldlab', 'Skriv inn adressen til Skjoldlab-serveren som har Kalender.']
      : ['Ditt Skjold-domene', 'Skriv domenet du fikk av servereieren. Du skriver det bare én gang, så husker Skjold-appene det.'],
    lokal: ['Bruk lokal server', 'Koble rett til Huske-serveren din.'],
    os: ['Koble til Skjold OS', 'Du får en kode i appen og godkjenner den på ' + (domene || 'Skjold-domenet ditt') + '.'],
    tilbake: ['Velkommen tilbake', 'Skjold Huske kan bruke kontoen fra ' + (server || 'forrige innlogging') + '.'],
  }
  const [tittel, ingress] = tekster[side]

  return (
    <View style={{ flex: 1, backgroundColor: f.ark }}>
      <ScrollView
        bounces={false}
        automaticallyAdjustKeyboardInsets
        keyboardDismissMode="interactive"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ flexGrow: 1, alignItems: 'center' }}
      >
        <View style={{ width: '100%' }}>
          <Topp u={u} bredde={vindu.width} topp={safe.top} />
          <View style={{ position: 'absolute', top: safe.top + 4 * u, left: 0, right: 0, alignItems: 'center' }}>
            <View style={{ width: kolonne, paddingHorizontal: 5 * u }}>
              <Merke u={u} lys={lys} brikke />
            </View>
          </View>
        </View>
        <View style={{ width: kolonne, flexGrow: 1, paddingHorizontal: 6 * u, paddingTop: 5 * u, paddingBottom: safe.bottom + 5 * u, gap: 14 }}>
          {(bak || p.oppsettFerdig || p.kalender) && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={bak ? 'Tilbake' : p.kalender ? 'Tilbake til Huske' : 'Lukk'}
              onPress={tilbake}
              style={({ pressed }) => [stil.tilbake, { backgroundColor: lys ? '#eef1f8' : '#242529', borderColor: f.kant, opacity: pressed ? 0.7 : 1 }]}
            >
              <Strek d={pilTilbake} farge={f.blekk} storrelse={18} />
              <Tekst fet stil={{ color: f.blekk, fontSize: 14 }}>{bak ? 'Tilbake' : p.kalender ? 'Til Huske' : 'Lukk'}</Tekst>
            </Pressable>
          )}
          <View style={{ gap: 6 }}>
            <Tekst fet accessibilityRole="header" maxFontSizeMultiplier={1.3} stil={{ color: f.blekk, fontSize: Math.max(26, 7 * u), letterSpacing: -1.2 }}>
              {tittel}
            </Tekst>
            <Tekst stil={{ color: f.dempet, fontSize: 15, lineHeight: 22 }}>{ingress}</Tekst>
          </View>

          {side === 'start' && (
            <View style={{ gap: 10 }}>
              {valg('Logg inn med Skjold', () => til('logg'))}
              {valg('Finn eller bytt server', () => til('server'))}
              {valg('Opprett konto', () => void konto())}
              {valg('Glemt passordet?', () => start(undefined, metodeFor('F7')))}
              {valg('Fortsett lokalt', p.lokalt)}
              {status}
            </View>
          )}

          {side === 'logg' && (
            <View style={{ gap: 12 }}>
              {hoved('Fortsett →', () => (p.kalender ? start() : til('metoder')))}
              {status}
              {p.kalender && lenke('Skriv adressen selv', () => til('server'))}
              {!p.kalender && lenke('Opprett konto', () => void konto())}
              {!p.kalender && lenke('Glemt passordet?', () => start(undefined, metodeFor('F7')))}
            </View>
          )}

          {side === 'metoder' && (
            <View style={{ gap: 10 }}>
              {valg('Bruk passnøkkel', () => start(undefined, metodeFor('F2')))}
              {valg('Skann QR-kode', () => start(undefined, metodeFor('F3')))}
              {status}
              {lenke('Bruk passord og kode', () => start(undefined, metodeFor('F4')))}
              {!web && lenke('Koble til via Skjold OS', () => til('os'))}
              {lenke('Bytt konto', () => til('logg'))}
            </View>
          )}

          {side === 'server' && p.kalender && (
            <View style={{ gap: 12 }}>
              {felt('Skjoldlab-adresse', 'https://lab.eksempel.no', () => start(adresse))}
              {hoved('Fortsett →', () => start(adresse))}
              {status}
              {lenke('Finn server automatisk', () => start())}
            </View>
          )}

          {side === 'server' && !p.kalender && (
            <View style={{ gap: 12 }}>
              {/* Domenet lagres i det delte lageret, så de andre Skjold-appene på enheten kjenner det. */}
              {!domeneViaModul && felt('Skjold-domene', 'eksempel.no', () => void lagre())}
              {domeneViaModul && !!domene && <Tekst fet stil={{ color: f.blekk, fontSize: 16 }}>{domene}</Tekst>}
              {hoved('Fortsett →', () => void lagre())}
              {status}
              {domeneViaModul && !!domene && lenke('Endre domene', () => void lagre(true))}
              {lenke('Bruk lokal server', () => til('lokal'))}
              {forst && demo && lenke('Prøv demo', p.demo)}
            </View>
          )}

          {side === 'lokal' && (
            <View style={{ gap: 12 }}>
              {felt('Serveradresse', 'https://huske.eksempel.no', () => start(adresse))}
              {hoved('Koble til', () => start(adresse))}
              {status}
              {lenke('Tilbake til Skjold-domenet', () => til('server'))}
            </View>
          )}

          {side === 'os' && (
            <View style={{ gap: 12 }}>
              {hoved('Fortsett med Skjold OS', () => void kobleOS())}
              {status}
              {parer && lenke('Avbryt', () => paring.current?.abort())}
              {lenke('Bytt domene', () => til('server'))}
            </View>
          )}

          {side === 'tilbake' && p.sist && (
            <View style={{ gap: 12 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
                <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: lys ? '#bcd3ff' : '#2d4687', alignItems: 'center', justifyContent: 'center' }}>
                  <Tekst fet allowFontScaling={false} stil={{ color: f.blekk, fontSize: 16 }}>{p.sist.navn.slice(0, 1).toUpperCase()}</Tekst>
                </View>
                <Tekst fet stil={{ color: f.blekk, fontSize: 15, flexShrink: 1 }}>{p.sist.navn}</Tekst>
              </View>
              {hoved('Fortsett som ' + p.sist.navn, () => start(p.sist!.origin))}
              {status}
              {lenke('Bruk en annen konto', () => { p.annenKonto(); til('logg') })}
              {lenke('Bytt domene', () => til('server'))}
            </View>
          )}
        </View>
      </ScrollView>
    </View>
  )
}

const stil = StyleSheet.create({
  linje: { flexDirection: 'row', alignItems: 'center' } as ViewStyle,
  hoved: { borderRadius: 40, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20, paddingVertical: 12 },
  lenke: { minHeight: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
  valg: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 54, borderRadius: 27, borderWidth: 1, paddingVertical: 10, paddingHorizontal: 20 },
  felt: { borderRadius: 16, borderWidth: 1, paddingHorizontal: 16, paddingVertical: 14, fontFamily: 'Sora_400Regular', fontSize: 16 },
  tilbake: { flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start', minHeight: 44, borderRadius: 22, borderWidth: 1, paddingHorizontal: 16 },
})

// Velkomsten: tre korte steg. Hakene tegnes etter hverandre, og så spretter sirkelen på plass.
import React, { useEffect, useState } from 'react'
import { BackHandler, Image, ScrollView, View, useWindowDimensions } from 'react-native'
import Animated, { Easing, useAnimatedProps, useSharedValue, withDelay, withSequence, withTiming } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import Svg, { Circle, G, Path, Rect } from 'react-native-svg'
import { FARGER } from '../modell'
import { butikk } from '../lager'
import { beOmTillatelse } from '../varsler'
import { useH } from './kontekst'
import { Ik, Kort, Linje, Rk, SkjoldLogo, Stor, T, TekstKnapp, rad, useTema } from './sett'
import { tid } from './tid'

const APath = Animated.createAnimatedComponent(Path), AG = Animated.createAnimatedComponent(G)
const MYK = Easing.bezier(0.4, 0, 0.6, 1)
function Hake({ d, lengde, start, varighet, farge, bredde, ro }: { d: string; lengde: number; start: number; varighet: number; farge: string; bredde: number; ro: boolean }) {
  const p = useSharedValue(ro ? 1 : 0)
  useEffect(() => { if (!ro) p.value = withDelay(start, withTiming(1, { duration: varighet, easing: MYK })) }, [])
  const props = useAnimatedProps(() => ({ strokeDashoffset: lengde * (1 - p.value), strokeOpacity: p.value > 0 ? 1 : 0 }))
  return <APath d={d} stroke={farge} strokeWidth={bredde} strokeLinecap="round" strokeLinejoin="round" fill="none" strokeDasharray={[lengde, lengde]} animatedProps={props} />
}
export function Illustrasjon({ hoyde, ro }: { hoyde: number; ro: boolean }) {
  const s = useSharedValue(1)
  useEffect(() => { if (!ro) s.value = withDelay(1090, withSequence(withTiming(1.085, { duration: 115, easing: MYK }), withTiming(0.98, { duration: 119, easing: MYK }), withTiming(1, { duration: 126, easing: MYK }))) }, [])
  const sprett = useAnimatedProps(() => ({ transform: [{ translateX: 234 }, { translateY: 110 }, { scale: s.value }, { translateX: -234 }, { translateY: -110 }] }) as object)
  return (
    <Svg width="100%" height={hoyde} viewBox="0 0 320 170" fill="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <G transform="rotate(-9 160 90)">
        <Rect x="66" y="22" width="188" height="128" rx="24" fill="#92A9FF" /><Rect x="56" y="12" width="188" height="128" rx="24" fill="#FFFFFF" />
        <Path stroke="#1D3DF2" strokeWidth="7" strokeLinecap="round" d="M108 48h94M108 77h62" /><Path stroke="#C4CEFA" strokeWidth="7" strokeLinecap="round" d="M108 106h77" />
        <Hake ro={ro} d="m76 47 5 5 10-12" lengde={23} start={180} varighet={240} farge="#1D3DF2" bredde={3} /><Hake ro={ro} d="m76 76 5 5 10-12" lengde={23} start={430} varighet={240} farge="#1D3DF2" bredde={3} />
        <Circle cx="83" cy="106" r="7" stroke="#1D3DF2" strokeWidth="3" />
      </G>
      <AG animatedProps={sprett}><Circle cx="234" cy="110" r="48" fill="#FFD84A" /><Hake ro={ro} d="m211 110 16 16 31-34" lengde={69} start={710} varighet={380} farge="#101114" bredde={10} /></AG>
      <Path d="m38 42-12-9m18-3-4-15m-8 39-15-1m252-25 12-12m-3 23 17-3" stroke="#FFD84A" strokeWidth="5" strokeLinecap="round" />
    </Svg>
  )
}
const VALG = [['Hjem', 'hjem'], ['Familie', 'folk'], ['Ærend', 'handle'], ['Jobb', 'jobb'], ['Trening', 'hjerte'], ['Reise', 'fjell'], ['Bilen', 'bil']]
export function Velkomst({ steg, sett, ferdig }: { steg: number; sett: (n: number) => void; ferdig: () => void }) {
  const h = useH(), t = useTema(), safe = useSafeAreaInsets(), v = useWindowDimensions(), { valg, velg } = h
  const [lister, velgL] = useState(new Set<string>())
  useEffect(() => { const x = BackHandler.addEventListener('hardwareBackPress', () => { if (h.oeverst() || h.dialogApen() || !steg) return false; sett(steg - 1); return true }); return () => x.remove() })
  // En konto har listene sine fra før. Da er det ingenting å velge.
  const harLister = h.l.list.some((x) => !x.inbox), siste = harLister ? 1 : 2
  const slutt = () => { butikk.lagLister(VALG.flatMap(([navn, ikon], i) => (lister.has(navn) ? [{ navn, ikon, farge: FARGER[i % FARGER.length] }] : []))); ferdig() }
  const fram = async () => { if (steg === 1 && valg.varsler) await beOmTillatelse().catch(() => false); steg >= siste ? slutt() : sett(steg + 1) }
  return (
    <View testID="velkomst" style={{ flex: 1, backgroundColor: t.bg }}>
      <ScrollView bounces={false} showsVerticalScrollIndicator={false} contentContainerStyle={{ flexGrow: 1 }}>
        <View style={{ backgroundColor: t.hode, borderBottomLeftRadius: 34, borderBottomRightRadius: 34, paddingTop: safe.top + 12, paddingHorizontal: 24, paddingBottom: 30 }}>
          <View style={[rad, { minHeight: 48, justifyContent: 'space-between' }]}>
            {steg ? <Rk ik="til" navn="Tilbake" art="hode" go={() => sett(steg - 1)} /> : <View style={[rad, { gap: 9 }]}><Image source={require('../assets/icon.png')} accessible={false} style={{ width: 32, height: 32, borderRadius: 9 }} /><T s={22} f c="#FFFFFF">Huske</T></View>}
            <View accessible accessibilityLabel={'Steg ' + (steg + 1) + ' av ' + (siste + 1)} style={[rad, { gap: 7 }]}>{Array.from({ length: siste + 1 }, (_, i) => <View key={i} style={{ width: i === steg ? 26 : 8, height: 7, borderRadius: 4, backgroundColor: i === steg ? '#FFFFFF' : '#FFFFFF66' }} />)}</View>
          </View>
          {steg === 0 && <View style={{ marginTop: 6 }}><Illustrasjon hoyde={Math.min(230, Math.max(120, v.height * 0.23))} ro={h.rolig} /></View>}
          <T s={31} f c="#FFFFFF" accessibilityRole="header" stil={{ marginTop: 18 }}>{['Husk det som teller.', 'Når vil du få beskjed?', 'Velg listene dine'][steg]}</T>
          <T s={17} c="#DDE3FF" stil={{ marginTop: 8 }}>{['Skriv som du snakker. Huske finner dato og tid for deg.', 'Fullfør eller utsett en oppgave rett fra varselet.', 'Velg det du trenger. Du kan alltid lage flere senere.'][steg]}</T>
        </View>
        <View style={{ padding: 18, gap: 10, width: '100%', maxWidth: 560, alignSelf: 'center' }}>
          {steg === 0 && <Kort>{[['bjelle', 'Få påminnelser når du trenger dem'], ['kal', 'Få oversikt over dagen'], ['hake', 'Samle alt på ett sted']].map(([ik, x], i) => <Linje key={x} foran={<Ik n={ik} c={t.tone} />} tekst={x} siste={i === 2} />)}</Kort>}
          {steg === 1 && <><Kort><Linje ik="bjelle" tekst="Varsler i Huske" siste={!valg.varsler} bryter={valg.varsler} go={() => velg({ varsler: !valg.varsler })} />{valg.varsler && <Linje ik="sol" tekst="Uten klokkeslett" verdi={tid(valg.heldag)} siste go={() => h.meny('Uten klokkeslett', ['07:00', '08:00', '09:00', '10:00', '12:00', '18:00'].map((x) => ({ tekst: tid(x), paa: valg.heldag === x, go: () => velg({ heldag: x }) })))} />}</Kort><T s={14} c={t.dim} stil={{ paddingHorizontal: 6 }}>Telefonen spør om lov når du går videre. Du kan endre valgene i Innstillinger.</T></>}
          {steg === 2 && <Kort>{VALG.map(([navn, ik], i) => <Linje key={navn} ik={ik} tekst={navn} siste={i === VALG.length - 1} bryter={lister.has(navn)} go={() => velgL((s) => { const n = new Set(s); n.has(navn) ? n.delete(navn) : n.add(navn); return n })} />)}</Kort>}
        </View>
      </ScrollView>
      <View style={{ paddingHorizontal: 20, paddingTop: 6, paddingBottom: safe.bottom + 14, gap: 8, width: '100%', maxWidth: 560, alignSelf: 'center' }}>
        {steg === 0 && !h.c ? <><Stor tekst="Logg inn med Skjold" foran={<SkjoldLogo h={17} c={t.paaAcc} />} go={() => h.loggInn()} /><Stor tekst="Fortsett uten konto" art="kort" go={() => sett(1)} /></>
          : <><Stor tekst={steg >= siste ? 'Kom i gang' : 'Fortsett'} go={() => void fram()} />{steg > 0 && <TekstKnapp tekst="Hopp over" go={slutt} stil={{ alignSelf: 'center' }} />}</>}
      </View>
    </View>
  )
}

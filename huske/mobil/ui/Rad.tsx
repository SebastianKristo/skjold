// Oppgaveraden: innhold, sveip på UI-tråden, avkryssing og valg for TalkBack.
import React, { useEffect, useRef } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler'
import Animated, { Easing, LinearTransition, useAnimatedReaction, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated'
import { scheduleOnRN } from 'react-native-worklets'
import { feedback } from '../feedback'
import { finn, type Oppgave } from '../modell'
import { SVEIP, klarTilSletting, plass, slipp } from '../sveip'
import { useH, type Spokelse } from './kontekst'
import { Hake, Ik, Kort, T, rad, midt, useTema } from './sett'
import { dagTekst, repNavn, tid } from './tid'

const KURVE = Easing.bezier(0.22, 0.75, 0.25, 1)
const FLYTT = LinearTransition.duration(SVEIP.flytt).delay(SVEIP.vent).easing(KURVE)
export const useFlytt = () => (useH().rolig ? undefined : FLYTT)

const Meta = ({ ik, tekst, c }: { ik?: string; tekst?: string; c?: string }) => {
  const t = useTema(), f = c ?? t.dim
  return <View style={[rad, { gap: 4, maxWidth: '100%' }]}>{ik && <Ik n={ik} s={14} c={f} />}{!!tekst && <T s={14} h={!!c} c={f} numberOfLines={1} stil={{ flexShrink: 1 }}>{tekst}</T>}</View>
}
export function Innhold({ t: o, visListe = true, dagSkjult = false }: { t: Oppgave; visListe?: boolean; dagSkjult?: boolean }) {
  const { l, idag } = useH(), t = useTema()
  const over = !!o.due && o.due < idag && !o.done
  const dag = o.due && !dagSkjult ? dagTekst(o.due, idag) : ''
  const navn = finn(l, 'list', o.list)?.name ?? 'Innboks'
  const kommentarer = l.comment.filter((x) => x.task === o.id).length, filer = l.file.filter((x) => x.task === o.id).length
  return (
    <View style={{ flex: 1, justifyContent: 'center', minHeight: 60, paddingVertical: 11, paddingLeft: 16, gap: 3 }}>
      <View style={[rad, { alignItems: 'flex-start', gap: 6 }]}>
        <T s={17} h c={o.done ? t.dim : t.ink} stil={{ flex: 1, textDecorationLine: o.done ? 'line-through' : 'none' }}>{o.prio > 0 && <T s={17} f c={t.tone}>{'!'.repeat(o.prio) + ' '}</T>}{o.title}</T>
        {o.flag && <View style={{ paddingTop: 2 }}><Ik n="flagg" s={18} c={t.tone} fyll={t.tone} /></View>}
      </View>
      <View style={[rad, { flexWrap: 'wrap', columnGap: 10, rowGap: 2 }]}>
        {over ? <Meta ik="klokke" tekst={dagTekst(o.due!, idag) + (o.time ? ' ' + tid(o.time) : '')} c={t.fare} /> : <>{!!dag && <Meta tekst={dag} />}{o.time && <Meta ik="klokke" tekst={tid(o.time)} />}</>}
        {o.snoozeUntil && o.snoozeUntil > Date.now() ? <Meta ik="bjelle" tekst="Utsatt" /> : null}
        {visListe && <Meta tekst={navn} />}
        {o.rep !== 'none' && <Meta ik="gjenta" tekst={repNavn(o.rep).toLowerCase()} />}
        {o.subs.length > 0 && <Meta ik="under" tekst={o.subs.filter((s) => s.done).length + ' av ' + o.subs.length} />}
        {!!o.note && <Meta ik="notat" />}{!!o.link && <Meta ik="lenke" />}{filer > 0 && <Meta ik="bilde" tekst={String(filer)} />}{kommentarer > 0 && <Meta ik="snakk" tekst={String(kommentarer)} />}
        {o.tags.map((x) => <Meta key={x} tekst={'#' + x} />)}
        {!!o.feil && <Meta ik="info" tekst={o.feil} c={t.fare} />}
      </View>
    </View>
  )
}
/** Hele raden lest opp som én setning. */
export function lesOpp(o: Oppgave, liste: string, idag: string) {
  return [o.title, o.done && 'fullført', o.prio > 0 && 'prioritet ' + ['', 'lav', 'middels', 'høy'][o.prio], o.flag && 'flagget', o.due && (o.due < idag && !o.done ? 'over fristen, ' : '') + dagTekst(o.due, idag), o.time && 'klokka ' + tid(o.time), o.rep !== 'none' && repNavn(o.rep).toLowerCase(), 'liste ' + liste, o.subs.length > 0 && `${o.subs.filter((s) => s.done).length} av ${o.subs.length} deloppgaver`, o.tags.length > 0 && 'etiketter ' + o.tags.join(', '), !!o.note && 'har notat'].filter(Boolean).join(', ')
}

let teller = 0
export const Rad = React.memo(function Rad({ t: o, visListe = true, dagSkjult, siste, velger, valgt, velg, bak }: {
  t: Oppgave; visListe?: boolean; dagSkjult?: boolean; siste?: boolean; velger?: boolean; valgt?: boolean; velg?: (id: string) => void; bak?: React.ReactNode
}) {
  const h = useH(), t = useTema(), flytt = useFlytt()
  const { apen, rolig } = h
  const dx = useSharedValue(0), start = useSharedValue(0), bredde = useSharedValue(0), klar = useSharedValue(false)
  const boks = useRef<React.ComponentRef<typeof View>>(null), dro = useRef(0)
  const id = o.id
  const ny = useRef(h); ny.current = h
  // En annen rad åpnes: lukk denne.
  useAnimatedReaction(() => apen.value, (v) => { if (v !== id && dx.value !== 0) dx.value = rolig ? 0 : withTiming(0, { duration: 180, easing: KURVE }) })
  useEffect(() => { dx.value = 0 }, [id])
  const ferdig = useRef(false)
  function slett(fra: number) {
    if (ferdig.current) return
    ferdig.current = true
    setTimeout(() => { ferdig.current = false }, 500)
    const n = ny.current
    apen.value = ''
    if (n.rolig || !boks.current) { dx.value = 0; return n.slett(o) }
    boks.current.measureInWindow((x, y, b, hoyde) => {
      if (b > 0) n.spok({ nokkel: ++teller, t: o, x, y, b, h: hoyde, dx: fra, visListe })
      n.slett(o)
      dx.value = 0
    })
  }
  const merk = () => { dro.current = Date.now() }
  const puls = () => feedback('action')
  const pan = usePanGesture({
    enabled: !velger,
    activeOffsetX: [-SVEIP.start, SVEIP.start],
    failOffsetY: [-SVEIP.start, SVEIP.start],
    onActivate: () => { 'worklet'; start.value = dx.value; klar.value = false; apen.value = id; scheduleOnRN(merk) },
    onUpdate: (e) => {
      'worklet'
      dx.value = plass(start.value, e.translationX, bredde.value)
      const k = klarTilSletting(dx.value, bredde.value)
      if (k !== klar.value) { klar.value = k; if (k) scheduleOnRN(puls) }
    },
    onDeactivate: (e) => {
      'worklet'
      scheduleOnRN(merk)
      const r = slipp(dx.value, bredde.value, e.canceled)
      klar.value = false
      if (r.slett) scheduleOnRN(slett, dx.value)
      else {
        if (!r.hvile && apen.value === id) apen.value = ''
        dx.value = rolig ? r.hvile : withTiming(r.hvile, { duration: 200, easing: KURVE })
      }
    },
  })
  const foran = useAnimatedStyle(() => ({ transform: [{ translateX: dx.value }] }))
  const under = useAnimatedStyle(() => ({ width: Math.abs(dx.value), backgroundColor: klar.value ? '#B91E2B' : '#CB3039', left: dx.value > 0 ? 0 : undefined, right: dx.value > 0 ? undefined : 0, opacity: dx.value === 0 ? 0 : 1 }))
  const ikon = useAnimatedStyle(() => ({ transform: [{ scale: klar.value ? 1.18 : Math.min(1, Math.abs(dx.value) / 60) }] }))
  const liste = finn(h.l, 'list', o.list)?.name ?? 'Innboks'
  const trykk = () => {
    if (Date.now() - dro.current < 350) return
    if (velger) return velg?.(id)
    if (apen.value === id) { apen.value = ''; return }
    h.gaa({ s: 'oppgave', id })
  }
  return (
    <Animated.View layout={flytt} testID={'rad-' + id}>
      <View ref={boks} collapsable={false} onLayout={(e) => { bredde.value = e.nativeEvent.layout.width }} style={{ overflow: 'hidden', backgroundColor: t.kort }}>
        <Animated.View style={[midt, { position: 'absolute', top: 0, bottom: 0, overflow: 'hidden' }, under]}>
          <Pressable accessible={false} importantForAccessibility="no" onPress={() => slett(dx.value)} style={[midt, StyleSheet.absoluteFill]} testID={'slett-' + id}>
            <Animated.View style={[midt, { gap: 2, width: 76 }, ikon]}><Ik n="slett" c="#FFFFFF" /><T s={13} h c="#FFFFFF" maxFontSizeMultiplier={1.2}>Slett</T></Animated.View>
          </Pressable>
        </Animated.View>
        <GestureDetector gesture={pan}>
          <Animated.View style={[rad, { backgroundColor: valgt ? t.merket : t.kort }, foran]}>
            <Pressable
              style={({ pressed }) => [{ flex: 1 }, pressed && { opacity: 0.7 }]} accessible accessibilityRole={velger ? 'checkbox' : 'button'} accessibilityState={velger ? { checked: valgt } : undefined} accessibilityLabel={lesOpp(o, liste, h.idag)}
              accessibilityHint={velger ? undefined : 'Åpner detaljer'} onPress={trykk} delayLongPress={SVEIP.hold} onLongPress={velger ? undefined : () => { if (Date.now() - dro.current < 600) return; feedback('action'); h.holdMeny(o) }}
              accessibilityActions={velger ? [] : [{ name: 'delete', label: 'Slett' }, { name: 'fullfor', label: o.done ? 'Åpne igjen' : 'Fullfør' }, { name: 'meny', label: 'Flere valg' }]}
              onAccessibilityAction={(e) => { const n = e.nativeEvent.actionName; if (n === 'delete') h.slett(o); else if (n === 'fullfor') h.fullfor(o); else if (n === 'meny') h.holdMeny(o) }}
            ><Innhold t={o} visListe={visListe} dagSkjult={dagSkjult} /></Pressable>
            {bak}
            <Hake paa={velger ? !!valgt : o.done} go={() => (velger ? velg?.(id) : h.fullfor(o))} navn={(velger ? 'Velg ' : o.done ? 'Åpne igjen ' : 'Fullfør ') + o.title} />
          </Animated.View>
        </GestureDetector>
        {!siste && <View pointerEvents="none" style={{ position: 'absolute', left: 16, right: 0, bottom: 0, height: StyleSheet.hairlineWidth, backgroundColor: t.linje }} />}
      </View>
    </Animated.View>
  )
})

/** Et kort med oppgaver. Mange oppgaver vises litt om gangen. */
export function Rader({ oppgaver, ...p }: { oppgaver: Oppgave[] } & Omit<React.ComponentProps<typeof Rad>, 't' | 'siste' | 'valgt' | 'bak'> & { valgte?: Set<string>; bak?: (t: Oppgave) => React.ReactNode }) {
  const { valgte, bak, ...r } = p
  const [antall, flere] = React.useState(60), t = useTema(), flytt = useFlytt()
  const vis = oppgaver.slice(0, antall)
  if (!vis.length) return null
  return (
    <Animated.View layout={flytt} style={{ borderRadius: 24, overflow: 'hidden', backgroundColor: t.kort }}>
      {vis.map((o, i) => <Rad key={o.id} t={o} siste={i === vis.length - 1 && vis.length === oppgaver.length} valgt={valgte?.has(o.id)} bak={bak?.(o)} {...r} />)}
      {oppgaver.length > antall && <Pressable accessibilityRole="button" onPress={() => flere(antall + 100)} style={[midt, { minHeight: 56 }]}><T h c={t.tone}>{'Vis flere (' + (oppgaver.length - antall) + ')'}</T></Pressable>}
    </Animated.View>
  )
}
/** Raden på vei ut: helt ut på 170 ms, og så krymper og blekner plassen etter 110 ms. */
export function Spok({ s, ferdig }: { s: Spokelse; ferdig: (n: number) => void }) {
  const t = useTema(), dx = useSharedValue(s.dx), p = useSharedValue(1)
  const mot = s.dx > 0 ? 1 : -1
  const slutt = () => ferdig(s.nokkel)
  useEffect(() => {
    dx.value = withTiming(mot * s.b, { duration: SVEIP.ut, easing: KURVE })
    p.value = withDelay(SVEIP.vent, withTiming(0, { duration: SVEIP.krymp, easing: KURVE }, () => { 'worklet'; scheduleOnRN(slutt) }))
  }, [])
  const ytre = useAnimatedStyle(() => ({ opacity: p.value, transform: [{ scaleY: Math.max(0.001, p.value) }] }))
  const foran = useAnimatedStyle(() => ({ transform: [{ translateX: dx.value }] }))
  const felt = useAnimatedStyle(() => ({ width: Math.abs(dx.value) }))
  return (
    <Animated.View testID="spok" pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[{ position: 'absolute', left: s.x, top: s.y, width: s.b, height: s.h, overflow: 'hidden', borderRadius: 12 }, ytre]}>
      <Animated.View style={[midt, { position: 'absolute', top: 0, bottom: 0, backgroundColor: '#B91E2B' }, mot > 0 ? { left: 0 } : { right: 0 }, felt]}><Ik n="slett" c="#FFFFFF" /></Animated.View>
      <Animated.View style={[rad, { height: s.h, backgroundColor: t.kort }, foran]}><Innhold t={s.t} visListe={s.visListe} /></Animated.View>
    </Animated.View>
  )
}
export { Kort }

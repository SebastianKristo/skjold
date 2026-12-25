import { SkjoldInngang, lesSist, lagreSist, glemSist } from './SkjoldInngang'
import type { Sist } from './inngang'
import Svg, { Circle } from 'react-native-svg'
import { NativeTabs } from 'expo-router/native-tabs'
import { router } from 'expo-router'
import { usePathname } from 'expo-router'
import { feedback, haptikk } from './feedback'
import { lesValg, lagreValg } from './innstillinger'
import Animated, { FadeIn, FadeInDown, LinearTransition, ZoomIn } from 'react-native-reanimated'
import Constants from 'expo-constants'
import { request as hentApper } from './calendar'
import { Profile } from './Profile'
import { LinearGradient } from 'expo-linear-gradient'
import { AccessibilityInfo, useColorScheme } from 'react-native'
import { Bear } from './Art'
import { gjentak, markHabit, neste, streak, type Habit, type Repeat, type Valg } from './plan'
import React, { useEffect, useState } from 'react'
import {
  Linking,
  AppState,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
  type ViewStyle,
} from 'react-native'
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context'
import { SkjoldKontoMerke } from './SkjoldLoginKnapp'
import { useAccount, useCalendar } from './useCalendar'
import { randomUUID } from 'expo-crypto'
import { useHuskeSync } from './useHuskeSync'
import { useSync } from './useSync'
import { attach, visible, removeTask } from './reconcile'
import { onDay } from './calendar'
import { GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable } from 'expo-glass-effect'
import { useFonts, Sora_400Regular, Sora_600SemiBold } from '@expo-google-fonts/sora'
import { IBMPlexMono_500Medium } from '@expo-google-fonts/ibm-plex-mono'
import { Icon as Tegn } from './Art'
import { kveld, temaFor } from './tema'
import {
  asDate,
  colors,
  dateKey,
  initial,
  monday,
  order,
  pad,
  postpone,
  shift,
  valid,
  when,
  type Data,
  type Task,
} from './plan'
import { read, save, sync, permission } from './device'

// Designretning C. Fargene følger systemets tema og settes av bruk() før hver tegning av appen.
// «gold» er signalfargen som fyll, og «tone» er den samme når den er tekst eller ikon rett på flaten.
let t = kveld
let gold = t.acc, bg = t.bg, dim = t.dim, ink = t.ink, panel = t.panel, tone = t.tone, onAcc = t.onAcc
let circle: ViewStyle, field: { backgroundColor: string; borderRadius: number; padding: number; color: string; fontFamily: string; fontSize: number }
function bruk(skjema: string | null | undefined) {
  t = temaFor(skjema)
  ;({ acc: gold, bg, dim, ink, panel, tone, onAcc } = t)
  circle = { ...center, width: 44, height: 44, borderRadius: 24, backgroundColor: t.lys ? t.panel : t.svak }
  field = { backgroundColor: t.felt, borderRadius: 15, padding: 15, color: ink, fontFamily: 'Sora_400Regular', fontSize: 16 }
}
function Icon(p: { name: string; size?: number; color?: string }) {
  return <Tegn color={ink} {...p} />
}
const months =
  'januar februar mars april mai juni juli august september oktober november desember'.split(' ')
const days = 'Mandag Tirsdag Onsdag Torsdag Fredag Lørdag Søndag'.split(' ')
const stamp = (key: string) => {
  if (!key) return 'Uten dato'
  const d = asDate(key)
  return d.getDate() + '. ' + months[d.getMonth()]
}
const row: ViewStyle = { flexDirection: 'row', alignItems: 'center', gap: 10 }
const spread: ViewStyle = { ...row, justifyContent: 'space-between' }
const center: ViewStyle = { alignItems: 'center', justifyContent: 'center' }
bruk(null)
const web = Platform.OS === 'web'
const ios = Platform.OS === 'ios'
const glass = Platform.OS === 'ios' && isLiquidGlassAvailable() && isGlassEffectAPIAvailable()
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8)
function T({
  children,
  size = 15,
  c,
  b = false,
  mono = false,
}: {
  children: React.ReactNode
  size?: number
  c?: string
  b?: boolean
  mono?: boolean
}) {
  return (
    <Text
      style={{
        color: c ?? ink,
        fontSize: size,
        fontFamily: mono ? 'IBMPlexMono_500Medium' : b ? 'Sora_600SemiBold' : 'Sora_400Regular',
        letterSpacing: mono ? 0.15 : size > 20 ? -1 : -0.25,
      }}
    >
      {children}
    </Text>
  )
}
function Btn({
  label,
  go,
  style,
  children,
  selected,
  material,
  tactile = true,
  hold,
}: {
  label: string
  go: () => void
  style?: ViewStyle
  children: React.ReactNode
  selected?: boolean
  tactile?: boolean
  material?: boolean | string
  hold?: () => void
}) {
  function press() {
    if (tactile) feedback(material === gold ? 'action' : 'choice')
    go()
  }
  if (glass && material) {
    const { backgroundColor, ...shape } = style ?? {}
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ selected }}
        onPress={press}
      >
        <GlassView
          isInteractive
          glassEffectStyle="regular"
          tintColor={typeof material === 'string' ? material : undefined}
          colorScheme={t.lys ? "light" : "dark"}
          style={shape}
        >
          {children}
        </GlassView>
      </Pressable>
    )
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      onPress={press}
      onLongPress={hold && (() => { feedback('action'); hold() })}
      delayLongPress={350}
      style={({ pressed }) => [style, pressed && { opacity: 0.68, transform: [{ scale: 0.98 }] }]}
    >
      {children}
    </Pressable>
  )
}
function action(label: string, go: () => void, icon: string) {
  return (
    <Btn label={label} go={go} material style={circle}>
      <Icon name={icon} />
    </Btn>
  )
}
function chip(label: string, go: () => void, on = false, color = gold) {
  return (
    <Btn
      key={label}
      label={label}
      go={go}
      selected={on}
      material={on ? color : true}
      style={{
        ...center,
        borderRadius: 16,
        backgroundColor: on ? color : t.brikke,
        minHeight: 44,
        paddingHorizontal: 14,
      }}
    >
      <T size={13} b c={on ? onAcc : ink}>
        {label}
      </T>
    </Btn>
  )
}
function readPlan() {
  try {
    return read() ?? initial(dateKey(new Date()))
  } catch {
    return null
  }
}
let queue = Promise.resolve()
function Planner({ demo, bytt }: {demo:boolean; bytt: (d:boolean)=>void}) {
  const safe = useSafeAreaInsets()
  const [stored, set] = useState<ReturnType<typeof readPlan>>(() => demo ? {...initial(dateKey(new Date())),setupDone:true,calendarDisabled:true} : readPlan())
  const [today, setToday] = useState(dateKey(new Date()))
  const [day, pick] = useState(today)
  const path = usePathname()
  const [reduced, reduce] = useState(true)
  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled()
      .then(reduce)
      .catch(() => {})
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', reduce)
    return () => subscription.remove()
  }, [])
  useEffect(() => {
    if (path === '/') pick(dateKey(new Date()))
  }, [path])
  // Innstillingene gjelder enheten. Utseendet kan følge systemet eller låses til lyst eller mørkt.
  const skjema = useColorScheme()
  const [valg, settValg] = useState<Valg>(lesValg)
  bruk(valg.utseende === 'system' ? skjema : valg.utseende === 'lys' ? 'light' : 'dark')
  haptikk(valg.haptikk)
  const velg = (endring: Partial<Valg>) => {
    const neste = { ...valg, ...endring }
    settValg(neste)
    if (!lagreValg(neste)) warn('Kunne ikke lagre innstillingene på enheten.')
  }
  const [innst, visInnst] = useState(false)
  const [fane, settFane] = useState(0)
  const [utvalg, velgUtvalg] = useState('alle')
  const [omfang, velgOmfang] = useState<'uke' | 'maned' | 'kal'>('uke')
  const [apen, aapne] = useState('')
  const [vaner, visVaner] = useState(false)
  const [mer, visMer] = useState(false)
  const [foldet, fold] = useState(true)
  const [steg, skrivSteg] = useState('')
  const [selectedFilter, select] = useState('')
  const [query, search] = useState('')
  const [draft, edit] = useState<Task | null>(null)
  const [adding, add] = useState(false)
  const [name, rename] = useState('')
  const [color, tint] = useState(0)
  const [confirm, ask] = useState('')
  const [error, warn] = useState('')
  const [notice, notify] = useState('')
  const [refresh, wake] = useState(0)
  const huske = useAccount('huske', refresh, demo)
  const calendar = useCalendar(day, refresh, huske.connection, !huske.busy && !!stored, !!stored?.calendarDisabled, demo)
  const [calendarSetup, setCalendarSetup] = useState(false)
  const account = calendarSetup ? calendar : huske
  const [accountOpen, showAccount] = useState(false)
  const [sist, husk] = useState<Sist | null>(null)
  useEffect(() => {
    if (!demo) void lesSist().then((s) => husk((v) => v ?? s))
  }, [demo])
  useEffect(() => {
    const navn = huske.identity?.name
    if (!huske.connection || !navn) return
    const s = { navn, origin: huske.connection.origin }
    husk(s)
    void lagreSist(s)
  }, [huske.connection, huske.identity])
  const [started, begin] = useState(false)
  const [setupError, setupIssue] = useState('')
  useEffect(() => {
    if (!web && !huske.busy && stored && !started) {
      begin(true)
      if (!stored.setupDone && !huske.connection) showAccount(true)
    }
  }, [huske.busy, stored, started, huske.connection])
  const cloud = useHuskeSync(huske.connection, demo || huske.busy, stored, set, refresh, !!draft || adding || !!confirm)
  useEffect(() => {
    if (cloud.switching) {
      select('')
      search('')
      edit(null)
      add(false)
      ask('')
    }
  }, [cloud.switching])
  const bridge = useSync(
    calendar.connection,
    stored,
    set,
    refresh,
    !!draft || adding || !!confirm,
    !demo && !calendar.busy && !huske.busy && !cloud.switching
  )
  const latestSync = React.useRef('')
  useEffect(() => {
    const key = JSON.stringify(
      stored?.tasks
        .map((t) => t.link?.base?.rev)
        .filter(Boolean)
        .sort()
    )
    if (bridge.enabled && latestSync.current && latestSync.current !== key) calendar.retry()
    latestSync.current = key
  }, [stored, bridge.enabled])
  const [settings, showSettings] = useState(false)
  const sending = React.useRef(false)
  function exportTask(t: Task) {
    if (!valid(t) || t.title.trim().length > 200)
      return warn('Kontroller dato og tid. Bruk en tittel på maks 200 tegn.')
    Alert.alert(
      'Opprett avtale i Privat?',
      '«' +
        t.title.trim() +
        '» · ' +
        t.day +
        ' kl. ' +
        t.time +
        ' · 30 min. Bare tittel og tid kopieres. Privat kan være koblet til Google. Senere endringer synkroniseres ikke.',
      [
        { text: 'Avbryt', style: 'cancel' },
        {
          text: 'Opprett avtale',
          onPress: async () => {
            if (sending.current) return
            sending.current = true
            try {
              await calendar.send(t)
              Alert.alert(
                'Lagt til i Skjold Kalender',
                'Avtalen er en egen kopi. Endringer i påminnelsen lagres med Lagre.'
              )
            } catch (e) {
              Alert.alert(
                'Mangler bekreftelse',
                e instanceof Error && e.message === '409'
                  ? 'Sjekk skrivetilgang og kalenderkobling i Skjoldlab.'
                  : 'Kontroller kalenderen før du prøver igjen, så du unngår duplikater.'
              )
            } finally {
              sending.current = false
            }
          },
        },
      ]
    )
  }
  useEffect(() => {
    function tick() {
      const now = dateKey(new Date())
      if (now !== today) {
        if (day === today) pick(now)
        setToday(now)
      }
    }
    const timer = setInterval(tick, 30000)
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') {
        tick()
        wake((v) => v + 1)
      }
    })
    return () => {
      clearInterval(timer)
      sub.remove()
    }
  }, [today, day])
  useEffect(() => {
    if (demo || !stored || calendar.busy || huske.busy || cloud.switching) return
    queue = queue
      .then(() => sync({ ...stored, tasks: visible(stored, bridge.owner) }))
      .then(() => notify(''))
      .catch((e) => notify('Varsling: ' + e.message))
  }, [stored, refresh, bridge.owner, calendar.busy, huske.busy, cloud.switching])
  if (!stored)
    return (
      <View style={{ padding: 40, paddingTop: 100 }}>
        <T>Kunne ikke lese påminnelsene. Ingen data er overskrevet.</T>
        {chip('Prøv igjen', () => set(readPlan()))}
      </View>
    )
  if (cloud.switching || (!started && huske.busy && stored.mirror)) return (
    <View style={{ padding: 40, paddingTop: 100 }}>
      <T>{cloud.problem || 'Åpner Huske …'}</T>
      {!!cloud.problem && chip('Prøv igjen', cloud.retry)}
    </View>
  )
  const data: Data = stored
  const { lists } = data
  const tasks = visible(data, bridge.owner)
  const linked = new Set(tasks.flatMap((t) => (t.link?.base ? [t.link.base.id] : [])))
  function toggleSync() {
    if (!bridge.owner) return
    if (bridge.enabled) {
      commit({ ...data, syncing: undefined })
      return
    }
    Alert.alert(
      'Slå på toveissynk?',
      'Nye påminnelser og private enkeltavtaler med klokkeslett i Skjoldlab kobles automatisk. Endringer og sletting gjelder begge steder. Notater og lister deles ikke med Kalender. Eksisterende lokale påminnelser velger du selv.',
      [
        { text: 'Avbryt', style: 'cancel' },
        { text: 'Slå på', onPress: () => commit({ ...data, syncing: bridge.owner }) },
      ]
    )
  }
  const listFor = (id: string) => lists.find((l) => l.id === id) ?? lists[0]
  function close() {
    edit(null)
    add(false)
    ask('')
    warn('')
  }
  function commit(next: Data) {
    if (demo) { set(next); close(); return true }
    try {
      const latest = read()
      if (latest?.mirror && latest.mirror.owner === data.mirror?.owner &&
        JSON.stringify({...latest, mirror:undefined}) === JSON.stringify({...data, mirror:undefined})) {
        next = {...next, mirror: latest.mirror}
      } else if (latest && JSON.stringify(latest) !== JSON.stringify(data)) {
        set(latest)
        close()
        warn('Planen ble oppdatert. Sjekk endringen og prøv igjen.')
        return
      }
      save(next)
      set(next)
      close()
      return true
    } catch {
      warn('Kunne ikke lagre på enheten. Prøv igjen.')
    }
  }
  function update(t: Task) {
    const tasks = data.tasks.filter((x) => x.id !== t.id)
    if (t.link?.blocked) t = { ...t, link: { ...t.link, blocked: false } }
    return commit({ ...data, tasks: [...tasks, { ...t, example: false }] })
  }
  function open(t: Task) {
    warn('')
    ask('')
    skrivSteg('')
    aapne('')
    visMer(false)
    edit(t)
  }
  // Fullføring. En påminnelse som gjentas, får neste forekomst i samme lagring.
  function fullfor(o: Task) {
    const ferdig = { ...o, done: !o.done, example: false, ...(o.link?.blocked && { link: { ...o.link, blocked: false } }) }
    const ny = ferdig.done ? neste(o, uid()) : null
    const andre = data.tasks.filter((x) => x.id !== o.id)
    if (commit({ ...data, tasks: [...andre, ferdig, ...(ny ? [ny] : [])] })) feedback(o.done ? 'choice' : 'complete')
  }
  // Langt trykk på et kort gir hurtigvalgene.
  function meny(o: Task) {
    Alert.alert(o.title, undefined, [
      ...(o.done ? [] : [{ text: 'Utsett til i morgen', onPress: () => void update({ ...o, day: shift(today, 1) }) }]),
      { text: o.flag ? 'Fjern viktig-merke' : 'Merk som viktig', onPress: () => void update({ ...o, flag: !o.flag }) },
      { text: 'Slett', style: 'destructive' as const, onPress: () => { open(o); ask('one') } },
      { text: 'Avbryt', style: 'cancel' as const },
    ])
  }
  function create(filter: string) {
    const next = new Date(Date.now() + 3600000)
    const date = day === today ? dateKey(next) : day
    const task = {
      id: uid(),
      title: '',
      note: '',
      flag: filter === 'flag',
      alert: !web,
      done: false,
      list: listFor(lists.some((l) => l.id === filter) ? filter : valg.liste).id,
      day: date,
      time: day === today ? pad(next.getHours()) + ':' + pad(next.getMinutes()) : '09:00',
    }
    open(bridge.enabled && bridge.owner ? attach(task, bridge.owner, randomUUID()) : task)
  }
  async function submit(t: Task) {
    if (t.title.trim().length > 200 || t.note.trim().length > 2000)
      return warn('Bruk maks 200 tegn i tittelen og 2000 tegn i notatet.')
    if (!valid(t) && (t.link || t.alert || !valid({ ...t, day: t.day || today, time: t.time || '12:00' })))
      return warn('Kontroller tittel, dato og tid. Varsler og kalender krever både dato og tid.')
    if (t.link && !t.link.conflict && (t.title.trim().length > 200 || /[\r\n]/.test(t.title)))
      return warn('Kalender støtter én linje med inntil 200 tegn.')
    if (!demo && t.alert && !t.done) {
      if (when(t).getTime() <= Date.now())
        return warn('Velg et tidspunkt frem i tid eller slå av varselet.')
      try {
        if (!(await permission()))
          return warn('Tillat varsler i innstillingene, eller slå av varselet her.')
      } catch {
        return warn('Kunne ikke slå på varsler. Sjekk innstillingene.')
      }
    }
    if (update({ ...t, title: t.title.trim() }) && t.day && (path === '/' || path === '/kalender')) pick(t.day)
  }
  const filters = [
    {
      id: 'today',
      name: 'I dag',
      icon: 'today',
      color: colors[4],
      match: (t: Task) => t.day === today && !t.done,
    },
    { id: 'all', name: 'Alle åpne', icon: 'lists', color: colors[3], match: (t: Task) => !t.done },
    {
      id: 'flag',
      name: 'Merket',
      icon: 'flag',
      color: colors[2],
      match: (t: Task) => t.flag && !t.done,
    },
    { id: 'done', name: 'Fullført', icon: 'check', color: colors[1], match: (t: Task) => t.done },
    ...lists.map((l) => ({ ...l, match: (t: Task) => t.list === l.id })),
  ]

  function disconnectCalendar() {
    if (commit({ ...data, calendarDisabled: true })) void calendar.logout()
  }
  function finishSetup() {
    if (!data.setupDone && !commit({ ...data, setupDone: true })) {
      setupIssue('Kunne ikke lagre valget. Prøv igjen.')
      return
    }
    showAccount(false)
    setupIssue('')
  }
  function openProfile(forCalendar = false) {
    if (demo) return Alert.alert("Demo", "Avslutt demoen for å koble til en konto.")
    wake(v => v + 1)
    setCalendarSetup(forCalendar)
    setupIssue('')
    showAccount(true)
  }
  const avatar = !web && (
    <Btn
      label={
        huske.connection
          ? 'Skjold Cloud, ' + (huske.identity?.name ?? 'konto')
          : 'Logg inn med Skjold Cloud'
      }
      go={() => openProfile()}
      style={{ ...center, width: 48, height: 48 }}
    >
      <Profile identity={huske.identity} connection={huske.connection} />
    </Btn>
  )
  const exists = tasks.some((t) => t.id === draft?.id)
  // ── Designretning C: egne faner, kort i listens farge og grupperte rader ──
  const sterk = t.lys ? '#12131A' : gold
  const paaSterk = t.lys ? '#FFFFFF' : onAcc
  const lysPaaSterk = t.lys ? gold : onAcc
  const inn = (ms = 260) => (reduced ? undefined : FadeInDown.duration(ms))
  const flyt = reduced ? undefined : LinearTransition.duration(220)
  const kort: ViewStyle = { backgroundColor: panel, borderRadius: 24, overflow: 'hidden' }
  const ukedag = (d: string) => days[(asDate(d).getDay() + 6) % 7]
  const naar = (d: string) => (!d ? 'Uten dato' : d === today ? 'I dag' : d === shift(today, 1) ? 'I morgen' : ukedag(d).slice(0, 3).toLowerCase() + ' ' + stamp(d))
  const helg = shift(today, (5 - ((asDate(today).getDay() + 6) % 7) + 7) % 7 || 7)
  const sorter = (a: Task, b: Task) =>
    (valg.sortering === 'liste' ? listFor(a.list).name.localeCompare(listFor(b.list).name, 'nb') : 0) || order(a, b)
  const merke = avatar || (
    <View style={{ ...center, width: 48, height: 48 }}>
      <Profile identity={huske.identity} connection={huske.connection} />
    </View>
  )
  function byttFane(i: number) {
    select('')
    if (ios) router.navigate((['/', '/lister', '/planlagt', '/sok'] as const)[i])
    else settFane(i)
  }
  function tittel(lett: string, fet: string) {
    return (
      <Text accessibilityRole="header" style={{ fontFamily: 'Sora_400Regular', fontSize: 36, lineHeight: 41, letterSpacing: -1.2, color: ink }}>
        {lett}
        <Text style={{ fontFamily: 'Sora_600SemiBold' }}>{fet}</Text>
      </Text>
    )
  }
  function pille(id: string, navn: string, antall: number | null, on: boolean, go: () => void) {
    return (
      <Btn
        key={id}
        label={navn + (antall === null ? '' : ', ' + antall)}
        go={go}
        selected={on}
        style={{ ...row, gap: 8, height: 44, borderRadius: 22, paddingHorizontal: 16, backgroundColor: on ? sterk : panel }}
      >
        <T b size={14} c={on ? paaSterk : ink}>
          {navn}
        </T>
        {antall !== null && (
          <T mono size={12} c={on ? paaSterk : dim}>
            {antall}
          </T>
        )}
      </Btn>
    )
  }
  function bryter(navn: string, verdi: boolean, sett: (v: boolean) => void) {
    return <Switch accessibilityLabel={navn} trackColor={{ true: t.lys ? '#2F55D4' : '#7F9BFF' }} value={verdi} onValueChange={sett} />
  }
  // Én rad i et gruppert kort. Rader med «barn» folder ut valgene sine under seg.
  function rad(
    id: string,
    icon: string,
    navn: string,
    verdi: string,
    o: { go?: () => void; forste?: boolean; hoyre?: React.ReactNode; under?: string; farge?: string; barn?: React.ReactNode } = {}
  ) {
    const ute = apen === id
    return (
      <View key={id} style={o.forste ? undefined : { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: t.linje }}>
        <Btn
          label={navn + (verdi ? ', ' + verdi : '')}
          go={o.go ?? (() => aapne(ute ? '' : id))}
          selected={ute}
          style={{ ...row, gap: 14, minHeight: 56, paddingHorizontal: 18, paddingVertical: 10 }}
        >
          <Icon name={icon} size={20} color={o.farge ?? ink} />
          <View style={{ flex: 1 }}>
            <T b size={15} c={o.farge}>
              {navn}
            </T>
            {!!o.under && (
              <T size={12} c={dim}>
                {o.under}
              </T>
            )}
          </View>
          {!!verdi && (
            <T size={14} c={dim}>
              {verdi}
            </T>
          )}
          {o.hoyre ?? (
            <View style={{ transform: [{ rotate: ute ? '90deg' : '0deg' }] }}>
              <Icon name="next" size={16} color={dim} />
            </View>
          )}
        </Btn>
        {ute && !!o.barn && (
          <Animated.View entering={inn(180)} style={{ paddingHorizontal: 18, paddingBottom: 16, gap: 10 }}>
            {o.barn}
          </Animated.View>
        )}
      </View>
    )
  }
  function seksjon(navn: string) {
    return (
      <View style={{ paddingTop: 10, paddingHorizontal: 2 }}>
        <T b size={13} c={dim}>
          {navn}
        </T>
      </View>
    )
  }
  function sirkel(o: Task, str = 44, fg = ink) {
    return (
      <Btn tactile={false} label={(o.done ? 'Åpne igjen ' : 'Fullfør ') + o.title} go={() => fullfor(o)} style={{ ...center, width: 48, height: 48 }}>
        <View style={{ ...center, width: str, height: str, borderRadius: str / 2, borderWidth: 2, borderColor: fg, backgroundColor: o.done ? fg : 'transparent' }}>
          {o.done && (
            <Animated.View entering={reduced ? undefined : ZoomIn.springify().damping(12)}>
              <Icon name="check" size={str * 0.5} color={panel} />
            </Animated.View>
          )}
        </View>
      </Btn>
    )
  }
  // Ett stort kort per påminnelse, i listens farge. Fullførte kort blir rolige.
  function line(o: Task) {
    const l = listFor(o.list),
      fg = o.done ? dim : onAcc
    const under =
      [
        o.steps?.length ? o.steps.filter((x) => x.done).length + ' av ' + o.steps.length + ' deloppgaver' : '',
        o.repeat ? 'Gjentas ' + gjentak[o.repeat].toLowerCase() : '',
        o.day && o.day !== today ? naar(o.day) : '',
        o.alert && !o.done ? 'varsel på' : '',
      ]
        .filter(Boolean)
        .join(' · ') || 'Ingen varsel'
    return (
      <Animated.View
        key={o.id}
        entering={inn()}
        layout={flyt}
        style={{ borderRadius: 28, backgroundColor: o.done ? panel : l.color, padding: 18, marginBottom: 14, gap: 14 }}
      >
        <View style={spread}>
          <View style={{ ...row, gap: 8, flex: 1 }}>
            <View style={{ ...row, gap: 6, borderRadius: 14, paddingHorizontal: 10, paddingVertical: 6, backgroundColor: o.done ? t.svak : '#12131A1A' }}>
              <Icon name="clock" size={13} color={fg} />
              <T mono c={fg} size={12}>
                {o.time || 'Uten tid'}
              </T>
            </View>
            <T b c={fg} size={13}>
              {l.name}
            </T>
            {o.flag && <Icon name="flag" size={14} color={fg} />}
          </View>
          <Btn label={'Åpne ' + o.title} go={() => open(o)} style={{ ...center, width: 44, height: 44, borderRadius: 22, backgroundColor: o.done ? t.svak : '#FFFFFFB3' }}>
            <Icon name="arrow" size={17} color={o.done ? dim : onAcc} />
          </Btn>
        </View>
        <View style={{ ...row, gap: 8, alignItems: 'flex-end' }}>
          <Btn label={'Rediger ' + o.title} go={() => open(o)} hold={web ? undefined : () => meny(o)} style={{ flex: 1, gap: 4 }}>
            <Text style={{ fontFamily: 'Sora_600SemiBold', fontSize: 24, lineHeight: 29, letterSpacing: -0.8, color: fg, textDecorationLine: o.done ? 'line-through' : 'none' }}>
              {o.title}
            </Text>
            <T c={fg} size={13}>
              {under}
            </T>
          </Btn>
          {sirkel(o, 44, fg)}
        </View>
      </Animated.View>
    )
  }
  function tomt(tekst: string, filter: string, icon = 'today') {
    return (
      <Animated.View entering={reduced ? undefined : FadeIn.duration(300)} style={{ ...center, paddingVertical: 44, gap: 14 }}>
        <Icon name={icon} size={34} color={tone} />
        <T c={dim}>{tekst}</T>
        {pille('ny', 'Ny påminnelse', null, true, () => create(filter))}
      </Animated.View>
    )
  }
  function fold_(ferdige: Task[]) {
    if (!valg.fullforte || !ferdige.length) return null
    return (
      <Animated.View layout={flyt}>
        <Btn
          label={(foldet ? 'Vis ' : 'Skjul ') + ferdige.length + ' fullførte'}
          go={() => fold(!foldet)}
          selected={!foldet}
          style={{ ...spread, minHeight: 48, paddingHorizontal: 4 }}
        >
          <T b c={dim} size={14}>
            Fullført ({ferdige.length})
          </T>
          <View style={{ transform: [{ rotate: foldet ? '0deg' : '180deg' }] }}>
            <Icon name="down" size={18} color={dim} />
          </View>
        </Btn>
        {!foldet && ferdige.map(line)}
      </Animated.View>
    )
  }
  function avtale(e: { id: string; title: string; start: string }, d: string) {
    const time = onDay(e as never, d) ?? ''
    return (
      <Btn
        key={e.id + e.start + d}
        label={'Lag påminnelse fra ' + e.title}
        go={() => {
          const ny = { id: uid(), title: e.title, day: d, time: time.includes(':') ? time : '09:00', list: lists[0].id, note: '', done: false, flag: false, alert: false }
          open({ ...ny, alert: when(ny).getTime() > Date.now() })
        }}
        style={{ ...row, gap: 14, padding: 16, borderRadius: 22, backgroundColor: colors[2], marginBottom: 10 }}
      >
        <Icon name="calendar" size={20} color={onAcc} />
        <View style={{ flex: 1 }}>
          <T b size={15} c={onAcc}>
            {e.title}
          </T>
          <T size={12} c={onAcc}>
            Fra Skjold Kalender{time ? ' · ' + time : ''}
          </T>
        </View>
      </Btn>
    )
  }
  const meldinger = (
    <>
      {notice !== '' && <T c={tone}>{notice}</T>}
      {!draft && !adding && !confirm && error !== '' && <T c={colors[2]}>{error}</T>}
    </>
  )
  const pluss = (str: number, filter: string) => (
    <Btn label="Ny påminnelse" material={gold} go={() => create(filter)} style={{ ...center, width: str, height: str, borderRadius: str / 2, backgroundColor: gold }}>
      <Icon name="plus" color={onAcc} size={str * 0.46} />
    </Btn>
  )

  function iDag() {
    const forfalt = tasks.filter((o) => !o.done && !!o.day && o.day < today)
    const dagens = tasks.filter((o) => o.day === today)
    const alle = [...forfalt, ...dagens.filter((o) => !o.done)].sort(sorter)
    const valgt = utvalg === 'forfalt' ? forfalt.slice().sort(sorter) : lists.some((l) => l.id === utvalg) ? alle.filter((o) => o.list === utvalg) : alle
    const moter = calendar.events(today).filter((e) => !linked.has(e.id)).sort((a, b) => a.start.localeCompare(b.start))
    return (
      <>
        <View style={spread}>
          {merke}
          <View style={{ ...row, gap: 10 }}>
            {action('Søk', () => byttFane(3), 'search')}
            {action('Innstillinger', () => visInnst(true), 'gear')}
          </View>
        </View>
        <View style={{ ...spread, alignItems: 'flex-end', marginTop: 14 }}>
          <View style={{ flex: 1 }}>{tittel('Dagens\n', 'huskeliste')}</View>
          {pluss(56, lists.some((l) => l.id === utvalg) ? utvalg : '')}
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -16, marginTop: 16, flexGrow: 0 }} contentContainerStyle={{ paddingHorizontal: 16, gap: 8 }}>
          {pille('alle', 'Alle', alle.length, utvalg === 'alle' || (utvalg !== 'forfalt' && !lists.some((l) => l.id === utvalg)), () => velgUtvalg('alle'))}
          {forfalt.length > 0 && pille('forfalt', 'Forfalt', forfalt.length, utvalg === 'forfalt', () => velgUtvalg('forfalt'))}
          {lists.map((l) => pille(l.id, l.name, alle.filter((o) => o.list === l.id).length, utvalg === l.id, () => velgUtvalg(l.id)))}
        </ScrollView>
        <View style={{ marginTop: 16 }}>
          {meldinger}
          {!!calendar.loadError && (
            <T size={13} c={dim}>
              {calendar.loadError}
            </T>
          )}
          {valgt.map(line)}
          {utvalg === 'alle' && moter.map((e) => avtale(e, today))}
          {!valgt.length && tomt(utvalg === 'forfalt' ? 'Ingenting er forfalt' : 'Ingenting igjen i dag', '')}
          {fold_(dagens.filter((o) => o.done))}
        </View>
      </>
    )
  }

  function listene() {
    const active = filters.find((f) => f.id === selectedFilter)
    if (active) {
      const alle = tasks.filter(active.match).sort(sorter)
      const erListe = lists.some((l) => l.id === active.id)
      const aapne_ = erListe ? alle.filter((o) => !o.done) : alle
      return (
        <>
          <View style={spread}>
            {action('Tilbake', () => select(''), 'back')}
            {action('Søk', () => byttFane(3), 'search')}
          </View>
          <View style={{ marginTop: 14, marginBottom: 16 }}>{tittel('', active.name)}</View>
          {meldinger}
          {aapne_.map((o, i) => (
            <React.Fragment key={o.id}>
              {o.day !== aapne_[i - 1]?.day && (
                <View style={{ paddingVertical: 10 }}>
                  <T size={13} c={tone} mono>
                    {naar(o.day)}
                  </T>
                </View>
              )}
              {line(o)}
            </React.Fragment>
          ))}
          {!aapne_.length && tomt('Ingen påminnelser her', active.id)}
          {erListe && fold_(alle.filter((o) => o.done))}
        </>
      )
    }
    const fliser = [
      { id: 'today', navn: 'I dag', icon: 'sun', n: tasks.filter((o) => o.day === today && !o.done).length, bak: sterk, fg: lysPaaSterk, go: () => byttFane(0) },
      { id: 'plan', navn: 'Planlagt', icon: 'calendar', n: tasks.filter((o) => !o.done && o.day > today).length, bak: colors[2], fg: onAcc, go: () => byttFane(2) },
      { id: 'all', navn: 'Alle', icon: 'inbox', n: tasks.filter((o) => !o.done).length, bak: panel, fg: ink, go: () => select('all') },
      { id: 'flag', navn: 'Flagget', icon: 'flag', n: tasks.filter((o) => o.flag && !o.done).length, bak: panel, fg: ink, go: () => select('flag') },
    ]
    return (
      <>
        <View style={spread}>
          {merke}
          {action('Søk', () => byttFane(3), 'search')}
        </View>
        <View style={{ marginTop: 14, marginBottom: 16 }}>{tittel('Dine ', 'lister')}</View>
        {meldinger}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' }}>
          {fliser.map((f) => (
            <Btn key={f.id} label={f.navn + ', ' + f.n} go={f.go} style={{ width: '48.6%', backgroundColor: f.bak, borderRadius: 24, padding: 16, gap: 22, marginBottom: 10 }}>
              <View style={spread}>
                <Icon name={f.icon} color={f.fg} size={22} />
                <T c={f.fg} b size={26}>
                  {f.n}
                </T>
              </View>
              <T b size={15} c={f.fg}>
                {f.navn}
              </T>
            </Btn>
          ))}
        </View>
        <View style={{ ...spread, marginTop: 12, marginBottom: 14 }}>
          <T b size={19}>
            Mine lister
          </T>
          <Btn label="Ny liste" go={() => add(true)} style={{ ...row, gap: 6, height: 44, borderRadius: 22, paddingHorizontal: 16, backgroundColor: t.merke }}>
            <Icon name="plus" size={16} color={tone} />
            <T b size={13} c={tone}>
              Ny liste
            </T>
          </Btn>
        </View>
        {lists.map((l) => {
          const i = tasks.filter((o) => o.list === l.id)
          const f = i.filter((o) => o.done).length
          return (
            <Btn key={l.id} label={l.name} go={() => select(l.id)} style={{ ...row, gap: 14, padding: 14, borderRadius: 22, backgroundColor: panel, marginBottom: 10 }}>
              <Svg width={34} height={34} viewBox="0 0 34 34">
                <Circle cx={17} cy={17} r={13.5} fill="none" stroke={t.linje} strokeWidth={5} />
                {f > 0 && (
                  <Circle cx={17} cy={17} r={13.5} fill="none" stroke={l.color} strokeWidth={5} strokeLinecap="round" strokeDasharray={[(84.8 * f) / i.length, 84.8]} transform="rotate(-90 17 17)" />
                )}
              </Svg>
              <View style={{ flex: 1 }}>
                <T b>{l.name}</T>
                <View style={{ ...row, gap: 8 }}>
                  <T c={dim} size={12}>
                    {f} av {i.length} fullført
                  </T>
                  {l.shared && <Icon name="people" size={13} color={dim} />}
                  {l.shared && (
                    <T c={dim} size={12}>
                      Delt
                    </T>
                  )}
                </View>
              </View>
              <Icon name="next" size={17} color={dim} />
            </Btn>
          )
        })}
        {seksjon('Mer')}
        <View style={{ ...kort, marginTop: 10 }}>
          {rad('ferdig', 'check', 'Fullført', String(tasks.filter((o) => o.done).length), { forste: true, go: () => select('done') })}
          {rad('vaner', 'repeat', 'Vaner', String((data.habits ?? []).length), { go: () => visVaner(true) })}
          {tasks.some((o) => o.example) && rad('eks', 'trash', 'Fjern eksempeloppgaver', '', { go: () => ask('demo') })}
        </View>
      </>
    )
  }

  function planlagt() {
    const dager = Array.from({ length: omfang === 'uke' ? 7 : 31 }, (_, i) => shift(today, i))
    const grupper = dager
      .map((d) => ({
        d,
        opp: omfang === 'kal' ? [] : tasks.filter((o) => o.day === d && !o.done).sort(order),
        mot: calendar.events(d).filter((e) => !linked.has(e.id)).sort((a, b) => a.start.localeCompare(b.start)),
      }))
      .filter((g) => g.opp.length || g.mot.length)
    return (
      <>
        <View style={spread}>
          {merke}
          {!web && action('Skjold Kalender', () => openProfile(true), 'calendar')}
        </View>
        <View style={{ marginTop: 14 }}>{tittel('Det som ', 'kommer')}</View>
        <View style={{ ...row, gap: 8, marginTop: 16, marginBottom: 16 }}>
          {pille('uke', 'Uke', null, omfang === 'uke', () => velgOmfang('uke'))}
          {pille('maned', 'Måned', null, omfang === 'maned', () => velgOmfang('maned'))}
          {pille('kal', 'Fra Kalender', null, omfang === 'kal', () => velgOmfang('kal'))}
        </View>
        {meldinger}
        {bridge.enabled && (
          <T size={13} c={bridge.pending ? tone : dim}>
            {bridge.status || 'Klargjør synk …'}
            {bridge.pending ? ' · ' + bridge.pending + ' venter' : ''}
          </T>
        )}
        {grupper.map((g) => (
          <Animated.View key={g.d} entering={inn()} layout={flyt} style={{ flexDirection: 'row', gap: 12, marginBottom: 6 }}>
            <View style={{ width: 52, paddingTop: 12 }}>
              <T size={12} c={dim}>
                {g.d === today ? 'i dag' : ukedag(g.d).slice(0, 3).toLowerCase()}
              </T>
              <T size={24}>{asDate(g.d).getDate()}</T>
            </View>
            <View style={{ flex: 1 }}>
              {g.opp.length > 0 && (
                <View style={{ ...kort, marginBottom: 10, paddingVertical: 4 }}>
                  {g.opp.map((o) => (
                    <View key={o.id} style={{ ...row, gap: 4, paddingLeft: 6, paddingRight: 14 }}>
                      {sirkel(o, 28)}
                      <Btn label={'Rediger ' + o.title} go={() => open(o)} hold={web ? undefined : () => meny(o)} style={{ ...row, flex: 1, minHeight: 48 }}>
                        <View style={{ flex: 1 }}>
                          <T b size={15}>
                            {o.title}
                          </T>
                        </View>
                        <T mono size={12} c={dim}>
                          {o.time || 'hele dagen'}
                        </T>
                      </Btn>
                    </View>
                  ))}
                </View>
              )}
              {g.mot.map((e) => avtale(e, g.d))}
            </View>
          </Animated.View>
        ))}
        {!grupper.length &&
          (omfang === 'kal' && !calendar.origin && !web ? (
            <View style={{ ...center, paddingVertical: 44, gap: 14 }}>
              <Icon name="calendar" size={34} color={tone} />
              <T c={dim}>Skjold Kalender er ikke koblet til</T>
              {pille('kobl', calendar.finding || calendar.busy ? 'Kobler til …' : 'Koble til', null, true, () => openProfile(true))}
            </View>
          ) : (
            tomt(omfang === 'kal' ? 'Ingen avtaler i perioden' : 'Ingenting planlagt', '', 'calendar')
          ))}
      </>
    )
  }

  function sok() {
    const q = query.toLowerCase().trim()
    const treff = q ? tasks.filter((o) => [o.title, o.note, listFor(o.list).name].join(' ').toLowerCase().includes(q)).sort(order) : []
    return (
      <>
        <View style={spread}>{merke}</View>
        <View style={{ marginTop: 14, marginBottom: 16 }}>{tittel('', 'Søk')}</View>
        <View style={{ ...row, gap: 12, backgroundColor: panel, borderRadius: 22, paddingHorizontal: 16, marginBottom: 16 }}>
          <Icon name="search" size={19} color={dim} />
          <TextInput
            accessibilityLabel="Søk"
            placeholder="Søk i titler, notater og lister"
            placeholderTextColor={dim}
            value={query}
            onChangeText={search}
            style={{ flex: 1, minHeight: 52, color: ink, fontFamily: 'Sora_400Regular', fontSize: 16 }}
          />
        </View>
        {meldinger}
        {treff.map(line)}
        {!!q && !treff.length && (
          <View style={{ ...center, paddingVertical: 44, gap: 14 }}>
            <Icon name="search" size={34} color={tone} />
            <T c={dim}>Ingen treff</T>
          </View>
        )}
      </>
    )
  }

  const faner = [
    { navn: 'I dag', icon: 'home' },
    { navn: 'Lister', icon: 'lists' },
    { navn: 'Planlagt', icon: 'calendar' },
    { navn: 'Søk', icon: 'search' },
  ]
  const nede = Math.max(safe.bottom, 14) + 4
  // Én fane: innholdet i en rullevisning. På iOS ligger systemets fanelinje over, ellers vår egen.
  function side(tab: number) {
    return (
      <View style={[{ flex: 1, width: '100%', maxWidth: 600, alignSelf: 'center', backgroundColor: bg }, web && ({ height: '100vh' } as object)]}>
        <ScrollView
          key={tab + selectedFilter}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingHorizontal: 16, paddingTop: Math.max(14, safe.top + 6), paddingBottom: ios ? safe.bottom + 140 : nede + 96 }}
        >
          <Animated.View entering={reduced ? undefined : FadeIn.duration(220)}>
            {tab === 0 ? iDag() : tab === 1 ? listene() : tab === 2 ? planlagt() : sok()}
          </Animated.View>
        </ScrollView>
        {ios && tab !== 0 && <View style={{ position: 'absolute', right: 20, bottom: safe.bottom + 66 }}>{pluss(60, tab === 1 ? selectedFilter : '')}</View>}
      </View>
    )
  }
  return (
    <>
      <StatusBar barStyle={t.lys ? 'dark-content' : 'light-content'} />
      {ios ? (
        <Pages.Provider value={side}>
          <NativeTabs screenListeners={{ tabPress: () => feedback() }} tintColor={tone}>
            <NativeTabs.Trigger name="index" disableAutomaticContentInsets>
              <NativeTabs.Trigger.Icon sf="sun.max" />
              <NativeTabs.Trigger.Label>I dag</NativeTabs.Trigger.Label>
            </NativeTabs.Trigger>
            <NativeTabs.Trigger name="lister" disableAutomaticContentInsets>
              <NativeTabs.Trigger.Icon sf="checklist" />
              <NativeTabs.Trigger.Label>Lister</NativeTabs.Trigger.Label>
            </NativeTabs.Trigger>
            <NativeTabs.Trigger name="planlagt" disableAutomaticContentInsets>
              <NativeTabs.Trigger.Icon sf="calendar" />
              <NativeTabs.Trigger.Label>Planlagt</NativeTabs.Trigger.Label>
            </NativeTabs.Trigger>
            <NativeTabs.Trigger name="sok" role="search" disableAutomaticSearchActivation disableAutomaticContentInsets>
              <NativeTabs.Trigger.Icon sf="magnifyingglass" />
              <NativeTabs.Trigger.Label>Søk</NativeTabs.Trigger.Label>
            </NativeTabs.Trigger>
          </NativeTabs>
        </Pages.Provider>
      ) : (
        <View style={[{ flex: 1, backgroundColor: bg }, web && ({ height: '100vh' } as object)]}>
          {side(fane)}
          <View pointerEvents="box-none" style={[{ position: 'absolute', left: 0, right: 0, bottom: 0, height: nede + 60, width: '100%', maxWidth: 600, alignSelf: 'center' }, web && ({ position: 'fixed', marginHorizontal: 'auto' } as object)]}>
            <View style={{ ...row, gap: 10, position: 'absolute', left: 16, right: 16, bottom: nede }}>
              <View accessibilityRole="tablist" style={{ ...row, gap: 0, flex: 1, height: 60, borderRadius: 30, padding: 6, justifyContent: 'space-between', backgroundColor: t.lys ? '#12131A' : '#262936' }}>
                {faner.map((f, i) => {
                  const on = fane === i
                  return (
                    <Animated.View key={f.navn} layout={flyt} style={on ? undefined : { flex: 1 }}>
                      <Btn
                        label={f.navn}
                        selected={on}
                        go={() => byttFane(i)}
                        style={{ ...row, ...center, gap: 8, height: 48, borderRadius: 24, paddingHorizontal: on ? 18 : 0, backgroundColor: on ? gold : 'transparent' }}
                      >
                        <Icon name={f.icon} size={19} color={on ? onAcc : '#C5C9D8'} />
                        {on && (
                          <T b size={14} c={onAcc}>
                            {f.navn}
                          </T>
                        )}
                      </Btn>
                    </Animated.View>
                  )
                })}
              </View>
              {fane !== 0 && pluss(60, fane === 1 ? selectedFilter : '')}
            </View>
          </View>
        </View>
      )}

      <Modal
        visible={accountOpen}
        animationType={reduced ? 'none' : 'slide'}
        onRequestClose={() => {
          if (!account.busy) finishSetup()
        }}
        presentationStyle="fullScreen"
        statusBarTranslucent
        navigationBarTranslucent
      >
        {!account.connection ? (
          <SkjoldInngang
            key={String(calendarSetup)}
            kalender={calendarSetup}
            opptatt={account.busy}
            feil={setupError || account.status}
            sist={sist}
            oppsettFerdig={!!data.setupDone}
            logginn={(adresse, metode) => {
              if (calendarSetup && data.calendarDisabled && !commit({ ...data, calendarDisabled: false })) return
              void account.login(adresse, metode)
            }}
            nullstill={() => {
              setupIssue('')
              account.message('')
            }}
            demo={() => bytt(true)}
            lokalt={finishSetup}
            annenKonto={() => {
              husk(null)
              void glemSist()
            }}
          />
        ) : (
        <View
          style={{ flex: 1, backgroundColor: bg }}
        >
          <LinearGradient
            colors={[t.merke, bg, bg]}
            start={{ x: 0, y: 0 }}
            end={{ x: 0.9, y: 0.72 }}
            style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 360 }}
          />
          <LinearGradient
            colors={['transparent', bg]}
            style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 360 }}
          />
          <ScrollView automaticallyAdjustKeyboardInsets keyboardDismissMode="interactive"
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{
              flexGrow: 1,
              paddingTop: safe.top + 16,
              paddingHorizontal: 24,
              paddingBottom: safe.bottom + 20,
              gap: 18,
              width: '100%',
              maxWidth: 550,
              alignSelf: 'center',
            }}
          >
            <View style={spread}>
              <View style={row}>
                <SkjoldKontoMerke hoyde={20} />
                <T b>Skjold Cloud</T>
              </View>
              {!account.busy &&
                (data.setupDone || account.connection || calendarSetup) &&
                action('Lukk konto', finishSetup, 'close')}
            </View>
            <View style={{ flexGrow: 1, gap: 18 }}>
            <View style={{ ...center, flex: 1, minHeight: 132 }}>
              <Profile size={108} identity={account.identity} connection={account.connection} />
            </View>
            <View style={{ gap: 18 }}>
              <>
                <T b size={30}>
                  {account.identity?.name ?? 'Skjold-konto'}
                </T>
                {!calendarSetup ? (
                  <View style={{ gap: 14 }}>
                    <T c={dim}>{account.connection.origin}</T>
                    <T>Oppgaver og lister synkroniseres automatisk med Huske.</T>
                    <T c={dim} size={13}>{cloud.status}</T>
                    {!calendar.connection && !!calendar.status && <T c={tone} size={13}>{calendar.status}</T>}
                    {chip('Oppdater Huske-serveren', async () => {
                      if (!account.connection) return
                      try {
                        const svar = await hentApper(account.connection, '/api/apps')
                        const lab = svar.apps.find((a: { id: string }) => a.id === 'lab')?.url
                        if (!lab?.startsWith('https://')) throw new Error()
                        await Linking.openURL(new URL('/oppdater/huske', lab).href)
                      } catch { Alert.alert('Kunne ikke åpne Skjoldlab', 'Sjekk tilkoblingen i Skjold Cloud.') }
                    })}
                    {chip('Synkroniser nå', cloud.retry)}
                    {chip(
                      calendar.connection ? 'Administrer Skjold Kalender' : calendar.finding || calendar.busy ? 'Kobler til Kalender …' : 'Koble til Skjold Kalender',
                      () => openProfile(true)
                    )}
                  </View>
                ) : (
                  <View style={{ backgroundColor: panel, borderRadius: 20, padding: 18, gap: 12 }}>
                    <View style={row}>
                      <Icon name="calendar" color={tone} />
                      <T b>Skjold Kalender</T>
                    </View>
                    <T size={13} c={dim}>
                      {calendar.origin}
                    </T>
                    <T c={calendar.loadError ? tone : ink}>
                      {calendar.loadError || 'Kalenderen er koblet til.'}
                    </T>
                    {bridge.owner && (
                      <View style={spread}>
                        <View style={{ flex: 1 }}>
                          <T>Automatisk toveissynk</T>
                        </View>
                        <Switch
                          accessibilityLabel="Automatisk toveissynk"
                          trackColor={{ true: t.lys ? '#2F55D4' : '#7F9BFF' }}
                          value={bridge.enabled}
                          onValueChange={toggleSync}
                        />
                      </View>
                    )}
                    {bridge.enabled && !!bridge.status && (
                      <T size={13} c={tone}>
                        {bridge.status}
                      </T>
                    )}
                  </View>
                )}
                {!account.busy && (
                  <>
                    {chip('Til Huske', finishSetup, true, '#fff')}
                    {chip(calendarSetup ? 'Koble fra Kalender' : 'Logg ut av Huske', () => {
                      showSettings(false)
                      if (calendarSetup) disconnectCalendar()
                      else void huske.logout()
                    })}
                  </>
                )}
              </>
            {account.busy && <T>Kobler til …</T>}
            {!!(setupError || account.status) && (
              <View accessibilityRole="alert">
                <T c={colors[2]}>{setupError || account.status}</T>
              </View>
            )}
            </View>
            </View>
          </ScrollView>
        </View>
        )}
      </Modal>
      <Modal
        visible={!!draft || adding || !!confirm}
        animationType={reduced ? 'none' : 'slide'}
        presentationStyle="fullScreen"
        statusBarTranslucent
        navigationBarTranslucent
        onRequestClose={close}
      >
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: bg }}>
          <View style={{ flex: 1, width: '100%', maxWidth: 600, alignSelf: 'center' }}>
            <ScrollView
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ paddingHorizontal: 16, paddingTop: Math.max(14, safe.top + 6), paddingBottom: Math.max(safe.bottom, 20) + 12, gap: 12 }}
            >
              {confirm ? (
                <>
                  <View style={spread}>
                    {action('Tilbake', () => (draft && confirm === 'one' ? ask('') : close()), 'back')}
                  </View>
                  {tittel('', 'Bekreft sletting')}
                  <View style={{ ...kort, padding: 18 }}>
                    <T>
                      {confirm === 'demo'
                        ? 'Fjerne alle urørte eksempeloppgaver?'
                        : 'Slette «' +
                          draft?.title +
                          '»?' +
                          (data.mirror && draft && !draft.example && !draft.id.startsWith('kal-') ? ' Oppgaven slettes også fra Huske på andre enheter.' : '') +
                          (draft?.link && !draft.link.conflict ? ' Avtalen slettes også i Skjold Kalender ved neste synk.' : '')}
                    </T>
                  </View>
                  <Btn
                    label="Slett"
                    go={() => commit(confirm === 'demo' ? { ...data, tasks: data.tasks.filter((o) => !o.example) } : removeTask(data, draft!.id))}
                    style={{ ...row, ...center, height: 56, borderRadius: 28, backgroundColor: colors[2] }}
                  >
                    <Icon name="trash" size={18} color={onAcc} />
                    <T b c={onAcc}>
                      Slett
                    </T>
                  </Btn>
                  {pille('avbryt', 'Avbryt', null, false, () => (draft && confirm === 'one' ? ask('') : close()))}
                </>
              ) : adding ? (
                <>
                  <View style={spread}>
                    {action('Lukk', close, 'close')}
                    <T b>Ny liste</T>
                    <View style={{ width: 44 }} />
                  </View>
                  <View style={{ ...kort, padding: 18, gap: 16 }}>
                    <TextInput
                      autoFocus
                      accessibilityLabel="Listenavn"
                      placeholder="Navn på liste"
                      placeholderTextColor={dim}
                      style={{ color: ink, fontFamily: 'Sora_600SemiBold', fontSize: 24, letterSpacing: -0.6 }}
                      value={name}
                      onChangeText={rename}
                    />
                    <View style={{ ...row, flexWrap: 'wrap' }}>
                      {colors.map((c, i) => (
                        <Btn key={c} label={['Lilla', 'Grønn', 'Korall', 'Blå', 'Gull', 'Rosa'][i]} go={() => tint(i)} selected={color === i} style={{ ...center, width: 44, height: 44, borderRadius: 22, backgroundColor: c }}>
                          {color === i && <Icon name="check" color={onAcc} />}
                        </Btn>
                      ))}
                    </View>
                  </View>
                  <Btn
                    label="Opprett liste"
                    go={() => {
                      if (!name.trim() || name.trim().length > 40 || lists.some((l) => l.name.toLowerCase() === name.trim().toLowerCase()))
                        return warn('Velg et unikt listenavn på maks 40 tegn.')
                      commit({ ...data, lists: [...lists, { id: uid(), name: name.trim(), color: colors[color], icon: 'lists' }] })
                      rename('')
                    }}
                    style={{ ...center, height: 60, borderRadius: 30, backgroundColor: sterk }}
                  >
                    <T b size={16} c={lysPaaSterk}>
                      Opprett liste
                    </T>
                  </Btn>
                </>
              ) : (
                draft && (
                  <>
                    {exists ? (
                      <View style={spread}>
                        <View style={{ ...row, gap: 12, flex: 1 }}>
                          {action('Tilbake', close, 'back')}
                          <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: listFor(draft.list).color }} />
                          <T b size={14} c={dim}>
                            {listFor(draft.list).name}
                          </T>
                        </View>
                        <View style={{ ...row, gap: 10 }}>
                          <Btn label={draft.flag ? 'Fjern flagg' : 'Flagg'} selected={draft.flag} go={() => edit({ ...draft, flag: !draft.flag })} style={{ ...circle, backgroundColor: draft.flag ? gold : (circle.backgroundColor as string) }}>
                            <Icon name="star" color={draft.flag ? onAcc : ink} />
                          </Btn>
                          {action('Flere valg', () => visMer(!mer), 'more')}
                        </View>
                      </View>
                    ) : (
                      <View style={spread}>
                        {action('Lukk', close, 'close')}
                        <T b>Ny påminnelse</T>
                        <Btn label="Lagre" material={gold} go={() => void submit(draft)} style={{ ...center, width: 44, height: 44, borderRadius: 22, backgroundColor: gold }}>
                          <Icon name="check" color={onAcc} />
                        </Btn>
                      </View>
                    )}
                    {exists && mer && (
                      <Animated.View entering={inn(180)} style={{ ...row, flexWrap: 'wrap', gap: 8 }}>
                        {pille('u10', 'Utsett 10 min', null, false, () => {
                          if (valid(draft)) void submit(postpone(draft, Date.now()))
                          else warn('Kontroller dato og tid.')
                        })}
                        {pille('umorgen', 'Utsett til i morgen', null, false, () => void submit({ ...draft, day: shift(today, 1) }))}
                        {!draft.link && !bridge.enabled && !!calendar.origin && pille('kal', 'Legg i Skjold Kalender', null, false, () => exportTask(draft))}
                      </Animated.View>
                    )}
                    {exists ? (
                      <View style={{ flexDirection: 'row', gap: 4, marginTop: 4 }}>
                        <Btn tactile={false} label={draft.done ? 'Åpne igjen' : 'Fullfør'} go={() => { feedback(draft.done ? 'choice' : 'complete'); edit({ ...draft, done: !draft.done }) }} style={{ ...center, width: 44, height: 44 }}>
                          <View style={{ ...center, width: 30, height: 30, borderRadius: 15, borderWidth: 2, borderColor: ink, backgroundColor: draft.done ? ink : 'transparent' }}>
                            {draft.done && <Icon name="check" size={16} color={bg} />}
                          </View>
                        </Btn>
                        <View style={{ flex: 1 }}>
                          <TextInput
                            accessibilityLabel="Tittel"
                            multiline
                            placeholder="Hva vil du huske?"
                            placeholderTextColor={dim}
                            value={draft.title}
                            onChangeText={(title) => edit({ ...draft, title: title.replace(/\n/g, ' ') })}
                            style={{ color: ink, fontFamily: 'Sora_600SemiBold', fontSize: 28, lineHeight: 34, letterSpacing: -0.9, paddingVertical: 4 }}
                          />
                          <TextInput
                            accessibilityLabel="Notat"
                            multiline
                            placeholder="Legg til notat"
                            placeholderTextColor={dim}
                            value={draft.note}
                            onChangeText={(note) => edit({ ...draft, note })}
                            style={{ color: dim, fontFamily: 'Sora_400Regular', fontSize: 15, lineHeight: 22, paddingVertical: 4 }}
                          />
                        </View>
                      </View>
                    ) : (
                      <View style={{ ...kort, padding: 18, gap: 4 }}>
                        <T b size={12} c={dim}>
                          Hva vil du huske?
                        </T>
                        <TextInput
                          accessibilityLabel="Tittel"
                          autoFocus
                          placeholder="Skriv her"
                          placeholderTextColor={t.blek}
                          value={draft.title}
                          onChangeText={(title) => edit({ ...draft, title })}
                          style={{ color: ink, fontFamily: 'Sora_600SemiBold', fontSize: 26, letterSpacing: -0.8, paddingVertical: 6 }}
                        />
                        <TextInput
                          accessibilityLabel="Notat"
                          multiline
                          placeholder="Legg til notat"
                          placeholderTextColor={dim}
                          value={draft.note}
                          onChangeText={(note) => edit({ ...draft, note })}
                          style={{ color: ink, fontFamily: 'Sora_400Regular', fontSize: 15, paddingVertical: 4 }}
                        />
                      </View>
                    )}
                    {error !== '' && <T c={colors[2]}>{error}</T>}
                    {seksjon('Når')}
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -16, flexGrow: 0 }} contentContainerStyle={{ paddingHorizontal: 16, gap: 8 }}>
                      {(
                        [
                          ['I dag', today],
                          ['I morgen', shift(today, 1)],
                          ['I helgen', helg],
                          ['Om en uke', shift(today, 7)],
                        ] as const
                      ).map(([navn, d]) => (
                        <Btn key={navn} label={navn} selected={draft.day === d} go={() => edit({ ...draft, day: d })} style={{ ...center, height: 44, borderRadius: 22, paddingHorizontal: 16, backgroundColor: draft.day === d ? gold : panel }}>
                          <T b size={14} c={draft.day === d ? onAcc : ink}>
                            {navn}
                          </T>
                        </Btn>
                      ))}
                    </ScrollView>
                    <View style={kort}>
                      {rad('dato', 'calendar', 'Dato', naar(draft.day), {
                        forste: true,
                        barn: (
                          <>
                            <TextInput style={field} accessibilityLabel="Dato" placeholder="åååå-mm-dd" placeholderTextColor={dim} value={draft.day} onChangeText={(day) => edit({ ...draft, day })} />
                            <View style={row}>{chip('Uten dato', () => edit({ ...draft, day: '', time: '', alert: false, repeat: undefined }), !draft.day)}</View>
                          </>
                        ),
                      })}
                      {rad('tid', 'clock', 'Klokkeslett', draft.time || 'Hele dagen', {
                        barn: (
                          <>
                            <TextInput style={field} accessibilityLabel="Tid" placeholder="tt:mm" placeholderTextColor={dim} value={draft.time} onChangeText={(time) => edit({ ...draft, time })} />
                            <View style={{ ...row, flexWrap: 'wrap' }}>
                              {['08:00', '12:00', '16:00', '20:00'].map((k) => chip(k, () => edit({ ...draft, time: k }), draft.time === k))}
                            </View>
                          </>
                        ),
                      })}
                      {web
                        ? rad('varsel', 'bell', 'Varsel', 'Bare i mobilappen', { go: () => {}, hoyre: <View /> })
                        : rad('varsel', 'bell', 'Varsel', draft.alert ? 'På telefonen' : 'Av', {
                            go: () => edit({ ...draft, alert: !draft.alert }),
                            hoyre: bryter('Varsle på telefonen', draft.alert, (alert) => edit({ ...draft, alert })),
                          })}
                      {rad('gjenta', 'repeat', 'Gjenta', draft.repeat ? gjentak[draft.repeat] : 'Aldri', {
                        barn: (
                          <View style={{ ...row, flexWrap: 'wrap' }}>
                            {chip('Aldri', () => edit({ ...draft, repeat: undefined }), !draft.repeat)}
                            {(Object.keys(gjentak) as Repeat[]).map((r) => chip(gjentak[r], () => edit({ ...draft, repeat: r }), draft.repeat === r))}
                          </View>
                        ),
                      })}
                    </View>
                    {seksjon('Deloppgaver' + (draft.steps?.length ? ' · ' + draft.steps.filter((x) => x.done).length + ' av ' + draft.steps.length : ''))}
                    <View style={kort}>
                      {(draft.steps ?? []).map((x, i) => (
                        <Animated.View
                          key={x.id}
                          entering={inn(200)}
                          layout={flyt}
                          style={{ ...row, gap: 4, paddingHorizontal: 8, borderTopWidth: i ? StyleSheet.hairlineWidth : 0, borderTopColor: t.linje }}
                        >
                          <Btn
                            tactile={false}
                            label={(x.done ? 'Åpne igjen ' : 'Fullfør ') + x.title}
                            go={() => {
                              feedback(x.done ? 'choice' : 'complete')
                              edit({ ...draft, steps: draft.steps!.map((y) => (y.id === x.id ? { ...y, done: !y.done } : y)) })
                            }}
                            style={{ ...center, width: 44, height: 48 }}
                          >
                            <View style={{ ...center, width: 26, height: 26, borderRadius: 13, borderWidth: 2, borderColor: x.done ? gold : ink, backgroundColor: x.done ? gold : 'transparent' }}>
                              {x.done && <Icon name="check" size={15} color={onAcc} />}
                            </View>
                          </Btn>
                          <View style={{ flex: 1 }}>
                            <Text style={{ fontFamily: 'Sora_600SemiBold', fontSize: 15, color: x.done ? dim : ink, textDecorationLine: x.done ? 'line-through' : 'none' }}>{x.title}</Text>
                          </View>
                          <Btn label={'Fjern ' + x.title} go={() => edit({ ...draft, steps: draft.steps!.filter((y) => y.id !== x.id) })} style={{ ...center, width: 44, height: 48 }}>
                            <Icon name="close" size={15} color={dim} />
                          </Btn>
                        </Animated.View>
                      ))}
                      <View style={{ ...row, gap: 14, paddingHorizontal: 18, borderTopWidth: draft.steps?.length ? StyleSheet.hairlineWidth : 0, borderTopColor: t.linje }}>
                        <Icon name="plus" size={18} color={tone} />
                        <TextInput
                          accessibilityLabel="Ny deloppgave"
                          placeholder="Ny deloppgave"
                          placeholderTextColor={tone}
                          returnKeyType="done"
                          blurOnSubmit={false}
                          value={steg}
                          onChangeText={skrivSteg}
                          onSubmitEditing={() => {
                            const title = steg.trim().slice(0, 120)
                            if (!title || (draft.steps?.length ?? 0) >= 30) return
                            feedback('choice')
                            edit({ ...draft, steps: [...(draft.steps ?? []), { id: uid(), title, done: false }] })
                            skrivSteg('')
                          }}
                          style={{ flex: 1, minHeight: 54, color: ink, fontFamily: 'Sora_600SemiBold', fontSize: 15 }}
                        />
                      </View>
                    </View>
                    {seksjon('Mer')}
                    <View style={kort}>
                      {rad('liste', 'lists', exists ? 'Flytt til liste' : 'Liste', listFor(draft.list).name, {
                        forste: true,
                        barn: <View style={{ ...row, flexWrap: 'wrap' }}>{lists.map((l) => chip(l.name, () => edit({ ...draft, list: l.id }), draft.list === l.id, l.color))}</View>,
                      })}
                      {rad('flagg', 'flag', 'Flagg', draft.flag ? 'På' : 'Av', {
                        go: () => edit({ ...draft, flag: !draft.flag }),
                        hoyre: bryter('Merk som viktig', draft.flag, (flag) => edit({ ...draft, flag })),
                      })}
                      {bridge.enabled &&
                        bridge.owner &&
                        (!exists || !draft.link || draft.link.conflict) &&
                        rad('kalsynk', 'calendar', exists ? 'Opprett og synk ny avtale' : 'Synk med Skjold Kalender', '', {
                          go: () => edit(draft.link && !draft.link.conflict ? { ...draft, link: undefined } : attach(draft, bridge.owner!, randomUUID())),
                          hoyre: bryter('Synk med Skjold Kalender', !!draft.link && !draft.link.conflict, (on) =>
                            edit(on ? attach(draft, bridge.owner!, randomUUID()) : { ...draft, link: undefined })
                          ),
                        })}
                    </View>
                    {draft.link?.blocked ? (
                      <T c={tone} size={13}>
                        Kalender beholdt denne avtalen. Kontroller tilleggsopplysninger eller endringer der.
                      </T>
                    ) : draft.link?.conflict ? (
                      <T c={tone} size={13}>
                        Lokal kopi etter endring i Kalender. Sammenlign før du velger å opprette en ny avtale.
                      </T>
                    ) : (
                      draft.link &&
                      exists && (
                        <T c={tone} size={13}>
                          {bridge.enabled ? 'Koblet til Skjold Kalender' : 'Synk satt på pause'}
                        </T>
                      )
                    )}
                    <Btn label={exists ? 'Lagre endringer' : 'Lagre påminnelse'} go={() => void submit(draft)} style={{ ...center, height: 60, borderRadius: 30, backgroundColor: sterk, marginTop: 6 }}>
                      <T b size={16} c={lysPaaSterk}>
                        {exists ? 'Lagre endringer' : 'Lagre påminnelse'}
                      </T>
                    </Btn>
                    {exists && (
                      <Btn label="Slett påminnelse" go={() => ask('one')} style={{ ...row, ...center, height: 56, borderRadius: 28, backgroundColor: panel }}>
                        <Icon name="trash" size={18} color={t.lys ? '#B3261E' : colors[2]} />
                        <T b c={t.lys ? '#B3261E' : colors[2]}>
                          Slett påminnelse
                        </T>
                      </Btn>
                    )}
                  </>
                )
              )}
              {(!!confirm || adding) && error !== '' && <T c={colors[2]}>{error}</T>}
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <Modal visible={innst} animationType={reduced ? 'none' : 'slide'} presentationStyle="fullScreen" onRequestClose={() => visInnst(false)} statusBarTranslucent navigationBarTranslucent>
        <View style={{ flex: 1, backgroundColor: bg }}>
          <View style={{ flex: 1, width: '100%', maxWidth: 600, alignSelf: 'center' }}>
            <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingTop: Math.max(14, safe.top + 6), paddingBottom: Math.max(safe.bottom, 20) + 12, gap: 12 }}>
              <View style={spread}>{action('Tilbake', () => visInnst(false), 'back')}</View>
              {tittel('', 'Innstillinger')}
              <Btn
                label="Konto"
                go={() => {
                  if (web) return
                  visInnst(false)
                  openProfile()
                }}
                style={{ ...row, gap: 14, padding: 16, borderRadius: 24, backgroundColor: t.merke }}
              >
                <Profile size={64} identity={huske.identity} connection={huske.connection} />
                <View style={{ flex: 1, gap: 2 }}>
                  <T b size={17} c={tone}>
                    {huske.connection ? huske.identity?.name ?? 'Skjold-konto' : demo ? 'Demo' : 'Ikke logget inn'}
                  </T>
                  <T size={13}>
                    {huske.connection ? 'Logget inn med Skjold · ' + huske.connection.origin.replace(/^https?:\/\//, '') : web ? 'Innlogging finnes i mobilappen' : 'Logg inn med Skjold for å synke'}
                  </T>
                </View>
                <Icon name="next" size={17} />
              </Btn>
              {error !== '' && <T c={colors[2]}>{error}</T>}
              {seksjon('Påminnelser')}
              <View style={kort}>
                {rad('s-liste', 'lists', 'Standardliste', listFor(valg.liste).name, {
                  forste: true,
                  barn: <View style={{ ...row, flexWrap: 'wrap' }}>{lists.map((l) => chip(l.name, () => velg({ liste: l.id }), listFor(valg.liste).id === l.id, l.color))}</View>,
                })}
                {!web &&
                  rad('s-haptikk', 'pulse', 'Følbar respons', '', {
                    under: 'Små støt når du trykker og fullfører',
                    go: () => velg({ haptikk: !valg.haptikk }),
                    hoyre: bryter('Følbar respons', valg.haptikk, (haptikk) => velg({ haptikk })),
                  })}
              </View>
              {seksjon('Visning')}
              <View style={kort}>
                {rad('s-utseende', 'sun', 'Utseende', { system: 'Følger systemet', lys: 'Lyst', mork: 'Mørkt' }[valg.utseende], {
                  forste: true,
                  barn: (
                    <View style={{ ...row, flexWrap: 'wrap' }}>
                      {chip('Følger systemet', () => velg({ utseende: 'system' }), valg.utseende === 'system')}
                      {chip('Lyst', () => velg({ utseende: 'lys' }), valg.utseende === 'lys')}
                      {chip('Mørkt', () => velg({ utseende: 'mork' }), valg.utseende === 'mork')}
                    </View>
                  ),
                })}
                {rad('s-sortering', 'sort', 'Sortering', valg.sortering === 'tid' ? 'Klokkeslett' : 'Liste', {
                  barn: (
                    <View style={{ ...row, flexWrap: 'wrap' }}>
                      {chip('Etter klokkeslett', () => velg({ sortering: 'tid' }), valg.sortering === 'tid')}
                      {chip('Etter liste', () => velg({ sortering: 'liste' }), valg.sortering === 'liste')}
                    </View>
                  ),
                })}
                {rad('s-fullforte', 'eye', 'Vis fullførte', '', {
                  go: () => velg({ fullforte: !valg.fullforte }),
                  hoyre: bryter('Vis fullførte', valg.fullforte, (fullforte) => velg({ fullforte })),
                })}
              </View>
              {!web && (
                <>
                  {seksjon('Kalender og deling')}
                  <View style={kort}>
                    {rad('s-kal', 'calendar', 'Skjold Kalender', calendar.origin ? 'Tilkoblet' : calendar.finding || calendar.busy ? 'Kobler til …' : 'Koble til', {
                      forste: true,
                      under: calendar.origin ? calendar.origin.replace(/^https?:\/\//, '') : undefined,
                      go: () => {
                        visInnst(false)
                        openProfile(true)
                      },
                    })}
                    {!!calendar.origin &&
                      !!bridge.owner &&
                      rad('s-toveis', 'sync', 'Automatisk toveissynk', '', {
                        under: bridge.enabled ? bridge.status || 'Klargjør synk …' : 'Private enkeltavtaler med klokkeslett',
                        go: toggleSync,
                        hoyre: bryter('Automatisk toveissynk', bridge.enabled, toggleSync),
                      })}
                    {!!calendar.origin &&
                      !calendar.busy &&
                      rad('s-kaloppdater', 'sync', 'Oppdater kalenderen', '', {
                        go: () => {
                          calendar.retry()
                          bridge.retry()
                        },
                      })}
                    {!!calendar.origin && !calendar.busy && rad('s-kalfra', 'logout', 'Koble fra Kalender', '', { go: disconnectCalendar })}
                  </View>
                  {bridge.conflicts > 0 && (
                    <T size={13} c={tone}>
                      Usynkroniserte kopier under Flagget: {bridge.conflicts}
                    </T>
                  )}
                  {bridge.blocked && (
                    <T size={13} c={tone}>
                      En sletting ble avvist. Kontroller avtalen i Kalender.
                    </T>
                  )}
                  {seksjon('Synk og konto')}
                  <View style={kort}>
                    {rad('s-synk', 'sync', 'Synkronisering', '', { forste: true, under: cloud.status, go: cloud.retry })}
                    {rad('s-server', 'info', huske.connection ? 'Konto og server' : 'Logg inn med Skjold', '', {
                      go: () => {
                        visInnst(false)
                        openProfile()
                      },
                    })}
                    {!!huske.connection &&
                      rad('s-ut', 'logout', 'Logg ut', '', {
                        farge: t.lys ? '#B3261E' : colors[2],
                        go: () => {
                          visInnst(false)
                          void huske.logout()
                        },
                      })}
                  </View>
                </>
              )}
              {seksjon('Om')}
              <View style={kort}>
                {rad('s-om', 'info', 'Om Skjold Huske', 'Versjon ' + (Constants.expoConfig?.version ?? ''), {
                  forste: true,
                  barn: (
                    <T size={13} c={dim}>
                      Deloppgaver, gjentakelse og innstillingene lagres på denne enheten. Resten synkes med Huske-serveren når du er logget inn.
                    </T>
                  ),
                })}
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>

      <Modal visible={vaner} animationType={reduced ? 'none' : 'slide'} presentationStyle="fullScreen" onRequestClose={() => visVaner(false)} statusBarTranslucent navigationBarTranslucent>
        <Habits
          avatar={action('Lukk', () => visVaner(false), 'close')}
          today={today}
          items={data.habits ?? []}
          persist={(habits) => !!commit({ ...data, habits })}
          error={error}
        />
      </Modal>
    </>
  )
}
import {LaunchMark} from './LaunchMark'
// På iPhone og iPad tegner systemet fanelinjen (Liquid Glass). Hver fane henter siden sin herfra.
const Pages = React.createContext<(tab: number) => React.ReactNode>(() => null)
export function PlanPage({ tab }: { tab: number }) {
  return <>{React.useContext(Pages)(tab)}</>
}
// Nettleseren tegner ellers sin egen ramme rundt skrivefeltene.
if (Platform.OS === 'web' && typeof document !== 'undefined') {
  const stil = document.createElement('style')
  stil.textContent = 'input,textarea{outline:none}'
  document.head.appendChild(stil)
}
export default function App(){return <><LaunchContent/><LaunchMark/></>}
function LaunchContent() {
  const [demo, bytt] = useState(false)
  // Appen følger systemets lyse eller mørke tema. Fargene settes før noe tegnes.
  bruk(useColorScheme())
  const [ready, failed] = useFonts({ Sora_400Regular, Sora_600SemiBold, IBMPlexMono_500Medium })
  return (
    <SafeAreaProvider style={{ backgroundColor: bg }}>
      {demo && <View style={{ paddingTop: 50, alignItems: "center" }}>{chip("Avslutt demo", () => bytt(false))}</View>}
      {(ready || failed) && <Planner key={String(demo)} demo={demo} bytt={bytt} />}
    </SafeAreaProvider>
  )
}

function Habits({
  avatar,
  today,
  items,
  persist,
  error,
}: {
  today: string
  avatar: React.ReactNode
  items: Habit[]
  persist: (h: Habit[]) => boolean
  error: string
}) {
  const safe = useSafeAreaInsets()
  const [selected, choose] = useState('')
  const day = selected && selected < today ? selected : today
  const week = Array.from({ length: 7 }, (_, i) => shift(monday(day), i))
  const [draft, edit] = useState<Habit | null>(null)
  const [deleting, ask] = useState(false)
  const [message, warn] = useState('')
  function change(h: Habit | null) {
    edit(h)
    ask(false)
    warn('')
  }
  function saveHabit() {
    if (!draft) return
    const title = draft.title.trim()
    if (!title || items.some((x) => x.id !== draft.id && x.title.toLowerCase() === title.toLowerCase()))
      return warn('Velg et eget navn på vanen.')
    const next = { ...draft, title }
    if (
      persist(
        items.some((x) => x.id === next.id)
          ? items.map((x) => (x.id === next.id ? next : x))
          : [...items, next]
      )
    ) {
      change(null)
      choose('')
    }
  }
  return (
    <ScrollView
      style={{ backgroundColor: bg }}
      contentContainerStyle={{
        width: '100%',
        maxWidth: 600,
        alignSelf: 'center',
        paddingHorizontal: 20,
        paddingTop: safe.top + 16,
        paddingBottom: safe.bottom + 110,
        gap: 20,
      }}
      keyboardShouldPersistTaps="handled"
    >
      <View style={spread}>
        <T b size={36}>
          Vaner
        </T>
        <View style={row}>
          {!draft &&
            action('Ny vane', () => change({ id: uid(), title: '', start: today, dates: [] }), 'plus')}
          {avatar}
        </View>
      </View>
      {error !== '' && <T c={colors[2]}>{error}</T>}
      {draft ? (
        <View style={{ gap: 16 }}>
          <T b size={20}>
            {items.some((x) => x.id === draft.id) ? 'Rediger vane' : 'Ny daglig vane'}
          </T>
          <TextInput
            autoFocus
            accessibilityLabel="Navn på vane"
            style={field}
            placeholder="Les i ti minutter"
            placeholderTextColor={dim}
            value={draft.title}
            maxLength={100}
            onChangeText={(title) => edit({ ...draft, title })}
            onSubmitEditing={saveHabit}
          />
          {!!message && <T c={colors[2]}>{message}</T>}
          <View style={row}>
            {chip('Lagre', saveHabit, true)}
            {chip('Avbryt', () => change(null))}
          </View>
          {items.some((x) => x.id === draft.id) &&
            (deleting ? (
              <>
                <T>Slette vanen og hele historikken?</T>
                <View style={row}>
                  {chip(
                    'Ja, slett',
                    () => {
                      if (persist(items.filter((x) => x.id !== draft.id))) change(null)
                    },
                    true,
                    colors[2]
                  )}
                  {chip('Behold', () => ask(false))}
                </View>
              </>
            ) : (
              chip('Slett vane', () => ask(true))
            ))}
        </View>
      ) : (
        <>
          <View style={spread}>
            {action('Forrige uke', () => choose(shift(day, -7)), 'back')}
            <T b>
              {stamp(week[0])} – {stamp(week[6])} {week[6].slice(0, 4)}
            </T>
            {week[6] < today ? (
              action('Neste uke', () => choose(shift(day, 7)), 'next')
            ) : (
              <View style={{ width: 44 }} />
            )}
          </View>
          {day !== today && chip('Til i dag', () => choose(''))}
          {!items.length && (
            <View style={{ ...center, gap: 16, paddingVertical: 24 }}>
              <Bear />
              <T b size={20}>
                Hva vil du gjøre hver dag?
              </T>
              <T c={dim}>Kryss av etter hvert. Historikken blir på denne enheten.</T>
              {chip(
                'Lag din første vane',
                () => change({ id: uid(), title: '', start: today, dates: [] }),
                true
              )}
            </View>
          )}
          {items.map((h) => {
            const total = week.filter((d) => h.dates.includes(d)).length
            const n = streak(h, today)
            return (
              <View
                key={h.id}
                style={{ gap: 12, paddingVertical: 14, borderTopWidth: 1, borderColor: t.linje }}
              >
                <Btn
                  label={'Rediger ' + h.title}
                  go={() => change(h)}
                  style={{ ...spread, minHeight: 48 }}
                >
                  <View style={{ flex: 1, gap: 6 }}>
                    <T b size={19}>
                      {h.title}
                    </T>
                    <T mono size={12} c={dim}>
                      {total} av 7 denne uken · {n} {n === 1 ? 'dag' : 'dager'} på rad nå
                    </T>
                  </View>
                  <Icon name="next" color={dim} />
                </Btn>
                <View style={{ ...row, gap: 0 }}>
                  {week.map((d, i) => {
                    const done = h.dates.includes(d),
                      disabled = d < h.start || d > today
                    return (
                      <Pressable
                        key={d}
                        disabled={disabled}
                        accessibilityRole="checkbox"
                        accessibilityLabel={h.title + ', ' + days[i] + ' ' + stamp(d)}
                        accessibilityState={{ checked: done, disabled }}
                        style={({ pressed }) => ({
                          ...center,
                          flex: 1,
                          gap: 8,
                          minHeight: 84,
                          opacity: disabled ? 0.36 : pressed ? 0.6 : 1,
                        })}
                        onPress={() => {
                          if (persist(items.map((x) => (x.id === h.id ? markHabit(x, d, today) : x))))
                            feedback(done ? 'choice' : 'complete')
                        }}
                      >
                        <T size={12} c={d === today ? tone : dim}>
                          {days[i].slice(0, 2)}
                        </T>
                        <View
                          style={{
                            ...center,
                            width: 34,
                            height: 34,
                            borderRadius: 17,
                            backgroundColor: done ? gold : panel,
                            borderWidth: 1,
                            borderColor: d === today || done ? gold : panel,
                          }}
                        >
                          {done ? (
                            <Icon name="check" size={18} color={onAcc} />
                          ) : (
                            <T mono size={13}>
                              {+d.slice(-2)}
                            </T>
                          )}
                        </View>
                      </Pressable>
                    )
                  })}
                </View>
              </View>
            )
          })}
        </>
      )}
    </ScrollView>
  )
}

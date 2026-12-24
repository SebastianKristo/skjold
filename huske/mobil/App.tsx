import { SkjoldInngang, lesSist, lagreSist, glemSist } from './SkjoldInngang'
import type { Sist } from './inngang'
import { NativeTabs } from 'expo-router/native-tabs'
import { usePathname } from 'expo-router'
import { feedback, haptikk } from './feedback'
import { lesValg, lagreValg } from './innstillinger'
import Animated, { FadeIn, FadeInDown, LinearTransition, ZoomIn } from 'react-native-reanimated'
import { request as hentApper } from './calendar'
import { Profile } from './Profile'
import { LinearGradient } from 'expo-linear-gradient'
import { Image } from 'react-native'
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
  monthGrid,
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
const glass = Platform.OS === 'ios' && isLiquidGlassAvailable() && isGlassEffectAPIAvailable()
const Pages = React.createContext<(tab: number) => React.ReactNode>(() => null)
export function PlanPage({ tab }: { tab: number }) {
  return <>{React.useContext(Pages)(tab)}</>
}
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
  const count = (d: string) => tasks.filter((t) => t.day === d && !t.done).length
  const done = tasks.filter((t) => t.day === day && t.done).length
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
  function page(tab: number) {
    if (tab === 4)
      return (
        <Habits
          avatar={avatar}
          today={today}
          items={data.habits ?? []}
          persist={(habits) => !!commit({ ...data, habits })}
          error={error}
        />
      )
    const filter = tab === 2 ? selectedFilter : ''
    const active = filters.find((f) => f.id === filter)
    const shown = tasks
      .filter((t) =>
        tab === 3
          ? [t.title, t.note, listFor(t.list).name]
              .join(' ')
              .toLowerCase()
              .includes(query.toLowerCase().trim())
          : tab === 2
          ? active?.match(t)
          : t.day === day
      )
      .sort((a, b) => (valg.sortering === 'liste' && tab < 2 ? listFor(a.list).name.localeCompare(listFor(b.list).name, 'nb') : 0) || order(a, b))
    const dagsvisning = tab < 2
    const aapne = dagsvisning ? shown.filter((o) => !o.done) : shown
    const ferdige = dagsvisning ? shown.filter((o) => o.done) : []
    function changeMonth(n: number) {
      const d = asDate(day)
      d.setDate(1)
      d.setMonth(d.getMonth() + n)
      pick(dateKey(d))
    }
    function dates(grid: boolean) {
      const dates = grid ? monthGrid(day) : Array.from({ length: 7 }, (_, i) => shift(monday(day), i))
      return (
        <View style={{ marginHorizontal: -3 }}>
          <View style={{ ...row, gap: 0, marginBottom: 6 }}>
            {days.map((d) => (
              <View key={d} style={{ ...center, flex: 1 }}>
                <T size={12} c={dim}>
                  {d.slice(0, 3)}
                </T>
              </View>
            ))}
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
            {dates.map((d) => (
              <Btn
                key={d}
                go={() => pick(d)}
                label={stamp(d) + ', ' + count(d) + ' åpne, ' + calendar.events(d).length + ' avtaler'}
                selected={day === d}
                style={{ ...center, width: '14.2857%', minHeight: 49 }}
              >
                <View
                  style={{
                    ...center,
                    width: '90%',
                    maxWidth: 46,
                    minHeight: 47,
                    borderRadius: 16,
                    backgroundColor: d === day ? gold : 'transparent',
                    gap: 3,
                    paddingTop: 5,
                  }}
                >
                  <T
                    b
                    size={16}
                    c={
                      d === day
                        ? onAcc
                        : d === today
                        ? tone
                        : grid && d.slice(0, 7) !== day.slice(0, 7)
                        ? t.blek
                        : ink
                    }
                  >
                    {asDate(d).getDate()}
                  </T>
                  <View
                    style={{
                      width: 4,
                      height: 4,
                      borderRadius: 3,
                      backgroundColor:
                        count(d) || calendar.events(d).length ? (d === day ? onAcc : tone) : 'transparent',
                    }}
                  />
                </View>
              </Btn>
            ))}
          </View>
        </View>
      )
    }
    // Ett stort kort per påminnelse, i listens farge. Fullførte kort blir rolige.
    function line(o: Task) {
      const l = listFor(o.list),
        fg = o.done ? dim : onAcc
      return (
        <Animated.View
          key={o.id}
          entering={reduced ? undefined : FadeInDown.duration(260)}
          layout={reduced ? undefined : LinearTransition.duration(220)}
          style={{ ...row, gap: 12, borderRadius: 26, backgroundColor: o.done ? panel : l.color, padding: 16, marginBottom: 12 }}
        >
          <Btn label={'Rediger ' + o.title} go={() => open(o)} hold={web ? undefined : () => meny(o)} style={{ flex: 1, gap: 12, minHeight: 78 }}>
            <View style={{ ...row, gap: 8, flexWrap: 'wrap' }}>
              <View style={{ borderRadius: 12, paddingHorizontal: 10, paddingVertical: 5, backgroundColor: o.done ? t.svak : '#16180D1F' }}>
                <T mono c={fg} size={12}>
                  {o.time || 'Uten tid'}
                </T>
              </View>
              <Icon name={l.icon} size={15} color={fg} />
              <T b c={fg} size={13}>
                {l.name}
              </T>
              {o.flag && <Icon name="flag" size={14} color={fg} />}
              {o.alert && !o.done && <Icon name="bell" color={fg} size={13} />}
              {o.repeat && <Icon name="repeat" color={fg} size={13} />}
            </View>
            <Text
              style={{
                fontFamily: 'Sora_600SemiBold',
                fontSize: 20,
                letterSpacing: -0.6,
                color: fg,
                textDecorationLine: o.done ? 'line-through' : 'none',
              }}
            >
              {o.title}
            </Text>
            {!!o.steps?.length && (
              <T c={fg} size={12}>
                {o.steps.filter((x) => x.done).length} av {o.steps.length} deloppgaver
              </T>
            )}
          </Btn>
          <Btn
            tactile={false}
            label={(o.done ? 'Åpne igjen ' : 'Fullfør ') + o.title}
            go={() => fullfor(o)}
            style={{ ...center, width: 48, height: 48, alignSelf: 'flex-end' }}
          >
            <View
              style={{ ...center, width: 40, height: 40, borderRadius: 20, borderWidth: 1.8, borderColor: fg, backgroundColor: o.done ? dim : 'transparent' }}
            >
              {o.done && (
                <Animated.View entering={reduced ? undefined : ZoomIn.springify().damping(12)}>
                  <Icon name="check" size={20} color={panel} />
                </Animated.View>
              )}
            </View>
          </Btn>
        </Animated.View>
      )
    }
    const heading =
      tab === 0
        ? day === today
          ? 'I dag'
          : days[(asDate(day).getDay() + 6) % 7]
        : tab === 1
        ? 'Kalender'
        : tab === 2
        ? active?.name ?? 'Lister'
        : 'Søk'
    const appointments = calendar
      .events(day)
      .filter((e) => !linked.has(e.id))
      .sort((a, b) => a.start.localeCompare(b.start))
    return (
      <View style={[{ flex: 1, width: '100%', maxWidth: 600, alignSelf: 'center', backgroundColor: bg }, web && ({ height: '100vh' } as object)]}>
        <ScrollView
          key={tab + filter}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 130 + safe.bottom }}
        >
          <View
            style={{
              marginHorizontal: -20,
              paddingHorizontal: 22,
              // Nettutgaven har fanelinjen øverst, over innholdet.
              paddingTop: Math.max(14, safe.top + 6) + (web ? 58 : 0),
              paddingBottom: 22,
              minHeight: tab === 0 ? 150 + safe.top : 120,
              gap: 16,
            }}
          >
            <View style={spread}>
              {active ? (
                action('Tilbake', () => select(''), 'back')
              ) : (
                <View style={{ ...row, gap: 6 }}>
                  <Image
                    source={require('./assets/icon.png')}
                    style={{ width: 24, height: 24, borderRadius: 6 }}
                  />
                  <T b size={16}>
                    Huske
                  </T>
                </View>
              )}
              <View style={{ ...row, gap: 4 }}>
                {tab < 2 ? (
                  <View style={{ ...row, gap: 5 }}>
                    {action('Forrige', () => (tab ? changeMonth(-1) : pick(shift(day, -7))), 'back')}
                    {action('Neste', () => (tab ? changeMonth(1) : pick(shift(day, 7))), 'next')}
                  </View>
                ) : tab === 2 && !active ? (
                  action('Ny liste', () => add(true), 'plus')
                ) : null}
                {action('Innstillinger', () => visInnst(true), 'gear')}
                {avatar}
              </View>
            </View>
            <View style={{ gap: 6, marginTop: 'auto' }}>
              {tab === 0 && (
                <T mono c={tone} size={13}>
                  {stamp(day).toUpperCase()}
                </T>
              )}
              <View style={spread}>
                <View style={{ flex: 1 }}>
                  <T b size={36}>
                    {heading}
                  </T>
                </View>
                {tab < 2 && day !== today && chip('I dag', () => pick(today))}
              </View>
              {tab === 0 && (
                <T size={13} c={dim}>
                  {count(day)} igjen · {done} fullført
                </T>
              )}
            </View>
          </View>
          {tab === 1 && (
            <View style={{ paddingBottom: 18 }}>
              <T b size={20}>
                {months[asDate(day).getMonth()]} {day.slice(0, 4)}
              </T>
            </View>
          )}
          {tab < 2 && dates(tab === 1)}
          {tab === 1 && !web && (
            <View style={{ marginTop: 10, gap: 12 }}>
              <Btn
                material
                label="Skjold Kalender"
                go={() => (calendar.origin ? showSettings(!settings) : openProfile(true))}
                style={{
                  ...spread,
                  minHeight: 50,
                  paddingHorizontal: 16,
                  backgroundColor: panel,
                  borderRadius: 25,
                }}
              >
                <Icon name="calendar" color={tone} />
                <View style={{ flex: 1 }}>
                  <T b size={14}>
                    Skjold Kalender
                  </T>
                </View>
                <T c={tone} size={13}>
                  {calendar.origin ? (settings ? 'Lukk' : 'Tilkoblet') : calendar.finding || calendar.busy ? 'Kobler til …' : 'Koble til'}
                </T>
              </Btn>
              {settings && calendar.origin && (
                <View style={{ gap: 12, padding: 15, borderRadius: 20, backgroundColor: panel }}>
                  <>
                    <T size={13}>{calendar.origin}</T>
                    <T size={13} c={dim}>
                      Synk gjelder private enkeltavtaler med klokkeslett som er lagret lokalt i
                      Skjoldlab. Andre avtaler vises separat.
                    </T>
                    {bridge.owner ? (
                      <View style={spread}>
                        <T b>Automatisk toveissynk</T>
                        <Switch
                          accessibilityLabel="Automatisk toveissynk"
                          trackColor={{ true: t.lys ? '#6B8F00' : '#9DB83A' }}
                          value={bridge.enabled}
                          onValueChange={toggleSync}
                        />
                      </View>
                    ) : (
                      <T c={tone} size={13}>
                        Koble fra og logg inn igjen for å aktivere synk.
                      </T>
                    )}
                    {bridge.enabled && (
                      <T size={13} c={dim}>
                        Synkroniserte oppgaver slettes begge steder. Varsler for importerte avtaler er av
                        til du velger dem.
                      </T>
                    )}
                    {bridge.enabled && !!bridge.background && (
                      <T size={13} c={tone}>
                        {bridge.background}
                      </T>
                    )}
                    {!calendar.busy && (
                      <View style={{ ...row, flexWrap: 'wrap' }}>
                        {chip('Oppdater', () => {
                          calendar.retry()
                          bridge.retry()
                        })}
                        {chip('Koble fra', disconnectCalendar)}
                      </View>
                    )}
                  </>
                  {calendar.busy && <T>Kobler til …</T>}
                  {!!calendar.status && (
                    <T size={13} c={tone}>
                      {calendar.status}
                    </T>
                  )}
                </View>
              )}
            </View>
          )}
          {tab === 1 && bridge.enabled && (
            <View style={{ gap: 6, marginTop: 8 }}>
              <T size={13} c={bridge.pending ? tone : dim}>
                {bridge.status || 'Klargjør synk …'}
                {bridge.pending ? ' · ' + bridge.pending + ' venter' : ''}
              </T>
              {bridge.blocked && (
                <T size={13} c={tone}>
                  En sletting ble avvist. Kontroller avtalen i Kalender.
                </T>
              )}
              {bridge.conflicts > 0 && (
                <T size={13} c={tone}>
                  Usynkroniserte kopier under Merket: {bridge.conflicts}
                </T>
              )}
            </View>
          )}
          {tab < 2 && !!calendar.loadError && (
            <T size={13} c={dim}>
              {calendar.loadError}
            </T>
          )}
          {tab < 2 && appointments.length > 0 && (
            <View style={{ marginTop: 18, gap: 8 }}>
              <T b size={17}>
                Avtaler
              </T>
              {appointments.map((e) => {
                const time = onDay(e, day) ?? ''
                return (
                  <Btn
                    key={e.id + e.start}
                    label={'Lag påminnelse fra ' + e.title}
                    go={() => {
                      const t = {
                        id: uid(),
                        title: e.title,
                        day,
                        time: time.includes(':') ? time : '09:00',
                        list: lists[0].id,
                        note: '',
                        done: false,
                        flag: false,
                        alert: false,
                      }
                      open({ ...t, alert: when(t).getTime() > Date.now() })
                    }}
                    style={{ ...row, padding: 15, borderRadius: 17, backgroundColor: panel }}
                  >
                    <T mono size={12} c={tone}>
                      {time}
                    </T>
                    <View style={{ flex: 1 }}>
                      <T b size={14}>
                        {e.title}
                      </T>
                    </View>
                    <Icon name="bell" color={tone} />
                  </Btn>
                )
              })}
            </View>
          )}
          {tab === 3 && (
            <TextInput
              accessibilityLabel="Søk"
              placeholder="Søk i titler, notater og lister"
              placeholderTextColor={dim}
              value={query}
              onChangeText={search}
              style={field}
            />
          )}
          {notice !== '' && <T c={tone}>{notice}</T>}
          {!draft && !adding && !confirm && error !== '' && <T c={colors[2]}>{error}</T>}
          {tab === 2 && !active ? (
            <View style={{ gap: 12 }}>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' }}>
                {filters.slice(0, 4).map((f) => (
                  <Btn
                    key={f.id}
                    label={f.name}
                    go={() => select(f.id)}
                    style={{
                      width: '48.5%',
                      backgroundColor: f.color,
                      borderRadius: 22,
                      padding: 17,
                      gap: 18,
                      marginBottom: 11,
                    }}
                  >
                    <View style={spread}>
                      <Icon name={f.icon} color={onAcc} size={25} />
                      <T c={onAcc} b size={26}>
                        {tasks.filter(f.match).length}
                      </T>
                    </View>
                    <T b size={16} c={onAcc}>
                      {f.name}
                    </T>
                  </Btn>
                ))}
              </View>
              <View style={spread}>
                <T b size={21}>
                  Mine lister
                </T>
                {chip('Ny liste', () => add(true))}
              </View>
              {lists.map((l) => (
                <Btn
                  key={l.id}
                  label={l.name}
                  go={() => select(l.id)}
                  style={{ ...row, padding: 15, borderRadius: 20, backgroundColor: panel }}
                >
                  <View style={{ ...center, width: 38, height: 38, borderRadius: 19, backgroundColor: l.color }}>
                    <Icon name={l.icon} size={19} color={onAcc} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <T b>{l.name}</T>
                    {l.shared && <T c={dim} size={12}>Delt liste</T>}
                  </View>
                  <T mono c={dim}>
                    {tasks.filter((t) => !t.done && t.list === l.id).length}
                  </T>
                  <Icon name="next" size={17} color={dim} />
                </Btn>
              ))}
              {tasks.some((t) => t.example) && chip('Fjern eksempeloppgaver', () => ask('demo'))}
              <T size={12} c={dim}>
                {cloud.status}
              </T>
            </View>
          ) : (
            <>
              <View style={{ ...spread, marginTop: 22, marginBottom: 15 }}>
                <T b size={19}>
                  {tab === 0 ? 'Dagsplan' : tab === 1 ? stamp(day) : 'Påminnelser'}
                </T>
                <T mono c={dim} size={13}>
                  {shown.length} totalt
                </T>
              </View>
              {aapne.map((t, i) => (
                <React.Fragment key={t.id}>
                  {tab > 1 && t.day !== aapne[i - 1]?.day && (
                    <View style={{ paddingVertical: 12 }}>
                      <T size={13} c={tone} mono>
                        {stamp(t.day)} {t.day.slice(0, 4)}
                      </T>
                    </View>
                  )}
                  {line(t)}
                </React.Fragment>
              ))}
              {valg.fullforte && ferdige.length > 0 && (
                <Animated.View layout={reduced ? undefined : LinearTransition.duration(220)}>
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
              )}
              {!shown.length && (
                <Animated.View entering={reduced ? undefined : FadeIn.duration(300)} style={{ ...center, paddingVertical: 38, gap: 14 }}>
                  <Icon name={tab === 3 ? 'search' : 'today'} size={34} color={tone} />
                  <T c={dim}>{tab === 3 ? 'Ingen treff' : 'Ingen påminnelser her'}</T>
                  {chip('Ny påminnelse', () => create(filter))}
                </Animated.View>
              )}
            </>
          )}
        </ScrollView>
        <View
          style={{
            position: 'absolute',
            right: 20,
            bottom: Platform.OS === 'ios' ? safe.bottom + 66 : 18,
          }}
        >
          {' '}
          <Btn
            label="Ny påminnelse"
            material={gold}
            go={() => create(filter)}
            style={{ ...center, width: 61, height: 61, borderRadius: 32, backgroundColor: gold }}
          >
            <Icon name="plus" color={onAcc} size={30} />
          </Btn>
        </View>
      </View>
    )
  }
  return (
    <>
      <StatusBar barStyle={t.lys ? "dark-content" : "light-content"} />
      <Pages.Provider value={page}>
        <NativeTabs
          screenListeners={{ tabPress: () => feedback() }}
          tintColor={tone}
          backgroundColor={Platform.OS === 'ios' ? undefined : panel}
          indicatorColor={t.merke}
          labelVisibilityMode="labeled"
        >
          <NativeTabs.Trigger name="index" disableAutomaticContentInsets>
            <NativeTabs.Trigger.Icon sf="sun.max" drawable="huske_index" />
            <NativeTabs.Trigger.Label>I dag</NativeTabs.Trigger.Label>
          </NativeTabs.Trigger>
          <NativeTabs.Trigger name="kalender" disableAutomaticContentInsets>
            <NativeTabs.Trigger.Icon sf="calendar" drawable="huske_kalender" />
            <NativeTabs.Trigger.Label>Kalender</NativeTabs.Trigger.Label>
          </NativeTabs.Trigger>
          <NativeTabs.Trigger name="vaner" disableAutomaticContentInsets>
            <NativeTabs.Trigger.Icon sf="repeat" drawable="huske_vaner" />
            <NativeTabs.Trigger.Label>Vaner</NativeTabs.Trigger.Label>
          </NativeTabs.Trigger>
          <NativeTabs.Trigger name="lister" disableAutomaticContentInsets>
            <NativeTabs.Trigger.Icon sf="checklist" drawable="huske_lister" />
            <NativeTabs.Trigger.Label>Lister</NativeTabs.Trigger.Label>
          </NativeTabs.Trigger>
          <NativeTabs.Trigger name="sok" disableAutomaticContentInsets>
            <NativeTabs.Trigger.Icon sf="magnifyingglass" drawable="huske_sok" />
            <NativeTabs.Trigger.Label>Søk</NativeTabs.Trigger.Label>
          </NativeTabs.Trigger>
        </NativeTabs>
      </Pages.Provider>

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
                          trackColor={{ true: t.lys ? '#6B8F00' : '#9DB83A' }}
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
        transparent={!glass}
        presentationStyle={glass ? 'pageSheet' : 'overFullScreen'}
        allowSwipeDismissal={glass}
        onRequestClose={close}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={{
            flex: 1,
            backgroundColor: glass ? panel : t.slor,
            justifyContent: 'flex-end',
            paddingTop: glass ? 12 : safe.top + 16,
          }}
        >
          <View
            style={{
              maxHeight: '100%',
              ...(glass ? { flex: 1 } : {}),
              backgroundColor: panel,
              borderTopLeftRadius: 30,
              borderTopRightRadius: 30,
              width: '100%',
              maxWidth: 600,
              alignSelf: 'center',
            }}
          >
            <ScrollView
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ padding: 22, gap: 16, paddingBottom: Math.max(safe.bottom, 25) }}
            >
              <View style={spread}>
                <View style={{ flex: 1 }}>
                  <T b size={21}>
                    {confirm
                      ? 'Bekreft sletting'
                      : adding
                      ? 'Ny liste'
                      : exists
                      ? 'Rediger påminnelse'
                      : 'Ny påminnelse'}
                  </T>
                </View>
                {action('Lukk', close, 'close')}
              </View>
              {confirm ? (
                <>
                  <T>
                    {confirm === 'demo'
                      ? 'Fjerne alle urørte eksempeloppgaver?'
                      : 'Slette «' +
                        draft?.title +
                        '»?' +
                        (data.mirror && draft && !draft.example && !draft.id.startsWith('kal-') ? ' Oppgaven slettes også fra Huske på andre enheter.' : '') +
                        (draft?.link && !draft.link.conflict
                          ? ' Avtalen slettes også i Skjold Kalender ved neste synk.'
                          : '')}
                  </T>
                  {chip(
                    'Slett',
                    () =>
                      commit(
                        confirm === 'demo'
                          ? { ...data, tasks: data.tasks.filter((t) => !t.example) }
                          : removeTask(data, draft!.id)
                      ),
                    true,
                    colors[2]
                  )}
                  {chip('Avbryt', () => ask(''))}
                </>
              ) : adding ? (
                <>
                  <TextInput
                    autoFocus
                    accessibilityLabel="Listenavn"
                    placeholder="Navn på liste"
                    placeholderTextColor={dim}
                    style={field}
                    value={name}
                    onChangeText={rename}
                  />
                  <View style={{ ...row, flexWrap: 'wrap' }}>
                    {colors.map((c, i) => (
                      <Btn
                        key={c}
                        label={['Lilla', 'Grønn', 'Korall', 'Blå', 'Gull', 'Rosa'][i]}
                        go={() => tint(i)}
                        style={{ ...circle, backgroundColor: c }}
                      >
                        {color === i && <Icon name="check" color={onAcc} />}
                      </Btn>
                    ))}
                  </View>
                  {chip(
                    'Opprett liste',
                    () => {
                      if (
                        !name.trim() || name.trim().length > 40 ||
                        lists.some((l) => l.name.toLowerCase() === name.trim().toLowerCase())
                      )
                        return warn('Velg et unikt listenavn på maks 40 tegn.')
                      commit({
                        ...data,
                        lists: [
                          ...lists,
                          { id: uid(), name: name.trim(), color: colors[color], icon: 'lists' },
                        ],
                      })
                      rename('')
                    },
                    true
                  )}
                </>
              ) : (
                draft && (
                  <>
                    <TextInput
                      style={field}
                      accessibilityLabel="Tittel"
                      autoFocus={!exists}
                      placeholder="Hva vil du huske?"
                      placeholderTextColor={dim}
                      value={draft.title}
                      onChangeText={(title) => edit({ ...draft, title })}
                    />
                    <TextInput
                      style={field}
                      accessibilityLabel="Notat"
                      multiline
                      placeholder="Legg til et notat"
                      placeholderTextColor={dim}
                      value={draft.note}
                      onChangeText={(note) => edit({ ...draft, note })}
                    />
                    <View style={{ ...row, flexWrap: 'wrap' }}>
                      {[0, 1, 7].map((n, i) =>
                        chip(
                          ['I dag', 'I morgen', 'Om en uke'][i],
                          () => edit({ ...draft, day: shift(today, n) }),
                          draft.day === shift(today, n)
                        )
                      )}
                    </View>
                    <View style={row}>
                      <View style={{ flex: 1.6, gap: 7 }}>
                        <T size={12} c={dim}>
                          Dato (åååå-mm-dd)
                        </T>
                        <TextInput
                          style={field}
                          accessibilityLabel="Dato"
                          value={draft.day}
                          onChangeText={(day) => edit({ ...draft, day })}
                        />
                      </View>
                      <View style={{ flex: 1, gap: 7 }}>
                        <T size={12} c={dim}>
                          Tid (tt:mm)
                        </T>
                        <TextInput
                          style={field}
                          accessibilityLabel="Tid"
                          value={draft.time}
                          onChangeText={(time) => edit({ ...draft, time })}
                        />
                      </View>
                    </View>
                    <T b>Gjenta</T>
                    <View style={{ ...row, flexWrap: 'wrap' }}>
                      {chip('Aldri', () => edit({ ...draft, repeat: undefined }), !draft.repeat)}
                      {(Object.keys(gjentak) as Repeat[]).map((r) =>
                        chip(gjentak[r], () => edit({ ...draft, repeat: r }), draft.repeat === r)
                      )}
                    </View>
                    <T b>
                      Deloppgaver{draft.steps?.length ? ' · ' + draft.steps.filter((x) => x.done).length + ' av ' + draft.steps.length : ''}
                    </T>
                    {(draft.steps ?? []).map((x) => (
                      <Animated.View key={x.id} entering={reduced ? undefined : FadeInDown.duration(200)} layout={reduced ? undefined : LinearTransition.duration(200)} style={{ ...row, gap: 4 }}>
                        <Btn
                          tactile={false}
                          label={(x.done ? 'Åpne igjen ' : 'Fullfør ') + x.title}
                          go={() => {
                            feedback(x.done ? 'choice' : 'complete')
                            edit({ ...draft, steps: draft.steps!.map((y) => (y.id === x.id ? { ...y, done: !y.done } : y)) })
                          }}
                          style={{ ...center, width: 44, height: 44 }}
                        >
                          <View style={{ ...center, width: 26, height: 26, borderRadius: 13, borderWidth: 1.6, borderColor: x.done ? gold : dim, backgroundColor: x.done ? gold : 'transparent' }}>
                            {x.done && <Icon name="check" size={15} color={onAcc} />}
                          </View>
                        </Btn>
                        <View style={{ flex: 1 }}>
                          <Text style={{ fontFamily: 'Sora_400Regular', fontSize: 15, color: x.done ? dim : ink, textDecorationLine: x.done ? 'line-through' : 'none' }}>
                            {x.title}
                          </Text>
                        </View>
                        <Btn label={'Fjern ' + x.title} go={() => edit({ ...draft, steps: draft.steps!.filter((y) => y.id !== x.id) })} style={{ ...center, width: 44, height: 44 }}>
                          <Icon name="close" size={16} color={dim} />
                        </Btn>
                      </Animated.View>
                    ))}
                    <TextInput
                      style={field}
                      accessibilityLabel="Ny deloppgave"
                      placeholder="Ny deloppgave"
                      placeholderTextColor={dim}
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
                    />
                    <T b>Liste</T>
                    <View style={{ ...row, flexWrap: 'wrap' }}>
                      {lists.map((l) =>
                        chip(l.shared ? l.name + ' · Delt' : l.name, () => edit({ ...draft, list: l.id }), draft.list === l.id, l.color)
                      )}
                    </View>
                    <View style={spread}>
                      <T>Merk som viktig</T>
                      <Switch
                        accessibilityLabel="Merk som viktig"
                        trackColor={{ true: t.lys ? '#6B8F00' : '#9DB83A' }}
                        value={draft.flag}
                        onValueChange={(flag) => edit({ ...draft, flag })}
                      />
                    </View>
                    {web ? (
                      <T c={dim} size={13}>
                        Lokale varsler er tilgjengelige i mobilappen.
                      </T>
                    ) : (
                      <View style={spread}>
                        <T>Varsle på telefonen</T>
                        <Switch
                          accessibilityLabel="Varsle"
                          trackColor={{ true: t.lys ? '#6B8F00' : '#9DB83A' }}
                          value={draft.alert}
                          onValueChange={(alert) => edit({ ...draft, alert })}
                        />
                      </View>
                    )}
                    {draft.link?.blocked ? (
                      <T c={tone} size={13}>
                        Kalender beholdt denne avtalen. Kontroller tilleggsopplysninger eller endringer
                        der.
                      </T>
                    ) : draft.link?.conflict ? (
                      <T c={tone} size={13}>
                        Lokal kopi etter endring i Kalender. Sammenlign før du velger å opprette en ny
                        avtale.
                      </T>
                    ) : (
                      draft.link &&
                      exists && (
                        <T c={tone} size={13}>
                          {bridge.enabled ? 'Koblet til Skjold Kalender' : 'Synk satt på pause'}
                        </T>
                      )
                    )}
                    {bridge.enabled &&
                      bridge.owner &&
                      (!exists || !draft.link || draft.link.conflict) && (
                        <View style={spread}>
                          <View style={{ flex: 1 }}>
                            <T>{exists ? 'Opprett og synk ny avtale' : 'Synk med Skjold Kalender'}</T>
                          </View>
                          <Switch
                            accessibilityLabel="Synk med Skjold Kalender"
                            value={!!draft.link && !draft.link.conflict}
                            onValueChange={(on) =>
                              edit(
                                on
                                  ? attach(draft, bridge.owner!, randomUUID())
                                  : { ...draft, link: undefined }
                              )
                            }
                          />
                        </View>
                      )}
                    {chip('Lagre', () => void submit(draft), true)}
                    {exists &&
                      !draft.link &&
                      !bridge.enabled &&
                      calendar.origin &&
                      chip('Legg i Skjold Kalender', () => exportTask(draft))}
                    {exists && (
                      <View style={{ ...row, flexWrap: 'wrap' }}>
                        {chip('Utsett 10 min', () => {
                          if (valid(draft)) void submit(postpone(draft, Date.now()))
                          else warn('Kontroller dato og tid.')
                        })}
                        {chip('Slett', () => ask('one'))}
                      </View>
                    )}
                  </>
                )
              )}
              {error !== '' && <T c={colors[2]}>{error}</T>}
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <Modal visible={innst} transparent animationType={reduced ? 'none' : 'slide'} onRequestClose={() => visInnst(false)} statusBarTranslucent navigationBarTranslucent>
        <View style={{ flex: 1, backgroundColor: t.slor, justifyContent: 'flex-end', paddingTop: safe.top + 16 }}>
          <View style={{ maxHeight: '100%', backgroundColor: bg, borderTopLeftRadius: 30, borderTopRightRadius: 30, width: '100%', maxWidth: 600, alignSelf: 'center' }}>
            <ScrollView contentContainerStyle={{ padding: 22, gap: 14, paddingBottom: Math.max(safe.bottom, 25) }}>
              <View style={spread}>
                <View style={{ flex: 1 }}>
                  <T b size={26}>
                    Innstillinger
                  </T>
                </View>
                {action('Lukk', () => visInnst(false), 'close')}
              </View>
              <T mono c={dim} size={12}>
                UTSEENDE
              </T>
              <View style={{ gap: 12, padding: 16, borderRadius: 22, backgroundColor: panel }}>
                <View style={{ ...row, flexWrap: 'wrap' }}>
                  {chip('Følger systemet', () => velg({ utseende: 'system' }), valg.utseende === 'system')}
                  {chip('Lyst', () => velg({ utseende: 'lys' }), valg.utseende === 'lys')}
                  {chip('Mørkt', () => velg({ utseende: 'mork' }), valg.utseende === 'mork')}
                </View>
              </View>
              <T mono c={dim} size={12}>
                PÅMINNELSER
              </T>
              <View style={{ gap: 14, padding: 16, borderRadius: 22, backgroundColor: panel }}>
                <T b size={14}>
                  Standardliste
                </T>
                <View style={{ ...row, flexWrap: 'wrap' }}>
                  {lists.map((l) => chip(l.name, () => velg({ liste: l.id }), listFor(valg.liste).id === l.id, l.color))}
                </View>
                <T b size={14}>
                  Sortering på dagen
                </T>
                <View style={{ ...row, flexWrap: 'wrap' }}>
                  {chip('Etter klokkeslett', () => velg({ sortering: 'tid' }), valg.sortering === 'tid')}
                  {chip('Etter liste', () => velg({ sortering: 'liste' }), valg.sortering === 'liste')}
                </View>
                <View style={spread}>
                  <View style={{ flex: 1 }}>
                    <T>Vis fullførte</T>
                  </View>
                  <Switch accessibilityLabel="Vis fullførte" trackColor={{ true: t.lys ? '#6B8F00' : '#9DB83A' }} value={valg.fullforte} onValueChange={(fullforte) => velg({ fullforte })} />
                </View>
              </View>
              {!web && (
                <>
                  <T mono c={dim} size={12}>
                    FØLELSE
                  </T>
                  <View style={{ padding: 16, borderRadius: 22, backgroundColor: panel }}>
                    <View style={spread}>
                      <View style={{ flex: 1 }}>
                        <T>Følbar respons</T>
                      </View>
                      <Switch accessibilityLabel="Følbar respons" trackColor={{ true: t.lys ? '#6B8F00' : '#9DB83A' }} value={valg.haptikk} onValueChange={(haptikk) => velg({ haptikk })} />
                    </View>
                  </View>
                  <T mono c={dim} size={12}>
                    KONTO OG SYNK
                  </T>
                  <Btn
                    label="Konto og Skjold Kalender"
                    go={() => {
                      visInnst(false)
                      openProfile()
                    }}
                    style={{ ...spread, padding: 16, borderRadius: 22, backgroundColor: panel }}
                  >
                    <View style={{ flex: 1, gap: 3 }}>
                      <T b size={14}>
                        {huske.connection ? huske.identity?.name ?? 'Skjold-konto' : 'Logg inn med Skjold'}
                      </T>
                      <T c={dim} size={12}>
                        {cloud.status}
                      </T>
                    </View>
                    <Icon name="next" size={17} color={dim} />
                  </Btn>
                </>
              )}
              {error !== '' && <T c={colors[2]}>{error}</T>}
              <T c={dim} size={12}>
                Deloppgaver og gjentakelse lagres på denne enheten.
              </T>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </>
  )
}
import {LaunchMark} from './LaunchMark'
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

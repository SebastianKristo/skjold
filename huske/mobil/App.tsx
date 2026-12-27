// Skjold Huske 6. Setter sammen lageret, innloggingen, synken og skjermene. Skjermene ligger i ui/.
import { useFonts } from 'expo-font'
import React, { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { AppState, BackHandler, Keyboard, KeyboardAvoidingView, Platform, StatusBar, StyleSheet, View, useColorScheme, ScrollView } from 'react-native'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import Animated, { SlideInRight, useReducedMotion, useSharedValue } from 'react-native-reanimated'
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context'
import * as Crypto from 'expo-crypto'
import { tilData } from './bro'
import { feedback, haptikk } from './feedback'
import { naa as tidNaa, pluss } from './felles/tolk.js'
import type { Utkast } from './hurtig'
import type { Sist } from './inngang'
import { lagreValg, lesValg } from './innstillinger'
import { butikk } from './lager'
import { LaunchMark } from './LaunchMark'
import { aapne, fullfor, finn, sti, synlige, utsett, type Endring, type Oppgave } from './modell'
import type { Valg } from './plan'
import { settVarsler } from './planleggVarsler'
import { scope } from './reconcile'
import { SkjoldInngang, glemSist, lagreSist, lesSist } from './SkjoldInngang'
import { harInnhold } from './synk6'
import { dag, kveld } from './tema'
import { DialogVindu, MenyArk, Toast, type Beskjed } from './ui/Ark'
import { Bunnmeny } from './ui/Bunnmeny'
import { Detaljer } from './ui/Detaljer'
import { IDag, Lister, Planlagt, Sok } from './ui/Fanene'
import { Hjelp, Innstillinger, Kalenderside, Konto, Vaner, Varselside } from './ui/Innstillinger'
import { Listeside, Mappeside } from './ui/Listeside'
import { NyOppgave } from './ui/NyOppgave'
import { Spok } from './ui/Rad'
import { DatoArk, ListeVelger } from './ui/Velgere'
import { Velkomst } from './ui/Velkomst'
import { Kontekst, type Dialog, type H, type Spokelse, type Sted } from './ui/kontekst'
import { Stor, T, TemaKontekst } from './ui/sett'
import { useAccount, useCalendar } from './useCalendar'
import { delDomene, lesDomene } from './innlogging'
import { useGlimt } from './useGlimt'
import { useSynk } from './useSynk'
import { useSync } from './useSync'
import { beOmTillatelse, harTillatelse, lyttSvar } from './varsler'
import { rydd } from './vedlegg'

export default function App() {
  const [klar, feil] = useFonts({ 'HankenGrotesk-Regular': require('./assets/HankenGrotesk-Regular.ttf'), 'HankenGrotesk-SemiBold': require('./assets/HankenGrotesk-SemiBold.ttf'), 'HankenGrotesk-Bold': require('./assets/HankenGrotesk-Bold.ttf') })
  return <GestureHandlerRootView style={{ flex: 1 }}><SafeAreaProvider>{(klar || feil) && <Huske />}</SafeAreaProvider><LaunchMark /></GestureHandlerRootView>
}
type Lag = { nr: number; node: React.ReactNode; navn: string }

function Huske() {
  const safe = useSafeAreaInsets(), skjema = useColorScheme(), rolig = useReducedMotion()
  const [valg, settValg] = useState<Valg>(lesValg)
  const tema = valg.utseende === 'lys' ? dag : valg.utseende === 'mork' ? kveld : skjema === 'light' ? dag : kveld
  haptikk(valg.haptikk)
  const nr = useRef(0), sisteValg = useRef(valg)
  const velg = useCallback((x: Partial<Valg>) => { sisteValg.current = { ...sisteValg.current, ...x }; settValg(sisteValg.current); if (!lagreValg(sisteValg.current)) vis('Kunne ikke lagre innstillingen.') }, [])

  // ── tid ──
  const [tid, settTid] = useState(tidNaa), [refresh, frisk] = useState(0)
  useEffect(() => {
    const tikk = () => settTid((g) => { const n = tidNaa(); return n.idag === g.idag && n.minutt === g.minutt ? g : n })
    const ur = setInterval(tikk, 15000), app = AppState.addEventListener('change', (s) => { if (s === 'active') { tikk(); frisk((n) => n + 1) } })
    return () => { clearInterval(ur); app.remove() }
  }, [])

  // ── konto og lager ──
  const konto = useAccount('huske', refresh), c = konto.connection, eier = scope(c)
  const [startet, start] = useState(false)
  useEffect(() => { if (!konto.busy) { start(true); butikk.aapne(eier) } }, [konto.busy, eier])
  const { lager: l, feil: lagerfeil } = useSyncExternalStore(butikk.lytt, butikk.hent)
  const klar = startet && !!l && (l.eier ?? undefined) === eier
  const kalender = useCalendar(tid.idag, refresh, c, !konto.busy && klar, !!l?.kalenderAv)
  // Kalender-koden bruker den gamle formen. Samme objekt gis tilbake når innholdet er likt, ellers ville synken startet på nytt hele tiden.
  const speil = useRef<{ json: string; d: ReturnType<typeof tilData> | null }>({ json: '', d: null })
  const gammel = useMemo(() => {
    if (!l || (!l.syncing && !l.task.some((t) => t.kal))) return null
    const d = tilData(l), json = JSON.stringify(d)
    if (json !== speil.current.json) speil.current = { json, d }
    return speil.current.d
  }, [l])
  const ingen = useCallback(() => {}, [])
  const bro = useSync(kalender.connection, gammel, ingen, refresh, false, klar && !konto.busy && !kalender.busy)
  const synk = useSynk(c, klar && !konto.busy)
  const glimt = useGlimt(klar ? c : null, !!l?.gammel)
  const kalEier = bro.owner
  const oppgaver = useMemo(() => (l ? synlige(l, kalEier) : []), [l, kalEier])
  const naa = useRef({ l, oppgaver, tid, kalEier, syncing: l?.syncing }); naa.current = { l, oppgaver, tid, kalEier, syncing: l?.syncing }
  useEffect(() => { if (klar) rydd() }, [klar])

  // ── navigasjon ──
  const [fane, settFane] = useState(0), [stakk, settStakk] = useState<(Sted & { nr: number })[]>([]), [ark, settArk] = useState<Lag[]>([]), [dialog, settDialog] = useState<(Dialog & { nr: number }) | null>(null)
  const [beskjed, settBeskjed] = useState<Beskjed | null>(null), [spok, settSpok] = useState<Spokelse[]>([]), [skjult, skjulNav] = useState(false)
  const [inngang, settInngang] = useState<'huske' | 'kalender' | null>(null), [steg, settSteg] = useState(0), [tastatur, settTastatur] = useState(false)
  const apen = useSharedValue(''), rull = useRef<React.ComponentRef<typeof ScrollView>>(null)
  const naaArk = useRef(ark), naaDialog = useRef(dialog); naaArk.current = ark; naaDialog.current = dialog
  const vis = (tekst: string, angre?: () => void) => settBeskjed({ nr: ++nr.current, tekst, angre })
  const gaa = useCallback((s: Sted) => { Keyboard.dismiss(); settStakk((x) => { const { nr: _, ...o } = x[x.length - 1] ?? { nr: 0 }; return JSON.stringify(o) === JSON.stringify(s) ? x : [...x, { ...s, nr: ++nr.current }] }) }, [])
  const tilbake = useCallback(() => settStakk((x) => x.slice(0, -1)), [])
  const lukk = useCallback(() => { Keyboard.dismiss(); settArk((x) => x.slice(0, -1)); naaArk.current = naaArk.current.slice(0, -1) }, [])
  useEffect(() => {
    const a = Keyboard.addListener('keyboardDidShow', () => settTastatur(true)), b = Keyboard.addListener('keyboardDidHide', () => settTastatur(false))
    return () => { a.remove(); b.remove() }
  }, [])
  useEffect(() => {
    const x = BackHandler.addEventListener('hardwareBackPress', () => {
      if (dialog) settDialog(null)
      else if (ark.length) lukk()
      else if (inngang) { if (!konto.busy) settInngang(null) }
      else if (stakk.length) tilbake()
      else if (fane && valg.ferdig) settFane(0)
      else return false
      return true
    })
    return () => x.remove()
  }, [dialog, ark, inngang, stakk, fane, valg.ferdig, konto.busy])
  // Ny konto: lukk alt som viste den forrige.
  const forrigeEier = useRef<string | undefined | null>(null)
  useEffect(() => {
    if (!klar) return
    if (forrigeEier.current !== null && forrigeEier.current !== eier) { settStakk([]); settArk([]); settDialog(null); settBeskjed(null); settSpok([]) }
    forrigeEier.current = eier
  }, [klar, eier])
  // Skjold-domenet leses før innloggingen åpnes. Den som er logget inn, beholder sitt og deler det bare med de andre appene.
  useEffect(() => { if (!konto.busy) void (c ? delDomene() : lesDomene()) }, [konto.busy && !c])
  // Den som alt bruker Huske, skal ikke se velkomsten.
  useEffect(() => { if (klar && l && !valg.ferdig && (butikk.flyttet || harInnhold(l))) velg({ ferdig: true }) }, [klar])
  useEffect(() => { if (inngang === 'huske' && c && klar) { settInngang(null); if (!valg.ferdig) settSteg(1) } }, [c, klar])
  useEffect(() => { if (inngang === 'kalender' && kalender.connection) settInngang(null) }, [kalender.connection])

  // Oppgaver laget uten konto blir liggende for seg selv til brukeren har svart.
  useEffect(() => {
    if (!klar || !l?.eier || l.spurt || synk.status !== 'ok' && synk.status !== 'uten_nett') return
    const g = butikk.gjest()
    if (!harInnhold(g)) return
    settDialog({ nr: ++nr.current, tittel: 'Ta med oppgavene fra telefonen?', tekst: 'Du har ' + (g!.task.length === 1 ? 'én oppgave' : g!.task.length + ' oppgaver') + ' laget uten konto. Alt kan legges til i kontoen din. Sier du nei, blir det liggende på telefonen, og du kan ta det med senere under Skjold-konto.', knapper: [
      { tekst: 'Nei', go: () => synk.sett({ spurt: true }) }, { tekst: 'Ta med', art: 'gul', go: () => { vis(butikk.taMedGjest() ? 'Oppgavene er lagt til i kontoen' : 'Kunne ikke lagre. Ingenting er endret.'); synk.sett({ spurt: true }) } },
    ] })
  }, [klar, l?.eier, l?.spurt, synk.status])

  // ── forrige konto, så den kan foreslås ved neste innlogging ──
  const [sist, husk] = useState<Sist | null>(null)
  useEffect(() => { void lesSist().then((s) => husk((v) => v ?? s)) }, [])
  useEffect(() => { const navn = konto.identity?.name; if (c && navn) { const s: Sist = { navn, origin: c.origin, vei: c.vei, ...(c.os && { os: c.os }) }; husk(s); void lagreSist(s) } }, [c, konto.identity])

  // ── varsler ──
  const [lov, spurtLov] = useState(0), harSpurt = useRef(false)
  useEffect(() => {
    if (!klar || !l) return
    const x = setTimeout(() => void settVarsler(l, kalEier, valg).catch(() => {}), 400)
    return () => clearTimeout(x)
  }, [klar, l?.task, l?.list, valg.varsler, valg.heldag, valg.varselTekst, kalEier, refresh, lov, tid.idag])
  useEffect(() => {
    if (!klar) return
    return lyttSvar((id, hva) => {
      const { l, oppgaver } = naa.current, t = oppgaver.find((x) => x.id === id)
      // Oppgaven kan være slettet, fullført eller høre til en annen konto. Da skal varselet ikke gjøre noe.
      if (!l || !t) return
      if (hva === 'aapne') { settArk([]); gaa({ s: 'oppgave', id }); return }
      if (t.done) return
      gjor(hva === 'ferdig' ? fullfor(l, [id]) : utsett(l, id, 10), hva === 'ferdig' ? '«' + t.title + '» er fullført' : 'Utsatt i 10 minutter')
    })
  }, [klar])

  // ── handlinger ──
  function gjor(e: Endring[], tekst?: string) {
    const { l, kalEier, syncing } = naa.current
    if (!l) return false
    for (const x of e) {
      if (x.kind !== 'task') continue
      const o = finn(l, 'task', x.id)
      if ('set' in x && o?.kal && !o.kal.conflict && (x.set.due === null || x.set.time === null || (typeof x.set.title === 'string' && x.set.title.length > 200))) { vis('Oppgaven følger Kalender og må ha dato og klokkeslett.'); return false }
      // Med toveissynk følger nye oppgaver med tid med til Kalender, som før.
      if ('ny' in x && syncing && syncing === kalEier && x.ny.due && x.ny.time && !x.ny.kal) x.ny = { ...x.ny, kal: { owner: kalEier, key: 'hk-' + Crypto.randomUUID() } }
    }
    const a = butikk.gjor(e)
    if (!a) return false
    if (tekst) vis(tekst, () => { if (!butikk.angre(a)) vis('Kunne ikke angre.') })
    if (Platform.OS !== 'web' && !harSpurt.current && valg.varsler && e.some((x) => x.kind === 'task' && 'ny' in x && x.ny.due && x.ny.alarm !== null)) {
      harSpurt.current = true
      void harTillatelse().then(async (ja) => { if (!ja && (await beOmTillatelse())) spurtLov((n) => n + 1) }).catch(() => {})
    }
    return true
  }
  const gjorFullfor = (t: Oppgave) => {
    const { l } = naa.current
    if (!l) return
    if (t.done) { gjor(aapne(l, t.id), 'Oppgaven er åpnet igjen'); feedback('choice'); return }
    const e = fullfor(l, [t.id]), ny = e.find((x) => 'ny' in x) as { ny: { due?: string } } | undefined
    if (gjor(e, ny?.ny.due ? 'Fullført. Neste er ' + Number(ny.ny.due.slice(8)) + '.' + Number(ny.ny.due.slice(5, 7)) + '.' : 'Fullført')) feedback('complete')
  }
  const slett = (t: Oppgave) => { if (gjor([{ kind: 'task', id: t.id, slett: true }], '«' + (t.title.length > 34 ? t.title.slice(0, 32) + '…' : t.title) + '» er slettet')) feedback('action') }
  const loggInn = (hva: 'huske' | 'kalender' = 'huske') => { Keyboard.dismiss(); konto.message(''); settInngang(hva) }
  const leggArk = useCallback((node: React.ReactNode, navn = 'ark') => { Keyboard.dismiss(); const x = [...naaArk.current, { nr: ++nr.current, node, navn }]; naaArk.current = x; settArk(x) }, [])
  const meny: H['meny'] = (tittel, punkter) => leggArk(<MenyArk tittel={tittel} valg={punkter} />, 'meny')
  const visDialog = (d: Dialog) => { Keyboard.dismiss(); settDialog({ ...d, nr: ++nr.current }) }
  const nyOppgave = (u?: Partial<Utkast>) => leggArk(<NyOppgave start={u} />, 'ny')
  const holdMeny = (t: Oppgave) => {
    const sett = (set: Partial<Oppgave>, tekst: string) => gjor([{ kind: 'task', id: t.id, set }], tekst)
    meny(t.title, [
      { tekst: 'Vis detaljer', ik: 'info', go: () => gaa({ s: 'oppgave', id: t.id }) }, { tekst: t.done ? 'Åpne igjen' : 'Fullfør', ik: 'hake', go: () => gjorFullfor(t) },
      ...(t.done ? [] : [{ tekst: 'Utsett til i morgen', ik: 'klokke', skille: true, go: () => { sett({ due: pluss(naa.current.tid.idag, 1), snoozeUntil: null }, 'Utsatt til i morgen') } }, { tekst: 'Velg dato', ik: 'kal', go: () => leggArk(<DatoArk start={{ dag: t.due, tid: t.time, rep: t.rep, alarm: t.alarm }} lagre={(n) => { sett({ due: n.dag, time: n.tid, rep: n.rep, alarm: n.alarm, snoozeUntil: null }, 'Datoen er endret') }} />) }]),
      { tekst: t.flag ? 'Fjern flagg' : 'Flagg', ik: 'flagg', go: () => { sett({ flag: !t.flag }, t.flag ? 'Flagget er fjernet' : 'Flagget') } },
      { tekst: 'Flytt til liste', ik: 'flytt', verdi: finn(l!, 'list', t.list)?.name, go: () => leggArk(<ListeVelger valgt={t.list} velg={(list) => { sett({ list, section: null }, 'Flyttet til ' + sti(naa.current.l!, list)) }} />) },
      { tekst: 'Lag kopi', ik: 'kopi', skille: true, go: () => { const { id: _, rev: _r, feil: _f, avvist: _a, kal: _k, created: _c, by: _b, ...x } = t; gjor([{ kind: 'task', id: Crypto.randomUUID(), ny: { ...x, done: false, doneAt: null, snoozeUntil: null, pos: t.pos + 0.5 } }], 'Kopien er laget') } },
      { tekst: 'Slett', ik: 'slett', fare: true, go: () => slett(t) },
    ])
  }
  const loggUt = () => visDialog({ tittel: 'Logge ut?', tekst: (synk.venter ? synk.venter + (synk.venter === 1 ? ' endring er' : ' endringer er') + ' ikke sendt ennå. De ligger på telefonen og sendes neste gang du logger inn med samme konto. ' : '') + 'Oppgavene i kontoen skjules til du logger inn igjen.', knapper: [{ tekst: 'Avbryt' }, { tekst: 'Logg ut', art: 'fare', go: () => { void kalender.logout(); void konto.logout() } }] })

  if (lagerfeil && !l) return <View style={{ flex: 1, justifyContent: 'center', padding: 28, gap: 18, backgroundColor: tema.bg }}><TemaKontekst.Provider value={tema}><T s={20} f>{lagerfeil}</T><Stor tekst="Prøv igjen" go={() => butikk.aapne(eier)} /></TemaKontekst.Provider></View>
  if (!klar || !l) return <View style={{ flex: 1, backgroundColor: tema.bg }} />
  const h: H = {
    l, oppgaver, ...tid, valg, velg, gjor, toast: (s) => vis(s), fane, gaa, tilbake, lukk, meny, dialog: visDialog, slett, holdMeny, nyOppgave, apen, rolig, c, konto, kalender, bro, synk, glimt, loggInn, loggUt, skjulNav,
    fullfor: gjorFullfor, ark: leggArk, oeverst: () => naaArk.current[naaArk.current.length - 1]?.navn ?? '', dialogApen: () => !!naaDialog.current, spok: (s) => settSpok((x) => [...x, s]),
    tilFane: (n) => { Keyboard.dismiss(); apen.value = ''; settStakk([]); if (n === fane && !stakk.length) rull.current?.scrollTo({ y: 0, animated: !rolig }); settFane(n) },
  }
  const topp = stakk[stakk.length - 1], velkomst = !valg.ferdig
  const nav = !velkomst && !skjult && !tastatur && (!topp || ['liste', 'mappe', 'smart', 'etikett', 'utvalg'].includes(topp.s))
  const dekket = ark.length > 0 || !!dialog || !!inngang
  const skjul = (x: boolean) => ({ importantForAccessibility: x ? ('no-hide-descendants' as const) : ('auto' as const), accessibilityElementsHidden: x, 'aria-hidden': x || undefined })
  const Fane = [IDag, Planlagt, Lister, Sok][fane]
  const side = (s: Sted) => s.s === 'oppgave' ? <Detaljer id={s.id} /> : s.s === 'mappe' ? <Mappeside id={s.id} /> : s.s === 'innstillinger' ? <Innstillinger /> : s.s === 'varsler' ? <Varselside /> : s.s === 'konto' ? <Konto /> : s.s === 'kalender' ? <Kalenderside /> : s.s === 'vaner' ? <Vaner /> : s.s === 'hjelp' ? <Hjelp /> : <Listeside sted={s} />
  const kontoIInngang = inngang === 'kalender' ? kalender : konto
  return (
    <TemaKontekst.Provider value={tema}><Kontekst.Provider value={h}>
      <StatusBar barStyle={inngang || velkomst || !topp ? 'light-content' : tema.lys && !ark.length ? 'dark-content' : 'light-content'} />
      <KeyboardAvoidingView behavior={Platform.OS === 'web' ? undefined : 'padding'} style={{ flex: 1, backgroundColor: tema.bg }}><View style={{ flex: 1, overflow: 'hidden' }}>
        <View style={{ flex: 1 }} {...skjul(dekket || (stakk.length > 0 && !velkomst))}>{velkomst ? <Velkomst steg={steg} sett={settSteg} ferdig={() => { velg({ ferdig: true }); settFane(0) }} /> : <Fane rull={rull as never} />}</View>
        {!velkomst && stakk.map((s, i) => <Animated.View key={s.nr} entering={rolig ? undefined : SlideInRight.duration(240)} style={[StyleSheet.absoluteFill, { backgroundColor: tema.bg }]} {...skjul(dekket || i < stakk.length - 1)}>{side(s)}</Animated.View>)}
        {nav && <View pointerEvents="box-none" style={StyleSheet.absoluteFill} {...skjul(dekket)}><Bunnmeny fane={fane} velg={h.tilFane} rolig={rolig} ny={() => nyOppgave(topp?.s === 'liste' ? { liste: topp.id } : undefined)} /></View>}
        {spok.map((s) => <Spok key={s.nokkel} s={s} ferdig={(n) => settSpok((x) => x.filter((y) => y.nokkel !== n))} />)}
        {inngang && <View style={StyleSheet.absoluteFill} {...skjul(ark.length > 0 || !!dialog)}><SkjoldInngang kalender={inngang === 'kalender'} medSkjoldOS={c?.vei === 'os'} opptatt={kontoIInngang.busy} feil={kontoIInngang.status} sist={inngang === 'huske' ? sist : null} logginn={(a, m, v) => void (inngang === 'kalender' ? kalender.login(a, m) : konto.login(a, m, undefined, v))} nullstill={() => kontoIInngang.message('')} lokalt={() => { settInngang(null); if (velkomst && inngang === 'huske') settSteg(1) }} annenKonto={() => { husk(null); void glemSist() }} /></View>}
        {ark.map((x, i) => <View key={x.nr} pointerEvents="box-none" style={StyleSheet.absoluteFill} {...skjul(!!dialog || i < ark.length - 1)}>{x.node}</View>)}
        {dialog && <DialogVindu key={dialog.nr} d={dialog} lukk={() => { naaDialog.current = null; settDialog(null) }} />}
        {(beskjed || lagerfeil) && <Toast b={beskjed ?? { nr: -1, tekst: lagerfeil }} lukk={() => settBeskjed(null)} bunn={safe.bottom + (nav ? 92 : 88)} topp={ark.length || dialog ? safe.top + 8 : undefined} />}
      </View></KeyboardAvoidingView>
    </Kontekst.Provider></TemaKontekst.Provider>
  )
}

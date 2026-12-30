// En liste, smartliste, etikett eller et utvalg, og mappene. Sortering, seksjoner, kolonner og flere valgte.
import React, { useState } from 'react'
import { BackHandler, ScrollView, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { pluss } from '../felles/tolk.js'
import { fullfor, etterTid, finn, iSmart, innboks, listerI, nyId, slettListe, sorter, sti, type Endring, type Oppgave, type Sortering } from '../modell'
import type { Visning } from '../plan'
import { NavnArk } from './Ark'
import { Flytt, ListeLinje, UTVALG, mappeMeny } from './Fanene'
import { Rader } from './Rad'
import { DatoArk, EtikettArk, ListeArk, ListeVelger, SmartArk } from './Velgere'
import { useH, type Sted, type Valgpunkt } from './kontekst'
import { Ik, Kort, MappeIk, Rk, Side, Skille, T, TekstKnapp, Tomt, Topp, Trykk, midt, rad, useTema, Pille, Stor } from './sett'
import { flertall } from './tid'

const SORT: [Sortering, string][] = [['egen', 'Egen rekkefølge'], ['dato', 'Dato'], ['prioritet', 'Prioritet'], ['navn', 'Navn']]
export function Listeside({ sted }: { sted: Extract<Sted, { s: 'liste' | 'smart' | 'etikett' | 'utvalg' }> }) {
  const h = useH(), t = useTema(), safe = useSafeAreaInsets(), { l, idag } = h
  const nokkel = sted.s + ':' + (sted.s === 'etikett' ? sted.navn : sted.s === 'utvalg' ? sted.hva : sted.id)
  const v = h.valg.visning[nokkel] ?? {}
  const sett = (x: Partial<Visning>) => h.velg({ visning: { ...h.valg.visning, [nokkel]: { ...v, ...x } } })
  const [valgte, velg] = useState<Set<string> | null>(null), [ordne, settOrdne] = useState(false)
  const velger = !!valgte
  React.useEffect(() => { h.skjulNav(velger); return () => h.skjulNav(false) }, [velger])
  React.useEffect(() => {
    if (!valgte && !ordne) return
    const x = BackHandler.addEventListener('hardwareBackPress', () => { if (h.oeverst() || h.dialogApen()) return false; velg(null); settOrdne(false); return true })
    return () => x.remove()
  }, [valgte, ordne])
  const liste = sted.s === 'liste' ? finn(l, 'list', sted.id) : undefined, smart = sted.s === 'smart' ? finn(l, 'smart', sted.id) : undefined
  if ((sted.s === 'liste' && !liste) || (sted.s === 'smart' && !smart)) return <Side><Topp tilbake={h.tilbake} /><Tomt ik="liste" tittel="Listen finnes ikke lenger" tekst="Den er slettet, eller du har ikke tilgang lenger." /></Side>
  const passer = (x: Oppgave) => sted.s === 'liste' ? x.list === sted.id : sted.s === 'smart' ? iSmart(x, smart!.rules, idag, pluss) : sted.s === 'etikett' ? x.tags.includes(sted.navn) : UTVALG[sted.hva].passer(x, idag)
  const alle = h.oppgaver.filter(passer), bareFerdig = sted.s === 'utvalg' && sted.hva === 'fullfort'
  const sortering = v.sortering ?? (liste ? 'egen' : 'dato')
  const aapne = sorter(alle.filter((x) => !x.done), sortering), ferdig = alle.filter((x) => x.done).sort((a, b) => (b.doneAt ?? 0) - (a.doneAt ?? 0))
  const tittel = liste?.name ?? smart?.name ?? (sted.s === 'etikett' ? '#' + sted.navn : sted.s === 'utvalg' ? UTVALG[sted.hva].navn : '')
  const mappe = finn(l, 'folder', liste?.folder), seksjoner = liste?.sections ?? [], kjente = new Set(seksjoner.map((x) => x.id)), eier = liste?.mine !== false
  const lukkede = new Set(v.lukket ?? [])
  const settSeksjoner = (sections: { id: string; n: string }[], tekst?: string, mer: Endring[] = []) => h.gjor([{ kind: 'list', id: liste!.id, set: { sections } }, ...mer], tekst)
  const nySeksjon = () => h.ark(<NavnArk tittel="Ny seksjon" hint="Navn på seksjonen" lagre={(n) => { settSeksjoner([...seksjoner, { id: nyId(), n }]) }} />)
  const ordneRad = ordne ? (gruppe: Oppgave[]) => (o: Oppgave) => {
    const i = gruppe.indexOf(o), bytt = (n: number) => {
      // Alle i gruppen får ny plass, så like plasser fra eldre data ikke stopper flyttingen.
      const r = [...gruppe]; [r[i], r[i + n]] = [r[i + n], r[i]]
      const base = Math.min(...gruppe.map((x) => x.pos)); h.gjor(r.map((x, n) => ({ kind: 'task', id: x.id, set: { pos: base + n } })))
    }
    return <View style={rad}><Trykk navn={'Flytt ' + o.title + ' opp'} av={i === 0} go={() => bytt(-1)} stil={[midt, { width: 46, height: 48, transform: [{ rotate: '180deg' }] }]}><Ik n="ned" s={20} /></Trykk><Trykk navn={'Flytt ' + o.title + ' ned'} av={i === gruppe.length - 1} go={() => bytt(1)} stil={[midt, { width: 46, height: 48 }]}><Ik n="ned" s={20} /></Trykk></View>
  } : undefined
  const veksle = (id: string) => velg((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n })
  const rader = (o: Oppgave[]) => <Rader oppgaver={o} visListe={!liste} velger={!!valgte} valgte={valgte ?? undefined} velg={veksle} bak={ordneRad?.(o)} />
  const leggTil = (section: string | null) => <TekstKnapp ik="pluss" tekst="Legg til her" go={() => h.nyOppgave({ liste: liste!.id, seksjon: section })} stil={{ marginLeft: 12 }} />
  const seksjonMeny = (s: { id: string; n: string }, i: number) => h.meny(s.n, [
    { tekst: 'Gi nytt navn', ik: 'endre', go: () => h.ark(<NavnArk tittel="Gi nytt navn" hint="Navn på seksjonen" start={s.n} lagre={(n) => { settSeksjoner(seksjoner.map((x) => (x.id === s.id ? { ...x, n } : x))) }} />) },
    ...(i ? [{ tekst: 'Flytt opp', ik: 'sort', go: () => { const x = [...seksjoner]; [x[i - 1], x[i]] = [x[i], x[i - 1]]; settSeksjoner(x) } }] : []),
    ...(i < seksjoner.length - 1 ? [{ tekst: 'Flytt ned', ik: 'sort', go: () => { const x = [...seksjoner]; [x[i + 1], x[i]] = [x[i], x[i + 1]]; settSeksjoner(x) } }] : []),
    { tekst: 'Fjern seksjonen', ik: 'slett', fare: true, skille: true, go: () => { settSeksjoner(seksjoner.filter((x) => x.id !== s.id), 'Seksjonen er fjernet. Oppgavene er beholdt.', h.l.task.filter((x) => x.section === s.id && x.list === liste!.id).map((x) => ({ kind: 'task', id: x.id, set: { section: null } }))) } },
  ])
  const seksjon = (s: { id: string; n: string } | null, i: number) => {
    const o = aapne.filter((x) => (s ? x.section === s.id : !kjente.has(x.section ?? ''))), lukket = s ? lukkede.has(s.id) : false
    if (!s && !o.length && !v.kolonner) return null
    return (
      <View key={s?.id ?? 'uten'}>
        {(s || v.kolonner) && <Flytt><View style={[rad, { minHeight: 48, marginTop: 10 }]}><Trykk navn={(s?.n ?? 'Uten seksjon') + ', ' + o.length} utvidet={!lukket} av={!s} go={() => s && sett({ lukket: lukket ? [...lukkede].filter((x) => x !== s.id) : [...lukkede, s.id] })} stil={[rad, { flex: 1, minHeight: 48, gap: 8, opacity: 1 }]}><Ik n={lukket ? 'fram' : 'ned'} s={17} /><T s={17} h stil={{ flex: 1 }}>{s?.n ?? 'Uten seksjon'}</T><T s={15} c={t.dim}>{o.length}</T></Trykk>{s && eier && <Trykk navn={'Valg for ' + s.n} go={() => seksjonMeny(s, i)} stil={[midt, { width: 46, height: 48 }]}><Ik n="mer" s={20} c={t.dim} /></Trykk>}</View></Flytt>}
        {!lukket && rader(o)}{!lukket && (s || v.kolonner) && !valgte && leggTil(s?.id ?? null)}
      </View>
    )
  }
  const slettListen = () => {
    const n = h.l.task.filter((x) => x.list === liste!.id).length
    const go = (med: boolean, til?: string) => { h.tilbake(); h.gjor(slettListe(l, liste!.id, med, til), 'Listen er slettet') }
    h.dialog({ tittel: 'Slette «' + liste!.name + '»?', tekst: n ? 'Listen har ' + flertall(n, 'oppgave', 'oppgaver') + '. Hva skal skje med ' + (n === 1 ? 'den' : 'dem') + '?' : 'Listen er tom.', knapper: n ? [{ tekst: 'Flytt til Innboks', art: 'sterk', go: () => go(false) }, { tekst: 'Velg liste', go: () => h.ark(<ListeVelger tittel="Flytt oppgavene til" velg={(id) => (id === liste!.id ? h.toast('Velg en annen liste.') : go(false, id))} />) }, { tekst: 'Slett oppgavene også', art: 'fare', go: () => go(true) }, { tekst: 'Avbryt' }] : [{ tekst: 'Avbryt' }, { tekst: 'Slett', art: 'fare', go: () => go(false) }] })
  }
  const meny: Valgpunkt[] = [
    ...(liste ? [{ tekst: 'Listeinfo', ik: 'info', go: () => h.ark(<ListeArk liste={liste} />) }] : smart ? [{ tekst: 'Endre smartliste', ik: 'endre', go: () => h.ark(<SmartArk s={smart} />) }] : []),
    { tekst: 'Velg flere', ik: 'velg', go: () => { settOrdne(false); velg(new Set()) } },
    ...(liste ? [{ tekst: 'Endre rekkefølge', ik: 'grep', go: () => { sett({ sortering: 'egen' }); velg(null); settOrdne(true) } }, ...(eier ? [{ tekst: 'Ny seksjon', ik: 'seksj', go: nySeksjon }] : []), { tekst: v.kolonner ? 'Vis som liste' : 'Vis som kolonner', ik: v.kolonner ? 'liste' : 'kol', skille: true, go: () => sett({ kolonner: !v.kolonner }) }] : []),
    ...(!bareFerdig && !smart ? [{ tekst: v.fullforte ? 'Skjul fullførte' : 'Vis fullførte', ik: 'oye', go: () => sett({ fullforte: !v.fullforte }) }] : []),
    ...(liste && !liste.inbox && eier ? [{ tekst: 'Slett listen', ik: 'slett', fare: true, skille: true, go: slettListen }] : smart ? [{ tekst: 'Slett smartlisten', ik: 'slett', fare: true, skille: true, go: () => { h.tilbake(); h.gjor([{ kind: 'smart', id: smart.id, slett: true }], 'Smartlisten er slettet') } }] : []),
    ...(bareFerdig && ferdig.length ? [{ tekst: 'Fjern alle fullførte', ik: 'slett', fare: true, skille: true, go: () => fjernFerdige(h, ferdig) }] : []),
  ]
  const n = valgte ? h.oppgaver.filter((x) => valgte.has(x.id)) : []
  const paaAlle = (set: Partial<Oppgave>, tekst: string) => { h.gjor(n.map((x) => ({ kind: 'task', id: x.id, set })), tekst); velg(null) }
  const handlinger: [string, string, () => void][] = [
    ['kal', 'Dato', () => h.ark(<DatoArk start={{ dag: n[0]?.due ?? idag, tid: n[0]?.time ?? null, rep: 'none', alarm: h.valg.varsel }} lagre={(x) => paaAlle({ due: x.dag, time: x.tid, snoozeUntil: null }, 'Datoen er endret')} />)],
    ['flytt', 'Flytt', () => h.ark(<ListeVelger velg={(list) => paaAlle({ list, section: null }, 'Flyttet til ' + sti(l, list))} />)],
    ['flagg', 'Flagg', () => { const flag = n.some((x) => !x.flag); paaAlle({ flag }, flag ? 'Flagget' : 'Flagget er fjernet') }],
    ['merke', 'Etikett', () => h.ark(<EtikettArk start={[]} lagre={(x) => { h.gjor(n.map((o) => ({ kind: 'task', id: o.id, set: { tags: [...new Set([...o.tags, ...x])].slice(0, 20) } })), 'Etiketter lagt til'); velg(null) }} />)],
    ['hake', 'Fullfør', () => { h.gjor(fullfor(l, n.map((x) => x.id)), flertall(n.length, 'oppgave fullført', 'oppgaver fullført')); velg(null) }],
    ['slett', 'Slett', () => { h.gjor(n.map((x) => ({ kind: 'task', id: x.id, slett: true })), flertall(n.length, 'oppgave slettet', 'oppgaver slettet')); velg(null) }],
  ]
  const tomt = !aapne.length && !(bareFerdig && ferdig.length) && !seksjoner.length
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Side>
        {valgte ? <View style={[rad, { minHeight: 48, gap: 8 }]}><Pille tekst={valgte.size ? 'Fjern valg' : 'Velg alle'} art="kort" go={() => velg(new Set(valgte.size ? [] : (bareFerdig ? ferdig : aapne).map((x) => x.id)))} /><T s={17} h stil={{ flex: 1, textAlign: 'center' }} accessibilityLiveRegion="polite">{valgte.size + ' valgt'}</T><Pille tekst="Ferdig" paa go={() => velg(null)} /></View>
          : <Topp tilbake={h.tilbake}>{ordne ? <Pille tekst="Ferdig" paa go={() => settOrdne(false)} /> : <>{!bareFerdig && <Rk ik="sort" navn={'Sorter, nå etter ' + SORT.find(([k]) => k === sortering)![1].toLowerCase()} go={() => h.meny('Sorter etter', SORT.filter(([k]) => liste || k !== 'egen').map(([k, tekst]) => ({ tekst, paa: sortering === k, go: () => sett({ sortering: k }) })))} />}<Rk ik="mer" navn="Flere valg" go={() => h.meny(tittel, meny)} /></>}</Topp>}
        {mappe && <Trykk navn={'Mappe ' + mappe.name} go={() => h.gaa({ s: 'mappe', id: mappe.id })} stil={[rad, { gap: 8, minHeight: 44, marginTop: 6, alignSelf: 'flex-start' }]}><MappeIk s={20} /><T s={15} h c={t.dim}>{mappe.name}</T></Trykk>}
        <T s={32} f accessibilityRole="header" stil={{ marginTop: mappe ? 0 : 12, marginBottom: 14 }}>{tittel}</T>
        {bareFerdig ? rader(ferdig) : v.kolonner && liste ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -18 }} contentContainerStyle={{ paddingHorizontal: 18, gap: 12 }}>{[null, ...seksjoner].map((s, i) => <View key={s?.id ?? 'uten'} style={{ width: 290 }}>{seksjon(s, i - 1)}</View>)}</ScrollView>
        ) : <>{liste ? [null, ...seksjoner].map((s, i) => seksjon(s, i - 1)) : rader(aapne)}{liste && !seksjoner.length && !valgte && aapne.length > 0 && leggTil(null)}</>}
        {tomt && <Tomt ik={liste?.icon ?? 'hake'} tittel={liste ? 'Listen er tom' : 'Ingenting her'} tekst={liste ? 'Legg til det første du vil huske.' : undefined}>{liste && <Stor tekst="Ny oppgave" stil={{ marginTop: 10 }} go={() => h.nyOppgave({ liste: liste.id })} />}</Tomt>}
        {v.fullforte && !bareFerdig && ferdig.length > 0 && <><Skille tekst="Fullført" antall={ferdig.length} />{rader(ferdig)}</>}
      </Side>
      {valgte && <View accessibilityRole="toolbar" style={[rad, { position: 'absolute', left: 14, right: 14, bottom: safe.bottom + 14, maxWidth: 612, alignSelf: 'center', height: 68, borderRadius: 34, paddingHorizontal: 6, backgroundColor: t.lys ? '#FFFFFF' : '#222329', elevation: 8, boxShadow: '0 6px 24px #0000002A' }]}>{handlinger.map(([ik, navn, go]) => <Trykk key={navn} navn={navn} av={!n.length} go={go} stil={[midt, { flex: 1, height: 60, gap: 3 }]}><Ik n={ik} c={navn === 'Slett' ? t.fare : t.ink} /><T s={12} h c={navn === 'Slett' ? t.fare : t.ink} maxFontSizeMultiplier={1.15} numberOfLines={1}>{navn}</T></Trykk>)}</View>}
    </View>
  )
}
export function fjernFerdige(h: ReturnType<typeof useH>, ferdig: Oppgave[]) {
  h.dialog({ tittel: 'Fjerne alle fullførte?', tekst: flertall(ferdig.length, 'oppgave', 'oppgaver') + ' blir slettet. Du kan angre rett etterpå.', knapper: [{ tekst: 'Avbryt' }, { tekst: 'Fjern', art: 'fare', go: () => { h.gjor(ferdig.map((x) => ({ kind: 'task', id: x.id, slett: true })), 'Fullførte oppgaver er fjernet') } }] })
}
export function Mappeside({ id }: { id: string }) {
  const h = useH(), t = useTema(), { l } = h, m = finn(l, 'folder', id)
  if (!m) return <Side><Topp tilbake={h.tilbake} /><Tomt ik="mappe" tittel="Mappen finnes ikke lenger" tekst="Listene ligger under Mine lister." /></Side>
  const lister = listerI(l, id), ider = new Set(lister.map((x) => x.id)), aapne = h.oppgaver.filter((x) => !x.done && ider.has(x.list))
  return (
    <Side>
      <Topp tilbake={h.tilbake}><Rk ik="mer" navn="Valg for mappen" go={() => mappeMeny(h, m, h.tilbake)} /></Topp>
      <View style={[rad, { gap: 12, marginTop: 12 }]}><MappeIk s={40} /><T s={32} f accessibilityRole="header" stil={{ flex: 1 }}>{m.name}</T></View>
      <T c={t.dim} stil={{ marginTop: 4, marginBottom: 14 }}>{flertall(aapne.length, 'åpen oppgave', 'åpne oppgaver') + ' i ' + flertall(lister.length, 'liste', 'lister')}</T>
      {lister.length ? <Kort>{lister.map((x, i) => <View key={x.id} style={rad}><View style={{ flex: 1 }}><ListeLinje liste={x} siste={i === lister.length - 1} bak={<View />} /></View><Trykk navn={'Ny oppgave i ' + x.name} go={() => h.nyOppgave({ liste: x.id })} stil={[midt, { width: 54, height: 56 }]}><View style={[midt, { width: 36, height: 36, borderRadius: 18, backgroundColor: t.felt }]}><Ik n="pluss" s={19} /></View></Trykk></View>)}</Kort>
        : <Tomt ik="mappe" tittel="Mappen er tom" tekst="Lag en liste her, eller flytt en hit." />}
      <View style={[rad, { flexWrap: 'wrap', gap: 8, marginTop: 14 }]}><Pille ik="pluss" tekst="Ny liste" art="kort" go={() => h.ark(<ListeArk mappe={id} />)} /><Pille ik="flytt" tekst="Flytt liste hit" art="kort" go={() => h.ark(<ListeVelger tittel="Flytt liste hit" velg={(x) => (x === innboks(l).id ? h.toast('Innboksen ligger alltid utenfor mapper.') : void h.gjor([{ kind: 'list', id: x, set: { folder: id } }], 'Listen er flyttet til ' + m.name))} />)} /></View>
      {aapne.length > 0 && <><Skille tekst="Oppgaver" /><Rader oppgaver={aapne.sort(etterTid)} /></>}
    </Side>
  )
}

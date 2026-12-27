// Arkene der brukeren velger liste, dato, etiketter og regler for en smartliste.
import React, { useState } from 'react'
import { View } from 'react-native'
import { pluss } from '../felles/tolk.js'
import { FARGER, etiketter, iSmart, innboks, klokke, listerI, mapper, minutt, nestePos, nyId, type Liste, type Regler, type Rep, type Smart } from '../modell'
import { LISTEIKONER } from '../ikoner'
import { VARSLER, varselNavn } from '../plan'
import { Ark, FeltAuto } from './Ark'
import { useH } from './kontekst'
import { Felt, Ik, Kort, Linje, MappeIk, Pille, Piller, Rk, Skille, T, Trykk, midt, rad, useTema } from './sett'
import { REP, dagTekst, dato, maaned, maanedsdager, nesteDag, repNavn, tid } from './tid'

export function ListeVelger({ tittel = 'Velg liste', valgt, velg }: { tittel?: string; valgt?: string; velg: (id: string) => void }) {
  const h = useH(), t = useTema(), { l } = h
  const linje = (x: Liste, siste: boolean) => <Linje key={x.id} ik={x.icon ?? 'liste'} tekst={x.name} siste={siste} go={() => { h.lukk(); velg(x.id) }} bak={x.id === valgt ? <Ik n="hake" c={t.tone} v={2.2} /> : <View />} />
  const frie = [innboks(l), ...listerI(l, null)]
  return (
    <Ark tittel={tittel}>
      <Kort>{frie.map((x, i) => linje(x, i === frie.length - 1))}</Kort>
      {mapper(l).map((m) => { const x = listerI(l, m.id); return x.length ? <View key={m.id}><View style={[rad, { gap: 8, minHeight: 40, paddingHorizontal: 4 }]}><MappeIk s={20} /><T h accessibilityRole="header">{m.name}</T></View><Kort>{x.map((y, i) => linje(y, i === x.length - 1))}</Kort></View> : null })}
    </Ark>
  )
}
export type Naar = { dag: string | null; tid: string | null; rep: Rep; alarm: number | null }
export function DatoArk({ start, lagre }: { start: Naar; lagre: (n: Naar) => void }) {
  const h = useH(), t = useTema(), { idag } = h
  const [n, sett] = useState(start), [mnd, bla] = useState((start.dag ?? idag).slice(0, 7) + '-01')
  const dag = (d: string | null) => { sett({ ...n, dag: d, ...(d ? {} : { tid: null, rep: 'none' as Rep }) }); if (d) bla(d.slice(0, 7) + '-01') }
  const tidspunkt = (m: number) => sett({ ...n, dag: n.dag ?? idag, tid: klokke((m + 1440) % 1440) })
  const har = new Set(h.oppgaver.filter((x) => !x.done && x.due).map((x) => x.due))
  const hurtig: [string, string | null][] = [['I dag', idag], ['I morgen', pluss(idag, 1)], ['Lørdag', nesteDag(idag, 'Lørdag')], ['Neste uke', nesteDag(idag, 'Mandag')], ['Ingen dato', null]]
  const flytt = (m: number) => { const d = new Date(Number(mnd.slice(0, 4)), Number(mnd.slice(5, 7)) - 1 + m, 1); bla(d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-01') }
  return (
    <Ark tittel="Dato og tid" ferdig={{ navn: 'Ferdig', go: () => { h.lukk(); lagre(n) } }}>
      <T s={26} f accessibilityLiveRegion="polite">{n.dag ? dagTekst(n.dag, idag) + (n.tid ? ' kl. ' + tid(n.tid) : '') : 'Uten dato'}</T>
      <Piller>{hurtig.map(([navn, d]) => <Pille key={navn} tekst={navn} paa={n.dag === d} go={() => dag(d)} />)}</Piller>
      <View style={{ backgroundColor: t.felt, borderRadius: 24, padding: 12 }}>
        <View style={[rad, { paddingLeft: 8 }]}><T h stil={{ flex: 1 }} accessibilityRole="header">{maaned(mnd)[0].toUpperCase() + maaned(mnd).slice(1) + ' ' + mnd.slice(0, 4)}</T><Rk ik="til" navn="Forrige måned" art="felt" go={() => flytt(-1)} /><Rk ik="fram" navn="Neste måned" art="felt" go={() => flytt(1)} /></View>
        <View style={rad}>{['ma', 'ti', 'on', 'to', 'fr', 'lø', 'sø'].map((x) => <T key={x} s={13} c={t.dim} maxFontSizeMultiplier={1.3} stil={{ flex: 1, textAlign: 'center' }}>{x}</T>)}</View>
        {[0, 1, 2, 3, 4, 5].map((u) => (
          <View key={u} style={rad}>{maanedsdager(mnd).slice(u * 7, u * 7 + 7).map((d) => {
            const paa = d === n.dag, ute = d.slice(0, 7) !== mnd.slice(0, 7)
            return <Trykk key={d} navn={dato(d) + (d === idag ? ', i dag' : '') + (har.has(d) ? ', har oppgaver' : '')} valgt={paa} go={() => dag(d)} stil={[midt, { flex: 1, height: 44, borderRadius: 22, backgroundColor: paa ? t.sterk : 'transparent' }]}><T s={15.5} h maxFontSizeMultiplier={1.3} c={paa ? t.paaSterk : ute ? t.dim : d === idag ? t.tone : t.ink} stil={ute && !paa ? { opacity: 0.7 } : null}>{Number(d.slice(8))}</T>{har.has(d) && <View style={{ position: 'absolute', bottom: 5, width: 4, height: 4, borderRadius: 2, backgroundColor: paa ? t.paaSterk : t.ink }} />}</Trykk>
          })}</View>
        ))}
      </View>
      <Kort><Linje ik="klokke" tekst="Klokkeslett" bryter={!!n.tid} siste go={() => (n.tid ? sett({ ...n, tid: null }) : tidspunkt(Math.min(1425, Math.ceil((h.minutt + 1) / 60) * 60)))} /></Kort>
      {n.tid && <>
        <View style={[rad, { backgroundColor: t.felt, borderRadius: 24, padding: 6 }]}><Rk ik="til" navn="15 minutter tidligere" art="felt" go={() => tidspunkt(minutt(n.tid)! - 15)} /><T s={28} f stil={{ flex: 1, textAlign: 'center' }} accessibilityLiveRegion="polite">{tid(n.tid)}</T><Rk ik="fram" navn="15 minutter senere" art="felt" go={() => tidspunkt(minutt(n.tid)! + 15)} /></View>
        <Piller><TidFelt verdi={n.tid} sett={tidspunkt} />{[8, 12, 16, 18, 21].map((x) => <Pille key={x} tekst={tid(klokke(x * 60))} paa={n.tid === klokke(x * 60)} go={() => tidspunkt(x * 60)} />)}</Piller>
      </>}
      {n.dag && <Kort>
        <Linje ik="gjenta" tekst="Gjenta" verdi={repNavn(n.rep)} go={() => h.meny('Gjenta', REP.map(([k, navn]) => ({ tekst: navn, paa: n.rep === k, go: () => sett((v) => ({ ...v, rep: k })) })))} />
        <Linje ik="bjelle" tekst="Varsel" verdi={varselNavn(n.alarm)} siste go={() => h.meny('Varsel', VARSLER.map(([k, navn]) => ({ tekst: navn, paa: n.alarm === k, go: () => sett((v) => ({ ...v, alarm: k })) })))} />
      </Kort>}
    </Ark>
  )
}
/** Fri inntasting av klokkeslett: 7, 730, 07:30 og 7.30 virker. */
function TidFelt({ verdi, sett }: { verdi: string; sett: (m: number) => void }) {
  const [v, skriv] = useState('')
  const les = (s: string) => {
    const x = s.replace(/[^\d]/g, ''), m = x.length <= 2 ? Number(x) * 60 : Number(x.slice(0, -2)) * 60 + Number(x.slice(-2))
    return x && m < 1440 && (x.length <= 2 || Number(x.slice(-2)) < 60) ? m : null
  }
  const ferdig = () => { const m = les(v); if (m !== null) sett(m); skriv('') }
  return <Felt accessibilityLabel="Skriv klokkeslett" placeholder={tid(verdi)} value={v} keyboardType="numbers-and-punctuation" maxLength={5} onChangeText={skriv} onSubmitEditing={ferdig} onBlur={ferdig} style={{ minHeight: 44, width: 92, borderRadius: 22, paddingVertical: 6, textAlign: 'center' }} />
}
export function EtikettArk({ start, lagre }: { start: string[]; lagre: (x: string[]) => void }) {
  const h = useH(), [valgt, sett] = useState(start), [ny, skriv] = useState('')
  const alle = [...new Set([...start, ...valgt, ...etiketter(h.oppgaver).map((x) => x.navn)])]
  const rens = (s: string) => s.replace(/^#+/, '').replace(/[^\p{L}\p{N}_-]/gu, '').toLocaleLowerCase('nb').slice(0, 40)
  const med = () => { const x = rens(ny); return x && !valgt.includes(x) ? [...valgt, x].slice(0, 20) : valgt }
  return (
    <Ark tittel="Etiketter" ferdig={{ navn: 'Ferdig', go: () => { h.lukk(); lagre(med()) } }}>
      <Felt accessibilityLabel="Ny etikett" placeholder="Ny etikett" autoCapitalize="none" value={ny} onChangeText={skriv} onSubmitEditing={() => { sett(med()); skriv('') }} maxLength={41} submitBehavior="submit" />
      <View style={[rad, { flexWrap: 'wrap', gap: 8 }]}>{alle.map((x) => <Pille key={x} tekst={'#' + x} paa={valgt.includes(x)} go={() => sett(valgt.includes(x) ? valgt.filter((y) => y !== x) : [...valgt, x].slice(0, 20))} />)}</View>
    </Ark>
  )
}
export function SmartArk({ s }: { s?: Smart }) {
  const h = useH(), t = useTema(), [navn, skriv] = useState(s?.name ?? ''), [r, sett] = useState<Regler>(s?.rules ?? {})
  const tags = [...new Set([...(r.tag ? [r.tag] : []), ...etiketter(h.oppgaver).map((x) => x.navn)])], n = h.oppgaver.filter((x) => iSmart(x, r, h.idag, pluss)).length
  const set = (x: Regler) => sett(Object.fromEntries(Object.entries({ ...r, ...x }).filter(([, v]) => v !== undefined && v !== false)))
  const lagre = () => { h.lukk(); s ? h.gjor([{ kind: 'smart', id: s.id, set: { name: navn.trim(), rules: r } }], 'Smartlisten er endret') : h.gjor([{ kind: 'smart', id: nyId(), ny: { name: navn.trim(), rules: r, pos: nestePos(h.l.smart) } }], 'Smartlisten er laget') }
  return (
    <Ark tittel={s ? 'Endre smartliste' : 'Ny smartliste'} ferdig={{ navn: 'Lagre', go: lagre, av: !navn.trim() || !Object.keys(r).length }}>
      <Felt accessibilityLabel="Navn på smartlisten" placeholder="Haster denne uka" value={navn} onChangeText={skriv} maxLength={60} />
      {tags.length > 0 && <><T h accessibilityRole="header">Etikett</T><Piller><Pille tekst="Alle" paa={!r.tag} go={() => set({ tag: undefined })} />{tags.map((x) => <Pille key={x} tekst={'#' + x} paa={r.tag === x} go={() => set({ tag: x })} />)}</Piller></>}
      <T h accessibilityRole="header">Prioritet</T>
      <Piller>{['Alle', 'Lav+', 'Middels+', 'Høy'].map((x, i) => <Pille key={x} tekst={x} paa={(r.minPrio ?? 0) === i} go={() => set({ minPrio: i || undefined })} />)}</Piller>
      <T h accessibilityRole="header">Vis bare</T>
      <Kort><Linje ik="flagg" tekst="Flagget" bryter={!!r.flag} go={() => set({ flag: !r.flag })} /><Linje ik="kal" tekst="De neste sju dagene" siste bryter={r.days != null} go={() => set({ days: r.days != null ? undefined : 7 })} /></Kort>
      <T s={14} c={t.dim} stil={{ paddingHorizontal: 4 }}>{Object.keys(r).length ? (n === 1 ? '1 oppgave passer nå.' : n + ' oppgaver passer nå.') : 'Velg minst én regel.'}</T>
    </Ark>
  )
}
const FARGENAVN = ['Blå', 'Rød', 'Grønn', 'Lilla', 'Oransje', 'Turkis', 'Rosa', 'Grå']
const IKONNAVN: Record<string, string> = { liste: 'Liste', hjem: 'Hus', folk: 'Personer', handle: 'Handlepose', jobb: 'Koffert', fjell: 'Fjell', bil: 'Bil', hjerte: 'Hjerte', bok: 'Bok', mappe: 'Mappe', merke: 'Merkelapp', sol: 'Sol' }
export function ListeArk({ liste, mappe = null }: { liste?: Liste; mappe?: string | null }) {
  const h = useH(), t = useTema()
  const [navn, skriv] = useState(liste?.name ?? ''), [ik, ikon] = useState(liste?.icon ?? 'liste'), [farge, farg] = useState(liste?.color ?? FARGER[h.l.list.length % FARGER.length]), [m, i] = useState(liste ? liste.folder : mappe)
  const eier = !liste || liste.mine !== false
  const lagre = () => {
    h.lukk()
    const set = { name: navn.trim(), icon: ik, color: farge, folder: m }
    if (liste) h.gjor([{ kind: 'list', id: liste.id, set: liste.inbox ? { icon: ik, color: farge } : set }], 'Listen er endret')
    else { const id = nyId(); if (h.gjor([{ kind: 'list', id, ny: { ...set, pos: nestePos(h.l.list) } }])) h.gaa({ s: 'liste', id }) }
  }
  return (
    <Ark tittel={liste ? 'Listeinfo' : 'Ny liste'} ferdig={{ navn: 'Lagre', go: lagre, av: !navn.trim() || !eier }}>
      {liste ? <Felt accessibilityLabel="Navn på listen" value={navn} onChangeText={skriv} maxLength={60} editable={eier && !liste.inbox} /> : <FeltAuto accessibilityLabel="Navn på listen" placeholder="Navn på listen" value={navn} onChangeText={skriv} maxLength={60} onSubmitEditing={() => navn.trim() && lagre()} />}
      {eier && <>
        <T h>Ikon</T>
        <View style={[rad, { flexWrap: 'wrap', gap: 8 }]}>{LISTEIKONER.map((x) => <Trykk key={x} navn={IKONNAVN[x] ?? x} rolle="radio" hake={ik === x} go={() => ikon(x)} stil={[midt, { width: 48, height: 48, borderRadius: 24, backgroundColor: ik === x ? t.sterk : t.felt }]}><Ik n={x} c={ik === x ? t.paaSterk : t.ink} /></Trykk>)}</View>
        <T h>Farge</T>
        <View style={[rad, { flexWrap: 'wrap', gap: 8 }]}>{FARGER.map((x, n) => <Trykk key={x} navn={FARGENAVN[n]} rolle="radio" hake={farge === x} go={() => farg(x)} stil={[midt, { width: 48, height: 48, borderRadius: 24, borderWidth: 3, borderColor: farge === x ? t.ink : 'transparent' }]}><View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: x }} /></Trykk>)}</View>
        {!liste?.inbox && <Kort><Linje foran={<MappeIk s={22} />} tekst="Mappe" siste verdi={h.l.folder.find((x) => x.id === m)?.name ?? 'Ingen'} go={() => h.meny('Mappe', [{ tekst: 'Ingen', paa: !m, go: () => i(null) }, ...mapper(h.l).map((x) => ({ tekst: x.name, mappe: true, paa: m === x.id, go: () => i(x.id) }))])} /></Kort>}
      </>}
      {!!liste?.members?.length && <><Skille tekst="Delt med" /><Kort>{liste.members.map((x, n) => <Linje key={x.id} ik="person" tekst={x.name} siste={n === liste.members!.length - 1} />)}</Kort></>}
      {!eier && <T s={14} c={t.dim}>Listen er delt med deg. Bare eieren kan endre navn, ikon og farge.</T>}
      {eier && !!liste?.shared && <T s={14} c={t.dim}>Deling styres på nettsiden til Huske.</T>}
    </Ark>
  )
}

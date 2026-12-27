// De fire fanene: I dag, Planlagt, Lister og Søk.
import React, { useState } from 'react'
import { View, useWindowDimensions } from 'react-native'
import Animated from 'react-native-reanimated'
import { pluss } from '../felles/tolk.js'
import { onDay } from '../calendar'
import { etiketter, etterTid, finn, iSmart, innboks, listerI, mapper, minutt, nestePos, nyId, sok, sti, type Liste, type Mappe, type Oppgave } from '../modell'
import { Profile } from '../Profile'
import { NavnArk } from './Ark'
import { GlimtArk } from './Glimt'
import { Rader, useFlytt } from './Rad'
import { ListeArk, ListeVelger, SmartArk } from './Velgere'
import { useH, type H, type Snarvei } from './kontekst'
import { Felt, Hode, Ik, Kort, Linje, MappeIk, Pille, Piller, Ring, Rk, Side, Skille, T, TekstKnapp, Tomt, Trykk, midt, rad, useTema, Stor } from './sett'
import { dagTekst, dato, flertall, kortDato, maaned, maanedsdager, mandag, tid, ukedagNavn } from './tid'

const hodeflate = { backgroundColor: '#FFFFFF24', borderRadius: 22 }
export function ProfilKnapp() {
  const h = useH()
  return <Trykk navn={h.konto.identity ? 'Innstillinger, logget inn som ' + h.konto.identity.name : 'Innstillinger'} go={() => h.gaa({ s: 'innstillinger' })} stil={[midt, { width: 50, height: 50, borderRadius: 25, borderWidth: h.c ? 0 : 1.5, borderColor: '#FFFFFF55', backgroundColor: '#FFFFFF24' }]}>{h.konto.identity ? <View pointerEvents="none"><Profile identity={h.konto.identity} connection={h.c} size={48} /></View> : <Ik n="person" c="#FFFFFF" />}</Trykk>
}
const HK = (p: { ik: string; navn: string; go: () => void }) => <Rk {...p} art="hode" />
export function Flytt({ children }: { children: React.ReactNode }) { return <Animated.View layout={useFlytt()}>{children}</Animated.View> }

export function IDag({ rull }: { rull: React.Ref<never> }) {
  const { width, fontScale } = useWindowDimensions()
  const h = useH(), t = useTema(), { idag, oppgaver } = h
  const aapne = oppgaver.filter((x) => !x.done && x.due && x.due <= idag).sort(etterTid)
  const start = new Date(idag + 'T00:00:00').getTime()
  const ferdig = oppgaver.filter((x) => x.done && (x.doneAt ?? 0) >= start).sort((a, b) => b.doneAt! - a.doneAt!)
  const naar = aapne.filter((x) => !x.time || x.due! < idag), kl = aapne.filter((x) => x.time && x.due === idag)
  const neste = kl.find((x) => minutt(x.time)! >= h.minutt), sum = aapne.length + ferdig.length
  const avtaler = h.kalender.connection && !h.l.syncing ? h.kalender.items.flatMap((e) => { const m = onDay(e, idag); return m === null ? [] : [{ e, m }] }) : []
  return (
    <Side rullRef={rull} hode={
      <Hode liten tittel="I dag" knapper={<><HK ik="sok" navn="Søk" go={() => h.tilFane(3)} /><ProfilKnapp /></>}>
        <View style={[rad, { gap: 14, marginTop: 10 }]}>
          <View style={{ flex: 1 }}><T s={33} f c="#FFFFFF">{ukedagNavn(idag) + '\n' + (width / fontScale < 340 ? kortDato(idag) : dato(idag))}</T><T c="#DDE3FF" stil={{ marginTop: 8 }}>{aapne.length ? flertall(aapne.length, 'oppgave igjen', 'oppgaver igjen') : sum ? 'Alt er gjort for i dag' : 'Ingen oppgaver i dag'}</T></View>
          <View accessible accessibilityLabel={ferdig.length + ' av ' + sum + ' fullført i dag'}><Ring s={104} strek={10} del={sum ? ferdig.length / sum : 0} farge="#FFFFFF" spor="#FFFFFF30"><T s={22} f c="#FFFFFF" maxFontSizeMultiplier={1.2}>{ferdig.length + '/' + sum}</T></Ring></View>
        </View>
        {neste && <Trykk navn={'Neste, klokka ' + tid(neste.time!) + ', ' + neste.title} go={() => h.gaa({ s: 'oppgave', id: neste.id })} stil={[rad, hodeflate, { gap: 14, padding: 12, paddingHorizontal: 14, marginTop: 18, minHeight: 66 }]}><Ik n="klokke" c="#FFFFFF" /><View style={{ flex: 1 }}><T s={14} c="#DDE3FF">{'Neste, kl. ' + tid(neste.time!)}</T><T h c="#FFFFFF" numberOfLines={2}>{neste.title}</T></View><Ik n="fram" s={20} c="#FFFFFF" /></Trykk>}
      </Hode>}>
      {h.glimt.status === 'paa' && aapne.length > 1 && <TekstKnapp ik="glimt" tekst="Planlegg dagen" c={t.tone} go={() => h.ark(<GlimtArk handling="planlegg" />)} stil={{ alignSelf: 'flex-start', marginTop: 6 }} />}
      {naar.length > 0 && <Flytt><Skille tekst="Når som helst" /></Flytt>}<Rader oppgaver={naar} dagSkjult />
      {kl.length > 0 && <Flytt><Skille tekst="Med klokkeslett" /></Flytt>}<Rader oppgaver={kl} dagSkjult />
      {avtaler.length > 0 && <Flytt><Skille tekst="Fra Kalender" /><Kort>{avtaler.map(({ e, m }, i) => <Linje key={e.id + i} ik="kal" tekst={e.title} siste={i === avtaler.length - 1} under={m} />)}</Kort></Flytt>}
      {!aapne.length && <Flytt><Tomt ik={sum ? 'hake' : 'sol'} tittel={sum ? 'Ferdig for i dag' : 'Ingenting i dag'} tekst={sum ? undefined : 'Trykk på pluss for å huske noe.'} /></Flytt>}
      {ferdig.length > 0 && <><Flytt><Skille tekst="Fullført i dag" antall={ferdig.length} /></Flytt><Rader oppgaver={ferdig} dagSkjult /></>}
    </Side>
  )
}

export function Planlagt({ rull }: { rull: React.Ref<never> }) {
  const h = useH(), t = useTema(), { idag } = h
  const [fra, bla] = useState(mandag(idag)), [mnd, visMnd] = useState(false), [valgt, velg] = useState('')
  const aapne = h.oppgaver.filter((x) => !x.done && x.due).sort(etterTid)
  const antall = new Map<string, number>()
  for (const x of aapne) antall.set(x.due!, (antall.get(x.due!) ?? 0) + 1)
  const uke = Array.from({ length: 7 }, (_, i) => pluss(fra, i)), maks = Math.max(1, ...uke.map((d) => antall.get(d) ?? 0)), iUka = uke.reduce((n, d) => n + (antall.get(d) ?? 0), 0)
  const trykk = (d: string) => velg(valgt === d ? '' : d)
  const flytt = (n: number) => { velg(''); if (!mnd) return bla(pluss(fra, n * 7)); const d = new Date(Number(fra.slice(0, 4)), Number(pluss(fra, 6).slice(5, 7)) - 1 + n, 1, 12); bla(mandag(d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-01')) }
  const midtpaa = pluss(fra, 6)
  const vis = valgt ? aapne.filter((x) => x.due === valgt) : aapne.filter((x) => x.due! >= idag), over = valgt ? [] : aapne.filter((x) => x.due! < idag)
  const grupper = [...new Set(vis.map((x) => x.due!))].slice(0, 60)
  const gruppe = (navn: string, under: string, rader: Oppgave[], farge: string, naa: boolean) => (
    <Flytt key={navn + under}><View style={{ flexDirection: 'row', gap: 12 }}>
      <View style={{ width: 14, alignItems: 'center' }}><View style={{ position: 'absolute', top: 30, bottom: -30, width: 1.5, backgroundColor: t.linje }} /><View style={{ width: naa ? 16 : 12, height: naa ? 16 : 12, borderRadius: 8, marginTop: 29, backgroundColor: farge, borderWidth: naa ? 3 : 0, borderColor: t.merket }} /></View>
      <View style={{ flex: 1 }}><Skille tekst={navn} antall={under} c={navn === 'Over fristen' ? t.fare : undefined} /><Rader oppgaver={rader} dagSkjult /></View>
    </View></Flytt>
  )
  return (
    <Side rullRef={rull} hode={
      <Hode tittel="Planlagt" knapper={<><HK ik={mnd ? 'kol' : 'kal'} navn={mnd ? 'Vis uke' : 'Vis måned'} go={() => visMnd(!mnd)} /><ProfilKnapp /></>}>
        <View style={[rad, { marginTop: 6 }]}><View style={{ flex: 1 }}><T s={17} h c="#FFFFFF">{maaned(midtpaa)[0].toUpperCase() + maaned(midtpaa).slice(1) + (midtpaa.slice(0, 4) !== idag.slice(0, 4) ? ' ' + midtpaa.slice(0, 4) : '')}</T>{!mnd && <T s={15} c="#DDE3FF">{flertall(iUka, 'oppgave denne uka', 'oppgaver denne uka')}</T>}</View>{fra !== mandag(idag) && <Trykk navn="Til i dag" go={() => { bla(mandag(idag)); velg('') }} stil={[midt, { minHeight: 44, paddingHorizontal: 10 }]}><T s={15} h c="#FFFFFF">I dag</T></Trykk>}<Trykk navn={mnd ? 'Forrige måned' : 'Forrige uke'} go={() => flytt(-1)} stil={[midt, { width: 44, height: 44 }]}><Ik n="til" c="#FFFFFF" /></Trykk><Trykk navn={mnd ? 'Neste måned' : 'Neste uke'} go={() => flytt(1)} stil={[midt, { width: 44, height: 44 }]}><Ik n="fram" c="#FFFFFF" /></Trykk></View>
        {mnd ? <View style={{ marginTop: 6 }}>{[0, 1, 2, 3, 4, 5].map((u) => <View key={u} style={rad}>{maanedsdager(midtpaa).slice(u * 7, u * 7 + 7).map((d) => { const n = antall.get(d) ?? 0, paa = d === valgt; return <Trykk key={d} navn={dato(d) + ', ' + flertall(n, 'oppgave', 'oppgaver')} valgt={paa} go={() => trykk(d)} stil={[midt, { flex: 1, height: 44, borderRadius: 22, backgroundColor: paa ? '#FFFFFF' : d === idag ? '#FFFFFF30' : 'transparent' }]}><T s={15} h maxFontSizeMultiplier={1.3} c={paa ? t.hode : '#FFFFFF'} stil={{ opacity: d.slice(0, 7) === midtpaa.slice(0, 7) ? 1 : 0.6 }}>{Number(d.slice(8))}</T><View style={{ width: 4, height: 4, borderRadius: 2, backgroundColor: n ? (paa ? t.hode : '#FFFFFF') : 'transparent' }} /></Trykk> })}</View>)}</View>
          : <View style={[rad, { gap: 7, marginTop: 14 }]}>{uke.map((d) => { const n = antall.get(d) ?? 0, paa = d === valgt; return (
            <Trykk key={d} navn={ukedagNavn(d) + ' ' + dato(d) + ', ' + flertall(n, 'oppgave', 'oppgaver')} valgt={paa} go={() => trykk(d)} stil={{ flex: 1, alignItems: 'center', gap: 5 }}>
              <View style={{ width: '100%', height: 96, borderRadius: 15, overflow: 'hidden', justifyContent: 'flex-end', backgroundColor: '#FFFFFF24', borderWidth: paa ? 2 : 0, borderColor: t.acc }}>{n > 0 && <View style={{ height: Math.max(23, (96 * n) / maks), borderRadius: 13, backgroundColor: paa ? t.acc : '#FFFFFF', alignItems: 'center', paddingTop: 2 }}><T s={14} f c={paa ? t.paaAcc : t.hode} maxFontSizeMultiplier={1.1}>{n}</T></View>}</View>
              <T s={13} c="#DDE3FF" maxFontSizeMultiplier={1.3}>{ukedagNavn(d).slice(0, 2).toLowerCase()}</T><View style={[midt, { minWidth: 32, height: 32, borderRadius: 16, backgroundColor: d === idag ? '#FFFFFF38' : 'transparent' }]}><T s={16} f c="#FFFFFF" maxFontSizeMultiplier={1.3}>{Number(d.slice(8))}</T></View>
            </Trykk>) })}</View>}
      </Hode>}>
      {!!valgt && <View style={[rad, { marginTop: 12 }]}><T s={20} f stil={{ flex: 1 }}>{dagTekst(valgt, idag)}</T><Pille tekst="Vis alle dager" art="kort" go={() => velg('')} /></View>}
      {over.length > 0 && gruppe('Over fristen', '', over, t.fare, false)}
      {grupper.map((d) => gruppe(dagTekst(d, idag), kortDato(d), vis.filter((x) => x.due === d), d === idag ? t.tone : t.dim, d === idag))}
      {!vis.length && !over.length && <Tomt ik="kal" tittel={valgt ? 'Ingenting denne dagen' : 'Ingenting planlagt'} tekst="Gi en oppgave en dato, så står den her."><Stor tekst="Ny oppgave" stil={{ marginTop: 10 }} go={() => h.nyOppgave(valgt ? { dag: valgt } : undefined)} /></Tomt>}
    </Side>
  )
}
const underliste = (h: H, x: Liste) => { const f = h.oppgaver.filter((t) => t.list === x.id && !t.done).sort(etterTid)[0]; return f ? f.title + (f.due ? ', ' + dagTekst(f.due, h.idag).toLowerCase() : '') : 'Ingen åpne oppgaver' }
export function ListeLinje({ liste, siste, bak }: { liste: Liste; siste?: boolean; bak?: React.ReactNode }) {
  const h = useH(), t = useTema(), alle = h.oppgaver.filter((x) => x.list === liste.id), n = alle.filter((x) => !x.done).length
  return <Linje foran={<Ring s={42} strek={3.5} del={alle.length ? 1 - n / alle.length : 0} farge={liste.color} spor={t.felt}><Ik n={liste.icon ?? 'liste'} s={19} /></Ring>} tekst={liste.name} under={underliste(h, liste) + (liste.shared ? ' · Delt' : '')} siste={siste} go={() => h.gaa({ s: 'liste', id: liste.id })} bak={<View style={[rad, { gap: 8 }]}><T h>{n}</T>{bak ?? <Ik n="fram" s={18} c={t.dim} />}</View>} />
}
export const nyMappe = (h: H, etter?: (id: string) => void) => h.ark(<NavnArk tittel="Ny mappe" hint="Navn på mappen" lagre={(name) => { const id = nyId(); if (h.gjor([{ kind: 'folder', id, ny: { name, pos: nestePos(h.l.folder) } }])) etter ? etter(id) : h.gaa({ s: 'mappe', id }) }} />)
export function mappeMeny(h: H, m: Mappe, ute?: () => void) {
  h.meny(m.name, [
    { tekst: 'Ny liste', ik: 'pluss', go: () => h.ark(<ListeArk mappe={m.id} />) },
    { tekst: 'Flytt liste hit', ik: 'flytt', go: () => h.ark(<ListeVelger tittel="Flytt liste hit" velg={(id) => { const x = finn(h.l, 'list', id); if (x?.inbox) return h.toast('Innboksen ligger alltid utenfor mapper.'); h.gjor([{ kind: 'list', id, set: { folder: m.id } }], 'Listen er flyttet til ' + m.name) }} />) },
    { tekst: 'Gi nytt navn', ik: 'endre', go: () => h.ark(<NavnArk tittel="Gi nytt navn" hint="Navn på mappen" start={m.name} lagre={(name) => { h.gjor([{ kind: 'folder', id: m.id, set: { name } }], 'Mappen har fått nytt navn') }} />) },
    { tekst: 'Fjern mappe', ik: 'slett', fare: true, skille: true, go: () => h.dialog({ tittel: 'Fjerne mappen «' + m.name + '»?', tekst: 'Alle listene og oppgavene blir beholdt under Mine lister.', knapper: [{ tekst: 'Avbryt' }, { tekst: 'Fjern', art: 'fare', go: () => { ute?.(); h.gjor([{ kind: 'folder', id: m.id, slett: true }], 'Mappen er fjernet') } }] }) },
  ])
}
export function Lister({ rull }: { rull: React.Ref<never> }) {
  const h = useH(), t = useTema(), { l, idag, oppgaver } = h, aapne = oppgaver.filter((x) => !x.done)
  const snar: [string, string, number, () => void][] = [
    ['sol', 'I dag', aapne.filter((x) => x.due && x.due <= idag).length, () => h.tilFane(0)], ['kal', 'Planlagt', aapne.filter((x) => x.due).length, () => h.tilFane(1)],
    ['flagg', 'Flagget', aapne.filter((x) => x.flag).length, () => h.gaa({ s: 'utvalg', hva: 'flagget' })], ['hake', 'Fullført', oppgaver.length - aapne.length, () => h.gaa({ s: 'utvalg', hva: 'fullfort' })],
  ]
  const frie = [innboks(l), ...listerI(l, null)], m = mapper(l), tags = etiketter(oppgaver)
  return (
    <Side rullRef={rull} hode={
      <Hode tittel="Lister" knapper={<><HK ik="pluss" navn="Lag ny liste, mappe eller smartliste" go={() => h.meny('Lag ny', [{ tekst: 'Ny liste', ik: 'liste', go: () => h.ark(<ListeArk />) }, { tekst: 'Ny mappe', mappe: true, go: () => nyMappe(h) }, { tekst: 'Ny smartliste', ik: 'smart', go: () => h.ark(<SmartArk />) }])} /><ProfilKnapp /></>}>
        <Trykk navn={aapne.length + ' åpne oppgaver, se alle'} go={() => h.gaa({ s: 'utvalg', hva: 'alle' })} stil={[rad, { gap: 12, marginTop: 4 }]}><T s={64} f c="#FFFFFF" maxFontSizeMultiplier={1.15}>{aapne.length}</T><View style={{ flex: 1 }}><T s={17} h c="#FFFFFF">{aapne.length === 1 ? 'åpen oppgave' : 'åpne oppgaver'}</T><T s={15} c="#DDE3FF">Se alle</T></View><Ik n="fram" c="#FFFFFF" /></Trykk>
        <View style={[rad, hodeflate, { marginTop: 14, paddingVertical: 10 }]}>{snar.map(([ik, navn, n, go]) => <Trykk key={navn} navn={navn + ', ' + n} go={go} stil={[midt, { flex: 1, gap: 1, minHeight: 66 }]}><Ik n={ik} s={20} c="#FFFFFF" /><T s={21} f c="#FFFFFF" maxFontSizeMultiplier={1.3}>{n}</T><T s={13} c="#DDE3FF" maxFontSizeMultiplier={1.25} numberOfLines={1}>{navn}</T></Trykk>)}</View>
      </Hode>}>
      <Skille tekst="Mapper"><TekstKnapp ik="pluss" tekst="Ny mappe" go={() => nyMappe(h)} /></Skille>
      {m.length ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>{m.map((x) => { const li = listerI(l, x.id), ider = new Set(li.map((y) => y.id)), n = aapne.filter((y) => ider.has(y.list)).length; return (
        <Trykk key={x.id} navn={'Mappe ' + x.name + ', ' + flertall(n, 'åpen oppgave', 'åpne oppgaver')} go={() => h.gaa({ s: 'mappe', id: x.id })} hold={() => mappeMeny(h, x)} stil={{ flexBasis: '46%', flexGrow: 1, minHeight: 132, padding: 16, borderRadius: 24, backgroundColor: t.kort, gap: 2 }}>
          <View style={[rad, { justifyContent: 'space-between', marginBottom: 6 }]}><MappeIk /><T s={15} c={t.dim}>{n}</T></View><T s={17} h>{x.name}</T><T s={14} c={t.dim} numberOfLines={2}>{li.map((y) => y.name).join(' · ') || 'Ingen lister ennå'}</T>
        </Trykk>) })}</View> : <Kort><Linje foran={<MappeIk s={24} />} tekst="Samle lister i en mappe" under="For eksempel tur, hytte eller jobb" siste go={() => nyMappe(h)} /></Kort>}
      <Skille tekst="Mine lister"><TekstKnapp tekst="Ny liste" go={() => h.ark(<ListeArk />)} /></Skille>
      <Kort>{frie.map((x, i) => <ListeLinje key={x.id} liste={x} siste={i === frie.length - 1} />)}</Kort>
      <Skille tekst="Smartlister"><TekstKnapp tekst="Ny smartliste" go={() => h.ark(<SmartArk />)} /></Skille>
      <Kort>{l.smart.length ? [...l.smart].sort((a, b) => a.pos - b.pos).map((x, i) => <Linje key={x.id} ik="smart" tekst={x.name} verdi={String(oppgaver.filter((y) => iSmart(y, x.rules, idag, pluss)).length)} siste={i === l.smart.length - 1} go={() => h.gaa({ s: 'smart', id: x.id })} />) : <Linje ik="smart" tekst="Lag en smartliste" under="Samler oppgaver etter etikett, prioritet eller dato" siste go={() => h.ark(<SmartArk />)} />}</Kort>
      {tags.length > 0 && <><Skille tekst="Etiketter" /><View style={[rad, { flexWrap: 'wrap', gap: 8 }]}>{tags.map((x) => <Pille key={x.navn} art="kort" tekst={'#' + x.navn + '  ' + x.antall} navn={'Etikett ' + x.navn + ', ' + x.antall} go={() => h.gaa({ s: 'etikett', navn: x.navn })} />)}</View></>}
      <Skille tekst="Mer" />
      <Kort><Linje ik="gjenta" tekst="Vaner" under="Følg det du gjør hver dag" siste={!h.kalender.connection} go={() => h.gaa({ s: 'vaner' })} />{h.kalender.connection && <Linje ik="kal" tekst="Skjold Kalender" siste go={() => h.gaa({ s: 'kalender' })} />}</Kort>
    </Side>
  )
}
export const UTVALG: Record<Snarvei, { navn: string; ik: string; passer: (x: Oppgave, idag: string) => boolean }> = {
  alle: { navn: 'Alle oppgaver', ik: 'liste', passer: (x) => !x.done }, idag: { navn: 'I dag', ik: 'sol', passer: (x, i) => !x.done && !!x.due && x.due <= i },
  over: { navn: 'Over fristen', ik: 'klokke', passer: (x, i) => !x.done && !!x.due && x.due < i }, prioritert: { navn: 'Prioritert', ik: 'pri', passer: (x) => !x.done && x.prio > 0 },
  flagget: { navn: 'Flagget', ik: 'flagg', passer: (x) => !x.done && x.flag }, utendato: { navn: 'Uten dato', ik: 'kal', passer: (x) => !x.done && !x.due },
  notat: { navn: 'Med notat', ik: 'notat', passer: (x) => !x.done && !!x.note }, fullfort: { navn: 'Fullført', ik: 'hake', passer: (x) => x.done },
}
export function Sok({ rull }: { rull: React.Ref<never> }) {
  const h = useH(), t = useTema(), [q, skriv] = useState('')
  const treff = sok(h.l, h.oppgaver, q).sort((a, b) => Number(a.done) - Number(b.done) || etterTid(a, b)), ord = q.trim().toLocaleLowerCase('nb')
  const steder = ord ? [...mapper(h.l).filter((x) => x.name.toLocaleLowerCase('nb').includes(ord)).map((x) => ({ id: x.id, navn: x.name, mappe: true, ik: '' })), ...h.l.list.filter((x) => x.name.toLocaleLowerCase('nb').includes(ord)).map((x) => ({ id: x.id, navn: sti(h.l, x.id), mappe: false, ik: x.icon ?? 'liste' }))] : []
  const forslag = [...mapper(h.l).slice(0, 2).map((x) => x.name), ...etiketter(h.oppgaver).slice(0, 5).map((x) => '#' + x.navn)]
  return (
    <Side rullRef={rull} keyboardDismissMode="on-drag" hode={
      <Hode tittel="Søk" knapper={<ProfilKnapp />}>
        <View style={{ marginTop: 8 }}><Felt accessibilityLabel="Søk i oppgaver, notater og etiketter" placeholder="Oppgaver, notater, etiketter" value={q} onChangeText={skriv} flate="kort" returnKeyType="search" autoCorrect={false} style={{ borderRadius: 28, paddingLeft: 50, paddingRight: 50, minHeight: 50 }} /><View pointerEvents="none" style={{ position: 'absolute', left: 16, top: 0, bottom: 0, justifyContent: 'center' }}><Ik n="sok" /></View>{!!q && <Trykk navn="Tøm søket" go={() => skriv('')} stil={[midt, { position: 'absolute', right: 2, top: 1, width: 48, height: 48 }]}><Ik n="lukk" s={19} c={t.dim} /></Trykk>}</View>
        {forslag.length > 0 && !q && <Piller stil={{ marginTop: 12 }}>{forslag.map((x) => <Pille key={x} tekst={x} art="hode" go={() => skriv(x)} />)}</Piller>}
      </Hode>}>
      {h.glimt.status === 'paa' && <Kort stil={{ marginTop: 14 }}><Linje ik="glimt" c={t.tone} tekst="Spør om oppgavene" under={q ? '«' + q + '»' : undefined} siste go={() => h.ark(<GlimtArk handling="spor" tekst={q} />)} /></Kort>}
      {ord ? <>
        {steder.length > 0 && <><Skille tekst="Lister og mapper" /><Kort>{steder.map((x, i) => <Linje key={x.id} foran={x.mappe ? <MappeIk s={22} /> : undefined} ik={x.ik} tekst={x.navn} siste={i === steder.length - 1} go={() => h.gaa(x.mappe ? { s: 'mappe', id: x.id } : { s: 'liste', id: x.id })} />)}</Kort></>}
        <Skille tekst={flertall(treff.length, 'oppgave', 'oppgaver')} />
        {treff.length ? <Rader oppgaver={treff} /> : !steder.length && <Tomt ik="sok" tittel="Ingen treff" tekst="Prøv et annet ord eller en etikett." />}
      </> : <><Skille tekst="Gå gjennom" /><Kort>{(['over', 'prioritert', 'flagget', 'utendato', 'notat', 'fullfort'] as Snarvei[]).map((k, i) => <Linje key={k} foran={<View style={[midt, { width: 38, height: 38, borderRadius: 12, marginLeft: -4, backgroundColor: t.felt }]}><Ik n={UTVALG[k].ik} s={20} /></View>} tekst={UTVALG[k].navn} verdi={String(h.oppgaver.filter((x) => UTVALG[k].passer(x, h.idag)).length)} siste={i === 5} go={() => h.gaa({ s: 'utvalg', hva: k })} />)}</Kort></>}
    </Side>
  )
}

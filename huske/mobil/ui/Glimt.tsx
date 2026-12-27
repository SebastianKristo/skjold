// Glimt: velg hva som sendes, se forslaget, rett det og godkjenn hver del. Ingenting endres før brukeren sier ja.
import React, { useEffect, useMemo, useRef, useState } from 'react'
import { ActivityIndicator, View } from 'react-native'
import { GlimtFeil, HANDLING, delEndring, flyttEndringer, lagKall, nyeEndringer, type Handling, type Ny, type Svar } from '../glimt'
import { etterTid, finn, klokke, type Lager } from '../modell'
import { Ark } from './Ark'
import { DatoArk, ListeVelger } from './Velgere'
import { useH } from './kontekst'
import { Felt, Hake, Ik, Kort, Linje, Pille, Skille, Stor, T, TekstKnapp, rad, useTema } from './sett'
import { dagTekst, flertall, tid } from './tid'

const INGRESS: Record<Handling, string> = {
  tolk: 'Glimt lager oppgaver av teksten din. Du godkjenner dem først.',
  del_opp: 'Glimt foreslår mindre steg. Du velger hvilke du vil ha.',
  planlegg: 'Glimt foreslår rekkefølge og tid for dagen. Du godkjenner hver endring.',
  spor: 'Glimt svarer ut fra oppgavene du velger å sende.',
}
export function GlimtArk({ handling, tekst: start = '', oppgaver: fast, etter }: { handling: Handling; tekst?: string; oppgaver?: string[]; etter?: () => void }) {
  const h = useH(), t = useTema(), { l, idag } = h
  const kanVelge = handling === 'spor' || handling === 'planlegg'
  const mulige = useMemo(() => (handling === 'planlegg' ? h.oppgaver.filter((x) => !x.done && (!x.due || x.due <= idag)) : handling === 'spor' ? h.oppgaver.filter((x) => !x.done) : []).sort(etterTid), [h.oppgaver, handling, idag])
  const [tekst, skriv] = useState(start), [valgt, velg] = useState(() => new Set(fast ?? mulige.filter((x) => handling === 'spor' || x.due).slice(0, 40).map((x) => x.id)))
  const [notater, med] = useState(false), [apen, vis] = useState(false)
  const [arbeid, tegn] = useState(-1), [feil, meld] = useState(''), [svar, sett] = useState<Svar | null>(null)
  const [nye, rett] = useState<(Ny & { med: boolean })[]>([]), [deler, rettDeler] = useState<{ tekst: string; med: boolean }[]>([]), [flytt, velgFlytt] = useState(new Set<string>())
  const stopp = useRef<AbortController | null>(null), ider = useRef(new Map<string, string>()), da = useRef<Lager>(l)
  useEffect(() => () => stopp.current?.abort(), [])
  // Kontoen byttes eller logges ut mens arket er åpent: forslaget hører til den forrige kontoen.
  const eier = useRef(l.eier)
  useEffect(() => { if (eier.current !== l.eier) { stopp.current?.abort(); h.lukk() } }, [l.eier])
  const kan = handling === 'tolk' ? !!tekst.trim() : handling === 'spor' ? !!tekst.trim() && valgt.size > 0 : valgt.size > 0
  async function spor() {
    meld(''); sett(null)
    const s = new AbortController(); stopp.current = s
    tegn(0)
    try {
      const { kall, ider: i } = lagKall(l, { handling, tekst, oppgaver: [...valgt], notater, idag, minutt: h.minutt, tidssone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Oslo' })
      ider.current = i; da.current = l
      const r = await h.glimt.spor(kall, s.signal, tegn)
      if (s.signal.aborted) return
      sett(r); rett(r.nye.map((x) => ({ ...x, med: true }))); rettDeler((r.nye[0]?.deler ?? []).map((x) => ({ tekst: x, med: true }))); velgFlytt(new Set(r.endringer.map((x) => x.ref)))
    } catch (e) { if (!s.signal.aborted) meld(e instanceof GlimtFeil ? e.message : 'Noe gikk galt. Prøv igjen.') } finally { if (stopp.current === s) { stopp.current = null; tegn(-1) } }
  }
  // Teksten og utvalget blir stående når brukeren stopper.
  const avbryt = () => { stopp.current?.abort(); stopp.current = null; tegn(-1) }
  function godkjenn() {
    if (!svar) return
    if (handling === 'tolk') { const e = nyeEndringer(l, nye.filter((x) => x.med), h.valg.varsel); h.lukk(); etter?.(); h.gjor(e, flertall(e.length, 'oppgave lagt til', 'oppgaver lagt til')) }
    else if (handling === 'del_opp') { const o = finn(l, 'task', [...valgt][0]); h.lukk(); if (o) h.gjor(delEndring(o, deler.filter((x) => x.med).map((x) => x.tekst)), 'Delt opp') }
    else { const r = flyttEndringer(l, da.current, svar.endringer.filter((x) => flytt.has(x.ref)), ider.current); h.lukk(); if (r.endringer.length) h.gjor(r.endringer, 'Dagen er planlagt' + (r.utdatert ? '. ' + flertall(r.utdatert, 'oppgave var endret', 'oppgaver var endret') : '')); else h.toast('Oppgavene var endret. Ingenting er flyttet.') }
  }
  const antall = !svar ? 0 : handling === 'tolk' ? nye.filter((x) => x.med && x.tittel.trim()).length : handling === 'del_opp' ? deler.filter((x) => x.med && x.tekst.trim()).length : handling === 'planlegg' ? flytt.size : 0
  const navn = (ref: string) => finn(l, 'task', ider.current.get(ref))?.title ?? 'Slettet oppgave'
  const venter = arbeid >= 0
  const bunn = venter ? <Stor tekst="Stopp" art="sterk" foran={<Ik n="stopp" s={20} c={t.paaSterk} fyll={t.paaSterk} />} go={avbryt} />
    : svar ? (handling === 'spor' ? <Stor tekst="Still et nytt spørsmål" art="kort" go={() => sett(null)} /> : <><Stor tekst={handling === 'planlegg' ? (antall ? 'Bruk ' + flertall(antall, 'endring', 'endringer') : 'Velg en endring') : antall ? 'Legg til ' + antall : 'Velg minst én'} av={!antall} go={godkjenn} /><TekstKnapp tekst="Prøv på nytt" c={t.tone} stil={{ alignSelf: 'center' }} go={() => sett(null)} /></>)
    : <Stor tekst={feil ? 'Prøv igjen' : handling === 'spor' ? 'Still spørsmål' : 'Få forslag'} foran={<Ik n="glimt" s={20} c={t.paaAcc} />} av={!kan || h.glimt.status !== 'paa'} go={() => void spor()} />
  return (
    <Ark tittel={HANDLING[handling]} bunn={bunn}>
      {h.glimt.status !== 'paa' && <Kort stil={{ padding: 16 }}><T c={t.dim} accessibilityLiveRegion="polite">{h.glimt.tekst}</T></Kort>}
      {!svar && <T c={t.dim}>{INGRESS[handling]}</T>}
      {!!feil && <View style={[rad, { gap: 8 }]} accessibilityLiveRegion="assertive"><Ik n="info" s={20} c={t.fare} /><T c={t.fare} h stil={{ flex: 1 }}>{feil}</T></View>}
      {venter && <View accessibilityLiveRegion="polite" style={[rad, { gap: 12, minHeight: 60 }]}><ActivityIndicator color={t.tone} /><T h>{arbeid > 0 ? 'Glimt skriver …' : 'Glimt tenker …'}</T></View>}
      {!svar && !venter && <>
        {(handling === 'tolk' || handling === 'spor') && <Felt accessibilityLabel={handling === 'spor' ? 'Spørsmål' : 'Tekst til Glimt'} placeholder={handling === 'spor' ? 'Hva haster mest?' : 'Kjøp gave og bestill bord til fredag'} multiline value={tekst} maxLength={3000} onChangeText={skriv} style={{ minHeight: 96, textAlignVertical: 'top' }} />}
        {handling === 'planlegg' && <Felt accessibilityLabel="Ønsker for dagen" placeholder="Noe Glimt bør vite? (valgfritt)" value={tekst} maxLength={500} onChangeText={skriv} />}
        {handling !== 'tolk' && <>
          <Kort>
            {kanVelge ? <Linje ik="liste" tekst={flertall(valgt.size, 'oppgave sendes', 'oppgaver sendes')} verdi={apen ? 'Skjul' : 'Vis'} go={() => vis(!apen)} /> : [...valgt].map((id) => <Linje key={id} ik="liste" tekst={finn(l, 'task', id)?.title ?? ''} />)}
            <Linje ik="notat" tekst="Ta med notater" siste bryter={notater} go={() => med(!notater)} />
          </Kort>
          {apen && <Kort>{mulige.slice(0, 200).map((x, i, a) => <View key={x.id} style={rad}><View style={{ flex: 1 }}><Linje tekst={x.title} under={x.due ? dagTekst(x.due, idag) : 'Uten dato'} siste={i === a.length - 1} /></View><Hake paa={valgt.has(x.id)} navn={'Send ' + x.title} go={() => velg((v) => { const n = new Set(v); n.has(x.id) ? n.delete(x.id) : n.size < 60 && n.add(x.id); return n })} /></View>)}</Kort>}
          <T s={14} c={t.dim}>Tittel, dato, liste, prioritet og deloppgaver sendes. Bilder, vedlegg og lenker sendes aldri.</T>
        </>}
      </>}
      {svar && handling === 'tolk' && nye.map((x, i) => {
        const endre = (e: Partial<Ny & { med: boolean }>) => rett((a) => a.map((y, j) => (j === i ? { ...y, ...e } : y)))
        return (
          <Kort key={i} stil={{ opacity: x.med ? 1 : 0.55 }}>
            <View style={rad}><Felt accessibilityLabel={'Oppgave ' + (i + 1)} value={x.tittel} maxLength={200} multiline onChangeText={(tittel) => endre({ tittel })} style={{ flex: 1, backgroundColor: 'transparent' }} /><Hake paa={x.med} navn={'Ta med ' + x.tittel} go={() => endre({ med: !x.med })} /></View>
            <View style={[rad, { flexWrap: 'wrap', gap: 8, paddingHorizontal: 12, paddingBottom: 12 }]}>
              <Pille ik="kal" tekst={x.dag ? dagTekst(x.dag, idag) + (x.minutt !== null ? ' ' + tid(klokke(x.minutt)) : '') : 'Uten dato'} go={() => h.ark(<DatoArk start={{ dag: x.dag, tid: x.minutt !== null ? klokke(x.minutt) : null, rep: 'none', alarm: h.valg.varsel }} lagre={(n) => endre({ dag: n.dag, minutt: n.tid ? Number(n.tid.slice(0, 2)) * 60 + Number(n.tid.slice(3)) : null })} />)} />
              <Pille ik="inn" tekst={x.liste ?? 'Innboks'} go={() => h.ark(<ListeVelger velg={(id) => endre({ liste: finn(l, 'list', id)?.name ?? null })} />)} />
              {x.deler.length > 0 && <T s={14} c={t.dim}>{x.deler.join(' · ')}</T>}
            </View>
          </Kort>
        )
      })}
      {svar && handling === 'del_opp' && <Kort>{deler.map((x, i) => <View key={i} style={rad}><Felt accessibilityLabel={'Steg ' + (i + 1)} value={x.tekst} maxLength={200} onChangeText={(s) => rettDeler((a) => a.map((y, j) => (j === i ? { ...y, tekst: s } : y)))} style={{ flex: 1, backgroundColor: 'transparent' }} /><Hake paa={x.med} navn={'Ta med ' + x.tekst} go={() => rettDeler((a) => a.map((y, j) => (j === i ? { ...y, med: !y.med } : y)))} /></View>)}</Kort>}
      {svar && handling === 'planlegg' && <>
        {!!svar.svar && <T>{svar.svar}</T>}
        {svar.endringer.length > 0 && <Kort>{svar.endringer.map((x, i, a) => <View key={x.ref} style={rad}><View style={{ flex: 1 }}><Linje tekst={navn(x.ref)} under={dagTekst(x.dag, idag) + (x.minutt !== null ? ' kl. ' + tid(klokke(x.minutt)) : '') + ' · ' + x.grunn} siste={i === a.length - 1} /></View><Hake paa={flytt.has(x.ref)} navn={'Bruk endringen for ' + navn(x.ref)} go={() => velgFlytt((v) => { const n = new Set(v); n.has(x.ref) ? n.delete(x.ref) : n.add(x.ref); return n })} /></View>)}</Kort>}
        {svar.rekkefolge.length > 0 && <><Skille tekst="Foreslått rekkefølge" stil={{ marginTop: 0 }} /><Kort>{svar.rekkefolge.map((r, i, a) => <Linje key={r} foran={<T h c={t.tone}>{i + 1}</T>} tekst={navn(r)} siste={i === a.length - 1} />)}</Kort></>}
      </>}
      {svar && handling === 'spor' && <>
        <T s={18}>{svar.svar}</T>
        {svar.kilder.length > 0 && <><Skille tekst="Oppgaver svaret bygger på" stil={{ marginTop: 0 }} /><Kort>{svar.kilder.map((r, i, a) => { const id = ider.current.get(r)!; return <Linje key={r} tekst={navn(r)} siste={i === a.length - 1} go={finn(l, 'task', id) ? () => { h.lukk(); h.gaa({ s: 'oppgave', id }) } : undefined} /> })}</Kort></>}
      </>}
      {!!svar?.usikkert.length && <View style={{ gap: 4 }}><T s={15} h>Usikkert</T>{svar.usikkert.map((x) => <T key={x} s={15} c={t.dim}>{x}</T>)}</View>}
      {svar && <T s={14} c={t.dim}>Glimt kan ta feil. Les gjennom før du godkjenner.</T>}
    </Ark>
  )
}
export function OmGlimt() {
  const h = useH(), t = useTema(), s = h.glimt
  return (
    <Ark tittel="Glimt" bunn={!h.c ? <Stor tekst="Logg inn med Skjold" go={() => { h.lukk(); h.loggInn() }} /> : s.status !== 'paa' && s.status !== 'sjekker' ? <Stor tekst="Prøv igjen" art="sterk" go={s.provIgjen} /> : undefined}>
      <Ik n="glimt" s={30} c={t.tone} />
      <T s={24} f accessibilityRole="header">Glimt i Huske</T>
      <T c={t.dim} accessibilityLiveRegion="polite">{h.c ? (s.status === 'paa' ? 'Glimt er på. Det følger Skjold-kontoen din.' : s.tekst) : 'Glimt blir tilgjengelig automatisk når du logger inn med Skjold.'}</T>
      {[['Ny oppgave', 'Skriv flere gjøremål i én setning og velg «Spør Glimt».'], ['Del opp', 'Åpne en oppgave for å få forslag til mindre steg.'], ['Planlegg dagen', 'Få forslag til rekkefølge i «I dag».'], ['Søk', 'Still spørsmål om oppgavene du velger.']].map(([a, b]) => <View key={a} style={{ gap: 2 }}><T s={17} h>{a}</T><T c={t.dim}>{b}</T></View>)}
      <T c={t.dim}>Du ser hva som sendes, og godkjenner alle endringer.</T>
    </Ark>
  )
}

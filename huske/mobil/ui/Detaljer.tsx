// Én oppgave med alle feltene. Endringer lagres med en gang. Tekst lagres når du forlater feltet.
import React, { useEffect, useRef, useState } from 'react'
import { ActivityIndicator, Image, Linking, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { pluss } from '../felles/tolk.js'
import { GRENSE, finn, nyId, renLenke, sti, utsett, type Oppgave } from '../modell'
import { VARSLER, varselNavn } from '../plan'
import { tilTask } from '../bro'
import * as Vedlegg from '../vedlegg'
import { DatoArk, EtikettArk, ListeVelger, type Naar } from './Velgere'
import { GlimtArk } from './Glimt'
import { useH } from './kontekst'
import { Felt, Hake, Ik, Kort, Linje, Pille, Rk, Side, Skille, Stor, T, TekstKnapp, Tomt, Topp, Trykk, midt, rad, useTema, FONT } from './sett'
import { PRIO, dagTekst, kortDato, repNavn, tid } from './tid'

/** Felt som lagrer ved utgang. Lagrer også hvis siden lukkes mens det skrives. */
function Lagrefelt({ verdi, lagre, underveis, ...p }: { verdi: string; lagre: (s: string) => void; /** Lagre også i pauser, så et langt notat ikke går tapt. */ underveis?: boolean } & React.ComponentProps<typeof Felt>) {
  const [v, sett] = useState(verdi), i = useRef(false), siste = useRef({ v, verdi, lagre })
  siste.current = { v, verdi, lagre }
  useEffect(() => { if (!i.current) sett(verdi) }, [verdi])
  const ut = () => { const s = siste.current; if (s.v !== s.verdi) s.lagre(s.v) }
  useEffect(() => () => { if (i.current) ut() }, [])
  useEffect(() => { if (!underveis || !i.current || v === verdi) return; const x = setTimeout(ut, 1200); return () => clearTimeout(x) }, [v])
  return <Felt {...p} value={v} onFocus={() => { i.current = true }} onChangeText={sett} onBlur={() => { ut(); i.current = false; if (siste.current.v !== siste.current.verdi) sett(siste.current.verdi) }} />
}
export function Detaljer({ id }: { id: string }) {
  const h = useH(), t = useTema(), safe = useSafeAreaInsets(), { l, idag } = h
  const o = h.oppgaver.find((x) => x.id === id)
  const [ny, skriv] = useState(''), [kom, skrivKom] = useState(''), [retter, rett] = useState(''), [laster, last] = useState(false), [lenkefeil, meldLenke] = useState('')
  if (!o) return <Side><Topp tilbake={h.tilbake} /><Tomt ik="hake" tittel="Oppgaven finnes ikke lenger" tekst="Den er slettet eller flyttet til en liste du ikke har tilgang til." /></Side>
  const sett = (set: Partial<Oppgave>, tekst?: string) => h.gjor([{ kind: 'task', id, set }], tekst)
  const naar: Naar = { dag: o.due, tid: o.time, rep: o.rep, alarm: o.alarm }
  const settNaar = (n: Naar) => sett({ due: n.dag, time: n.tid, rep: n.rep, alarm: n.alarm, ...(n.dag !== o.due || n.tid !== o.time ? { snoozeUntil: null } : {}) })
  const datoArk = () => h.ark(<DatoArk start={naar} lagre={settNaar} />)
  const kommentarer = l.comment.filter((x) => x.task === id).sort((a, b) => (a.created ?? 0) - (b.created ?? 0)), filer = l.file.filter((x) => x.task === id)
  const seksjoner = finn(l, 'list', o.list)?.sections ?? []
  const leggDel = () => { if (ny.trim() && o.subs.length < GRENSE.deler) { sett({ subs: [...o.subs, { id: nyId(), n: ny.trim().slice(0, 200), done: false }] }); skriv('') } }
  const flyttDel = (i: number, n: number) => { const s = [...o.subs]; [s[i], s[i + n]] = [s[i + n], s[i]]; sett({ subs: s }) }
  const slett = () => h.dialog({ tittel: 'Slette «' + o.title + '»?', tekst: 'Du kan angre rett etterpå.', knapper: [{ tekst: 'Avbryt' }, { tekst: 'Slett', art: 'fare', go: () => { h.tilbake(); h.slett(o) } }] })
  async function vedlegg() {
    if (filer.length >= GRENSE.filer) return h.toast('En oppgave kan ha høyst 20 vedlegg.')
    last(true)
    try { const f = await Vedlegg.velg(); if (f) h.gjor([{ kind: 'file', id: f.id, ny: { task: id, name: f.name, mime: f.mime, size: f.size, lokal: f.lokal, venter: true, created: Date.now() } }]) } catch (e) { h.toast(e instanceof Error ? e.message : 'Fikk ikke lagt ved filen.') } finally { last(false) }
  }
  const utsettMeny = () => h.meny('Utsett', [
    ...([[10, '10 minutter'], [60, '1 time'], [180, '3 timer']] as const).map(([m, tekst]) => ({ tekst, ik: 'klokke', go: () => { h.gjor(utsett(l, id, m), 'Varselet er utsatt') } })),
    { tekst: 'Til i morgen', ik: 'sol', skille: true, go: () => { sett({ due: pluss(idag, 1), snoozeUntil: null }, 'Flyttet til i morgen') } }, { tekst: 'Velg dato', ik: 'kal', go: datoArk },
  ])
  const naarTekst = (n?: number | null) => { if (!n) return ''; const d = new Date(n), k = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); return kortDato(k) + ' kl. ' + String(d.getHours()).padStart(2, '0') + '.' + String(d.getMinutes()).padStart(2, '0') }
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Side bunn={110}>
        <Topp tilbake={h.tilbake}><Rk ik="flagg" navn={o.flag ? 'Fjern flagg' : 'Flagg'} fyll={o.flag} go={() => sett({ flag: !o.flag })} /><Rk ik="mer" navn="Flere valg" go={() => h.meny(o.title, [
          { tekst: 'Lag kopi', ik: 'kopi', go: () => { const { id: _, rev: _r, feil: _f, avvist: _a, kal: _k, created: _c, by: _b, ...x } = o; h.gjor([{ kind: 'task', id: nyId(), ny: { ...x, done: false, doneAt: null, snoozeUntil: null, pos: o.pos + 0.5 } }], 'Kopien er laget') } },
          ...(h.kalender.connection && h.bro.owner && o.due && o.time && !o.kal ? [h.bro.enabled
            ? { tekst: 'La oppgaven følge Kalender', ik: 'kal', go: () => { sett({ kal: { owner: h.bro.owner!, key: 'hk-' + nyId() } } as Partial<Oppgave>); h.toast('Oppgaven følger Skjold Kalender') } }
            : { tekst: 'Legg i Skjold Kalender', ik: 'kal', go: () => { h.kalender.send(tilTask(o)).then(() => h.toast('Lagt i Skjold Kalender'), () => h.toast('Kunne ikke bekrefte at avtalen ble laget. Sjekk Kalender før du prøver igjen.')) } }] : []),
          { tekst: 'Flytt til liste', ik: 'flytt', go: () => h.ark(<ListeVelger valgt={o.list} velg={(list) => sett({ list, section: null }, 'Flyttet til ' + sti(l, list))} />) },
          { tekst: 'Slett', ik: 'slett', fare: true, skille: true, go: slett },
        ])} /></Topp>
        <Lagrefelt accessibilityLabel="Tittel" verdi={o.title} lagre={(s) => { if (s.trim()) sett({ title: s.trim() }) }} multiline submitBehavior="blurAndSubmit" maxLength={200} style={{ backgroundColor: 'transparent', fontFamily: FONT.f, fontSize: 28, lineHeight: 33, letterSpacing: -0.7, paddingHorizontal: 0, marginTop: 6 }} />
        {!!o.feil && <Kort stil={{ padding: 14, marginBottom: 10 }}><T c={t.fare} h>{'Ikke lagret på serveren: ' + o.feil}</T><T s={14} c={t.dim}>Endre feltet, så prøver Huske på nytt.</T></Kort>}
        <View style={[rad, { flexWrap: 'wrap', gap: 8, marginBottom: 14 }]}>
          <Pille art="kort" ik={finn(l, 'list', o.list)?.icon ?? 'inn'} tekst={sti(l, o.list)} go={() => h.ark(<ListeVelger valgt={o.list} velg={(list) => sett({ list, section: null }, 'Flyttet til ' + sti(l, list))} />)} />
          {o.due && <Pille art="kort" ik="kal" tekst={dagTekst(o.due, idag) + (o.time ? ' ' + tid(o.time) : '')} go={datoArk} />}
          {!o.done && h.glimt.status === 'paa' && !o.kal && <Pille art="kort" ik="glimt" tekst="Del opp" go={() => h.ark(<GlimtArk handling="del_opp" oppgaver={[id]} />)} />}
        </View>
        <Kort>
          <Linje ik="kal" tekst="Dato" verdi={o.due ? dagTekst(o.due, idag) : 'Ingen'} go={datoArk} />
          <Linje ik="klokke" tekst="Klokkeslett" verdi={o.time ? tid(o.time) : 'Ingen'} go={datoArk} />
          <Linje ik="gjenta" tekst="Gjenta" verdi={repNavn(o.rep)} go={datoArk} />
          <Linje ik="bjelle" tekst="Varsel" siste verdi={o.snoozeUntil && o.snoozeUntil > Date.now() ? 'Utsatt til ' + naarTekst(o.snoozeUntil) : varselNavn(o.alarm)} go={() => h.meny('Varsel', VARSLER.map(([k, navn]) => ({ tekst: navn, paa: o.alarm === k, go: () => { sett({ alarm: k, snoozeUntil: null }) } })))} />
        </Kort>
        <Kort stil={{ marginTop: 14 }}>
          <Linje ik="liste" tekst="Liste" verdi={sti(l, o.list)} go={() => h.ark(<ListeVelger valgt={o.list} velg={(list) => sett({ list, section: null }, 'Flyttet til ' + sti(l, list))} />)} />
          {seksjoner.length > 0 && <Linje ik="seksj" tekst="Seksjon" verdi={seksjoner.find((x) => x.id === o.section)?.n ?? 'Ingen'} go={() => h.meny('Seksjon', [{ tekst: 'Ingen', paa: !o.section, go: () => sett({ section: null }) }, ...seksjoner.map((x) => ({ tekst: x.n, paa: o.section === x.id, go: () => sett({ section: x.id }) }))])} />}
          <Linje ik="pri" tekst="Prioritet" verdi={PRIO[o.prio]} go={() => h.meny('Prioritet', PRIO.map((navn, i) => ({ tekst: navn, paa: o.prio === i, go: () => { sett({ prio: i }) } })))} />
          <Linje ik="merke" tekst="Etiketter" verdi={o.tags.map((x) => '#' + x).join(' ') || 'Ingen'} go={() => h.ark(<EtikettArk start={o.tags} lagre={(tags) => sett({ tags })} />)} />
          <Linje ik="flagg" tekst="Flagg" siste bryter={o.flag} go={() => sett({ flag: !o.flag })} />
        </Kort>
        <Skille tekst="Deloppgaver" antall={o.subs.length ? o.subs.filter((x) => x.done).length + ' av ' + o.subs.length : undefined} />
        <Kort>
          {o.subs.map((x, i) => (
            <View key={x.id} style={rad}>
              <Hake paa={x.done} navn={(x.done ? 'Åpne igjen ' : 'Fullfør ') + x.n} go={() => sett({ subs: o.subs.map((y) => (y.id === x.id ? { ...y, done: !y.done } : y)) })} />
              <Lagrefelt accessibilityLabel={'Deloppgave ' + (i + 1)} verdi={x.n} maxLength={200} lagre={(s) => sett({ subs: s.trim() ? o.subs.map((y) => (y.id === x.id ? { ...y, n: s.trim() } : y)) : o.subs.filter((y) => y.id !== x.id) })} style={{ flex: 1, backgroundColor: 'transparent', paddingHorizontal: 0, color: x.done ? t.dim : t.ink, textDecorationLine: x.done ? 'line-through' : 'none' }} />
              <Trykk navn={'Valg for ' + x.n} go={() => h.meny(x.n, [...(i ? [{ tekst: 'Flytt opp', ik: 'sort', go: () => flyttDel(i, -1) }] : []), ...(i < o.subs.length - 1 ? [{ tekst: 'Flytt ned', ik: 'sort', go: () => flyttDel(i, 1) }] : []), { tekst: 'Slett', ik: 'slett', fare: true, go: () => sett({ subs: o.subs.filter((y) => y.id !== x.id) }, 'Deloppgaven er slettet') }])} stil={[midt, { width: 48, height: 48 }]}><Ik n="mer" s={20} c={t.dim} /></Trykk>
            </View>
          ))}
          <View style={rad}><View style={[midt, { width: 56 }]}><Ik n="pluss" s={20} c={t.dim} /></View><Felt accessibilityLabel="Ny deloppgave" placeholder="Ny deloppgave" value={ny} maxLength={200} onChangeText={skriv} onSubmitEditing={leggDel} onBlur={leggDel} submitBehavior="submit" style={{ flex: 1, backgroundColor: 'transparent', paddingHorizontal: 0 }} /></View>
        </Kort>
        <Skille tekst="Notat" />
        <Lagrefelt accessibilityLabel="Notat" underveis placeholder="Skriv et notat" flate="kort" verdi={o.note} lagre={(note) => sett({ note })} multiline maxLength={GRENSE.notat} style={{ minHeight: 96, borderRadius: 24, textAlignVertical: 'top' }} />
        <Skille tekst="Lenke" />
        <Kort><View style={rad}><Lagrefelt accessibilityLabel="Lenke" placeholder="eksempel.no" autoCapitalize="none" autoCorrect={false} keyboardType="url" verdi={o.link ?? ''} maxLength={2000} lagre={(s) => { const x = renLenke(s); if (x === undefined) meldLenke('Skriv en nettadresse som begynner med http eller https.'); else { meldLenke(''); sett({ link: x }) } }} style={{ flex: 1, backgroundColor: 'transparent' }} />{o.link && <Trykk navn="Åpne lenken" go={() => { const x = renLenke(o.link!); if (x) void Linking.openURL(x).catch(() => h.toast('Fant ingen app som kan åpne lenken.')) }} stil={[midt, { width: 56, height: 56 }]}><Ik n="lenke" c={t.tone} /></Trykk>}</View></Kort>
        {!!lenkefeil && <T s={14} c={t.fare} stil={{ padding: 6 }} accessibilityLiveRegion="polite">{lenkefeil}</T>}
        {!o.kal && <>
          <Skille tekst="Vedlegg" antall={filer.length || undefined} />
          <Kort>
            {filer.map((x) => { const b = Vedlegg.bildekilde(x, h.c); return (
              <View key={x.id} style={[rad, { paddingLeft: 16, gap: 12 }]}>
                {b ? <Image source={b} accessibilityIgnoresInvertColors style={{ width: 44, height: 44, borderRadius: 10, backgroundColor: t.felt }} /> : <Ik n={x.mime === 'application/pdf' ? 'notat' : 'bilde'} />}
                <Trykk navn={'Åpne ' + x.name} go={() => void Vedlegg.aapne(x, h.c).catch((e) => h.toast(e instanceof Error ? e.message : 'Fikk ikke åpnet filen.'))} stil={{ flex: 1, minHeight: 60, justifyContent: 'center' }}><T h numberOfLines={1}>{x.name}</T><T s={14} c={x.feil ? t.fare : t.dim}>{x.feil ?? (x.venter ? (h.c ? 'Venter på nett' : 'Bare på telefonen') : x.size ? (x.size / 1048576).toFixed(1).replace('.', ',') + ' MB' : '')}</T></Trykk>
                <Trykk navn={'Fjern ' + x.name} go={() => h.gjor([{ kind: 'file', id: x.id, slett: true }], 'Vedlegget er fjernet')} stil={[midt, { width: 48, height: 48 }]}><Ik n="lukk" s={18} c={t.dim} /></Trykk>
              </View>
            ) })}
            <Linje ik="bilde" tekst="Legg ved bilde eller PDF" siste av={laster || !Vedlegg.stoettes} pil={false} bak={laster ? <ActivityIndicator color={t.tone} /> : <View />} go={() => void vedlegg()} />
          </Kort>
          <Skille tekst="Kommentarer" antall={kommentarer.length || undefined} />
          <Kort>
            {kommentarer.map((x) => (
              <View key={x.id} style={{ paddingLeft: 16, paddingVertical: 10 }}>
                <View style={rad}><T s={14} c={t.dim} stil={{ flex: 1 }}>{[x.mine !== false ? 'Du' : x.byName ?? 'Ukjent', naarTekst(x.created), x.edited && 'redigert'].filter(Boolean).join(' · ')}</T>{x.mine !== false && <Trykk navn="Valg for kommentaren" slipp={8} go={() => h.meny('Kommentar', [{ tekst: 'Rediger', ik: 'endre', go: () => { rett(x.id); skrivKom(x.text) } }, { tekst: 'Slett', ik: 'slett', fare: true, go: () => { h.gjor([{ kind: 'comment', id: x.id, slett: true }], 'Kommentaren er slettet') } }])} stil={[midt, { width: 44, height: 32 }]}><Ik n="mer" s={18} c={t.dim} /></Trykk>}</View>
                <T stil={{ paddingRight: 16 }} selectable>{x.text}</T>{!!x.feil && <T s={14} c={t.fare}>{x.feil}</T>}
              </View>
            ))}
            <View style={[rad, { paddingRight: 6 }]}><Felt accessibilityLabel={retter ? 'Rediger kommentar' : 'Ny kommentar'} placeholder="Skriv en kommentar" multiline value={kom} maxLength={GRENSE.kommentar} onChangeText={skrivKom} style={{ flex: 1, backgroundColor: 'transparent' }} />{!!kom.trim() && <Rk ik="hake" navn={retter ? 'Lagre kommentaren' : 'Legg til kommentaren'} art="gul" go={() => { h.gjor([retter ? { kind: 'comment', id: retter, set: { text: kom.trim() } } : { kind: 'comment', id: nyId(), ny: { task: id, text: kom.trim() } }]); skrivKom(''); rett('') }} />}</View>
          </Kort>
        </>}
        <View style={{ paddingVertical: 18, paddingHorizontal: 4, gap: 2 }}>
          {!!o.created && <T s={14} c={t.dim}>{'Laget ' + naarTekst(o.created)}</T>}{!!o.doneAt && <T s={14} c={t.dim}>{'Fullført ' + naarTekst(o.doneAt)}</T>}{o.kal && <T s={14} c={t.dim}>Følger Skjold Kalender. Bare tittel og tid deles.</T>}
        </View>
        <TekstKnapp ik="slett" tekst="Slett oppgaven" c={t.fare} go={slett} stil={{ alignSelf: 'flex-start' }} />
      </Side>
      <View style={[rad, { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 18, paddingTop: 10, paddingBottom: safe.bottom + 12, gap: 10, backgroundColor: t.bg }]}>
        {!o.done && <Trykk navn="Utsett" go={utsettMeny} stil={[midt, { width: 56, height: 56, borderRadius: 28, backgroundColor: t.kort }]}><Ik n="klokke" /></Trykk>}
        <Stor tekst={o.done ? 'Åpne igjen' : 'Fullfør'} art={o.done ? 'sterk' : 'gul'} stil={{ flex: 1 }} go={() => { h.fullfor(o); if (!o.done) h.tilbake() }} />
      </View>
    </View>
  )
}

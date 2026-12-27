// Innstillinger og sidene under: konto, varsler, Kalender, vaner og hjelp.
import Constants from 'expo-constants'
import React, { useEffect, useState } from 'react'
import { Linking, View } from 'react-native'
import { finn, innboks, nyId, sti, FELT, type Konflikt, type Slag } from '../modell'
import { VARSLER, markHabit, shift, monday, streak, varselNavn, type Habit } from '../plan'
import { Profile } from '../Profile'
import { harInnhold } from '../synk6'
import * as Varsler from '../varsler'
import { butikk } from '../lager'
import { feedback } from '../feedback'
import { fjernFerdige } from './Listeside'
import { OmGlimt } from './Glimt'
import { ListeVelger } from './Velgere'
import { Ark, NavnArk } from './Ark'
import { useH } from './kontekst'
import { Ik, Kort, Linje, Pille, Rk, Side, Skille, SkjoldLogo, Stor, T, Tomt, Topp, Trykk, midt, rad, useTema } from './sett'
import { PRIO, dagTekst, dato, flertall, kortDato, repNavn, tid, ukedagNavn } from './tid'

const versjon = () => 'Versjon ' + (Constants.expoConfig?.version ?? '')
const tittel = (s: string) => <T s={32} f accessibilityRole="header" stil={{ marginTop: 12, marginBottom: 14 }}>{s}</T>
export function Innstillinger() {
  const h = useH(), { valg, velg } = h, ferdig = h.oppgaver.filter((x) => x.done), navn = h.konto.identity?.name
  const std = finn(h.l, 'list', valg.liste) ?? innboks(h.l)
  return (
    <Side bunn={40}>
      <Topp tilbake={h.tilbake} />{tittel('Innstillinger')}
      <Kort>{h.c ? <Linje foran={<Profile identity={h.konto.identity} connection={h.c} size={44} />} tekst={navn ?? 'Skjold-konto'} under={h.synk.tekst + (h.synk.venter ? ' · ' + h.synk.venter + ' venter' : '')} siste go={() => h.gaa({ s: 'konto' })} /> : <Linje foran={<SkjoldLogo h={17} />} tekst="Logg inn med Skjold" under="Valgfritt. Få oppgavene på alle enhetene dine." siste go={() => h.loggInn()} />}</Kort>
      {h.l.konflikter.length > 0 && <Kort stil={{ marginTop: 14 }}><Linje ik="info" tekst="Endret på to steder" under={flertall(h.l.konflikter.length, 'endring å se på', 'endringer å se på')} siste go={() => h.gaa({ s: 'konto' })} /></Kort>}
      <Kort stil={{ marginTop: 14 }}><Linje ik="glimt" tekst="Glimt" verdi={h.glimt.status === 'paa' ? 'På' : h.glimt.status === 'sjekker' ? 'Sjekker …' : h.c ? 'Ikke tilgjengelig' : 'Om Glimt'} siste go={() => h.ark(<OmGlimt />)} /></Kort>
      <Skille tekst="Oppgaver" />
      <Kort>
        <Linje ik="inn" tekst="Standardliste" verdi={sti(h.l, std.id)} go={() => h.ark(<ListeVelger tittel="Standardliste" valgt={std.id} velg={(liste) => velg({ liste })} />)} />
        <Linje ik="bjelle" tekst="Varsler" verdi={valg.varsler ? 'På' : 'Av'} siste={!ferdig.length} go={() => h.gaa({ s: 'varsler' })} />
        {ferdig.length > 0 && <Linje ik="hake" tekst="Fjern alle fullførte" verdi={String(ferdig.length)} siste go={() => fjernFerdige(h, ferdig)} />}
      </Kort>
      <Skille tekst="Tilpasning" />
      <Kort>
        <Linje ik="sol" tekst="Utseende" verdi={{ system: 'System', lys: 'Lyst', mork: 'Mørkt' }[valg.utseende]} go={() => h.meny('Utseende', ([['system', 'Følg systemet'], ['lys', 'Lyst'], ['mork', 'Mørkt']] as const).map(([utseende, tekst]) => ({ tekst, paa: valg.utseende === utseende, go: () => velg({ utseende }) })))} />
        <Linje ik="haand" tekst="Sveip og hurtigvalg" under="Slett i begge retninger" go={() => h.ark(<OmSveip />)} />
        <Linje ik="bjelle" tekst="Følbar respons" siste bryter={valg.haptikk} go={() => velg({ haptikk: !valg.haptikk })} />
      </Kort>
      <Skille tekst="Koblinger" />
      <Kort><Linje ik="kal" tekst="Skjold Kalender" verdi={h.kalender.connection ? 'Tilkoblet' : h.kalender.finding || h.kalender.busy ? 'Kobler til …' : 'Ikke koblet til'} siste go={() => h.gaa({ s: 'kalender' })} /></Kort>
      <Skille tekst="Hjelp og informasjon" />
      <Kort><Linje ik="info" tekst="Hjelp" go={() => h.gaa({ s: 'hjelp' })} /><Linje ik="bok" tekst="Om Huske" verdi={versjon()} siste go={() => h.dialog({ tittel: 'Skjold Huske', tekst: versjon() + '. Oppgaver, lister og påminnelser. En del av Skjold Lab. Skriften er Hanken Grotesk (SIL Open Font License 1.1).', knapper: [{ tekst: 'Lukk' }] })} /></Kort>
      {h.c && <Stor tekst="Logg ut" art="fare" stil={{ marginTop: 28 }} go={h.loggUt} />}
    </Side>
  )
}
function OmSveip() {
  const t = useTema()
  return <Ark tittel="Sveip og hurtigvalg">{[['slett', 'Sveip litt til en av sidene', 'Da kommer Slett fram.'], ['slett', 'Sveip langt', 'Oppgaven slettes med en gang. Du kan angre i fem sekunder.'], ['haand', 'Hold på en oppgave', 'Fullfør, utsett, flytt eller kopier uten å åpne den.'], ['oye', 'Skjermleser', 'Slett, Fullfør og Flere valg ligger som handlinger på hver oppgave.']].map(([ik, a, b]) => <View key={a} style={[rad, { gap: 14, alignItems: 'flex-start' }]}><Ik n={ik} c={t.tone} /><View style={{ flex: 1 }}><T h>{a}</T><T c={t.dim}>{b}</T></View></View>)}</Ark>
}
export function Varselside() {
  const h = useH(), t = useTema(), { valg, velg } = h
  const [lov, sett] = useState<boolean | null>(null)
  useEffect(() => { void Varsler.harTillatelse().then(sett).catch(() => sett(false)) }, [valg.varsler])
  const be = async () => { const ok = await Varsler.beOmTillatelse().catch(() => false); sett(ok); if (!ok) h.dialog({ tittel: 'Varsler er slått av', tekst: 'Tillat varsler for Huske i telefonens innstillinger.', knapper: [{ tekst: 'Avbryt' }, { tekst: 'Åpne innstillinger', art: 'gul', go: () => void Linking.openSettings() }] }); return ok }
  return (
    <Side bunn={40}>
      <Topp tilbake={h.tilbake} tittel="Varsler" />
      <Kort stil={{ marginTop: 14 }}><Linje ik="bjelle" tekst="Varsler i Huske" siste={!valg.varsler} bryter={valg.varsler} go={() => { velg({ varsler: !valg.varsler }); if (!valg.varsler) void be() }} />{valg.varsler && <Linje ik="oye" tekst="Vis oppgaven i varselet" under="Av: Bare «Du har en påminnelse.»" siste bryter={valg.varselTekst} go={() => velg({ varselTekst: !valg.varselTekst })} />}</Kort>
      {valg.varsler && lov === false && <Kort stil={{ marginTop: 14 }}><Linje ik="info" tekst="Telefonen tillater ikke varsler" under="Trykk for å slå dem på" siste go={() => void be()} /></Kort>}
      {valg.varsler ? <>
        <Skille tekst="Tidspunkt" />
        <Kort>
          <Linje ik="klokke" tekst="Vanlig varsel" verdi={varselNavn(valg.varsel)} go={() => h.meny('Vanlig varsel', VARSLER.map(([k, tekst]) => ({ tekst, paa: valg.varsel === k, go: () => velg({ varsel: k }) })))} />
          <Linje ik="sol" tekst="Oppgaver uten klokkeslett" verdi={tid(valg.heldag)} siste go={() => h.meny('Oppgaver uten klokkeslett', ['06:00', '07:00', '08:00', '09:00', '10:00', '12:00', '16:00', '18:00', '20:00'].map((x) => ({ tekst: tid(x), paa: valg.heldag === x, go: () => velg({ heldag: x }) })))} />
        </Kort>
        <T s={14} c={t.dim} stil={{ padding: 6 }}>Du kan fullføre eller utsette rett fra varselet. Det vanlige varselet gjelder nye oppgaver.</T>
        <Stor tekst="Vis et prøvevarsel" art="sterk" stil={{ marginTop: 10 }} go={() => void be().then((ok) => (ok ? Varsler.prove() : undefined)).catch(() => h.toast('Kunne ikke vise varselet.'))} />
      </> : <T c={t.dim} stil={{ padding: 6 }}>Du får ingen påminnelser før varsler er slått på igjen.</T>}
    </Side>
  )
}
const FELTNAVN: Record<string, string> = { title: 'Tittel', note: 'Notat', list: 'Liste', section: 'Seksjon', due: 'Dato', time: 'Klokkeslett', rep: 'Gjenta', alarm: 'Varsel', prio: 'Prioritet', flag: 'Flagg', tags: 'Etiketter', subs: 'Deloppgaver', link: 'Lenke', done: 'Fullført', name: 'Navn', icon: 'Ikon', color: 'Farge', folder: 'Mappe', sections: 'Seksjoner', rules: 'Regler', text: 'Tekst', pos: 'Rekkefølge' }
export function Konto() {
  const h = useH(), t = useTema(), { l } = h
  const [gjest, hent] = useState(0)
  const harGjest = React.useMemo(() => harInnhold(butikk.gjest()), [gjest, l.eier])
  const vis = (felt: string, v: unknown): string => v == null || v === '' ? 'ingen' : felt === 'due' ? dato(String(v)) : felt === 'time' ? tid(String(v)) : felt === 'list' ? sti(l, String(v)) : felt === 'folder' ? finn(l, 'folder', String(v))?.name ?? 'ukjent' : felt === 'prio' ? PRIO[Number(v)] : felt === 'rep' ? repNavn(v as never) : felt === 'alarm' ? varselNavn(Number(v)) : typeof v === 'boolean' ? (v ? 'ja' : 'nei') : Array.isArray(v) ? v.map((x) => (typeof x === 'string' ? '#' + x : x?.n)).join(', ') || 'ingen' : typeof v === 'object' ? 'endret' : String(v)
  const kort = (k: Konflikt) => (
    <Kort key={k.kind + k.id} stil={{ marginBottom: 10, padding: 16 }}>
      <T s={17} h>{k.navn || 'Uten navn'}</T>
      <T s={15} c={t.dim}>{k.art === 'felt' ? 'Endret på to enheter samtidig.' : k.art === 'sletting' ? 'Du slettet denne, men den er endret på en annen enhet.' : 'Slettet på en annen enhet mens du endret den.'}</T>
      {k.felt && Object.entries(k.felt).filter(([f]) => FELT[k.kind as Slag].includes(f)).map(([f, x]) => <View key={f} style={{ marginTop: 8 }}><T s={14} h>{FELTNAVN[f] ?? f}</T><T s={15}>{'Din: ' + vis(f, x.mine)}</T><T s={15}>{'Den andre: ' + vis(f, x.theirs)}</T></View>)}
      <View style={[rad, { flexWrap: 'wrap', gap: 8, marginTop: 12 }]}><Pille tekst={k.art === 'sletting' ? 'Slett likevel' : k.art === 'borte' ? 'Legg tilbake min' : 'Bruk min'} paa go={() => h.synk.loes(k, true)} /><Pille tekst={k.art === 'borte' ? 'La den være slettet' : 'Behold den andre'} go={() => h.synk.loes(k, false)} /></View>
    </Kort>
  )
  return (
    <Side bunn={40}>
      <Topp tilbake={h.tilbake} />
      <View style={[midt, { gap: 6, paddingVertical: 14 }]}><Profile identity={h.konto.identity} connection={h.c} size={92} /><T s={24} f stil={{ textAlign: 'center' }}>{h.konto.identity?.name ?? 'Skjold-konto'}</T><T c={t.dim}>{h.c?.origin.replace(/^https?:\/\//, '') ?? 'Ikke logget inn'}</T></View>
      {l.konflikter.length > 0 && <><Skille tekst="Endret på to steder" />{l.konflikter.map(kort)}</>}
      <Kort>
        <Linje ik="synk" tekst={h.synk.status === 'logg_inn' ? 'Logg inn på nytt' : 'Synkroniser nå'} under={h.synk.tekst + (h.synk.sist ? ' · kl. ' + tid(new Date(h.synk.sist).toTimeString().slice(0, 5)) : '')} go={h.synk.status === 'logg_inn' ? () => h.loggInn() : h.synk.igjen} pil={false} siste={!harGjest && !h.synk.venter} />
        {h.synk.venter > 0 && <Linje ik="klokke" tekst={flertall(h.synk.venter, 'endring venter', 'endringer venter')} under="Lagret på telefonen, og sendes når serveren svarer" siste={!harGjest} />}
        {harGjest && <Linje ik="flytt" tekst="Ta med oppgaver laget uten konto" siste go={() => h.dialog({ tittel: 'Ta med oppgavene?', tekst: 'Oppgavene og listene du laget uten konto, legges til i kontoen din.', knapper: [{ tekst: 'Avbryt' }, { tekst: 'Ta med', art: 'gul', go: () => { h.toast(butikk.taMedGjest() ? 'Oppgavene er lagt til' : 'Kunne ikke lagre. Ingenting er endret.'); hent(gjest + 1); h.synk.igjen() } }] })} />}
      </Kort>
      {!!l.gammel && <T s={14} c={t.dim} stil={{ padding: 8 }}>Serveren har en eldre Huske. Mapper, etiketter, deloppgaver, kommentarer og vedlegg blir på telefonen til den er oppdatert.</T>}
      {!!h.konto.status && <T s={14} c={t.dim} stil={{ padding: 8 }}>{h.konto.status}</T>}
    </Side>
  )
}
export function Kalenderside() {
  const h = useH(), t = useTema(), k = h.kalender, b = h.bro, { idag } = h
  const [dag, velg] = useState(idag), uke = Array.from({ length: 7 }, (_, i) => shift(monday(dag), i))
  const avtaler = k.events(dag).sort((a, b) => a.start.localeCompare(b.start))
  const synk = () => {
    if (!b.owner) return
    if (b.enabled) return h.synk.sett({ syncing: undefined })
    h.dialog({ tittel: 'Slå på toveissynk?', tekst: 'Nye oppgaver med dato og klokkeslett, og private enkeltavtaler i Kalender, følger hverandre. Endringer og sletting gjelder begge steder. Notater og lister deles ikke.', knapper: [{ tekst: 'Avbryt' }, { tekst: 'Slå på', art: 'gul', go: () => h.synk.sett({ syncing: b.owner }) }] })
  }
  return (
    <Side bunn={40}>
      <Topp tilbake={h.tilbake} />{tittel('Skjold Kalender')}
      {!k.connection ? <><T c={t.dim} stil={{ marginBottom: 16 }}>Se avtalene fra Skjold Kalender sammen med oppgavene. Det er valgfritt.</T>{!!k.status && <T c={t.dim} stil={{ marginBottom: 12 }}>{k.status}</T>}<Stor tekst={k.finding || k.busy ? 'Kobler til …' : 'Koble til Kalender'} av={k.finding || k.busy} go={() => { h.synk.sett({ kalenderAv: undefined }); h.loggInn('kalender') }} /></> : <>
        <Kort>
          <Linje ik="synk" tekst="Automatisk toveissynk" under={b.enabled ? (b.status || 'Klargjør …') + (b.pending ? ' · ' + b.pending + ' venter' : '') : 'Private enkeltavtaler med klokkeslett'} bryter={b.enabled} go={synk} />
          <Linje ik="gjenta" tekst="Oppdater" under={k.loadError || k.origin?.replace(/^https?:\/\//, '')} pil={false} siste go={() => { k.retry(); b.retry() }} />
        </Kort>
        {b.blocked && <T c={t.fare} stil={{ padding: 8 }}>Mange avtaler er borte samtidig. Synken er stoppet til du har kontrollert Kalender.</T>}
        {b.conflicts > 0 && <T s={14} c={t.dim} stil={{ padding: 8 }}>{flertall(b.conflicts, 'kopi', 'kopier') + ' ble beholdt fordi avtalen var endret begge steder.'}</T>}
        {!!b.background && <T s={14} c={t.dim} stil={{ padding: 8 }}>{b.background}</T>}
        <View style={[rad, { marginTop: 18 }]}><T s={17} h stil={{ flex: 1 }}>{ukedagNavn(dag) + ' ' + kortDato(dag)}</T><Rk ik="til" navn="Forrige uke" go={() => velg(shift(dag, -7))} /><View style={{ width: 8 }} /><Rk ik="fram" navn="Neste uke" go={() => velg(shift(dag, 7))} /></View>
        <View style={[rad, { marginVertical: 10 }]}>{uke.map((d) => <Trykk key={d} navn={ukedagNavn(d) + ' ' + dato(d)} valgt={d === dag} go={() => velg(d)} stil={[midt, { flex: 1, minHeight: 60, borderRadius: 20, backgroundColor: d === dag ? t.sterk : 'transparent' }]}><T s={13} c={d === dag ? t.paaSterk : t.dim}>{ukedagNavn(d).slice(0, 2).toLowerCase()}</T><T h c={d === dag ? t.paaSterk : d === idag ? t.tone : t.ink}>{Number(d.slice(8))}</T></Trykk>)}</View>
        {avtaler.length ? <Kort>{avtaler.map((e, i) => <Linje key={e.id + i} ik="kal" tekst={e.title} under={e.allDay ? 'Hele dagen' : tid(new Date(e.start).toTimeString().slice(0, 5)) + '–' + tid(new Date(e.end).toTimeString().slice(0, 5))} siste={i === avtaler.length - 1} />)}</Kort> : <T c={t.dim} stil={{ padding: 8 }}>{k.loadError || 'Ingen avtaler ' + dagTekst(dag, idag).toLowerCase() + '.'}</T>}
        <Stor tekst="Koble fra Kalender" art="kort" stil={{ marginTop: 24 }} go={() => h.dialog({ tittel: 'Koble fra Kalender?', tekst: 'Avtalene blir i Kalender. Oppgaver som følger avtaler, skjules til du kobler til igjen.', knapper: [{ tekst: 'Avbryt' }, { tekst: 'Koble fra', art: 'fare', go: () => { h.synk.sett({ kalenderAv: true }); void k.logout() } }] })} />
      </>}
    </Side>
  )
}
export function Vaner() {
  const h = useH(), t = useTema(), { idag } = h, vaner = h.l.vaner, [dag, velg] = useState(idag)
  const uke = Array.from({ length: 7 }, (_, i) => shift(monday(dag), i)), sett = (x: Habit[]) => h.synk.sett({ vaner: x })
  const ny = () => h.ark(<NavnArk tittel="Ny vane" hint="Les i ti minutter" maks={100} lagre={(title) => { sett([...vaner, { id: nyId(), title, start: idag, dates: [] }]) }} />)
  return (
    <Side bunn={40}>
      <Topp tilbake={h.tilbake}><Rk ik="pluss" navn="Ny vane" art="gul" go={ny} /></Topp>{tittel('Vaner')}
      {vaner.length > 0 && <View style={[rad, { marginBottom: 12, gap: 8 }]}><T s={17} h stil={{ flex: 1 }}>{kortDato(uke[0]) + ' – ' + kortDato(uke[6])}</T><Rk ik="til" navn="Forrige uke" go={() => velg(shift(dag, -7))} /><Rk ik="fram" navn="Neste uke" av={uke[6] >= idag} go={() => velg(shift(dag, 7))} /></View>}
      {!vaner.length && <Tomt ik="gjenta" tittel="Hva vil du gjøre hver dag?" tekst="Kryss av etter hvert. Historikken blir på denne telefonen."><Stor tekst="Lag en vane" stil={{ marginTop: 10 }} go={ny} /></Tomt>}
      {vaner.map((x) => { const n = streak(x, idag); return (
        <Kort key={x.id} stil={{ marginBottom: 12, paddingBottom: 12 }}>
          <Linje tekst={x.title} under={uke.filter((d) => x.dates.includes(d)).length + ' av 7 denne uka · ' + flertall(n, 'dag', 'dager') + ' på rad'} siste bak={<Ik n="mer" s={20} c={t.dim} />} go={() => h.meny(x.title, [{ tekst: 'Gi nytt navn', ik: 'endre', go: () => h.ark(<NavnArk tittel="Gi nytt navn" hint="Navn på vanen" maks={100} start={x.title} lagre={(title) => sett(vaner.map((y) => (y.id === x.id ? { ...y, title } : y)))} />) }, { tekst: 'Slett vanen', ik: 'slett', fare: true, go: () => h.dialog({ tittel: 'Slette «' + x.title + '»?', tekst: 'Hele historikken slettes også.', knapper: [{ tekst: 'Avbryt' }, { tekst: 'Slett', art: 'fare', go: () => sett(vaner.filter((y) => y.id !== x.id)) }] }) }])} />
          <View style={[rad, { paddingHorizontal: 8 }]}>{uke.map((d) => { const paa = x.dates.includes(d), av = d < x.start || d > idag; return <Trykk key={d} rolle="checkbox" hake={paa} av={av} haptikk={false} navn={x.title + ', ' + ukedagNavn(d) + ' ' + dato(d)} go={() => { feedback(paa ? 'choice' : 'complete'); sett(vaner.map((y) => (y.id === x.id ? markHabit(y, d, idag) : y))) }} stil={[midt, { flex: 1, minHeight: 64, gap: 4 }]}><T s={13} c={d === idag ? t.tone : t.dim} maxFontSizeMultiplier={1.3}>{ukedagNavn(d).slice(0, 2).toLowerCase()}</T><View style={[midt, { width: 34, height: 34, borderRadius: 17, borderWidth: paa ? 0 : 1.5, borderColor: t.dim, backgroundColor: paa ? t.hak : 'transparent' }]}>{paa ? <Ik n="hake" s={18} c="#FFFFFF" v={2.4} /> : <T s={13} maxFontSizeMultiplier={1.2}>{Number(d.slice(8))}</T>}</View></Trykk> })}</View>
        </Kort>) })}
    </Side>
  )
}
export function Hjelp() {
  const h = useH(), t = useTema()
  return (
    <Side bunn={40}>
      <Topp tilbake={h.tilbake} />{tittel('Hjelp')}
      {[['Skriv som du snakker', '«Ring legen fredag kl 9» får dato og tid. «Hver mandag» gjentar oppgaven. «Haster» eller «viktig» gir høy prioritet, «#jobb» gir etikett, og «i Hjem» velger liste.'], ['Behold ordet som tekst', 'Trykk på markeringen i teksten. Da brukes ordet bare i tittelen.'], ['Mapper', 'Samle lister som hører sammen. Fjerner du en mappe, blir listene liggende under Mine lister.'], ['Uten nett', 'Alt lagres på telefonen først. Endringene sendes når serveren svarer.'], ['Varsler', 'Varslene ligger på telefonen og virker uten nett. Huske setter opp de neste 60. Strømsparing på telefonen kan forsinke dem.']].map(([a, b]) => <Kort key={a} stil={{ padding: 16, marginBottom: 10, gap: 4 }}><T s={17} h>{a}</T><T c={t.dim}>{b}</T></Kort>)}
    </Side>
  )
}

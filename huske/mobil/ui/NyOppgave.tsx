// Hurtigregistrering. Teksten tolkes mens brukeren skriver. Alt brukeren velger selv, vinner over teksten.
import React, { useMemo, useRef, useState } from 'react'
import { BackHandler, Text, View } from 'react-native'
import { pluss } from '../felles/tolk.js'
import { avvis, biter, erTomt, lagreUtkast, les, skriv, tomtUtkast, velgDato, type Utkast } from '../hurtig'
import { finn, sti } from '../modell'
import { VARSLER, varselNavn } from '../plan'
import { Ark, FeltAuto } from './Ark'
import { GlimtArk } from './Glimt'
import { DatoArk, ListeVelger } from './Velgere'
import { useH } from './kontekst'
import { FONT, Felt, Kort, Linje, Pille, Piller, Stor, T, TekstKnapp, rad, useTema, web } from './sett'
import { PRIO, dagTekst, kortDato, nesteDag, repNavn, tid, ukedagNavn } from './tid'

export function NyOppgave({ start }: { start?: Partial<Utkast> }) {
  const h = useH(), t = useTema(), { idag } = h
  const naa = { idag, minutt: h.minutt }
  const [u, sett] = useState<Utkast>(() => tomtUtkast(start)), [mer, vis] = useState(false)
  const r = useMemo(() => les(h.l, u, naa), [h.l, u, idag, h.minutt])
  // Standardlisten gjelder bare når verken teksten eller brukeren har valgt en annen.
  const standard = u.liste === undefined && !r.liste && finn(h.l, 'list', h.valg.liste) ? h.valg.liste : undefined
  const liste = standard ?? r.listeId
  const trykket = useRef(0)
  const tomt = !u.tekst.trim()
  const endre = (x: Partial<Utkast>) => sett((v) => ({ ...v, ...x }))
  function lagre() {
    const x = lagreUtkast(h.l, standard ? { ...u, liste } : u, naa, h.valg.varsel)
    if (x) { h.lukk(); h.gjor([x.endring], 'Lagt til i ' + sti(h.l, liste)) }
  }
  const lukk = () => (erTomt(u) ? h.lukk() : h.dialog({ tittel: 'Forkaste oppgaven?', tekst: 'Du har skrevet noe som ikke er lagret.', knapper: [{ tekst: 'Fortsett' }, { tekst: 'Forkast', art: 'fare', go: h.lukk }] }))
  React.useEffect(() => {
    const x = BackHandler.addEventListener('hardwareBackPress', () => { if (h.dialogApen() || h.oeverst() !== 'ny') return false; lukk(); return true })
    return () => x.remove()
  })
  const d = r.valgtDag
  const datoTekst = d ? (d === idag || d === pluss(idag, 1) ? dagTekst(d, idag) : ukedagNavn(d) + ' ' + kortDato(d)) + (r.tid ? ' · ' + tid(r.tid) : '') : 'Uten dato'
  const alarm = u.alarm !== undefined ? u.alarm : h.valg.varsel
  const dager: [string, string][] = [['I dag', idag], ['I morgen', pluss(idag, 1)], ['Lørdag', nesteDag(idag, 'Lørdag')], ['Mandag', nesteDag(idag, 'Mandag')]]
  const skrift = { fontFamily: FONT.f, fontSize: 21, lineHeight: 29, letterSpacing: -0.2, includeFontPadding: false } as const
  return (
    <Ark tittel="Ny oppgave" lukk={lukk} ferdig={{ navn: 'Legg til oppgaven', go: lagre, av: tomt }} bunn={<Stor tekst="Legg til" go={lagre} av={tomt} />}>
      <View>
        {/* Markeringene ligger bak feltet. Feltet har bare ren tekst, så tastaturets forslag, retting og emoji virker som vanlig. */}
        <Text accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" maxFontSizeMultiplier={1.8} textBreakStrategy="simple" style={[skrift, { position: 'absolute', left: 0, right: 0, top: 0, paddingVertical: 10, paddingHorizontal: 4, color: 'transparent' }]}>
          {biter(u.tekst, r.spenn).map((b, i) => <Text key={i} testID={b.slag ? 'spenn' : undefined} style={b.slag ? { backgroundColor: t.lys ? '#C9D2FF' : '#39457F', color: 'transparent' } : null}>{b.tekst}</Text>)}
        </Text>
        <FeltAuto
          testID="ny-tekst" accessibilityLabel="Hva skal du huske?" placeholder="Hva skal du huske?" value={u.tekst} multiline scrollEnabled={false} maxLength={400} textBreakStrategy="simple" submitBehavior="submit" returnKeyType="done" onSubmitEditing={() => !tomt && lagre()}
          onChangeText={(s) => { trykket.current = 0; sett((v) => skriv(v, s.replace(/\n/g, ' '))) }} onPressIn={() => { trykket.current = Date.now() }}
          // På nett finnes ikke onPressIn for tekstfelt.
          onTouchStart={web ? () => { trykket.current = Date.now() } : undefined}
          onSelectionChange={(e) => {
            const { start: a, end } = e.nativeEvent.selection
            // Bare et trykk på markeringen, ikke skriving eller merking av tekst.
            if (a !== end || Date.now() - trykket.current > 450) return
            const s = r.spenn.find((x) => a > x.fra && a < x.til)
            if (s) { trykket.current = 0; sett(avvis(u, s.fra, s.til)) }
          }}
          accessibilityActions={r.spenn.map((s, i) => ({ name: 'vekk' + i, label: 'Behold «' + u.tekst.slice(s.fra, s.til) + '» som tekst' }))}
          onAccessibilityAction={(e) => { const s = r.spenn[Number(e.nativeEvent.actionName.replace('vekk', ''))]; if (s) sett(avvis(u, s.fra, s.til)) }}
          style={[skrift, web ? ({ outlineWidth: 0 } as object) : null, { position: 'relative', zIndex: 1, backgroundColor: 'transparent', paddingVertical: 10, paddingHorizontal: 4, minHeight: 49, borderRadius: 8, textAlignVertical: 'top' }]}
        />
      </View>
      <View style={[rad, { flexWrap: 'wrap', gap: 8 }]}>
        <Pille ik={finn(h.l, 'list', liste)?.icon ?? 'inn'} tekst={sti(h.l, liste)} navn={'Liste: ' + sti(h.l, liste)} go={() => h.ark(<ListeVelger valgt={liste} velg={(id) => endre({ liste: id, seksjon: null })} />)} />
        <Pille ik="kal" merket={!!d} tekst={datoTekst} navn={'Dato: ' + datoTekst} go={() => h.ark(<DatoArk start={{ dag: d, tid: r.tid, rep: r.rep, alarm }} lagre={(n) => endre({ dag: n.dag, tid: n.tid, ...(n.rep !== r.rep ? { rep: n.rep } : {}), ...(n.alarm !== alarm ? { alarm: n.alarm } : {}) })} />)} />
        {r.rep !== 'none' && <Pille ik="gjenta" merket tekst={repNavn(r.rep)} navn={'Fjern gjentakelse, ' + repNavn(r.rep)} go={() => endre({ rep: 'none' })} />}
        {r.prio > 0 && <Pille ik="pri" merket tekst={PRIO[r.prio]} navn={'Fjern prioritet, ' + PRIO[r.prio]} go={() => endre({ prio: 0 })} />}
        {r.spenn.filter((s) => s.slag === 'etikett').map((s) => <Pille key={s.fra} ik="merke" merket tekst={u.tekst.slice(s.fra, s.til)} navn={'Fjern etikett ' + u.tekst.slice(s.fra, s.til)} go={() => sett(avvis(u, s.fra, s.til))} />)}
      </View>
      {r.valg.length > 1 && u.dag === undefined && <View testID="datovalg" style={{ gap: 8 }}><T s={15} h accessibilityLiveRegion="polite">Hvilken dato gjelder?</T><View style={[rad, { flexWrap: 'wrap', gap: 8 }]}>{r.valg.map((v, i) => <Pille key={v.fra} tekst={ukedagNavn(v.dag) + ' ' + kortDato(v.dag)} go={() => sett(velgDato(u, r, i))} />)}</View></View>}
      {r.spenn.length > 0 && <T s={14} c={t.dim}>Trykk på markeringen for å beholde teksten.</T>}
      <Piller>{dager.map(([navn, x]) => <Pille key={navn} tekst={navn} paa={d === x} go={() => endre({ dag: d === x && u.dag === x ? undefined : x })} />)}</Piller>
      <View style={[rad, { flexWrap: 'wrap', columnGap: 18 }]}>
        <TekstKnapp ik={mer ? 'ned' : 'fram'} c={t.tone} tekst={mer ? 'Færre valg' : 'Flere valg'} go={() => vis(!mer)} />
        {h.glimt.status === 'paa' && <TekstKnapp ik="glimt" c={t.tone} tekst="Spør Glimt" av={tomt} go={() => h.ark(<GlimtArk handling="tolk" tekst={u.tekst} etter={() => h.lukk()} />)} />}
      </View>
      {mer && <>
        <Felt accessibilityLabel="Notat" placeholder="Notat" multiline value={u.notat ?? ''} maxLength={2000} onChangeText={(notat) => endre({ notat })} flate="kort" style={{ minHeight: 84, textAlignVertical: 'top' }} />
        <Kort>
          <Linje ik="bjelle" tekst="Varsel" verdi={varselNavn(alarm)} go={() => h.meny('Varsel', VARSLER.map(([k, navn]) => ({ tekst: navn, paa: alarm === k, go: () => endre({ alarm: k }) })))} />
          <Linje ik="pri" tekst="Prioritet" verdi={PRIO[r.prio]} go={() => h.meny('Prioritet', PRIO.map((navn, i) => ({ tekst: navn, paa: r.prio === i, go: () => endre({ prio: i }) })))} />
          <Linje ik="flagg" tekst="Flagg" siste bryter={!!u.flagg} go={() => endre({ flagg: !u.flagg })} />
        </Kort>
      </>}
    </Ark>
  )
}

import { useFarger } from '../tema';
import { useEffect, useRef, useState } from 'react';
import { TextInput, View } from 'react-native';
import { Button, Chip, T } from '../components/ui';
import { useQuery } from '../hooks';
import { enhet } from './enheter';
import { lesFiltre, sammeOppsett, type Metode, type Resultat } from './maaling';
import { kanMaale, maal, velgFil } from './romopptak';
import { Seksjon, useSkjoldStil } from './ui';

const valg = { test: 'Testlyd', rom: 'Rom', plass: 'Lytteplass', gated: 'Høyttaler' };
type Valg = keyof typeof valg;
const ny = () => Date.now().toString(36) + Math.random().toString(36).slice(2);

export async function brukPlass(vert: string, r: Resultat) {
  if (r.warning || !sammeOppsett(r, await enhet.hent(vert, '/api/placement'))) {
    throw Error('Målingen eller oppsettet er endret. Mål på nytt.');
  }
  const svar = await enhet.send(vert, '/api/placement/apply', {}, 30000) as { remote: { ok: boolean }[] };
  return svar.remote.some(s => !s.ok) ? 'Lagret lokalt. Sjekk tilkoblingen til de andre høyttalerne.' : 'Plasseringen er lagret.';
}

export function Rommaaling({ vert, lagret }: { vert: string; lagret: () => void }) {
  const skjoldStil = useSkjoldStil();
  const colors = useFarger();
  const [valgId, velg] = useState<Valg>('test');
  const [r, resultat] = useState<Resultat>();
  const [tekst, meld] = useState('');
  const [venter, vent] = useState(false);
  const [merke, settMerke] = useState('');
  const [modell, settModell] = useState('');
  const kontroll = useRef<AbortController | null>(null);
  const session = useRef(ny());
  const profil = valgId === 'gated';
  const mic = useQuery(async () => await enhet.hent(vert, '/api/speakers') as { mic: string; calibration: boolean }, [vert], profil);
  useEffect(() => () => kontroll.current?.abort(), []);
  function nullstill() {
    session.current = ny();
    resultat(undefined);
    meld('');
  }
  async function kjor(fn: (signal: AbortSignal) => Promise<void>) {
    if (kontroll.current) return;
    const c = new AbortController();
    kontroll.current = c;
    vent(true); meld('');
    try { await fn(c.signal); }
    catch (e) { meld(c.signal.aborted ? 'Opptaket ble avbrutt. Testlyden kan spille ferdig.' : (e as Error).message); }
    finally { kontroll.current = null; vent(false); }
  }
  function spill(m: Metode) {
    void kjor(async signal => {
      resultat(undefined);
      meld('Gjør klar mikrofonen …');
      try {
        const svar = await maal(vert, m, session.current, signal, meld);
        if (signal.aborted) throw Error();
        if (svar.clipped || svar.point?.clipped) throw Error('For høy lyd. Senk volumet og mål på nytt.');
        if (profil && (svar.point?.valid?.length !== 2 || !(Number(svar.point.snr) >= 15))) throw Error('Uklart signal. Sjekk mikrofonen og mål på nytt.');
        if (svar.warning) throw Error(svar.warning);
        resultat(svar); meld('');
      } catch (e) { session.current = ny(); throw e; }
    });
  }
  function lagre() {
    if (!r) return;
    void kjor(async () => {
      let svar = 'Lagret på enheten.';
      if (valgId === 'plass') svar = await brukPlass(vert, r);
      else if (profil) await enhet.send(vert, '/api/speakers/save', {
        session: session.current, brand: merke.trim(), model: modell.trim(), apply: true, share: false,
      });
      else await enhet.send(vert, '/api/plugins/roomeq', { enabled: true, filters: r.filters, measured: new Date().toISOString() });
      nullstill(); meld(svar); lagret();
    });
  }
  return <Seksjon tittel="Måling og testlyd">
    {kanMaale && <View style={skjoldStil.rad}>
      {(Object.keys(valg) as Valg[]).map(k => <Chip key={k} label={valg[k]} active={k === valgId}
        onPress={() => { if (!venter && k !== valgId) { nullstill(); velg(k); } }} />)}
    </View>}
    <T size={14} color={colors.textDim}>Sett musikken på pause og start med lavt volum.</T>
    {valgId === 'test' ? <>
      {(['L','R','stereo'] as const).map(k => <Button key={k} variant="secondary" disabled={venter}
        title={k === 'L' ? 'Venstre kanal' : k === 'R' ? 'Høyre kanal' : 'Rosa støy · venstre, midten, høyre'}
        onPress={() => void kjor(async () => {
          meld('Spiller testlyd …');
          if (k === 'stereo') {
            await enhet.send(vert, '/api/xtc/test', {}, 12000);
            await new Promise(resolve => setTimeout(resolve, 6000));
          }
          else await enhet.send(vert, '/api/test', { channel: k }, 12000);
          meld('');
        })} />)}
    </> : <>
      <T size={14}>{profil ? 'Spill én høyttaler om gangen. Hold mobilen én meter foran diskanten. Mål gjerne fra flere vinkler. For nærfelt holder du mikrofonen 1–2 cm fra basselementet.' :
        valgId === 'plass' ? 'Lagre høyttaleroppsettet først. Hold mobilen ved øret på lytteplassen mens høyttalerne spiller etter tur.' :
        'Hold mobilen i ørehøyde på lytteplassen. Gjenta på flere steder rundt plassen for et gjennomsnitt.'}</T>
      {profil && <>
        <T>Mikrofonprofil på enheten</T>
        <View style={skjoldStil.rad}>{Object.entries({ iphone:'iPhone', android:'Android', flat:'Flat', ...(mic.data?.calibration ? { file:'Fil' } : {}) }).map(([id, label]) =>
          <Chip key={id} active={mic.data?.mic === id} label={label} onPress={() => void kjor(async () => {
            await enhet.send(vert, '/api/speakers', { mic:id }); nullstill(); mic.reload();
          })} />)}</View>
        <T size={13}>En kalibreringsfil (.txt, .cal eller .frd) erstatter mikrofonkalibreringen på enheten med én gang.</T>
        <Button title="Last opp kalibreringsfil" variant="secondary" disabled={venter} onPress={() => void kjor(async () => {
          const s = await velgFil(vert, false);
          if (s) { nullstill(); meld(s); mic.reload(); }
        })} />
      </>}
      <T size={14} color={colors.textDim}>Når du måler, spiller høyttalerne testlyd. Mobilen sender et kort mikrofonopptak til denne Skjold-enheten for analyse.</T>
      <Button title={r ? 'Mål igjen' : 'Start måling'} disabled={venter} onPress={() => spill(valgId)} />
      {profil && <Button title="Mål nærfelt" variant="secondary" disabled={venter} onPress={() => spill('near')} />}
      {valgId === 'rom' && <Button title="Hent romfiltre fra JSON" variant="secondary" disabled={venter} onPress={() => void kjor(async () => {
        const fil = await velgFil(vert, true);
        if (fil !== undefined) { const filters = lesFiltre(fil); nullstill(); resultat({ filters }); }
      })} />}
      {r && <>
        {r.filters && <T>{r.points ? r.points + ' målepunkter' : 'Importerte filtre'}{'\n'}{r.filters.map(f => f.f + ' Hz · ' + f.g + ' dB · Q ' + f.q).join('\n') || 'Ingen korreksjon nødvendig.'}</T>}
        {r.align && <T>{r.align.map((a,i) => (r.speakers?.[i]?.name || 'Kanal ' + (i+1)) + ' · ' + a.delay_ms + ' ms · ' + a.gain_db + ' dB').join('\n')}
          {r.offset_cm != null ? '\nLytteplass · ' + Math.abs(Math.round(r.offset_cm)) + ' cm ' + (r.offset_cm > 0 ? 'mot venstre' : 'mot høyre') : ''}
          {'\nEndringen gjelder alle høyttalerne i oppsettet.'}</T>}
        {profil && <>
          <T>{r.gated} målinger{r.near ? ' og nærfelt' : ''} · Signal/støy {r.point?.snr} dB. Profilen lagres lokalt uten deling.</T>
          <TextInput accessibilityLabel="Merke" placeholder="Merke" placeholderTextColor={colors.textDim} style={skjoldStil.input} value={merke} onChangeText={settMerke} />
          <TextInput accessibilityLabel="Modell" placeholder="Modell" placeholderTextColor={colors.textDim} style={skjoldStil.input} value={modell} onChangeText={settModell} />
        </>}
        <Button title="Lagre og bruk" disabled={venter || !(profil ? r.gated && merke.trim() && modell.trim() : r.filters?.length || r.align?.length)} onPress={lagre} />
        <Button variant="ghost" title="Forkast resultat" disabled={venter} onPress={nullstill} />
      </>}
    </>}
    {!!tekst && <T size={14}>{tekst}</T>}
    {venter && valgId !== 'test' && !!tekst && <Button variant="ghost" title="Avbryt måling" onPress={() => kontroll.current?.abort()} />}
  </Seksjon>;
}

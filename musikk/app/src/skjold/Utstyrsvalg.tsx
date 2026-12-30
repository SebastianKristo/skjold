import { useFarger } from '../tema';
import { Installerte } from './Installerte';
import { useState } from 'react';
import { Linking, TextInput, Switch, View } from 'react-native';
import { Button, Chip, T } from '../components/ui';
import { useQuery } from '../hooks';
import { toast } from '../toast';
import { enhet, enhetsliste } from './enheter';
import { enhetUrl, normVert } from './logikk';
import { Linje, Seksjon, useSkjoldStil } from './ui';
import { brukPlass } from './Rommaaling';
import type { Resultat } from './maaling';
import { felt, kanaler, oppsett, overlapper, roller, tillegg, type Format, type Kanal } from './utstyr';

export function Utstyrsvalg({ vert, versjon }: { vert: string; versjon: number }) {
  const skjoldStil = useSkjoldStil();
  const colors = useFarger();
  const [vis, settVis] = useState(false);
  const [venter, vent] = useState(false);
  const q = useQuery(async () => tillegg(await enhet.hent(vert, '/api/plugins')), [vert, vis, versjon], vis);
  const rom = q.data?.find(p => p.id === 'xtc');
  async function lagre(id: string, felt: Record<string, unknown>) {
    if (venter || q.loading) return;
    vent(true);
    try {
      await enhet.send(vert, '/api/plugins/' + id, felt);
      q.reload();
    } catch (e) { toast((e as Error).message); }
    finally { vent(false); }
  }
  return <>
    <Seksjon tittel="Lyd og funksjoner">
      <Button title={vis ? 'Skjul surround og programtillegg' : 'Surround og programtillegg'} variant="secondary" onPress={() => settVis(!vis)} />
      {vis && q.loading && <T>Henter programtillegg …</T>}
      {vis && q.error && <><T>{q.error}</T><Button title="Prøv igjen" onPress={q.reload} /></>}
      {vis && rom && <>
        <Linje tittel="Romlig lyd" under="To høyttalere på denne enheten">
          <Switch accessibilityLabel="Romlig lyd" value={rom.pa} disabled={venter || q.loading} onValueChange={enabled => void lagre(rom.id, { enabled })} />
        </Linje>
        {rom.pa && <View style={skjoldStil.rad}>
          <Chip label="Stereo" active={rom.modus === 'stereo'} onPress={() => void lagre(rom.id, { mode: 'stereo' })} />
          <Chip label="Virtuell surround" active={rom.modus === 'surround'} onPress={() => void lagre(rom.id, { mode: 'surround' })} />
        </View>}
        {rom.pa && felt.map(([k, navn, min, maks, enhet]) => {
          const verdi = rom.stereo?.[k];
          if (verdi == null || (k === 'width' && rom.modus !== 'surround')) return null;
          return <Tallvalg key={k + verdi} navn={navn} verdi={verdi} min={min} maks={maks} enhet={enhet}
            lagre={v => void lagre(rom.id, { [k]: v })} />;
        })}
        {rom.pa && rom.modus === 'surround' && <Linje tittel="Surround bak" under={rom.styrke + ' %'}>
          <View style={skjoldStil.rad}>{[-5,5].map(d => <Chip key={d} label={d < 0 ? 'Mindre' : 'Mer'}
            onPress={() => void lagre(rom.id, { surround: Math.max(0, Math.min(100, (rom.styrke ?? 60) + d)) })} />)}</View>
        </Linje>}
      </>}
      <Button title="Åpne enhetens webapp" variant="ghost" onPress={() => void Linking.openURL(enhetUrl(vert, '/')).catch(() => toast('Kunne ikke åpne webappen.'))} />
    </Seksjon>
    {vis && q.data?.some(p => p.id === 'placement') && <Plassering vert={vert} />}
    {vis && <Installerte key={vert} vert={vert} />}
    {vis && q.data && <Seksjon tittel="Programtillegg">
      <T size={14} color={colors.textDim}>Velg hvilke tillegg enheten skal bruke. Åpne enhetens webapp for egne innstillinger. Lyrion-tillegg styres i Lyrion.</T>
      {q.data.filter(p => !['xtc','placement','roomeq','speakers'].includes(p.id)).map(p =>
        <Linje key={p.id} tittel={p.navn}><Switch accessibilityLabel={p.navn} value={p.pa} disabled={venter || q.loading}
          trackColor={{ true: colors.gold }} onValueChange={enabled => void lagre(p.id, { enabled })} /></Linje>)}
    </Seksjon>}
  </>;
}

function Plassering({ vert }: { vert: string }) {
  const skjoldStil = useSkjoldStil();
  const colors = useFarger();
  const [format, velg] = useState<Format>('2.0');
  const [liste, sett] = useState<Kanal[]>([]);
  const [venter, vent] = useState(false);
  const [klar, vis] = useState(false);
  const [data, settData] = useState<Resultat>();
  const [resultat, settResultat] = useState('');
  const q = useQuery(async () => {
    const p = await enhet.hent(vert, '/api/placement') as { layout: Format; speakers: Kanal[]; speakers_eff: Kanal[] };
    if (!Object.hasOwn(oppsett, p.layout) || !Array.isArray(p.speakers)) throw new Error('Ukjent høyttaleroppsett.');
    if (!Array.isArray(p.speakers_eff)) throw new Error('Mangler høyttalere.');
    return p;
  }, [vert]);
  const andre = useQuery(async () => (await enhetsliste()).filter(r => r.status && r.vert !== vert), [vert], klar);
  function endre(i: number, felt: Partial<Kanal>) {
    sett(liste.map((k,j) => i === j ? { ...k, ...felt } : k));
  }
  async function lagre() {
    vent(true);
    try {
      await enhet.send(vert, '/api/placement', { layout: format, speakers: liste });
      vis(false); q.reload(); toast('Høyttaleroppsettet er lagret.');
    } catch (e) { toast((e as Error).message); }
    finally { vent(false); }
  }
  const lagret = q.data?.speakers.length ? q.data.speakers : q.data?.speakers_eff ?? [];
  const kanMaale = lagret.length >= 3 && new Set(lagret.map(k => normVert(k.host || vert))).size === lagret.length;
  async function maal() {
    vent(true); settResultat(''); settData(undefined);
    try {
      const r = await enhet.send(vert, '/api/placement/devices', {}, 60000) as { warning?: string; trims?: { delay_ms: number; gain_db: number }[] };
      if (!r.warning && r.trims?.length) settData(r);
      settResultat(r.warning || r.trims?.map((t,i) => (lagret[i]?.name || 'Høyttaler ' + (i+1)) + ' · ' +
        t.delay_ms.toFixed(1) + ' ms · ' + t.gain_db.toFixed(1) + ' dB').join('\n') || 'Ingen måledata.');
    } catch (e) { settResultat((e as Error).message); }
    finally { vent(false); }
  }
  return <Seksjon tittel="Høyttalerplassering">
    {!klar && kanMaale && <>
      <T size={14}>Tre eller flere enheter med mikrofon kan måle avstanden mellom seg. De spiller testtoner etter tur. Start med lavt volum. Resultatet brukes først når du godkjenner det her.</T>
      <Button title="Mål med enhetenes mikrofoner" variant="secondary" disabled={venter} loading={venter} onPress={() => void maal()} />
      {resultat ? <T size={14}>{resultat}</T> : null}
      {data && <Button title="Bruk på alle høyttalerne" disabled={venter} onPress={async () => {
        vent(true);
        try { settResultat(await brukPlass(vert, data)); settData(undefined); q.reload(); }
        catch (e) { toast((e as Error).message); }
        finally { vent(false); }
      }} />}
    </>}
    {q.error && <><T>{q.error}</T><Button title="Prøv igjen" onPress={q.reload} /></>}
    {!klar && q.data && <Button variant="secondary" title={'Rediger oppsett · ' + q.data.layout} disabled={q.loading || venter} onPress={() => {
      settData(undefined); settResultat('');
      const p = q.data!;
      velg(p.layout); sett(p.speakers.length ? p.speakers : p.speakers_eff); vis(true);
    }} />}
    {klar && <>
      <T size={14}>Velg enhet og utgang for hver plass. Ved bytte av oppsett erstattes plassene når du lagrer. Subwoofer settes opp i enhetens webapp. Plassering alene endrer ikke lydkanalene i Lyrion.</T>
      <View style={skjoldStil.rad}>{(Object.keys(oppsett) as Format[]).map(f => <Chip key={f} label={f} active={format === f}
        onPress={() => { velg(f); sett(kanaler(f, liste)); }} />)}</View>
      {liste.map((k,i) => <View key={i} style={{ gap: 6 }}>
        <T weight="semibold">{roller[k.role as keyof typeof roller] ?? k.name} · {k.host || 'Denne enheten'}</T>
        <View style={skjoldStil.rad}>
          <Chip label="Denne enheten" active={!k.host} onPress={() => endre(i, { host: '' })} />
          {andre.data?.map(r => <Chip key={r.vert} label={r.navn} active={normVert(k.host) === r.vert} onPress={() => endre(i, { host: r.vert })} />)}
        </View>
        <View style={skjoldStil.rad}>{(['L','R','both'] as const).map(channel =>
          <Chip key={channel} label={{ L: 'Venstre', R: 'Høyre', both: 'Begge' }[channel]} active={channel === k.channel} onPress={() => endre(i, { channel })} />)}</View>
      </View>)}
      <Button title={andre.loading ? 'Leter etter enheter …' : 'Finn flere enheter'} variant="ghost" disabled={andre.loading} onPress={andre.reload} />
      {overlapper(liste) && <T color={colors.textDim}>Flere plasser bruker samme utgang. Velg en annen utgang eller enhet.</T>}
      <Button title="Lagre plassering" loading={venter} disabled={venter || !liste.length || overlapper(liste)} onPress={() => void lagre()} />
      <Button title="Avbryt" disabled={venter} variant="ghost" onPress={() => vis(false)} />
    </>}
  </Seksjon>;
}

function Tallvalg({ navn, verdi, min, maks, enhet, lagre }: {
  navn: string; verdi: number; min: number; maks: number; enhet: string; lagre: (v: number) => void;
}) {
  const skjoldStil = useSkjoldStil();
  const [tekst, sett] = useState(String(verdi));
  const n = Number(tekst);
  return <>
    <Linje tittel={navn} under={min + ' til ' + maks + ' ' + enhet}>
      <TextInput style={[skjoldStil.input, { width: 76 }]} accessibilityLabel={navn} value={tekst}
        selectTextOnFocus keyboardType="numbers-and-punctuation" onChangeText={sett} />
    </Linje>
    {tekst !== String(verdi) && <Button title={'Lagre ' + navn.toLowerCase()} variant="secondary"
      disabled={!tekst.trim() || !Number.isInteger(n) || n < min || n > maks} onPress={() => lagre(n)} />}
  </>;
}

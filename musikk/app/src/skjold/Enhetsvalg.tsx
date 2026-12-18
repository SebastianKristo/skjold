import { useEffect, useState } from 'react';
import { Switch, TextInput, View } from 'react-native';
import { Button, Chip, T } from '../components/ui';
import { colors } from '../theme';
import { toast } from '../toast';
import { enhet } from './enheter';
import { effekter, favoritter, stripeFarge, type Favoritt, type Stripe } from './tilbehor';
import { Linje, Seksjon, skjoldStil } from './ui';

export function TouchLys({ vert }: { vert: string }) {
  const [lys, sett] = useState<Stripe>();
  const [farge, skriv] = useState('');
  const [lagrer, vent] = useState(false);
  useEffect(() => {
    let aktiv = true;
    void enhet.hent(vert, '/api/stripe').then(data => {
      const svar = data as Stripe;
      if (aktiv && svar?.aktiv) { sett(svar); skriv(svar.farge); }
    }).catch(() => { /* Eldre Touch mangler dette valget. */ });
    return () => { aktiv = false; };
  }, [vert]);
  if (!lys) return null;
  async function lagre(endring: Partial<Stripe>) {
    if (lagrer) return;
    vent(true);
    try {
      const svar = await enhet.send(vert, '/api/stripe', endring) as Stripe;
      sett(svar);
      if (endring.farge) skriv(svar.farge);
    } catch (e) { toast((e as Error).message); }
    finally { vent(false); }
  }
  const ny = stripeFarge(farge);
  return <Seksjon tittel="Lys og volumhjul">
    {([['on', 'LED-stripe'], ['snu', 'Snu volumsøylen'], ['hjul_snu', 'Snu volumhjulet']] as const).map(([k, navn]) =>
      <Linje key={k} tittel={navn}><Switch disabled={lagrer} value={lys[k]} trackColor={{ true: colors.gold }}
        onValueChange={v => void lagre({ [k]: v })} /></Linje>)}
    {lys.on && <>
      <View style={skjoldStil.rad}>{Object.entries(effekter).map(([modus, label]) =>
        <Chip key={modus} label={label} active={lys.modus === modus} onPress={() => void lagre({ modus })} />)}</View>
      {(['lysstyrke', 'fart'] as const).map(k => {
        const steg = k === 'fart' ? 1 : 5;
        const min = k === 'fart' ? 1 : 0;
        const maks = k === 'fart' ? 10 : 100;
        return <Linje key={k} tittel={k === 'fart' ? 'Fart' : 'Lysstyrke'} under={String(lys[k]) + (k === 'fart' ? ' av 10' : ' %')}>
          <View style={skjoldStil.rad}>
            <Chip label="Mindre" onPress={() => void lagre({ [k]: Math.max(min, lys[k] - steg) })} />
            <Chip label="Mer" onPress={() => void lagre({ [k]: Math.min(maks, lys[k] + steg) })} />
          </View>
        </Linje>;
      })}
      <Linje tittel="Farge" under="Seks tegn, for eksempel D9A441">
        <TextInput accessibilityLabel="Fargekode" autoCapitalize="characters" autoCorrect={false}
          style={[skjoldStil.input, { width: 112, borderColor: ny ?? colors.line }]} value={farge} onChangeText={skriv} />
      </Linje>
      <Button title="Lagre farge" variant="secondary" disabled={lagrer || !ny || ny === lys.farge} onPress={() => ny && void lagre({ farge: ny })} />
    </>}
  </Seksjon>;
}

export function Radiofavoritter({ vert }: { vert: string }) {
  const [liste, sett] = useState<Favoritt[]>([]);
  const [venter, vent] = useState(false);
  const [feil, visFeil] = useState('');
  const [navn, skriv] = useState('');
  const [adresse, url] = useState('');
  const [apen, vis] = useState(false);
  const [nr, last] = useState(0);
  useEffect(() => {
    let aktiv = true;
    void enhet.hent(vert, '/api/presets').then(data => {
      if (aktiv) { sett(favoritter(data)); visFeil(''); }
    }).catch(() => { if (aktiv) visFeil('Fikk ikke hentet favorittene.'); });
    return () => { aktiv = false; };
  }, [vert, nr]);
  async function send(n?: number) {
    if (venter) return;
    vent(true);
    try {
      if (n) {
        await enhet.send(vert, '/api/preset', { n }, 15000);
      } else {
        await enhet.send(vert, '/api/presets', { title: navn.trim(), url: adresse.trim() });
        skriv(''); url(''); vis(false); last(i => i + 1);
      }
      toast(n ? 'Spiller kanalen' : 'Favoritt lagret');
    } catch { toast(n ? 'Kunne ikke spille kanalen.' : 'Kunne ikke lagre favoritten. Sjekk adressen.'); }
    finally { vent(false); }
  }
  return <Seksjon tittel="Radiofavoritter">
    {feil ? <Button title="Prøv å hente favoritter igjen" variant="secondary" onPress={() => last(i => i + 1)} /> :
      liste.length ? <View style={skjoldStil.rad}>{liste.map(f => <Chip key={f.n} label={f.title} onPress={() => void send(f.n)} />)}</View>
      : <T size={14}>Ingen lagrede kanaler.</T>}
    <Button title={apen ? 'Avbryt' : 'Legg til kanal'} variant="ghost" disabled={venter} onPress={() => vis(!apen)} />
    {apen && <>
      <TextInput accessibilityLabel="Kanalnavn" style={skjoldStil.input} placeholder="Kanalnavn" value={navn} onChangeText={skriv} />
      <TextInput accessibilityLabel="Strømmeadresse" style={skjoldStil.input} placeholder="Strømmeadresse" autoCapitalize="none" autoCorrect={false} value={adresse} onChangeText={url} />
      <Button title="Lagre favoritt" disabled={venter || !navn.trim() || !/^https?:\/\/[^\s@]+$/i.test(adresse.trim())} onPress={() => void send()} />
    </>}
  </Seksjon>;
}

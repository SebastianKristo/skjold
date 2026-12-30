import { useFarger } from '../tema';
import { useEffect, useState } from 'react';
import { Switch, TextInput, View } from 'react-native';
import { Button, Chip, T } from '../components/ui';
import { colors } from '../theme';
import { toast } from '../toast';
import { enhet } from './enheter';
import { showMenu } from '../components/Menu';
import { Pressable } from '../components/Trykk';
import { I_MAC_APPEN, lanFetch } from '../../modules/klang-lan';
import { enhetUrl } from './logikk';
import { lyser, byttLys, flyttFavoritt, sammeFavoritter, effekter, favoritter, stripeFarge, type Favoritt, type Stripe } from './tilbehor';
import { Linje, Seksjon, useSkjoldStil } from './ui';

const farger = [
  ['Gull', colors.gold], ['Korall', colors.accent], ['Rosa', colors.pink], ['Fiolett', colors.violet],
  ['Blå', colors.blue], ['Turkis', colors.teal], ['Grønn', colors.ok], ['Hvit', colors.text],
] as const;

export function TouchLys({ vert }: { vert: string }) {
  const skjoldStil = useSkjoldStil();
  const colors = useFarger();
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
      <Linje key={k} tittel={navn}><Switch accessibilityLabel={navn} disabled={lagrer} value={k === 'on' ? lyser(lys) : lys[k]} trackColor={{ true: colors.gold }}
        onValueChange={v => void lagre(k === 'on' ? byttLys(lys.modus, v) : { [k]: v })} /></Linje>)}
    {lyser(lys) && <>
      <View style={skjoldStil.rad}>{Object.entries(effekter).filter(([k]) => k !== 'av').map(([modus, label]) =>
        <Chip key={modus} label={label} active={lys.modus === modus} onPress={() => void lagre({ modus })} />)}</View>
      {(['lysstyrke', 'fart'] as const).filter(k => k !== 'fart' || lys.modus !== 'fast').map(k => {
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
      {!['regnbue', 'fargeskift'].includes(lys.modus) && <>
      <View style={skjoldStil.rad}>{farger.map(([navn, verdi]) =>
        <Pressable key={navn} accessibilityRole="radio" accessibilityLabel={navn} disabled={lagrer}
          accessibilityState={{ checked: ny === verdi }} onPress={() => skriv(verdi)}
          style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 22,
            borderWidth: 2, borderColor: ny === verdi ? colors.text : 'transparent' }}>
          <View style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: verdi }} />
        </Pressable>)}</View>
      <Linje tittel="Farge" under="Seks tegn, for eksempel D9A441">
        <TextInput accessibilityLabel="Fargekode" autoCapitalize="characters" autoCorrect={false}
          style={[skjoldStil.input, { width: 112, borderColor: ny ?? colors.line }]} value={farge} onChangeText={skriv} />
      </Linje>
      <Button title="Lagre farge" variant="secondary" disabled={lagrer || !ny || ny === lys.farge} onPress={() => ny && void lagre({ farge: ny })} />
      </>}
    </>}
  </Seksjon>;
}

export function Radiofavoritter({ vert }: { vert: string }) {
  const skjoldStil = useSkjoldStil();
  const colors = useFarger();
  const [liste, sett] = useState<Favoritt[]>([]);
  const [venter, vent] = useState(false);
  const [feil, visFeil] = useState('');
  const [navn, skriv] = useState('');
  const [adresse, url] = useState('');
  const [apen, vis] = useState(false);
  const [rediger, redigerListe] = useState(false);
  const [nr, last] = useState(0);
  useEffect(() => {
    let aktiv = true;
    void enhet.hent(vert, '/api/presets').then(data => {
      if (aktiv) { sett(favoritter(data)); visFeil(''); }
    }).catch(() => { if (aktiv) visFeil('Fikk ikke hentet favorittene.'); });
    return () => { aktiv = false; };
  }, [vert, nr]);
  async function endre(n: number, retning?: -1 | 1) {
    if (venter) return;
    vent(true);
    try {
      const fersk = favoritter(await enhet.hent(vert, '/api/presets'));
      if (!sammeFavoritter(liste, fersk)) {
        sett(fersk);
        toast('Listen er endret på enheten. Se over kanalene og prøv igjen.');
        return;
      }
      if (retning) {
        const order = flyttFavoritt(liste, n, retning);
        if (!order) return;
        await enhet.send(vert, '/api/presets/order', { order });
      } else {
        const svar = await lanFetch(enhetUrl(vert, '/api/presets/' + n), {
          method: 'DELETE', signal: typeof AbortSignal !== 'undefined' && 'timeout' in AbortSignal ? AbortSignal.timeout(6000) : undefined,
        });
        if (!svar.ok) throw new Error();
      }
      sett(favoritter(await enhet.hent(vert, '/api/presets')));
    } catch {
      toast('Kunne ikke bekrefte endringen. Henter listen på nytt.');
      last(i => i + 1);
    } finally { vent(false); }
  }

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
      liste.length && rediger ? <>
        <T size={14} color={colors.textDim}>Rekkefølgen gjelder også knappene på enheten. Tomme plasser fylles når du flytter kanaler.</T>
        {liste.map((f, i) => <View key={f.n} style={{ gap: 6 }}>
          <T weight="semibold">{f.n} · {f.title}</T>
          <View style={skjoldStil.rad}>
            {i > 0 && <Chip label="Flytt opp" onPress={() => void endre(f.n, -1)} />}
            {i + 1 < liste.length && <Chip label="Flytt ned" onPress={() => void endre(f.n, 1)} />}
            {!I_MAC_APPEN && <Chip label="Fjern" onPress={() => showMenu({
              title: 'Fjerne ' + f.title + '?', subtitle: 'Kanalen fjernes fra enheten. De neste kanalene rykker opp.',
              actions: [{ text: 'Fjern fra enheten', icon: 'trash', destructive: true, onPress: () => void endre(f.n) }],
            })} />}
          </View>
        </View>)}
        {I_MAC_APPEN && <T size={14} color={colors.textDim}>Bruk enhetens webapp for å fjerne en kanal.</T>}
      </> : liste.length ? <View style={skjoldStil.rad}>{liste.map(f => <Chip key={f.n} label={f.title} onPress={() => void send(f.n)} />)}</View>
      : <T size={14}>Ingen lagrede kanaler.</T>}
    {!feil && liste.length > 0 && !apen && <Button title={rediger ? 'Ferdig' : 'Organiser favoritter'} variant="secondary" disabled={venter} onPress={() => redigerListe(!rediger)} />}
    <Button title={apen ? 'Avbryt' : 'Legg til kanal'} variant="ghost" disabled={venter} onPress={() => { redigerListe(false); vis(!apen); }} />
    {apen && <>
      <TextInput accessibilityLabel="Kanalnavn" style={skjoldStil.input} placeholder="Kanalnavn" value={navn} onChangeText={skriv} />
      <TextInput accessibilityLabel="Strømmeadresse" style={skjoldStil.input} placeholder="Strømmeadresse" autoCapitalize="none" autoCorrect={false} value={adresse} onChangeText={url} />
      <Button title="Lagre favoritt" disabled={venter || !navn.trim() || !/^https?:\/\/[^\s@]+$/i.test(adresse.trim())} onPress={() => void send()} />
    </>}
  </Seksjon>;
}

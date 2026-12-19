import { useState, useSyncExternalStore } from 'react';
import { Keyboard, TextInput, View } from 'react-native';
import { lanFetch } from '../../modules/klang-lan';
import { Button, T } from '../components/ui';
import { useQuery } from '../hooks';
import { colors } from '../theme';
import { lyrionAdresse } from './lyrionAdresse';
import { delOpp, utgangerPaNettet } from './lanLogikk';
import type { Output } from '../types';

// Samme adresse i romlisten og utgangsvelgeren. Bare i minnet på denne enheten.
let adresse = '';
const lyttere = new Set<() => void>();
function abonner(fn: () => void) {
  lyttere.add(fn);
  return () => { lyttere.delete(fn); };
}
function bytt(ny: string) {
  adresse = ny;
  lyttere.forEach(fn => fn());
}

export function useLyrionPaNettet(aktiv: boolean, funnet?: Output[]) {
  const url = useSyncExternalStore(abonner, () => adresse, () => '');
  const q = useQuery(async () => ({
    url, liste: await utgangerPaNettet(lanFetch, [], [], 5000, url),
  }), [url, funnet], aktiv && !!url);
  const liste = url && q.data?.url === url && !q.error ? q.data.liste : [];
  const { lokale, hjemme } = delOpp(funnet ?? [], liste);
  return { url, liste: [...lokale, ...hjemme], antall: liste.length, feil: q.error, leter: q.loading, reload: q.reload };
}

export function LyrionPaNettet({ sok }: { sok: ReturnType<typeof useLyrionPaNettet> }) {
  const [apen, vis] = useState(false);
  const [tekst, skriv] = useState('');
  const [feil, melding] = useState('');
  const koble = () => {
    const url = lyrionAdresse(tekst);
    if (!url) return melding('Skriv inn en lokal Lyrion-adresse uten brukernavn eller passord.');
    Keyboard.dismiss();
    if (url === sok.url) sok.reload();
    else bytt(url);
    skriv('');
    melding('');
    vis(false);
  };
  return <View style={{ gap: 8 }}>
    {sok.url && <T size={13} accessibilityLiveRegion="polite" color={sok.feil ? colors.gold : colors.textDim}>
      {sok.leter && !sok.antall ? 'Kontakter Lyrion …' : sok.feil || (sok.antall ? 'Lyrion på dette nettet · ' + sok.antall + (sok.antall === 1 ? ' spiller' : ' spillere') : 'Lyrion svarte uten spillere. Sjekk at radioen er koblet til serveren.')}
    </T>}
    {apen ? <View style={{ gap: 10, padding: 16, backgroundColor: colors.surface, borderRadius: 18 }}>
      <T weight="bold">Lyrion på dette nettet</T>
      <T size={14} color={colors.textDim}>Lim inn adressen fra nettleseren. Den brukes til du fjerner den eller avslutter appen. Oppsettet hjemme endres ikke.</T>
      <TextInput autoCapitalize="none" autoCorrect={false} keyboardType="url" returnKeyType="go"
        accessibilityLabel="Lokal Lyrion-adresse" placeholder="lyrion.local:9000" placeholderTextColor={colors.textFaint}
        style={{ fontSize: 16, padding: 14, color: colors.text, backgroundColor: colors.surface3, borderRadius: 12 }}
        value={tekst} onChangeText={v => { skriv(v); melding(''); }} onSubmitEditing={koble} />
      {!!feil && <T accessibilityRole="alert" size={14} color={colors.gold}>{feil}</T>}
      <Button title="Finn spillere" onPress={koble} disabled={!tekst.trim()} />
      <Button variant="ghost" title="Avbryt" onPress={() => { vis(false); skriv(''); melding(''); }} />
    </View> : <>
      <Button variant="secondary" title={sok.url ? 'Endre Lyrion-adresse' : 'Legg til lokal Lyrion-server'}
        onPress={() => { skriv(sok.url); vis(true); }} />
      {!!sok.url && <Button variant="ghost" title="Fjern lokal adresse" onPress={() => bytt('')} />}
    </>}
  </View>;
}

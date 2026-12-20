import { useEffect, useState } from 'react';
import { ScrollView, Share, StyleSheet, TextInput, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import * as Speech from 'expo-speech';
import { toast } from '../../store';
import { AssetImage } from '../Thumb';
import { Pressable } from '../Trykk';
import { Icon, type IconName } from '../Icon';
import { T } from '../ui';
import { useBildetekst } from './useBildetekst';

type Valg = 'vis' | 'kopier' | 'søk' | 'lytt' | 'del';

export function AndroidTekst({ id }: { id: string }) {
  const [valg, velg] = useState<Valg>();
  const [søk, skriv] = useState('');
  const { data, feil } = useBildetekst(id, !!valg);
  const tekst = data?.tekst?.trim() ?? '';
  useEffect(() => {
    if (!tekst) return;
    if (valg === 'kopier') {
      void Clipboard.setStringAsync(tekst).then(() => toast('Kopiert'), () => toast('Kunne ikke kopiere teksten'));
      velg(undefined);
    } else if (valg === 'del') {
      void Share.share({ message: tekst }).catch(() => toast('Kunne ikke dele teksten'));
      velg(undefined);
    } else if (valg === 'lytt') {
      let aktiv = true;
      let start = 0;
      const les = () => {
        if (!aktiv) return;
        if (start >= tekst.length) { velg(undefined); return; }
        const del = tekst.slice(start, start + Speech.maxSpeechInputLength);
        start += del.length;
        Speech.speak(del, { onDone: les, onError: () => {
          if (aktiv) { velg(undefined); toast('Kunne ikke lese opp teksten'); }
        } });
      };
      les();
      return () => { aktiv = false; void Speech.stop(); };
    }
  }, [tekst, valg]);
  const knapp = (handling: Valg, navn: string, ikon: IconName) => (
    <Pressable accessibilityRole="button" style={s.knapp} onPress={() => velg(valg === handling ? undefined : handling)}>
      <Icon name={ikon} size={18} /><T size={13} weight="medium">{navn}</T>
    </Pressable>
  );
  const treff = valg === 'søk' && søk.trim()
    ? tekst.split('\n').filter(l => l.toLowerCase().includes(søk.trim().toLowerCase())).join('\n') : tekst;
  return (
    <View style={s.kort}>
      <Pressable accessibilityRole="button" onPress={() => velg(valg === 'vis' ? undefined : 'vis')} style={s.rad}>
        <AssetImage id={id} style={{ width: 50, height: 52, borderRadius: 9 }} />
        <View style={{ flex: 1, gap: 4 }}>
          <T weight="semibold">{valg === 'vis' ? 'Skjul tekst' : 'Marker tekst i bildet'}</T>
          <T size={13} color="#c5c4c8">Skjold Bilder</T>
        </View>
      </Pressable>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 8 }}>
        {knapp('kopier', 'Kopier tekst', 'copy')}
        {knapp('søk', 'Søk', 'search')}
        {knapp('lytt', valg === 'lytt' ? 'Stopp' : 'Lytt', valg === 'lytt' ? 'pause' : 'play')}
        {knapp('del', 'Del tekst', 'share')}
      </ScrollView>
      {valg && !tekst && <T size={14}>{feil || (data ? 'Ingen tekst funnet' : 'Leser tekst …')}</T>}
      {valg === 'søk' && !!tekst && <TextInput style={s.felt} accessibilityLabel="Søk i bildeteksten" autoFocus value={søk} onChangeText={skriv} placeholder="Søk i teksten" placeholderTextColor="#ccc" />}
      {!!tekst && (valg === 'søk' || valg === 'vis') && <T selectable>{treff || 'Ingen treff'}</T>}
    </View>
  );
}
const s = StyleSheet.create({
  kort: { borderRadius: 14, padding: 12, borderWidth: 1, borderColor: '#87858a', gap: 14 },
  rad: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  knapp: { borderRadius: 12, borderWidth: 1, borderColor: '#88868a', flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, minHeight: 40 },
  felt: { color: 'white', backgroundColor: '#353538', paddingHorizontal: 14, minHeight: 44, borderRadius: 22 },
});

import { Modal, Pressable, ScrollView, StyleSheet, TextInput, useWindowDimensions, View } from 'react-native';
import { useState } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { medStil, STILER, type Geometri } from '../../redigering/justering';
import { uttrykk as u } from '../../theme';
import { Icon, type IconName } from '../Icon';
import { T } from '../ui';
import { Forhandsvisning } from './Forhandsvisning';

export function AutoKort({ href, w, h, geometri, aktiv, velg }: {
  href: string; w: number; h: number; geometri: Geometri; aktiv: string | null; velg: (id: string) => void;
}) {
  const { width } = useWindowDimensions();
  const bredde = Math.min(164, Math.floor((width - 40) / 3));
  return <View style={[s.rad, { justifyContent: 'center' }]}>
    {(['forbedre', 'dynamisk', 'klar'] as const).map((id, i) => {
      const valgt = aktiv === id;
      const navn = STILER.find(x => x.id === id)!.navn;
      return <Pressable key={id} accessibilityRole="button" accessibilityState={{ selected: valgt }} accessibilityLabel={navn}
        onPress={() => velg(valgt ? 'original' : id)}
        style={{ width: bredde, height: 96, borderRadius: 28, overflow: 'hidden' }}>
        <Forhandsvisning href={href} w={w} h={h} bredde={bredde} hoyde={96} fyll utenSkarphet redigering={{ geometri, stil: id, justering: medStil(id) }} />
        <LinearGradient colors={['transparent', i === 2 ? u.korall : 'rgba(0,0,0,0.9)']} style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'flex-end', paddingBottom: 10, gap: 9, borderRadius: 28, borderColor: u.korall, borderWidth: valgt ? 3 : 0 }]}>
          <Icon name={valgt ? 'check' : (['wand', 'contrast', 'sparkle'] as const)[i]} color={i === 2 ? u.paKorall : u.tekst} size={24} />
          <T color={i === 2 ? u.paKorall : u.tekst} size={13} weight="semibold" numberOfLines={1} adjustsFontSizeToFit>{navn}</T>
        </LinearGradient>
      </Pressable>;
    })}
  </View>;
}

export function ValgPanel({ tittel, valg, lukk, sok }: {
  tittel: string; valg: { navn: string; valgt?: boolean; velg: () => void }[]; lukk: () => void; sok?: boolean;
}) {
  const { width, height } = useWindowDimensions();
  const [tekst, settTekst] = useState('');
  const bred = width >= 600;
  const kant = useSafeAreaInsets();
  const treff = valg.filter(v => v.navn.toLowerCase().includes(tekst.trim().toLowerCase()));
  return <Modal transparent visible animationType="fade" onRequestClose={lukk}>
    <View style={{ flex: 1, justifyContent: bred ? 'center' : 'flex-end', alignItems: 'flex-end', backgroundColor: '#0008' }}>
      <Pressable style={StyleSheet.absoluteFill} accessibilityLabel="Lukk" onPress={lukk} />
      <View style={{ width: bred ? 314 : '100%', maxHeight: height * 0.88, marginRight: bred ? 14 : 0, backgroundColor: u.panel,
        borderRadius: bred ? 30 : 0, borderTopLeftRadius: 30, borderTopRightRadius: 30, padding: 16, paddingBottom: bred ? 16 : kant.bottom + 16, gap: 12 }}>
        {!bred && <View style={{ height: 4, width: 38, backgroundColor: u.dempet, alignSelf: 'center', borderRadius: 4 }} />}
        <View style={s.rad}>
          <T size={22} weight="semibold" style={{ flex: 1 }} color={u.tekst}>{tittel}</T>
          <Rund ikon="close" navn="Lukk" handling={lukk} />
        </View>
        {sok && <TextInput autoFocus placeholderTextColor={u.dempet} placeholder="Søk i verktøy" value={tekst} onChangeText={settTekst}
          style={{ color: u.tekst, backgroundColor: u.rad, borderRadius: 28, minHeight: 48, paddingHorizontal: 16 }} />}
        <ScrollView keyboardShouldPersistTaps="handled" style={{ borderRadius: 20 }} contentContainerStyle={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
          {treff.map(v => <Pressable key={v.navn} accessibilityRole="button" accessibilityState={{ selected: !!v.valgt }} onPress={v.velg}
            style={[s.rad, { width: sok ? '100%' : '49%', paddingHorizontal: 13, minHeight: 54, backgroundColor: v.valgt ? u.tonet : u.rad, borderRadius: 6 }]}>
            {v.valgt && <Icon name="check" color={u.korall} size={21} />}
            <T style={{ flex: 1 }} weight="semibold" color={v.valgt ? u.lys : u.tekst} size={14}>{v.navn}</T>
          </Pressable>)}
          {!treff.length && <T color={u.dempet}>Ingen treff</T>}
        </ScrollView>
      </View>
    </View>
  </Modal>;
}

export function Rund({ ikon, navn, handling, av, speil }: { ikon: IconName; navn: string; handling: () => void; av?: boolean; speil?: boolean }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={navn} disabled={av} onPress={handling}
    style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 24, backgroundColor: u.panel, opacity: av ? 0.45 : 1, transform: [{ scaleX: speil ? -1 : 1 }] }}>
    <Icon name={ikon} color={u.tekst} size={22} />
  </Pressable>;
}
const s = StyleSheet.create({ rad: { flexDirection: 'row', alignItems: 'center', gap: 8 } });

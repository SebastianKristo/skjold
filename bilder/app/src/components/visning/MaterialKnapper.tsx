import { SymbolView } from 'expo-symbols';
import { StyleSheet, View } from 'react-native';
import { Pressable } from '../Trykk';

type Symbol = 'arrow_back' | 'more_vert' | 'favorite' | 'info' | 'tune' | 'share' | 'delete' | 'document_scanner';
type Handling = () => void;

export function MaterialKnapp({ ikon, label, onPress, valgt, disabled }: {
  ikon: Symbol; label: string; onPress: Handling; valgt?: boolean; disabled?: boolean;
}) {
  const topp = ikon === 'arrow_back' || ikon === 'more_vert';
  const skann = ikon === 'document_scanner';
  const gruppe = ikon === 'favorite' || ikon === 'info' || ikon === 'tune';
  const uthevet = valgt || (ikon === 'tune' && !disabled);
  const farge = disabled ? '#a19da1' : uthevet || skann ? '#551f12' : ikon === 'delete' ? '#ffb4a9' : '#f4eff1';
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: valgt, disabled }}
      disabled={disabled} onPress={onPress} hitSlop={gruppe ? 0 : 2}
      style={({ pressed }) => [
        s.knapp, topp && s.rund, gruppe && s.gruppe,
        ikon === 'favorite' && s.venstre, ikon === 'tune' && s.hoyre,
        skann && s.skann, uthevet && s.aktiv, pressed && s.trykk,
      ]}>
      <SymbolView name={{ android: ikon }} size={24} tintColor={farge} />
    </Pressable>
  );
}

export function MaterialRad({ marg, del, favoritt, erFavoritt, info, visInfo, rediger, erBilde, slett }: {
  marg: number; del: Handling; favoritt: Handling; erFavoritt: boolean; info: boolean;
  visInfo: Handling; rediger: Handling; erBilde: boolean; slett: Handling;
}) {
  return (
    <View style={[s.rad, { paddingHorizontal: marg }]} pointerEvents="box-none">
      <MaterialKnapp ikon="share" label="Del" onPress={del} />
      <View style={s.midt}>
        <MaterialKnapp ikon="favorite" label={erFavoritt ? 'Fjern fra favoritter' : 'Favoritt'} valgt={erFavoritt} onPress={favoritt} />
        <MaterialKnapp ikon="info" label={info ? 'Skjul info' : 'Vis info'} valgt={info} onPress={visInfo} />
        <MaterialKnapp ikon="tune" label="Rediger" disabled={!erBilde} onPress={rediger} />
      </View>
      <MaterialKnapp ikon="delete" label="Slett" onPress={slett} />
    </View>
  );
}

const s = StyleSheet.create({
  rad: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  midt: { flexDirection: 'row', gap: 3, flexShrink: 1 },
  knapp: { width: 50, height: 50, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: '#38373a' },
  rund: { width: 48, height: 48, borderRadius: 24, backgroundColor: '#353538' },
  gruppe: { width: 62, flexShrink: 1, borderRadius: 6, backgroundColor: '#403e41' },
  venstre: { borderTopLeftRadius: 25, borderBottomLeftRadius: 25 },
  hoyre: { borderTopRightRadius: 25, borderBottomRightRadius: 25 },
  skann: { marginLeft: 'auto', width: 44, height: 44, borderRadius: 15, backgroundColor: '#ffdad2', elevation: 3 },
  aktiv: { backgroundColor: '#ffab98' },
  trykk: { opacity: 0.82, borderRadius: 12 },
});

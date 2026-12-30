import { useFarger } from '../tema';
import { ActivityIndicator, Platform, StyleSheet } from 'react-native';
import { Glass } from './Glass';
import { Icon } from './Icon';
import { Pressable } from './Trykk';

export function SpillelisteKnapp({ label, onPress, ferdig = false, aktiv = false, lagrer = false }: {
  label: string;
  onPress: () => void;
  ferdig?: boolean;
  aktiv?: boolean;
  lagrer?: boolean;
}) {
  const colors = useFarger();
  const android = Platform.OS === 'android';
  const farge = android ? (ferdig ? '#390B05' : '#FFB4A8') : colors.text;
  const knapp = (
    <Pressable onPress={onPress} disabled={lagrer} hitSlop={6} accessibilityRole="button" accessibilityLabel={label}
      style={[s.knapp, android && s.android, android && ferdig && { backgroundColor: colors.accent }]}>
      {lagrer ? <ActivityIndicator color={farge} /> :
        <Icon name={ferdig ? 'check' : 'close'} size={android ? 24 : ferdig ? 20 : 18} color={farge} strokeWidth={ferdig ? 3 : 2.6} />}
    </Pressable>
  );
  if (android) return knapp;
  return <Glass interactive radius={22} tint={aktiv ? colors.accent : 'rgba(40,40,40,0.5)'} style={s.knapp}>{knapp}</Glass>;
}

const s = StyleSheet.create({
  knapp: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  android: { width: 48, height: 48, borderRadius: 24, backgroundColor: '#56302D' },
});

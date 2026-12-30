import { useFarger } from '../tema';
import { View, StyleSheet } from 'react-native';

export function Sokeringer() {
  const colors = useFarger();
  return <View style={s.ring}><View style={[s.ring, { width: 66, height: 66 }]}>
    <View style={{ width: 16, height: 16, borderRadius: 8, backgroundColor: colors.gold }} />
  </View></View>;
}
const s = StyleSheet.create({
  ring: { width: 136, height: 136, borderRadius: 68, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#FFC24726', backgroundColor: '#FFC2470B' },
});

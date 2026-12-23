import { SymbolView } from 'expo-symbols';
import { View } from 'react-native';
import { Pressable } from './Trykk';

export function MaterialHandling({ ikon, label, onPress, størrelse = 46, hevet = false, prikk }: {
  ikon: 'add' | 'notifications' | 'view_list' | 'grid_view';
  label: string; onPress: () => void; størrelse?: number; prikk?: string; hevet?: boolean;
}) {
  const ny = ikon === 'add';
  // Samme lyshetsforskjell mot den lysere sidemenyen på åpen Fold.
  const flate = hevet ? '#464447' : '#343235';
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={Math.max(0, (48 - størrelse) / 2)}
      style={({ pressed }) => ({ width: størrelse, height: størrelse, alignItems: 'center', justifyContent: 'center',
        backgroundColor: ny ? '#ffb4a3' : flate, borderRadius: pressed ? 10 : 16, opacity: pressed ? 0.8 : 1 })}>
      <SymbolView name={{ android: ikon }} size={26} tintColor={ny ? '#561e10' : '#f5eeef'} />
      {prikk && <View style={{ position: 'absolute', top: 6, right: 7, height: 12, width: 12, borderRadius: 6, borderWidth: 2, borderColor: flate, backgroundColor: prikk }} />}
    </Pressable>
  );
}

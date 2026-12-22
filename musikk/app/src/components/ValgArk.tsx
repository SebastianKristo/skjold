import type { ReactNode } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BlurView } from 'expo-blur';
import { DraArk } from '../skjold/DraArk';
import { romark } from '../skjold/romark';
import { colors } from '../theme';

// Samme ramme som sangmenyen. Ruten eller Modal eier presentasjonen.
export function ValgArk({ children, lukk, last = false, rom = false }: {
  children: ReactNode; lukk: () => void; last?: boolean; rom?: boolean;
}) {
  const inset = useSafeAreaInsets();
  const ios = Platform.OS === 'ios';
  if (!ios && !rom) return <>{children}</>;
  return (
    <View style={[romark.bakgrunn, ios && {
      paddingTop: inset.top, paddingBottom: Math.max(8, inset.bottom - 18),
      paddingHorizontal: Math.max(8, inset.left, inset.right),
    }]}>
      <Pressable style={StyleSheet.absoluteFill} onPress={lukk} disabled={last} accessible={false} />
      <DraArk last={last} lukk={lukk} style={[romark.ark, ios && {
        borderRadius: 34, overflow: 'hidden', backgroundColor: 'transparent',
        paddingBottom: 14, paddingHorizontal: rom ? 18 : 0, gap: rom ? 12 : 0,
      }]}>
        {ios && <BlurView pointerEvents="none" intensity={90} tint="dark"
          style={[StyleSheet.absoluteFill, { zIndex: -1, backgroundColor: colors.surface + 'B8' }]} />}
        {children}
      </DraArk>
    </View>
  );
}

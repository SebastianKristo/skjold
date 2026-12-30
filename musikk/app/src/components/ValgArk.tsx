import { useFarger } from '../tema';
import type { ReactNode } from 'react';
import { Platform, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BlurView } from 'expo-blur';
import { DraArk } from '../skjold/DraArk';
import { useRomarkStil } from '../skjold/romark';
import { flytendeArk, useMenyStil } from './Menu';

/** iPhone og iPad: nøyaktig sangmenyens ark (bakteppe, frost, strek og høyde etter innholdet). Andre plattformer: bare innholdet. */
export function MenyArk({ children, lukk, full = false }: { children: ReactNode; lukk: () => void; full?: boolean }) {
  const menyStil = useMenyStil();
  const colors = useFarger();
  const inset = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const ios = Platform.OS === 'ios';
  if (!ios) return <>{children}</>;
  // Lange lister ruller i arket, som står like høyt som sangmenyen. Under søk går det helt opp, så tastaturet får plass.
  const maks = height - inset.top - 40;
  return (
    <View style={[menyStil.wrap, menyStil.backdrop]}>
      <Pressable style={StyleSheet.absoluteFill} onPress={lukk} accessible={false} />
      <DraArk lukk={lukk} grep={menyStil.grab} style={[menyStil.sheet, flytendeArk(inset.bottom), full ? { height: maks } : { maxHeight: Math.min(maks, Math.max(420, height * 0.74)) }]}>
        <BlurView pointerEvents="none" intensity={90} tint={colors.lys ? 'light' : 'dark'} style={[StyleSheet.absoluteFill, { zIndex: -1, backgroundColor: colors.surface + 'ED' }]} />
        {children}
      </DraArk>
    </View>
  );
}

// Samme ramme som sangmenyen. Ruten eller Modal eier presentasjonen.
export function ValgArk({ children, lukk, last = false, rom = false }: {
  children: ReactNode; lukk: () => void; last?: boolean; rom?: boolean;
}) {
  const romark = useRomarkStil();
  const colors = useFarger();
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
        {ios && <BlurView pointerEvents="none" intensity={90} tint={colors.lys ? 'light' : 'dark'}
          style={[StyleSheet.absoluteFill, { zIndex: -1, backgroundColor: colors.surface + 'ED' }]} />}
        {children}
      </DraArk>
    </View>
  );
}

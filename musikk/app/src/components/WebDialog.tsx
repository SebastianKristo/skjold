import { lagStil } from '../tema';
import { type ReactNode, useEffect } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { Pressable } from './Trykk';
import { router } from 'expo-router';
import { useIsWide } from '../hooks';

/** På web med bred skjerm: arket vises som en dialog midt på (som i Spotify), med mørk bakgrunn bak. */
export const useWebDialog = () => {
  const wide = useIsWide();
  return Platform.OS === 'web' && wide;
};

export function WebDialog({ children, width = 460 }: { children: ReactNode; width?: number }) {
  const s = useStil();
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && router.back();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  return (
    <View style={s.root}>
      <Pressable style={StyleSheet.absoluteFill} onPress={() => router.back()} accessibilityLabel="Lukk" />
      <View style={[s.card, { width }]}>{children}</View>
    </View>
  );
}

const useStil = lagStil(colors => StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.6)', padding: 24 },
  card: { maxWidth: '100%', maxHeight: '86%', borderRadius: 16, overflow: 'hidden', backgroundColor: colors.lys ? colors.surface : '#211C2B', borderWidth: StyleSheet.hairlineWidth, borderColor: `rgba(${colors.blekk},0.12)`, shadowColor: '#000', shadowOpacity: 0.5, shadowRadius: 40, shadowOffset: { width: 0, height: 20 } },
}));

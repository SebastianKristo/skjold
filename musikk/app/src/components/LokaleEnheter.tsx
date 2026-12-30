import { useCallback } from 'react';
import { AppState, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { enhetsliste, LAN_SOK } from '../skjold/enheter';
import { useQuery } from '../hooks';
import { useFarger } from '../tema';
import { Icon } from './Icon';
import { Pressable } from './Trykk';
import { SectionHeader, T } from './ui';

export function LokaleEnheter() {
  const colors = useFarger();
  const { data, loading, reload } = useQuery(enhetsliste, [], LAN_SOK);
  useFocusEffect(useCallback(() => {
    if (!LAN_SOK) return;
    const id = setInterval(() => { if (AppState.currentState === 'active') reload(); }, 20000);
    return () => clearInterval(id);
  }, [reload]));
  const rom = data?.filter(r => r.status) ?? [];
  return (
    <View>
      <SectionHeader title="Skjold-enheter" action="Alle" onAction={() => router.navigate('/skjold' as never)} />
      {rom.map(r => (
        <Pressable key={r.vert} accessibilityRole="button"
          onPress={() => router.push(('/skjold-enhet?vert=' + encodeURIComponent(r.vert)) as never)}
          style={{ marginHorizontal: 16, minHeight: 52, flexDirection: 'row', gap: 12, alignItems: 'center' }}>
          <Icon name="speaker" size={22} color={colors.teal} />
          <T weight="semibold" style={{ flex: 1 }}>{r.navn}</T>
          <Icon name="chevronRight" size={16} color={colors.textDim} />
        </Pressable>
      ))}
      {!rom.length && <T size={14} color={colors.textDim} style={{ marginHorizontal: 16 }}>
        {!LAN_SOK ? 'Bruk mobilappen for å finne høyttalere på lokalnettet.' :
          loading ? 'Ser etter høyttalere på lokalnettet …' : 'Fant ingen høyttalere på dette nettet.'}
      </T>}
    </View>
  );
}

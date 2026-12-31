import { useCallback, useState } from 'react';
import { BackHandler, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { addToProject, openEntry } from '../actions';
import type { Entry } from '../core/types';
import { colors } from '../theme';
import { useBottomInset } from './layout';
import { IconButton, T } from './ui';
import { showActions } from './EntrySheet';
import { byttValg } from '../utvalg';

/** Lokalt utvalg for snarveier og delinger. Filer har sin egen verktøylinje. */
export function useFilvalg() {
  const [items, setItems] = useState<Entry[]>([]);
  const bottom = useBottomInset();
  const clear = useCallback(() => setItems([]), []);
  const active = items.length > 0;
  useFocusEffect(useCallback(() => clear, [clear]));
  useFocusEffect(useCallback(() => {
    if (!active) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { clear(); return true; });
    return () => sub.remove();
  }, [active, clear]));
  const toggle = (e: Entry) => setItems(old => byttValg(old, e).valgte);
  const selected = (e: Entry) => items.some(x => x.id === e.id);
  return {
    active,
    style: (e: Entry) => selected(e) ? { backgroundColor: colors.accentSoft, borderColor: colors.accent, borderWidth: 2, borderRadius: 14 } : undefined,
    handlers: (e: Entry) => ({
      onPress: () => active ? toggle(e) : openEntry(e),
      onLongPress: () => toggle(e),
      delayLongPress: 350,
      accessibilityState: { selected: selected(e) },
      accessibilityHint: active ? 'Endre markering' : 'Åpne. Hold inne for å markere.',
    }),
    bar: active ? (
      <View style={{ position: 'absolute', bottom: bottom + 8, alignSelf: 'center', maxWidth: '98%', flexDirection: 'row', alignItems: 'center', gap: 4, padding: 4, borderRadius: 30, backgroundColor: colors.card, borderColor: colors.accentLine, borderWidth: 1, elevation: 6 }}>
        <IconButton icon="close" label="Fjern markering" onPress={clear} />
        <T weight="semibold" accessibilityLiveRegion="polite" style={{ flexShrink: 1 }}>{items.length} valgt</T>
        <IconButton icon="project" label="Legg i prosjekt" onPress={async () => { if (await addToProject(items)) clear(); }} />
        {items.length === 1 && <IconButton icon="more" label="Handlinger for valgt fil" onPress={() => { const [e] = items; clear(); showActions(e!); }} />}
      </View>
    ) : null,
  };
}
export type Filvalg = ReturnType<typeof useFilvalg>;

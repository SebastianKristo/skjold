import { useFarger } from '../tema';
import { åpneSpiller } from '../nav';
import { SveipbarMini } from './SveipbarMini';
import { StyleSheet, View } from 'react-native';
import { Pressable } from './Trykk';
import { select, success, tap, thud } from '../haptics';
import { NativeTabs } from 'expo-router/unstable-native-tabs';
import { player, usePlayer, usePlayerValue } from '../player';
import { Cover, IconButton, T } from './ui';

/**
 * Minispilleren som `tabViewBottomAccessory`. Systemet tegner glasskapselen selv; vi fyller den.
 * Når fanelinjen er krympet (placement «inline») ligger den mellom fanene og søkeknappen og viser mindre.
 */
export function AccessoryPlayer() {
  const colors = useFarger();
  const placement = NativeTabs.BottomAccessory.usePlacement();
  const t = usePlayerValue((s) => s.queue[s.index]);
  const playing = usePlayerValue((s) => s.visPause);
  if (!t) return null;
  const inline = placement === 'inline';
  return (
    <SveipbarMini spor={t.id} style={{ flex: 1 }}>{avbryt => (
      <View style={s.row}>
        <Pressable style={s.main} onPress={avbryt ?? (() => åpneSpiller())} accessibilityRole="button" accessibilityLabel={avbryt ? 'Avbryt fjerning' : `Åpne spiller: ${t.title}`}>
          <Cover spiller coverId={t.coverId} seed={t.albumId ?? t.id} size={inline ? 28 : 34} rounded={inline ? 14 : 8} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <T weight="semibold" size={inline ? 13 : 14} numberOfLines={1}>{t.title}</T>
            {inline ? null : <T size={12} color={colors.textDim} numberOfLines={1}>{t.artist}</T>}
          </View>
        </Pressable>
        <IconButton icon={playing ? 'pause' : 'play'} label={playing ? 'Pause' : 'Spill av'} onPress={() => { tap(); void player.toggle(); }} />
        {inline ? null : <IconButton icon="next" label="Neste" onPress={() => { tap(); void player.next(); }} />}
      </View>)}
    </SveipbarMini>
  );
}

const s = StyleSheet.create({
  row: { flex: 1, flexDirection: 'row', alignItems: 'center', paddingLeft: 10, paddingRight: 4 },
  main: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, minWidth: 0 },
});

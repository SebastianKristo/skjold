import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { formatDuration } from '../hooks';
import { colors } from '../theme';
import { Pressable } from '../components/Trykk';
import { IconButton, T } from '../components/ui';

export type Transport = 'previous' | 'playpause' | 'next';

const tid = (sek: number) => formatDuration(sek * 1000) || '0:00';

export function Avspilling({ spiller, posisjon = 0, varighet = 0, direkte, spol, send }: {
  spiller: boolean; posisjon?: number; varighet?: number; direkte?: boolean;
  spol?: (sek: number) => void; send: (handling: Transport) => void;
}) {
  const [bredde, settBredde] = useState(0);
  const tidNa = Math.max(0, Math.min(posisjon, varighet));
  const hopp = (sek: number) => spol?.(Math.min(varighet, Math.max(0, sek)));
  return <>
    {varighet > 0 ? <Pressable trykk={false} disabled={!spol} style={{ justifyContent: 'center', minHeight: 44 }}
      onLayout={e => settBredde(e.nativeEvent.layout.width)}
      accessibilityRole={spol ? 'adjustable' : 'progressbar'} accessibilityLabel="Avspillingsposisjon"
      accessibilityValue={{ min: 0, max: varighet, now: tidNa, text: tid(tidNa) + ' av ' + tid(varighet) }}
      accessibilityActions={spol ? [{ name: 'increment' }, { name: 'decrement' }] : []}
      onAccessibilityAction={e => hopp(tidNa + (e.nativeEvent.actionName === 'increment' ? 10 : -10))}
      onPress={e => { if (bredde) hopp(varighet * e.nativeEvent.locationX / bredde); }}>
      <View pointerEvents="none">
        <View style={s.spor}><View style={{ width: `${100 * tidNa / varighet}%`, height: 6, backgroundColor: colors.textDim }} /></View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 }}>
          <T size={12} color={colors.textDim}>{tid(tidNa)}</T>
          <T size={12} color={colors.textDim}>−{tid(varighet - tidNa)}</T>
        </View>
      </View>
    </Pressable> : direkte ? <T size={12} color={colors.textDim}>Direkte · Radio</T> : null}
    <View style={s.rad}>
      <IconButton icon="prev" label="Forrige" size={26} onPress={() => send('previous')} />
      <IconButton style={s.spill} icon={spiller ? 'pause' : 'play'} label={spiller ? 'Pause' : 'Spill'}
        size={28} color={colors.bgDeep} onPress={() => send('playpause')} />
      <IconButton icon="next" label="Neste" size={26} onPress={() => send('next')} />
    </View>
  </>;
}

const s = StyleSheet.create({
  spor: { height: 6, backgroundColor: colors.text + '38', borderRadius: 3, overflow: 'hidden' },
  rad: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 24 },
  spill: { width: 56, height: 56, borderRadius: 28, backgroundColor: colors.text },
});

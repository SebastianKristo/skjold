import { lagStil, useFarger } from '../tema';
import { Platform, StyleSheet, View } from 'react-native';
import { useLinjedrag } from './useLinjedrag';
import { IconButton, T } from '../components/ui';
import { fonts } from '../theme';

import { EQ_MAKS } from './logikk';


export function EqBand({ hz, navn, verdi, sett, justerer }: { justerer: (aktiv: boolean) => void; hz: string; navn: string; verdi: number; sett: (v: number) => void }) {
  const s = useStil();
  const colors = useFarger();
  const stopp = () => justerer(false);
  const drag = useLinjedrag(2 * EQ_MAKS, x => sett(x - EQ_MAKS), () => justerer(true));
  const v = drag.verdi === null ? verdi : drag.verdi - EQ_MAKS;
  const pos = (v + EQ_MAKS) * 50 / EQ_MAKS;
  return <View style={s.rad}>
    <T size={12} color={colors.textDim} style={{ width: 52 }}>{hz}</T>
    <IconButton icon="minus" size={14} style={s.steg} label={'Mindre ' + navn} onPress={() => sett(v - 1)} />
    <View {...drag.handlers} onResponderTerminate={() => { drag.handlers.onResponderTerminate(); stopp(); }}
      onResponderRelease={e => { drag.handlers.onResponderRelease(e); stopp(); }} style={s.felt} accessible accessibilityRole="adjustable" accessibilityLabel={navn + ', ' + hz}
      accessibilityValue={{ min: -EQ_MAKS, max: EQ_MAKS, now: v, text: v + ' dB' }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={e => sett(v + (e.nativeEvent.actionName === 'increment' ? 1 : -1))}
    >
      <View pointerEvents="none" style={s.spor}>
        <View style={[s.fyll, { width: `${pos}%` }]} />
        <View style={[s.knott, { left: `${pos}%` }]} />
      </View>
    </View>
    <IconButton icon="plus" size={14} style={s.steg} label={'Mer ' + navn} onPress={() => sett(v + 1)} />
    <T size={12} weight="semibold" style={s.verdi}>{v > 0 ? '+' : ''}{v}</T>
  </View>;
}
const useStil = lagStil(colors => StyleSheet.create({
  rad: { flexDirection: 'row', alignItems: 'center' },
  steg: { width: 36, height: 42 },
  verdi: { fontFamily: fonts.mono, textAlign: 'right', minWidth: 28 },
  felt: { flex: 1, height: 44, justifyContent: 'center',
    ...Platform.select({ web: { touchAction: 'none' as const } }) },
  spor: { height: 4, borderRadius: 2, backgroundColor: colors.surface3 },
  fyll: { height: 4, backgroundColor: colors.gold, borderRadius: 2 },
  knott: { position: 'absolute', width: 14, height: 14, borderRadius: 7, top: -5, marginLeft: -7, backgroundColor: colors.text },
}));

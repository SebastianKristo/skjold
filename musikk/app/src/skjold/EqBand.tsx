import { useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, View, type GestureResponderEvent } from 'react-native';
import { IconButton, T } from '../components/ui';
import { colors, fonts } from '../theme';
import { select } from '../haptics';
import { EQ_MAKS } from './logikk';

const lengde = 144;
export function EqBand({ hz, navn, verdi, sett, justerer }: { justerer: (aktiv: boolean) => void; hz: string; navn: string; verdi: number; sett: (v: number) => void }) {
  const [drag, vis] = useState<number | null>(null);
  const topp = useRef(0);
  const aktiv = useRef(false);
  useEffect(() => () => {
    if (aktiv.current) justerer(false);
  }, [justerer]);
  function avslutt() {
    aktiv.current = false;
    justerer(false);
    vis(null);
  }
  const v = drag ?? verdi;
  const pos = (1 - v / EQ_MAKS) * lengde / 2;
  const les = (e: GestureResponderEvent) => Math.max(-EQ_MAKS, Math.min(EQ_MAKS,
    Math.round((1 - 2 * (e.nativeEvent.pageY - topp.current) / lengde) * EQ_MAKS)));
  return <View style={s.kolonne}>
    <T size={12} color={colors.gold} style={{ fontFamily: fonts.mono }}>{v > 0 ? '+' : ''}{v}</T>
    <IconButton icon="plus" size={16} label={'Mer ' + navn} onPress={() => sett(v + 1)} />
    <View style={s.felt} accessible accessibilityRole="adjustable" accessibilityLabel={navn + ', ' + hz}
      accessibilityValue={{ min: -EQ_MAKS, max: EQ_MAKS, now: v, text: v + ' dB' }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={e => sett(v + (e.nativeEvent.actionName === 'increment' ? 1 : -1))}
      onStartShouldSetResponderCapture={() => true} onResponderTerminationRequest={() => false}
      onResponderGrant={e => {
        aktiv.current = true;
        justerer(true);
        topp.current = e.nativeEvent.pageY - e.nativeEvent.locationY + 10;
        vis(les(e));
      }}
      onResponderMove={e => { const ny = les(e); if (ny === 0 && v !== 0) select(); vis(ny); }}
      onResponderTerminate={avslutt}
      onResponderRelease={e => { avslutt(); sett(les(e)); }}>
      <View pointerEvents="none" style={s.spor}>
        <View style={[s.fyll, { top: pos, bottom: 0 }]} />
        <View style={s.nullpunkt} />
        <View style={[s.knott, { top: pos - 10, backgroundColor: drag == null ? colors.text : colors.gold }]} />
      </View>
    </View>
    <IconButton icon="minus" size={16} label={'Mindre ' + navn} onPress={() => sett(v - 1)} />
    <T size={11} weight="semibold">{hz}</T>
    <T size={10} color={colors.textDim} style={{ textAlign: 'center' }}>{navn}</T>
  </View>;
}
const s = StyleSheet.create({
  kolonne: { flex: 1, alignItems: 'center', gap: 3 },
  felt: { width: 44, maxWidth: '100%', paddingVertical: 10, alignItems: 'center',
    ...Platform.select({ web: { touchAction: 'none' as const } }) },
  spor: { height: lengde, width: 14, borderRadius: 7, backgroundColor: colors.surface3 },
  nullpunkt: { position: 'absolute', top: lengde / 2, left: -5, width: 24, height: 1, backgroundColor: colors.textFaint },
  fyll: { position: 'absolute', width: 14, backgroundColor: colors.gold, borderRadius: 7 },
  knott: { position: 'absolute', width: 24, height: 20, borderRadius: 10, left: -5, borderColor: colors.surface, borderWidth: 2 },
});

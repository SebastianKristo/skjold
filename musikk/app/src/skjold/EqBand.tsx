import { lagStil, useFarger } from '../tema';
import { useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, View, type GestureResponderEvent } from 'react-native';
import { IconButton, T } from '../components/ui';
import { fonts } from '../theme';
import { select } from '../haptics';
import { EQ_MAKS } from './logikk';

const lengde = 120;
export function EqBand({ hz, navn, verdi, sett, justerer }: { justerer: (aktiv: boolean) => void; hz: string; navn: string; verdi: number; sett: (v: number) => void }) {
  const s = useStil();
  const colors = useFarger();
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
    <T size={12} color={colors.gold} style={[s.verdi, drag !== null && s.aktiv]}>{v > 0 ? '+' : ''}{v}</T>
    <IconButton icon="plus" size={16} style={s.steg} label={'Mer ' + navn} onPress={() => sett(v + 1)} />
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
        {[-6, 0, 6].map(db => <View key={db} style={[s.merke, { top: (1 - db / EQ_MAKS) * lengde / 2 }, !db && s.nullpunkt]} />)}
        <View style={[s.knott, { top: pos - 10, backgroundColor: drag == null ? colors.text : colors.gold }]} />
      </View>
    </View>
    <IconButton icon="minus" size={16} style={s.steg} label={'Mindre ' + navn} onPress={() => sett(v - 1)} />
    <T size={11} weight="semibold">{hz}</T>
    <T numberOfLines={1} adjustsFontSizeToFit size={10} color={colors.textDim} style={{ textAlign: 'center' }}>{navn}</T>
  </View>;
}
const useStil = lagStil(colors => StyleSheet.create({
  steg: { width: 32, height: 32, borderRadius: 16, backgroundColor: colors.surface2, marginVertical: 4 },
  verdi: { fontFamily: fonts.mono, textAlign: 'center', minWidth: 42, borderRadius: 12, paddingVertical: 4, overflow: 'hidden', backgroundColor: colors.gold + '14' },
  aktiv: { backgroundColor: colors.gold, color: colors.bgDeep },
  kolonne: { flex: 1, alignItems: 'center', gap: 3 },
  felt: { width: 44, maxWidth: '100%', paddingVertical: 10, alignItems: 'center',
    ...Platform.select({ web: { touchAction: 'none' as const } }) },
  spor: { height: lengde, width: 8, borderRadius: 4, backgroundColor: colors.surface3 },
  merke: { position: 'absolute', left: -7, width: 22, height: 1, backgroundColor: colors.text + '24' },
  nullpunkt: { left: -11, width: 30, backgroundColor: colors.text + '70' },
  fyll: { position: 'absolute', width: 8, backgroundColor: colors.gold, borderRadius: 4 },
  knott: { position: 'absolute', width: 26, height: 20, borderRadius: 10, left: -9, borderColor: colors.surface, borderWidth: 2 },
}));

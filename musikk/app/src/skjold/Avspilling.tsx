import { lagStil, useFarger } from '../tema';
import { useLinjedrag } from './useLinjedrag';
import { StyleSheet, View } from 'react-native';
import { formatDuration } from '../hooks';
import { IconButton, T } from '../components/ui';

export type Transport = 'previous' | 'playpause' | 'next';

const tid = (sek: number) => formatDuration(sek * 1000) || '0:00';

export function Avspilling({ spiller, posisjon = 0, varighet = 0, lyst = false, direkte, tidUnder, spol, send }: {
  spiller: boolean; posisjon?: number; varighet?: number; direkte?: boolean; tidUnder?: boolean; lyst?: boolean;
  spol?: (sek: number) => void; send: (handling: Transport) => void;
}) {
  const s = useStil();
  const colors = useFarger();
  const blekk = lyst ? '#0B0B0C' : colors.text;
  const tekst = lyst ? blekk : colors.textDim;
  const drag = useLinjedrag(varighet, spol);
  const tidNa = Math.max(0, Math.min(drag.verdi ?? posisjon, varighet));
  const hopp = (sek: number) => spol?.(Math.min(varighet, Math.max(0, sek)));
  return <>
    {varighet > 0 ? <View style={tidUnder ? {} : s.tidslinje}>
      {!tidUnder && <T size={12} color={tekst}>{tid(tidNa)}</T>}
      <View accessible {...drag.handlers} style={{ flex: tidUnder ? undefined : 1, justifyContent: 'center', minHeight: 44 }}
      accessibilityRole={spol ? 'adjustable' : 'progressbar'} accessibilityLabel="Avspillingsposisjon"
      accessibilityValue={{ min: 0, max: varighet, now: tidNa, text: tid(tidNa) + ' av ' + tid(varighet) }}
      accessibilityActions={spol ? [{ name: 'increment' }, { name: 'decrement' }] : []}
      onAccessibilityAction={e => hopp(tidNa + (e.nativeEvent.actionName === 'increment' ? 10 : -10))}
    >
        <View pointerEvents="none" style={[s.spor, { backgroundColor: blekk + '30' }]}>
          <View style={{ width: `${100 * tidNa / varighet}%`, height: 4, backgroundColor: tekst }}>
            {!!spol && !tidUnder && <View style={[s.knott, { borderColor: blekk, backgroundColor: lyst ? '#FFF4D8' : colors.bg }]} />}
          </View>
        </View>
      </View>
      {tidUnder ? <View pointerEvents="none" style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: -12 }}>
        <T size={12} color={tekst}>{tid(tidNa)}</T>
        <T size={12} color={tekst}>−{tid(varighet - tidNa)}</T>
      </View> : <T size={12} color={tekst}>{tid(varighet)}</T>}
    </View> : direkte ? <T size={12} color={tekst}>Direkte · Radio</T> : null}
    <View style={s.rad}>
      <IconButton icon="prev" color={blekk} label="Forrige" size={26} onPress={() => send('previous')} />
      <IconButton style={[s.spill, lyst && { backgroundColor: '#FFF0CB' }]} icon={spiller ? 'pause' : 'play'} label={spiller ? 'Pause' : 'Spill'}
        size={28} color={lyst ? '#0B0B0C' : colors.bgDeep} onPress={() => send('playpause')} />
      <IconButton icon="next" color={blekk} label="Neste" size={26} onPress={() => send('next')} />
    </View>
  </>;
}

const useStil = lagStil(colors => StyleSheet.create({
  tidslinje: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  spor: { height: 4, borderRadius: 2 },
  knott: { position: 'absolute', right: -5, top: -3, width: 10, height: 10, borderWidth: 3, borderRadius: 5 },
  rad: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 24 },
  spill: { width: 48, height: 48, borderRadius: 24, backgroundColor: colors.text },
}));

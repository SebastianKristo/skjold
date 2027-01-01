import { type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { lagStil, useFarger } from '../tema';
import { Icon } from '../components/Icon';
import { Pressable } from '../components/Trykk';
import { T } from '../components/ui';
import { Produktbilde } from './Produktbilde';

export function Overskrift({ tittel, info, barn }: { tittel: string; info?: string; barn?: ReactNode }) {
  const c = useFarger();
  return <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
    <T accessibilityRole="header" size={21} weight="bold" style={{ flexGrow: 1, letterSpacing: -0.5 }}>{tittel}</T>
    {info ? <T size={13} color={c.textDim}>{info}</T> : null}
    {barn}
  </View>;
}

type Kort = {
  navn: string; modell: string; produkt?: string; type?: string;
  status: string; spiller?: boolean; fremhevet?: boolean; valgt?: boolean; utilgjengelig?: boolean;
  apne: () => void; utvidet?: boolean; handling?: ReactNode; children?: ReactNode;
};

export function Enhetskort({ navn, modell, produkt, type, status, spiller, fremhevet, valgt, utilgjengelig,
  apne, utvidet, handling, children }: Kort) {
  const c = useFarger();
  const s = useRomstil();
  return <View style={[s.kort, valgt && { borderColor: c.gold }]}>
    {spiller && <LinearGradient pointerEvents="none" colors={fremhevet
      ? (c.lys ? ['#FFB48B', '#FFE2D4', '#FFF5EF'] : ['#E77A4D', '#753B33', '#281F23'])
      : [c.romStart, c.romSlutt]}
      start={{ x: 0.77, y: 0 }} end={{ x: 0.52, y: 0.95 }} style={StyleSheet.absoluteFill} />}
    <View style={s.rad}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: utvidet, selected: valgt }}
        onPress={apne} style={({ pressed }) => [s.rad, { flex: 1, paddingVertical: 10, opacity: pressed ? 0.65 : 1 }]}>
        {!fremhevet && <Produktbilde navn={navn} produkt={produkt} type={type} bredde={62} hoyde={52} />}
        <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
          <T weight="bold" size={fremhevet ? 24 : 18} numberOfLines={2} style={{ letterSpacing: -0.4 }}>{navn}</T>
          <T size={13} color={fremhevet ? c.text : utilgjengelig ? c.textFaint : c.textDim} numberOfLines={2}>{fremhevet ? modell : [modell, status].filter(Boolean).join(' · ')}</T>
        </View>
        {fremhevet && <View style={s.status}>
          <Icon name="waves" size={15} color="#FFFFFF" />
          <T weight="semibold" size={12} color="#FFFFFF">{status}</T>
        </View>}
        <Icon name={utvidet === undefined ? 'chevronRight' : utvidet ? 'chevronUp' : 'chevronDown'} size={17} color={c.textDim} />
      </Pressable>
      {handling}
    </View>
    {fremhevet && <Pressable accessibilityLabel={navn} accessibilityRole="button" onPress={apne} style={{ alignItems: 'center', overflow: 'hidden' }}>
      <Produktbilde navn={navn} produkt={produkt} bredde={264} hoyde={92} />
    </Pressable>}
    {children}
  </View>;
}

export const useRomstil = lagStil(c => StyleSheet.create({
  liste: { width: '100%', maxWidth: 760, alignSelf: 'center', paddingHorizontal: 16, marginTop: 20, gap: 12 },
  kort: { paddingHorizontal: 14, borderRadius: 22, overflow: 'hidden', backgroundColor: c.surface,
    borderWidth: 1, borderColor: c.text + '0F' },
  rad: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  status: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: '#33161099', borderRadius: 20, paddingHorizontal: 10, paddingVertical: 7 },
  knapp: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 44,
    borderRadius: 22, paddingHorizontal: 14, backgroundColor: c.surface2 },
}));

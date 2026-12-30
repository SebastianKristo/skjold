import { lagStil, useFarger } from '../tema';
import { useState } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import { androidNavHoyde, faneVisning } from '../brettLayout';
import { select } from '../haptics';
import { radius } from '../theme';
import { Icon, type IconName } from './Icon';
import { Pressable } from './Trykk';
import { T } from './ui';

type Fane = { label: string; icon: IconName };
export const flytendeBredde = { width: '94%', maxWidth: 540, alignSelf: 'center' } as const;


export function FlytendeFaner({ faner, aktiv, velg }: {
  faner: Fane[]; aktiv: number; velg: (i: number) => void;
}) {
  const s = useStil();
  const colors = useFarger();
  const { fontScale } = useWindowDimensions();
  const [bredde, maal] = useState(0);
  const modus = faneVisning(bredde, fontScale);
  function knapp({ label, icon }: Fane, i: number) {
    const valgt = aktiv === i;
    const sok = icon === 'search';
    const tekst = !sok && (modus === 'tekst' || (valgt && modus === 'kompakt'));
    const farge = sok ? (valgt ? (colors.lys ? colors.bgDeep : '#39110E') : (colors.lys ? colors.accent : '#FFB4AA')) : valgt ? colors.accent : colors.faneDempet;
    return <Pressable key={icon} accessibilityRole="tab" accessibilityLabel={label} accessibilityState={{ selected: valgt }}
      onPress={() => { if (!valgt) select(); velg(i); }}
      style={[s.knapp, sok ? s.sok : s.fane, tekst && s.etikett, valgt && (sok ? s.sokValgt : s.valgt)]}>
      {(valgt || !tekst) && <Icon name={icon} color={farge} size={sok ? 25 : 20} strokeWidth={sok ? 2 : 2.4} />}
      {tekst && <T size={13} weight="semibold" numberOfLines={1} adjustsFontSizeToFit color={farge}
        style={{ flexShrink: 1 }}>{label}</T>}
    </Pressable>;
  }
  return <View style={s.rad} accessibilityRole="tablist" onLayout={e => maal(e.nativeEvent.layout.width)}>
    <View style={s.gruppe}>{faner.map((f,i) => f.icon !== 'search' && knapp(f,i))}</View>
    {faner.map((f,i) => f.icon === 'search' && knapp(f,i))}
  </View>;
}

const useStil = lagStil(colors => StyleSheet.create({
  rad: { ...flytendeBredde, height: androidNavHoyde, flexDirection: 'row', gap: 8 },
  gruppe: { flex: 1, flexDirection: 'row', padding: 6, backgroundColor: colors.surface2, borderRadius: radius.pill, elevation: 10 },
  knapp: { flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center', borderRadius: radius.pill, overflow: 'hidden' },
  fane: { minWidth: 44, flexGrow: 1, flexShrink: 1 },
  etikett: { paddingHorizontal: 7 },
  valgt: { backgroundColor: colors.faneValgt },
  sok: { width: androidNavHoyde, borderRadius: 20, backgroundColor: colors.lys ? colors.faneValgt : '#59332F', elevation: 10 },
  sokValgt: { backgroundColor: colors.accent },
}));

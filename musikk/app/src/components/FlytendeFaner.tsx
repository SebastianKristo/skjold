import { useState } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import { androidNavHoyde, faneVisning } from '../brettLayout';
import { select } from '../haptics';
import { colors, radius } from '../theme';
import { Icon, type IconName } from './Icon';
import { Pressable } from './Trykk';
import { T } from './ui';

type Fane = { label: string; icon: IconName };
export const flytendeBredde = { width: '94%', maxWidth: 540, alignSelf: 'center' } as const;
export const fanefarger = { flate: '#111619', markert: '#362120', lys: colors.accent, dempet: '#AFB6BE', sok: '#E1E7EE' } as const;
const { flate, markert, lys, dempet } = fanefarger;

export function FlytendeFaner({ faner, aktiv, velg }: {
  faner: Fane[]; aktiv: number; velg: (i: number) => void;
}) {
  const { fontScale } = useWindowDimensions();
  const [bredde, maal] = useState(0);
  const modus = faneVisning(bredde, fontScale);
  function knapp({ label, icon }: Fane, i: number) {
    const valgt = aktiv === i;
    const sok = icon === 'search';
    const tekst = !sok && (modus === 'tekst' || (valgt && modus === 'kompakt'));
    const farge = valgt ? lys : sok ? fanefarger.sok : dempet;
    return <Pressable key={icon} accessibilityRole="tab" accessibilityLabel={label} accessibilityState={{ selected: valgt }}
      onPress={() => { if (!valgt) select(); velg(i); }}
      style={[s.knapp, sok ? s.sok : s.fane, tekst && s.etikett, valgt && s.valgt]}>
      {(valgt || !tekst) && <Icon name={icon} color={farge} size={sok ? 25 : 20} strokeWidth={2.4} />}
      {tekst && <T size={13} weight="semibold" numberOfLines={1} adjustsFontSizeToFit color={farge}
        style={{ flexShrink: 1 }}>{label}</T>}
    </Pressable>;
  }
  return <View style={s.rad} accessibilityRole="tablist" onLayout={e => maal(e.nativeEvent.layout.width)}>
    <View style={s.gruppe}>{faner.map((f,i) => f.icon !== 'search' && knapp(f,i))}</View>
    {faner.map((f,i) => f.icon === 'search' && knapp(f,i))}
  </View>;
}

const s = StyleSheet.create({
  rad: { ...flytendeBredde, height: androidNavHoyde, flexDirection: 'row', gap: 8 },
  gruppe: { flex: 1, flexDirection: 'row', padding: 6, backgroundColor: flate, borderRadius: radius.pill, elevation: 10 },
  knapp: { flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center', borderRadius: radius.pill, overflow: 'hidden' },
  fane: { minWidth: 44, flexGrow: 1, flexShrink: 1 },
  etikett: { paddingHorizontal: 7 },
  valgt: { backgroundColor: markert },
  sok: { width: androidNavHoyde, backgroundColor: flate, elevation: 10 },
});

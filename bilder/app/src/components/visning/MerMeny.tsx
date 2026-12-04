import { useEffect, useRef, useState } from 'react';
import { Animated, Platform, StyleSheet, View } from 'react-native';
import { Pressable } from '../Trykk';
import { colors } from '../../theme';
import { Glass } from '../Glass';
import { Icon, type IconName } from '../Icon';
import { T } from '../ui';

// «…»-menyen i visningen: en glassmeny under knappen øverst til høyre. Øverst en rad med tre store valg
// (Kopier, Dupliser, Skjul), så en liste. Valg med › åpner en undermeny i samme glassflate.

export type MenyValg = { id: string; tittel: string; icon: IconName; under?: MenyValg[]; fare?: boolean; undertekst?: string };

export function MerMeny({ topp, hoyre = 12, rad, valg, onVelg, onLukk }: {
  /** `hoyre`: avstand fra høyre kant (på brede skjermer står menyen til venstre for infopanelet). */
  topp: number; hoyre?: number; rad: MenyValg[]; valg: MenyValg[]; onVelg: (id: string) => void; onLukk: () => void;
}) {
  const [under, setUnder] = useState<MenyValg | null>(null);
  const inn = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.spring(inn, { toValue: 1, useNativeDriver: Platform.OS !== 'web', friction: 8, tension: 120 }).start();
  }, [inn]);
  const velg = (v: MenyValg) => {
    if (v.under) { setUnder(v); return; }
    onLukk();
    onVelg(v.id);
  };
  const liste = under ? under.under ?? [] : valg;
  const skala = inn.interpolate({ inputRange: [0, 1], outputRange: [0.86, 1] });
  return (
    <View style={StyleSheet.absoluteFill}>
      <Pressable style={StyleSheet.absoluteFill} onPress={onLukk} accessibilityLabel="Lukk menyen" />
      <Animated.View style={[s.plass, { top: topp, right: hoyre, opacity: inn, transform: [{ scale: skala }] }]}>
        <Glass radius={26} strong style={s.flate}>
          {under ? (
            <Pressable onPress={() => setUnder(null)} accessibilityRole="button" accessibilityLabel="Tilbake" style={(st) => [s.linje, s.tilbake, st.pressed && s.trykket]}>
              <Icon name="chevronLeft" size={18} color="#fff" strokeWidth={2.2} />
              <T weight="semibold" size={15} color="#fff" style={{ flex: 1 }}>{under.tittel}</T>
            </Pressable>
          ) : (
            <View style={s.rad}>
              {rad.map((v) => (
                <Pressable key={v.id} onPress={() => velg(v)} accessibilityRole="button" accessibilityLabel={v.tittel} style={(st) => [s.flis, st.pressed && s.trykket]}>
                  <Icon name={v.icon} size={21} color="#fff" />
                  <T size={12} weight="medium" color="#fff" numberOfLines={1}>{v.tittel}</T>
                </Pressable>
              ))}
            </View>
          )}
          <View style={s.skille} />
          {liste.map((v, i) => (
            <Pressable key={v.id} onPress={() => velg(v)} accessibilityRole="menuitem" accessibilityLabel={v.tittel}
              style={(st) => [s.linje, i < liste.length - 1 && s.linjeKant, st.pressed && s.trykket, (st as { hovered?: boolean }).hovered && s.trykket]}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <T size={15} color={v.fare ? colors.danger : '#fff'} numberOfLines={1}>{v.tittel}</T>
                {v.undertekst ? <T size={12} color="rgba(242,242,238,0.6)" numberOfLines={1}>{v.undertekst}</T> : null}
              </View>
              {v.under ? <Icon name="chevronRight" size={16} color="rgba(242,242,238,0.6)" strokeWidth={2.2} /> : <Icon name={v.icon} size={19} color={v.fare ? colors.danger : '#fff'} />}
            </Pressable>
          ))}
        </Glass>
      </Animated.View>
    </View>
  );
}

const s = StyleSheet.create({
  plass: { position: 'absolute', width: 286, transformOrigin: 'top right' } as never,
  flate: { paddingVertical: 6 },
  rad: { flexDirection: 'row', gap: 6, paddingHorizontal: 8, paddingTop: 4, paddingBottom: 6 },
  flis: { flex: 1, height: 66, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.08)', alignItems: 'center', justifyContent: 'center', gap: 6 },
  skille: { height: 6 },
  linje: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 46, paddingHorizontal: 18, paddingVertical: 8 },
  linjeKant: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: 'rgba(255,255,255,0.12)' },
  tilbake: { gap: 8 },
  trykket: { backgroundColor: 'rgba(255,255,255,0.08)' },
});

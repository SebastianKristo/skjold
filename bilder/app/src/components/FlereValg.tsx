import { Modal, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Pressable } from './Trykk';
import { Icon } from './Icon';
import { T } from './ui';
import type { SelAction } from './SelectionBar';

// Android: samlet ark på telefon, flytende meny over handlingsraden på brede skjermer.
export function FlereValg({ actions, lukk, velg }: {
  actions: SelAction[];
  lukk: () => void;
  velg: (handling: SelAction) => void;
}) {
  const { width, height, fontScale } = useWindowDimensions();
  const kant = useSafeAreaInsets();
  const bred = width >= 600;
  const snarveier = actions.filter(a => a.icon === 'link' || a.icon === 'download');
  const delt = snarveier.length === 2 && width >= 350 && fontScale <= 1.2;
  const liste = delt ? actions.filter(a => !snarveier.includes(a)) : actions;
  const rad = (a: SelAction, snarvei: boolean) => (
    <Pressable key={a.label} accessibilityRole="button" onPress={() => velg(a)}
      style={({ pressed }) => [s.rad, snarvei && s.snarvei, pressed && s.trykket]}>
      <Icon name={a.icon} size={23} color={a.danger ? '#ffb4ad' : '#ffb49f'} />
      <T weight="medium" size={15} color={a.danger ? '#ffb4ad' : '#fff4f1'}
        style={snarvei ? { textAlign: 'center' } : { flex: 1 }}>{a.label}</T>
    </Pressable>
  );
  return (
    <Modal transparent animationType="fade" statusBarTranslucent onRequestClose={lukk}>
      <View style={[s.bakgrunn, { paddingTop: kant.top + 12, paddingHorizontal: Math.max(kant.left, kant.right) },
        bred && { paddingBottom: kant.bottom + (height > 510 ? 96 : 12) }]}>
        <Pressable accessible={false} haptikk={false} trykk={false} onPress={lukk} style={StyleSheet.absoluteFill} />
        <View style={[s.ark, bred && s.bred, { paddingBottom: bred ? 14 : kant.bottom + 16 }]}>
          <View style={s.topp}>
            <T accessibilityRole="header" weight="semibold" size={22} style={{ flex: 1 }}>Flere valg</T>
            <Pressable accessibilityLabel="Lukk" accessibilityRole="button" onPress={lukk} style={s.lukk}>
              <Icon name="close" size={22} />
            </Pressable>
          </View>
          <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={{ gap: 10 }}>
            {delt && <View style={[s.gruppe, { flexDirection: 'row' }]}>{snarveier.map(a => rad(a, true))}</View>}
            {liste.length > 0 && <View style={s.gruppe}>{liste.map(a => rad(a, false))}</View>}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  bakgrunn: { flex: 1, justifyContent: 'flex-end', alignItems: 'center', backgroundColor: 'rgba(0,0,0,0.4)' },
  ark: { width: '100%', flexShrink: 1, backgroundColor: '#292529', borderTopLeftRadius: 32, borderTopRightRadius: 32, padding: 16, gap: 14, elevation: 12 },
  bred: { width: 348, borderRadius: 32, padding: 14 },
  topp: { flexDirection: 'row', alignItems: 'center', paddingLeft: 8, gap: 8 },
  lukk: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', backgroundColor: '#403b3f', borderRadius: 22 },
  gruppe: { gap: 3, borderRadius: 23, overflow: 'hidden' },
  rad: { backgroundColor: '#3b3539', flexDirection: 'row', alignItems: 'center', gap: 16, minHeight: 58, paddingVertical: 12, paddingHorizontal: 18, borderRadius: 5 },
  snarvei: { flex: 1, flexDirection: 'column', justifyContent: 'center', gap: 7, minHeight: 82, backgroundColor: '#59362f', paddingHorizontal: 8 },
  trykket: { backgroundColor: '#70463b', borderRadius: 18 },
});

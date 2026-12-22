import { Platform, ScrollView, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { createAlbum } from '../actions';
import { useFarger } from '../Palett';
import { plussGrupper, type PlussId } from '../plussValg';
import { select } from '../store';
import { colors } from '../theme';
import { Ark } from './Ark';
import { Icon } from './Icon';
import { Pressable } from './Trykk';
import { T } from './ui';

/**
 * «+»: arket som glir opp fra bunnen. «Lag nytt» (album) og «Hent bilder» (backup eller opplasting, og velg bilder).
 * Arket lukker seg helt før handlingen kjøres, så dialogen for nytt album kan vises.
 */
export function PlussArk({ apen, onLukk }: { apen: boolean; onLukk: () => void }) {
  const colors = useFarger();
  const kjor: Record<PlussId, () => void> = {
    album: () => void createAlbum(),
    backup: () => router.navigate('/backup' as never),
    velg: () => select.start(),
  };
  return (
    <Ark apen={apen} onLukk={onLukk} etikett="Legg til">
      {(lukk) => Platform.OS === 'android' ? (
        <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 12 }}>
          <T size={27} weight="semibold" style={{ marginBottom: 16 }}>Legg til</T>
          <View style={{ gap: 3, borderRadius: 24, overflow: 'hidden' }}>
            {plussGrupper(false).flatMap(g => g.valg).map(v => (
              <Pressable key={v.id} accessibilityRole="button" onPress={() => lukk(kjor[v.id])}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 14, borderRadius: 5, padding: 16, backgroundColor: '#363337' }}>
                <Icon name={v.icon} color="#ffc0af" size={22} />
                <View style={{ flex: 1, gap: 3 }}>
                  <T weight="semibold" size={14}>{v.id === 'album' ? 'Nytt album' : v.tittel}</T>
                  <T size={12} color="#cdc5c4">{v.undertekst}</T>
                </View>
                <Icon name="chevronRight" size={18} color="#cdc5c4" />
              </Pressable>
            ))}
          </View>
        </ScrollView>
      ) : plussGrupper(Platform.OS === 'web').map((g, i) => (
        <View key={g.tittel} style={[s.gruppe, i > 0 && s.skille]} accessibilityRole="menu">
          <T mono size={11.5} color={colors.dim} style={s.gruppeTittel} accessibilityRole="header">{g.tittel.toUpperCase()}</T>
          {g.valg.map((v) => (
            <Pressable key={v.id} onPress={() => lukk(kjor[v.id])} accessibilityRole="menuitem" accessibilityLabel={v.tittel} accessibilityHint={v.undertekst}
              style={(st) => [s.rad, (st.pressed || (st as { hovered?: boolean }).hovered) && s.radTrykket]}>
              <View style={[s.radIkon, { backgroundColor: colors.accentSoft }]}><Icon name={v.icon} size={20} color={colors.accent} /></View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <T size={15.5} weight="medium" numberOfLines={1}>{v.tittel}</T>
                <T size={12.5} color={colors.dim} numberOfLines={1}>{v.undertekst}</T>
              </View>
            </Pressable>
          ))}
        </View>
      ))}
    </Ark>
  );
}

const s = StyleSheet.create({
  gruppe: { paddingHorizontal: 8, paddingBottom: 6 },
  skille: { marginTop: 4, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(255,255,255,0.14)' },
  gruppeTittel: { letterSpacing: 1.2, paddingHorizontal: 12, marginBottom: 4 },
  rad: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 56, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 16 },
  radTrykket: { backgroundColor: 'rgba(255,255,255,0.08)' },
  radIkon: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.accentSoft },
});

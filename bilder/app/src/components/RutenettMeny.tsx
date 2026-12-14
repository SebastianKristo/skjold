import { StyleSheet, View } from 'react-native';
import { Pressable } from './Trykk';
import { settRutenettvalg, useGridLevel, useRutenettvalg, zoomGrid, MAX_LEVEL } from '../grid';
import { colors } from '../theme';
import type { Utforming } from '../utforming';
import { Icon, type IconName } from './Icon';
import { T } from './ui';
import { useBibliotekFilter } from '../bibliotekFilter';
import { beskrivelse, erAktiv } from '../bibliotekFilterLogikk';

// «⋯»-menyen over rutenettet på nettbrett: tilpass rutenettet (datoer, utvalgte bilder), utformingen
// (dag, uke eller måned), filter og sortering (åpner arket i Søk; FilterBrikker.tsx) og størrelsen på rutene. Valgene huskes på enheten (grid.ts).

const UTFORMINGER: { value: Utforming; label: string; icon: IconName }[] = [
  { value: 'dag', label: 'Dag', icon: 'calendar' },
  { value: 'uke', label: 'Uke', icon: 'grid' },
  { value: 'maned', label: 'Måned', icon: 'list' },
];

function Valg({ label, icon, paa, onPress, rolle = 'checkbox' }: { label: string; icon: IconName; paa: boolean; onPress: () => void; rolle?: 'checkbox' | 'radio' }) {
  return (
    <Pressable onPress={onPress} accessibilityRole={rolle} accessibilityState={{ checked: paa }}
      style={(st) => [s.valg, (st.pressed || (st as { hovered?: boolean }).hovered) && { backgroundColor: 'rgba(255,255,255,0.08)' }]}>
      <View style={s.hake}>{paa ? <Icon name="check" size={16} color={colors.gold} strokeWidth={2.6} /> : null}</View>
      <Icon name={icon} size={19} color={colors.text} />
      <T size={15.5} weight="medium" style={{ flex: 1 }}>{label}</T>
    </Pressable>
  );
}

export function RutenettMeny({ topp, hoyre, onLukk, onFiltre }: { topp: number; hoyre: number; onLukk: () => void; onFiltre?: () => void }) {
  const v = useRutenettvalg();
  const lvl = useGridLevel();
  const fv = useBibliotekFilter();
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      <Pressable style={StyleSheet.absoluteFill} onPress={onLukk} accessibilityLabel="Lukk menyen" />
      <View style={[s.meny, { top: topp, right: hoyre }]} accessibilityViewIsModal accessibilityRole="menu">
        <T size={13} weight="semibold" color={colors.dim} style={s.kicker}>Tilpass rutenettet</T>
        <Valg label="Vis datoer i rutenettet" icon="calendar" paa={v.visDatoer} onPress={() => settRutenettvalg({ visDatoer: !v.visDatoer })} />
        <Valg label="Utvalgte bilder" icon="star" paa={v.utvalgte} onPress={() => settRutenettvalg({ utvalgte: !v.utvalgte })} />
        <View style={s.skille} />
        <T size={13} weight="semibold" color={colors.dim} style={s.kicker}>Utforming</T>
        {UTFORMINGER.map((u) => (
          <Valg key={u.value} label={u.label} icon={u.icon} rolle="radio" paa={v.utforming === u.value} onPress={() => settRutenettvalg({ utforming: u.value })} />
        ))}
        <View style={s.skille} />
        {onFiltre ? (
          <>
            {/* Filter og sortering ligger i Søk (FilterBrikker): åpner Søk med arket, og viser hva som er valgt der. */}
            <Pressable onPress={onFiltre} accessibilityRole="button" accessibilityLabel={`Filtrer og sorter i Søk. Valgt: ${beskrivelse(fv)}`}
              style={(st) => [s.valg, { height: 58 }, (st.pressed || (st as { hovered?: boolean }).hovered) && { backgroundColor: 'rgba(255,255,255,0.08)' }]}>
              <View style={s.hake}>{erAktiv(fv) ? <View style={s.prikk} /> : null}</View>
              <Icon name="sliders" size={19} color={colors.text} />
              <View style={{ flex: 1 }}>
                <T size={15.5} weight="medium">Filtrer og sorter i Søk</T>
                <T size={12.5} color={erAktiv(fv) ? colors.gold : colors.dim} numberOfLines={1}>{beskrivelse(fv)}</T>
              </View>
              <Icon name="chevronRight" size={16} color={colors.dim} />
            </Pressable>
            <View style={s.skille} />
          </>
        ) : null}
        <View style={s.storrelse}>
          <T size={15.5} weight="medium" style={{ flex: 1, paddingLeft: 6 }}>Størrelse</T>
          <Pressable onPress={() => zoomGrid('out')} disabled={lvl >= MAX_LEVEL} style={[s.zoom, lvl >= MAX_LEVEL && { opacity: 0.35 }]} accessibilityRole="button" accessibilityLabel="Mindre bilder">
            <Icon name="minus" size={18} color={colors.text} />
          </Pressable>
          <Pressable onPress={() => zoomGrid('in')} disabled={lvl <= 0} style={[s.zoom, lvl <= 0 && { opacity: 0.35 }]} accessibilityRole="button" accessibilityLabel="Større bilder">
            <Icon name="plus" size={18} color={colors.text} />
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  meny: {
    position: 'absolute', width: 300, paddingVertical: 8, paddingHorizontal: 6, borderRadius: 24,
    backgroundColor: 'rgba(30,30,32,0.97)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.10)',
    shadowColor: '#000', shadowOpacity: 0.55, shadowRadius: 26, shadowOffset: { width: 0, height: 10 }, elevation: 12,
  },
  kicker: { paddingHorizontal: 14, paddingTop: 8, paddingBottom: 6 },
  valg: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 46, paddingHorizontal: 8, borderRadius: 14 },
  hake: { width: 20, alignItems: 'center' },
  prikk: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.gold },
  skille: { height: StyleSheet.hairlineWidth, backgroundColor: 'rgba(255,255,255,0.14)', marginVertical: 6, marginHorizontal: 10 },
  storrelse: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 50, paddingHorizontal: 8 },
  zoom: { width: 38, height: 38, borderRadius: 19, backgroundColor: 'rgba(255,255,255,0.10)', alignItems: 'center', justifyContent: 'center' },
});

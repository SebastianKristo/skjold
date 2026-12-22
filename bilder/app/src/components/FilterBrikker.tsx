import { useFarger } from '../Palett';
import { useEffect, useRef, type ComponentRef } from 'react';
import { Platform, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Pressable } from './Trykk';
import { nullstillFilter, settFilter, settSortering, useBibliotekFilter } from '../bibliotekFilter';
import { filterForskyvning, beskrivelse, erAktiv, FILTRE, SORTERINGER, sorteringValg } from '../bibliotekFilterLogikk';
import { colors, fonts, space } from '../theme';
import { Ark } from './Ark';
import { Icon, type IconName } from './Icon';
import { Chip, T } from './ui';
import { useFold } from './layout';

// Filtrene og sorteringen i Søk-fanen, under søkefeltet: en rad med brikker («Alle», «Bilder», «Skjermbilder» …) som
// kan rulles sidelengs, med sorteringen først og «Nullstill» rett etter den når noe er valgt (synlig også på telefon).
// Uten søkeord viser Søk tidslinjen med filteret; med søkeord gjelder valget for treffene. Arket (FilterArk) har alt
// samlet, og åpnes fra sorteringsbrikken og fra «⋯»-menyen på Hjem (iPad). Valget huskes på enheten (bibliotekFilter.ts).

/** Høyden på raden med brikker (med luft over og under). */
export const FILTER_H = 52;

function Brikke({ tekst, ikon, paa, onPress, pil, etikett, onPlass }: { tekst: string; ikon?: IconName; paa: boolean; onPress: () => void; pil?: boolean; etikett?: string; onPlass?: (slutt: number) => void }) {
  const colors = useFarger();
  return (
    <Pressable onPress={onPress} onLayout={onPlass ? (e) => onPlass(e.nativeEvent.layout.x + e.nativeEvent.layout.width) : undefined} accessibilityRole={pil ? 'button' : 'radio'} accessibilityState={pil ? undefined : { checked: paa }} accessibilityLabel={etikett ?? tekst}
      style={(st) => [s.brikke, paa && { backgroundColor: colors.gold, borderColor: colors.gold }, !paa && (st.pressed || (st as { hovered?: boolean }).hovered) && s.brikkeHover]}>
      {ikon ? <Icon name={ikon} size={15} color={paa ? colors.bg : colors.dim} strokeWidth={2} /> : null}
      <T size={13} weight={paa ? 'semibold' : 'medium'} color={paa ? colors.bg : colors.text} numberOfLines={1}>{tekst}</T>
      {pil ? <Icon name="chevronDown" size={14} color={paa ? colors.bg : colors.dim} strokeWidth={2} /> : null}
    </Pressable>
  );
}

export function FilterBrikker({ marg, onApne, relevans }: { relevans?: boolean; marg: number; onApne: () => void }) {
  const colors = useFarger();
  const v = useBibliotekFilter();
  const sort = sorteringValg(v.sortering);
  // Den valgte brikken skal synes, også når raden tegnes på nytt (etter at filteret er byttet) eller appen åpnes.
  const rulle = useRef<ComponentRef<typeof ScrollView>>(null);
  const plass = useRef<Partial<Record<string, number>>>({});
  const bredde = useRef(0);
  const rullTilValg = () => {
    const slutt = plass.current[v.filter];
    if (slutt === undefined || !bredde.current) return;
    rulle.current?.scrollTo({ x: filterForskyvning(v.filter, slutt, bredde.current, marg), animated: false });
  };
  useEffect(rullTilValg, [v.filter, marg]);
  const fold = useFold();
  if (Platform.OS === 'web') {
    const tegn = {all:'', image:'image', video:'videocam', screenshot:'screenshot', live:'motion_photos_on',
      selfie:'face', favorite:'favorite', raw:'raw_on', panorama:'panorama', no_location:'location_off'};
    return <div className="chips">
      <button onClick={onApne} title="Filtrer og sorter"><i>swap_vert</i>{relevans ? 'Beste treff' : sort.kort}<i>expand_more</i></button>
      {erAktiv(v) && <button onClick={nullstillFilter}><i>close</i>Nullstill</button>}<b/>
      {FILTRE.map(f => <button key={f.id} aria-pressed={v.filter === f.id} onClick={() => settFilter(f.id)}>
        {tegn[f.id] && <i>{tegn[f.id]}</i>}{f.navn}
      </button>)}
    </div>;
  }
  if (fold) return <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center', marginHorizontal: marg, height: FILTER_H }}>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 5 }}>
      {FILTRE.filter((f, i) => i < 4 || f.id === v.filter).map(f =>
        <Chip key={f.id} tonal label={f.navn} active={v.filter === f.id} onPress={() => settFilter(f.id)} />)}
    </ScrollView>
    <Brikke tekst={relevans ? 'Beste treff' : sort.kort} ikon="sort" paa={false} pil onPress={onApne} />
  </View>;
  return (
    <View style={s.rad}>
      <ScrollView ref={rulle} onLayout={e => { bredde.current = e.nativeEvent.layout.width; rullTilValg(); }} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={[s.innhold, { paddingHorizontal: marg }]}
        accessibilityRole="radiogroup" accessibilityLabel={`Filtrer og sorter. Valgt: ${beskrivelse(v)}`}>
        <Brikke tekst={relevans ? 'Beste treff' : sort.kort} ikon="sort" paa={v.sortering !== 'newest'} pil onPress={onApne} etikett={`Sortering: ${relevans ? 'Beste treff' : sort.navn}. Endre`} />
        {erAktiv(v) ? (
          <Pressable onPress={nullstillFilter} accessibilityRole="button" accessibilityLabel="Nullstill filter og sortering"
            style={(st) => [s.nullstill, (st.pressed || (st as { hovered?: boolean }).hovered) && s.brikkeHover]}>
            <Icon name="close" size={14} color={colors.gold} strokeWidth={2.2} />
            <T size={13} weight="semibold" color={colors.gold}>Nullstill</T>
          </Pressable>
        ) : null}
        <View style={s.skille} />
        {FILTRE.map((f) => (
          <Brikke key={f.id} tekst={f.navn} ikon={f.id === 'all' ? undefined : f.ikon} paa={v.filter === f.id} onPress={() => settFilter(f.id)}
            onPlass={(slutt) => { plass.current[f.id] = slutt; if (f.id === v.filter) rullTilValg(); }} />
        ))}
      </ScrollView>
    </View>
  );
}

function Valg({ tekst, ikon, paa, onPress }: { tekst: string; ikon: IconName; paa: boolean; onPress: () => void }) {
  const colors = useFarger();
  return (
    <Pressable onPress={onPress} accessibilityRole="radio" accessibilityState={{ checked: paa }}
      style={(st) => [s.valg, (st.pressed || (st as { hovered?: boolean }).hovered) && { backgroundColor: 'rgba(255,255,255,0.08)' }]}>
      <View style={[s.valgIkon, paa && { backgroundColor: colors.goldSoft }]}><Icon name={ikon} size={19} color={paa ? colors.gold : colors.text} /></View>
      <T size={15.5} weight={paa ? 'semibold' : 'medium'} style={{ flex: 1 }}>{tekst}</T>
      {paa ? <Icon name="check" size={18} color={colors.gold} strokeWidth={2.6} /> : null}
    </Pressable>
  );
}

/** Arket med sortering og filtre (fra sorteringsbrikken i Søk, og «Filtrer og sorter i Søk» i «⋯»-menyen). Valget gjelder med en gang. */
export function FilterArk({ apen, onLukk, onDetaljer, motiv }: { motiv?: boolean; apen: boolean; onLukk: () => void; onDetaljer?: () => void }) {
  const colors = useFarger();
  const v = useBibliotekFilter();
  const { height } = useWindowDimensions();
  return (
    <Ark apen={apen} onLukk={onLukk} etikett="Filtrer og sorter">
      {(lukk) => (
        <View style={{ paddingHorizontal: 8, paddingBottom: 8 }}>
          <ScrollView style={{ maxHeight: Math.max(280, height * 0.72 - 80) }} showsVerticalScrollIndicator={false}>
          {onDetaljer ? (
            <Pressable onPress={() => lukk(onDetaljer)} style={s.valg} accessibilityRole="button">
              <Icon name="search" size={19} color={colors.gold} />
              <View style={{ flex: 1 }}>
                <T weight="semibold" size={15}>Avansert søk</T>
                <T size={12.5} color={colors.dim}>Personer, sted, kamera og dato</T>
              </View>
              <Icon name="chevronRight" size={17} color={colors.dim} />
            </Pressable>
          ) : null}
          {onDetaljer ? <View style={s.arkSkille} /> : null}
          <T mono size={11.5} color={colors.dim} style={s.tittel} accessibilityRole="header">SORTER</T>
          <View accessibilityRole="radiogroup">
            {SORTERINGER.map((x) => <Valg key={x.id} tekst={motiv && x.id === 'newest' ? 'Beste treff' : x.navn} ikon={x.ikon} paa={v.sortering === x.id} onPress={() => settSortering(x.id)} />)}
          </View>
          <View style={s.arkSkille} />
          <T mono size={11.5} color={colors.dim} style={s.tittel} accessibilityRole="header">VIS</T>
          <View accessibilityRole="radiogroup">
            {FILTRE.map((x) => <Valg key={x.id} tekst={x.navn} ikon={x.ikon} paa={v.filter === x.id} onPress={() => settFilter(x.id)} />)}
          </View>
          </ScrollView>
          <View style={s.knapper}>
            <Pressable onPress={() => nullstillFilter()} disabled={!erAktiv(v)} accessibilityRole="button" accessibilityLabel="Nullstill filter og sortering"
              style={[s.knapp, s.knappSvak, !erAktiv(v) && { opacity: 0.4 }]}>
              <T size={15} weight="semibold">Nullstill</T>
            </Pressable>
            <Pressable onPress={() => lukk()} accessibilityRole="button" style={[s.knapp, { backgroundColor: colors.gold }]}>
              <T size={15} weight="semibold" color={colors.bg}>Ferdig</T>
            </Pressable>
          </View>
        </View>
      )}
    </Ark>
  );
}

const s = StyleSheet.create({
  rad: { height: FILTER_H, justifyContent: 'center' },
  innhold: { alignItems: 'center', gap: space.sm },
  brikke: {
    height: 34, paddingHorizontal: 12, borderRadius: 17, borderWidth: 1, borderColor: colors.lineStrong, backgroundColor: colors.card,
    flexDirection: 'row', alignItems: 'center', gap: 6,
  },
  brikkeHover: { backgroundColor: colors.card3 },
  nullstill: {
    height: 34, paddingHorizontal: 12, borderRadius: 17, borderWidth: 1, borderColor: 'rgba(240,196,106,0.45)',
    flexDirection: 'row', alignItems: 'center', gap: 5,
  },
  skille: { width: StyleSheet.hairlineWidth, height: 22, backgroundColor: colors.lineStrong, marginHorizontal: 2 },
  tittel: { letterSpacing: 1.2, paddingHorizontal: 12, marginTop: 4, marginBottom: 4, fontFamily: fonts.mono },
  valg: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 46, paddingHorizontal: 10, borderRadius: 14 },
  valgIkon: { width: 34, height: 34, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  arkSkille: { height: StyleSheet.hairlineWidth, backgroundColor: 'rgba(255,255,255,0.14)', marginVertical: 8, marginHorizontal: 10 },
  knapper: { flexDirection: 'row', gap: space.sm, paddingHorizontal: 8, paddingTop: 14 },
  knapp: { flex: 1, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  knappSvak: { backgroundColor: 'rgba(255,255,255,0.10)' },
});

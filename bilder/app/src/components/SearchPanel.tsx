import { useFarger } from '../Palett';
import { useEffect, useState } from 'react';
import { Modal, Platform, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { Pressable } from './Trykk';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '../api';
import { useIsWide, useQuery } from '../hooks';
import { androidOppsett, ipadOppsettMulig } from './layout';
import { closeSearch, hasSearch, runSearch, SEARCH_TYPES, useSearchPanel } from '../search';
import { colors, fonts } from '../theme';
import type { SearchFilters } from '../types';
import { Icon } from './Icon';
import { FaceAvatar } from './SkjoldRing';
import { Button, Chip, Kicker, T, Toggle } from './ui';

// Søkepanelet: åpnes fra søkefeltet øverst (web og nettbrett) eller fra filterknappen i Søk-fanen.
// Filterbrikker for søketype, personer, dato, steder, kamera og medier, og «Flere filtre». «Søk» viser treffene i Søk-fanen.

const YEAR = new Date().getFullYear();
const iso = (d: Date) => d.toISOString().slice(0, 10);
const DATES = [
  { label: 'Siste 30 dager', from: () => iso(new Date(Date.now() - 30 * 86400000)), to: () => '' },
  { label: 'I år', from: () => `${YEAR}-01-01`, to: () => '' },
  ...Array.from({ length: 5 }, (_, i) => ({ label: String(YEAR - 1 - i), from: () => `${YEAR - 1 - i}-01-01`, to: () => `${YEAR - 1 - i}-12-31` })),
];
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function SearchOverlay() {
  const panel = useSearchPanel();
  if (!panel.open) return null;
  const innhold = <SearchPanel initial={panel.initial} />;
  // Eget Android-vindu over toppfeltet. Systemet tilpasser høyden når tastaturet åpnes.
  if (!androidOppsett) return innhold;
  return (
    <Modal visible animationType="fade" onRequestClose={closeSearch} statusBarTranslucent navigationBarTranslucent>
      <SafeAreaProvider style={{ backgroundColor: colors.card }}>{innhold}</SafeAreaProvider>
    </Modal>
  );
}

function SearchPanel({ initial }: { initial: SearchFilters }) {
  const colors = useFarger();
  const wide = useIsWide();
  const insets = useSafeAreaInsets();
  const [f, setF] = useState<SearchFilters>({ searchType: 'smart', ...initial });
  const [more, setMore] = useState(Boolean(initial.favorite || initial.archived));
  const ex = useQuery(() => api.explore(), []);
  const set = (patch: Partial<SearchFilters>) => setF((x) => ({ ...x, ...patch }));
  const people = (f.person ?? '').split(',').filter(Boolean);
  const togglePerson = (id: string) => set({ person: (people.includes(id) ? people.filter((x) => x !== id) : [...people, id]).join(',') || undefined });
  const badDate = Boolean((f.from && !DATE_RE.test(f.from)) || (f.to && !DATE_RE.test(f.to)));

  // Esc lukker panelet på web.
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') closeSearch(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const go = () => { if (!badDate) runSearch({ ...f, q: f.q?.trim() || undefined }); };
  const type = SEARCH_TYPES.find((x) => x.value === (f.searchType ?? 'smart'))!;

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      <Pressable style={[StyleSheet.absoluteFill, s.dim]} onPress={closeSearch} accessibilityLabel="Lukk søket" />
      <View style={[s.panel, androidOppsett ? {
        top: insets.top, bottom: insets.bottom, left: insets.left, right: insets.right, borderWidth: 0,
        paddingVertical: 10,
      } : wide ? [s.panelWide, ipadOppsettMulig && { top: insets.top + 12 }] : [s.panelPhone, { paddingTop: insets.top + 10 }]]} accessibilityViewIsModal>
        <View style={[s.field, { borderColor: colors.accentDeep }]}>
          <Icon name="search" size={19} color={colors.accent} />
          <TextInput
            autoFocus
            value={f.q ?? ''}
            onChangeText={(q) => set({ q })}
            onSubmitEditing={go}
            placeholder="Søk i bildene dine"
            placeholderTextColor={colors.faint}
            keyboardAppearance="dark"
            returnKeyType="search"
            style={s.input}
            accessibilityLabel="Søk i bildene dine"
          />
          <Pressable onPress={closeSearch} hitSlop={8} accessibilityRole="button" accessibilityLabel="Lukk"><Icon name="close" size={18} color={colors.dim} /></Pressable>
        </View>

        <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={{ gap: 18, paddingVertical: 16 }} keyboardShouldPersistTaps="handled">
          <View style={s.group}>
            <Kicker>Søketype</Kicker>
            <View style={s.chips}>
              {SEARCH_TYPES.map((t) => <Chip key={t.value} label={t.label} active={(f.searchType ?? 'smart') === t.value} onPress={() => set({ searchType: t.value })} />)}
            </View>
            <T size={12} color={colors.faint}>{type.hint}</T>
          </View>

          {ex.data?.people.length ? (
            <View style={s.group}>
              <Kicker>Personer</Kicker>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
                {ex.data.people.slice(0, 30).map((p) => {
                  const on = people.includes(p.id);
                  return (
                    <Pressable key={p.id} onPress={() => togglePerson(p.id)} style={{ width: 64, alignItems: 'center', gap: 4 }} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={p.name || 'Uten navn'}>
                      <View style={{ opacity: on || !people.length ? 1 : 0.55 }}>
                        <FaceAvatar personId={p.id} size={56} background={colors.card} />
                        {on ? <View style={[s.check, { backgroundColor: colors.accent }]}><Icon name="check" size={12} color={colors.bgDeep} strokeWidth={2.8} /></View> : null}
                      </View>
                      <T size={11} numberOfLines={1} color={on ? colors.accent : colors.dim}>{p.name || 'Uten navn'}</T>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>
          ) : null}

          <View style={s.group}>
            <Kicker>Dato</Kicker>
            <View style={s.chips}>
              {DATES.map((d) => {
                const on = f.from === d.from() && (f.to ?? '') === d.to();
                return <Chip key={d.label} label={d.label} active={on} onPress={() => set(on ? { from: undefined, to: undefined } : { from: d.from(), to: d.to() || undefined })} />;
              })}
            </View>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <DateField label="Fra" value={f.from} onChange={(from) => set({ from })} />
              <DateField label="Til" value={f.to} onChange={(to) => set({ to })} />
            </View>
            {badDate ? <T size={12} color={colors.danger}>Skriv datoen som ÅÅÅÅ-MM-DD.</T> : null}
          </View>

          {ex.data?.places.length ? (
            <View style={s.group}>
              <Kicker>Steder</Kicker>
              <View style={s.chips}>
                {ex.data.places.slice(0, 14).map((p) => <Chip key={p.city} label={p.city} active={f.place === p.city} onPress={() => set({ place: f.place === p.city ? undefined : p.city })} />)}
              </View>
            </View>
          ) : null}

          {ex.data?.cameras.length ? (
            <View style={s.group}>
              <Kicker>Kamera</Kicker>
              <View style={s.chips}>
                {ex.data.cameras.slice(0, 14).map((c) => <Chip key={`${c.make}-${c.model}`} label={c.model} active={f.camera === c.model} onPress={() => set({ camera: f.camera === c.model ? undefined : c.model })} />)}
              </View>
            </View>
          ) : null}

          <View style={s.group}>
            <Kicker>Medier</Kicker>
            <View style={s.chips}>
              <Chip label="Alle" active={!f.type} onPress={() => set({ type: '' })} />
              <Chip label="Bilder" active={f.type === 'image'} onPress={() => set({ type: 'image' })} />
              <Chip label="Videoer" active={f.type === 'video'} onPress={() => set({ type: 'video' })} />
              <Chip label="Levende bilder" active={f.type === 'live'} onPress={() => set({ type: 'live' })} />
            </View>
          </View>

          <Pressable onPress={() => setMore((m) => !m)} style={s.moreBtn} accessibilityRole="button" accessibilityState={{ expanded: more }}>
            <Icon name="sliders" size={17} color={colors.accent} />
            <T size={14} weight="medium" color={colors.accent}>Flere filtre</T>
            <Icon name={more ? 'chevronDown' : 'chevronRight'} size={16} color={colors.accent} />
          </Pressable>
          {more ? (
            <View style={[s.group, { gap: 12 }]}>
              <View style={s.toggleRow}>
                <T size={14} style={{ flex: 1 }}>Bare favoritter</T>
                <Toggle label="Bare favoritter" value={Boolean(f.favorite)} onChange={(favorite) => set({ favorite })} />
              </View>
              <View style={s.toggleRow}>
                <T size={14} style={{ flex: 1 }}>Ta med arkivet</T>
                <Toggle label="Ta med arkivet" value={Boolean(f.archived)} onChange={(archived) => set({ archived })} />
              </View>
            </View>
          ) : null}
        </ScrollView>

        <View style={s.footer}>
          <Button title="Tøm alt" variant="secondary" onPress={() => { setF({ searchType: 'smart' }); setMore(false); }} />
          <Button title="Søk" icon="search" onPress={go} disabled={!hasSearch(f) || badDate} />
        </View>
      </View>
    </View>
  );
}

function DateField({ label, value, onChange }: { label: string; value?: string; onChange: (v: string | undefined) => void }) {
  return (
    <View style={[s.date, { flex: 1 }]}>
      <T size={11} mono color={colors.faint}>{label.toUpperCase()}</T>
      <TextInput
        value={value ?? ''}
        onChangeText={(v) => onChange(v.trim() || undefined)}
        placeholder="ÅÅÅÅ-MM-DD"
        placeholderTextColor={colors.faint}
        keyboardAppearance="dark"
        inputMode="numeric"
        maxLength={10}
        style={[s.input, { fontFamily: fonts.mono, fontSize: 14 }]}
        accessibilityLabel={`${label} dato`}
      />
    </View>
  );
}

const s = StyleSheet.create({
  dim: { backgroundColor: 'rgba(0,0,0,0.55)' },
  panel: { position: 'absolute', backgroundColor: colors.card, borderColor: colors.lineStrong, borderWidth: 1, padding: 16 },
  panelWide: { top: 12, alignSelf: 'center', width: '94%', maxWidth: 760, maxHeight: '88%', borderRadius: 18, shadowColor: '#000', shadowOpacity: 0.5, shadowRadius: 30, shadowOffset: { width: 0, height: 12 } },
  panelPhone: { top: 0, left: 0, right: 0, bottom: 0, borderWidth: 0 },
  field: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 48, paddingHorizontal: 14, borderRadius: 24, backgroundColor: colors.bg, borderWidth: 1, borderColor: 'rgba(224,112,90,0.5)' },
  input: { flex: 1, height: '100%', color: colors.text, fontFamily: fonts.regular, fontSize: 15, outlineStyle: 'none' } as never,
  group: { gap: 10 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  check: { position: 'absolute', right: 0, bottom: 0, width: 20, height: 20, borderRadius: 10, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: colors.card },
  date: { height: 48, paddingHorizontal: 14, borderRadius: 12, backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.line, flexDirection: 'row', alignItems: 'center', gap: 10 },
  moreBtn: { flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start' },
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 4 },
  footer: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10, paddingTop: 12, borderTopWidth: 1, borderTopColor: colors.line },
});

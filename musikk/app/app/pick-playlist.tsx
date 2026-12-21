import { useState } from 'react';
import { ActivityIndicator, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { Pressable } from '../src/components/Trykk';
import { Redirect, router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '../src/api';
import { useQuery } from '../src/hooks';
import { pendingPick } from '../src/pickPlaylist';
import { Glass } from '../src/components/Glass';
import { Icon } from '../src/components/Icon';
import { SearchField } from '../src/components/SearchField';
import { useWebDialog, WebDialog } from '../src/components/WebDialog';
import { Cover, T } from '../src/components/ui';
import { colors } from '../src/theme';

const android = Platform.OS === 'android';

/** Velg en spilleliste (f.eks. hvilken som vises på Hjem): omslag, søk og et merke på den som er valgt nå. */
export default function PickPlaylist() {
  const dialog = useWebDialog();
  const body = <Picker dialog={dialog} />;
  return dialog ? <WebDialog width={440}>{body}</WebDialog> : body;
}

function Picker({ dialog }: { dialog: boolean }) {
  const phone = Platform.OS === 'ios' && !Platform.isPad;
  const p = pendingPick();
  const insets = useSafeAreaInsets();
  const lists = useQuery(() => api.playlists(), []);
  const [q, setQ] = useState('');
  // Lasta på nytt eller åpnet fra en lenke: ingenting å legge til, så gå til forsiden i stedet for en svart side.
  if (!p) return <Redirect href="/" />;
  const rows = (lists.data?.playlists ?? [])
    .filter((x) => !q.trim() || x.name.toLowerCase().includes(q.trim().toLowerCase()))
    .sort((a, b) => Number(b.id === p.current) - Number(a.id === p.current) || a.name.localeCompare(b.name, 'nb'));
  const header = (
    <View collapsable={false} style={phone ? { paddingTop: 10, backgroundColor: '#1e1e1f' } : undefined}>
      <View style={[s.bar, phone && { flexDirection: 'row-reverse', borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.surface3, marginBottom: 8 }]}>
        <Glass interactive radius={22} tint="rgba(40,40,40,0.5)" style={s.round}>
          <Pressable onPress={() => router.back()} style={s.roundHit} hitSlop={6} accessibilityRole="button" accessibilityLabel="Lukk">
            <Icon name="close" size={18} color={colors.text} strokeWidth={2.6} />
          </Pressable>
        </Glass>
        <View style={{ flex: 1, alignItems: phone || android ? 'flex-start' : 'center' }}>
          <T weight="bold" size={android ? 25 : 16} numberOfLines={android ? 2 : 1}>{p.title}</T>
          {p.subtitle ? <T size={android ? 13 : 12} color={colors.textDim} numberOfLines={android ? 2 : 1}>{p.subtitle}</T> : null}
        </View>
        {!phone && !android && <View style={{ width: 44 }} />}
      </View>
      <View style={{ paddingHorizontal: 16, paddingTop: 6, paddingBottom: 14 }}>
        <SearchField value={q} onChangeText={setQ} placeholder="Finn spilleliste" material height={android ? 52 : 44} />
      </View>
    </View>
  );
  return (
    <View style={[s.root, android && { paddingTop: insets.top, paddingLeft: insets.left, paddingRight: insets.right }, phone && { backgroundColor: '#1e1e1f' }, dialog && { flex: 0, flexShrink: 1, minHeight: 0, maxHeight: 640, backgroundColor: 'transparent' }]}>
      {!phone && header}
      {/* I dialogen på web: ScrollView vokser ellers ikke med innholdet og blir 0 px høy (som i add-to-playlist). */}
      {/* På iPhone kan formSheet gi ScrollView hele arkets høyde. Legg toppen i samme rullefelt. */}
      <ScrollView stickyHeaderIndices={phone ? [0] : undefined} contentInsetAdjustmentBehavior="never" style={dialog ? { flexGrow: 0, flexShrink: 1 } : undefined} contentContainerStyle={{ paddingHorizontal: phone ? 0 : 16, paddingBottom: dialog ? 16 : insets.bottom + 30 }} automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
        {phone && header}
        {lists.loading ? <ActivityIndicator color={colors.text} style={{ padding: 24 }} /> : (
          <ListSurface flat={phone}>
            {rows.map((x, i) => {
              const on = x.id === p.current;
              return (
                <Pressable
                  key={x.id}
                  onPress={() => { p.onPick(x); router.back(); }}
                  style={({ pressed }) => [s.row, android && s.androidRow, android && on && s.selected, pressed && { backgroundColor: 'rgba(255,255,255,0.06)' }]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  accessibilityLabel={x.name}
                >
                  <Cover coverId={x.coverId} seed={x.id} size={52} rounded={12} />
                  <View style={[s.rowText, !android && i < rows.length - 1 && s.sep]}>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <T weight="semibold" size={16} numberOfLines={1} color={on ? colors.accent : colors.text}>{x.name}</T>
                      <T size={13} color={colors.textDim}>{x.trackCount ?? 0} sanger</T>
                    </View>
                    {on ? <View style={s.on}><Icon name="check" size={15} color={android ? '#390B05' : '#fff'} strokeWidth={3.2} /></View> : android ? <View style={s.radio} /> : <Icon name="chevronRight" size={16} color="rgba(255,255,255,0.35)" />}
                  </View>
                </Pressable>
              );
            })}
            {!rows.length ? <T color={colors.textDim} style={{ padding: 18 }}>Fant ingen spillelister.</T> : null}
          </ListSurface>
        )}
      </ScrollView>
    </View>
  );
}

function ListSurface({ flat, children }: { flat: boolean; children: React.ReactNode }) {
  if (android) return <View style={{ gap: 4 }}>{children}</View>;
  return flat ? <View style={{ paddingHorizontal: 16 }}>{children}</View> : <Glass radius={24} tint="rgba(40,40,40,0.45)" style={s.card}>{children}</Glass>;
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  bar: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 10 },
  round: { width: 44, height: 44 },
  roundHit: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  card: { overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.1)' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingLeft: 12 },
  androidRow: { backgroundColor: colors.surface, borderRadius: 18, paddingLeft: 10 },
  selected: { backgroundColor: '#452725', borderRadius: 24 },
  radio: { width: 22, height: 22, marginHorizontal: 2, borderWidth: 2, borderColor: colors.textDim, borderRadius: 11 },
  rowText: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 72, paddingRight: 16 },
  sep: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: 'rgba(255,255,255,0.12)' },
  on: { width: 26, height: 26, borderRadius: 13, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
});

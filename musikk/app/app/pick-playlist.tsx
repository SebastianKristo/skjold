import { lagStil, useFarger } from '../src/tema';
import { MenyArk } from '../src/components/ValgArk';
import { SpillelisteKnapp } from '../src/components/SpillelisteKnapp';
import { useState } from 'react';
import { ActivityIndicator, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { Pressable } from '../src/components/Trykk';
import { Redirect, router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '../src/api';
import { useQuery } from '../src/hooks';
import { pendingPick } from '../src/pickPlaylist';
import { Glass } from '../src/components/Glass';
import { Icon, type IconName } from '../src/components/Icon';
import { tap } from '../src/haptics';
import { SearchField } from '../src/components/SearchField';
import { useWebDialog, WebDialog } from '../src/components/WebDialog';
import { Cover, T } from '../src/components/ui';
import { useMenyStil } from '../src/components/Menu';

const android = Platform.OS === 'android';

/** Velg en spilleliste (f.eks. hvilken som vises på Hjem): omslag, søk og et merke på den som er valgt nå. */
export default function PickPlaylist() {
  const dialog = useWebDialog();
  const [soker, setSoker] = useState(false);
  const body = <Picker dialog={dialog} soker={soker} setSoker={setSoker} />;
  return dialog ? <WebDialog width={440}>{body}</WebDialog> : <MenyArk lukk={() => router.back()} full={soker}>{body}</MenyArk>;
}

function Picker({ dialog, soker, setSoker }: { dialog: boolean; soker: boolean; setSoker: (v: boolean) => void }) {
  const menyStil = useMenyStil();
  const s = useStil();
  const colors = useFarger();
  const ios = Platform.OS === 'ios';
  const p = pendingPick();
  const insets = useSafeAreaInsets();
  const lists = useQuery(() => api.playlists(), [], true, 'spillelister');
  const [q, setQ] = useState('');
  const [flest, setFlest] = useState(false);
  // Lasta på nytt eller åpnet fra en lenke: ingenting å legge til, så gå til forsiden i stedet for en svart side.
  if (!p) return <Redirect href="/" />;
  const rows = (lists.data?.playlists ?? [])
    .filter((x) => !q.trim() || x.name.toLowerCase().includes(q.trim().toLowerCase()))
    .sort((a, b) => Number(b.id === p.current) - Number(a.id === p.current) || (flest ? (b.trackCount ?? 0) - (a.trackCount ?? 0) : 0) || a.name.localeCompare(b.name, 'nb'));
  const velg = (x: (typeof rows)[number]) => { p.onPick(x); router.back(); };
  // iPhone og iPad: de samme store ikonflisene som i sangmenyen. Søkefeltet kommer først når du trykker «Søk».
  const andre = (lists.data?.playlists ?? []).filter((x) => x.id !== p.current);
  const fliser: { text: string; icon: IconName; active?: boolean; onPress: () => void }[] = [
    { text: 'Søk', icon: 'search', active: soker, onPress: () => { tap(); setSoker(!soker); setQ(''); } },
    { text: 'Flest sanger', icon: 'sort', active: flest, onPress: () => { tap(); setFlest(!flest); } },
    { text: 'Overrask meg', icon: 'shuffle', onPress: () => { const x = andre[Math.floor(Math.random() * andre.length)]; if (x) { tap(); velg(x); } } },
  ];
  const valgt = (lists.data?.playlists ?? []).find((x) => x.id === p.current);
  // iPhone og iPad: samme oppsett som sangmenyen (omslag, tittel og rund lukkeknapp i hodet, rader uten skillelinjer).
  const header = ios ? (
    <View collapsable={false}>
      <View style={menyStil.head}>
        {valgt ? <Cover coverId={valgt.coverId} seed={valgt.id} size={52} rounded={8} /> : null}
        <View style={{ flex: 1, minWidth: 0 }}>
          <T weight="extrabold" size={17} numberOfLines={1}>{p.title}</T>
          {p.subtitle ? <T size={13} color={colors.textDim} numberOfLines={2}>{p.subtitle}</T> : null}
        </View>
        <Pressable onPress={() => router.back()} hitSlop={8} style={menyStil.headBtn} accessibilityRole="button" accessibilityLabel="Lukk">
          <Icon name="close" size={20} color={colors.textDim} />
        </Pressable>
      </View>
      {soker ? (
        <View style={{ paddingHorizontal: 18, paddingTop: 14 }}>
          <SearchField value={q} onChangeText={setQ} placeholder="Finn spilleliste" autoFocus material height={44} />
        </View>
      ) : null}
    </View>
  ) : (
    <View collapsable={false}>
      <View style={[s.bar, ios && { flexDirection: 'row-reverse', borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.surface3, marginBottom: 8 }]}>
        <SpillelisteKnapp label="Lukk" onPress={() => router.back()} />
        <View style={{ flex: 1, alignItems: ios || android ? 'flex-start' : 'center' }}>
          <T weight={ios ? "extrabold" : "bold"} size={android ? 25 : ios ? 17 : 16} numberOfLines={android ? 2 : 1}>{p.title}</T>
          {p.subtitle ? <T size={android ? 13 : 12} color={colors.textDim} numberOfLines={android ? 2 : 1}>{p.subtitle}</T> : null}
        </View>
        {!ios && !android && <View style={{ width: 44 }} />}
      </View>
      <View style={{ paddingHorizontal: 16, paddingTop: 6, paddingBottom: 14 }}>
        <SearchField value={q} onChangeText={setQ} placeholder="Finn spilleliste" material height={android ? 52 : 44} />
      </View>
    </View>
  );
  return (
    <View style={[ios ? { flexShrink: 1, minHeight: 0 } : s.root, android && { paddingTop: insets.top, paddingLeft: insets.left, paddingRight: insets.right }, dialog && { flex: 0, flexShrink: 1, minHeight: 0, maxHeight: 640, backgroundColor: 'transparent' }]}>
      {header}
      <ScrollView contentInsetAdjustmentBehavior="never" style={dialog || ios ? { flexGrow: 0, flexShrink: 1 } : { flex: 1 }} contentContainerStyle={{ paddingHorizontal: ios ? 0 : 16, paddingBottom: ios ? 0 : dialog ? 16 : insets.bottom + 30 }} automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
        {lists.loading ? <ActivityIndicator color={colors.text} style={{ padding: 24 }} /> : lists.error && !lists.data ? (
          <View style={{ padding: 24, alignItems: 'center', gap: 12 }}>
            <T color={colors.textDim}>Kunne ikke hente spillelistene.</T>
            <Pressable accessibilityRole="button" onPress={lists.reload} style={{ padding: 14 }}>
              <T weight="bold" color={colors.accent}>Prøv igjen</T>
            </Pressable>
          </View>
        ) : (
          <ListSurface flat={ios}>
            {ios ? (
              <View style={menyStil.quick}>
                {fliser.map((f) => (
                  <Pressable key={f.text} onPress={f.onPress} style={({ pressed }) => [{ flex: 1, alignItems: 'center', gap: 8 }, pressed && { opacity: 0.6 }]}
                    accessibilityRole="button" accessibilityLabel={f.text} accessibilityState={{ selected: Boolean(f.active) }}>
                    <View style={menyStil.tile}><Icon name={f.icon} size={26} color={f.active ? colors.accent : colors.text} /></View>
                    <T size={14} weight="bold" numberOfLines={2} style={{ textAlign: 'center' }}>{f.text}</T>
                  </Pressable>
                ))}
              </View>
            ) : null}
            {rows.map((x, i) => {
              const on = x.id === p.current;
              return (
                <Pressable
                  key={x.id}
                  onPress={() => velg(x)}
                  style={({ pressed }) => [ios ? [menyStil.item, { gap: 16 }] : s.row, android && s.androidRow, android && on && s.selected, pressed && { backgroundColor: `rgba(${colors.blekk},0.06)` }]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  accessibilityLabel={x.name}
                >
                  <Cover coverId={x.coverId} seed={x.id} size={ios ? 40 : 52} rounded={ios ? 8 : 12} />
                  <View style={ios ? s.menyTekst : [s.rowText, !android && i < rows.length - 1 && s.sep]}>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <T weight="semibold" size={16} numberOfLines={1} color={on ? colors.accent : colors.text}>{x.name}</T>
                      <T size={13} color={colors.textDim}>{x.trackCount ?? 0} {x.trackCount === 1 ? 'sang' : 'sanger'}</T>
                    </View>
                    {on ? <View style={s.on}><Icon name="check" size={15} color={android ? '#390B05' : '#fff'} strokeWidth={3.2} /></View> : android ? <View style={s.radio} /> : ios ? null : <Icon name="chevronRight" size={16} color={`rgba(${colors.blekk},0.35)`} />}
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
  const s = useStil();
  const colors = useFarger();
  if (android) return <View style={{ gap: 4 }}>{children}</View>;
  return flat ? <View>{children}</View> : <Glass radius={24} tint={colors.lys ? 'rgba(255,255,255,0.78)' : 'rgba(40,40,40,0.45)'} style={s.card}>{children}</Glass>;
}

const useStil = lagStil(colors => StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  bar: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 10 },
  card: { overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth, borderColor: `rgba(${colors.blekk},0.1)` },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingLeft: 12 },
  androidRow: { backgroundColor: colors.surface, borderRadius: 18, paddingLeft: 10 },
  selected: { backgroundColor: colors.lys ? colors.faneValgt : '#452725', borderRadius: 24 },
  radio: { width: 22, height: 22, marginHorizontal: 2, borderWidth: 2, borderColor: colors.textDim, borderRadius: 11 },
  rowText: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 72, paddingRight: 16 },
  sep: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: `rgba(${colors.blekk},0.12)` },
  menyTekst: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
  on: { width: 26, height: 26, borderRadius: 13, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
}));

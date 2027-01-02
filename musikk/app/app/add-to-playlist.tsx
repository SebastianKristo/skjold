import { lagStil, useFarger } from '../src/tema';
import { ValgArk } from '../src/components/ValgArk';
import { SpillelisteKnapp } from '../src/components/SpillelisteKnapp';
import { useMemo, useRef, useState } from 'react';
import { success } from '../src/haptics';
import { ActivityIndicator, Platform, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { Pressable } from '../src/components/Trykk';
import { Redirect, router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '../src/api';
import { addTrackTo, pendingTracks } from '../src/addToPlaylist';
import { useQuery } from '../src/hooks';
import { player } from '../src/player';
import { Icon } from '../src/components/Icon';
import { Cover, ErrorView, T } from '../src/components/ui';
import { fonts, radius } from '../src/theme';
import { toast } from '../src/toast';
import { useWebDialog, WebDialog } from '../src/components/WebDialog';
import { Glass } from '../src/components/Glass';
import { SearchField } from '../src/components/SearchField';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import type { Playlist } from '../src/types';

const ios = Platform.OS === 'ios';
const android = Platform.OS === 'android';

function Gruppe({ children }: { children: React.ReactNode }) {
  const s = useStil();
  const colors = useFarger();
  if (android) return <View style={{ gap: 4 }}>{children}</View>;
  return <Glass radius={24} tint={colors.lys ? 'rgba(255,255,255,0.78)' : 'rgba(40,40,40,0.45)'} style={s.card}>{children}</Glass>;
}

// «Legg til i spilleliste» i Liquid Glass-stil: glassknapper (✕ / ✓) øverst, søkefelt, «Lagret i» og spillelister
// i avrundede glasskort med runde valg-merker som i iOS.
// Endringene lagres først når du trykker Ferdig.

type Sort = 'navn' | 'storrelse';
const FAV = '__favoritter__';

export default function AddToPlaylistRoute() {
  const dialog = useWebDialog();
  return dialog ? <AddDialog /> : <AddToPlaylist />;
}

/**
 * Web (bred skjerm): en kompakt dialog som i Spotify. Trykk på en spilleliste, så legges
 * sangene til der, dialogen lukkes og du får en kort bekreftelse.
 */
function AddDialog() {
  const d = useDStil();
  const colors = useFarger();
  const tracks = pendingTracks();
  const t = tracks[0] ?? null;
  const many = tracks.length > 1;
  const lists = useQuery(() => api.playlists(), [], true, 'spillelister');
  const info = useQuery(() => (t && !many ? api.playlistsContaining(t) : t ? api.playlistsContaining(t).then((r) => ({ ...r, containing: [] })) : Promise.resolve({ containing: [], editable: [] })), [t?.id, many]);
  const [filter, setFilter] = useState('');
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const lager = useRef(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');

  // Lasta på nytt eller åpnet fra en lenke: ingenting å legge til, så gå til forsiden i stedet for en svart side.
  if (!t) return <Redirect href="/" />;
  const what = many ? `${tracks.length} sanger` : `«${t.title}»`;
  const editable = new Set(info.data?.editable ?? []);
  const containing = new Set(info.data?.containing ?? []);
  const q = filter.trim().toLowerCase();
  const rows = (lists.data?.playlists ?? [])
    .filter((p) => editable.has(p.id) && (!q || p.name.toLowerCase().includes(q)))
    .sort((a, b) => a.name.localeCompare(b.name, 'nb'));
  const starred = !many && Boolean(t.starred);

  const run = async (id: string, label: string, fn: () => Promise<unknown>, msg: string) => {
    setBusy(id);
    setError('');
    try {
      await fn();
      success();
      router.back();
      toast(msg.replace('{}', label));
    } catch (e) {
      setError((e as Error).message);
      setBusy(null);
    }
  };
  const pick = (id: string, name: string) => {
    const on = containing.has(id);
    return run(id, name, async () => { for (const x of tracks) await (on ? api.changePlaylist(id, x, false) : addTrackTo(id, x)); }, on ? `Fjernet fra {}` : `${many ? `${tracks.length} sanger lagt` : 'Lagt'} til i {}`);
  };
  const fav = () => run(FAV, 'Favoritter', async () => { for (const x of tracks) { await api.star(x, !starred); player.setStarred(x.id, !starred); } }, starred ? 'Fjernet fra {}' : 'Lagt til i {}');
  const create = () => {
    const name = newName.trim();
    if (!name || busy || lager.current) return;
    lager.current = true;
    return run('__new__', name, async () => {
      const r = await api.createPlaylist(name, t);
      if (t.id.startsWith('youtube:')) await addTrackTo(r.playlist.id, t);
      for (const x of tracks.slice(1)) await addTrackTo(r.playlist.id, x);
    }, 'Lagde {}').finally(() => { lager.current = false; });
  };

  const Row = ({ id, name, sub, cover, on, onPress, heart }: { id: string; name: string; sub: string; cover?: string; on?: boolean; onPress: () => void; heart?: boolean }) => (
    <Pressable onPress={onPress} disabled={Boolean(busy)} style={(st) => [d.row, ((st as { hovered?: boolean }).hovered || st.pressed) && d.rowHover]} accessibilityRole="button" accessibilityLabel={name}>
      {heart ? (
        <View style={[d.thumb, { backgroundColor: colors.violet, alignItems: 'center', justifyContent: 'center' }]}><Icon name="star" size={18} color="#fff" /></View>
      ) : (
        <Cover coverId={cover} seed={id} size={44} rounded={4} />
      )}
      <View style={{ flex: 1, minWidth: 0 }}>
        <T weight="semibold" size={15} numberOfLines={1}>{name}</T>
        <T size={12} color={colors.textDim}>{sub}</T>
      </View>
      {busy === id ? <ActivityIndicator color={colors.text} /> : on ? <View style={d.on}><Icon name="check" size={14} color={colors.bgDeep} strokeWidth={3} /></View> : null}
    </Pressable>
  );

  return (
    <WebDialog width={440}>
      <View style={d.head}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <T weight="extrabold" size={18}>Legg til i spilleliste</T>
          <T size={13} color={colors.textDim} numberOfLines={1}>{what}</T>
        </View>
        <Pressable onPress={() => router.back()} style={d.close} accessibilityLabel="Lukk"><Icon name="close" size={16} /></Pressable>
      </View>
      <View style={d.search}>
        <Icon name="search" size={16} color={colors.textDim} />
        <TextInput keyboardAppearance={colors.lys ? 'light' : 'dark'} value={filter} onChangeText={setFilter} autoFocus placeholder="Finn en spilleliste" placeholderTextColor={colors.textFaint} style={d.searchInput} accessibilityLabel="Finn spilleliste" />
      </View>
      {creating ? (
        <View style={d.newRow}>
          <TextInput keyboardAppearance={colors.lys ? 'light' : 'dark'} value={newName} onChangeText={setNewName} autoFocus placeholder="Navn på ny spilleliste" placeholderTextColor={colors.textFaint} style={d.newInput} onSubmitEditing={create} accessibilityLabel="Navn på ny spilleliste" />
          <Pressable onPress={create} style={d.newBtn} accessibilityRole="button">{busy === '__new__' ? <ActivityIndicator color={colors.bgDeep} /> : <T weight="bold" size={14} color={colors.bgDeep}>Lag</T>}</Pressable>
        </View>
      ) : (
        <Pressable onPress={() => setCreating(true)} style={(st) => [d.row, ((st as { hovered?: boolean }).hovered || st.pressed) && d.rowHover]} accessibilityRole="button">
          <View style={[d.thumb, { backgroundColor: `rgba(${colors.blekk},0.1)`, alignItems: 'center', justifyContent: 'center' }]}><Icon name="plus" size={20} /></View>
          <T weight="semibold" size={15}>Ny spilleliste</T>
        </Pressable>
      )}
      <View style={d.divider} />
      <ScrollView style={{ flexGrow: 0, flexShrink: 1 }} contentContainerStyle={{ paddingBottom: 10 }}>
        {!q || 'favoritter'.includes(q) ? <Row id={FAV} name="Favoritter" sub="Dine favoritter" heart on={starred} onPress={fav} /> : null}
        {rows.map((p) => <Row key={p.id} id={p.id} name={p.name} sub={`${p.trackCount ?? 0} sanger`} cover={p.coverId} on={containing.has(p.id)} onPress={() => pick(p.id, p.name)} />)}
        {lists.loading || info.loading ? <ActivityIndicator color={colors.text} style={{ padding: 16 }} /> : null}
        {!lists.loading && !info.loading && !rows.length && q ? <T color={colors.textDim} style={{ padding: 16 }}>Ingen spillelister heter «{filter}».</T> : null}
      </ScrollView>
      {error ? <T color={colors.danger} style={{ paddingHorizontal: 16, paddingBottom: 12 }}>{error}</T> : null}
    </WebDialog>
  );
}

function AddToPlaylist() {
  const s = useStil();
  const colors = useFarger();
  const tracks = pendingTracks();
  const t = tracks[0] ?? null;
  // Flere sanger valgt (f.eks. fra et album): vi viser ikke «Lagret i», alt legges til der du huker av.
  const many = tracks.length > 1;
  const insets = useSafeAreaInsets();
  const lists = useQuery(() => api.playlists(), [], true, 'spillelister');
  const info = useQuery(() => (t ? api.playlistsContaining(t).then((r) => (many ? { ...r, containing: [] } : r)) : Promise.resolve({ containing: [], editable: [] })), [t?.id, many]);
  const [changes, setChanges] = useState<Record<string, boolean>>({});
  const [filter, setFilter] = useState('');
  const [sort, setSort] = useState<Sort>('navn');
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const lager = useRef(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [created, setCreated] = useState<Playlist[]>([]);

  const initial = useMemo(() => new Set([...(info.data?.containing ?? []), ...(t?.starred && !many ? [FAV] : [])]), [info.data, t?.starred, many]);
  const isOn = (id: string) => (id in changes ? changes[id] : initial.has(id));
  const toggle = (id: string) => setChanges((c) => ({ ...c, [id]: !isOn(id) }));

  // Lasta på nytt eller åpnet fra en lenke: ingenting å legge til, så gå til forsiden i stedet for en svart side.
  if (!t) return <Redirect href="/" />;

  const editable = new Set(info.data?.editable ?? []);
  const all = [...created, ...(lists.data?.playlists ?? []).filter((p) => editable.has(p.id) && !created.some((c) => c.id === p.id))];
  const saved = all.filter((p) => isOn(p.id));
  const others = all
    .filter((p) => !isOn(p.id))
    .filter((p) => p.name.toLowerCase().includes(filter.trim().toLowerCase()))
    .sort((a, b) => (sort === 'navn' ? a.name.localeCompare(b.name, 'nb') : (b.trackCount ?? 0) - (a.trackCount ?? 0)));

  const done = async () => {
    setSaving(true);
    setError('');
    try {
      for (const [id, on] of Object.entries(changes)) {
        if (on === initial.has(id)) continue;
        for (const x of tracks) {
          if (id === FAV) {
            await api.star(x, on);
            player.setStarred(x.id, on);
          } else await (on ? addTrackTo(id, x) : api.changePlaylist(id, x, false));
        }
      }
      const n = Object.entries(changes).filter(([id, on]) => on !== initial.has(id) && on).length;
      if (n) success();
      router.back();
      if (n) toast(n === 1 ? 'Lagt til i spillelisten' : `Lagt til i ${n} spillelister`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const create = async () => {
    const name = newName.trim();
    if (!name || saving || lager.current) return;
    lager.current = true; // to trykk skal ikke gi to lister
    setSaving(true);
    try {
      const r = await api.createPlaylist(name, t);
      if (t.id.startsWith('youtube:')) await addTrackTo(r.playlist.id, t);
      // De andre valgte sangene legges inn med en gang.
      for (const x of tracks.slice(1)) await addTrackTo(r.playlist.id, x);
      // Sangene er lagt i den nye lista: lukk og bekreft (de andre endringene du har huket av lagres også).
      setCreated((c) => [{ ...r.playlist, trackCount: tracks.length }, ...c]);
      initial.add(r.playlist.id);
      setNewName('');
      setCreating(false);
      await done();
      toast(`Lagde ${name}`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      lager.current = false;
      setSaving(false);
    }
  };

  // Hver rad viser omslag, navn, antall og om spillelisten er valgt.
  const Item = ({ id, name, sub, cover, seed, heart, last }: { id: string; name: string; sub: string; cover?: string; seed: string; heart?: boolean; last?: boolean }) => {
    const on = isOn(id);
    return (
      <Pressable onPress={() => toggle(id)} style={({ pressed }) => [s.row, android && s.androidRad, android && on && { backgroundColor: '#452725' }, pressed && { backgroundColor: `rgba(${colors.blekk},0.06)` }]} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={name}>
        {heart ? (
          <View style={[s.thumb, { backgroundColor: colors.violet }]}><Icon name="star" size={20} color="#fff" /></View>
        ) : (
          <Cover coverId={cover} seed={seed} size={48} rounded={12} />
        )}
        <View style={[s.rowText, !android && !last && s.sep]}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <T weight="semibold" size={16} color={android && on ? colors.accent : colors.text} numberOfLines={1}>{name}</T>
            <T size={13} color={colors.textDim}>{sub}</T>
          </View>
          <View style={[s.mark, on && s.markOn]}>{on ? <Icon name="check" size={15} color={android ? '#390B05' : '#fff'} strokeWidth={3.2} /> : null}</View>
        </View>
      </Pressable>
    );
  };

  const favOn = isOn(FAV);
  const top: { id: string; name: string; sub: string; cover?: string; seed: string; heart?: boolean }[] = [
    ...(favOn ? [{ id: FAV, name: 'Favoritter', sub: 'Dine favoritter', seed: 'fav', heart: true }] : []),
    ...saved.map((p) => ({ id: p.id, name: p.name, sub: `${p.trackCount ?? 0} sanger`, cover: p.coverId, seed: p.id })),
  ];
  const rest: typeof top = [
    ...(!favOn ? [{ id: FAV, name: 'Favoritter', sub: 'Dine favoritter', seed: 'fav', heart: true }] : []),
    ...others.map((p) => ({ id: p.id, name: p.name, sub: `${p.trackCount ?? 0} sanger`, cover: p.coverId, seed: p.id })),
  ];
  const dirty = Object.entries(changes).some(([id, on]) => on !== initial.has(id));

  return (
    <ValgArk lukk={() => router.back()} last={saving}>
    <View style={[s.root, ios && { backgroundColor: "transparent" }, android && { paddingTop: insets.top, paddingLeft: insets.left, paddingRight: insets.right, backgroundColor: colors.bgDeep }]}>
      {/* Svak farge fra omslaget øverst, så arket ikke blir flatt. */}
      {!android && !ios && <View pointerEvents="none" style={s.glow}>
        <Cover coverId={t.coverId} seed={t.albumId ?? t.id} size={420} rounded={0} />
        <BlurView intensity={90} tint={colors.lys ? 'light' : 'dark'} style={StyleSheet.absoluteFill} />
        <LinearGradient colors={[colors.bg + '59', colors.bg]} style={StyleSheet.absoluteFill} />
      </View>}

      <View style={[s.bar, ios && { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.surface3, marginBottom: 8 }]}>
        {ios && <Cover coverId={t.coverId} seed={t.id} size={52} rounded={8} />}
        {!ios && <SpillelisteKnapp label="Avbryt" onPress={() => router.back()} />}
        <View style={{ flex: 1, alignItems: android || ios ? 'flex-start' : 'center' }}>
          <T weight="bold" size={android ? 20 : 16} adjustsFontSizeToFit numberOfLines={android ? 1 : undefined}>{many ? 'Legg til i spilleliste' : 'Lagre i spilleliste'}</T>
          <T size={12} color={colors.textDim} numberOfLines={1}>{many ? `${tracks.length} sanger` : `${t.title} · ${t.artist}`}</T>
        </View>
        {ios && <SpillelisteKnapp label="Avbryt" onPress={() => { if (!saving) router.back(); }} />}
        <SpillelisteKnapp label="Ferdig" onPress={done} ferdig aktiv={dirty} lagrer={saving} />
      </View>

      <ScrollView automaticallyAdjustKeyboardInsets contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: ios ? 16 : insets.bottom + 40 }} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
        <View style={{ paddingTop: 6, paddingBottom: 14 }}>
          <SearchField value={filter} onChangeText={setFilter} placeholder="Finn spilleliste" material height={android ? 52 : 44} />
        </View>

        {/* Ny spilleliste */}
        <Gruppe>
          {creating ? (
            <View style={[s.newRow, android && s.ny]}>
              <View style={android ? { paddingHorizontal: 6 } : [s.thumb, { backgroundColor: `rgba(${colors.blekk},0.1)` }]}><Icon name="plus" size={android ? 22 : 20} color={colors.accent} strokeWidth={2.6} /></View>
              <TextInput keyboardAppearance={colors.lys ? 'light' : 'dark'} value={newName} onChangeText={setNewName} autoFocus placeholder="Navn på spillelisten" placeholderTextColor={colors.textFaint} style={s.input} onSubmitEditing={create} returnKeyType="done" accessibilityLabel="Navn på ny spilleliste" />
              <Pressable onPress={create} disabled={!newName.trim() || saving} style={[s.make, (!newName.trim() || saving) && { opacity: 0.4 }]} accessibilityRole="button"><T weight="bold" size={14} color="#fff">Lag</T></Pressable>
            </View>
          ) : (
            <Pressable onPress={() => setCreating(true)} style={({ pressed }) => [s.row, android && s.ny, pressed && { backgroundColor: `rgba(${colors.blekk},0.06)` }]} accessibilityRole="button">
              <View style={android ? { paddingHorizontal: 6 } : [s.thumb, { backgroundColor: `rgba(${colors.blekk},0.1)` }]}><Icon name="plus" size={android ? 22 : 20} color={colors.accent} strokeWidth={2.6} /></View>
              <View style={s.rowText}><T weight="semibold" size={16} color={colors.accent}>Ny spilleliste</T></View>
            </Pressable>
          )}
        </Gruppe>

        {!many && top.length ? (
          <>
            <T size={android ? 16 : 13} weight="semibold" color={colors.textDim} style={s.label}>{android ? 'Lagret i' : 'LAGRET I'}</T>
            <Gruppe>
              {top.map((x, i) => <Item key={x.id} {...x} last={i === top.length - 1} />)}
            </Gruppe>
          </>
        ) : null}

        <View style={s.labelRow}>
          <T size={android ? 17 : 13} weight="semibold" color={colors.textDim} style={{ flex: 1 }}>{android ? (many ? 'Velg spillelister' : 'Spillelister') : many ? 'VELG SPILLELISTER' : 'SPILLELISTER'}</T>
          <Pressable onPress={() => setSort((x) => (x === 'navn' ? 'storrelse' : 'navn'))} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Sorter: ${sort === 'navn' ? 'navn' : 'størrelse'}`} style={[s.sort, android && { backgroundColor: colors.surface2, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 20 }]}>
            <Icon name="sort" size={13} color={colors.textDim} />
            <T size={13} weight="semibold" color={colors.textDim}>{sort === 'navn' ? 'A–Å' : 'Størst først'}</T>
          </Pressable>
        </View>
        {lists.loading || info.loading ? <ActivityIndicator color={colors.text} style={{ padding: 20 }} /> : (
          <Gruppe>
            {rest.map((x, i) => <Item key={x.id} {...x} last={i === rest.length - 1} />)}
          </Gruppe>
        )}
        {(lists.error || info.error) && !all.length ? (
          <ErrorView message={lists.error ?? info.error ?? ''} onRetry={() => { lists.reload(); info.reload(); }} />
        ) : !lists.loading && !info.loading && !all.length ? (
          <T color={colors.textDim} style={{ padding: 12, lineHeight: 20 }}>Ingen spillelister du kan endre for denne sangen. Spillelister i Navidrome og Jellyfin kan endres; trykk «Ny spilleliste» for å lage en.</T>
        ) : null}
        {error ? <T color={colors.danger} style={{ padding: 12 }}>{error}</T> : null}
      </ScrollView>
    </View>
    </ValgArk>
  );
}

const useDStil = lagStil(colors => StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 12 },
  close: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: `rgba(${colors.blekk},0.08)` },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 38, marginHorizontal: 16, marginBottom: 6, borderRadius: 8, backgroundColor: `rgba(${colors.blekk},0.08)`, paddingHorizontal: 10 },
  searchInput: { flex: 1, color: colors.text, fontFamily: fonts.medium, fontSize: 14, height: '100%', outlineStyle: 'none' } as never,
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 6, marginHorizontal: 6, borderRadius: 8 },
  rowHover: { backgroundColor: `rgba(${colors.blekk},0.07)` },
  thumb: { width: 44, height: 44, borderRadius: 4 },
  on: { width: 22, height: 22, borderRadius: 11, backgroundColor: colors.ok, alignItems: 'center', justifyContent: 'center' },
  newRow: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingVertical: 6 },
  newInput: { flex: 1, height: 40, borderRadius: 8, backgroundColor: `rgba(${colors.blekk},0.08)`, color: colors.text, paddingHorizontal: 10, fontFamily: fonts.regular, fontSize: 14 },
  newBtn: { height: 40, paddingHorizontal: 16, borderRadius: 20, backgroundColor: colors.text, alignItems: 'center', justifyContent: 'center' },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: `rgba(${colors.blekk},0.12)`, marginVertical: 6, marginHorizontal: 16 },
}));

const useStil = lagStil(colors => StyleSheet.create({
  androidRad: { borderRadius: 16, backgroundColor: colors.surface },
  ny: { borderRadius: 22, backgroundColor: '#402021' },
  root: { flex: 1, backgroundColor: colors.bg },
  glow: { position: 'absolute', top: 0, left: 0, right: 0, height: 260, overflow: 'hidden', opacity: 0.7, alignItems: 'center' },
  bar: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 10 },
  card: { overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth, borderColor: `rgba(${colors.blekk},0.1)` },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingLeft: 14 },
  rowText: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 68, paddingRight: 16 },
  sep: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: `rgba(${colors.blekk},0.12)` },
  thumb: { width: 48, height: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  mark: { width: 26, height: 26, borderRadius: 13, borderWidth: 1.6, borderColor: `rgba(${colors.blekk},0.35)`, alignItems: 'center', justifyContent: 'center' },
  markOn: { borderWidth: 0, backgroundColor: colors.accent },
  label: { paddingHorizontal: 16, paddingTop: 22, paddingBottom: 8, letterSpacing: 0.4 },
  labelRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingTop: 22, paddingBottom: 8 },
  sort: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  newRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, minHeight: 68 },
  input: { flex: 1, height: 44, color: colors.text, fontFamily: fonts.semibold, fontSize: 16 },
  make: { height: 34, paddingHorizontal: 16, borderRadius: 17, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
}));

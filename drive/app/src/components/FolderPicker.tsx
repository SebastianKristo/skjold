import { useEffect, useState, useSyncExternalStore } from 'react';
import { ActivityIndicator, Modal, ScrollView, StyleSheet, View } from 'react-native';
import { Pressable } from './Trykk';
import { api } from '../api';
import { breadcrumbs, isInside, joinPath, nameError } from '../core/paths';
import { sortEntries } from '../core/sort';
import type { Entry } from '../core/types';
import { colors, radius, themed } from '../theme';
import { prompt } from './Dialog';
import { Icon } from './Icon';
import { Button, T } from './ui';

// Velg en mappe (for «Flytt» og «Lag kopi»). Blar i mappene dine. Gir stien, eller null hvis du avbryter.

type Req = { title: string; ok: string; exclude?: string; start: string; resolve: (v: string | null) => void };
let current: Req | null = null;
const ls = new Set<() => void>();
const set = (r: Req | null) => { current = r; ls.forEach((l) => l()); };

export function pickFolder(opts: { title: string; ok?: string; exclude?: string; start?: string }): Promise<string | null> {
  return new Promise((resolve) => set({ title: opts.title, ok: opts.ok ?? 'Flytt hit', exclude: opts.exclude, start: opts.start ?? '/', resolve }));
}

export function FolderPickerHost() {
  const st = ST_();
  const req = useSyncExternalStore((l) => { ls.add(l); return () => { ls.delete(l); }; }, () => current);
  const [path, setPath] = useState('/');
  const [list, setList] = useState<Entry[] | null>(null);
  const [error, setError] = useState('');
  const [tick, setTick] = useState(0);

  useEffect(() => { if (req) setPath(req.exclude && isInside(req.start, req.exclude) ? '/' : req.start); }, [req]);
  useEffect(() => {
    if (!req) return;
    let alive = true;
    setList(null);
    setError('');
    api.client.list(path)
      .then((r) => { if (alive) setList(sortEntries(r.entries.filter((e) => e.type === 'folder'), 'name', 'asc')); })
      .catch((e: Error) => { if (alive) setError(e.message); });
    return () => { alive = false; };
  }, [req, path, tick]);

  if (!req) return null;
  const close = (v: string | null) => { set(null); req.resolve(v); };
  const blocked = Boolean(req.exclude && isInside(path, req.exclude));
  const crumbs = breadcrumbs(path);

  const mkdir = async () => {
    const name = await prompt('Ny mappe', { ok: 'Lag mappe', placeholder: 'Navn på mappen' });
    if (!name || nameError(name)) return;
    try { await api.client.mkdir(joinPath(path, name)); setPath(joinPath(path, name)); setTick((t) => t + 1); } catch (e) { setError((e as Error).message); }
  };

  return (
    <Modal transparent visible animationType="fade" onRequestClose={() => close(null)} supportedOrientations={['portrait', 'landscape']}>
      <View style={st.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={() => close(null)} accessibilityLabel="Lukk" />
        <View style={st.box} accessibilityViewIsModal>
          <T weight="semibold" size={18}>{req.title}</T>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 10, flexGrow: 0 }} contentContainerStyle={{ alignItems: 'center', gap: 4 }}>
            {crumbs.map((c, i) => (
              <View key={c.path} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                {i > 0 ? <Icon name="chevronRight" size={14} color={colors.faint} /> : null}
                <Pressable onPress={() => setPath(c.path)} hitSlop={6} accessibilityRole="link">
                  <T size={13} weight={i === crumbs.length - 1 ? 'semibold' : 'regular'} color={i === crumbs.length - 1 ? colors.text : colors.dim}>{c.name}</T>
                </Pressable>
              </View>
            ))}
          </ScrollView>
          <View style={st.list}>
            {error ? <T size={13} color={colors.danger} style={{ padding: 14 }}>{error}</T> : null}
            {!list && !error ? <ActivityIndicator color={colors.accent} style={{ margin: 24 }} /> : null}
            <ScrollView>
              {list?.length === 0 ? <T size={13} color={colors.dim} style={{ padding: 16 }}>Ingen mapper her.</T> : null}
              {list?.map((f) => {
                const off = Boolean(req.exclude && isInside(f.path, req.exclude));
                return (
                  <Pressable key={f.id} disabled={off} onPress={() => setPath(f.path)} style={(p) => [st.row, off && { opacity: 0.35 }, (p.pressed || (p as { hovered?: boolean }).hovered) && { backgroundColor: colors.card3 }]} accessibilityRole="button">
                    <Icon name="folder" size={20} color={colors.accent} />
                    <T size={15} style={{ flex: 1 }} numberOfLines={1}>{f.name}</T>
                    <Icon name="chevronRight" size={16} color={colors.faint} />
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
          <View style={st.buttons}>
            <Button title="Ny mappe" icon="folderPlus" variant="ghost" small onPress={mkdir} />
            <View style={{ flex: 1 }} />
            <Button title="Avbryt" variant="ghost" small onPress={() => close(null)} />
            <Button title={req.ok} small disabled={blocked} onPress={() => close(path)} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const ST_ = themed(() => StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center', padding: 16 },
  box: { width: '100%', maxWidth: 480, maxHeight: '86%', backgroundColor: colors.card, borderRadius: radius.xl, borderWidth: 1, borderColor: colors.line, padding: 18 },
  list: { marginTop: 12, height: 320, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.bg, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, height: 48, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  buttons: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 14, flexWrap: 'wrap' },
}));

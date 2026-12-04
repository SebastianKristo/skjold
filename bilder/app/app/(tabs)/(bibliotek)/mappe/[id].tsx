import { useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Pressable } from '../../../../src/components/Trykk';
import { router, useLocalSearchParams } from 'expo-router';
import { api } from '../../../../src/api';
import * as A from '../../../../src/actions';
import {
  deleteFolder, getFolder, listFolders, moveToFolderAction, moveToLibrary, unlocked, unlockFolder, updateFolder, type PrivateFolder,
} from '../../../../src/avlukket';
import { choose, prompt } from '../../../../src/components/Dialog';
import { Icon } from '../../../../src/components/Icon';
import { bucketsFrom, PhotoGrid } from '../../../../src/components/PhotoGrid';
import { SelectionBar, type SelAction } from '../../../../src/components/SelectionBar';
import { FaceAvatar } from '../../../../src/components/SkjoldRing';
import { Button, Empty, ErrorView, Header, IconButton, Loading, T } from '../../../../src/components/ui';
import { plural } from '../../../../src/format';
import { useQuery } from '../../../../src/hooks';
import { select, toast } from '../../../../src/store';
import { colors } from '../../../../src/theme';

/**
 * En avlukket mappe: bildene som bare vises her (ikke i tidslinjen, søk, minner, personer eller kart). Er mappa låst,
 * spør appen om Face ID / Touch ID / koden til telefonen (på web: PIN-koden eller passordet) før noe vises.
 */
export default function PrivateFolderScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const meta = useQuery(async () => (await listFolders()).find((f) => f.id === id) ?? null, [id]);
  const f = meta.data;
  const [open, setOpen] = useState(false);
  const [trashed, setTrashed] = useState(false);

  const tryUnlock = async (x: PrivateFolder) => setOpen(await unlockFolder(x));
  useEffect(() => {
    if (f && !open) void tryUnlock(f);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [f?.id, f?.requireUnlock]);

  const q = useQuery(() => getFolder(id!, trashed), [id, trashed], Boolean(f && open && (!f.requireUnlock || unlocked.isOpen(f.id))));
  const data = q.data;
  const buckets = useMemo(() => bucketsFrom(data?.assets ?? []), [data]);
  const lookup = (aid: string) => data?.assets.find((a) => a.id === aid);

  if (meta.loading && !f) return <View style={{ flex: 1 }}><Header back title="Mappe" /><Loading /></View>;
  if (meta.error) return <View style={{ flex: 1 }}><Header back title="Mappe" /><ErrorView message={meta.error} onRetry={meta.reload} /></View>;
  if (!f) return <View style={{ flex: 1 }}><Header back title="Mappe" /><Empty icon="vault" title="Finner ikke mappa" /></View>;

  if (!open) {
    return (
      <View style={{ flex: 1 }}>
        <Header back title={f.name} />
        <Empty icon="lock" title="Mappa er låst" text={`Lås opp for å se ${plural(f.count, 'bildet', 'bildene')} i «${f.name}».`}>
          <Button title="Lås opp" icon="lock" onPress={() => void tryUnlock(f)} style={{ marginTop: 14, alignSelf: 'center' }} />
        </Empty>
      </View>
    );
  }

  const settings = async () => {
    const v = await choose(f.name, [
      { value: 'navn', label: 'Gi nytt navn', icon: 'edit' },
      { value: 'laas', label: f.requireUnlock ? 'Ikke krev Face ID/PIN for å åpne' : 'Krev Face ID/PIN for å åpne', icon: 'lock', subtitle: 'Face ID, Touch ID eller koden til telefonen i appen; PIN-kode eller passord på web' },
      { value: 'pin', label: f.hasPin ? 'Endre PIN-koden' : 'Sett en PIN-kode', icon: 'qr', subtitle: 'Til web, og telefoner uten Face ID' },
      ...(f.hasPin ? [{ value: 'utenpin', label: 'Fjern PIN-koden', icon: 'close' as const }] : []),
      { value: 'papirkurv', label: trashed ? 'Vis bildene i mappa' : 'Papirkurven i mappa', icon: 'trash' },
      { value: 'slett', label: 'Slett mappa', icon: 'trash' },
    ]);
    try {
      if (v === 'navn') {
        const name = await prompt('Nytt navn', { initial: f.name });
        if (name) { await updateFolder(f.id, { name }); meta.reload(); }
      } else if (v === 'laas') {
        await updateFolder(f.id, { requireUnlock: !f.requireUnlock });
        if (!f.requireUnlock) unlocked.unlock(f.id);
        toast(f.requireUnlock ? 'Mappa åpnes uten Face ID/PIN' : 'Mappa krever nå Face ID/PIN for å åpnes');
        meta.reload();
      } else if (v === 'pin') {
        const pin = await prompt('PIN-kode for mappa', { text: '4 til 8 sifre. Brukes på web og når telefonen ikke har Face ID.', secure: true, numeric: true, placeholder: 'PIN-kode' });
        if (pin) { await updateFolder(f.id, { pin }); toast('PIN-koden er lagret'); meta.reload(); }
      } else if (v === 'utenpin') {
        await updateFolder(f.id, { pin: null });
        meta.reload();
      } else if (v === 'papirkurv') {
        select.clear();
        setTrashed((x) => !x);
      } else if (v === 'slett') {
        const where = await choose(`Slette «${f.name}»?`, [
          { value: 'library', label: 'Flytt bildene til biblioteket', icon: 'photos', subtitle: 'De vises da i tidslinjen igjen' },
          { value: 'trash', label: 'Legg bildene i papirkurven', icon: 'trash', subtitle: 'De slettes for godt etter 30 dager' },
        ]);
        if (!where) return;
        await deleteFolder(f.id, where as 'library' | 'trash');
        toast('Mappa er slettet');
        router.back();
      }
    } catch (e) { toast((e as Error).message); }
  };

  const actions: SelAction[] = trashed
    ? [{
        icon: 'restore', label: 'Legg tilbake',
        run: async (ids) => { try { await api.restoreTrash(ids); select.clear(); toast(`La tilbake ${plural(ids.length, 'bilde', 'bilder')} i mappa`); } catch (e) { toast((e as Error).message); } },
      }]
    : [
        { icon: 'heart', label: 'Favoritt', run: (ids) => A.toggleFavorite(ids, ids.every((i) => lookup(i)?.isFavorite)) },
        {
          icon: 'photos', label: 'Flytt til biblioteket',
          run: async (ids) => {
            try { const n = await moveToLibrary(f.id, ids); select.clear(); toast(`${plural(n, 'bilde', 'bilder')} flyttet til biblioteket`); } catch (e) { toast((e as Error).message); }
          },
        },
        { icon: 'vault', label: 'Flytt til en annen mappe', run: async (ids) => { if (await moveToFolderAction(ids, f.id)) select.clear(); } },
        { icon: 'trash', label: 'Slett', danger: true, run: async (ids) => { if (await A.trash(ids)) select.clear(); } },
      ];

  const people = trashed ? [] : data?.people ?? [];
  const top = (
    <View style={{ paddingHorizontal: 16, paddingBottom: 10, gap: 10 }}>
      <View style={s.note}>
        <Icon name={f.requireUnlock ? 'lock' : 'eyeOff'} size={15} color={colors.dim} />
        <T size={12.5} color={colors.dim} style={{ flex: 1 }}>
          {trashed ? 'Papirkurven i mappa. Bildene slettes for godt etter 30 dager.' : 'Bildene her vises ikke i tidslinjen, søk, minner, personer eller kart.'}
        </T>
      </View>
      {people.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 14 }}>
          {people.map((p) => (
            <Pressable key={p.id} onPress={() => router.push(`/personer/${encodeURIComponent(p.id)}` as never)} style={{ alignItems: 'center', gap: 4, width: 64 }} accessibilityRole="link" accessibilityLabel={p.name || 'Person uten navn'}>
              <FaceAvatar personId={p.id} size={56} />
              <T size={11.5} color={colors.dim} numberOfLines={1}>{p.name || 'Uten navn'}</T>
            </Pressable>
          ))}
        </ScrollView>
      ) : null}
    </View>
  );
  const topH = 46 + (people.length ? 86 : 0);

  return (
    <View style={{ flex: 1 }}>
      <Header back title={trashed ? `${f.name}: papirkurv` : f.name} kicker="Avlukket mappe" right={<IconButton icon="settings" label="Innstillinger for mappa" onPress={settings} />} />
      {q.loading && !data ? <Loading /> : q.error ? <ErrorView message={q.error} onRetry={q.reload} /> : !data?.assets.length ? (
        <ScrollView>
          {top}
          <Empty icon={trashed ? 'trash' : 'vault'} title={trashed ? 'Papirkurven er tom' : 'Tom mappe'} text={trashed ? undefined : 'Velg bilder i biblioteket og «Flytt til mappe», eller la admin importere hit fra Immich.'} />
        </ScrollView>
      ) : (
        <PhotoGrid buckets={buckets} groupByDay={false} top={top} topHeight={topH} />
      )}
      <SelectionBar actions={actions} />
    </View>
  );
}

const s = StyleSheet.create({
  note: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8, paddingHorizontal: 12, borderRadius: 12, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line },
});

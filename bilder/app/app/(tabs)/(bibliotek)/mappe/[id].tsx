import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { AppState, ScrollView, StyleSheet, View } from 'react-native';
import { Pressable } from '../../../../src/components/Trykk';
import { router, useLocalSearchParams } from 'expo-router';
import { api } from '../../../../src/api';
import * as A from '../../../../src/actions';
import {
  bekreftelse, deleteFolder, endreKode, getFolder, laasNa, listFolders, moveToFolderAction, moveToLibrary, nyPinLagret, unlocked, unlockFolder, updateFolder,
  type PrivateFolder,
} from '../../../../src/avlukket';
import { choose, prompt } from '../../../../src/components/Dialog';
import { Icon } from '../../../../src/components/Icon';
import { bucketsFrom, PhotoGrid } from '../../../../src/components/PhotoGrid';
import { SelectionBar, type SelAction } from '../../../../src/components/SelectionBar';
import { FaceAvatar } from '../../../../src/components/SkjoldRing';
import { Button, Empty, ErrorView, Header, IconButton, Loading, T } from '../../../../src/components/ui';
import { plural } from '../../../../src/format';
import { apenTekst } from '../../../../src/avlukketLogikk';
import { useQuery } from '../../../../src/hooks';
import { select, toast } from '../../../../src/store';
import { colors } from '../../../../src/theme';

/**
 * En låst mappe: bildene som bare vises her (ikke i tidslinjen, søk, minner, personer eller kart). Er mappa låst,
 * spør appen om Face ID / Touch ID, eller viser opplåsingsarket (passord eller PIN-kode), før noe vises.
 * «Lås nå» øverst låser med en gang, på alle enheter. Mappa låses også selv når «Hold åpen»-tiden er ute.
 */
export default function PrivateFolderScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const meta = useQuery(async () => (await listFolders()).find((f) => f.id === id) ?? null, [id]);
  const f = meta.data;
  const [open, setOpen] = useState(false);
  const [trashed, setTrashed] = useState(false);

  const tryUnlock = async (x: PrivateFolder) => setOpen(await unlockFolder(x));
  // Låst et annet sted (Lås nå, Lås alle nå, appen i bakgrunnen): vis låsen igjen.
  const låstNå = useSyncExternalStore((l) => unlocked.abonner(l), () => (f ? unlocked.isOpen(f.id) : false), () => false);
  useEffect(() => { if (open && f?.requireUnlock && !låstNå) setOpen(false); }, [låstNå, open, f]);
  // Tiden går ut: sjekk hvert tiende sekund, og vis hvor lenge mappa er åpen.
  const [, tikk] = useState(0);
  useEffect(() => {
    if (!open || !f?.requireUnlock) return;
    const t = setInterval(() => { if (!unlocked.isOpen(f.id)) setOpen(false); tikk((x) => x + 1); }, 10_000);
    return () => clearInterval(t);
  }, [open, f]);
  useEffect(() => {
    if (f && !open) void tryUnlock(f);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [f?.id, f?.requireUnlock]);

  const q = useQuery(() => getFolder(id!, trashed), [id, trashed], Boolean(f && (!f.requireUnlock || (open && unlocked.isOpen(f.id)))));
  const data = q.data;
  // Skjul innholdet når appen går i bakgrunnen (nøklene glemmes da, se avlukket.ts).
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => { if (st === 'background') setOpen(false); });
    return () => sub.remove();
  }, []);
  // Nøkkelen fra serveren er utløpt (eller appen har vært i bakgrunnen): vis låsen igjen.
  useEffect(() => {
    if (open && f?.requireUnlock && !unlocked.isOpen(f.id)) setOpen(false);
  }, [open, f, q.error]);
  const buckets = useMemo(() => bucketsFrom(data?.assets ?? []), [data]);
  const lookup = (aid: string) => data?.assets.find((a) => a.id === aid);

  if (meta.loading && !f) return <View style={{ flex: 1 }}><Header back title="Mappe" /><Loading /></View>;
  if (meta.error) return <View style={{ flex: 1 }}><Header back title="Mappe" /><ErrorView message={meta.error} onRetry={meta.reload} /></View>;
  if (!f) return <View style={{ flex: 1 }}><Header back title="Mappe" /><Empty icon="vault" title="Finner ikke mappa" /></View>;

  if (f.requireUnlock && !open) {
    return (
      <View style={{ flex: 1 }}>
        <Header back title={f.name} />
        <Empty icon="keyhole" title="Mappa er låst" text={`Lås opp for å se ${plural(f.count, 'bildet', 'bildene')} i «${f.name}».`}>
          <Button title="Lås opp" icon="unlock" onPress={() => void tryUnlock(f)} style={{ marginTop: 14, alignSelf: 'center' }} />
        </Empty>
      </View>
    );
  }

  const settings = async () => {
    const v = await choose(f.name, [
      { value: 'navn', label: 'Gi nytt navn', icon: 'edit' },
      { value: 'pin', label: f.hasPin ? 'Endre koden' : 'Lag en kode', icon: 'key', subtitle: f.hasPin ? 'Bytt passord eller PIN-kode' : 'Passord eller PIN-kode. Trengs for Face ID i appen' },
      { value: 'laas', label: f.requireUnlock ? 'Ikke krev kode for å åpne' : 'Krev kode for å åpne', icon: f.requireUnlock ? 'unlock' : 'lock', subtitle: f.requireUnlock ? 'Mappa blir bare skjult, ikke låst' : 'Passord, PIN-kode eller Face ID / Touch ID' },
      ...(f.hasPin ? [{ value: 'utenpin', label: 'Fjern koden', icon: 'close' as const, subtitle: 'Da åpnes mappa med passordet til kontoen' }] : []),
      { value: 'papirkurv', label: trashed ? 'Vis bildene i mappa' : 'Papirkurven i mappa', icon: 'trash' },
      { value: 'slett', label: 'Slett mappa', icon: 'trash' },
    ]);
    try {
      if (v === 'navn') {
        const name = await prompt('Nytt navn', { initial: f.name });
        if (name) { await updateFolder(f.id, { name }); meta.reload(); }
      } else if (v === 'laas') {
        // Å slå av låsen krever gjeldende PIN-kode (eller passordet).
        const b = f.requireUnlock ? await bekreftelse(f) : {};
        if (!b) return;
        await updateFolder(f.id, { requireUnlock: !f.requireUnlock, ...b });
        if (!f.requireUnlock) { unlocked.lock(f.id); setOpen(false); }
        toast(f.requireUnlock ? 'Mappa åpnes uten kode' : 'Mappa krever nå kode for å åpnes');
        meta.reload();
      } else if (v === 'pin') {
        if (await endreKode(f)) {
          toast('Den nye koden er lagret');
          meta.reload();
        }
      } else if (v === 'utenpin') {
        const b = await bekreftelse(f);
        if (!b) return;
        await updateFolder(f.id, { pin: null, ...b });
        await nyPinLagret(f, null);
        if (f.requireUnlock) setOpen(false);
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
          icon: 'photos', label: 'Flytt ut',
          run: async (ids) => {
            try { const n = await moveToLibrary(f.id, ids); select.clear(); toast(`${plural(n, 'bilde', 'bilder')} flyttet til biblioteket`); } catch (e) { toast((e as Error).message); }
          },
        },
        { icon: 'lock', label: 'Flytt til en annen låst mappe', run: async (ids) => { if (await moveToFolderAction(ids, f.id)) select.clear(); } },
        { icon: 'trash', label: 'Slett', danger: true, run: async (ids) => { if (await A.trash(ids)) select.clear(); } },
      ];

  const people = trashed ? [] : data?.people ?? [];
  const top = (
    <View style={{ paddingHorizontal: 16, paddingBottom: 10, gap: 10 }}>
      <View style={s.note}>
        <Icon name={f.requireUnlock ? 'lock' : 'eyeOff'} size={15} color={colors.dim} />
        <T size={12.5} color={colors.dim} style={{ flex: 1 }}>
          {trashed ? 'Papirkurven i mappa. Bildene slettes for godt etter 30 dager.' : f.requireUnlock ? 'Bildene her vises ikke i tidslinjen, søk, minner, personer, kart eller delte lenker.' : 'Mappa er ikke låst, bare skjult. Lag en kode under ⚙ for å låse den.'}
        </T>
        {f.requireUnlock && !trashed ? <T size={11.5} mono color={colors.goldDeep}>{apenTekst(unlocked.rest(f.id))}</T> : null}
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
      <Header back title={trashed ? `${f.name}: papirkurv` : f.name} kicker="Låst mappe" right={
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          {f.requireUnlock ? (
            <Pressable onPress={() => { void laasNa(f.id); setOpen(false); toast('Mappa er låst'); }} style={(p) => [s.laasNa, p.pressed && { opacity: 0.7 }]} accessibilityRole="button" accessibilityLabel="Lås nå">
              <Icon name="lock" size={15} color={colors.bgDeep} />
              <T size={12.5} weight="semibold" color={colors.bgDeep}>Lås nå</T>
            </Pressable>
          ) : null}
          <IconButton icon="settings" label="Innstillinger for mappa" onPress={settings} />
        </View>
      } />
      {q.loading && !data ? <Loading /> : q.error ? <ErrorView message={q.error} onRetry={q.reload} /> : !data?.assets.length ? (
        <ScrollView>
          {top}
          <Empty icon={trashed ? 'trash' : 'vault'} title={trashed ? 'Papirkurven er tom' : 'Tom mappe'} text={trashed ? undefined : 'Velg bilder i biblioteket, trykk ⋯ og «Flytt til låst mappe». Admin kan også importere hit fra Immich.'} />
        </ScrollView>
      ) : (
        <PhotoGrid buckets={buckets} groupByDay={false} top={top} topHeight={topH} />
      )}
      <SelectionBar hentAlle={async () => buckets.flatMap(g => g.assets?.map(a => a.id) ?? [])} actions={actions} />
    </View>
  );
}

const s = StyleSheet.create({
  laasNa: { flexDirection: 'row', alignItems: 'center', gap: 5, height: 32, paddingHorizontal: 12, borderRadius: 999, backgroundColor: colors.goldDeep },
  note: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8, paddingHorizontal: 12, borderRadius: 12, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line },
});

import { useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Image } from 'expo-image';
import { api } from '../../../src/api';
import { confirm, prompt } from '../../../src/components/Dialog';
import { bucketsFrom, PhotoGrid } from '../../../src/components/PhotoGrid';
import { defaultActions, SelectionBar } from '../../../src/components/SelectionBar';
import { PersonCircle } from '../../../src/components/Tiles';
import { Button, Empty, Header, IconButton, Loading, T } from '../../../src/components/ui';
import { plural } from '../../../src/format';
import { useQuery } from '../../../src/hooks';
import { toast } from '../../../src/store';
import { colors, radius } from '../../../src/theme';

/** Én person: bildene, gi navn, slå sammen med andre og skjul. */
export default function PersonScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const p = useQuery(() => api.person(id), [id]);
  const assets = useQuery(() => api.personAssets(id), [id]);
  const buckets = useMemo(() => bucketsFrom(assets.data ?? []), [assets.data]);
  const [merging, setMerging] = useState(false);
  const lookup = (x: string) => assets.data?.find((a) => a.id === x);
  const name = p.data?.name;

  const rename = async () => {
    const n = await prompt(name ? 'Endre navn' : 'Hvem er dette?', { initial: name ?? '', placeholder: 'Navn' });
    if (n) await api.updatePerson(id, { name: n }).catch((e: Error) => toast(e.message));
  };
  const hide = async () => {
    const hidden = Boolean(p.data?.isHidden);
    if (!hidden && !(await confirm('Skjule personen?', 'Personen vises ikke i Utforsk og Personer. Du finner den igjen under «Skjulte».', { ok: 'Skjul' }))) return;
    await api.updatePerson(id, { is_hidden: !hidden }).catch((e: Error) => toast(e.message));
  };

  const top = (
    <View>
      <Header back title={name || 'Uten navn'} kicker={assets.data ? plural(assets.data.length, 'bilde', 'bilder') : undefined}
        right={
          <>
            <IconButton icon="merge" label="Slå sammen" onPress={() => setMerging(true)} />
            <IconButton icon={p.data?.isHidden ? 'eye' : 'eyeOff'} label={p.data?.isHidden ? 'Vis personen' : 'Skjul personen'} onPress={hide} />
          </>
        }
      />
      <View style={s.hero}>
        <Image source={api.source(api.personThumbUrl(id))} style={s.face} contentFit="cover" />
        <View style={{ flex: 1, gap: 8 }}>
          {!name ? <T size={14} color={colors.dim}>Gi personen et navn, så kan du søke etter den.</T> : null}
          <Button title={name ? 'Endre navn' : 'Gi navn'} icon="edit" small variant={name ? 'secondary' : 'primary'} onPress={rename} style={{ alignSelf: 'flex-start' }} />
        </View>
      </View>
    </View>
  );

  return (
    <View style={{ flex: 1 }}>
      {top}
      {assets.loading && !assets.data ? <Loading /> : (
        <PhotoGrid buckets={buckets} groupByDay={false} scroller={buckets.length > 3} emptyView={<Empty icon="person" title="Ingen bilder" />} />
      )}
      <SelectionBar actions={defaultActions(lookup)} />
      {merging ? <MergeDialog id={id} name={name} onClose={() => setMerging(false)} /> : null}
    </View>
  );
}

/** Velg andre personer som er den samme, og slå dem sammen med denne. */
function MergeDialog({ id, name, onClose }: { id: string; name?: string | null; onClose: () => void }) {
  const q = useQuery(() => api.people(), []);
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const others = (q.data ?? []).filter((x) => x.id !== id);
  const toggle = (x: string) => setChosen((c) => { const n = new Set(c); if (n.has(x)) n.delete(x); else n.add(x); return n; });
  const merge = async () => {
    setBusy(true);
    try {
      await api.mergePeople(id, [...chosen]);
      toast(`Slo sammen ${plural(chosen.size + 1, 'person', 'personer')}`);
      onClose();
    } catch (e) { toast((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <Modal transparent visible animationType="fade" onRequestClose={onClose}>
      <View style={s.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Lukk" />
        <View style={s.box}>
          <T weight="semibold" size={18}>Slå sammen med {name || 'denne personen'}</T>
          <T size={13.5} color={colors.dim} style={{ marginTop: 4 }}>Velg ansiktene som er samme person. Bildene deres flyttes hit.</T>
          {q.loading ? <Loading /> : (
            <ScrollView style={{ maxHeight: 420, marginTop: 14 }} contentContainerStyle={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {others.map((o) => <PersonCircle key={o.id} person={o} size={70} selected={chosen.has(o.id)} onPress={() => toggle(o.id)} />)}
            </ScrollView>
          )}
          <View style={s.buttons}>
            <Button title="Avbryt" variant="ghost" small onPress={onClose} />
            <Button title={chosen.size ? `Slå sammen ${chosen.size + 1}` : 'Slå sammen'} small disabled={!chosen.size} loading={busy} onPress={merge} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  hero: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingHorizontal: 16, paddingBottom: 8 },
  face: { width: 84, height: 84, borderRadius: 42, backgroundColor: colors.card3, borderWidth: 2, borderColor: colors.accent },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center', padding: 20 },
  box: { width: '100%', maxWidth: 560, backgroundColor: colors.card, borderRadius: radius.xl, borderWidth: 1, borderColor: colors.line, padding: 20, zIndex: 2 },
  buttons: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10, marginTop: 16 },
});

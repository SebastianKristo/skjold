import { useEffect, useState } from 'react';
import { SNARVEI, snarveiApp, visNavn } from '../core/snarvei';
import { Platform, ScrollView, View } from 'react-native';
import { Pressable } from './Trykk';
import { åpneDelArk } from './DelArk';
import {
  addToProject, copy, isMine, move, openEntry, remove, rename, sendTo, setColor, setLabels, setPinned, shareLink, toggleOffline, toggleStar,
} from '../actions';
import { api } from '../api';
import { FOLDER_COLORS, LABELS, folderColor } from '../core/color';
import { canPreview, KIND_LABEL, kindOf } from '../core/filetype';
import { formatBytes, formatDate } from '../core/format';
import type { Entry, EntryInfo, LabelKey } from '../core/types';
import { isOffline, offlineSupported } from '../offline';
import { colors } from '../theme';
import { FileIcon } from './FileIcon';
import { kanÅpnes, kontorApperStøttes, åpneIKontor } from '../kontor';
import { kontorSlagFor } from '../core/kontorApper';
import { Icon } from './Icon';
import { openSheet, RoundAction, SheetHead, SheetLabel, SheetRow, SheetGroup } from './Sheet';
import { T } from './ui';
import { endrePassord, fjernLås, låsMappe, låsNå } from './Laast';

// Arket for én fil eller mappe (⋮ og langt trykk i forhåndsvisningen): hurtigknapper, farge, etiketter, prosjekter
// og resten av handlingene.

/** Åpne arket for en fil eller mappe. */
export function showActions(e: Entry, opts: { inline?: boolean } = {}) {
  openSheet((close) => <EntrySheet entry={e} inline={opts.inline} close={close} />);
}

function EntrySheet({ entry, inline, close }: { entry: Entry; inline?: boolean; close: () => void }) {
  const [info, setInfo] = useState<EntryInfo | null>(null);
  // Et sent infosvar må ikke overskrive valg gjort mens arket lastet.
  const [changes, setChanges] = useState<Partial<Entry>>({});
  const e: Entry = { ...entry, ...info, ...changes };
  const mine = isMine(entry);
  useEffect(() => {
    let alive = true;
    api.client.info({ id: entry.id }).then(i => {
      if (alive && i.id === entry.id && i.name) setInfo(i);
    }).catch(() => undefined);
    return () => { alive = false; };
  }, [entry.id]);
  const kind = kindOf(e);
  const folder = e.type === 'folder';
  const pinned = info?.pinned ?? false;
  const labels = e.labels ?? [];
  const off = mine && isOffline(e.path);
  // Låst mappe, eller noe som ligger i en: ikke del, ikke Kontor.
  const låst = Boolean(e.locked || e.encrypted);

  // Kjør en handling etter at arket er lukket (dialogene vises over arket ellers).
  const after = (fn: () => unknown) => () => { close(); setTimeout(() => void fn(), Platform.OS === 'web' ? 0 : 280); };

  /** Vis valget med en gang, og ta det tilbake hvis serveren ikke lagret det (så lenge du ikke har valgt noe nytt siden). */
  const endre = (ny: Partial<Entry>, lagre: () => Promise<boolean>) => {
    const nøkler = Object.keys(ny) as (keyof Entry)[];
    const før = Object.fromEntries(nøkler.map((k) => [k, e[k]])) as Partial<Entry>;
    setChanges(old => ({ ...old, ...ny }));
    void lagre().then((ok) => {
      if (!ok) setChanges(old => (nøkler.every((k) => old[k] === ny[k]) ? { ...old, ...før } : old));
    });
  };
  const toggleLabel = (k: LabelKey) => {
    const next = labels.includes(k) ? labels.filter((x) => x !== k) : [...labels, k];
    const ordered = LABELS.map((l) => l.key).filter((x) => next.includes(x));
    endre({ labels: ordered }, () => setLabels(e, ordered));
  };
  const pickColor = (c: string | null) => endre({ color: c }, () => setColor(e, c));

  const subtitle = [folder ? 'Mappe' : snarveiApp(e) ? SNARVEI[snarveiApp(e)!].produkt : KIND_LABEL[kind], !folder ? formatBytes(e.size) : null, e.mtime ? formatDate(e.mtime) : null, e.owner?.name ? `delt av ${e.owner.name}` : null].filter(Boolean).join(' · ');

  return (
    <View>
      <SheetHead left={<FileIcon entry={e} size={44} />} title={visNavn(e)} subtitle={subtitle} onClose={close} />

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 7, paddingHorizontal: 16, paddingVertical: 6 }}>
        {kanÅpnes(e) && !låst ? <RoundAction icon="edit" label="Rediger" color="#d9a441" onPress={after(() => åpneIKontor(e))} /> : null}
        {mine && !låst ? <RoundAction icon="link" label="Del" color="#7a8cff" onPress={after(() => åpneDelArk(e))} /> : null}
        {!folder ? <RoundAction icon={Platform.OS === 'web' ? 'download' : 'share'} label={Platform.OS === 'web' ? 'Last ned' : 'Send til'} color="#5fb3a1" onPress={after(() => sendTo(e))} /> : (
          <RoundAction icon="folder" label="Åpne" color="#5fb3a1" onPress={after(() => openEntry(e, { inline }))} />
        )}
        {mine ? <RoundAction icon={e.starred ? 'starFilled' : 'star'} label={e.starred ? 'Stjerne' : 'Stjernemerk'} color="#f0c46a" active={e.starred} onPress={() => endre({ starred: !e.starred }, () => toggleStar(e))} /> : null}
        <RoundAction icon="pushpin" label={pinned ? 'Festet' : 'Fest på Hjem'} color={colors.accent} active={pinned} onPress={async () => { if (await setPinned(e, !pinned)) setInfo(i => i && { ...i, pinned: !pinned }); }} disabled={!info} />
      </View>

      {mine && folder ? (
        <>
          <SheetLabel>Farge</SheetLabel>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingHorizontal: 18 }}>
            {FOLDER_COLORS.map((c) => {
              const on = (e.color ?? null) === c.color;
              const fill = c.color ?? folderColor({ color: null });
              return (
                <Pressable key={c.name} onPress={() => pickColor(c.color)} accessibilityRole="button" accessibilityLabel={`Farge ${c.name}`} accessibilityState={{ selected: on }}
                  style={{ width: 48, height: 48, borderRadius: 24, borderWidth: 2, borderColor: on ? colors.text : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
                  <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: fill, alignItems: 'center', justifyContent: 'center' }}>
                    {on ? <Icon name="check" size={16} color="#ffffff" strokeWidth={2.6} /> : null}
                  </View>
                </Pressable>
              );
            })}
          </ScrollView>
        </>
      ) : null}

      {mine ? (
        <>
          <SheetLabel>Etiketter</SheetLabel>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 18 }}>
            {LABELS.map((l) => {
              const on = labels.includes(l.key);
              return (
                <Pressable key={l.key} onPress={() => toggleLabel(l.key)} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={`Etikett ${l.name}`}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 7, minHeight: 44, paddingHorizontal: 10, borderRadius: 22, borderWidth: 1, borderColor: on ? l.color : colors.line, backgroundColor: on ? `${l.color}2e` : colors.card2 }}>
                  <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: l.color }} />
                  <T size={13} weight="medium">{l.name}</T>
                  {on ? <Icon name="check" size={14} color={colors.text} strokeWidth={2.4} /> : null}
                </Pressable>
              );
            })}
          </View>
        </>
      ) : null}

      <View style={{ height: 12 }} />
      <SheetGroup>
      {snarveiApp(e) ? <SheetRow icon="open" title={`Åpne i ${SNARVEI[snarveiApp(e)!].produkt}`} onPress={after(() => openEntry(e, { inline }))} /> : null}
      {!folder && canPreview(kind) ? <SheetRow icon="eye" title="Vis" onPress={after(() => openEntry(e, { inline }))} /> : null}
      {mine && folder && !e.locked && !e.encrypted && !e.shared && e.path !== '/' ? <SheetRow icon="lock" title="Lås mappe" subtitle="Eget passord, kryptert på serveren" color="#d9a441" onPress={after(() => låsMappe(e))} /> : null}
      {mine && e.locked ? <SheetRow icon="lock" title="Lås nå" subtitle="Låses på alle enheter" color="#d9a441" onPress={after(() => låsNå(e))} /> : null}
      {mine && e.locked ? <SheetRow icon="key" title="Endre passord" onPress={after(() => endrePassord(e))} /> : null}
      {mine && e.locked ? <SheetRow icon="unlock" title="Fjern lås" subtitle="Dekrypterer filene" onPress={after(() => fjernLås(e))} /> : null}
      {kontorApperStøttes && kanÅpnes(e) && !låst && kontorSlagFor(e.name) ? <SheetRow icon="globe" title="Åpne i nettleseren" subtitle="Redigeringen i nettleseren i stedet for i Skjold-appen" onPress={after(() => åpneIKontor(e, { nettleser: true }))} /> : null}
      <SheetRow icon="project" title="Legg i prosjekt" subtitle={info?.projects.length ? `Med i ${info.projects.map((p) => p.name).join(', ')}` : undefined} onPress={after(() => addToProject([e]))} />
      {mine && offlineSupported && !låst ? <SheetRow icon={off ? 'offlineOn' : 'offline'} title={off ? 'Fjern fra offline' : 'Tilgjengelig offline'} color={off ? colors.ok : undefined} onPress={after(() => toggleOffline(e))} /> : null}
      </SheetGroup>
      {mine ? <SheetGroup>
      <SheetRow icon="edit" title="Gi nytt navn" onPress={after(() => rename(e))} />
      {mine ? <SheetRow icon="move" title="Flytt" onPress={after(() => move(e))} /> : null}
      {mine && !e.locked ? <SheetRow icon="copy" title="Lag kopi" onPress={after(() => copy(e))} /> : null}
      </SheetGroup> : null}
      {mine ? <SheetGroup><SheetRow icon="trash" title="Flytt til papirkurven" danger onPress={after(() => remove(e))} /></SheetGroup> : null}
      {info ? (
        <T size={11.5} color={colors.faint} mono style={{ paddingHorizontal: 18, marginTop: 10 }}>
          {[info.versions ? `${info.versions} ${info.versions === 1 ? 'versjon' : 'versjoner'}` : null, info.shares.length ? `${info.shares.length} ${info.shares.length === 1 ? 'deling' : 'delinger'}` : null, e.created_at ? `lastet opp ${formatDate(e.created_at)}` : null].filter(Boolean).join(' · ')}
        </T>
      ) : null}
    </View>
  );
}

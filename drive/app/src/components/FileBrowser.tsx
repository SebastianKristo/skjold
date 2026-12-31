import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { BackHandler, ScrollView, StyleSheet, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Pressable } from './Trykk';
import { byttValg, friskValg } from '../utvalg';
import { åpneDelArk } from './DelArk';
import { addToProject, isMine, labelMany, moveMany, openEntry, remember, removeMany, shareLink, starMany } from '../actions';
import { LABELS } from '../core/color';
import { kindOf, type Kind } from '../core/filetype';
import { breadcrumbs } from '../core/paths';
import { SORT_LABEL, sortEntries } from '../core/sort';
import type { Entry, LabelKey, SortKey } from '../core/types';
import { useQuery, useTwoColumns } from '../hooks';
import { selection, setPrefs, usePrefs, useSelected, useSelection, useVelgModus, velgModus } from '../store';
import { useToppfelt, useToppfeltAktiv } from '../toppfelt';
import { material, colors, radius, themed } from '../theme';
import { DetailPane } from './DetailPane';
import { choose } from './Dialog';
import { FileList } from './FileList';
import { LaastLinje, LaastPanel, låstMappeFra } from './Laast';
import { FilerAntall } from './FilerOppsett';
import { Icon, type IconName } from './Icon';
import { useBottomInset } from './layout';
import { Empty, ErrorView, Header, IconButton, Skjelett, T } from './ui';

// Felles side for mapper og lister (Filer, nylige, stjernemerket, søk, prosjekter): topptekst, filtre, sortering,
// liste/rutenett, flervalg med handlingslinje, og høyre kolonne på iPad.

export interface BrowserProps {
  title: string;
  kicker?: string;
  back?: boolean;
  load: () => Promise<Entry[]>;
  deps: unknown[];
  /** Mappen vi står i (gir brødsmuler). */
  folder?: string | null;
  /** Navnet på roten i brødsmulene (standard «Min Drive»; en disk har sitt eget navn). */
  rootName?: string;
  /** Behold rekkefølgen fra serveren (nylige). */
  keepOrder?: boolean;
  showPath?: boolean;
  empty: { icon: IconName; title: string; text?: string };
  right?: ReactNode;
  top?: ReactNode;
  onMore?: (e: Entry) => void;
  enabled?: boolean;
  onBreadcrumb?: (path: string) => void;
  /** Trykk på en oppføring (standard: åpne). */
  onOpen?: (e: Entry) => void;
  /** Vis filtrene for type og etikett (standard: ja). */
  filters?: boolean;
  /** Flervalg med langt trykk (standard: ja, unntatt når `onMore` er satt). */
  selectable?: boolean;
  /** Mappen vi står i er låst, men åpen: vis «Låst opp» og «Lås nå» øverst. */
  laast?: { id: string; name: string } | null;
  /** Ekstra knapper i handlingslinja ved flervalg (f.eks. «Fjern fra prosjektet»). */
  extraActions?: { icon: IconName; label: string; run: (list: Entry[]) => Promise<unknown> | void }[];
}

const TYPES: { value: string; label: string; kinds: Kind[] }[] = [
  { value: '', label: 'Alle typer', kinds: [] },
  { value: 'folder', label: 'Mapper', kinds: ['folder'] },
  { value: 'document', label: 'Dokumenter', kinds: ['doc', 'sheet', 'slides', 'text', 'code', 'pdf'] },
  { value: 'pdf', label: 'PDF', kinds: ['pdf'] },
  { value: 'image', label: 'Bilder', kinds: ['image'] },
  { value: 'video', label: 'Video', kinds: ['video'] },
  { value: 'audio', label: 'Lyd', kinds: ['audio'] },
  { value: 'archive', label: 'Arkiv', kinds: ['archive'] },
];

export function FileBrowser({ title, kicker, back, load, deps, folder, rootName, keepOrder, showPath, empty, right, top, onMore, enabled = true, onBreadcrumb, onOpen, filters = true, selectable, extraActions, laast }: BrowserProps) {
  const s = S();
  const prefs = usePrefs();
  const two = useTwoColumns();
  const sel = useSelected();
  const picked = useSelection();
  const bottom = useBottomInset();
  const [type, setType] = useState('');
  const [label, setLabel] = useState<LabelKey | null>(null);
  const q = useQuery(async () => { const r = await load(); remember(r); return r; }, deps, enabled);
  const canSelect = selectable ?? !onMore;
  // iPad: tittelen, Velg og Visning står i toppfeltet (som i Filer-appen).
  const toppfelt = useToppfeltAktiv();
  const modus = useVelgModus() && canSelect;

  // Flervalget gjelder bare denne siden.
  useEffect(() => () => { selection.set([]); velgModus.set(false); }, []);
  useEffect(() => { selection.set([]); velgModus.set(false); }, deps); // eslint-disable-line react-hooks/exhaustive-deps

  const list = useMemo(() => {
    let l = q.data ?? [];
    if (type) { const kinds = TYPES.find((t) => t.value === type)?.kinds ?? []; l = l.filter((e) => kinds.includes(kindOf(e))); }
    if (label) l = l.filter((e) => e.labels?.includes(label));
    return keepOrder ? l : sortEntries(l, prefs.sort, prefs.order);
  }, [q.data, type, label, keepOrder, prefs.sort, prefs.order]);

  const pickedIds = useMemo(() => new Set(picked.map((e) => e.id)), [picked]);
  // Når det siste elementet fjernes, avsluttes markeringen, også når den startet med «Velg».
  const toggle = (e: Entry) => {
    const { valgte, tomt } = byttValg(selection.get(), e);
    selection.set(valgte);
    if (tomt) velgModus.set(false);
  };
  const selecting = picked.length > 0 || modus;
  // Filer som er slettet eller flyttet herfra (også på en annen enhet), skal ikke bli stående som valgt.
  useEffect(() => { if (q.data) selection.set((o) => friskValg(o, q.data!)); }, [q.data]);
  // Android: tilbakeknappen avslutter markeringen før den går ut av mappen.
  useFocusEffect(useCallback(() => {
    if (!selecting) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { selection.set([]); velgModus.set(false); return true; });
    return () => sub.remove();
  }, [selecting]));

  const sortMenu = async () => {
    const v = await choose('Sorter etter', (['name', 'mtime', 'size'] as SortKey[]).flatMap((k) => [
      { value: `${k}:asc`, label: `${SORT_LABEL[k]}, ${k === 'name' ? 'A–Å' : k === 'mtime' ? 'eldste først' : 'minste først'}`, icon: (prefs.sort === k && prefs.order === 'asc' ? 'check' : 'sort') as IconName },
      { value: `${k}:desc`, label: `${SORT_LABEL[k]}, ${k === 'name' ? 'Å–A' : k === 'mtime' ? 'nyeste først' : 'største først'}`, icon: (prefs.sort === k && prefs.order === 'desc' ? 'check' : 'sort') as IconName },
    ]));
    if (v) { const [sort, order] = v.split(':') as [SortKey, 'asc' | 'desc']; setPrefs({ sort, order }); }
  };
  const typeMenu = async () => {
    const v = await choose('Type', TYPES.map((t) => ({ value: t.value || 'alle', label: t.label, icon: (type === t.value ? 'check' : 'filter') as IconName })));
    if (v) setType(v === 'alle' ? '' : v);
  };

  const toolbar = (
    <View>
      {top}
      {q.error && q.data && !q.loading ? (
        <Pressable onPress={q.reload} accessibilityRole="button" style={{ padding: 16 }}>
          <T color={colors.accentText}>Kunne ikke oppdatere. Viser tidligere resultater. Prøv igjen</T>
        </Pressable>
      ) : null}
      {laast ? <LaastLinje mappe={laast} /> : null}
      {folder && folder !== '/' ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.crumbs}>
          {breadcrumbs(folder, rootName).map((c, i, a) => (
            <View key={c.path} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              {i > 0 ? <Icon name="chevronRight" size={13} color={colors.faint} /> : null}
              <Pressable disabled={i === a.length - 1} onPress={() => onBreadcrumb?.(c.path)} hitSlop={6} accessibilityRole="link">
                <T size={12.5} color={i === a.length - 1 ? colors.text : colors.dim} weight={i === a.length - 1 ? 'medium' : 'regular'}>{c.name}</T>
              </Pressable>
            </View>
          ))}
        </ScrollView>
      ) : null}
      <View style={s.tools}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flex: 1 }} contentContainerStyle={{ gap: 8, alignItems: 'center', paddingRight: 8 }}>
          {!keepOrder ? (
            <Pressable onPress={sortMenu} style={s.chip} accessibilityRole="button" accessibilityLabel={`Sortert etter ${SORT_LABEL[prefs.sort]}`}>
              <Icon name="sort" size={15} color={colors.dim} />
              <T size={13} weight="medium">{SORT_LABEL[prefs.sort]}</T>
              <T size={11} mono color={colors.dim}>{prefs.order === 'asc' ? '↑' : '↓'}</T>
            </Pressable>
          ) : null}
          {filters ? (
            <>
              <Pressable onPress={type ? () => setType('') : typeMenu} style={[s.chip, type && s.chipOn]} accessibilityRole="button" accessibilityLabel={type ? `Type: ${TYPES.find((t) => t.value === type)?.label}. Trykk for å fjerne.` : 'Filtrer på type'}>
                <Icon name="filter" size={14} color={type ? colors.accentText : colors.dim} />
                <T size={13} weight="medium" color={type ? colors.accentText : colors.text}>{type ? TYPES.find((t) => t.value === type)?.label : 'Type'}</T>
                <Icon name={type ? 'close' : 'chevronDown'} size={13} color={type ? colors.accentText : colors.dim} />
              </Pressable>
              {LABELS.map((l) => {
                const on = label === l.key;
                return (
                  <Pressable key={l.key} onPress={() => setLabel(on ? null : l.key)} style={[s.dotChip, on && { borderColor: l.color, backgroundColor: `${l.color}26` }]} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={`Etikett ${l.name}`}>
                    <View style={{ width: 11, height: 11, borderRadius: 6, backgroundColor: l.color }} />
                    {on ? <T size={12.5} weight="medium">{l.name}</T> : null}
                  </Pressable>
                );
              })}
            </>
          ) : null}
          {keepOrder && !filters ? <T size={12.5} color={colors.dim}>{q.data ? `${q.data.length} ${q.data.length === 1 ? 'element' : 'elementer'}` : ''}</T> : null}
        </ScrollView>
        {toppfelt ? null : <View style={s.seg}>
          {(['list', 'grid'] as const).map((l) => (
            <Pressable key={l} onPress={() => setPrefs({ layout: l })} style={[s.segBtn, prefs.layout === l && s.segOn]} accessibilityRole="button" accessibilityState={{ selected: prefs.layout === l }} accessibilityLabel={l === 'list' ? 'Liste' : 'Rutenett'}>
              <Icon name={l} size={17} color={prefs.layout === l ? colors.accentText : colors.dim} />
            </Pressable>
          ))}
        </View>}
      </View>
    </View>
  );

  // «Visning» i toppfeltet: rutenett eller liste, og sorteringen.
  const visningMeny = async () => {
    const v = await choose('Visning', [
      { value: 'grid', label: 'Rutenett', icon: prefs.layout === 'grid' ? 'check' : 'grid' },
      { value: 'list', label: 'Liste', icon: prefs.layout === 'list' ? 'check' : 'list' },
      ...(!keepOrder ? [{ value: 'sort', label: `Sorter etter (${SORT_LABEL[prefs.sort].toLowerCase()})`, icon: 'sort' as IconName }] : []),
    ]);
    if (v === 'grid' || v === 'list') setPrefs({ layout: v });
    else if (v === 'sort') void sortMenu();
  };

  let body: ReactNode;
  // Mappen (eller en mappe over den) er låst: serveren svarte 423.
  const låst = låstMappeFra(q.feil);
  if (låst) body = <LaastPanel key={låst.id} mappe={låst} onApen={q.reload} />;
  else if (q.error && !q.data && !q.loading) body = <>{top}<ErrorView message={q.error} onRetry={q.reload} /></>;
  else {
    // Mens mappen lastes: skjelettet i lista (under verktøylinja), så ingenting hopper når filene kommer.
    const laster = !q.data;
    const filtered = (type || label) && Boolean(q.data?.length);
    body = (
      <FileList
        entries={laster ? [] : list}
        layout={prefs.layout}
        onOpen={onOpen ?? (e => openEntry(e))}
        selectedId={two ? sel?.id : null}
        header={toolbar}
        empty={laster ? <Skjelett layout={prefs.layout} /> : filtered ? <Empty icon="filter" title="Ingen treff" text="Ingenting her passer med filteret." /> : <Empty icon={empty.icon} title={empty.title} text={empty.text} />}
        refreshing={q.loading && Boolean(q.data)}
        onRefresh={q.reload}
        showPath={showPath}
        onMore={onMore}
        inline={two}
        picked={canSelect ? pickedIds : undefined}
        onSelect={canSelect ? toggle : undefined}
        velger={modus}
        footer={toppfelt ? <FilerAntall tekst={`${list.length} ${list.length === 1 ? 'objekt' : 'objekter'}`} undertekst={keepOrder ? undefined : `Sortert etter ${SORT_LABEL[prefs.sort].toLowerCase()}`} /> : undefined}
        extraBottom={picked.length > 0 ? 80 : 0}
      />
    );
  }

  const mineOnly = picked.every(isMine);
  const done = () => { selection.set([]); velgModus.set(false); };
  const alle = list.length > 0 && list.length === picked.length;
  useToppfelt(toppfelt ? {
    tittel: selecting ? (picked.length ? `${picked.length} valgt` : 'Velg objekter') : title,
    undertittel: selecting ? title : kicker,
    velg: canSelect ? { aktiv: selecting, onPress: selecting ? done : () => velgModus.set(true) } : undefined,
    ikoner: [{ icon: prefs.layout === 'grid' ? 'grid' : 'list', label: prefs.layout === 'grid' ? 'Rutenett. Endre visning eller sortering' : 'Liste. Endre visning eller sortering', onPress: () => void visningMeny() }],
    ekstra: selecting ? (
      <Pressable onPress={() => selection.set(alle ? [] : list)} style={s.velgAlle} accessibilityRole="button">
        <T size={14} weight="semibold" color={colors.gold}>{alle ? 'Velg ingen' : 'Velg alle'}</T>
      </Pressable>
    ) : right,
  } : null);
  const bar: { icon: IconName; label: string; run: () => unknown; hidden?: boolean }[] = [
    { icon: 'link', label: 'Del', run: () => åpneDelArk(picked[0]), hidden: picked.length !== 1 || !mineOnly },
    { icon: 'move', label: 'Flytt', run: async () => { if (await moveMany(picked)) done(); }, hidden: !mineOnly },
    { icon: 'star', label: 'Stjerne', run: async () => { if (await starMany(picked)) done(); }, hidden: !mineOnly },
    { icon: 'tag', label: 'Etikett', run: async () => { if (await labelMany(picked)) done(); }, hidden: !mineOnly },
    { icon: 'project', label: 'Prosjekt', run: async () => { if (await addToProject(picked)) done(); } },
    ...(extraActions ?? []).map((a) => ({ icon: a.icon, label: a.label, run: async () => { await a.run(picked); done(); } })),
    { icon: 'trash', label: 'Slett', run: async () => { if (await removeMany(picked)) done(); }, hidden: !mineOnly },
  ];

  return (
    <View style={{ flex: 1, flexDirection: 'row' }}>
      <View style={{ flex: 1 }}>
        {toppfelt ? null : selecting ? (
          <Header
            title={`${picked.length} valgt`}
            large={false}
            left={<IconButton icon="close" label="Avslutt flervalg" onPress={done} style={{ marginLeft: -8 }} />}
            right={<Pressable onPress={() => selection.set(list.length === picked.length ? [] : list)} hitSlop={8} accessibilityRole="button"><T size={14} weight="semibold" color={colors.accentText}>{list.length === picked.length ? 'Velg ingen' : 'Velg alle'}</T></Pressable>}
          />
        ) : <Header title={title} kicker={kicker} back={back} right={right} />}
        {body}
        {picked.length > 0 ? (
          <View style={[s.bar, { bottom: bottom + 10 }]} accessibilityRole="toolbar">
            {bar.filter((b) => !b.hidden).map((b) => (
              <Pressable key={b.label} onPress={() => void b.run()} style={(p) => [s.barBtn, p.pressed && { opacity: 0.6 }]} accessibilityRole="button" accessibilityLabel={b.label}>
                <Icon name={b.icon} size={21} color={b.icon === 'trash' ? colors.danger : colors.text} />
                <T size={10.5} weight="medium" color={b.icon === 'trash' ? colors.danger : colors.dim}>{b.label}</T>
              </Pressable>
            ))}
          </View>
        ) : null}
      </View>
      {two && sel && !selecting && list.some(x => x.id === sel.id) ? <DetailPane entry={sel} /> : null}
    </View>
  );
}

const S = themed(() => StyleSheet.create({
  crumbs: { paddingHorizontal: 16, paddingBottom: 6, gap: 4, alignItems: 'center' },
  tools: { flexDirection: 'row', alignItems: 'center', paddingLeft: 16, paddingRight: 16, paddingTop: 4, paddingBottom: 12, gap: 8 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, height: material ? 44 : 34, paddingHorizontal: 12, borderRadius: material ? 14 : 17, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line },
  chipOn: { borderRadius: material ? 24 : 17, borderColor: colors.accentLine, backgroundColor: colors.accentSoft },
  dotChip: { flexDirection: 'row', alignItems: 'center', gap: 6, height: material ? 44 : 34, minWidth: 34, paddingHorizontal: 11, borderRadius: material ? 14 : 17, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line, justifyContent: 'center' },
  seg: { flexDirection: 'row', backgroundColor: colors.card, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.line, padding: 2 },
  segBtn: { width: material ? 46 : 36, height: material ? 40 : 28, borderRadius: material ? 22 : 14, alignItems: 'center', justifyContent: 'center' },
  segOn: { backgroundColor: material ? colors.accentSoft : colors.card3 },
  bar: {
    position: 'absolute', left: 12, right: 12, flexDirection: 'row', justifyContent: 'space-around', alignItems: 'center', height: 64, paddingHorizontal: 6,
    borderRadius: material ? 36 : radius.xl, backgroundColor: material ? colors.tabbar : colors.card2, borderWidth: 1, borderColor: colors.lineStrong,
    shadowColor: '#000', shadowOpacity: 0.3, shadowRadius: 16, shadowOffset: { width: 0, height: 6 }, elevation: 8,
  },
  barBtn: { alignItems: 'center', gap: 3, minWidth: 52, paddingVertical: 6 },
  velgAlle: { height: 42, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center' },
}));

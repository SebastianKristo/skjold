import { useMemo, type ReactNode } from 'react';
import { View } from 'react-native';
import { useQuery } from '../hooks';
import type { Asset } from '../types';
import type { IconName } from './Icon';
import { bucketsFrom, PhotoGrid } from './PhotoGrid';
import { defaultActions, SelectionBar, type SelAction } from './SelectionBar';
import { FoldFavoritter, TomtArkiv } from './FoldSamling';
import { useFold } from './layout';
import { Chip, Empty, ErrorView, Header, Loading } from './ui';
import { plural } from '../format';
import { select, useSelection } from '../store';
import { useToppfelt, useToppfeltAktiv } from '../toppfelt';

/** En side med et rutenett av bilder fra én kilde (favoritter, arkiv, et sted, en ting …). */
export function AssetListScreen({ title, kicker, load, deps = [], empty, emptyIcon = 'image', emptyText, actions, right, archived, back = true }: {
  title: string; kicker?: string; load: () => Promise<Asset[]>; deps?: unknown[]; empty: string; emptyIcon?: IconName; emptyText?: string;
  actions?: (lookup: (id: string) => Asset | undefined) => SelAction[]; right?: ReactNode; archived?: boolean; back?: boolean;
}) {
  const fold = useFold();
  const favoritter = fold && emptyIcon === 'heart';
  const q = useQuery(load, deps);
  const buckets = useMemo(() => bucketsFrom(q.data ?? []), [q.data]);
  const lookup = (id: string) => q.data?.find((a) => a.id === id);
  // iPad: tittelen og «Velg» står i toppfeltet (som i Filer-appen). Forelderen vinner over Header under.
  const toppfelt = useToppfeltAktiv();
  const sel = useSelection();
  useToppfelt(toppfelt ? {
    tittel: title,
    undertittel: kicker ?? (q.data ? plural(q.data.length, 'bilde', 'bilder') : undefined),
    velg: q.data?.length ? { aktiv: sel.active, onPress: () => (sel.active ? select.clear() : select.start()) } : undefined,
    ekstra: right,
  } : null);
  return (
    <View style={{ flex: 1 }}>
      <Header back={back} title={fold && archived ? "Arkivert" : title} kicker={fold && archived ? undefined : kicker ?? (q.data ? plural(q.data.length, 'bilde', 'bilder') : undefined)} right={favoritter && q.data?.length ? <Chip tonal active label="Velg" onPress={() => select.start()} /> : right} />
      {q.loading && !q.data ? <Loading /> : q.error && !q.data ? <ErrorView message={q.error} onRetry={q.reload} /> : fold && archived && !q.data?.length ? <TomtArkiv /> : favoritter && q.data?.length ? <FoldFavoritter bilder={q.data} /> : (
        <PhotoGrid buckets={buckets} groupByDay={false} scroller={buckets.length > 3} emptyView={<Empty icon={emptyIcon} title={empty} text={emptyText} />} />
      )}
      <SelectionBar hentAlle={async () => buckets.flatMap(g => g.assets?.map(a => a.id) ?? [])} actions={actions ? actions(lookup) : defaultActions(lookup, { archived })} />
    </View>
  );
}

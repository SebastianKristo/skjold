import { useMemo, type ReactNode } from 'react';
import { View } from 'react-native';
import { useQuery } from '../hooks';
import type { Asset } from '../types';
import type { IconName } from './Icon';
import { bucketsFrom, PhotoGrid } from './PhotoGrid';
import { defaultActions, SelectionBar, type SelAction } from './SelectionBar';
import { Empty, ErrorView, Header, Loading } from './ui';
import { plural } from '../format';

/** En side med et rutenett av bilder fra én kilde (favoritter, arkiv, et sted, en ting …). */
export function AssetListScreen({ title, kicker, load, deps = [], empty, emptyIcon = 'image', emptyText, actions, right, archived, back = true }: {
  title: string; kicker?: string; load: () => Promise<Asset[]>; deps?: unknown[]; empty: string; emptyIcon?: IconName; emptyText?: string;
  actions?: (lookup: (id: string) => Asset | undefined) => SelAction[]; right?: ReactNode; archived?: boolean; back?: boolean;
}) {
  const q = useQuery(load, deps);
  const buckets = useMemo(() => bucketsFrom(q.data ?? []), [q.data]);
  const lookup = (id: string) => q.data?.find((a) => a.id === id);
  return (
    <View style={{ flex: 1 }}>
      <Header back={back} title={title} kicker={kicker ?? (q.data ? plural(q.data.length, 'bilde', 'bilder') : undefined)} right={right} />
      {q.loading && !q.data ? <Loading /> : q.error && !q.data ? <ErrorView message={q.error} onRetry={q.reload} /> : (
        <PhotoGrid buckets={buckets} groupByDay={false} scroller={buckets.length > 3} emptyView={<Empty icon={emptyIcon} title={empty} text={emptyText} />} />
      )}
      <SelectionBar actions={actions ? actions(lookup) : defaultActions(lookup, { archived })} />
    </View>
  );
}

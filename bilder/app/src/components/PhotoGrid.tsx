import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { FlatList, Platform, Pressable, StyleSheet, View, useWindowDimensions, type LayoutChangeEvent, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { router } from 'expo-router';
import { bucketLabel, bucketShort, dayKey, dayLabel } from '../format';
import { useColumns } from '../grid';
import { select, setViewerList, useSelection } from '../store';
import { colors } from '../theme';
import type { Asset } from '../types';
import { FastScroller, type ScrollMark } from './FastScroller';
import { Icon } from './Icon';
import { useBottomInset } from './layout';
import { PinchGrid } from './PinchGrid';
import { Thumb } from './Thumb';
import { T } from './ui';

// Rutenettet med bilder, gruppert på måned og dag, som tidslinjen i Bilder-fanen.
// Månedene kan komme uten bilder (bare antall) og lastes når du ruller dit (tidslinje-«buckets»,
// som i Immich). Høyden på en måned som ikke er lastet, anslås ut fra antallet, så rullefeltet
// kan hoppe rett til et år eller en måned.

export interface GridBucket {
  key: string; // «2026-11»
  count: number;
  assets?: Asset[];
}

type Row =
  | { kind: 'top'; key: string; h: number }
  | { kind: 'month'; key: string; bucket: string; h: number }
  | { kind: 'day'; key: string; label: string; ids: string[]; h: number }
  | { kind: 'assets'; key: string; assets: Asset[]; h: number }
  | { kind: 'placeholder'; key: string; bucket: string; h: number }
  | { kind: 'bottom'; key: string; h: number };

const MONTH_H = 54;
const DAY_H = 40;

/** Lag måneder av en vanlig liste med bilder (album, favoritter, søk …). */
export function bucketsFrom(assets: Asset[]): GridBucket[] {
  const map = new Map<string, Asset[]>();
  for (const a of assets) {
    const k = dayKey(a.takenAt).slice(0, 7);
    const l = map.get(k);
    if (l) l.push(a); else map.set(k, [a]);
  }
  return [...map.entries()].map(([key, list]) => ({ key, count: list.length, assets: list }));
}

export function PhotoGrid({ buckets, loadBucket, top, topHeight = 0, groupByDay = true, showMonths = true, scroller = true, emptyView, onOpen }: {
  buckets: GridBucket[];
  loadBucket?: (key: string) => void;
  top?: ReactNode;
  topHeight?: number;
  groupByDay?: boolean;
  showMonths?: boolean;
  scroller?: boolean;
  emptyView?: ReactNode;
  onOpen?: (a: Asset, list: Asset[]) => void;
}) {
  const win = useWindowDimensions();
  const [width, setWidth] = useState(win.width);
  const [height, setHeight] = useState(win.height);
  const cols = useColumns(width);
  const cell = width / cols;
  const bottom = useBottomInset();
  const sel = useSelection();
  const list = useRef<FlatList<Row>>(null);
  const [scrollY, setScrollY] = useState(0);
  const requested = useRef(new Set<string>());

  const { rows, offsets, total, marks } = useMemo(() => {
    const rows: Row[] = [];
    if (top) rows.push({ kind: 'top', key: 'top', h: topHeight });
    const marks: ScrollMark[] = [];
    let y = topHeight;
    for (const b of buckets) {
      marks.push({ key: b.key, y, label: bucketShort(b.key), year: b.key.slice(0, 4) });
      if (showMonths) { rows.push({ kind: 'month', key: `m${b.key}`, bucket: b.key, h: MONTH_H }); y += MONTH_H; }
      if (!b.assets) {
        // Anslag: rader med bilder pluss noen dagsoverskrifter.
        const days = groupByDay ? Math.max(1, Math.min(b.count, Math.round(2 + b.count / 10))) : 0;
        const h = Math.ceil(b.count / cols) * cell + days * DAY_H;
        rows.push({ kind: 'placeholder', key: `p${b.key}`, bucket: b.key, h });
        y += h;
        continue;
      }
      const groups: { label: string; key: string; items: Asset[] }[] = [];
      if (groupByDay) {
        for (const a of b.assets) {
          const k = dayKey(a.takenAt);
          const g = groups[groups.length - 1];
          if (g && g.key === k) g.items.push(a); else groups.push({ key: k, label: dayLabel(k), items: [a] });
        }
      } else groups.push({ key: b.key, label: '', items: b.assets });
      for (const g of groups) {
        if (groupByDay) { rows.push({ kind: 'day', key: `d${g.key}`, label: g.label, ids: g.items.map((a) => a.id), h: DAY_H }); y += DAY_H; }
        for (let i = 0; i < g.items.length; i += cols) {
          rows.push({ kind: 'assets', key: `a${g.key}-${i}`, assets: g.items.slice(i, i + cols), h: cell });
          y += cell;
        }
      }
    }
    rows.push({ kind: 'bottom', key: 'bottom', h: bottom + 24 });
    y += bottom + 24;
    const offsets: number[] = [];
    let acc = 0;
    for (const r of rows) { offsets.push(acc); acc += r.h; }
    return { rows, offsets, total: y, marks };
  }, [buckets, cols, cell, top, topHeight, groupByDay, showMonths, bottom]);

  const allLoaded = useMemo(() => buckets.flatMap((b) => b.assets ?? []), [buckets]);

  // Last månedene som synes (pluss litt over og under).
  const loadVisible = useCallback((y: number) => {
    if (!loadBucket) return;
    const from = y - height, to = y + height * 2;
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      if (r.kind !== 'placeholder') continue;
      const top0 = offsets[i], bot0 = top0 + r.h;
      if (bot0 >= from && top0 <= to && !requested.current.has(r.bucket)) {
        requested.current.add(r.bucket);
        loadBucket(r.bucket);
      }
    }
  }, [rows, offsets, height, loadBucket]);

  useEffect(() => { loadVisible(scrollY); }, [loadVisible, scrollY]);
  // Når en måned ble hentet på nytt (f.eks. etter sletting), kan den be om å lastes igjen.
  useEffect(() => {
    for (const b of buckets) if (b.assets) requested.current.delete(b.key);
  }, [buckets]);

  const open = useCallback((a: Asset) => {
    if (sel.active) { select.toggle(a.id); return; }
    setViewerList(allLoaded);
    if (onOpen) onOpen(a, allLoaded);
    else router.push(`/bilde/${encodeURIComponent(a.id)}` as never);
  }, [sel.active, allLoaded, onOpen]);

  const longPress = useCallback((a: Asset) => {
    if (sel.active) select.toggle(a.id); else select.start(a.id);
  }, [sel.active]);

  const renderItem = useCallback(({ item }: { item: Row }) => {
    switch (item.kind) {
      case 'top':
        return <View style={{ height: item.h }}>{top}</View>;
      case 'month':
        return (
          <View style={[s.month, { height: item.h }]}>
            <T weight="semibold" size={19} style={{ letterSpacing: -0.3 }}>{bucketLabel(item.bucket)}</T>
          </View>
        );
      case 'day': {
        const all = item.ids.every((id) => sel.ids.has(id));
        return (
          <View style={[s.day, { height: item.h }]}>
            <T size={13.5} weight="medium" color={colors.dim} style={{ flex: 1 }}>{item.label}</T>
            {sel.active ? (
              <Pressable onPress={() => select.setMany(item.ids, !all)} hitSlop={8} accessibilityRole="checkbox" accessibilityState={{ checked: all }} accessibilityLabel={`Velg alle fra ${item.label}`}>
                <Icon name="select" size={20} color={all ? colors.accent : colors.dim} />
              </Pressable>
            ) : null}
          </View>
        );
      }
      case 'assets':
        return (
          <View style={{ flexDirection: 'row', height: item.h }}>
            {item.assets.map((a) => (
              <Thumb key={a.id} asset={a} size={cell} selecting={sel.active} selected={sel.ids.has(a.id)} onPress={open} onLongPress={longPress} />
            ))}
          </View>
        );
      case 'placeholder':
        return (
          <View style={{ height: item.h, paddingTop: DAY_H, flexDirection: 'row', flexWrap: 'wrap', overflow: 'hidden' }}>
            {Array.from({ length: Math.min(cols * 3, 24) }).map((_, i) => (
              <View key={i} style={{ width: cell, height: cell, padding: 1 }}><View style={{ flex: 1, backgroundColor: colors.card }} /></View>
            ))}
          </View>
        );
      default:
        return <View style={{ height: item.h }} />;
    }
  }, [top, sel, cell, cols, open, longPress]);

  const onLayout = (e: LayoutChangeEvent) => {
    setWidth(e.nativeEvent.layout.width);
    setHeight(e.nativeEvent.layout.height);
  };

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => setScrollY(e.nativeEvent.contentOffset.y);

  if (!buckets.length && emptyView) {
    return <View style={{ flex: 1 }}>{top ? <View style={{ height: topHeight }}>{top}</View> : null}{emptyView}</View>;
  }

  return (
    <View style={{ flex: 1 }} onLayout={onLayout}>
      <PinchGrid>
        <FlatList
          ref={list}
          data={rows}
          keyExtractor={(r) => r.key}
          renderItem={renderItem}
          getItemLayout={(_, i) => ({ length: rows[i]?.h ?? 0, offset: offsets[i] ?? 0, index: i })}
          extraData={sel}
          onScroll={onScroll}
          scrollEventThrottle={32}
          showsVerticalScrollIndicator={!scroller}
          initialNumToRender={Math.ceil(height / Math.max(cell, 40)) + 4}
          windowSize={7}
          maxToRenderPerBatch={12}
          removeClippedSubviews={Platform.OS === 'android'}
        />
      </PinchGrid>
      {scroller && buckets.length > 1 && total > height * 1.5 ? (
        <FastScroller
          marks={marks}
          scrollY={scrollY}
          contentHeight={total}
          viewportHeight={height}
          topInset={topHeight}
          bottomInset={bottom}
          onSeek={(y) => list.current?.scrollToOffset({ offset: y, animated: false })}
        />
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  month: { justifyContent: 'flex-end', paddingHorizontal: 14, paddingBottom: 6 },
  day: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14 },
});

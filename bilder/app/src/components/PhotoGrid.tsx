import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { FlatList, Platform, Pressable, StyleSheet, View, useWindowDimensions, type LayoutChangeEvent, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { router } from 'expo-router';
import { bucketShort, dayKey, dayLabel, monthHeading } from '../format';
import { useColumns } from '../grid';
import { select, setViewerList, useSelection } from '../store';
import { colors, WIDE } from '../theme';
import type { Asset } from '../types';
import { FastScroller, RAIL_W, type ScrollMark } from './FastScroller';
import { Icon } from './Icon';
import { useBottomInset } from './layout';
import { PinchGrid } from './PinchGrid';
import { Thumb } from './Thumb';
import { T } from './ui';

// Rutenettet med bilder, gruppert på måned og dag, som tidslinjen i Bilder-fanen.
// Dagene legges etter hverandre på samme linje så lenge det er plass (som i Immich). Før fikk hver dag
// sin egen rad, så et bibliotek med få bilder per dag ble én smal kolonne til venstre.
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
  | { kind: 'line'; key: string; segments: Segment[]; header: boolean; h: number }
  | { kind: 'assets'; key: string; assets: Asset[]; h: number }
  | { kind: 'placeholder'; key: string; bucket: string; h: number }
  | { kind: 'bottom'; key: string; h: number };

/** En dag (eller en del av en dag) på en linje. `label` er tom når dagen fortsetter fra linja over. */
type Segment = { key: string; label: string; ids: string[]; assets: Asset[] };

const MONTH_H = 62;
const DAY_H = 40;
/** Mellomrom mellom to dager på samme linje. */
const SEG_GAP = 14;

/**
 * Legg dagene på linjer. En dag som får plass ved siden av forrige, legges der. En dag med flere bilder
 * enn det er kolonner, får hele linjer, og resten av den kan ikke deles med neste dag.
 */
export function packDays(groups: { key: string; label: string; items: Asset[] }[], cols: number, cell: number, width: number, pack = true): { segments: Segment[]; header: boolean }[] {
  const lines: { segments: Segment[]; header: boolean; used: number; open: boolean }[] = [];
  let cur: (typeof lines)[number] | null = null;
  const seg = (key: string, label: string, items: Asset[]): Segment => ({ key, label, ids: items.map((a) => a.id), assets: items });
  for (const g of groups) {
    const n = g.items.length;
    const w = n * cell;
    if (pack && cur && cur.open && n <= cols && cur.used + SEG_GAP + w <= width + 0.5) {
      cur.segments.push(seg(g.key, g.label, g.items));
      cur.used += SEG_GAP + w;
      continue;
    }
    if (n <= cols) {
      cur = { segments: [seg(g.key, g.label, g.items)], header: true, used: w, open: true };
      lines.push(cur);
      continue;
    }
    for (let i = 0; i < n; i += cols) {
      const part = g.items.slice(i, i + cols);
      cur = { segments: [seg(`${g.key}-${i}`, i === 0 ? g.label : '', part)], header: i === 0, used: part.length * cell, open: false };
      lines.push(cur);
    }
  }
  return lines.map(({ segments, header }) => ({ segments, header }));
}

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
  const [outerWidth, setWidth] = useState(win.width);
  const [height, setHeight] = useState(win.height);
  // På web og nettbrett står årsfeltet fast til høyre, og rutenettet får resten av bredden.
  const rail = scroller && buckets.length > 1 && outerWidth >= WIDE;
  const width = rail ? outerWidth - RAIL_W : outerWidth;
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
      if (groupByDay) {
        // På telefon får hver dag sin egen rad (som i Bilder-appen); på brede skjermer deler små dager rad.
        for (const line of packDays(groups, cols, cell, width, width >= WIDE)) {
          const h = (line.header ? DAY_H : 0) + cell;
          rows.push({ kind: 'line', key: `l${line.segments[0].key}`, segments: line.segments, header: line.header, h });
          y += h;
        }
      } else {
        for (const g of groups) {
          for (let i = 0; i < g.items.length; i += cols) {
            rows.push({ kind: 'assets', key: `a${g.key}-${i}`, assets: g.items.slice(i, i + cols), h: cell });
            y += cell;
          }
        }
      }
    }
    rows.push({ kind: 'bottom', key: 'bottom', h: bottom + 24 });
    y += bottom + 24;
    const offsets: number[] = [];
    let acc = 0;
    for (const r of rows) { offsets.push(acc); acc += r.h; }
    return { rows, offsets, total: y, marks };
  }, [buckets, cols, cell, width, top, topHeight, groupByDay, showMonths, bottom]);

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
            <T weight="bold" size={26} style={{ letterSpacing: -0.6 }} accessibilityRole="header">{monthHeading(item.bucket)}</T>
          </View>
        );
      case 'line':
        return (
          <View style={{ flexDirection: 'row', height: item.h, gap: SEG_GAP }}>
            {item.segments.map((g) => {
              const all = g.ids.every((id) => sel.ids.has(id));
              return (
                <View key={g.key}>
                  {item.header ? (
                    <View style={[s.day, { height: DAY_H, width: item.segments.length === 1 ? width : Math.max(g.assets.length * cell, cell) }]}>
                      <T size={13} weight="semibold" color={colors.text} numberOfLines={1} style={{ flexShrink: 1 }}>{g.label}</T>
                      {g.label ? (
                        <Pressable onPress={() => select.setMany(g.ids, !all)} hitSlop={10} style={s.dayCheck} accessibilityRole="checkbox" accessibilityState={{ checked: all }} accessibilityLabel={`Velg hele dagen: ${g.label}`}>
                          {all ? (
                            <View style={s.dayCheckOn}><Icon name="check" size={12} color={colors.bgDeep} strokeWidth={2.8} /></View>
                          ) : (
                            <Icon name="select" size={19} color={sel.active ? colors.text : colors.dim} strokeWidth={1.6} />
                          )}
                        </Pressable>
                      ) : null}
                    </View>
                  ) : null}
                  <View style={{ flexDirection: 'row', height: cell }}>
                    {g.assets.map((a) => (
                      <Thumb key={a.id} asset={a} size={cell} selecting={sel.active} selected={sel.ids.has(a.id)} onPress={open} onLongPress={longPress} />
                    ))}
                  </View>
                </View>
              );
            })}
          </View>
        );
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
  }, [top, sel, cell, cols, open, longPress, width]);

  const onLayout = (e: LayoutChangeEvent) => {
    setWidth(e.nativeEvent.layout.width);
    setHeight(e.nativeEvent.layout.height);
  };

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => setScrollY(e.nativeEvent.contentOffset.y);

  // Hopp til en måned (fra årsfeltet). Høyden på måneder som ikke er lastet, er bare anslått. Når de lastes,
  // flytter måneden seg, så vi følger etter en liten stund.
  const pending = useRef<{ key: string; until: number } | null>(null);
  const seek = useCallback((y: number, key?: string) => {
    pending.current = key ? { key, until: Date.now() + 3000 } : null;
    list.current?.scrollToOffset({ offset: y, animated: false });
  }, []);
  useEffect(() => {
    const p = pending.current;
    if (!p) return;
    if (Date.now() > p.until) { pending.current = null; return; }
    const m = marks.find((x) => x.key === p.key);
    if (m) list.current?.scrollToOffset({ offset: m.y, animated: false });
  }, [marks]);

  if (!buckets.length && emptyView) {
    return <View style={{ flex: 1 }}>{top ? <View style={{ height: topHeight }}>{top}</View> : null}{emptyView}</View>;
  }

  return (
    <View style={{ flex: 1 }} onLayout={onLayout}>
      <PinchGrid>
        <FlatList
          style={rail ? { marginRight: RAIL_W } : undefined}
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
      {scroller && buckets.length > 1 && (rail || total > height * 1.5) ? (
        <FastScroller
          rail={rail}
          marks={marks}
          scrollY={scrollY}
          contentHeight={total}
          viewportHeight={height}
          topInset={topHeight}
          bottomInset={bottom}
          onSeek={seek}
        />
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  month: { justifyContent: 'flex-end', paddingHorizontal: 16, paddingBottom: 4 },
  day: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, paddingLeft: 16, paddingRight: 10 },
  dayCheck: { width: 22, height: 22, alignItems: 'center', justifyContent: 'center' },
  dayCheckOn: { width: 19, height: 19, borderRadius: 10, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
});

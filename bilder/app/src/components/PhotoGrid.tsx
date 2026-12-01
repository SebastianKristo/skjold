import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { FlatList, Platform, Pressable, StyleSheet, View, useWindowDimensions, type LayoutChangeEvent, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { router } from 'expo-router';
import { bucketLabel, dayKey, dayLabel, monthHeading } from '../format';
import { useColumns } from '../grid';
import { select, setViewerList, useSelection } from '../store';
import { ankerFor, anslattHoyde, posisjonFor, type Anker } from '../rulling';
import type { TreffRad } from '../draVelg';
import { useDraVelg } from './DraVelg';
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
// Jevn rulling via årsfeltet (som i Apple Bilder):
// - Rulleposisjonen ligger utenfor React-tilstanden til rutenettet. Før tegnet hele rutenettet seg på nytt for
//   hver rullehendelse, også mens du dro i årsfeltet. Nå er det bare årsfeltet som tegnes på nytt.
// - Det du ser, står fast når en måned over deg lastes og får en annen høyde enn anslaget (anker).
// - Radene er ugjennomsiktige, og bak listen ligger et rutenett av grå ruter mens du hopper. Rader som ikke er
//   tegnet ennå, ser da ut som ruter som lastes, ikke som en svart skjerm.
// Dra for å velge (DraVelg.tsx): hold inne et bilde og dra over flere. Treffet regnes ut fra radene her.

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

/** Rulleposisjonen, med lyttere (årsfeltet abonnerer, rutenettet gjør det ikke). */
function lagPosisjon() {
  let y = 0;
  const ls = new Set<() => void>();
  return {
    get: () => y,
    set(v: number) { if (v === y) return; y = v; ls.forEach((l) => l()); },
    sub(l: () => void) { ls.add(l); return () => { ls.delete(l); }; },
  };
}
type Posisjon = ReturnType<typeof lagPosisjon>;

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
  const pos = useRef<Posisjon | null>(null);
  if (!pos.current) pos.current = lagPosisjon();
  const requested = useRef(new Set<string>());

  const { rows, offsets, total, marks } = useMemo(() => {
    const rows: Row[] = [];
    if (top) rows.push({ kind: 'top', key: 'top', h: topHeight });
    const marks: ScrollMark[] = [];
    let y = topHeight;
    for (const b of buckets) {
      marks.push({ key: b.key, y, label: bucketLabel(b.key), year: b.key.slice(0, 4) });
      if (showMonths) { rows.push({ kind: 'month', key: `m${b.key}`, bucket: b.key, h: MONTH_H }); y += MONTH_H; }
      if (!b.assets) {
        // Anslag: rader med bilder pluss noen dagsoverskrifter.
        const h = anslattHoyde(b.count, cols, cell, DAY_H, groupByDay, width < WIDE);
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

  // Når radene endres: last det som synes der du står nå. Mens du ruller: se onScroll.
  const sistLastet = useRef(0);
  useEffect(() => { sistLastet.current = pos.current!.get(); loadVisible(sistLastet.current); }, [loadVisible]);
  // Når en måned ble hentet på nytt (f.eks. etter sletting), kan den be om å lastes igjen.
  useEffect(() => {
    for (const b of buckets) if (b.assets) requested.current.delete(b.key);
  }, [buckets]);

  // Faste håndterere (de leser de siste verdiene fra en ref). Ellers fikk alle rutene nye props, og ble tegnet
  // på nytt, hver gang en måned ble lastet.
  const fersk = useRef({ sel, allLoaded, onOpen });
  fersk.current = { sel, allLoaded, onOpen };
  const open = useCallback((a: Asset) => {
    const { sel, allLoaded, onOpen } = fersk.current;
    if (sel.active) { select.toggle(a.id); return; }
    setViewerList(allLoaded);
    if (onOpen) onOpen(a, allLoaded);
    else router.push(`/bilde/${encodeURIComponent(a.id)}` as never);
  }, []);

  // Radene med bilder og rekkefølgen, for treffene når du drar for å velge. Lages først når et drag trenger dem.
  const draLayout = useRef<{ rows: Row[]; data: { rader: TreffRad[]; rekkefolge: string[]; indeks: Map<string, number> } } | null>(null);
  const fraLayout = useRef({ rows, offsets, cell, allLoaded });
  fraLayout.current = { rows, offsets, cell, allLoaded };
  const layout = useCallback(() => {
    const f = fraLayout.current;
    if (draLayout.current?.rows !== f.rows) {
      const rader: TreffRad[] = [];
      f.rows.forEach((r, i) => {
        if (r.kind === 'line') {
          let x = 0;
          const deler = r.segments.map((g) => { const d = { x, ids: g.ids }; x += g.assets.length * f.cell + SEG_GAP; return d; });
          rader.push({ y: f.offsets[i], h: r.h, topp: r.header ? DAY_H : 0, deler });
        } else if (r.kind === 'assets') {
          rader.push({ y: f.offsets[i], h: r.h, topp: 0, deler: [{ x: 0, ids: r.assets.map((a) => a.id) }] });
        }
      });
      const rekkefolge = f.allLoaded.map((a) => a.id);
      draLayout.current = { rows: f.rows, data: { rader, rekkefolge, indeks: new Map(rekkefolge.map((id, i) => [id, i])) } };
    }
    return draLayout.current.data;
  }, []);
  const dra = useDraVelg({
    layout,
    rute: cell,
    hoyde: height,
    bunn: bottom,
    total,
    rulleY: () => pos.current!.get(),
    rull: (y) => list.current?.scrollToOffset({ offset: y, animated: false }),
  });
  const draStart = dra.start;

  // Langt trykk: velg bildet (eller avvelg det i velg-modus) og gjør klar til å dra over flere.
  const longPress = useCallback((a: Asset) => draStart(a.id), [draStart]);

  const renderItem = useCallback(({ item }: { item: Row }) => {
    switch (item.kind) {
      case 'top':
        return <View style={{ height: item.h, backgroundColor: colors.bg }}>{top}</View>;
      case 'month':
        return (
          <View style={[s.month, s.row, { height: item.h }]}>
            <T weight="bold" size={26} style={{ letterSpacing: -0.6 }} accessibilityRole="header">{monthHeading(item.bucket)}</T>
          </View>
        );
      case 'line':
        return (
          <View style={[s.row, { flexDirection: 'row', height: item.h, gap: SEG_GAP }]}>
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
          <View style={[s.row, { flexDirection: 'row', height: item.h }]}>
            {item.assets.map((a) => (
              <Thumb key={a.id} asset={a} size={cell} selecting={sel.active} selected={sel.ids.has(a.id)} onPress={open} onLongPress={longPress} />
            ))}
          </View>
        );
      case 'placeholder':
        return (
          <View style={[s.row, { height: item.h, paddingTop: groupByDay ? DAY_H : 0, flexDirection: 'row', flexWrap: 'wrap', overflow: 'hidden' }]}>
            {Array.from({ length: Math.min(cols * Math.ceil(Math.min(item.h, height) / cell), 80) }).map((_, i) => (
              <View key={i} style={{ width: cell, height: cell, padding: 1 }}><View style={{ flex: 1, backgroundColor: colors.card }} /></View>
            ))}
          </View>
        );
      default:
        return <View style={[s.row, { height: item.h }]} />;
    }
  }, [top, sel, cell, cols, open, longPress, width, height, groupByDay]);

  const getItemLayout = useCallback(
    (_: unknown, i: number) => ({ length: rows[i]?.h ?? 0, offset: offsets[i] ?? 0, index: i }),
    [rows, offsets],
  );

  const onLayout = (e: LayoutChangeEvent) => {
    setWidth(e.nativeEvent.layout.width);
    setHeight(e.nativeEvent.layout.height);
  };

  // Anker: hvilken måned du står i, og hvor langt ned. Når høydene endres (en måned lastes, eller kolonnene
  // endres), flyttes listen så det du ser, blir stående. Før hoppet bildene når måneder over deg ble lastet.
  const anker = useRef<Anker | null>(null);
  const laas = useRef<{ y: number; til: number } | null>(null);
  const forrige = useRef({ marks, total });

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const y = e.nativeEvent.contentOffset.y;
    pos.current!.set(y);
    // En gammel hendelse fra før vi flyttet listen, skal ikke flytte ankeret.
    const l = laas.current;
    if (l && Date.now() < l.til && Math.abs(y - l.y) > 1) return;
    laas.current = null;
    anker.current = ankerFor(marks, total, y);
    if (Math.abs(y - sistLastet.current) > height / 4) { sistLastet.current = y; loadVisible(y); }
  };

  useLayoutEffect(() => {
    const f = forrige.current;
    forrige.current = { marks, total };
    if (f.marks === marks && f.total === total) return;
    const a = anker.current;
    if (!a) return;
    const y = posisjonFor(marks, total, height, a);
    if (y === null || Math.abs(y - pos.current!.get()) <= 1) return;
    laas.current = { y, til: Date.now() + 250 };
    list.current?.scrollToOffset({ offset: y, animated: false });
    dra.synk(y);
  }, [marks, total, height]); // eslint-disable-line react-hooks/exhaustive-deps

  // Mens du hopper med årsfeltet (og litt etter) ligger grå ruter bak listen.
  const [hopper, setHopper] = useState(false);
  const hoppSlutt = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(hoppSlutt.current), []);

  // Hopp fra årsfeltet. Uten animasjon, og høyst én gang per bildeframe (årsfeltet slår sammen bevegelsene).
  const seek = useCallback((y: number, key?: string) => {
    const m = key ? marks.find((x) => x.key === key) : undefined;
    anker.current = m ? { key: m.key, andel: 0 } : ankerFor(marks, total, y);
    laas.current = { y, til: Date.now() + 250 };
    setHopper(true);
    clearTimeout(hoppSlutt.current);
    hoppSlutt.current = setTimeout(() => setHopper(false), 900);
    list.current?.scrollToOffset({ offset: y, animated: false });
    // Last månedene der du havner med en gang, ikke først når rullehendelsen kommer.
    sistLastet.current = y;
    loadVisible(y);
  }, [marks, total, loadVisible]);

  if (!buckets.length && emptyView) {
    return <View style={{ flex: 1 }}>{top ? <View style={{ height: topHeight }}>{top}</View> : null}{emptyView}</View>;
  }

  return (
    <View style={{ flex: 1 }} onLayout={onLayout}>
      {hopper ? <Ruter cols={cols} cell={cell} height={height} right={rail ? RAIL_W : 0} /> : null}
      <PinchGrid>
        <View ref={dra.ref} style={{ flex: 1 }} {...dra.handlers}>
          <FlatList
            style={rail ? { marginRight: RAIL_W } : undefined}
            ref={list}
            data={rows}
            keyExtractor={(r) => r.key}
            renderItem={renderItem}
            getItemLayout={getItemLayout}
            extraData={sel}
            onScroll={onScroll}
            scrollEventThrottle={16}
            showsVerticalScrollIndicator={!scroller}
            initialNumToRender={Math.ceil(height / Math.max(cell, 40)) + 4}
            // Etter et hopp tegnes først det som synes, så resten i små porsjoner (raskere første bilde).
            windowSize={11}
            maxToRenderPerBatch={6}
            updateCellsBatchingPeriod={30}
            removeClippedSubviews={Platform.OS === 'android'}
            // Mens du drar for å velge, ruller listen bare av seg selv (nær kanten).
            scrollEnabled={!dra.laast}
          />
        </View>
      </PinchGrid>
      {scroller && buckets.length > 1 && (rail || total > height * 1.5) ? (
        <Rullefelt
          pos={pos.current}
          rail={rail}
          marks={marks}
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

/** Årsfeltet, som er det eneste som tegnes på nytt når du ruller. */
function Rullefelt({ pos, ...p }: Omit<Parameters<typeof FastScroller>[0], 'scrollY'> & { pos: Posisjon }) {
  const scrollY = useSyncExternalStore(pos.sub, pos.get, pos.get);
  return <FastScroller {...p} scrollY={scrollY} />;
}

/** Grå ruter som ligger fast bak listen mens du hopper: det som ikke er tegnet ennå, ser ut som bilder som lastes. */
function Ruter({ cols, cell, height, right }: { cols: number; cell: number; height: number; right: number }) {
  const n = cols * (Math.ceil(height / Math.max(cell, 1)) + 1);
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { right, flexDirection: 'row', flexWrap: 'wrap', overflow: 'hidden', backgroundColor: colors.bg }]}>
      {Array.from({ length: Math.min(n, 400) }).map((_, i) => (
        <View key={i} style={{ width: cell, height: cell, padding: 1 }}><View style={{ flex: 1, backgroundColor: colors.card }} /></View>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  row: { backgroundColor: colors.bg },
  month: { justifyContent: 'flex-end', paddingHorizontal: 16, paddingBottom: 4 },
  day: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, paddingLeft: 16, paddingRight: 10 },
  dayCheck: { width: 22, height: 22, alignItems: 'center', justifyContent: 'center' },
  dayCheckOn: { width: 19, height: 19, borderRadius: 10, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
});

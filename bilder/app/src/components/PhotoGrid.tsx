import { ipadTopp } from '../ipadTopp';
import type { useBackupPanel } from './BackupPanel';
import { useFarger } from '../Palett';
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { gestureTick } from '../haptikk';
import { FlatList, PixelRatio, Platform, StyleSheet, View, useWindowDimensions, type LayoutChangeEvent, type ViewStyle } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { runOnJS, FadeOut, useAnimatedRef, useAnimatedScrollHandler, useSharedValue } from 'react-native-reanimated';
import { Pressable } from './Trykk';
import { router } from 'expo-router';
import { bucketLabel, dayKey, dayLabel, monthHeading } from '../format';
import { webMarg, webKolonner, webRader } from '../webRader';
import { api } from '../api';
import { duration } from '../format';
import { setGridLevel, useGridLevel, useColumns, type Rutenettvalg } from '../grid';
import { grupperBilder, gruppeNokkel, periodeEtikett, radplan, velgUtvalgte, type Utforming } from '../utforming';
import { Glass } from './Glass';
import { select, setViewerList, settHeroKilde, useAlleValgt, useErValgt, useVelgModus, type HeroRect } from '../store';
import { synligeRader, ankerFor, anslattHoyde, dagsplan, forsteRad, lagPosisjon, manedsvindu, posisjonFor, type Anker } from '../rulling';
import type { TreffRad } from '../draVelg';
import { useDraVelg } from './DraVelg';
import { colors, oppsett, space, WIDE } from '../theme';
import type { Asset, TimelinePreview } from '../types';
import { FastScroller, RAIL_W, type ScrollMark } from './FastScroller';
import { Icon } from './Icon';
import { androidOppsett, ipadOppsettMulig, useBottomInset } from './layout';
import { treffVed } from '../draVelg';
import { klypePosisjon } from '../klyp';
import { PinchGrid, useKlyp } from './PinchGrid';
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
//   hver rullehendelse, også mens du dro i årsfeltet. Nå oppdateres bare årsfeltet og synlige forhåndsvisninger.
// - Det du ser, står fast når en måned over deg lastes og får en annen høyde enn anslaget (anker).
// - Radene er ugjennomsiktige, og bak listen ligger et rutenett av grå ruter mens du hopper. Rader som ikke er
//   tegnet ennå, ser da ut som ruter som lastes, ikke som en svart skjerm.
// Dra for å velge (DraVelg.tsx): hold inne et bilde og dra over flere. Treffet regnes ut fra radene her.
// Valg uten hakking: radene avhenger ikke av hva som er valgt. Hver rute (ValgRute) og hver dagshake (DagHake)
// abonnerer på sitt eget valg, så bare de som endres, tegnes på nytt. Før tegnet hele listen seg på nytt for
// hver rute du dro over (renderItem og extraData hang på hele utvalget).

export interface GridBucket {
  key: string; // «2026-11»
  count: number;
  assets?: Asset[];
  previews?: TimelinePreview[];
  /** Antall bilder per dag (fra serveren). Med dem får en måned som ikke er hentet, nøyaktig høyde og ruter. */
  days?: number[];
}

// `periode` er teksten i datopillen øverst på nettbrett («1.–7. des. 2025») når raden står øverst.
type Row =
  | { kind: 'top'; key: string; h: number; periode?: string }
  | { kind: 'web'; key:string; h:number; periode:string; gap:number; rad: ReturnType<typeof webRader<Asset>>[number] }
  | { kind: 'month'; antall?:number; bilder?:Asset[]; key: string; bucket: string; h: number; periode?: string }
  | { kind: 'line'; key: string; segments: Segment[]; header: boolean; h: number; periode?: string }
  | { kind: 'assets'; key: string; assets: Asset[]; h: number; periode?: string }
  /** Nettbrett med «Utvalgte bilder»: en stor rute (2 × 2) og to rader med små ved siden av. */
  | { kind: 'blokk'; key: string; label: string; ids: string[]; stor: Asset; side: 'v' | 'h'; sma: Asset[]; h: number; periode?: string }
  | { kind: 'placeholder'; key: string; bucket: string; h: number; periode?: string; topp?: number; celler?: number }
  | { kind: 'bottom'; key: string; h: number; periode?: string };

/** En dag (eller en del av en dag) på en linje. `label` er tom når dagen fortsetter fra linja over. */
type Segment = { key: string; label: string; ids: string[]; assets: Asset[]; /** Hele dagen (haken ved datoen), når dagen går over flere linjer. */ alle?: string[] };

type Posisjon = ReturnType<typeof lagPosisjon>;

function useRulleY(pos: Posisjon) {
  const [y, settY] = useState(pos.get);
  useEffect(() => {
    const av = pos.sub(settY);
    settY(pos.get());
    return av;
  }, [pos]);
  return y;
}

const MONTH_H = 62;
const DAY_H = 40;
/** Mellomrom mellom to dager på samme linje. */
const SEG_GAP = 14;
const TILE_GAP = PixelRatio.roundToNearestPixel(1.5);

// Ved lukking trenger vi bare rutene på skjermen. Dra for å velge bruker hele listen.
function treffRader(f: { rows: Row[]; offsets: number[]; marg: number; width: number; cell: number }, fra: number, til: number) {
  const rader: TreffRad[] = [];
  for (let i = forsteRad(f.offsets, fra); i < f.rows.length && f.offsets[i] <= til; i++) {
    const r = f.rows[i];
    if (r.kind === 'web') {
      let x = f.marg;
      const deler = r.rad.bilder.map((a,k) => {
        const bredde = r.rad.bredder[k] + r.gap;
        const del = {x, bredde, ids:[a.id]};
        x += bredde;
        return del;
      });
      rader.push({y:f.offsets[i], h:r.h, topp:0, deler});
    } else if (r.kind === 'line') {
      let x = f.marg;
      const deler = r.segments.map((g) => { const d = { x, ids: g.ids }; x += g.assets.length * f.cell + SEG_GAP; return d; });
      rader.push({ y: f.offsets[i], h: r.h, topp: r.header ? DAY_H : 0, deler });
    } else if (r.kind === 'assets') {
      rader.push({ y: f.offsets[i], h: r.h, topp: 0, deler: [{ x: f.marg, ids: r.assets.map((a) => a.id) }] });
    } else if (r.kind === 'blokk') {
      // Den store ruta er to ruter bred: id-en står to ganger, så treffet regnes riktig. To rader (øvre og nedre).
      const topp = r.label ? DAY_H : 0;
      const smal = Math.max(1, Math.round(f.width / f.cell) - 2);
      const stor = [r.stor.id, r.stor.id];
      const m = f.marg;
      const halv = (sma: Asset[]) => (r.side === 'v'
        ? [{ x: m, ids: stor }, ...(sma.length ? [{ x: m + 2 * f.cell, ids: sma.map((a) => a.id) }] : [])]
        : [...(sma.length ? [{ x: m, ids: sma.map((a) => a.id) }] : []), { x: m + smal * f.cell, ids: stor }]);
      rader.push({ y: f.offsets[i], h: topp + f.cell, topp, deler: halv(r.sma.slice(0, smal)) });
      rader.push({ y: f.offsets[i] + topp + f.cell, h: f.cell, topp: 0, deler: halv(r.sma.slice(smal)) });
    }
  }
  return rader;
}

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
      const sg = seg(`${g.key}-${i}`, i === 0 ? g.label : '', part);
      if (i === 0) sg.alle = g.items.map((a) => a.id);
      cur = { segments: [sg], header: i === 0, used: part.length * cell, open: false };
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

export function PhotoGrid({ kolonner, treffTekst, toppTrykk, panel, buckets, lastVindu, top, topHeight = 0, groupByDay = true, showMonths = true, scroller = true, emptyView, onOpen, valg }: {
  buckets: GridBucket[];
  kolonner?: number;
  toppTrykk?: number;
  lastVindu?: (ider: string[]) => void;
  top?: ReactNode;
  panel?: ReturnType<typeof useBackupPanel>;
  topHeight?: number;
  groupByDay?: boolean;
  treffTekst?: string;
  showMonths?: boolean;
  scroller?: boolean;
  emptyView?: ReactNode;
  onOpen?: (a: Asset, list: Asset[]) => void;
  /** Tidslinjen på nettbrett: utformingen (dag/uke/måned), datoer og utvalgte bilder fra «⋯»-menyen. */
  valg?: Rutenettvalg;
}) {
  const win = useWindowDimensions();
  const [outerWidth, setWidth] = useState(win.width);
  const [height, setHeight] = useState(win.height);
  // iPad: tett rutenett med årsskrubberen og datopillen over.
  // På brede webskjermer: årsfeltet står fast til høyre, og rutenettet får resten av bredden.
  const mobil = Platform.OS !== 'web' || androidOppsett;
  const web = !mobil;
  const rail = web && scroller;
  const side = webMarg(win.width);
  const felt = web ? (win.width <= 700 ? 38 : 62) - side : RAIL_W;
  const gap = win.width <= 700 ? 3 : 5;
  const manedH = (win.width <= 700 ? 91 : Math.round(Math.max(29, Math.min(40, win.width * .0235)) * 1.2) + 62);
  const nettbrett = ipadOppsettMulig && outerWidth >= WIDE;
  const fastFelt = rail && !nettbrett;
  // iPad: rutenettet står med samme marg som tittelen, minnene og overskriftene (oppsett.marg), ikke kant til kant.
  // Årsskrubberen ligger da i margen til høyre og dekker ikke bildene. Telefon, web og Android: som før.
  const marg = web ? side : nettbrett ? oppsett.marg : 0;
  // Overskriftene (måned, dag/uke): samme linje som rutenettet på iPad, ellers margen på telefon og web.
  const tekstMarg = nettbrett ? 0 : oppsett.margSmal;
  const width = Math.max(20, outerWidth - (fastFelt ? felt : 0) - 2 * marg);
  const standard = useColumns(width);
  const niva = useGridLevel();
  const cols = kolonner ?? (web ? webKolonner(outerWidth, niva) : standard);
  const flyt = cols >= 4 && niva === 0;
  const cell = width / cols;
  const bunn = useBottomInset();
  const velgModus = useVelgModus();
  const bottom = Platform.OS === 'android' && velgModus ? Math.min(win.height * 0.59, 360 + bunn) : bunn;
  const list = useAnimatedRef<FlatList<Row>>();
  /** Rulleposisjonen på UI-tråden (dra for å velge leser den uten å gå via JS). */
  const rulleY = useSharedValue(0);
  const sporAndel = useSharedValue(-1);
  const drarSpor = useRef(false);
  const pos = useRef<Posisjon | null>(null);
  if (!pos.current) pos.current = lagPosisjon();
  const harTopp = Boolean(top);

  // Valgene fra menyen gjelder bare på iPad. Uten datoer: én gruppe per måned og ingen overskrifter.
  const nv = nettbrett && valg ? valg : null;
  const utforming: Utforming = Platform.OS === 'web' && !androidOppsett ? 'maned' : nv?.utforming ?? 'dag';
  const visDatoer = nv ? nv.visDatoer : true;
  const utvalgte = Boolean(nv?.utvalgte);

  // En måned beholder samme liste med bilder til den oppdateres. Gjenbruk radene
  // mens andre måneder lastes, og slipp dem automatisk ved konto- eller filterbytte.
  const radlager = useMemo(() => new WeakMap<Asset[], { key: string; rows: Row[]; h: number }>(),
    [cols, cell, width, groupByDay, utforming, visDatoer, utvalgte, web, gap, flyt]);
  const { rows, offsets, total, marks } = useMemo(() => {
    const rows: Row[] = [];
    if (harTopp) rows.push({ kind: 'top', key: 'top', h: topHeight });
    const marks: ScrollMark[] = [];
    const periode = (a: Asset | undefined, b: string) => (a ? periodeEtikett(gruppeNokkel(a.takenAt, utforming), utforming) : periodeEtikett(b, 'maned'));
    let y = topHeight;
    for (const b of buckets) {
      marks.push({ key: b.key, y, label: bucketLabel(b.key), year: b.key.slice(0, 4) });
      const mndPeriode = periodeEtikett(b.key, 'maned');
      if (showMonths && visDatoer) {
        const h = web ? manedH + (b === buckets[0] ? 0 : 32) : MONTH_H;
        rows.push({ kind:'month', key:`m${b.key}`, bucket:b.key, h, periode:mndPeriode, antall:b.count, bilder:b.assets });
        y += h;
      }
      const perDag = groupByDay && visDatoer && utforming !== 'maned';
      if (!b.assets) {
        // Serveren har sagt hvor mange bilder hver dag har: de grå rutene får nøyaktig samme plass som bildene,
        // så ingenting flytter seg når måneden kommer. Gjelder telefon, der hver dag har egne rader.
        if (b.days && !web && perDag && utforming === 'dag' && !utvalgte && width < WIDE) {
          const maks = Math.max(1, Math.ceil(height / Math.max(cell, 1)));
          dagsplan(b.days, cols, cell, DAY_H, maks).forEach((d, i) => {
            rows.push({ kind: 'placeholder', key: `p${b.key}-d${i}`, bucket: b.key, h: d.h, topp: d.topp, celler: d.celler, periode: mndPeriode });
            y += d.h;
          });
          continue;
        }
        // Anslag: rader med bilder pluss noen dagsoverskrifter.
        const h = anslattHoyde(b.count, cols, cell, DAY_H, perDag, width < WIDE);
        // En lang måned må ha synlige ruter også midt i måneden.
        const steg = Math.max(1, height);
        // Månedens spredte eksempler er ikke nabobilder i tidslinjen.
        for (let start = 0; start < h; start += steg) {
          rows.push({ kind: 'placeholder', key: `p${b.key}-${start}`, bucket: b.key, h: Math.min(steg, h - start), periode: mndPeriode });
        }
        y += h;
        continue;
      }
      const lagret = radlager.get(b.assets);
      if (lagret && lagret.key === b.key) {
        for (const rad of lagret.rows) rows.push(rad);
        y += lagret.h;
        continue;
      }
      const startRad = rows.length, startY = y;
      if (web) {
        for (const rad of webRader(b.assets, cols, width, gap, flyt)) {
          const h = rad.h + (rad.slutt ? 0 : gap);
          rows.push({kind:'web', key:'w'+rad.bilder[0].id, rad, h, gap, periode:mndPeriode});
          y += h;
        }
      } else if (groupByDay) {
        // Gruppene: dag (som før), uke eller måned på nettbrett. Uten datoer er hele måneden én gruppe.
        const groups = perDag
          ? grupperBilder(b.assets, utforming, (k) => (utforming === 'dag' ? dayLabel(k) : periodeEtikett(k, utforming)))
          : [{ key: b.key, label: '', items: b.assets }];
        // På telefon får hver dag sin egen rad (som i Bilder-appen); på brede skjermer deler små dager rad.
        // Grupper med utvalgte bilder (store ruter) legges for seg med radplan; resten pakkes som før.
        let ventende: typeof groups = [];
        const tom = () => {
          if (!ventende.length) return;
          for (const line of packDays(ventende, cols, cell, width, width >= WIDE && perDag)) {
            const header = line.header && perDag;
            const h = (header ? DAY_H : 0) + cell;
            const segments = header ? line.segments : line.segments.map((g) => ({ ...g, label: '' }));
            rows.push({ kind: 'line', key: `l${line.segments[0].key}`, segments, header, h, periode: periode(line.segments[0].assets[0], b.key) });
            y += h;
          }
          ventende = [];
        };
        for (const g of groups) {
          const valgt = utvalgte ? velgUtvalgte(g.items, cols) : null;
          const plan = valgt?.size ? radplan(g.items, cols, valgt) : null;
          if (!plan || !plan.some((p) => p.type === 'blokk')) { ventende.push(g); continue; }
          tom();
          plan.forEach((p, i) => {
            const header = i === 0 && perDag;
            const label = header ? g.label : '';
            if (p.type === 'rad') {
              const h = (header ? DAY_H : 0) + cell;
              rows.push({ kind: 'line', key: `l${g.key}-${i}`, segments: [{ key: `${g.key}-${i}`, label, ids: p.items.map((a) => a.id), assets: p.items, alle: header ? g.items.map((a) => a.id) : undefined }], header, h, periode: periode(p.items[0], b.key) });
              y += h;
            } else {
              const h = (header ? DAY_H : 0) + cell * 2;
              rows.push({ kind: 'blokk', key: `b${g.key}-${i}`, label, ids: g.items.map((a) => a.id), stor: p.stor, side: p.side, sma: p.sma, h, periode: periode(p.stor, b.key) });
              y += h;
            }
          });
        }
        tom();
      } else {
        for (let i = 0; i < b.assets.length; i += cols) {
          const part = b.assets.slice(i, i + cols);
          rows.push({ kind: 'assets', key: `a${b.key}-${i}`, assets: part, h: cell, periode: periode(part[0], b.key) });
          y += cell;
        }
      }
      radlager.set(b.assets, { key: b.key, rows: rows.slice(startRad), h: y - startY });
    }
    rows.push({ kind: 'bottom', key: 'bottom', h: bottom + 24 });
    y += bottom + 24;
    const offsets: number[] = [];
    let acc = 0;
    for (const r of rows) { offsets.push(acc); acc += r.h; }
    return { rows, offsets, total: y, marks };
  }, [manedH, web, gap, flyt, radlager, buckets, cols, cell, width, height, harTopp, topHeight, groupByDay, showMonths, bottom, utforming, visDatoer, utvalgte]);

  const allLoaded = useMemo(() => buckets.flatMap((b) => b.assets ?? []), [buckets]);

  // Last månedene som synes (pluss litt over og under).
  const loadVisible = useCallback((y: number, retning = 0) => {
    lastVindu?.(manedsvindu(marks, y, height, retning));
  }, [marks, height, lastVindu]);

  // Når radene endres: last det som synes der du står nå. Mens du ruller: se onScroll.
  const sistLastet = useRef(0);
  useEffect(() => { sistLastet.current = pos.current!.get(); loadVisible(sistLastet.current); }, [loadVisible]);
  // Faste håndterere (de leser de siste verdiene fra en ref). Ellers fikk alle rutene nye props, og ble tegnet
  // på nytt, hver gang en måned ble lastet.
  const fersk = useRef({ allLoaded, onOpen, varDra: (): boolean => false, hero: (_id: string): HeroRect | null => null });
  fersk.current.allLoaded = allLoaded;
  fersk.current.onOpen = onOpen;
  const open = useCallback((a: Asset) => {
    const { allLoaded, onOpen, varDra, hero } = fersk.current;
    // Slutten på et drag (fingeren slippes over en rute) er ikke et trykk.
    if (varDra()) return;
    if (select.state().active) { gestureTick(); select.toggle(a.id); return; }
    setViewerList(allLoaded);
    // Lukkes visningen med et sveip ned, flyr bildet tilbake hit (hero).
    settHeroKilde(hero);
    maalFlate();
    if (onOpen) onOpen(a, allLoaded);
    else router.push(`/bilde/${encodeURIComponent(a.id)}` as never);
  }, []);

  // Radene med bilder og rekkefølgen, for treffene når du drar for å velge. Lages først når et drag trenger dem.
  const draLayout = useRef<{ rows: Row[]; data: { rader: TreffRad[]; rekkefolge: string[]; indeks: Map<string, number> } } | null>(null);
  useEffect(() => { if (draLayout.current?.rows !== rows) draLayout.current = null; }, [rows]);
  const fraLayout = useRef({ rows, offsets, cell, allLoaded, width, marg, height });
  fraLayout.current = { rows, offsets, cell, allLoaded, width, marg, height };
  const layout = useCallback(() => {
    const f = fraLayout.current;
    if (draLayout.current?.rows !== f.rows) {
      const rader = treffRader(f, 0, Infinity);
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
    liste: list,
    rulleY,
    velgModus,
  });
  fersk.current.varDra = dra.varDra;

  // Hero: hvor ruta til et bilde står i vinduet nå. Regnes ut fra radene, rulleposisjonen og hvor listen står.
  const flate = useRef<ComponentRef<typeof View>>(null);
  const flatePos = useRef({ x: 0, y: 0 });
  const maalFlate = useCallback(() => {
    flate.current?.measureInWindow((x, y) => { flatePos.current = { x: x ?? 0, y: y ?? 0 }; });
  }, []);
  fersk.current.hero = (id: string) => {
    const f = fraLayout.current;
    const start = pos.current!.get();
    const rader = treffRader(f, start, start + f.height);
    const rute = f.cell;
    for (const r of rader) {
      for (const d of r.deler) {
        const k = d.ids.indexOf(id);
        if (k < 0) continue;
        // Den store ruta (utvalgt bilde) står to ganger etter hverandre: to ruter bred og høy.
        const stor = d.ids[k + 1] === id;
        const side = stor ? rute * 2 : rute;
        const x = flatePos.current.x + d.x + k * rute + TILE_GAP / 2;
        const y = flatePos.current.y + r.y + r.topp - start + TILE_GAP / 2;
        // Ruta må synes, ellers glir bildet bare ut.
        if (y + side < flatePos.current.y || y > flatePos.current.y + f.height) return null;
        return { x, y, w: side - TILE_GAP, h: side - TILE_GAP };
      }
    }
    return null;
  };

  const forsteManed = treffTekst ? buckets[0]?.key : undefined;
  const renderItem = useCallback(({ item }: { item: Row }) => {
    switch (item.kind) {
      case 'top':
        return <View style={{ height: panel ? undefined : item.h, backgroundColor: colors.bg }}>{top}</View>;
      case 'web':
        return <div className="m3" style={{height:item.h, paddingInline:marg}}>
          <div className="grid" style={{display:'flex', height:item.rad.h, width,
            borderRadius:(item.rad.start ? '22px 22px' : '6px 6px') + (item.rad.slutt ? ' 22px 22px' : ' 6px 6px')}}>
            {item.rad.bilder.map((a,i) => <WebRute key={a.id} a={a} w={item.rad.bredder[i]} open={open} />)}
          </div>
        </div>;
      case 'month':
        if (web) return <WebManed rad={item} treff={item.bucket === forsteManed ? treffTekst : undefined} />;
        return (
          <View style={[s.month, s.row, treffTekst && { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', paddingTop: 14 }, { height: item.h, paddingHorizontal: marg + tekstMarg }]}>
            <T weight="bold" size={treffTekst ? 21 : 26} style={{ letterSpacing: -0.6 }} accessibilityRole="header">{monthHeading(item.bucket)}</T>
            {treffTekst && item.bucket === forsteManed ? <T size={12} color="#cdc5c4">{treffTekst}</T> : null}
          </View>
        );
      case 'line':
        return (
          <View style={[s.row, { flexDirection: 'row', height: item.h, gap: SEG_GAP, paddingHorizontal: marg }]}>
            {item.segments.map((g) => {
              const dagIds = ipadOppsettMulig ? g.alle ?? g.ids : g.ids;
              return (
                <View key={g.key}>
                  {item.header ? (
                    <View style={[s.day, { height: DAY_H, paddingLeft: tekstMarg, paddingRight: nettbrett ? 0 : 10, width: item.segments.length === 1 ? width : Math.max(g.assets.length * cell, cell) }]}>
                      <T size={13} weight="semibold" color={colors.text} numberOfLines={1} style={{ flexShrink: 1 }}>{g.label}</T>
                      {g.label ? <DagHake ids={dagIds} label={g.label} /> : null}
                    </View>
                  ) : null}
                  <View style={{ flexDirection: 'row', height: cell }}>
                    {g.assets.map((a) => (
                      <ValgRute key={a.id} asset={a} size={cell} onPress={open} />
                    ))}
                  </View>
                </View>
              );
            })}
          </View>
        );
      case 'blokk': {
        const smal = cols - 2;
        return (
          <View style={[s.row, { height: item.h, paddingHorizontal: marg }]}>
            {item.label ? (
              <View style={[s.day, { height: DAY_H, width, paddingLeft: tekstMarg, paddingRight: nettbrett ? 0 : 10 }]}>
                <T size={13} weight="semibold" color={colors.text} numberOfLines={1} style={{ flexShrink: 1 }}>{item.label}</T>
                <DagHake ids={item.ids} label={item.label} />
              </View>
            ) : null}
            <View style={{ flexDirection: item.side === 'v' ? 'row' : 'row-reverse', height: cell * 2 }}>
              <ValgRute asset={item.stor} size={cell * 2} stor onPress={open} />
              <View style={{ width: smal * cell, flexDirection: 'row', flexWrap: 'wrap', alignContent: 'flex-start' }}>
                {item.sma.map((a) => (
                  <ValgRute key={a.id} asset={a} size={cell} onPress={open} />
                ))}
              </View>
            </View>
          </View>
        );
      }
      case 'assets':
        return (
          <View style={[s.row, { flexDirection: 'row', height: item.h, paddingHorizontal: marg }]}>
            {item.assets.map((a) => (
              <ValgRute key={a.id} asset={a} size={cell} onPress={open} />
            ))}
          </View>
        );
      case 'placeholder':
        return (
          <View style={[s.row, { height: item.h, paddingTop: item.topp ?? (groupByDay ? DAY_H : 0), paddingHorizontal: marg, overflow: 'hidden' }]}>
            <GraRader cols={cols} cell={cell} celler={item.celler} antall={item.celler !== undefined ? Math.ceil(item.celler / cols) : Math.ceil(Math.min(item.h, height) / Math.max(cell, 1))} />
          </View>
        );
      default:
        return <View style={[s.row, { height: item.h }]} />;
    }
  }, [web, treffTekst, forsteManed, top, panel, cell, cols, open, width, height, groupByDay, marg, tekstMarg, nettbrett]);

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

  const klypeAnker = useRef<{ id: string | null; andel: number; y: number; cell: number } | null>(null);
  const klyp = useKlyp(width, height, rulleY, (nivaa, x, y, offset) => {
    const synlige = treffRader(fraLayout.current, offset, offset + height);
    const rad = synlige.find(r => offset + y >= r.y && offset + y < r.y + r.h);
    const topp = rad ? rad.y + rad.topp : offset + y;
    const id = treffVed(synlige, x, Math.max(topp, offset + y), cell);
    klypeAnker.current = { id, andel: Math.max(0, (offset + y - topp) / cell), y, cell };
    setGridLevel(nivaa);
  });

  const paaRull = (y: number) => {
    if (drarSpor.current) return;
    // En gammel hendelse fra før vi flyttet listen, skal ikke flytte ankeret.
    const l = laas.current;
    if (l && Date.now() < l.til && Math.abs(y - l.y) > 1) return;
    if (l && Date.now() < l.til && mobil && venterPaaRad.current) return;
    laas.current = null;
    pos.current!.set(y);
    anker.current = ankerFor(marks, total, y);
    const delta = y - sistLastet.current;
    if (Math.abs(delta) > height / 4) {
      sistLastet.current = y;
      loadVisible(y, Math.sign(delta));
    }
  };

  // Rullehendelsene tas imot på UI-tråden (rulleY til dra for å velge), og sendes videre til JS for ankeret og lastingen.
  const paaRullRef = useRef(paaRull);
  paaRullRef.current = paaRull;
  const tilJs = useCallback((y: number) => paaRullRef.current(y), []);
  const panelY = panel?.rull;
  const onScroll = useAnimatedScrollHandler({
    onScroll: (e) => {
      if (sporAndel.value >= 0) return;
      rulleY.value = e.contentOffset.y;
      if (panelY) panelY.value = e.contentOffset.y;
      runOnJS(tilJs)(e.contentOffset.y);
    },
  }, [tilJs, panelY]);

  useLayoutEffect(() => {
    const f = forrige.current;
    forrige.current = { marks, total };
    const grep = klypeAnker.current;
    if (grep && grep.cell !== cell) {
      klypeAnker.current = null;
      klyp.land(grep.cell / cell);
      const id = grep.id;
      const i = id ? rows.findIndex(r =>
        r.kind === 'assets' ? r.assets.some(a => a.id === id) :
        r.kind === 'line' ? r.segments.some(g => g.ids.includes(id)) :
        r.kind === 'blokk' && (r.stor.id === id || r.sma.some(a => a.id === id))) : -1;
      if (id && i >= 0) {
        const rad = treffRader(fraLayout.current, offsets[i], offsets[i]).find(r => r.deler.some(d => d.ids.includes(id)));
        if (rad) {
          const y = klypePosisjon(rad.y + rad.topp, grep.andel, cell, grep.y, total - height);
          anker.current = ankerFor(marks, total, y);
          laas.current = { y, til: Date.now() + 250 };
          list.current?.scrollToOffset({ offset: y, animated: false });
          pos.current!.set(y);
          rulleY.value = y;
          dra.synk(y);
          return;
        }
      }
    }
    if (f.marks === marks && f.total === total) return;
    const a = anker.current;
    if (!a) return;
    const y = posisjonFor(marks, total, height, a);
    if (y === null || Math.abs(y - pos.current!.get()) <= 1) return;
    laas.current = { y, til: Date.now() + 250 };
    list.current?.scrollToOffset({ offset: y, animated: false });
    pos.current!.set(y);
    rulleY.value = y;
    dra.synk(y);
  }, [marks, total, height]); // eslint-disable-line react-hooks/exhaustive-deps

  // Mens du hopper med årsfeltet (og litt etter) ligger grå ruter bak listen.
  const [hopper, setHopper] = useState(false);
  const hoppSlutt = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(hoppSlutt.current), []);
  // Vent til FlatList har tegnet den samme raden før forhåndsvisningen tones ut.
  const venterPaaRad = useRef<string | null>(null);
  const vist = useRef(new Set<string>());
  const ferdigHopp = useCallback(() => {
    if (!venterPaaRad.current || !vist.current.has(venterPaaRad.current)) return;
    venterPaaRad.current = null;
    clearTimeout(hoppSlutt.current);
    hoppSlutt.current = setTimeout(() => setHopper(false), 160);
  }, []);
  const synlig = useCallback(({ viewableItems }: { viewableItems: { key: string }[] }) => {
    vist.current = new Set(viewableItems.map(v => v.key));
    ferdigHopp();
  }, [ferdigHopp]);
  const ventPaaListe = useCallback((y: number) => {
    clearTimeout(hoppSlutt.current);
    const i = forsteRad(offsets, y + height / 2);
    venterPaaRad.current = mobil && rows[i]?.kind !== 'placeholder' ? rows[i]?.key ?? null : null;
    // Sikkerhetsnett ved nettfeil og avbrutt lasting.
    hoppSlutt.current = setTimeout(() => {
      venterPaaRad.current = null;
      setHopper(false);
    }, mobil ? 1800 : 900);
    ferdigHopp();
  }, [rows, offsets, height, mobil, ferdigHopp]);
  useLayoutEffect(() => {
    if (hopper && mobil && !drarSpor.current) ventPaaListe(pos.current!.get());
  }, [hopper, mobil, ventPaaListe]);

  // Hopp fra årsfeltet. Uten animasjon, og høyst én gang per bildeframe (årsfeltet slår sammen bevegelsene).
  const seek = useCallback((y: number, key?: string) => {
    const m = key ? marks.find((x) => x.key === key) : undefined;
    anker.current = m ? { key: m.key, andel: 0 } : ankerFor(marks, total, y);
    laas.current = { y, til: Date.now() + 250 };
    setHopper(true);
    ventPaaListe(y);
    list.current?.scrollToOffset({ offset: y, animated: false });
    pos.current!.set(y);
    rulleY.value = y;
    dra.synk(y);
    // Last månedene der du havner med en gang, ikke først når rullehendelsen kommer.
    sistLastet.current = y;
    loadVisible(y);
  }, [marks, total, loadVisible, ventPaaListe, rulleY]);

  const sistTrykk = useRef(toppTrykk);
  useEffect(() => {
    if (toppTrykk === sistTrykk.current) return;
    sistTrykk.current = toppTrykk;
    clearTimeout(hoppSlutt.current);
    venterPaaRad.current = null;
    setHopper(false);
    anker.current = null;
    laas.current = null;
    loadVisible(0);
    list.current?.scrollToOffset({ offset: 0, animated: true });
  }, [toppTrykk, loadVisible]);

  // Følg grepet med listen også under draget. Begrens dyre hopp i FlatList,
  // mens forhåndsvisningen følger alle posisjonene fra håndtaket.
  const sistHopp = useRef(0);
  const sporRef = useRef({ seek, total, height, marks, loadVisible });
  sporRef.current = { seek, total, height, marks, loadVisible };
  const sporFlyttet = useCallback((andel: number, slutt: boolean) => {
    const f = sporRef.current;
    if (slutt) {
      // Land på siste viste rad. En siste fingerbevegelse kan være filtrert bort,
      // og totalhøyden kan ha endret seg siden forrige hendelse.
      if (!drarSpor.current) return;
      drarSpor.current = false;
      f.seek(pos.current!.get());
      return;
    }
    if (!drarSpor.current) {
      clearTimeout(hoppSlutt.current);
      venterPaaRad.current = null;
      sistHopp.current = 0;
      drarSpor.current = true;
      setHopper(true);
    }
    const y = andel * Math.max(0, f.total - f.height);
    anker.current = ankerFor(f.marks, f.total, y);
    pos.current!.set(y);
    const delta = y - sistLastet.current;
    if (Math.abs(delta) > f.height / 4) {
      sistLastet.current = y;
      f.loadVisible(y, Math.sign(delta));
    }
    const naa = Date.now();
    if (naa - sistHopp.current >= 120 || andel === 0 || andel === 1) {
      sistHopp.current = naa;
      list.current?.scrollToOffset({ offset: y, animated: false });
    }
  }, []);
  const visSpor = scroller && (buckets.length > 1 || (web && buckets.length === 1 && total > height)) && (rail || total > height * 1.5);
  // Ved rotasjon kan feltet forsvinne før systemet sender siste berøringshendelse.
  useLayoutEffect(() => {
    if (mobil && !visSpor) {
      if (drarSpor.current) setHopper(false);
      drarSpor.current = false;
      sporAndel.value = -1;
    }
  }, [visSpor, mobil, sporAndel]);
  // På iPad skal grepet være tilgjengelig også før første rulling og etter en pause.
  const fastTopp = Platform.OS === 'ios' && Platform.isPad
    ? (nettbrett && toppTrykk !== undefined ? ipadTopp(win.width).hoyde + 8 : Math.max(8, topHeight / 2))
    : undefined;
  const mobilSpor = useMemo(() => mobil
    ? { fastTopp, rulleY, andel: sporAndel, flytt: sporFlyttet } : undefined,
  [mobil, fastTopp, rulleY, sporAndel, sporFlyttet]);

  const panelGest = panel?.gest;
  const gest = useMemo(() => panelGest ? Gesture.Race(klyp.gest, panelGest, dra.gest) : Gesture.Race(klyp.gest, dra.gest), [klyp.gest, panelGest, dra.gest]);
  if (!buckets.length && emptyView) {
    const tom = <View collapsable={false} style={{ flex: 1 }}>{top ? <View style={{ height: panel ? undefined : topHeight }}>{top}</View> : null}{emptyView}</View>;
    return panel ? <GestureDetector gesture={panel.gest}>{tom}</GestureDetector> : tom;
  }

  const innhold = (
    <Animated.FlatList
      bounces={Platform.OS === 'ios' ? true : undefined}
      overScrollMode={panel ? 'never' : undefined}
      style={fastFelt ? { marginRight: felt } : Platform.OS === 'web' && panel ? { touchAction: 'none' } as ViewStyle : undefined}
      ref={list}
      data={rows}
      keyExtractor={(r) => r.key}
      renderItem={renderItem}
      getItemLayout={getItemLayout}
      onScroll={onScroll}
      scrollEventThrottle={16}
      showsVerticalScrollIndicator={!scroller}
      initialNumToRender={Math.ceil(height / Math.max(cell, 40)) + 4}
      // Etter et hopp tegnes først det som synes, så resten i små porsjoner (raskere første bilde).
      windowSize={11}
      maxToRenderPerBatch={mobilSpor ? 12 : 6}
      updateCellsBatchingPeriod={mobilSpor ? 16 : 30}
      onViewableItemsChanged={mobil ? synlig : undefined}
      onScrollBeginDrag={() => { laas.current = null; venterPaaRad.current = null; setHopper(false); }}
      removeClippedSubviews={Platform.OS === 'android'}
      // Mens du drar for å velge, ruller listen bare av seg selv (nær kanten).
      scrollEnabled={!dra.laast}
    />
  );
  return (
    <View style={{ flex: 1 }} onLayout={onLayout}>
      {hopper ? <Ruter cols={cols} cell={cell} height={height} left={marg} right={(fastFelt ? RAIL_W : 0) + marg} /> : null}
      <PinchGrid>
        {/* Web: nettleseren ruller fortsatt loddrett med fingeren (touch-action). */}
        <GestureDetector gesture={gest} touchAction={panel ? 'none' : 'pan-y'}>
        <View ref={flate} style={{ flex: 1 }} collapsable={false} onLayout={maalFlate}>
          <Animated.View style={[{ flex: 1 }, klyp.stil]}>
          {panel && Platform.OS !== 'web' ? <GestureDetector gesture={panel.liste}>{innhold}</GestureDetector> : innhold}
          </Animated.View>
        </View>
        </GestureDetector>
      </PinchGrid>
      {hopper && mobilSpor ? (
        <SporBilder pos={pos.current} rows={rows} offsets={offsets} height={height} tegn={renderItem} />
      ) : null}
      {visSpor ? (
        <Rullefelt
          pos={pos.current}
          rail={rail}
          marks={marks}
          contentHeight={total}
          viewportHeight={height}
          topInset={topHeight}
          bottomInset={bottom}
          mobil={mobilSpor}
          onSeek={seek}
        />
      ) : null}
      {rail && nettbrett && rows.length > 2 ? <DatoPille pos={pos.current} rows={rows} offsets={offsets} fra={topHeight} /> : null}
    </View>
  );
}

/** En rute i rutenettet som selv følger med på om den er valgt. Bare ruter som endres, tegnes på nytt. */
function WebManed({rad, treff}: {rad: Extract<Row,{kind:'month'}>; treff?: string}) {
  const ids = useMemo(() => rad.bilder?.map(a => a.id) ?? [], [rad.bilder]);
  const alle = useAlleValgt(ids);
  const label = bucketLabel(rad.bucket);
  return <div className="m3 webManed" style={{height:rad.h}}>
    <h1>{label}</h1>
    <div className="day line">
      <button disabled={!ids.length} className={alle ? 'marked' : ''} title="Velg hele måneden" aria-label={'Velg hele måneden ' + label}
        aria-pressed={alle} onClick={() => select.setMany(ids,!alle)}><i>check_circle</i></button>
      {treff ?? (rad.antall + (rad.antall === 1 ? ' bilde' : ' bilder'))}
    </div>
  </div>;
}

const WebRute = memo(function WebRute({a,w,open}: {a:Asset; w:number; open:(a:Asset)=>void}) {
  const valgt = useErValgt(a.id);
  const velger = useVelgModus();
  const navn = (a.type === 'video' ? 'Video ' : 'Bilde ') + (a.fileName ?? '');
  return <div className={'tile' + (valgt ? ' sel' : '')} style={{width:w,height:'100%'}} tabIndex={0} role="button"
    aria-label={navn} onClick={() => open(a)} onKeyDown={e => {
      if(e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')){ e.preventDefault(); open(a); }
    }}>
    <img src={api.fileUrl(a.id,w > 250 ? 'preview' : 'thumb')} alt="" draggable={false} />
    <button className="pick" title={valgt ? 'Fjern valg' : 'Velg bilde'} aria-pressed={valgt}
      style={velger ? {opacity:1} : undefined} onClick={e => {e.stopPropagation(); select.toggle(a.id);}}>
      <i>{valgt ? 'check' : 'check_circle'}</i>
    </button>
    {a.type === 'video' ? <span className="flag">{duration(a.durationMs)} <i>play_circle</i></span>
      : a.stackCount && a.stackCount > 1 ? <span className="flag">{a.stackCount} <i>layers</i></span>
      : a.live ? <span className="flag"><i>motion_photos_on</i></span> : null}
  </div>;
});

const ValgRute = memo(function ValgRute({ asset, size, stor, onPress }: { asset: Asset; size: number; stor?: boolean; onPress: (a: Asset) => void }) {
  const selecting = useVelgModus();
  const selected = useErValgt(asset.id);
  return <Thumb asset={asset} size={size} gap={TILE_GAP} stor={stor} selecting={selecting} selected={selected} onPress={onPress} />;
});

/** Haken ved datoen: velg eller fjern hele dagen. Følger selv med på valget. */
const DagHake = memo(function DagHake({ ids, label }: { ids: string[]; label: string }) {
  const colors = useFarger();
  const all = useAlleValgt(ids);
  const velgModus = useVelgModus();
  return (
    <Pressable onPress={() => { gestureTick(); select.setMany(ids, !all); }} hitSlop={10} style={s.dayCheck} accessibilityRole="checkbox" accessibilityState={{ checked: all }} accessibilityLabel={`Velg hele dagen: ${label}`}>
      {all ? (
        <View style={[s.dayCheckOn, { backgroundColor: colors.gold }]}><Icon name="check" size={12} color={colors.bgDeep} strokeWidth={2.8} /></View>
      ) : (
        <Icon name="select" size={19} color={velgModus ? colors.text : colors.dim} strokeWidth={1.6} />
      )}
    </Pressable>
  );
});

/**
 * Datopillen øverst på nettbrett: perioden for raden som står øverst («1.–7. des. 2025»). Den abonnerer på
 * rulleposisjonen selv, så rutenettet ikke tegnes på nytt når du ruller. Skjult mens toppen (tittel, minner) synes,
 * og helt øverst på sider uten topp.
 */
function DatoPille({ pos, rows, offsets, fra }: { pos: Posisjon; rows: Row[]; offsets: number[]; fra: number }) {
  const y = useRulleY(pos);
  // Helt øverst står månedsoverskriften synlig under, så pillen trengs først når du ruller.
  if (y < fra - 8 || y <= 0) return null;
  // Raden litt under toppen (pillen dekker den øverste kanten).
  const at = y + 48;
  let lo = 0, hi = offsets.length - 1, i = 0;
  while (lo <= hi) { const mid = (lo + hi) >> 1; if (offsets[mid] <= at) { i = mid; lo = mid + 1; } else hi = mid - 1; }
  let tekst = rows[i]?.periode;
  for (let k = i; !tekst && k < rows.length; k++) tekst = rows[k].periode;
  if (!tekst) return null;
  return (
    <View pointerEvents="none" style={s.pilleRad}>
      <Glass style={s.pille} klipp={false}>
        <T size={13.5} weight="semibold" color={colors.text} numberOfLines={1} accessibilityLiveRegion="polite">{tekst}</T>
      </Glass>
    </View>
  );
}

/** Årsfeltet, som er det eneste som tegnes på nytt når du ruller. */
// En egen abonnent holder resten av tidslinjen i ro. Bruk samme bilder, utsnitt og cache som listen.
function SporBilder({ pos, rows, offsets, height, tegn }: {
  pos: Posisjon; rows: Row[]; offsets: number[]; height: number; tegn: (p: { item: Row }) => ReactNode;
}) {
  const y = useRulleY(pos);
  const synlige = synligeRader(offsets, y, height);
  if (synlige.some(i => rows[i].kind === 'top')) return null;
  return (
    <Animated.View exiting={FadeOut.duration(150)} pointerEvents="none" accessibilityElementsHidden style={[StyleSheet.absoluteFill, s.row, { overflow: 'hidden' }]}>
      {synlige.map(i => (
        <View key={rows[i].key} style={{ position: 'absolute', top: offsets[i] - y, left: 0, right: 0 }}>
          {tegn({ item: rows[i] })}
        </View>
      ))}
    </Animated.View>
  );
}

function Rullefelt({ pos, ...p }: Omit<Parameters<typeof FastScroller>[0], 'scrollY'> & { pos: Posisjon }) {
  const scrollY = useRulleY(pos);
  return <FastScroller {...p} scrollY={scrollY} />;
}

// Faste rader hindrer at avrunding ved nettleserzoom skyver siste rute ned en rad.
// `celler`: nøyaktig antall ruter (siste rad kan være kortere), når serveren har sagt hvor mange bilder dagen har.
function GraRader({ cols, cell, antall, celler }: { cols: number; cell: number; antall: number; celler?: number }) {
  return <>{Array.from({ length: Math.min(antall, Math.ceil(400 / cols)) }, (_, rad) => (
    <View key={rad} style={{ flexDirection: 'row', height: cell, flexShrink: 0 }}>
      {Array.from({ length: cols }, (_, i) => (
        <View key={i} style={{ flex: 1, padding: TILE_GAP / 2 }}>{celler === undefined || rad * cols + i < celler ? <View style={{ flex: 1, backgroundColor: colors.card }} /> : null}</View>
      ))}
    </View>
  ))}</>;
}

/** Grå ruter som ligger fast bak listen mens du hopper: det som ikke er tegnet ennå, ser ut som bilder som lastes. */
function Ruter({ cols, cell, height, left, right }: { cols: number; cell: number; height: number; left: number; right: number }) {
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { left, right, overflow: 'hidden', backgroundColor: colors.bg }]}>
      <GraRader cols={cols} cell={cell} antall={Math.ceil(height / Math.max(cell, 1)) + 1} />
    </View>
  );
}

const s = StyleSheet.create({
  row: { backgroundColor: colors.bg },
  month: { justifyContent: 'flex-end', paddingBottom: space.xs },
  day: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
  dayCheck: { width: 22, height: 22, alignItems: 'center', justifyContent: 'center' },
  pilleRad: { position: 'absolute', top: space.md, left: 0, right: 0, alignItems: 'center' },
  pille: { height: 34, paddingHorizontal: 16, justifyContent: 'center' },
  dayCheckOn: { width: 19, height: 19, borderRadius: 10, backgroundColor: colors.gold, alignItems: 'center', justifyContent: 'center' },
});

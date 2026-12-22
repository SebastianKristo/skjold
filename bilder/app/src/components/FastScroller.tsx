import { useFarger } from '../Palett';
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { Animated, PanResponder, Platform, StyleSheet, View } from 'react-native';
import { Haptics } from '../haptikk';
import { aarsEtiketter, lagTikker, merkeVedRull, rullFraSpor, skrubberPiller, sporFraRull } from '../aarsfelt';
import { bucketShort } from '../format';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Reanimated, { runOnJS, useAnimatedStyle, useDerivedValue, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import { sporTikk, draAndel, lagFrameKo } from '../rulling';
import { colors, oppsett, space } from '../theme';
import { Glass, hasLiquidGlass } from './Glass';
import { Icon } from './Icon';
import { androidOppsett, ipadOppsettMulig } from './layout';
import { T } from './ui';

// Rask rullefelt til høyre i tidslinjen: dra i håndtaket for å hoppe gjennom årene.
// Mens du drar vises måneden du er på, og årene står langs feltet.
// På bred web («rail») er det et fast årsfelt langs høyre kant: årene står alltid der, og du kan
// klikke på et år eller dra i feltet for å hoppe.
// Et lett «tikk» (haptikk) når du griper håndtaket og hver gang året endrer seg mens du drar (høyst hvert 40. ms).

export interface ScrollMark {
  key: string;
  y: number;
  label: string;
  year: string;
}

/** Lett tikk på telefonen (iOS og Android). */
function tikk() {
  if (Platform.OS === 'web') return;
  Haptics.selectionAsync().catch(() => undefined);
}

/** Tikk når året endrer seg mens du drar. */
function useAarsTikk(year: string | undefined, dragging: boolean) {
  const tikker = useRef(lagTikker(40)).current;
  useEffect(() => {
    if (!dragging) { tikker.nullstill(null); return; }
    if (year && tikker.endret(year, Date.now())) tikk();
  }, [year, dragging, tikker]);
  return tikker;
}

/**
 * Dra-håndtering som tåler at komponenten tegnes på nytt midt i et drag. PanResponder lages én gang (ellers byttes
 * håndtererne ut mens fingeren er nede, og på iPad stoppet dra-bevegelsen etter første hopp). Håndtererne leser
 * alltid de siste verdiene via en ref, og posisjonen tas fra berøringen (pageY), ikke fra gestureState.
 * Bevegelsene slås sammen til én per bildeframe: telefonen sender flere berøringer per frame (120 Hz på iPhone),
 * og hver av dem flyttet rutenettet og tegnet feltet på nytt. Det ga hakk.
 */
function useDra(h: { start: (pageY: number) => void; flytt: (pageY: number) => void; slutt: () => void }) {
  const siste = useRef(h);
  siste.current = h;
  const ko = useRef<ReturnType<typeof lagFrameKo<number>> | null>(null);
  if (!ko.current) ko.current = lagFrameKo<number>((pageY) => siste.current.flytt(pageY));
  const pan = useRef<ReturnType<typeof PanResponder.create> | null>(null);
  if (!pan.current) {
    const k = ko.current;
    pan.current = PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onStartShouldSetPanResponderCapture: () => true,
      onMoveShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponderCapture: () => true,
      onPanResponderTerminationRequest: () => false,
      onShouldBlockNativeResponder: () => true,
      onPanResponderGrant: (e) => { k.avbryt(); siste.current.start(e.nativeEvent.pageY); },
      onPanResponderMove: (e) => k.legg(e.nativeEvent.pageY),
      onPanResponderRelease: () => { k.kjor(); siste.current.slutt(); },
      onPanResponderTerminate: () => { k.kjor(); siste.current.slutt(); },
    });
  }
  return pan.current;
}

const THUMB = 48;
/** Minste avstand mellom årene langs feltet på telefon (etiketten er 23 høy). */
const YEAR_GAP = 30;
const STRIP = 46;
/** Årsskrubberen på nettbrett: bredden den tar imot berøring på (i ro og mens pillene synes), og luft mellom årene. */
const SKRUBBER_SMAL = 30;
const SKRUBBER_BRED = 150;
const YEAR_PILL_GAP = 32;
/** Bredden på årsfeltet på web. Rutenettet holder av plass til det. */
export const RAIL_W = 56;

export function FastScroller({ marks, scrollY, contentHeight, viewportHeight, topInset, bottomInset, onSeek, mobil, rail = false }: {
  marks: ScrollMark[]; scrollY: number; contentHeight: number; viewportHeight: number; topInset: number; bottomInset: number; onSeek: (y: number, key?: string) => void; rail?: boolean; mobil?: MobilSpor;
}) {
  // iPad: årsskrubberen over rutenettet. Web: årsfeltet ved siden av rutenettet.
  if (rail && ipadOppsettMulig) return <Aarsskrubber marks={marks} scrollY={scrollY} contentHeight={contentHeight} viewportHeight={viewportHeight} topInset={topInset} bottomInset={bottomInset} onSeek={onSeek} />;
  if (rail) return <YearRail marks={marks} scrollY={scrollY} contentHeight={contentHeight} viewportHeight={viewportHeight} bottomInset={bottomInset} onSeek={onSeek} />;
  return <TouchScroller mobil={mobil} marks={marks} scrollY={scrollY} contentHeight={contentHeight} viewportHeight={viewportHeight} topInset={topInset} bottomInset={bottomInset} onSeek={onSeek} />;
}

/**
 * Årsskrubberen på iPad: et lite håndtak på høyre kant der du er, og (mens du ruller, drar eller holder
 * musa der) årstallene som piller langs kanten og en pille med måneden du er i. Trykk på et år hopper dit; dra i
 * kanten for å bla. Den ligger over rutenettet (som går kant til kant), og tar bare imot berøring helt ytterst når
 * den er i ro, så du fortsatt kan trykke på bildene under.
 */
function Aarsskrubber({ marks, scrollY, contentHeight, viewportHeight, topInset, bottomInset, onSeek }: {
  marks: ScrollMark[]; scrollY: number; contentHeight: number; viewportHeight: number; topInset: number; bottomInset: number; onSeek: (y: number, key?: string) => void;
}) {
  const top = 80; // under datopillen og glasskapselen øverst til høyre
  const trackH = Math.max(80, viewportHeight - top - bottomInset - 28);
  const maxScroll = Math.max(1, contentHeight - viewportHeight);
  const [drag, setDrag] = useState<number | null>(null);
  const [hover, setHover] = useState(false);
  const [aktiv, setAktiv] = useState(false);
  const fade = useRef(new Animated.Value(0)).current;
  const strip = useRef<ComponentRef<typeof View>>(null);
  const stripTop = useRef(0);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const y = drag ?? scrollY;
  const at = sporFraRull(y, trackH, maxScroll);
  const current = useMemo(() => merkeVedRull(marks, y), [marks, y]);

  // Synlig mens du ruller (og litt etter), mens du drar og når musa er over kanten.
  const forste = useRef(true);
  useEffect(() => {
    if (forste.current) { forste.current = false; return; }
    setAktiv(true);
    clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => setAktiv(false), 1500);
  }, [scrollY]);
  useEffect(() => () => clearTimeout(hideTimer.current), []);
  const synlig = aktiv || drag !== null || hover;
  // Håndtaket vises ikke i ro helt øverst (mens tittelen og minnene synes): der hang det løst under kapselen.
  // Det kommer når du ruller ned i bildene, og mens du ruller, drar eller holder musa over kanten.
  const visHandtak = synlig || scrollY > Math.max(space.sm, topInset - space.xl);
  useEffect(() => {
    Animated.timing(fade, { toValue: synlig ? 1 : 0, duration: synlig ? 120 : 260, useNativeDriver: Platform.OS !== 'web' }).start();
  }, [synlig, fade]);

  // Årene langs kanten regnes ut én gang per liste; bare de under månedspillen tas bort mens du ruller.
  const alle = useMemo(
    () => skrubberPiller(marks.map((m) => ({ ...m, label: bucketShort(m.key) })), trackH, maxScroll, YEAR_PILL_GAP),
    [marks, trackH, maxScroll],
  );
  const piller = alle.filter((p) => Math.abs(p.pos - at) > 26);
  const tikker = useAarsTikk(current?.year, drag !== null);

  const seekTo = (pageY: number) => { const t = rullFraSpor(pageY - stripTop.current, trackH, maxScroll); setDrag(t); onSeek(t); };
  /** Et trykk på et år hopper til starten av året. */
  const tapAt = (pageY: number) => {
    const local = pageY - stripTop.current;
    const near = alle.find((p) => Math.abs(p.pos - local) <= 13);
    if (!near) return seekTo(pageY);
    setDrag(near.y);
    onSeek(near.y, near.key);
  };

  const mal = () => strip.current?.measureInWindow((_x: number, wy: number) => { stripTop.current = wy; });
  const startY = useRef(0);
  const flyttet = useRef(false);
  const pan = useDra({
    start: (pageY) => {
      startY.current = pageY; flyttet.current = false;
      if (tikker.tikk(Date.now())) tikk();
      mal();
      // Ytterst på kanten (håndtaket) uten pillene synlige: bare grip, ikke hopp.
      if (synlig) tapAt(pageY); else setDrag(Math.min(maxScroll, Math.max(0, scrollY)));
    },
    flytt: (pageY) => {
      if (!flyttet.current && Math.abs(pageY - startY.current) < 3) return;
      flyttet.current = true;
      seekTo(pageY);
    },
    slutt: () => setDrag(null),
  });

  const webHover = Platform.OS === 'web'
    ? ({ onMouseEnter: () => setHover(true), onMouseLeave: () => setHover(false) } as object)
    : {};
  const label = current ? bucketShort(current.key) : '';

  return (
    <View pointerEvents="box-none" style={[s.skrubber, { top, height: trackH }]}>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity: fade }]}>
        {piller.map((p) => (
          <View key={p.year} style={[s.aarPille, { top: Math.min(trackH - 26, Math.max(0, p.pos - 13)) }]}>
            <T size={12.5} weight="semibold" color={colors.text}>{p.year}</T>
          </View>
        ))}
        {label ? (
          <View style={[s.naaPille, { top: Math.min(trackH - 34, Math.max(0, at - 17)) }]}>
            <T size={14} weight="semibold" color={colors.text}>{label}</T>
          </View>
        ) : null}
      </Animated.View>
      {visHandtak ? (
        <View pointerEvents="none" style={[s.handtak, drag !== null && s.handtakPaa, { top: Math.min(trackH - 30, Math.max(0, at - 15)) }]}>
          <Icon name="chevronDown" size={12} color={colors.text} strokeWidth={2.4} />
        </View>
      ) : null}
      <View
        ref={strip}
        onLayout={mal}
        style={[s.skrubberSpor, { width: synlig ? SKRUBBER_BRED : SKRUBBER_SMAL }]}
        {...pan.panHandlers}
        {...webHover}
        accessibilityRole="adjustable"
        accessibilityLabel={`Årsskrubber, ${label}`}
      />
    </View>
  );
}

/** Årsfeltet på web: årene langs høyre kant, en strek der du er, og måneden mens du drar. */
function YearRail({ marks, scrollY, contentHeight, viewportHeight, bottomInset, onSeek }: {
  marks: ScrollMark[]; scrollY: number; contentHeight: number; viewportHeight: number; bottomInset: number; onSeek: (y: number, key?: string) => void;
}) {
  const colors = useFarger();
  const top = Platform.OS === 'web' ? 27 : 10;
  const trackH = Math.max(60, viewportHeight - top - bottomInset - (Platform.OS === 'web' ? 28 : 10));
  const maxScroll = Math.max(1, contentHeight - viewportHeight);
  const [drag, setDrag] = useState<number | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  const strip = useRef<ComponentRef<typeof View>>(null);
  const stripTop = useRef(0);
  const y = drag ?? scrollY;
  const posOf = (cy: number) => (Math.min(maxScroll, Math.max(0, cy)) / maxScroll) * trackH;
  const markAt = (cy: number) => {
    let m = marks[0];
    for (const x of marks) { if (x.y <= cy + 1) m = x; else break; }
    return m;
  };
  const current = useMemo(() => markAt(y), [marks, y]); // eslint-disable-line react-hooks/exhaustive-deps

  const years = useMemo(
    () => aarsEtiketter(marks.map((m, i) => ({ year: m.year, pos: Platform.OS === 'web' && i === 0 ? 0 : posOf(m.y), y: m.y, key: m.key })), 18),
    [marks, maxScroll, trackH], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const tikker = useAarsTikk(current?.year, drag !== null);

  const yFor = (pageY: number) => (Math.min(1, Math.max(0, (pageY - stripTop.current) / trackH))) * maxScroll;
  const seekTo = (pageY: number) => { const t = yFor(pageY); setDrag(t); onSeek(t); };
  /** Et klikk nær et år hopper til starten av året. */
  const tapAt = (pageY: number) => {
    const local = pageY - stripTop.current;
    const near = years.find((yr) => Math.abs(yr.pos - local) <= 9);
    if (!near) return seekTo(pageY);
    setDrag(near.y);
    onSeek(near.y, near.key);
  };

  // Toppen av feltet i vinduet: måles når feltet legges ut, og på nytt når du tar i det.
  const mal = () => strip.current?.measureInWindow((_x: number, wy: number) => { stripTop.current = wy; });
  const startY = useRef(0);
  const flyttet = useRef(false);
  const pan = useDra({
    start: (pageY) => {
      startY.current = pageY; flyttet.current = false;
      if (tikker.tikk(Date.now())) tikk();
      tapAt(pageY);
      mal();
    },
    flytt: (pageY) => {
      if (!flyttet.current && Math.abs(pageY - startY.current) < 3) return;
      flyttet.current = true;
      seekTo(pageY);
    },
    slutt: () => setDrag(null),
  });

  const at = posOf(y);
  if (Platform.OS === 'web') {
    const aktiv = drag ?? hover;
    const treff = (e: React.PointerEvent<HTMLDivElement>) => {
      stripTop.current = e.currentTarget.getBoundingClientRect().top;
      return yFor(e.clientY);
    };
    return <div className="m3"><div id="rail" aria-label="Dra gjennom tidslinjen" role="navigation"
      className={aktiv !== null ? 'dragging' : ''}
      style={{'--progress': posOf(aktiv ?? y) + 'px'} as React.CSSProperties}
      onPointerDown={e => {
        if(e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        treff(e);
        startY.current = e.clientY;
        flyttet.current = false;
        setDrag(y);
      }}
      onPointerMove={e => {
        const verdi = treff(e);
        if (!e.currentTarget.hasPointerCapture(e.pointerId)) return setHover(verdi);
        if (Math.abs(e.clientY - startY.current) > 3) flyttet.current = true;
        if (flyttet.current) seekTo(e.clientY);
      }}
      onPointerUp={e => {
        if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
        if (!flyttet.current) tapAt(e.clientY);
        setDrag(null); setHover(null);
      }}
      onLostPointerCapture={() => setDrag(null)} onPointerLeave={() => setHover(null)}>
      {years.map(yr => <button key={yr.year} className={current?.year === yr.year ? 'now' : ''}
        style={{top:Math.max(0,Math.min(trackH, yr.pos))}}
        onClick={e => { if (!e.detail) onSeek(yr.y,yr.key); }}>{yr.year}</button>)}
      {aktiv !== null && <output>{markAt(aktiv)?.label}</output>}
    </div></div>;
  }
  const hoverMark = hover !== null ? markAt(hover) : null;
  return (
    <View pointerEvents="box-none" style={[s.rail, { top, height: trackH }]}>
      <View ref={strip} onLayout={mal} style={StyleSheet.absoluteFill} {...pan.panHandlers} accessibilityRole="adjustable" accessibilityLabel={`Årsfelt, ${current?.label ?? ''}`}>
        {years.map((yr) => (
          <View key={yr.year} pointerEvents="none" style={[s.railYear, { top: Math.min(trackH - 14, Math.max(0, yr.pos - 7)) }]}>
            <View style={s.railTick} />
            <T size={10.5} mono color={current?.year === yr.year ? colors.text : colors.dim}>{yr.year}</T>
          </View>
        ))}
        <View pointerEvents="none" style={[s.railNow, { backgroundColor: colors.accent, top: Math.min(trackH - 2, at) }]} />
        {hover !== null && drag === null ? <View pointerEvents="none" style={[s.railHover, { top: Math.min(trackH - 1, posOf(hover)) }]} /> : null}
      </View>
      {(drag !== null ? current : hoverMark) ? (
        <View pointerEvents="none" style={[s.bubble, { right: RAIL_W + 6, top: Math.max(0, Math.min(trackH - 34, (drag !== null ? at : posOf(hover!)) - 17)) }]}>
          <T size={13} weight="semibold">{(drag !== null ? current : hoverMark)!.label}</T>
        </View>
      ) : null}
    </View>
  );
}

interface MobilSpor {
  fastTopp?: number;
  rulleY: SharedValue<number>;
  andel: SharedValue<number>;
  flytt: (andel: number, slutt: boolean) => void;
}

/** Grepet følger fingeren på UI-tråden. Ikke mål skjermen eller vent på React under et drag. */
function MobilGrep({ spor, bane, maks, label, start, stopp, uiY }: {
  uiY: SharedValue<number>; spor: MobilSpor; bane: number; maks: number; label: string; start: () => void; stopp: () => void;
}) {
  const { rulleY, andel, flytt } = spor;
  const grep = useSharedValue(0);
  const sist = useSharedValue(0);
  const android = Platform.OS === 'android';
  const tikkTid = useSharedValue(0);
  const tikkY = useSharedValue(0);
  const vibrer = useCallback((tid: number) => {
    if (Date.now() - tid < 60) void Haptics.rulleTikk();
  }, []);
  // Nye bilder kan endre rullelengden midt i draget. Behold samme gest og grep.
  const lengde = useDerivedValue(() => maks);
  const gest = useMemo(() => Gesture.Pan().minDistance(0).maxPointers(1)
    .onBegin(e => {
      'worklet';
      const del = Math.min(1, Math.max(0, rulleY.value / lengde.value));
      // Grepet flytter seg med håndtaket. Bruk skjermkoordinater så det ikke flytter seg to ganger.
      grep.value = e.absoluteY - del * bane - THUMB / 2;
      andel.value = del;
      sist.value = Date.now();
      tikkTid.value = sist.value;
      tikkY.value = del * bane;
      runOnJS(start)();
      runOnJS(flytt)(andel.value, false);
    })
    .onUpdate(e => {
      'worklet';
      const del = draAndel(e.absoluteY, grep.value, bane, THUMB);
      if (del === andel.value) return;
      andel.value = del;
      const naa = Date.now();
      if (android && sporTikk(tikkY.value, del * bane, naa - tikkTid.value)) {
        tikkY.value = del * bane;
        tikkTid.value = naa;
        runOnJS(vibrer)(naa);
      }
      if (del === 0 || del === 1 || naa - sist.value >= (android ? 16 : 32)) {
        sist.value = naa;
        runOnJS(flytt)(del, false);
      }
    })
    .onFinalize(() => {
      'worklet';
      const del = andel.value;
      if (del < 0) return;
      andel.value = -1;
      runOnJS(flytt)(del, true);
      runOnJS(stopp)();
    }), [rulleY, andel, flytt, grep, sist, bane, lengde, start, stopp, android, tikkTid, tikkY, vibrer]);
  const treff = useAnimatedStyle(() => ({ transform: [{ translateY: uiY.value }] }));
  return (
    <GestureDetector gesture={gest}>
      <Reanimated.View collapsable={false} style={[s.strip, { top: -6, bottom: undefined, height: THUMB + 12 }, treff]} accessibilityRole="adjustable" accessibilityLabel={`Rullefelt, ${label}`} />
    </GestureDetector>
  );
}

// Behold glasset montert mens boblen glir forbi årstallet.
function MobilAar({ year, pos, uiY }: { year: string; pos: number; uiY: SharedValue<number> }) {
  const synlighet = useAnimatedStyle(() => ({
    opacity: Math.min(1, Math.max(0, (Math.abs(pos - uiY.value - THUMB / 2) - 28) / 9)),
  }));
  return (
    <Reanimated.View pointerEvents="none" style={[s.year, { top: pos - 11.5 }, synlighet]}>
      <Glass style={s.yearGlass} klipp={false} strong>
        <T size={12} weight="semibold" numberOfLines={1}>{year}</T>
      </Glass>
    </Reanimated.View>
  );
}

function TouchScroller({ mobil, marks, scrollY, contentHeight, viewportHeight, topInset, bottomInset, onSeek }: {
  mobil?: MobilSpor; marks: ScrollMark[]; scrollY: number; contentHeight: number; viewportHeight: number; topInset: number; bottomInset: number; onSeek: (y: number) => void;
}) {
  const top = mobil?.fastTopp ?? Math.max(8, topInset * 0.5);
  const trackH = Math.max(60, viewportHeight - top - bottomInset - 12);
  const maxScroll = Math.max(1, contentHeight - viewportHeight);
  const [drag, setDrag] = useState<number | null>(null);
  const [active, setActive] = useState(false);
  const fade = useRef(new Animated.Value(0)).current;
  const strip = useRef<ComponentRef<typeof View>>(null);
  const stripTop = useRef(0);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const y = drag ?? scrollY;
  const thumbY = (Math.min(maxScroll, Math.max(0, y)) / maxScroll) * (trackH - THUMB);

  const [mobilDrag, settMobilDrag] = useState(false);
  const visDato = mobil ? mobilDrag : active || drag !== null;
  const fast = mobil?.fastTopp !== undefined;
  const synlig = fast || active || visDato;
  const sistY = useRef(scrollY);
  useEffect(() => {
    if (fast) return;
    if (mobil && !mobilDrag && scrollY === sistY.current && scrollY === 0) {
      setActive(false);
      return;
    }
    sistY.current = scrollY;
    setActive(true);
    hideTimer.current = setTimeout(() => setActive(false), 1600);
    return () => clearTimeout(hideTimer.current);
  }, [scrollY, mobilDrag, mobil, fast]);
  useEffect(() => {
    if (hasLiquidGlass || mobil) return;
    const anim = Animated.timing(fade, { toValue: synlig ? 1 : Platform.OS === 'web' ? 0.55 : 0, duration: 180, useNativeDriver: Platform.OS !== 'web' });
    anim.start();
    return () => anim.stop();
  }, [synlig, fade, mobil]);

  const current = merkeVedRull(marks, y);
  const kort = current ? bucketShort(current.key) : '';
  const label = kort.charAt(0).toUpperCase() + kort.slice(1).replace('.', '');
  const tikker = useAarsTikk(current?.year, drag !== null || (mobilDrag && Platform.OS !== 'android'));
  const start = useCallback(() => {
    settMobilDrag(true);
    if (Platform.OS === 'android') { void Haptics.rulleTikk(); return; }
    if (tikker.tikk(Date.now())) tikk();
  }, [tikker]);
  const stopp = useCallback(() => settMobilDrag(false), []);
  const andel = mobil?.andel;
  const offset = mobil?.rulleY;
  const bane = trackH - THUMB;
  const uiY = useDerivedValue(() => {
    if (!andel || !offset) return 0;
    const del = andel.value >= 0 ? andel.value : Math.min(1, Math.max(0, offset.value / maxScroll));
    return del * bane;
  });
  const skyvUt = Boolean(mobil) && !synlig;
  const bevegelse = useAnimatedStyle(() => ({
    transform: [{ translateY: uiY.value }, { translateX: withTiming(skyvUt ? 32 : 0, { duration: skyvUt ? 220 : 140 }) }],
  }));
  const boble = useAnimatedStyle(() => ({ transform: [{ translateY: uiY.value }] }));

  // Årene langs feltet, jevnt fordelt uten å kollidere (det første og det siste året står alltid der).
  const allYears = useMemo(
    () => aarsEtiketter(marks.map((m) => ({ year: m.year, pos: (Math.min(maxScroll, m.y) / maxScroll) * (trackH - THUMB) + THUMB / 2 })), YEAR_GAP),
    [marks, maxScroll, trackH],
  );
  // Mens du drar står måneden i en boble ved håndtaket: år som ville ligget under boblen, skjules.
  const bubbleMid = thumbY + THUMB / 2;
  const years = mobil ? allYears : allYears.filter((yr) => Math.abs(yr.pos - bubbleMid) >= 29);

  // Hvor på håndtaket du tok tak. Håndtaket følger fingeren derfra, i stedet for at midten hopper til fingeren.
  // Før hoppet rutenettet med en gang du rørte håndtaket (opptil en halv håndtakshøyde, som kan være flere måneder).
  const grep = useRef(0);
  const seekTo = (pageY: number) => {
    const frac = Math.min(1, Math.max(0, (pageY - grep.current - stripTop.current - THUMB / 2) / (trackH - THUMB)));
    const target = frac * maxScroll;
    setDrag(target);
    onSeek(target);
  };

  const mal = () => strip.current?.measureInWindow((_x: number, wy: number) => { stripTop.current = wy; });
  const pan = useDra({
    start: (pageY) => {
      // Tikk når du griper håndtaket.
      if (tikker.tikk(Date.now())) tikk();
      const fraMidten = pageY - stripTop.current - (thumbY + THUMB / 2);
      if (Math.abs(fraMidten) <= THUMB / 2 + 10) {
        // På håndtaket: ingen hopp.
        grep.current = fraMidten;
        setDrag(Math.min(maxScroll, Math.max(0, y)));
      } else {
        // Et annet sted i feltet: hopp dit.
        grep.current = 0;
        seekTo(pageY);
      }
      mal();
    },
    flytt: (pageY) => seekTo(pageY),
    slutt: () => setDrag(null),
  });

  return (
    <Animated.View pointerEvents="box-none" style={[s.wrap, { top, height: trackH }, !mobil && !hasLiquidGlass && { opacity: fade }]}>
      {visDato ? years.map((yr) => mobil ? (
        <MobilAar key={yr.year} year={yr.year} pos={yr.pos} uiY={uiY} />
      ) : (
        <View key={yr.year} pointerEvents="none" style={[s.year, { top: yr.pos - 11.5 }]}>
          <Glass style={s.yearGlass} klipp={false} strong>
            <T size={12} weight="semibold" numberOfLines={1}>{yr.year}</T>
          </Glass>
        </View>
      )) : null}
      {visDato && label ? (
        <Reanimated.View pointerEvents="none" style={[s.bubble, { top: mobil ? THUMB / 2 - 16 : bubbleMid - 16 }, boble]}>
          <Glass style={s.bubbleGlass} klipp={false} strong>
            <T size={14} weight="semibold" numberOfLines={1}>{label}</T>
          </Glass>
        </Reanimated.View>
      ) : null}
      <View ref={strip} onLayout={mobil ? undefined : mal} style={s.strip} pointerEvents={mobil ? 'none' : 'auto'} {...(mobil ? {} : pan.panHandlers)} accessibilityRole={mobil ? undefined : 'adjustable'} accessibilityLabel={mobil ? undefined : `Rullefelt, ${label}`}>
        {synlig || !hasLiquidGlass ? <Reanimated.View pointerEvents="none" style={[s.thumb, { top: mobil ? 0 : thumbY }, bevegelse]}>
          {androidOppsett ? (
            <View style={[s.thumbGlass, { borderRadius: THUMB / 2, backgroundColor: '#333337', gap: 6, elevation: 4 }]}>
              <View style={s.pil} />
              <View style={[s.pil, { transform: [{ rotate: '180deg' }] }]} />
            </View>
          ) : <Glass style={s.thumbGlass} klipp={false} synlig={synlig} strong>
            <Icon name="chevronUp" size={14} color={colors.text} strokeWidth={3.5} />
            <View style={{ marginTop: -4 }}><Icon name="chevronDown" size={14} color={colors.text} strokeWidth={3.5} /></View>
          </Glass>}
        </Reanimated.View> : null}
      </View>
      {mobil && synlig ? <MobilGrep uiY={uiY} spor={mobil} bane={bane} maks={maxScroll} label={label} start={start} stopp={stopp} /> : null}
    </Animated.View>
  );
}

const s = StyleSheet.create({
  rail: { userSelect: 'none', position: 'absolute', right: 0, width: RAIL_W },
  railYear: { position: 'absolute', right: 6, height: 14, flexDirection: 'row', alignItems: 'center', gap: 4 },
  railTick: { width: 4, height: 1, backgroundColor: colors.lineStrong },
  railNow: { position: 'absolute', left: 6, right: 4, height: 2, borderRadius: 1, backgroundColor: colors.accent },
  railHover: { position: 'absolute', left: 6, right: 4, height: 1, backgroundColor: colors.dim },
  skrubber: { position: 'absolute', right: 0, width: SKRUBBER_BRED },
  skrubberSpor: { position: 'absolute', right: 0, top: -14, bottom: -14 },
  aarPille: {
    position: 'absolute', right: 40, height: 26, paddingHorizontal: 11, borderRadius: 13, justifyContent: 'center',
    backgroundColor: 'rgba(20,20,22,0.78)', borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.16)',
  },
  naaPille: {
    position: 'absolute', right: 40, height: 34, paddingHorizontal: 15, borderRadius: 17, justifyContent: 'center',
    backgroundColor: 'rgba(28,28,30,0.94)', borderWidth: 1, borderColor: 'rgba(240,196,106,0.55)',
    shadowColor: '#000', shadowOpacity: 0.45, shadowRadius: 10, shadowOffset: { width: 0, height: 3 }, elevation: 5,
  },
  // Midt i margen til høyre for rutenettet (oppsett.marg), så håndtaket ikke dekker bildene.
  handtak: {
    position: 'absolute', right: (oppsett.marg - 22) / 2, width: 22, height: 30, borderRadius: 11, alignItems: 'center', justifyContent: 'center',
    backgroundColor: 'rgba(28,28,30,0.86)', borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.22)',
  },
  handtakPaa: { backgroundColor: colors.goldDeep, borderColor: colors.gold },
  wrap: { position: 'absolute', right: 0, width: 150 },
  strip: { position: 'absolute', right: 0, top: 0, bottom: 0, width: STRIP },
  // Den runde glasskanten fortsetter utenfor skjermen. Hele trefflaten er innenfor.
  thumb: { position: 'absolute', right: -17, width: THUMB, height: THUMB },
  pil: { width: 0, height: 0, borderLeftWidth: 5, borderRightWidth: 5, borderBottomWidth: 5, borderColor: 'transparent', borderBottomColor: '#a0a0a3' },
  thumbGlass: { width: THUMB, height: THUMB, paddingRight: 7, alignItems: 'center', justifyContent: 'center' },
  year: { position: 'absolute', right: 72 },
  yearGlass: { paddingHorizontal: 10, height: 23, justifyContent: 'center' },
  bubble: { position: 'absolute', right: 52 },
  bubbleGlass: { height: 32, minWidth: 94, paddingHorizontal: 15, alignItems: 'center', justifyContent: 'center' },
});

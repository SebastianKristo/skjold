import { lagStil, useFarger } from '../tema';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { thud } from '../haptics';
import { Animated, Modal, PanResponder, Platform, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Pressable } from './Trykk';
import { BlurView } from 'expo-blur';
import { Glass } from './Glass';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon, type IconName } from './Icon';
import { Cover, T } from './ui';
import { DUR, FJAER, NATIVE, fart, fjaer, gummi, reduceMotion, utAnim } from '../motion';

/**
 * Handlingsmeny som bunnark, likt på iOS, Android og web. Hentet det beste fra Apple Music, Spotify og
 * YouTube Music: omslag og tittel øverst, de viktigste valgene som store fliser, resten som liste med
 * ikoner (med navnet på albumet/artisten under). Glir opp, og sveipes ned for å lukkes.
 */

export interface MenuAction {
  text: string;
  onPress: () => void;
  destructive?: boolean;
  icon?: IconName;
  /** Liten tekst under, f.eks. albumnavnet ved «Gå til album». */
  detail?: string;
  /** Uthevet (f.eks. når sovetimeren er på). */
  active?: boolean;
  /** Ikke lukk menyen (åpner en ny meny selv). */
  keepOpen?: boolean;
}

export interface MenuState {
  title?: string;
  subtitle?: string;
  /** Omslag ved tittelen. */
  coverId?: string | null;
  seed?: string;
  /** Opptil tre store fliser øverst. */
  quick?: MenuAction[];
  quickStyle?: 'tiles';
  gruppert?: boolean;
  /** Ett valgt alternativ, med hake til høyre i iOS-menyen. */
  glassvalg?: boolean;
  /** Knapp ved tittelen (f.eks. hjerte for favoritt). */
  headerAction?: { icon: IconName; label: string; active?: boolean; onPress: () => void };
  actions: MenuAction[];
  /** Hvor menyen skal komme fra (der du trykket). Settes automatisk fra siste trykk. */
  anchor?: { x: number; y: number } | null;
}

let state: MenuState | null = null;

// Siste trykk i appen (fanges i roten): •••-knappen og «hold inne» åpner menyen der, som i iOS.
let lastTouch: { x: number; y: number; at: number } | null = null;
export function noteTouch(x: number, y: number) {
  lastTouch = { x, y, at: Date.now() };
}
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function showMenu(m: MenuState) {
  thud();
  // En undermeny (f.eks. Sovetimer) åpnes der den forrige menyen var.
  const recent = lastTouch && Date.now() - lastTouch.at < 1500 ? { x: lastTouch.x, y: lastTouch.y } : null;
  state = { ...m, anchor: m.anchor !== undefined ? m.anchor : state?.anchor ?? recent };
  emit();
}

function close() {
  state = null;
  emit();
}

// Flere verter: én i roten og én i hver modal skjerm (spilleren). iOS kan bare vise en Modal fra den
// øverste skjermen, så bare den sist monterte verten viser menyen.
let hosts: number[] = [];
let nextHost = 1;

export function MenuHost() {
  const menyStil = useMenyStil();
  const colors = useFarger();
  const [id] = useState(() => nextHost++);
  useEffect(() => {
    hosts = [...hosts, id];
    emit();
    return () => {
      hosts = hosts.filter((h) => h !== id);
      emit();
    };
  }, [id]);
  const m = useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    () => (hosts[hosts.length - 1] === id ? state : null),
    () => (hosts[hosts.length - 1] === id ? state : null),
  );
  // Behold innholdet mens arket glir ut.
  const [shown, setShown] = useState<MenuState | null>(null);
  const insets = useSafeAreaInsets();
  const { height, width } = useWindowDimensions();
  const [cardH, setCardH] = useState(0);
  const slide = useRef(new Animated.Value(0)).current; // 0 = skjult, 1 = oppe
  const drag = useRef(new Animated.Value(0)).current;
  /** Valget du trykket på. Kjøres når arket har glidd ut. */
  const ventende = useRef<(() => void) | null>(null);

  // Menyen er på skjermen (Modal har meldt fra). Først da starter animasjonen, så den ikke er halvveis når du ser den.
  const [vist, setVist] = useState(false);
  const startet = useRef(false);
  useEffect(() => {
    if (m) {
      // Åpnes fra lukket: forrige menys høyde gjelder ikke, og kortet måles på nytt.
      if (!shown) { setCardH(0); slide.setValue(0); }
      startet.current = false;
      setShown(m);
      drag.setValue(0);
      // Sikring: melder ikke Modal fra, starter vi likevel.
      const ur = setTimeout(() => setVist(true), 160);
      return () => clearTimeout(ur);
    } else if (shown) {
      utAnim(slide, 0, DUR.middels).start(({ finished }) => {
        if (finished) { setShown(null); setVist(false); }
        // Handlingen starter når arket er borte. Da åpner neste side eller ark uten å kollidere med dette.
        const neste = ventende.current;
        ventende.current = null;
        if (neste) requestAnimationFrame(neste);
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [m]);

  useEffect(() => {
    if (!m || !shown || !vist || startet.current) return;
    // Glasskortet ved trykket må være målt før det vises, ellers hopper det på plass.
    const kort = Platform.OS === 'ios' && !shown.quick?.length && !shown.gruppert;
    if (kort && shown.anchor && !cardH) return;
    startet.current = true;
    // Inn med en fjær uten overskyting (ankeret og skalaen settes i stilen under). «Reduser bevegelse»: bare toning.
    slide.stopAnimation();
    if (reduceMotion()) Animated.timing(slide, { toValue: 1, duration: DUR.kort, useNativeDriver: NATIVE }).start();
    else Animated.spring(slide, { ...FJAER.ark, toValue: 1, useNativeDriver: NATIVE, restDisplacementThreshold: 0.001, restSpeedThreshold: 0.001 }).start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [m, shown, vist, cardH]);

  const pan = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_e, g) => Math.abs(g.dy) > 6 && Math.abs(g.dy) > Math.abs(g.dx),
      // Følger fingeren ned; opp gir motstand.
      onPanResponderMove: (_e, g) => drag.setValue(g.dy >= 0 ? g.dy : gummi(g.dy, 40)),
      onPanResponderRelease: (_e, g) => {
        if (g.dy > 110 || (g.vy > 0.9 && g.dy > 20)) close();
        else fjaer(drag, 0, fart(g.vy)).start();
      },
      onPanResponderTerminate: () => fjaer(drag, 0).start(),
    }),
  ).current;

  const run = (a: MenuAction) => {
    if (a.keepOpen) return void setTimeout(a.onPress, 0);
    ventende.current = a.onPress;
    close();
    // Sikring: blir animasjonen avbrutt, kjøres handlingen likevel.
    setTimeout(() => { const neste = ventende.current; if (neste === a.onPress) { ventende.current = null; neste(); } }, 400);
  };

  const gruppe = Platform.OS === 'android' && shown?.gruppert;
  const translateY = Animated.add(slide.interpolate({ inputRange: [0, 1], outputRange: [height, 0] }), drag);

  // iPhone og iPad: Apple Music-menyen — et flytende glasskort med de viktigste valgene som ikoner øverst
  // og resten som rader med skillelinjer, som spretter fram i stedet for å gli opp.
  // Sangmenyer (med store fliser) vises som et ark nederst, som i YouTube Music. Andre menyer: lite glasskort ved trykket.
  if (Platform.OS === 'ios' && !shown?.quick?.length && !shown?.gruppert) {
    const glassvalg = shown?.glassvalg;
    const tops: MenuAction[] = [
      ...(shown?.headerAction ? [{ text: shown.headerAction.active ? 'Favoritt' : 'Favoritt', icon: shown.headerAction.icon, active: shown.headerAction.active, onPress: shown.headerAction.onPress }] : []),
      ...(shown?.quick ?? []),
    ].slice(0, 4);
    // Plassering: ved trykket (under eller over, holdt innenfor skjermen), ellers midt på.
    const W = Math.min(320, width - 24);
    const a = shown?.anchor;
    let pos: { left: number; top: number; origin: string } | null = null;
    if (a && cardH) {
      const left = Math.max(12, Math.min(width - W - 12, a.x > width / 2 ? a.x - W + 28 : a.x - 28));
      const room = height - insets.bottom - 12;
      const below = a.y + 14 + cardH <= room;
      const top = below ? a.y + 14 : Math.max(insets.top + 12, Math.min(a.y - 14 - cardH, room - cardH));
      pos = { left, top, origin: `${Math.round(a.x - left)}px ${below ? 0 : Math.round(cardH)}px` };
    }
    const ready = !a || Boolean(pos);
    return (
      <Modal visible={Boolean(shown)} transparent animationType="none" onRequestClose={close} onShow={() => setVist(true)}>
        <Animated.View style={[StyleSheet.absoluteFill, { opacity: slide }]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityLabel="Lukk meny">
            <BlurView intensity={18} tint={colors.lys ? 'light' : 'dark'} style={StyleSheet.absoluteFill} />
          </Pressable>
        </Animated.View>
        <View style={[menyStil.wrap, { justifyContent: 'center', paddingBottom: insets.bottom }]} pointerEvents="box-none">
          <Animated.View
            onLayout={(e) => { const h = e.nativeEvent.layout.height; if (Math.abs(h - cardH) > 1) setCardH(h); }}
            style={[
              { opacity: ready ? slide : 0, transform: reduceMotion() ? [] : [{ scale: slide.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] }) }] },
              pos ? { position: 'absolute', left: pos.left, top: pos.top, transformOrigin: pos.origin } : a ? { position: 'absolute', left: 0, top: 0 } : null,
            ]}
          >
            <Glass radius={30} tint={colors.surface + (glassvalg ? '66' : 'ED')} style={[menyStil.card, { width: W, maxHeight: height - insets.top - insets.bottom - 60 }]}>
              {!glassvalg && <BlurView pointerEvents="none" intensity={80} tint={colors.lys ? 'light' : 'dark'} style={[StyleSheet.absoluteFill, { backgroundColor: colors.surface2 + '9E' }]} />}
              {shown?.title ? (
                <View style={menyStil.cardHead}>
                  {shown.coverId !== undefined ? <Cover coverId={shown.coverId} seed={shown.seed ?? shown.title} size={40} rounded={6} /> : null}
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <T weight="bold" size={15} numberOfLines={1}>{shown.title}</T>
                    {shown.subtitle ? <T size={12} color={`rgba(${colors.blekk},0.6)`} numberOfLines={shown.coverId !== undefined ? 1 : 5}>{shown.subtitle}</T> : null}
                  </View>
                </View>
              ) : null}
              {tops.length ? (
                <View style={[menyStil.topRow, menyStil.sep]}>
                  {tops.map((a) => (
                    <Pressable key={a.text} onPress={() => run(a)} style={({ pressed }) => [menyStil.topBtn, pressed && { opacity: 0.5 }]} accessibilityRole="button" accessibilityLabel={a.text}>
                      {a.icon ? <Icon name={a.icon} size={24} color={a.active ? colors.accent : colors.text} strokeWidth={2.2} /> : null}
                      <T size={13} weight="semibold" numberOfLines={1} color={a.active ? colors.accent : colors.text}>{a.text}</T>
                    </Pressable>
                  ))}
                </View>
              ) : null}
              <ScrollView bounces={false} showsVerticalScrollIndicator={false} style={{ flexGrow: 0 }}
                contentContainerStyle={glassvalg ? { paddingHorizontal: 7, paddingBottom: 7 } : undefined}>
                {shown?.actions.map((a, i) => (
                  <Pressable key={a.text} onPress={() => run(a)} accessibilityState={glassvalg ? { selected: !!a.active } : undefined}
                    style={({ pressed }) => [menyStil.cardItem, !glassvalg && i > 0 && menyStil.sep,
                      glassvalg && menyStil.valgrad, glassvalg && a.active && { backgroundColor: colors.accent + '18' }, pressed && { backgroundColor: `rgba(${colors.blekk},0.08)` }]} accessibilityRole="button">
                    {a.icon ? <View style={{ width: 28, alignItems: 'center' }}><Icon name={a.icon} size={21} color={a.destructive ? (gruppe ? colors.onDangerSurface : colors.danger) : a.active ? colors.accent : colors.text} /></View> : null}
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <T size={glassvalg ? 16 : 17} color={a.destructive ? (gruppe ? colors.onDangerSurface : colors.danger) : a.active ? colors.accent : colors.text} numberOfLines={glassvalg ? 2 : 1}>{a.text}</T>
                      {a.detail ? <T size={12} color={`rgba(${colors.blekk},0.55)`} numberOfLines={1}>{a.detail}</T> : null}
                    </View>
                    {glassvalg && a.active ? <Icon name="check" size={18} strokeWidth={2.5} color={colors.accent} /> : null}
                    {a.keepOpen ? <Icon name="chevronRight" size={16} color={`rgba(${colors.blekk},0.6)`} /> : null}
                  </Pressable>
                ))}
              </ScrollView>
            </Glass>
          </Animated.View>
        </View>
      </Modal>
    );
  }

  return (
    <Modal visible={Boolean(shown)} transparent animationType="none" onRequestClose={close} onShow={() => setVist(true)}>
      <Animated.View style={[StyleSheet.absoluteFill, menyStil.backdrop, { opacity: slide }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityLabel="Lukk meny" />
      </Animated.View>
      <View style={menyStil.wrap} pointerEvents="box-none">
        <Animated.View
          style={[
            menyStil.sheet,
            { paddingBottom: 10 + insets.bottom, maxHeight: height - insets.top - 40 },
            reduceMotion() ? { opacity: slide, transform: [{ translateY: drag }] } : { transform: [{ translateY }] },
            FLOAT && flytendeArk(insets.bottom),
          ]}
        >
          {FLOAT ? <BlurView pointerEvents="none" intensity={90} tint={colors.lys ? 'light' : 'dark'} style={[StyleSheet.absoluteFill, { backgroundColor: colors.surface + 'ED' }]} /> : null}
          <View {...pan.panHandlers}>
            <View style={menyStil.grab} />
            {shown?.title ? (
              <View style={menyStil.head}>
                {shown.coverId !== undefined ? <Cover coverId={shown.coverId} seed={shown.seed ?? shown.title} size={52} rounded={8} /> : null}
                <View style={{ flex: 1, minWidth: 0 }}>
                  <T weight="extrabold" size={17} numberOfLines={1}>{shown.title}</T>
                  {shown.subtitle ? <T size={13} color={colors.textDim} numberOfLines={shown.coverId !== undefined ? 2 : 5}>{shown.subtitle}</T> : null}
                </View>
                {shown.headerAction ? (
                  <Pressable onPress={shown.headerAction.onPress} hitSlop={8} style={menyStil.headBtn} accessibilityRole="button" accessibilityLabel={shown.headerAction.label}>
                    <Icon name={shown.headerAction.icon} size={22} color={shown.headerAction.active ? colors.accent : colors.text} strokeWidth={2.2} />
                  </Pressable>
                ) : null}
                <Pressable onPress={close} hitSlop={8} style={menyStil.headBtn} accessibilityRole="button" accessibilityLabel="Lukk">
                  <Icon name="close" size={20} color={colors.textDim} />
                </Pressable>
              </View>
            ) : null}
          </View>
          <ScrollView bounces={false} showsVerticalScrollIndicator={false}>
            {shown?.quick?.length ? (
              <View style={[menyStil.quick, gruppe && { gap: 4 }]}>
                {shown.quick.map((a, i) => (
                  <Pressable key={a.text} onPress={() => run(a)} style={({ pressed }) => [{ flex: 1, alignItems: 'center', gap: 8 }, pressed && { opacity: 0.6 }]} accessibilityRole="button" accessibilityLabel={a.text}>
                    <View style={gruppe ? [menyStil.tile, { backgroundColor: colors.dangerSurface,
                      borderTopLeftRadius: i === 0 ? 30 : 6, borderBottomLeftRadius: i === 0 ? 30 : 6,
                      borderTopRightRadius: i === shown.quick!.length - 1 ? 30 : 6, borderBottomRightRadius: i === shown.quick!.length - 1 ? 30 : 6 }] :
                      Platform.OS === 'android' && shown.quickStyle !== 'tiles' ? menyStil.snarvei : menyStil.tile}>{a.icon ? <Icon name={a.icon} size={26} color={a.active ? colors.accent : gruppe ? colors.onDangerSurface : colors.text} /> : null}</View>
                    <T size={14} weight="bold" numberOfLines={2} style={{ textAlign: 'center' }}>{a.text}</T>
                  </Pressable>
                ))}
              </View>
            ) : null}
            {shown?.actions.map((a, i) => (
              <Pressable key={i + a.text} accessibilityRole="button" style={({ pressed }) => [menyStil.item, gruppe && {
                marginHorizontal: 16, marginTop: 3, backgroundColor: a.destructive ? colors.dangerSurface : colors.surface3,
                borderTopLeftRadius: i === 0 ? 22 : 5, borderTopRightRadius: i === 0 ? 22 : 5,
                borderBottomLeftRadius: i === shown.actions.length - 1 ? 22 : 5, borderBottomRightRadius: i === shown.actions.length - 1 ? 22 : 5,
              }, pressed && { backgroundColor: `rgba(${colors.blekk},0.05)` }]} onPress={() => run(a)}>
                {a.icon ? (
                  <View style={menyStil.itemIcon}><Icon name={a.icon} size={22} color={a.destructive ? (gruppe ? colors.onDangerSurface : colors.danger) : a.active ? colors.accent : colors.text} /></View>
                ) : null}
                <View style={{ flex: 1, minWidth: 0 }}>
                  <T size={16} weight="semibold" color={a.destructive ? (gruppe ? colors.onDangerSurface : colors.danger) : a.active ? colors.accent : colors.text}>{a.text}</T>
                  {a.detail ? <T size={13} color={colors.textDim} numberOfLines={1}>{a.detail}</T> : null}
                </View>
              </Pressable>
            ))}
          </ScrollView>
        </Animated.View>
      </View>
    </Modal>
  );
}

const FLOAT = Platform.OS === 'ios';

/** iPhone og iPad: flytende, frostet ark med runde hjørner hele veien rundt. Brukes også av «Velg spilleliste» (ValgArk). */
export const flytendeArk = (bunn: number) => ({
  width: 'auto', alignSelf: 'stretch', marginHorizontal: 8, marginBottom: Math.max(8, bunn - 18), paddingBottom: 14,
  borderRadius: 34, overflow: 'hidden', backgroundColor: 'transparent',
} as const);


/** Sangmenyens stiler, delt med ark som skal se helt like ut. */
export const useMenyStil = lagStil(colors => StyleSheet.create({
  backdrop: { backgroundColor: 'rgba(0,0,0,.55)' },
  card: { width: 320, borderWidth: StyleSheet.hairlineWidth, borderColor: `rgba(${colors.blekk},0.16)`, overflow: 'hidden' },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 18, paddingTop: 16, paddingBottom: 12 },
  topRow: { flexDirection: 'row', justifyContent: 'space-around', paddingVertical: 14, paddingHorizontal: 8 },
  topBtn: { flex: 1, alignItems: 'center', gap: 6 },
  sep: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: `rgba(${colors.blekk},0.16)` },
  valgrad: { minHeight: 46, paddingHorizontal: 12, borderRadius: 22, gap: 10 },
  cardItem: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 52, paddingHorizontal: 20, paddingVertical: 8 },
  wrap: { flex: 1, justifyContent: 'flex-end', alignItems: 'center' },
  sheet: {
    width: '100%', maxWidth: 520, backgroundColor: colors.surface2, borderTopLeftRadius: 28, borderTopRightRadius: 28,
    borderWidth: StyleSheet.hairlineWidth, borderColor: `rgba(${colors.blekk},0.08)`,
    shadowColor: '#000', shadowOpacity: 0.5, shadowRadius: 30, shadowOffset: { width: 0, height: -6 },
  },
  grab: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: `rgba(${colors.blekk},0.25)`, marginTop: 8, marginBottom: 6 },
  head: {
    flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 18, paddingTop: 6, paddingBottom: 14,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: `rgba(${colors.blekk},0.1)`,
  },
  headBtn: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: `rgba(${colors.blekk},0.07)` },
  quick: { flexDirection: 'row', gap: 14, paddingHorizontal: 18, paddingTop: 16, paddingBottom: 12 },
  snarvei: { width: 56, height: 56, borderRadius: 28, backgroundColor: colors.surface3, alignItems: 'center', justifyContent: 'center' },
  tile: { alignSelf: 'stretch', height: 64, borderRadius: 16, backgroundColor: `rgba(${colors.blekk},0.09)`, alignItems: 'center', justifyContent: 'center' },
  item: { flexDirection: 'row', alignItems: 'center', gap: 20, minHeight: 56, paddingHorizontal: 22, paddingVertical: 8 },
  itemIcon: { width: 26, alignItems: 'center' },
}));

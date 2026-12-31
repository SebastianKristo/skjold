import { MenuBadge, menuColor } from './MenuBadge';
import { dragStart, gestureTick } from '../haptikk';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, Modal, PanResponder, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { FJAER, KURVE_INN, KURVE_UT, NATIVE, reduserBevegelse, SKALA_FRA, VARIGHET } from '../bevegelse';
import { Pressable } from './Trykk';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { createStore, useStore } from '../store';
import { currentScheme, material, colors, radius, themed, WIDE } from '../theme';
import { Icon, type IconName } from './Icon';
import { T } from './ui';

// Ark som glir opp nederst på telefonen (midt på skjermen på iPad og web). Brukes av «+», ⋮ og flervalg.

type Req = { id: number; render: (close: () => void) => ReactNode; onClose?: () => void };
let sequence = 0;
const store = createStore<Req | null>(null);

/** Åpne et ark. `render` får `close` og tegner innholdet. */
export function openSheet(render: (close: () => void) => ReactNode, onClose?: () => void) {
  const old = store.get();
  store.set({ id: ++sequence, render, onClose });
  old?.onClose?.();
}
export function closeSheet() {
  const r = store.get();
  store.set(null);
  r?.onClose?.();
}

export function SheetHost() {
  const req = useStore(store);
  const s = S();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const wide = width >= WIDE;
  const wideRef = useRef(wide);
  wideRef.current = wide;
  // y: 1 = ute (under skjermen / usynlig), 0 = inne. dra: hvor langt fingeren har dratt arket ned (pt).
  const y = useRef(new Animated.Value(1)).current;
  const dra = useRef(new Animated.Value(0)).current;
  const hoyde = useRef(420);
  const [malt, setMalt] = useState(420);
  const lukker = useRef(false);
  const rullet = useRef(0);
  useEffect(() => {
    if (!req) return;
    lukker.current = false;
    rullet.current = 0;
    y.setValue(1);
    dra.setValue(0);
    // Telefon: glir opp (340 ms). iPad og web: vokser fra 0,96 og toner inn (220 ms).
    Animated.timing(y, { toValue: 0, duration: wide ? VARIGHET.middels : VARIGHET.lang, easing: KURVE_INN, useNativeDriver: NATIVE }).start();
  }, [req?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Brukeren lukker (bakgrunnen, dra ned, tilbake): arket glir ut først. Handlinger i arket lukker med `close` med en
  // gang, så neste skjerm eller velger kan komme opp uten å vente på at arket er borte.
  const glUt = (fart = 0) => {
    if (!req || lukker.current) return;
    const finish = ({ finished }: { finished: boolean }) => {
      if (finished && store.get() === req) closeSheet();
    };
    lukker.current = true;
    if (wideRef.current || reduserBevegelse()) {
      Animated.timing(y, { toValue: 1, duration: VARIGHET.middelsUt, easing: KURVE_UT, useNativeDriver: NATIVE }).start(finish);
      return;
    }
    // Med farten fra fingeren: et kast går fortere ut.
    const igjen = Math.max(0, hoyde.current + 40);
    const ms = fart > 0 ? Math.max(140, Math.min(VARIGHET.langUt, igjen / fart)) : VARIGHET.langUt;
    Animated.timing(y, { toValue: 1, duration: ms, easing: fart > 0 ? KURVE_INN : KURVE_UT, useNativeDriver: NATIVE }).start(finish);
  };
  const glUtRef = useRef(glUt);
  glUtRef.current = glUt;

  // Dra ned for å lukke (telefon): følger fingeren, lukker over 25 % av høyden (høyst 140 pt) eller ved et kast,
  // og fjærer tilbake med farten fra fingeren ellers.
  const passert = useRef(false);
  const terskel = () => Math.min(140, hoyde.current * 0.25);
  const pan = useRef(PanResponder.create({
    // Bare når innholdet står øverst, så du kan rulle tilbake opp i lange ark.
    onMoveShouldSetPanResponderCapture: (_, g) => !wideRef.current && rullet.current <= 0 && g.dy > 8 && Math.abs(g.dy) > Math.abs(g.dx) * 1.3,
    onPanResponderGrant: () => { passert.current = false; dragStart(); },
    onPanResponderMove: (_, g) => {
      dra.setValue(Math.max(0, g.dy));
      if (!passert.current && g.dy > terskel()) {
        passert.current = true;
        gestureTick();
      }
    },
    onPanResponderRelease: (_, g) => {
      if (g.dy > terskel() || (g.vy > 0.75 && g.dy > 24)) glUtRef.current(g.vy);
      else Animated.spring(dra, { toValue: 0, velocity: g.vy, ...FJAER, useNativeDriver: NATIVE }).start();
    },
    onPanResponderTerminate: () => Animated.spring(dra, { toValue: 0, ...FJAER, useNativeDriver: NATIVE }).start(),
  })).current;

  if (!req) return null;
  const close = () => { if (store.get() === req) closeSheet(); };
  const kort = reduserBevegelse();
  const translateY = kort || wide ? 0 : Animated.add(y.interpolate({ inputRange: [0, 1], outputRange: [0, malt + 40] }), dra);
  const scale = kort || !wide ? 1 : y.interpolate({ inputRange: [0, 1], outputRange: [1, SKALA_FRA] });
  const opacity = kort || wide ? y.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }) : 1;
  const slor = Animated.multiply(y.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }), dra.interpolate({ inputRange: [0, 400], outputRange: [1, 0.35], extrapolate: 'clamp' }));
  return (
    <Modal transparent visible animationType={kort ? 'none' : 'fade'} onRequestClose={() => glUt()} supportedOrientations={['portrait', 'landscape']} statusBarTranslucent>
      <View style={[s.backdrop, wide && { justifyContent: 'center', alignItems: 'center', padding: 24 }]}>
        <Animated.View style={[StyleSheet.absoluteFill, s.slor, { opacity: slor }]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => glUt()} trykk={false} haptikk={false} accessibilityLabel="Lukk" />
        </Animated.View>
        <Animated.View
          {...pan.panHandlers}
          onLayout={(e) => { const h = e.nativeEvent.layout.height; hoyde.current = h; setMalt((m) => (Math.abs(m - h) < 1 ? m : h)); }}
          style={[s.sheet, wide ? s.sheetWide : { paddingBottom: Math.max(insets.bottom, 14) }, { maxHeight: height * (wide ? 0.86 : 0.88), transform: [{ translateY }, { scale }], opacity }]}
          accessibilityViewIsModal
        >
          {!wide ? <View style={s.handle} /> : null}
          <ScrollView key={req.id} automaticallyAdjustKeyboardInsets bounces={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 6 }} scrollEventThrottle={32} onScroll={(e) => { rullet.current = e.nativeEvent.contentOffset.y; }}>
            {req.render(close)}
          </ScrollView>
        </Animated.View>
      </View>
    </Modal>
  );
}

/** Tittellinje i et ark: ikon/bilde, tittel, undertittel og lukk. */
export function SheetHead({ left, title, subtitle, onClose }: { left?: ReactNode; title: string; subtitle?: string; onClose: () => void }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 18, paddingTop: 6, paddingBottom: 12 }}>
      {left}
      <View style={{ flex: 1, minWidth: 0 }}>
        <T size={18} weight="semibold" numberOfLines={2}>{title}</T>
        {subtitle ? <T size={12.5} color={colors.dim} numberOfLines={2} style={{ marginTop: 2 }}>{subtitle}</T> : null}
      </View>
      <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button" accessibilityLabel="Lukk" style={{ width: material ? 48 : 44, height: material ? 48 : 44, borderRadius: 24, backgroundColor: colors.card3, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name="close" size={17} color={colors.dim} />
      </Pressable>
    </View>
  );
}

/** Rund knapp med tekst under (hurtigknappene i arkene og på Hjem). */
export function RoundAction({ icon, label, onPress, color = colors.accent, active, size = 54, disabled }: { icon: IconName; label: string; onPress: () => void; color?: string; active?: boolean; size?: number; disabled?: boolean }) {
  const tone = currentScheme() === 'light' ? menuColor(icon) : color;
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={label}
      accessibilityState={{ disabled, selected: active }} style={p => ({
        flex: 1, minWidth: 66, alignItems: 'center', justifyContent: 'center', gap: 7, paddingVertical: 12,
        paddingHorizontal: 3, borderRadius: radius.lg, backgroundColor: active ? colors.accentSoft : colors.card2,
        opacity: disabled ? 0.48 : p.pressed ? 0.7 : 1,
      })}>
      <Icon name={icon} size={Math.min(size * 0.4, 24)} color={tone} fill={active && icon === 'starFilled' ? tone : undefined} />
      <T size={12} weight="medium" style={{ textAlign: 'center' }}>{label}</T>
    </Pressable>
  );
}

export function SheetGroup({ children }: { children: ReactNode }) {
  return <View style={{ marginHorizontal: 16, marginBottom: 12, borderRadius: radius.lg, overflow: 'hidden', backgroundColor: colors.card2 }}>{children}</View>;
}

/** Linje i et ark: ikon, tekst og evt. noe til høyre. */
export function SheetRow({ icon, title, subtitle, onPress, danger, right, color }: { icon: IconName; title: string; subtitle?: string; onPress?: () => void; danger?: boolean; right?: ReactNode; color?: string }) {
  return (
    <Pressable onPress={onPress} disabled={!onPress} accessibilityRole="button" accessibilityLabel={title} style={(p) => [{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, minHeight: 54, paddingVertical: 9, backgroundColor: danger ? colors.dangerSoft : undefined }, ((p as { hovered?: boolean }).hovered || p.pressed) && { backgroundColor: colors.card3 }]}>
      <MenuBadge icon={icon} color={color} danger={danger} size={32} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <T size={15} weight="medium" color={danger ? colors.danger : colors.text}>{title}</T>
        {subtitle ? <T size={12} color={colors.dim}>{subtitle}</T> : null}
      </View>
      {right}
    </Pressable>
  );
}

export function SheetLabel({ children }: { children: string }) {
  return <T size={14} weight="semibold" color={colors.text} style={{ letterSpacing: -0.25, paddingHorizontal: 18, marginTop: 14, marginBottom: 8 }}>{children}</T>;
}

const S = themed(() => StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end' },
  slor: { backgroundColor: colors.overlay },
  sheet: { backgroundColor: colors.card, borderTopLeftRadius: radius.xxl, borderTopRightRadius: radius.xxl, borderWidth: 1, borderColor: colors.line, borderBottomWidth: 0, paddingTop: 8, overflow: 'hidden' },
  sheetWide: { width: '100%', maxWidth: 520, borderRadius: radius.xxl, borderBottomWidth: 1, paddingVertical: 12 },
  handle: { alignSelf: 'center', width: material ? 32 : 40, height: material ? 4 : 5, borderRadius: 3, backgroundColor: colors.lineStrong, marginBottom: 10 },
}));

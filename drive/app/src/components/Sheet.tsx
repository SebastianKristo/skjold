import { useEffect, useRef, type ReactNode } from 'react';
import { Animated, Easing, Modal, Platform, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Pressable } from './Trykk';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { createStore, useStore } from '../store';
import { colors, radius, themed, WIDE } from '../theme';
import { Icon, type IconName } from './Icon';
import { T } from './ui';

// Ark som glir opp nederst på telefonen (midt på skjermen på iPad og web). Brukes av «+», ⋮ og flervalg.

type Req = { id: number; render: (close: () => void) => ReactNode; onClose?: () => void };
const store = createStore<Req | null>(null);

/** Åpne et ark. `render` får `close` og tegner innholdet. */
export function openSheet(render: (close: () => void) => ReactNode, onClose?: () => void) {
  store.set({ id: Date.now(), render, onClose });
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
  const y = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (!req) return;
    y.setValue(1);
    Animated.timing(y, { toValue: 0, duration: 240, easing: Easing.out(Easing.cubic), useNativeDriver: Platform.OS !== 'web' }).start();
  }, [req?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!req) return null;
  const close = () => closeSheet();
  const translateY = y.interpolate({ inputRange: [0, 1], outputRange: [0, wide ? 24 : 420] });
  return (
    <Modal transparent visible animationType="fade" onRequestClose={close} supportedOrientations={['portrait', 'landscape']} statusBarTranslucent>
      <View style={[s.backdrop, wide && { justifyContent: 'center', alignItems: 'center', padding: 24 }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityLabel="Lukk" />
        <Animated.View
          style={[s.sheet, wide ? s.sheetWide : { paddingBottom: Math.max(insets.bottom, 14) }, { maxHeight: height * (wide ? 0.86 : 0.88), transform: [{ translateY }], opacity: wide ? y.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }) : 1 }]}
          accessibilityViewIsModal
        >
          {!wide ? <View style={s.handle} /> : null}
          <ScrollView bounces={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 6 }}>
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
        <T size={17} weight="semibold" numberOfLines={2}>{title}</T>
        {subtitle ? <T size={12.5} color={colors.dim} numberOfLines={1} style={{ marginTop: 2 }}>{subtitle}</T> : null}
      </View>
      <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button" accessibilityLabel="Lukk" style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: colors.card3, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name="close" size={17} color={colors.dim} />
      </Pressable>
    </View>
  );
}

/** Rund knapp med tekst under (hurtigknappene i arkene og på Hjem). */
export function RoundAction({ icon, label, onPress, color = colors.accent, active, size = 54, disabled }: { icon: IconName; label: string; onPress: () => void; color?: string; active?: boolean; size?: number; disabled?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={label} style={(p) => [{ alignItems: 'center', gap: 7, width: size + 22, opacity: disabled ? 0.4 : 1 }, p.pressed && { opacity: 0.7, transform: [{ scale: 0.96 }] }]}>
      <View style={{ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: active ? color : `${color}26`, borderWidth: 1, borderColor: `${color}40` }}>
        <Icon name={icon} size={size * 0.42} color={active ? '#ffffff' : color} strokeWidth={2} fill={active && icon === 'starFilled' ? '#ffffff' : undefined} />
      </View>
      <T size={11.5} weight="medium" color={colors.text} numberOfLines={2} style={{ textAlign: 'center' }}>{label}</T>
    </Pressable>
  );
}

/** Linje i et ark: ikon, tekst og evt. noe til høyre. */
export function SheetRow({ icon, title, subtitle, onPress, danger, right, color }: { icon: IconName; title: string; subtitle?: string; onPress?: () => void; danger?: boolean; right?: ReactNode; color?: string }) {
  return (
    <Pressable onPress={onPress} disabled={!onPress} accessibilityRole="button" accessibilityLabel={title} style={(p) => [{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 18, minHeight: 52, paddingVertical: 8 }, ((p as { hovered?: boolean }).hovered || p.pressed) && { backgroundColor: colors.card2 }]}>
      <Icon name={icon} size={21} color={danger ? colors.danger : color ?? colors.dim} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <T size={15} weight="medium" color={danger ? colors.danger : colors.text} numberOfLines={1}>{title}</T>
        {subtitle ? <T size={12} color={colors.dim} numberOfLines={1}>{subtitle}</T> : null}
      </View>
      {right}
    </Pressable>
  );
}

export function SheetLabel({ children }: { children: string }) {
  return <T size={11} mono color={colors.dim} style={{ letterSpacing: 1.4, paddingHorizontal: 18, marginTop: 14, marginBottom: 8 }}>{children.toUpperCase()}</T>;
}

const S = themed(() => StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: colors.overlay, justifyContent: 'flex-end' },
  sheet: { backgroundColor: colors.card, borderTopLeftRadius: radius.xxl, borderTopRightRadius: radius.xxl, borderWidth: 1, borderColor: colors.line, borderBottomWidth: 0, paddingTop: 8, overflow: 'hidden' },
  sheetWide: { width: '100%', maxWidth: 480, borderRadius: radius.xxl, borderBottomWidth: 1, paddingVertical: 12 },
  handle: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: colors.lineStrong, marginBottom: 10 },
}));

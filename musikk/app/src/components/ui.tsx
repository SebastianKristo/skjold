import { lagStil, useFarger } from '../tema';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { select, tap } from '../haptics';
import { Platform, ActivityIndicator, Animated, StyleSheet, Text, View, type PressableProps, type StyleProp, type TextProps, type ViewStyle } from 'react-native';
import { Pressable } from './Trykk';
import { Image } from 'expo-image';
import { SvgXml } from 'react-native-svg';
import { api } from '../api';
import { offline } from '../offline';
import { logoSvg } from '../logos';
import { Glass, LIQUID_GLASS } from './Glass';
import { fonts, placeholderColor, radius, sourceColor } from '../theme';
import { Icon, type IconName } from './Icon';
import { varmtOmslag } from '../omslagslast';
import { DUR, inn, reduceMotion } from '../motion';

export function T({ style, weight = 'regular', size = 15, color: valgtFarge, ...rest }: TextProps & { weight?: keyof typeof fonts; size?: number; color?: string }) {
  const colors = useFarger();
  const color = valgtFarge === undefined ? colors.text : valgtFarge;
  return <Text {...rest} style={[{ fontFamily: fonts[weight], fontSize: size, color }, style]} />;
}

// Én observatør for alle rader, med litt plass til rask rulling.
const vindu = new WeakMap<Element, (synlig: boolean) => void>();
let observatør: IntersectionObserver | undefined;

export function Cover({ spiller = false, coverId, seed, size, rounded = radius.sm, style, priority }: { spiller?: boolean; priority?: 'high' | 'normal' | 'low'; coverId?: string | null; seed?: string; size: number; rounded?: number; style?: StyleProp<ViewStyle> }) {
  // Feiler bildet via serveren (f.eks. eldre server uten bildemellomlager), prøv nettadressen direkte.
  const [failedUri, setFailedUri] = useState<string>();
  const proxied = offline.localCover(coverId) ?? api.coverUrl(coverId, size > 200 ? 600 : 300);
  const uri = proxied && failedUri === proxied && coverId && /^https?:\/\//.test(coverId) ? coverId : proxied;
  const small = size > 200 && coverId && !offline.localCover(coverId) ? api.coverUrl(coverId,300) : undefined;
  const cacheKey = uri ? api.imageKey(uri) : undefined;
  const ramme = useRef<React.ComponentRef<typeof View>>(null);
  const [nær, settNær] = useState(() =>
    spiller || priority === 'high' || Platform.OS !== 'web' || typeof IntersectionObserver === 'undefined');
  useEffect(() => {
    if (Platform.OS !== 'web' || spiller || !ramme.current || typeof IntersectionObserver === 'undefined') return;
    const node = ramme.current as unknown as Element;
    const vakt = observatør ??= new IntersectionObserver(rader => {
      for (const rad of rader) vindu.get(rad.target)?.(rad.isIntersecting);
    }, { rootMargin: '480px' });
    vindu.set(node, settNær);
    vakt.observe(node);
    return () => { vakt.unobserve(node); vindu.delete(node); };
  }, [spiller]);
  const kilde = uri && (spiller || nær) ? varmtOmslag(uri) ?? { uri, cacheKey } : null;
  return (
    <View ref={ramme} style={[{ width: size, height: size, borderRadius: rounded, backgroundColor: placeholderColor(seed ?? coverId ?? ''), overflow: 'hidden' }, style]}>
      {/* cacheKey uten server og nøkkel: samme omslag hjemme og ute, og etter ny innlogging, hentes ikke på nytt. */}
      {kilde && small && small !== uri ? <Image source={{uri:small,cacheKey:api.imageKey(small)}} recyclingKey={api.imageKey(small)} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="memory-disk" /> : null}
      {kilde ? <Image priority={priority} source={kilde} style={{ width: '100%', height: '100%' }} contentFit="cover" transition={spiller && !reduceMotion() ? DUR.middels : 0} recyclingKey={spiller ? undefined : cacheKey} cachePolicy={spiller || priority === 'high' ? 'memory-disk' : 'disk'} onError={() => { if (uri === proxied) setFailedUri(uri); }} /> : null}
    </View>
  );
}

export function Logo({ id, size }: { id: string; size: number }) {
  return <SvgXml xml={logoSvg(id)} width={size} height={size} />;
}

// Runde Android-knapper er for kontroller som flyter over omslag eller fargefelt.
export function Toppknapp({ icon, label, onPress, glass, overBilde, size, color }: {
  icon: IconName; label: string; onPress: () => void; glass?: boolean; overBilde?: boolean; size?: number; color?: string;
}) {
  const styles = useStiler();
  const colors = useFarger();
  if (Platform.OS === 'web' && overBilde && (icon === 'back' || icon === 'share')) {
    return (
      <Pressable accessibilityRole="button" accessibilityLabel={label} hitSlop={4} onPress={() => { tap(); onPress(); }}
        style={({ pressed, ...state }) => ({
          height: 36, paddingHorizontal: 14, borderRadius: 18, gap: 7, flexDirection: 'row',
          alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'rgba(255,255,255,0.28)',
          backgroundColor: pressed ? '#101012' : (state as { hovered?: boolean }).hovered ? '#343438' : 'rgba(20,20,23,0.84)',
        })}>
        <Icon name={icon === 'back' ? 'tilbakePil' : icon} color="#FFFFFF" size={17} strokeWidth={2} />
        <T weight="semibold" size={13} color="#FFFFFF">{label}</T>
      </Pressable>
    );
  }
  if (Platform.OS !== 'android') {
    const knapp = <IconButton icon={icon} label={label} size={size} color={color} onPress={onPress} />;
    return glass ? <Glass interactive radius={22} style={{ width: 44, height: 44 }}>{knapp}</Glass> : knapp;
  }
  if (icon === 'plus' && !overBilde) return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={() => { tap(); onPress(); }}
      style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 17, backgroundColor: colors.accent }}>
      <Icon name="plus" size={25} color={colors.lys ? colors.bgDeep : '#300e0a'} />
    </Pressable>
  );
  if (icon === 'back') return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={() => { tap(); onPress(); }}
      style={({ pressed }) => ({ width: 48, height: 48, alignItems: 'center', justifyContent: 'center',
        borderRadius: pressed ? 12 : 24, backgroundColor: pressed ? '#ffb4aa' : overBilde ? '#211918' : '#59332f',
        borderWidth: overBilde ? 1 : 0, borderColor: pressed ? '#ffb4aa' : '#ae918b' })}>
      {({ pressed }) => <Icon name="tilbakePil" size={24} strokeWidth={overBilde ? 2.5 : 2} color={pressed ? '#3b100c' : overBilde ? '#ffffff' : '#ffdad5'} />}
    </Pressable>
  );
  const symbol = icon;
  if (!overBilde) return <IconButton icon={symbol} label={label} size={size} color={color} onPress={onPress} />;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={() => { tap(); onPress(); }}
      style={styles.iconBtn} hitSlop={2}>
      {({ pressed }) => (
        <View style={[styles.toppSirkel, pressed && { backgroundColor: colors.surface3 }]}>
          <View style={icon === 'more' ? { transform: [{ rotate: '90deg' }] } : undefined}>
            <Icon name={symbol} size={22} strokeWidth={1.9} color={colors.text} />
          </View>
        </View>
      )}
    </Pressable>
  );
}

export function IconButton({ icon, onPress, label, size = 22, color: valgtFarge, style, active }: { icon: IconName; onPress?: () => void; label: string; size?: number; color?: string; style?: StyleProp<ViewStyle>; active?: boolean }) {
  const styles = useStiler();
  const colors = useFarger();
  const color = valgtFarge === undefined ? colors.text : valgtFarge;
  return (
    <Pressable onPress={onPress ? () => { tap(); onPress(); } : undefined} accessibilityRole="button" accessibilityLabel={label} hitSlop={6} style={({ pressed }) => [styles.iconBtn, active && { backgroundColor: colors.surface3 }, pressed && { opacity: 0.6 }, style]}>
      <Icon name={icon} size={size} color={color} />
    </Pressable>
  );
}

export function Chip({ label, active, onPress, stortTreff = false }: { label: string; active?: boolean; onPress?: () => void; stortTreff?: boolean }) {
  const styles = useStiler();
  const colors = useFarger();
  return (
    <Pressable onPress={onPress ? () => { select(); onPress(); } : undefined} style={stortTreff ? styles.treff : undefined} accessibilityRole="button" accessibilityState={{ selected: active }}>
      {active ? (
        <View style={[styles.chip, { backgroundColor: colors.text }]}>
          <T size={13} weight="semibold" color={colors.bg}>{label}</T>
        </View>
      ) : (
        <Glass radius={18} style={[styles.chip, { backgroundColor: 'transparent' }]}>
          <T size={13} weight="semibold" color={colors.text}>{label}</T>
        </Glass>
      )}
    </Pressable>
  );
}

export function Button({ title, onPress, variant = 'primary', icon, disabled, loading, style }: { title: string; onPress?: () => void; variant?: 'primary' | 'secondary' | 'ghost'; icon?: IconName; disabled?: boolean; loading?: boolean; style?: StyleProp<ViewStyle> }) {
  const styles = useStiler();
  const colors = useFarger();
  const bg = variant === 'primary' ? colors.accent : variant === 'secondary' ? colors.surface3 : 'transparent';
  const fg = variant === 'primary' ? colors.bgDeep : colors.text;
  if (LIQUID_GLASS && variant !== 'ghost') {
    // Glasset bestemmer høyden. Trefflaten følger glasset også for kompakte knapper.
    return (
      <Glass interactive radius={24} tint={variant === 'primary' ? colors.accent : undefined} style={[{ height: styles.button.height, opacity: disabled ? 0.5 : 1 }, style]}>
        <Pressable onPress={onPress} disabled={disabled || loading} accessibilityRole="button" accessibilityLabel={title} style={[styles.button, { height: '100%', backgroundColor: 'transparent' }]}>
          {loading ? <ActivityIndicator color={fg} /> : icon ? <Icon name={icon} size={18} color={fg} /> : null}
          <T weight="bold" size={14} color={fg} numberOfLines={1} style={{ flexShrink: 1 }}>{title}</T>
        </Pressable>
      </Glass>
    );
  }
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      accessibilityRole="button"
      style={({ pressed }) => [styles.button, { backgroundColor: bg, opacity: disabled ? 0.5 : pressed ? 0.8 : 1 }, variant === 'ghost' && { borderWidth: 1, borderColor: colors.line }, style]}
    >
      {loading ? <ActivityIndicator color={fg} /> : icon ? <Icon name={icon} size={18} color={fg} /> : null}
      <T weight="bold" size={14} color={fg} numberOfLines={1} style={{ flexShrink: 1 }}>{title}</T>
    </Pressable>
  );
}

export function SectionHeader({ title, kicker, action, onAction }: { title: string; kicker?: string; action?: string; onAction?: () => void }) {
  const styles = useStiler();
  const colors = useFarger();
  return (
    <View style={styles.sectionHeader}>
      <View style={{ flex: 1 }}>
        {kicker ? <T size={12} color={colors.textDim}>{kicker}</T> : null}
        <T size={20} weight="extrabold" style={{ letterSpacing: -0.4 }}>{title}</T>
      </View>
      {action ? (
        <Pressable onPress={onAction} accessibilityRole="button" style={styles.sectionAction}>
          <T size={13} weight="semibold">{action}</T>
        </Pressable>
      ) : null}
    </View>
  );
}

export function SourceBadge({ sourceId }: { sourceId: string }) {
  const styles = useStiler();
  const label = sourceId.replace(/\d+$/, '').toUpperCase();
  return (
    <View style={[styles.badge, { backgroundColor: sourceColor(sourceId) }]}>
      <T size={9} weight="bold" color="#fff">{label}</T>
    </View>
  );
}

/**
 * Lasteindikator der formen på innholdet ikke er kjent (sider med kjent form bruker skjeletter, se Bevegelse.tsx).
 * Vises først etter 200 ms og toner inn, så raske svar ikke gir et blink.
 */
export function Loading() {
  const styles = useStiler();
  const colors = useFarger();
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const t = setTimeout(() => inn(v, 1, DUR.middels).start(), 200);
    return () => clearTimeout(t);
  }, [v]);
  return (
    <View style={styles.center}>
      <Animated.View style={{ opacity: v }}>
        <ActivityIndicator color={colors.accent} />
      </Animated.View>
    </View>
  );
}

export function ErrorView({ message, onRetry }: { message: string; onRetry?: () => void }) {
  const styles = useStiler();
  const colors = useFarger();
  return (
    <View style={[styles.center, { gap: 12 }]}>
      <T color={colors.textDim} style={{ textAlign: 'center' }}>{message}</T>
      {onRetry ? <Button title="Prøv igjen" variant="secondary" onPress={onRetry} /> : null}
    </View>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  const styles = useStiler();
  return (
    <View style={[styles.center, { gap: 8, paddingVertical: 40 }]}>
      <T weight="bold" size={17}>{title}</T>
      {children}
    </View>
  );
}

export function Warnings({ warnings }: { warnings?: { sourceId: string; message: string }[] }) {
  const styles = useStiler();
  const colors = useFarger();
  if (!warnings?.length) return null;
  return (
    <View style={styles.warn}>
      {warnings.map((w) => (
        <T key={w.sourceId + w.message} size={12} color={colors.textDim}>
          <T size={12} weight="bold" color={colors.gold}>{w.sourceId}: </T>
          {w.message}
        </T>
      ))}
    </View>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const styles = useStiler();
  return <View style={[styles.card, style]}>{children}</View>;
}

/**
 * Pressable som ikke trykker når du egentlig scrollet: trykket teller bare hvis fingeren ble omtrent
 * der den startet (iOS/iPad startet ellers sanger du bare dro fingeren over).
 */
export function TapPressable({ onPress, onPressIn, ...rest }: PressableProps) {
  const start = useRef<{ x: number; y: number } | null>(null);
  return (
    <Pressable
      {...rest}
      onPressIn={(e) => { start.current = { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY }; onPressIn?.(e); }}
      onPress={onPress ? (e) => {
        const s0 = start.current;
        const moved = s0 && (Math.abs(e.nativeEvent.pageX - s0.x) > 10 || Math.abs(e.nativeEvent.pageY - s0.y) > 10);
        if (moved || Date.now() - lastScroll < 250) return;
        tap();
        onPress(e);
      } : undefined}
    />
  );
}

/** Når noe sist ble scrollet (settes av sidene). Trykk like etter et scroll er som regel ikke ment. */
let lastScroll = 0;
export const noteScroll = () => { lastScroll = Date.now(); };

export function Row({ children, onPress, style, ...rest }: PressableProps & { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const styles = useStiler();
  const colors = useFarger();
  return (
    <TapPressable {...rest} onPress={onPress} style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.surface2 }, style]}>
      {children}
    </TapPressable>
  );
}

export const useStiler = lagStil(colors => StyleSheet.create({
  toppSirkel: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.surface2, alignItems: 'center', justifyContent: 'center' },
  iconBtn: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  treff: { minHeight: 44, justifyContent: 'center' },
  chip: { height: 36, paddingHorizontal: 14, borderRadius: 18, backgroundColor: colors.surface3, alignItems: 'center', justifyContent: 'center' },
  button: { height: 46, paddingHorizontal: 18, borderRadius: 23, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  sectionHeader: { flexDirection: 'row', alignItems: 'flex-end', paddingHorizontal: 16, paddingTop: 24, paddingBottom: 12, gap: 12 },
  sectionAction: { height: 34, paddingHorizontal: 14, borderRadius: 17, borderWidth: 1, borderColor: colors.line, justifyContent: 'center' },
  badge: { borderRadius: 4, paddingHorizontal: 5, paddingVertical: 1, alignSelf: 'flex-start' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  warn: { marginHorizontal: 16, marginTop: 12, padding: 12, borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, gap: 4 },
  card: { backgroundColor: colors.surface2, borderRadius: radius.lg, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, minHeight: 60 },
}));

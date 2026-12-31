import { MenuBadge } from './MenuBadge';
import { toggleFeedback } from '../haptikk';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Animated, ScrollView, StyleSheet, Switch, Text, TextInput, View, type StyleProp, type TextInputProps, type TextProps, type TextStyle, type ViewStyle } from 'react-native';
import { Pressable } from './Trykk';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { material, colors, currentScheme, fonts, radius, themed } from '../theme';
import { Icon, type IconName } from './Icon';
import { useBottomInset, useSidebarLayout } from './layout';
import { useToppfelt, useToppfeltAktiv } from '../toppfelt';
import { KURVE_INN, LISTE, NATIVE, reduserBevegelse, VARIGHET } from '../bevegelse';

export function T({ style, weight = 'regular', size = 15, color = colors.text, mono, ...rest }: TextProps & { weight?: keyof typeof fonts; size?: number; color?: string; mono?: boolean }) {
  return <Text {...rest} style={[{ fontFamily: mono ? fonts.mono : fonts[weight], fontSize: size, color }, style]} />;
}

/** Liten overskrift i IBM Plex Mono med sperring, som i Skjold-designet. */
export function Kicker({ children, color = colors.dim, style }: { children: ReactNode; color?: string; style?: StyleProp<TextStyle> }) {
  return <Text style={[{ fontFamily: fonts.monoMedium, fontSize: 11, letterSpacing: 1.4, color, textTransform: 'uppercase' }, style]}>{children}</Text>;
}

export function IconButton({ icon, onPress, label, size = 22, color = colors.text, style, active, fill, disabled }: {
  icon: IconName; onPress?: () => void; label: string; size?: number; color?: string; style?: StyleProp<ViewStyle>; active?: boolean; fill?: string; disabled?: boolean;
}) {
  const s = S();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}
      style={(st) => [s.iconBtn, active && { backgroundColor: colors.card3 }, (st as { hovered?: boolean }).hovered && { backgroundColor: colors.card2 }, st.pressed && { opacity: 0.6 }, disabled && { opacity: 0.35 }, style]}
    >
      <Icon name={icon} size={size} color={color} fill={fill} />
    </Pressable>
  );
}

export function Button({ title, onPress, variant = 'primary', icon, disabled, loading, style, small }: {
  title: string; onPress?: () => void; variant?: 'primary' | 'pill' | 'secondary' | 'ghost' | 'danger'; icon?: IconName; disabled?: boolean; loading?: boolean; style?: StyleProp<ViewStyle>; small?: boolean;
}) {
  const s = S();
  const off = disabled && variant === 'primary';
  const bg = off ? colors.card3 : variant === 'primary' ? colors.accent : variant === 'pill' ? colors.pill : variant === 'secondary' ? colors.card3 : variant === 'danger' ? colors.dangerSoft : 'transparent';
  const fg = off ? colors.dim : variant === 'primary' ? colors.onAccent : variant === 'pill' ? colors.onPill : variant === 'danger' ? colors.danger : colors.text;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      accessibilityRole="button"
      accessibilityLabel={title}
      style={(st) => [
        s.button, small && s.buttonSmall, { backgroundColor: bg },
        variant === 'ghost' && { borderWidth: 1, borderColor: colors.lineStrong },
        (st as { hovered?: boolean }).hovered && { opacity: 0.88 },
        st.pressed && { opacity: 0.75 }, material && st.pressed && { borderRadius: 12 }, disabled && !off && { opacity: 0.4 }, style,
      ]}
    >
      {loading ? <ActivityIndicator color={fg} size="small" /> : icon ? <Icon name={icon} size={small ? 16 : 18} color={fg} /> : null}
      <T weight="semibold" size={small ? 13 : 14} color={fg}>{title}</T>
    </Pressable>
  );
}

export function Chip({ label, active, onPress, icon, onClear }: { label: string; active?: boolean; onPress?: () => void; icon?: IconName; onClear?: () => void }) {
  const s = S();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: active }} style={(st) => [s.chip, active && s.chipOn, (st as { hovered?: boolean }).hovered && !active && { borderColor: colors.lineStrong }]}>
      {icon ? <Icon name={icon} size={15} color={active ? colors.accent : colors.dim} /> : null}
      <T size={13} weight="medium" color={active ? colors.accentText : colors.text} numberOfLines={1}>{label}</T>
      {active && onClear ? (
        <Pressable onPress={onClear} hitSlop={8} accessibilityLabel={`Fjern ${label}`}><Icon name="close" size={14} color={colors.accent} /></Pressable>
      ) : icon ? <Icon name="chevronDown" size={14} color={active ? colors.accent : colors.dim} /> : null}
    </Pressable>
  );
}

export function Loading({ label }: { label?: string }) {
  const s = S();
  return (
    <View style={s.center}>
      <ActivityIndicator color={colors.accent} />
      {label ? <T size={13} color={colors.dim} style={{ marginTop: 10 }}>{label}</T> : null}
    </View>
  );
}

/**
 * Skjelettet mens en mappe lastes: grå rader (eller kort) i samme form som lista, med en rolig puls.
 * Står der lista kommer, så ingenting hopper når innholdet er klart. Med «Reduser bevegelse» står det stille.
 */
export function Skjelett({ layout = 'list', antall = 8 }: { layout?: 'list' | 'grid'; antall?: number }) {
  const puls = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduserBevegelse()) return;
    const l = Animated.loop(Animated.sequence([
      Animated.timing(puls, { toValue: 1, duration: 750, easing: KURVE_INN, useNativeDriver: NATIVE }),
      Animated.timing(puls, { toValue: 0, duration: 750, easing: KURVE_INN, useNativeDriver: NATIVE }),
    ]));
    l.start();
    return () => l.stop();
  }, [puls]);
  const opacity = puls.interpolate({ inputRange: [0, 1], outputRange: [0.55, 1] });
  const flate = { backgroundColor: colors.card2 };
  if (layout === 'grid') {
    return (
      <Animated.View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, paddingHorizontal: 16, opacity }} accessibilityLabel="Laster" accessibilityRole="progressbar">
        {Array.from({ length: Math.min(antall, 6) }, (_, i) => (
          <View key={i} style={[{ width: '47%', flexGrow: 1, maxWidth: 220, aspectRatio: 0.95, borderRadius: radius.xl }, flate]} />
        ))}
      </Animated.View>
    );
  }
  return (
    <Animated.View style={{ opacity }} accessibilityLabel="Laster" accessibilityRole="progressbar">
      {Array.from({ length: antall }, (_, i) => (
        <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingLeft: 16, paddingRight: 16, minHeight: 66 }}>
          <View style={[{ width: 42, height: 42, borderRadius: 10 }, flate]} />
          <View style={{ flex: 1, gap: 7 }}>
            <View style={[{ height: 12, borderRadius: 6, width: `${62 - (i % 3) * 12}%` }, flate]} />
            <View style={[{ height: 9, borderRadius: 5, width: '34%' }, flate]} />
          </View>
        </View>
      ))}
    </Animated.View>
  );
}

/**
 * Et element i en liste som toner inn og kommer 7 pt nedenfra, 25 ms etter forrige (høyst de 8 første).
 * `aktiv` usann: står der med en gang (f.eks. når du ruller tilbake til en rad som har vært vist før).
 */
export function InnToning({ index, aktiv = true, children, style }: { index: number; aktiv?: boolean; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  // Avgjøres når raden monteres. Skifter omslaget senere, monteres raden på nytt midt i et trykk, og et langt trykk
  // med fingeren på nett ble da fulgt av et vanlig trykk som fjernet markeringen igjen.
  const med = useRef(aktiv && index < LISTE.maks).current;
  const v = useRef(new Animated.Value(med ? 0 : 1)).current;
  useEffect(() => {
    if (!med) return;
    Animated.timing(v, { toValue: 1, duration: VARIGHET.middels, delay: index * LISTE.stagger, easing: KURVE_INN, useNativeDriver: NATIVE }).start();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (!med) return <View style={style}>{children}</View>;
  const y = reduserBevegelse() ? 0 : v.interpolate({ inputRange: [0, 1], outputRange: [LISTE.fra, 0] });
  return <Animated.View style={[style, { opacity: v, transform: [{ translateY: y }] }]}>{children}</Animated.View>;
}

export function ErrorView({ message, onRetry }: { message: string; onRetry?: () => void }) {
  const s = S();
  return (
    <View style={[s.center, { gap: 12 }]}>
      <T color={colors.dim} style={{ textAlign: 'center' }}>{message}</T>
      {onRetry ? <Button title="Prøv igjen" variant="secondary" onPress={onRetry} /> : null}
    </View>
  );
}

export function Empty({ icon = 'drive', title, text, children }: { icon?: IconName; title: string; text?: string; children?: ReactNode }) {
  const s = S();
  return (
    <View style={[s.center, { gap: 10, paddingVertical: 60 }]}>
      <View style={s.emptyIcon}><Icon name={icon} size={26} color={colors.accent} /></View>
      <T weight="semibold" size={17} style={{ textAlign: 'center' }}>{title}</T>
      {text ? <T size={14} color={colors.dim} style={{ textAlign: 'center', maxWidth: 360, lineHeight: 20 }}>{text}</T> : null}
      {children}
    </View>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const s = S();
  return <View style={[s.card, style]}>{children}</View>;
}

export function Field({ label, icon, style, ...rest }: TextInputProps & { label?: string; icon?: IconName }) {
  const s = S();
  const [focus, setFocus] = useState(false);
  return (
    <View style={{ gap: 6 }}>
      {label ? <Kicker>{label}</Kicker> : null}
      <View style={[s.field, material && icon === 'search' && { borderRadius: 32, backgroundColor: colors.card2 }, focus && s.fieldOn, style as ViewStyle]}>
        {icon ? <Icon name={icon} size={18} color={focus ? colors.accent : colors.dim} /> : null}
        <TextInput
          keyboardAppearance={currentScheme()}
          placeholderTextColor={colors.faint}
          {...rest}
          onFocus={(e) => { setFocus(true); rest.onFocus?.(e); }}
          onBlur={(e) => { setFocus(false); rest.onBlur?.(e); }}
          style={s.input}
        />
      </View>
    </View>
  );
}

export function Row({ icon, left, title, subtitle, right, onPress, danger, last }: { icon?: IconName; left?: ReactNode; title: string; subtitle?: string; right?: ReactNode; onPress?: () => void; danger?: boolean; last?: boolean }) {
  const s = S();
  return (
    <Pressable onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? 'button' : undefined} style={(st) => [s.row, !last && s.rowLine, (st as { hovered?: boolean }).hovered && onPress && { backgroundColor: colors.card2 }, st.pressed && onPress && { backgroundColor: colors.card3 }]}>
      {left ?? (icon ? <MenuBadge icon={icon} danger={danger} /> : null)}
      <View style={{ flex: 1, minWidth: 0 }}>
        <T size={15} weight="medium" color={danger ? colors.danger : colors.text} >{title}</T>
        {subtitle ? <T size={12.5} color={colors.dim} style={{ marginTop: 2 }}>{subtitle}</T> : null}
      </View>
      {right ?? (onPress ? <Icon name="chevronRight" size={18} color={colors.faint} /> : null)}
    </Pressable>
  );
}

export function Toggle({ value, onChange, label }: { value: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <Switch
      value={value}
      onValueChange={på => { toggleFeedback(på); onChange(på); }}
      accessibilityLabel={label}
      trackColor={{ false: colors.card3, true: colors.accentDeep }}
      thumbColor={value ? colors.text : colors.dim}
      {...({ activeThumbColor: colors.text } as object)}
    />
  );
}

/** Topptekst på en side: tilbakeknapp (hvis ikke rot), tittel, og knapper til høyre. På iPad står dette i toppfeltet. */
export function Header({ title, kicker, back, right, large = true, left }: { title: string; kicker?: string; back?: boolean; right?: ReactNode; large?: boolean; left?: ReactNode }) {
  const s = S();
  const insets = useSafeAreaInsets();
  const sidebar = useSidebarLayout();
  // iPad: tittelen og knappene står i toppfeltet til skallet (frem/tilbake erstatter tilbakeknappen).
  const toppfelt = useToppfeltAktiv();
  useToppfelt(toppfelt ? { tittel: title, undertittel: kicker, ekstra: right ?? undefined } : null);
  if (toppfelt) return null;
  return (
    <View style={[s.header, { paddingTop: sidebar ? 18 : insets.top + 8 }]}>
      {left}
      {back && !left ? (
        <IconButton icon="back" label="Tilbake" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} style={{ marginLeft: -8 }} />
      ) : null}
      <View style={{ flex: 1, minWidth: 0 }}>
        {kicker ? <Kicker>{kicker}</Kicker> : null}
        <T weight="semibold" size={large ? (material ? 30 : 26) : 19} numberOfLines={1} style={{ letterSpacing: -0.4 }}>{title}</T>
      </View>
      {right ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>{right}</View> : null}
    </View>
  );
}

/** Side som ruller, med plass nederst til fanelinjen. */
export function Page({ children, padded = true, maxWidth = 920 }: { children: ReactNode; padded?: boolean; maxWidth?: number }) {
  const bottom = useBottomInset();
  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: bottom + 24 }} keyboardShouldPersistTaps="handled">
      <View style={[{ width: '100%', maxWidth }, padded && { paddingHorizontal: 16 }]}>{children}</View>
    </ScrollView>
  );
}

export function Section({ title, action, onAction, children, style }: { title: string; action?: string; onAction?: () => void; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const s = S();
  return (
    <View style={[{ marginTop: 24 }, style]}>
      <View style={s.sectionHead}>
        <T weight="semibold" size={17} style={{ flex: 1 }}>{title}</T>
        {action ? (
          <Pressable onPress={onAction} hitSlop={8} accessibilityRole="button"><T size={13} weight="medium" color={colors.accentText}>{action}</T></Pressable>
        ) : null}
      </View>
      {children}
    </View>
  );
}

export function Progress({ value, style }: { value: number; style?: StyleProp<ViewStyle> }) {
  const s = S();
  return (
    <View style={[s.track, style]}>
      <View style={[s.fill, { width: `${Math.max(0, Math.min(1, value)) * 100}%` }]} />
    </View>
  );
}

const S = themed(() => StyleSheet.create({
  iconBtn: { width: material ? 48 : 44, height: material ? 48 : 44, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  button: { minHeight: material ? 52 : 46, paddingHorizontal: 18, borderRadius: material ? 32 : 23, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  buttonSmall: { minHeight: material ? 48 : 44, paddingHorizontal: 14, borderRadius: 18 },
  chip: { minHeight: material ? 48 : 44, paddingHorizontal: 12, borderRadius: material ? 14 : 17, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.card, flexDirection: 'row', alignItems: 'center', gap: 6 },
  chipOn: { borderRadius: material ? 24 : 17, borderColor: colors.accentLine, backgroundColor: colors.accentSoft },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  emptyIcon: { width: 56, height: 56, borderRadius: 28, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
  card: { backgroundColor: colors.card, borderRadius: radius.lg, borderWidth: material ? 0 : 1, borderColor: colors.line, overflow: 'hidden' },
  field: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 50, paddingHorizontal: 14, borderRadius: radius.md, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line },
  fieldOn: { borderColor: colors.accentDeep },
  input: { flex: 1, height: '100%', color: colors.text, fontFamily: fonts.regular, fontSize: 15, outlineStyle: 'none' } as unknown as TextStyle,
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, minHeight: material ? 62 : 58, paddingVertical: 10 },
  rowLine: { borderBottomWidth: material ? 2 : StyleSheet.hairlineWidth, borderBottomColor: material ? colors.bg : colors.line },
  rowIcon: { width: material ? 40 : 34, height: material ? 40 : 34, borderRadius: material ? 20 : 10, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingBottom: 10 },
  sectionHead: { flexDirection: 'row', alignItems: 'center', marginBottom: 12 },
  track: { height: material ? 10 : 6, borderRadius: material ? 6 : 3, backgroundColor: colors.card3, overflow: 'hidden' },
  fill: { height: '100%', backgroundColor: colors.accent, borderRadius: 3 },
}));

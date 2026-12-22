import { toggleFeedback } from '../haptikk';
import { useFarger } from '../Palett';
import { createContext, useContext, useState, type ReactNode } from 'react';
import { Platform, ActivityIndicator, ScrollView, StyleSheet, Switch, Text, TextInput, View, type StyleProp, type TextInputProps, type TextProps, type TextStyle, type ViewStyle } from 'react-native';
import { Pressable } from './Trykk';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { lystWeb, colors, fonts, radius, space } from '../theme';
import { Icon, type IconName } from './Icon';
import { useBottomInset, useFold, useMarg, useSidebarLayout } from './layout';
import { GlassGruppe, GlassTrykk, hasLiquidGlass } from './Glass';
import { useToppfelt, useToppfeltAktiv } from '../toppfelt';

export function T({ style, weight = 'regular', size = 15, color = colors.text, mono, ...rest }: TextProps & { weight?: keyof typeof fonts; size?: number; color?: string; mono?: boolean }) {
  return <Text {...rest} style={[{ fontFamily: mono ? fonts.mono : fonts[weight], fontSize: size, color }, style]} />;
}

/** Liten overskrift i IBM Plex Mono med sperring, som i Skjold-designet. */
export function Kicker({ children, color = colors.dim, style }: { children: ReactNode; color?: string; style?: StyleProp<TextStyle> }) {
  return <Text style={[{ fontFamily: fonts.monoMedium, fontSize: 11, letterSpacing: 1.4, color, textTransform: 'uppercase' }, style]}>{children}</Text>;
}

/**
 * Sant inni en topplinje (Header, velg-linja): da blir ikonknappene runde knapper i ekte, interaktivt glass på iOS 26,
 * som knappene i systemets navigasjonslinje. Ellers (og på eldre iOS, Android og web) er de flate som før.
 */
export const GlassLinje = createContext(false);

/** Høyden på de runde glassknappene i topplinjene. */
const GLASS_KNAPP = 44;

export function IconButton({ icon, onPress, label, size = 22, color = colors.text, style, active, fill, disabled }: {
  icon: IconName; onPress?: () => void; label: string; size?: number; color?: string; style?: StyleProp<ViewStyle>; active?: boolean; fill?: string; disabled?: boolean;
}) {
  const colors = useFarger();
  const glass = useContext(GlassLinje) && hasLiquidGlass;
  if (glass) {
    return (
      <GlassTrykk onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled, selected: active }}
        tint={active ? colors.accentSoft : undefined} style={[s.glassKnapp, style]} innhold={s.glassInne}>
        <Icon name={icon} size={size} color={color} fill={fill} />
      </GlassTrykk>
    );
  }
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
  title: string; onPress?: () => void; variant?: 'primary' | 'secondary' | 'ghost' | 'danger'; icon?: IconName; disabled?: boolean; loading?: boolean; style?: StyleProp<ViewStyle>; small?: boolean;
}) {
  const colors = useFarger();
  const off = disabled && variant === 'primary';
  const bg = off ? colors.card3 : variant === 'primary' ? colors.accent : variant === 'secondary' ? colors.card3 : variant === 'danger' ? 'rgba(231,115,95,0.14)' : 'transparent';
  const fg = off ? colors.dim : variant === 'primary' ? (lystWeb ? '#fff' : colors.bgDeep) : variant === 'danger' ? colors.danger : colors.text;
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
        st.pressed && { opacity: 0.75 }, disabled && !off && { opacity: 0.4 }, style,
      ]}
    >
      {loading ? <ActivityIndicator color={fg} size="small" /> : icon ? <Icon name={icon} size={small ? 16 : 18} color={fg} /> : null}
      <T weight="semibold" size={small ? 13 : 14} color={fg}>{title}</T>
    </Pressable>
  );
}

export function Chip({ label, tonal, active, onPress, icon, onClear }: { label: string; tonal?: boolean; active?: boolean; onPress?: () => void; icon?: IconName; onClear?: () => void }) {
  const colors = useFarger();
  const fold = useFold();
  if (fold && tonal && !onClear) return <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: active }}
    style={{ flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 38, paddingHorizontal: 12, borderRadius: active ? 22 : 10, backgroundColor: active ? '#ffb49f' : colors.card2 }}>
    {active && <Icon name="check" color="#47190e" size={15} />}
    <T size={12} color={active ? '#47190e' : colors.text} weight="semibold">{label}</T>
  </Pressable>;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: active }} style={(st) => [s.chip, active && [s.chipOn, { backgroundColor: colors.accentSoft, borderColor: colors.accentDeep }], tonal && active && { borderWidth: 0, backgroundColor: '#57332c', minHeight: 42, paddingHorizontal: 16 }, (st as { hovered?: boolean }).hovered && !active && { borderColor: colors.lineStrong }]}>
      {icon ? <Icon name={icon} size={15} color={active ? (tonal ? colors.accentLight : colors.accent) : colors.dim} /> : null}
      <T size={13} weight="medium" color={active ? (tonal ? colors.accentLight : colors.accent) : colors.text} numberOfLines={1}>{label}</T>
      {active && onClear ? (
        <Pressable onPress={onClear} hitSlop={8} accessibilityLabel={`Fjern ${label}`}><Icon name="close" size={14} color={colors.accent} /></Pressable>
      ) : icon ? <Icon name="chevronDown" size={14} color={active ? (tonal ? colors.accentLight : colors.accent) : colors.dim} /> : null}
    </Pressable>
  );
}

export function Loading({ label }: { label?: string }) {
  const colors = useFarger();
  return (
    <View style={s.center}>
      <ActivityIndicator color={colors.accent} />
      {label ? <T size={13} color={colors.dim} style={{ marginTop: 10 }}>{label}</T> : null}
    </View>
  );
}

export function ErrorView({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <View style={[s.center, { gap: 12 }]}>
      <T color={colors.dim} style={{ textAlign: 'center' }}>{message}</T>
      {onRetry ? <Button title="Prøv igjen" variant="secondary" onPress={onRetry} /> : null}
    </View>
  );
}

export function Empty({ icon = 'image', title, text, children }: { icon?: IconName; title: string; text?: string; children?: ReactNode }) {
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
  return <View style={[s.card, style]}>{children}</View>;
}

export function Field({ label, icon, style, ...rest }: TextInputProps & { label?: string; icon?: IconName }) {
  const colors = useFarger();
  const [focus, setFocus] = useState(false);
  return (
    <View style={{ gap: 6 }}>
      {label ? <Kicker>{label}</Kicker> : null}
      <View style={[s.field, focus && [s.fieldOn, { borderColor: colors.accentDeep }], style as ViewStyle]}>
        {icon ? <Icon name={icon} size={18} color={focus ? colors.accent : colors.dim} /> : null}
        <TextInput
          keyboardAppearance="dark"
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
  const colors = useFarger();
  return (
    <Pressable onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? 'button' : undefined} style={(st) => [s.row, !last && s.rowLine, (st as { hovered?: boolean }).hovered && onPress && { backgroundColor: colors.card2 }, st.pressed && onPress && { backgroundColor: colors.card3 }]}>
      {left ?? (icon ? <View style={[s.rowIcon, { backgroundColor: colors.accentSoft }]}><Icon name={icon} size={19} color={danger ? colors.danger : colors.accent} /></View> : null)}
      <View style={{ flex: 1, minWidth: 0 }}>
        <T size={15} weight="medium" color={danger ? colors.danger : colors.text} numberOfLines={1}>{title}</T>
        {subtitle ? <T size={12.5} color={colors.dim} numberOfLines={2} style={{ marginTop: 2 }}>{subtitle}</T> : null}
      </View>
      {right ?? (onPress ? <Icon name="chevronRight" size={18} color={colors.faint} /> : null)}
    </Pressable>
  );
}

export function Toggle({ value, onChange, label, tint }: { tint?: string; value: boolean; onChange: (v: boolean) => void; label: string }) {
  const palett = useFarger();
  return (
    <Switch
      value={value}
      onValueChange={på => { toggleFeedback(på); onChange(på); }}
      accessibilityLabel={label}
      trackColor={{ false: colors.card3, true: tint ?? palett.accentDeep }}
      thumbColor={value ? colors.text : colors.dim}
      {...({ activeThumbColor: colors.text } as object)}
    />
  );
}

/** Topptekst på en side: tilbakeknapp (hvis ikke rot), tittel, og knapper til høyre. På iPad står dette i toppfeltet. */
export function Header({ title, fane, sentrert, kicker, back, right, large = true }: { fane?: boolean; sentrert?: boolean; title: string; kicker?: string; back?: boolean | (() => void); right?: ReactNode; large?: boolean }) {
  const insets = useSafeAreaInsets();
  const sidebar = useSidebarLayout();
  const marg = useMarg();
  // iPad: tittelen og knappene står i toppfeltet til skallet (frem/tilbake erstatter tilbakeknappen).
  const toppfelt = useToppfeltAktiv();
  useToppfelt(toppfelt ? { tittel: title, undertittel: kicker, ekstra: right ?? undefined } : null);
  if (toppfelt) return null;
  if (Platform.OS === 'web' && sidebar) return <div className="m3 webTittel">
    {back && <button title="Tilbake" aria-label="Tilbake" onClick={typeof back === 'function' ? back : () => router.canGoBack() ? router.back() : router.replace('/')}><i>chevron_left</i></button>}
    <div style={{flex:1,minWidth:0}}>{kicker && <small>{kicker}</small>}<h1>{title}</h1></div>{right}
  </div>;
  // iOS 26: tilbake og knappene til høyre er runde knapper i ekte glass. Knappene til høyre står i én glassgruppe,
  // så de smelter sammen som i systemets navigasjonslinje.
  const glass = hasLiquidGlass;
  return (
    <GlassLinje.Provider value={glass}>
      <View style={[s.header, fane && !sidebar && { backgroundColor: colors.bg, marginBottom: 8 }, { paddingTop: sidebar ? space.md : insets.top + space.sm, paddingHorizontal: marg }]}>
        {back ? (
          <IconButton icon="back" label="Tilbake" onPress={typeof back === 'function' ? back : () => (router.canGoBack() ? router.back() : router.replace('/'))} style={glass ? undefined : { marginLeft: -8 }} />
        ) : null}
        <View style={{ flex: 1, minWidth: 0 }}>
          {kicker ? <Kicker>{kicker}</Kicker> : null}
          <T weight="semibold" size={sentrert ? 17 : large ? 26 : 19} numberOfLines={1} style={{ letterSpacing: -0.4, textAlign: sentrert ? "center" : "left" }}>{title}</T>
        </View>
        {right ? (
          glass ? <GlassGruppe style={s.hoyreGlass} spacing={8}>{right}</GlassGruppe>
            : <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>{right}</View>
        ) : null}
      </View>
    </GlassLinje.Provider>
  );
}

/** Side som ruller, med plass nederst til fanelinjen. */
export function Page({ children, padded = true, maxWidth = 920 }: { children: ReactNode; padded?: boolean; maxWidth?: number }) {
  const bottom = useBottomInset();
  // Samme marg som overskriften (Header): oppsett.marg på iPad, ellers som før.
  const marg = useMarg();
  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: bottom + space.lg }} keyboardShouldPersistTaps="handled">
      <View style={[{ width: '100%', maxWidth }, padded && { paddingHorizontal: marg }]}>{children}</View>
    </ScrollView>
  );
}

export function Section({ title, action, onAction, children, style }: { title: string; action?: string; onAction?: () => void; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[{ marginTop: 24 }, style]}>
      <View style={s.sectionHead}>
        <T weight="semibold" size={17} style={{ flex: 1 }}>{title}</T>
        {action ? (
          <Pressable onPress={onAction} hitSlop={8} accessibilityRole="button"><T size={13} weight="medium" color={colors.accent}>{action}</T></Pressable>
        ) : null}
      </View>
      {children}
    </View>
  );
}

export function Progress({ value, style }: { value: number; style?: StyleProp<ViewStyle> }) {
  const colors = useFarger();
  return (
    <View style={[s.track, style]}>
      <View style={[s.fill, { backgroundColor: colors.accent, width: `${Math.max(0, Math.min(1, value)) * 100}%` }]} />
    </View>
  );
}

export const s = StyleSheet.create({
  iconBtn: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  button: { height: 46, paddingHorizontal: 18, borderRadius: 23, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  buttonSmall: { height: 36, paddingHorizontal: 14, borderRadius: 18 },
  chip: { height: 34, paddingHorizontal: 12, borderRadius: 17, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.card, flexDirection: 'row', alignItems: 'center', gap: 6 },
  chipOn: { borderColor: 'rgba(224,112,90,0.5)', backgroundColor: colors.accentSoft },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  emptyIcon: { width: 56, height: 56, borderRadius: 28, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
  card: { backgroundColor: colors.card, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, overflow: 'hidden' },
  field: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 50, paddingHorizontal: 14, borderRadius: radius.md, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line },
  fieldOn: { borderColor: colors.accentDeep },
  input: { flex: 1, height: '100%', color: colors.text, fontFamily: fonts.regular, fontSize: 15, outlineStyle: 'none' } as unknown as TextStyle,
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, minHeight: 58, paddingVertical: 10 },
  rowLine: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  rowIcon: { width: 34, height: 34, borderRadius: 10, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingBottom: space.sm },
  hoyreGlass: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  glassKnapp: { width: GLASS_KNAPP, height: GLASS_KNAPP },
  glassInne: { alignItems: 'center', justifyContent: 'center' },
  sectionHead: { flexDirection: 'row', alignItems: 'center', marginBottom: 12 },
  track: { height: 6, borderRadius: 3, backgroundColor: colors.card3, overflow: 'hidden' },
  fill: { height: '100%', backgroundColor: colors.accent, borderRadius: 3 },
});

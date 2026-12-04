import { useState, type ReactNode } from 'react';
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Pressable } from '../Trykk';
import { colors, fonts, radius } from '../../theme';
import { Glass, hasLiquidGlass } from '../Glass';
import { Icon, type IconName } from '../Icon';
import { Kicker, T } from '../ui';

// Byggeklossene i Administrasjon og Innstillinger: seksjonshode med «?», statuskort, piller, målere og grupperte lister.

/** Overskriften til en seksjon: tittel (tom på sider der toppteksten har den), én kort linje, «?» for mer forklaring og én hovedhandling til høyre. */
export function SeksjonHode({ tittel, linje, hjelp, handling }: { tittel: string; linje?: string; hjelp?: ReactNode; handling?: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <View style={{ marginBottom: 16, gap: 6 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1, minWidth: 180 }}>
          {tittel ? <T weight="semibold" size={21} style={{ letterSpacing: -0.3 }}>{tittel}</T> : <T size={13.5} color={colors.dim} style={{ flexShrink: 1 }}>{linje}</T>}
          {hjelp ? <HjelpKnapp open={open} onPress={() => setOpen((x) => !x)} label="Mer om dette" /> : null}
        </View>
        {handling}
      </View>
      {linje && tittel ? <T size={13.5} color={colors.dim}>{linje}</T> : null}
      {hjelp && open ? <HjelpTekst>{hjelp}</HjelpTekst> : null}
    </View>
  );
}

/** Lite «?» som viser eller skjuler forklaringen. */
export function HjelpKnapp({ open, onPress, label }: { open: boolean; onPress: () => void; label: string }) {
  return (
    <Pressable onPress={onPress} hitSlop={10} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ expanded: open }}
      style={(st) => [s.hjelp, open && s.hjelpOn, (st as { hovered?: boolean }).hovered && { borderColor: colors.lineStrong }]}>
      <T size={11.5} weight="semibold" color={open ? colors.accent : colors.dim}>?</T>
    </Pressable>
  );
}

export function HjelpTekst({ children }: { children: ReactNode }) {
  return (
    <View style={s.hjelpBoks}>
      {typeof children === 'string' ? <T size={13} color={colors.dim} style={{ lineHeight: 19 }}>{children}</T> : children}
    </View>
  );
}

/** Underoverskrift med valgfri «?» (inne i en seksjon). */
export function Under({ tittel, hjelp, style }: { tittel: string; hjelp?: string; style?: StyleProp<ViewStyle> }) {
  const [open, setOpen] = useState(false);
  return (
    <View style={[{ marginTop: 26, marginBottom: 10, gap: 8 }, style]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginLeft: 4 }}>
        <Kicker>{tittel}</Kicker>
        {hjelp ? <HjelpKnapp open={open} onPress={() => setOpen((x) => !x)} label={`Om ${tittel.toLowerCase()}`} /> : null}
      </View>
      {hjelp && open ? <HjelpTekst>{hjelp}</HjelpTekst> : null}
    </View>
  );
}

export type Tone = 'ok' | 'feil' | 'aktiv' | 'av' | 'gull';
const TONE: Record<Tone, { fg: string; bg: string }> = {
  ok: { fg: colors.ok, bg: 'rgba(127,201,143,0.14)' },
  feil: { fg: colors.danger, bg: 'rgba(231,115,95,0.15)' },
  aktiv: { fg: colors.accent, bg: colors.accentSoft },
  gull: { fg: colors.gold, bg: colors.goldSoft },
  av: { fg: colors.dim, bg: colors.card3 },
};

/** Liten statuspille: «På nett», «Svarer ikke», «ADMIN». */
export function Pille({ tekst, tone = 'av', prikk, mono }: { tekst: string; tone?: Tone; prikk?: boolean; mono?: boolean }) {
  const c = TONE[tone];
  return (
    <View style={[s.pille, { backgroundColor: c.bg }]}>
      {prikk ? <View style={[s.prikk, { backgroundColor: c.fg }]} /> : null}
      <T size={mono ? 10.5 : 12} weight="medium" mono={mono} color={c.fg} numberOfLines={1} style={mono ? { letterSpacing: 0.8 } : undefined}>{tekst}</T>
    </View>
  );
}

/** Måler med farge: aksent, eller rød når det nesten er fullt. */
export function Maaler({ andel, tone, hoyde = 6, style }: { andel: number; tone?: Tone; hoyde?: number; style?: StyleProp<ViewStyle> }) {
  const farge = tone ? TONE[tone].fg : colors.accent;
  const v = Math.max(0, Math.min(1, andel));
  return (
    <View style={[{ height: hoyde, borderRadius: hoyde / 2, backgroundColor: colors.card3, overflow: 'hidden' }, style]}>
      <View style={{ width: `${v > 0 ? Math.max(2, v * 100) : 0}%`, height: '100%', borderRadius: hoyde / 2, backgroundColor: farge }} />
    </View>
  );
}

/**
 * Gruppert liste i iOS-stil: liten overskrift, kortet (Liquid Glass på Apple med iOS 26, ellers kort) og en fotnote.
 */
export function Gruppe({ tittel, fot, children, style }: { tittel?: string; fot?: string; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[{ marginBottom: 22 }, style]}>
      {tittel ? <Kicker style={{ marginBottom: 8, marginLeft: 16 }}>{tittel}</Kicker> : null}
      {hasLiquidGlass ? (
        <Glass radius={22} style={s.gruppeGlass}>{children}</Glass>
      ) : (
        <View style={[s.gruppe, Platform.OS === 'ios' && { borderRadius: 22 }]}>{children}</View>
      )}
      {fot ? <T size={12} color={colors.faint} style={{ marginTop: 8, marginHorizontal: 16, lineHeight: 17 }}>{fot}</T> : null}
    </View>
  );
}

/** Tekst for høyre side i en rad (verdien), i Plex Mono. */
export function Verdi({ children, tone }: { children: ReactNode; tone?: Tone }) {
  return <T size={12.5} mono color={tone ? TONE[tone].fg : colors.dim} numberOfLines={1} style={{ maxWidth: 200 }}>{children}</T>;
}

/**
 * Seksjon på Administrasjon-siden (samme oppsett som Administrasjon i Skjold Drive): et kort med tittel, antall, «?»
 * og én hovedhandling til høyre i hodet.
 */
export function Seksjon({ tittel, antall, linje, hjelp, handling, under, children, style }: {
  tittel: string; antall?: number | null; linje?: string; hjelp?: string; handling?: ReactNode; under?: ReactNode; children: ReactNode; style?: StyleProp<ViewStyle>;
}) {
  const [open, setOpen] = useState(false);
  return (
    <View style={[s.seksjon, style]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: linje || (hjelp && open) || under ? 8 : 14 }}>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8, flexGrow: 1, flexShrink: 1, minWidth: 120 }}>
          <T weight="semibold" size={19} style={{ letterSpacing: -0.3 }}>{tittel}</T>
          {antall != null ? <T size={12.5} mono color={colors.dim}>{antall}</T> : null}
          {hjelp ? <View style={{ alignSelf: 'center' }}><HjelpKnapp open={open} onPress={() => setOpen((x) => !x)} label={`Om ${tittel.toLowerCase()}`} /></View> : null}
        </View>
        {handling}
      </View>
      {linje ? <T size={13} color={colors.dim} style={{ marginBottom: 14 }}>{linje}</T> : null}
      {hjelp && open ? <View style={{ marginBottom: 14 }}><HjelpTekst>{hjelp}</HjelpTekst></View> : null}
      {under ? <View style={{ marginBottom: 14 }}>{under}</View> : null}
      {children}
    </View>
  );
}

/** Statusflis øverst: liten overskrift med prikk, en stor verdi og én linje under (og en måler hvis det passer). */
export function Flis({ etikett, tone, verdi, linje, andel, andelTone, onPress, style }: {
  etikett: string; tone?: Tone; verdi: ReactNode; linje?: ReactNode; andel?: number | null; andelTone?: Tone; onPress?: () => void; style?: StyleProp<ViewStyle>;
}) {
  return (
    <Pressable onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? 'button' : undefined} accessibilityLabel={etikett}
      style={(st) => [s.flis, (st as { hovered?: boolean }).hovered && onPress && { borderColor: colors.lineStrong }, st.pressed && onPress && { opacity: 0.8 }, style]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
        {tone ? <View style={[s.prikk, { backgroundColor: TONE[tone].fg }]} /> : null}
        <Kicker style={{ fontSize: 10.5 }}>{etikett}</Kicker>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6, flexWrap: 'wrap' }}>
        {typeof verdi === 'string' ? <T weight="semibold" size={19} numberOfLines={1} style={{ letterSpacing: -0.3 }}>{verdi}</T> : verdi}
      </View>
      {linje ? (typeof linje === 'string' ? <T size={12.5} color={colors.dim} numberOfLines={2}>{linje}</T> : linje) : null}
      {andel != null ? <Maaler andel={andel} hoyde={3} tone={andelTone} style={{ marginTop: 4 }} /> : null}
    </Pressable>
  );
}

/**
 * Én rad under «Tilkoblinger»: ikon i farge, tittel med «?» og status, én linje, og «Endre» til høyre.
 * «Endre» folder ut innholdet under raden, eller kaller `onHandling` (åpner en egen side).
 */
export function TilkoblingRad({ ikon, farge, tittel, tone, status, linje, hjelp, handling = 'Endre', onHandling, apen, settApen, last, children }: {
  ikon: IconName; farge: string; tittel: string; tone: Tone; status: string; linje: ReactNode; hjelp?: string; handling?: string;
  onHandling?: () => void; apen?: boolean; settApen?: (a: boolean) => void; last?: boolean; children?: ReactNode;
}) {
  const [visHjelp, setVisHjelp] = useState(false);
  const kan = Boolean(onHandling || (children && settApen));
  return (
    <View style={[{ paddingVertical: 14 }, !last && s.linje]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={[s.logo, { backgroundColor: `${farge}22` }]}><Icon name={ikon} size={19} color={farge} /></View>
        <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <T weight="semibold" size={15} numberOfLines={1}>{tittel}</T>
            {hjelp ? <HjelpKnapp open={visHjelp} onPress={() => setVisHjelp((x) => !x)} label={`Om ${tittel}`} /> : null}
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <View style={[s.prikk, { backgroundColor: TONE[tone].fg }]} />
              <T size={10.5} mono color={tone === 'av' ? colors.dim : TONE[tone].fg} style={{ letterSpacing: 1, textTransform: 'uppercase' }}>{status}</T>
            </View>
          </View>
          {typeof linje === 'string' ? <T size={13} color={colors.dim} numberOfLines={1}>{linje}</T> : linje}
        </View>
        {kan ? (
          <Pressable onPress={() => (onHandling ? onHandling() : settApen?.(!apen))} accessibilityRole="button" accessibilityState={{ expanded: apen }}
            style={(st) => [s.endre, (st as { hovered?: boolean }).hovered && { backgroundColor: colors.card2 }, st.pressed && { opacity: 0.7 }]}>
            <T size={13} weight="semibold">{apen ? 'Lukk' : handling}</T>
          </Pressable>
        ) : null}
      </View>
      {hjelp && visHjelp ? <View style={{ marginTop: 10, marginLeft: 52 }}><HjelpTekst>{hjelp}</HjelpTekst></View> : null}
      {apen && children ? <View style={{ marginTop: 14 }}>{children}</View> : null}
    </View>
  );
}

/** Fakta i to kolonner: etikett til venstre, verdi til høyre (som «dl» i Drive). */
export function Fakta({ rader }: { rader: [string, ReactNode][] }) {
  return (
    <View style={{ gap: 9 }}>
      {rader.map(([k, v]) => (
        <View key={k} style={{ flexDirection: 'row', gap: 12, alignItems: 'baseline' }}>
          <T size={13} color={colors.dim} style={{ width: 116 }}>{k}</T>
          <View style={{ flex: 1, minWidth: 0 }}>{typeof v === 'string' ? <T size={13} selectable>{v}</T> : v}</View>
        </View>
      ))}
    </View>
  );
}

export const s = StyleSheet.create({
  hjelp: { width: 20, height: 20, borderRadius: 10, borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' },
  hjelpOn: { borderColor: colors.accent, backgroundColor: colors.accentSoft },
  hjelpBoks: { padding: 12, borderRadius: radius.md, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line, borderLeftWidth: 3, borderLeftColor: colors.accent },
  pille: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 9, height: 24, borderRadius: 12, alignSelf: 'flex-start' },
  prikk: { width: 7, height: 7, borderRadius: 4 },
  gruppe: { backgroundColor: colors.card, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, overflow: 'hidden' },
  gruppeGlass: { overflow: 'hidden' },
  mono: { fontFamily: fonts.mono },
  seksjon: { padding: 20, borderRadius: radius.xl, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.card },
  flis: { flexGrow: 1, flexBasis: 200, minWidth: 0, paddingHorizontal: 16, paddingVertical: 14, gap: 6, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.card },
  linje: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  logo: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  endre: { height: 34, paddingHorizontal: 14, borderRadius: 17, borderWidth: 1, borderColor: colors.lineStrong, alignItems: 'center', justifyContent: 'center' },
});

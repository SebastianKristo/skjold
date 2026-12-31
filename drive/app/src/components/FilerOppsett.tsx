import { SymbolView } from 'expo-symbols';
import type { ReactNode } from 'react';
import { DriveOrdmerke } from './Brand';
import { LinearGradient } from 'expo-linear-gradient';
import { ipadTopp } from '../ipadTopp';
import { Platform, useWindowDimensions, StyleSheet, View, type ViewStyle } from 'react-native';
import { colors } from '../theme';
import { Glass, GlassTrykk, hasLiquidGlass } from './Glass';
import { Icon, type IconName } from './Icon';
import { Pressable } from './Trykk';
import { T } from './ui';

export const FILER = {
  knapp: 44,
};

/** «#rrggbb» med gjennomsiktighet. */
function rgba(hex: string, a: number): string {
  const h = hex.replace('#', '');
  if (h.length !== 6) return hex;
  const n = parseInt(h, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

const midt: ViewStyle = { alignItems: 'center', justifyContent: 'center' };

// ---------- Toppfeltet ----------

export type Fane = { id: string; label: string; icon: IconName; on: boolean; onPress: () => void };

export interface ToppfeltProps {
  hjem?: boolean;
  tittel?: string;
  undertittel?: string;
  kanTilbake: boolean;
  kanFrem: boolean;
  onTilbake: () => void;
  onFrem: () => void;
  faner: Fane[];
  velg?: { onPress: () => void; aktiv?: boolean };
  ikoner?: { icon: IconName; label: string; onPress: () => void; aktiv?: boolean }[];
  ekstra?: ReactNode;
  fri?: ReactNode;
}

/** Tittelen og handlingene blir stående mens filene ruller under toppfeltet. */
export function Toppfelt(p: ToppfeltProps) {
  const k = FILER.knapp;
  const { width } = useWindowDimensions();
  const { marg, hoyde, visVerktoy } = ipadTopp(width, !!p.velg?.aktiv);
  const faner = <FaneKapsel faner={p.faner} />;
  return (
    <View pointerEvents="box-none" style={{ height: hoyde, zIndex: 20, marginBottom: p.hjem ? -hoyde : 0 }}>
      {/* Samme bakgrunn som bak statuslinjen, også når filer ruller under toppfeltet. */}
      {p.hjem && (
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { bottom: -16, borderTopWidth: 8, borderTopColor: colors.bg }]}>
          <LinearGradient colors={[colors.bg, rgba(colors.bg, 0.66), rgba(colors.bg, 0)]}
            locations={[0, 0.65, 1]} style={{ flex: 1 }} />
        </View>
      )}
      <View pointerEvents="box-none" style={{ height: 72, paddingHorizontal: marg, flexDirection: 'row', alignItems: 'center' }}>
        <View style={{ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          {p.kanTilbake || p.kanFrem ? (
            <Glass radius={k / 2} interactive style={{ height: k, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 2 }}>
              <Pressable onPress={p.onTilbake} disabled={!p.kanTilbake} trykk={!hasLiquidGlass} style={[{ width: 44, height: k }, midt]} accessibilityRole="button" accessibilityLabel="Tilbake" accessibilityState={{ disabled: !p.kanTilbake }}>
                {Platform.OS === 'ios' ? <SymbolView name="chevron.left" size={26} weight="heavy" tintColor={p.kanTilbake ? colors.text : colors.faint} /> : <Icon name="chevronLeft" size={22} color={p.kanTilbake ? colors.text : colors.faint} strokeWidth={2.1} />}
              </Pressable>
              <Pressable onPress={p.onFrem} disabled={!p.kanFrem} trykk={!hasLiquidGlass} style={[{ width: 44, height: k }, midt]} accessibilityRole="button" accessibilityLabel="Frem" accessibilityState={{ disabled: !p.kanFrem }}>
                {Platform.OS === 'ios' ? <SymbolView name="chevron.right" size={26} weight="heavy" tintColor={p.kanFrem ? colors.text : colors.faint} /> : <Icon name="chevronRight" size={22} color={p.kanFrem ? colors.text : colors.faint} strokeWidth={2.1} />}
              </Pressable>
            </Glass>
          ) : null}
          {p.hjem ? (
            <View style={{ flexShrink: 1, minWidth: 0 }}>
              <DriveOrdmerke size={width >= 1080 ? 26 : 21} />
            </View>
          ) : p.tittel ? (
            <View style={{ flexShrink: 1, minWidth: 0 }}>
              <T weight="extrabold" size={width < 850 ? 19 : 25} numberOfLines={1} adjustsFontSizeToFit style={{ letterSpacing: -0.8 }} accessibilityRole="header">{p.tittel}</T>
              {p.undertittel ? <T size={14} weight="semibold" numberOfLines={1}>{p.undertittel}</T> : null}
            </View>
          ) : null}
        </View>
        {faner}
        <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 10 }}>
          {visVerktoy && p.ikoner && p.ikoner.length ? (
            <Glass radius={k / 2} interactive style={{ height: k, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 2 }}>
              {p.ikoner.map((x) => (
                <Pressable key={x.label} onPress={x.onPress} trykk={!hasLiquidGlass} style={[{ width: 44, height: k }, midt]} accessibilityRole="button" accessibilityLabel={x.label} accessibilityState={{ selected: Boolean(x.aktiv) }}>
                  {Platform.OS === 'ios' && (x.icon === 'plus' || x.icon === 'grid' || x.icon === 'list')
                    ? <SymbolView name={x.icon === 'plus' ? 'plus' : x.icon === 'grid' ? 'square.grid.2x2' : 'list.bullet'} size={21} weight="bold" tintColor={x.aktiv ? colors.accentText : colors.text} />
                    : <Icon name={x.icon} size={21} color={x.aktiv ? colors.accentText : colors.text} />}
                </Pressable>
              ))}
            </Glass>
          ) : null}
          {p.velg ? (
            <GlassTrykk onPress={p.velg.onPress} radius={k / 2} style={{ height: k }} innhold={[{ height: k, paddingHorizontal: 18 }, midt]} accessibilityRole="button" accessibilityLabel={p.velg.aktiv ? 'Ferdig med å velge' : 'Marker'}>
              <T size={17} weight="semibold" style={knappTekst} color={p.velg.aktiv ? colors.accentText : colors.text}>{p.velg.aktiv ? 'Ferdig' : 'Marker'}</T>
            </GlassTrykk>
          ) : null}
          {p.ekstra ? (
            <Glass radius={k / 2} interactive style={{ height: k, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 1 }}>{p.ekstra}</Glass>
          ) : null}
          {p.fri}
        </View>
      </View>
    </View>
  );
}

const systemFont = Platform.OS === 'ios' ? 'System' : 'system-ui';
const knappTekst = { fontFamily: systemFont, fontWeight: '600', letterSpacing: -0.3 } as const;

function FaneKapsel({ faner }: { faner: Fane[] }) {
  const k = FILER.knapp;
  const { width } = useWindowDimensions();
  return (
    <Glass radius={k / 2} interactive style={{ marginHorizontal: 12, height: k, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 4, gap: 2 }}>
      {faner.map((f) => (
        <Pressable key={f.id} hitSlop={{ top: 4, bottom: 4 }} onPress={f.onPress} trykk={!hasLiquidGlass} accessibilityRole="tab" accessibilityState={{ selected: f.on }} accessibilityLabel={f.label}
          style={[{ height: k - 8, paddingHorizontal: ipadTopp(width).faneLuft, borderRadius: (k - 8) / 2 }, midt, f.on && { backgroundColor: rgba(colors.bgDeep, 0.62) }]}>
          <T size={17} adjustsFontSizeToFit style={[knappTekst, f.on && { fontWeight: '700' }]} weight={f.on ? 'bold' : 'semibold'} color={f.on ? colors.accent : colors.text} numberOfLines={1}>{f.label}</T>
        </Pressable>
      ))}
    </Glass>
  );
}

export function FilerAntall({ tekst, undertekst }: { tekst: string; undertekst?: string }) {
  return (
    <View style={{ alignItems: 'center', paddingVertical: 18, gap: 2 }}>
      <T size={13} weight="semibold" color={colors.dim}>{tekst}</T>
      {undertekst ? <T size={12} color={colors.faint}>{undertekst}</T> : null}
    </View>
  );
}

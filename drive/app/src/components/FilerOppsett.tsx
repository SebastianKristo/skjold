import type { ReactNode } from 'react';
import { ScrollView, View, type ViewStyle } from 'react-native';
import { colors } from '../theme';
import { Glass, GlassTrykk, hasLiquidGlass } from './Glass';
import { Icon, type IconName } from './Icon';
import { Pressable } from './Trykk';
import { T } from './ui';

// iPad-oppsettet med Liquid Glass, bygd som Filer-appen i iPadOS 26, men med Skjold-farger, -ikoner og -navn:
// - Toppfeltet: flytende glass uten flate bak. Frem/tilbake og en fet tittel til venstre, fanekapselen i midten
//   (bare når sidepanelet er skjult), og «Velg», ikonkapselen og en rund søkeknapp til høyre. Alt er 44 pt høyt.
// - Sidepanelet: et flytende glasspanel (265 pt) som går helt ned, med «⋯» og sidepanelknappen i en kapsel
//   øverst til høyre, rader på 36 pt og seksjoner som kan legges sammen.
// Samme fil i Skjold Drive og Skjold Bilder, så de to appene ser like ut. Aksentfargen er Skjold-gull.

/** Målene (punkter). */
export const FILER = {
  /** Bredden på sidepanelet. */
  panel: 265,
  /** Luften rundt sidepanelet, og fra panelkanten inn til radene. */
  kant: 8,
  /** Høyden på knappene i toppfeltet. */
  knapp: 44,
  /** Høyden på kapselen øverst i sidepanelet. */
  panelKnapp: 40,
  /** Høyden på en rad i sidepanelet. */
  rad: 36,
  /** Fra radkanten inn til ikonet. */
  innrykk: 10,
  /** Bredden på ikonkolonnen, så teksten starter på samme linje i alle rader. */
  ikon: 22,
  /** Luften mellom ikonet og teksten. */
  ikonTekst: 10,
  /** Sidemargen i toppfeltet. */
  marg: 16,
  /** Luften over toppfeltet. Kapselen i sidepanelet står på samme midtlinje. */
  toppOver: 10,
  /** Luften under toppfeltet, ned til innholdet. */
  toppUnder: 8,
  /** Luften over sidepanelet (panelet starter litt høyere enn toppfeltet, som i Filer). */
  panelOver: 6,
};

/** Hele høyden toppfeltet tar, med luften over og under. */
export const TOPPFELT_H = FILER.toppOver + FILER.knapp + FILER.toppUnder;

/** «#rrggbb» med gjennomsiktighet. */
function rgba(hex: string, a: number): string {
  const h = hex.replace('#', '');
  if (h.length !== 6) return hex;
  const n = parseInt(h, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

/** Fyllet bak den valgte raden i sidepanelet: lysere enn glasset (mørkere i lyst tema). */
const valgtFyll = () => rgba(colors.text, 0.13);
const holdFyll = () => rgba(colors.text, 0.06);

const midt: ViewStyle = { alignItems: 'center', justifyContent: 'center' };

// ---------- Toppfeltet ----------

export type Fane = { id: string; label: string; icon: IconName; on: boolean; onPress: () => void };

export interface ToppfeltProps {
  tittel?: string;
  undertittel?: string;
  kanTilbake: boolean;
  kanFrem: boolean;
  onTilbake: () => void;
  onFrem: () => void;
  /** Fanekapselen i midten. Null når sidepanelet vises (da forsvinner den, som i Filer). */
  faner: Fane[] | null;
  /** Sidepanelknappen først i fanekapselen. */
  onPanel: () => void;
  velg?: { onPress: () => void; aktiv?: boolean };
  ikoner?: { icon: IconName; label: string; onPress: () => void; aktiv?: boolean }[];
  ekstra?: ReactNode;
  fri?: ReactNode;
  onSok: () => void;
  sokAktiv?: boolean;
}

/**
 * Toppfeltet. Venstre og høyre side er like brede (flex 1), så fanekapselen står midt i innholdet.
 * Blir det trangt, kortes tittelen av.
 */
export function Toppfelt(p: ToppfeltProps) {
  const k = FILER.knapp;
  return (
    <View style={{ height: k, marginTop: FILER.toppOver, marginBottom: FILER.toppUnder, paddingHorizontal: FILER.marg, flexDirection: 'row', alignItems: 'center', zIndex: 20 }}>
      <View style={{ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Glass radius={k / 2} interactive style={{ height: k, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 2 }}>
          <Pressable onPress={p.onTilbake} disabled={!p.kanTilbake} trykk={!hasLiquidGlass} style={[{ width: 42, height: k }, midt]} accessibilityRole="button" accessibilityLabel="Tilbake" accessibilityState={{ disabled: !p.kanTilbake }}>
            <Icon name="chevronLeft" size={22} color={p.kanTilbake ? colors.text : colors.faint} strokeWidth={2.1} />
          </Pressable>
          <Pressable onPress={p.onFrem} disabled={!p.kanFrem} trykk={!hasLiquidGlass} style={[{ width: 42, height: k }, midt]} accessibilityRole="button" accessibilityLabel="Frem" accessibilityState={{ disabled: !p.kanFrem }}>
            <Icon name="chevronRight" size={22} color={p.kanFrem ? colors.text : colors.faint} strokeWidth={2.1} />
          </Pressable>
        </Glass>
        {p.tittel ? (
          <View style={{ flexShrink: 1, minWidth: 0 }}>
            {p.undertittel ? <T size={11.5} weight="medium" color={colors.dim} numberOfLines={1}>{p.undertittel}</T> : null}
            <T weight="bold" size={p.undertittel ? 18 : 21} numberOfLines={1} style={{ letterSpacing: -0.4 }} accessibilityRole="header">{p.tittel}</T>
          </View>
        ) : null}
      </View>

      {p.faner ? (
        <Glass radius={k / 2} interactive style={{ height: k, marginHorizontal: 12, flexDirection: 'row', alignItems: 'center', padding: 4, gap: 2 }}>
          <Pressable onPress={p.onPanel} trykk={!hasLiquidGlass} style={[{ width: 40, height: k - 8 }, midt]} accessibilityRole="button" accessibilityLabel="Vis sidepanelet">
            <Icon name="sidebar" size={20} color={colors.text} />
          </Pressable>
          {p.faner.map((f) => (
            <Pressable key={f.id} onPress={f.onPress} trykk={!hasLiquidGlass} accessibilityRole="tab" accessibilityState={{ selected: f.on }} accessibilityLabel={f.label}
              style={[{ height: k - 8, paddingHorizontal: 16, borderRadius: (k - 8) / 2 }, midt, f.on && { backgroundColor: rgba(colors.bgDeep, 0.62) }]}>
              <T size={14.5} weight={f.on ? 'semibold' : 'medium'} color={f.on ? colors.gold : colors.text} numberOfLines={1}>{f.label}</T>
            </Pressable>
          ))}
        </Glass>
      ) : null}

      <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 8 }}>
        {p.velg ? (
          <GlassTrykk onPress={p.velg.onPress} radius={k / 2} style={{ height: k }} innhold={[{ height: k, paddingHorizontal: 18 }, midt]} accessibilityRole="button" accessibilityLabel={p.velg.aktiv ? 'Ferdig med å velge' : 'Velg'}>
            <T size={15} weight="semibold" color={p.velg.aktiv ? colors.gold : colors.text}>{p.velg.aktiv ? 'Ferdig' : 'Velg'}</T>
          </GlassTrykk>
        ) : null}
        {p.ikoner && p.ikoner.length ? (
          <Glass radius={k / 2} interactive style={{ height: k, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 2 }}>
            {p.ikoner.map((x) => (
              <Pressable key={x.label} onPress={x.onPress} trykk={!hasLiquidGlass} style={[{ width: 42, height: k }, midt]} accessibilityRole="button" accessibilityLabel={x.label} accessibilityState={{ selected: Boolean(x.aktiv) }}>
                <Icon name={x.icon} size={21} color={x.aktiv ? colors.gold : colors.text} />
              </Pressable>
            ))}
          </Glass>
        ) : null}
        {p.ekstra ? (
          <Glass radius={k / 2} interactive style={{ height: k, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 1 }}>{p.ekstra}</Glass>
        ) : null}
        {p.fri}
        <GlassTrykk onPress={p.onSok} radius={k / 2} style={{ width: k, height: k }} innhold={[{ width: k, height: k }, midt]} accessibilityRole="button" accessibilityLabel="Søk" accessibilityState={{ selected: Boolean(p.sokAktiv) }}>
          <Icon name="search" size={21} color={p.sokAktiv ? colors.gold : colors.text} strokeWidth={p.sokAktiv ? 2.2 : 1.9} />
        </GlassTrykk>
      </View>
    </View>
  );
}

// ---------- Sidepanelet ----------

/**
 * Det flytende glasspanelet til venstre. Øverst til høyre: en kapsel med «⋯» (`onMer`) og knappen som skjuler panelet.
 * `topp` står til venstre for kapselen (f.eks. ordmerket), `bunn` under radene (f.eks. lagring og konto).
 */
export function FilerPanel({ children, onMer, onSkjul, topp, bunn }: { children: ReactNode; onMer: () => void; onSkjul: () => void; topp?: ReactNode; bunn?: ReactNode }) {
  const k = FILER.panelKnapp;
  return (
    <Glass radius={26} style={{ width: FILER.panel, flex: 1, paddingHorizontal: FILER.kant, paddingBottom: FILER.kant }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingTop: FILER.toppOver + (FILER.knapp - k) / 2 - FILER.panelOver, paddingBottom: 10 }}>
        <View style={{ flex: 1, minWidth: 0, paddingLeft: FILER.innrykk - 2 }}>{topp}</View>
        <Glass radius={k / 2} interactive style={{ height: k, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 2 }}>
          <Pressable onPress={onMer} trykk={!hasLiquidGlass} style={[{ width: 40, height: k }, midt]} accessibilityRole="button" accessibilityLabel="Flere valg">
            <Icon name="more" size={20} color={colors.text} />
          </Pressable>
          <Pressable onPress={onSkjul} trykk={!hasLiquidGlass} style={[{ width: 40, height: k }, midt]} accessibilityRole="button" accessibilityLabel="Skjul sidepanelet">
            <Icon name="sidebar" size={20} color={colors.text} />
          </Pressable>
        </Glass>
      </View>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 12 }} showsVerticalScrollIndicator={false}>
        {children}
      </ScrollView>
      {bunn}
    </Glass>
  );
}

/** En rad i sidepanelet: ikon i aksentfarge (eller `venstre`) og tekst. Den valgte raden er en kapsel med lysere fyll. */
export function PanelRad({ ikon, venstre, tekst, valgt = false, onPress, hoyre, rolle = 'link', farge }: {
  ikon?: IconName; venstre?: ReactNode; tekst: string; valgt?: boolean; onPress: () => void; hoyre?: ReactNode; rolle?: 'link' | 'button'; farge?: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole={rolle}
      accessibilityState={{ selected: valgt }}
      accessibilityLabel={tekst}
      style={(st) => [
        { flexDirection: 'row', alignItems: 'center', gap: FILER.ikonTekst, height: FILER.rad, paddingHorizontal: FILER.innrykk, borderRadius: FILER.rad / 2 },
        valgt && { backgroundColor: valgtFyll() },
        !valgt && ((st as { hovered?: boolean }).hovered || st.pressed) && { backgroundColor: holdFyll() },
      ]}
    >
      <View style={[{ width: FILER.ikon }, midt]}>
        {venstre ?? (ikon ? <Icon name={ikon} size={19} color={colors.gold} strokeWidth={valgt ? 2.1 : 1.9} /> : null)}
      </View>
      <T size={15} weight={valgt ? 'semibold' : 'medium'} color={farge ?? colors.text} numberOfLines={1} style={{ flex: 1 }}>{tekst}</T>
      {hoyre}
    </Pressable>
  );
}

/** En seksjon som kan legges sammen: dempet overskrift og en ⌄ til høyre (peker mot høyre når den er lagt sammen). */
export function PanelSeksjon({ tittel, lukket, onVeksle, children }: { tittel: string; lukket: boolean; onVeksle: () => void; children: ReactNode }) {
  return (
    <View style={{ marginTop: 14 }}>
      <Pressable onPress={onVeksle} style={{ flexDirection: 'row', alignItems: 'center', height: 30, paddingHorizontal: FILER.innrykk }}
        accessibilityRole="button" accessibilityState={{ expanded: !lukket }} accessibilityLabel={`${tittel}, ${lukket ? 'vis' : 'skjul'}`}>
        <T size={13.5} weight="semibold" color={colors.dim} style={{ flex: 1 }}>{tittel}</T>
        <View style={{ transform: [{ rotate: lukket ? '-90deg' : '0deg' }] }}>
          <Icon name="chevronDown" size={15} color={colors.dim} strokeWidth={2.2} />
        </View>
      </Pressable>
      {lukket ? null : children}
    </View>
  );
}

/** Fargeprikken for en etikett. */
export function PanelPrikk({ farge }: { farge: string }) {
  return <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: farge }} />;
}

/** Liten forklaring i en tom seksjon. */
export function PanelHint({ children }: { children: ReactNode }) {
  return <T size={12.5} color={colors.faint} style={{ paddingHorizontal: FILER.innrykk, paddingVertical: 6 }}>{children}</T>;
}

/** Antallet nederst i en liste («11 objekter»), sentrert, med en undertekst. */
export function FilerAntall({ tekst, undertekst }: { tekst: string; undertekst?: string }) {
  return (
    <View style={{ alignItems: 'center', paddingVertical: 18, gap: 2 }}>
      <T size={13} weight="semibold" color={colors.dim}>{tekst}</T>
      {undertekst ? <T size={12} color={colors.faint}>{undertekst}</T> : null}
    </View>
  );
}

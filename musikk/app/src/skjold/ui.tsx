import { lagStil, useFarger } from '../tema';
import { select, tap } from '../haptics';
import { volumtikk } from './drag';
import { useRef, type ReactNode } from 'react';
import { useLinjedrag } from './useLinjedrag';
import { StyleSheet, View } from 'react-native';
import { Icon, type IconName } from '../components/Icon';
import { Pressable } from '../components/Trykk';
import { T } from '../components/ui';
import { fonts, radius } from '../theme';

/** Overskrift i mono, som merkelappene i Skjold-appen. */
export function Merkelapp({ children }: { children: string }) {
  const colors = useFarger();
  return <T size={11} style={{ fontFamily: fonts.mono, letterSpacing: 1.2, color: colors.textFaint, textTransform: 'uppercase' }}>{children}</T>;
}

/** En seksjon på enhetssiden: merkelapp over et kort. */
export function Seksjon({ tittel, children, hoyre }: { tittel: string; children: ReactNode; hoyre?: ReactNode }) {
  const s = useStil();
  return (
    <View style={s.seksjon}>
      <View style={s.seksjonTopp}>
        <T size={17} weight="bold" style={{ flexShrink: 1 }}>{tittel}</T>
        {hoyre}
      </View>
      {children ? <View style={s.kort}>
        <View style={{ padding: 16, gap: 14 }}>{children}</View>
      </View> : null}
    </View>
  );
}

/** Grønn prikk = svarer, grå = ikke funnet nå. */
export function StatusPrikk({ pa }: { pa: boolean }) {
  const s = useStil();
  const colors = useFarger();
  return <View style={[s.prikk, { backgroundColor: pa ? colors.ok : colors.textFaint }]} accessibilityLabel={pa ? 'Tilkoblet' : 'Ikke tilkoblet'} />;
}

/** Ikonet for en Skjold-modell. */
export function produktIkon(produkt?: string): IconName {
  switch ((produkt ?? '').toLowerCase()) {
    case 'touch': return 'phone';
    case 'core': return 'server';
    case 'rost': return 'mic';
    default: return 'speaker';
  }
}

/**
 * Volum som en linje du drar i (0–100). Verdien sendes underveis (`onEndre`) og når du slipper (`onSlipp`).
 * Tilgjengelighet: øk/reduser med 5.
 */
export function VolumLinje({ rom, verdi, onEndre, onAvbryt, onSlipp, deaktivert, demping }: {
  demping?: { aktiv: boolean; bytt: () => void };
  rom?: string; verdi: number; onAvbryt?: () => void; onEndre?: (v: number) => void; onSlipp: (v: number) => void; deaktivert?: boolean }) {
  const s = useStil();
  const colors = useFarger();
  const sist = useRef({ v: 0, tid: 0 });
  const drag = useLinjedrag(100, deaktivert ? undefined : onSlipp, v => {
    const tid = Date.now();
    if (volumtikk(sist.current.v, v, tid - sist.current.tid)) {
      sist.current = { v, tid };
      select();
    }
    onEndre?.(v);
  }, v => { sist.current = { v, tid: 0 }; }, onAvbryt);
  const v = drag.verdi ?? verdi;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, opacity: deaktivert ? 0.5 : 1 }}>
      {demping ? <Pressable style={s.sirkel} accessibilityRole="button"
        accessibilityLabel={demping.aktiv ? 'Slå på lyden' : 'Demp lyden'}
        disabled={deaktivert} onPress={() => { tap(); demping.bytt(); }}>
        <Icon name={demping.aktiv || v === 0 ? 'mute' : 'volume'} size={20} color={colors.text} />
      </Pressable> : <Icon name={v === 0 ? 'mute' : 'volume'} size={18} color={colors.textDim} />}
      <View
        style={s.romlinje}
        {...drag.handlers}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={rom ? "Volum i " + rom : "Volum"}
        accessibilityValue={{ min: 0, max: 100, now: v }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        accessibilityState={{ disabled: deaktivert }}
        onAccessibilityAction={(e) => !deaktivert && onSlipp(Math.max(0, Math.min(100, v + (e.nativeEvent.actionName === 'increment' ? 5 : -5))))}
      >
        <View pointerEvents="none" style={[s.spor, !rom && { height: 8, borderRadius: 4 }]}>
          <View style={[s.fyll, { width: `${v}%`, backgroundColor: rom ? colors.text : colors.gold }]} />
        </View>
        <View pointerEvents="none" style={{ position: 'absolute', left: `${v}%`, marginLeft: -7, width: 14, height: 14, borderRadius: 7, backgroundColor: colors.text }} />
      </View>
      {demping ? <View style={s.sirkel}>
        <T size={14} color={colors.gold} numberOfLines={1} adjustsFontSizeToFit style={{ fontFamily: fonts.mono }}>{v}%</T>
      </View> : <T size={12} style={{ fontFamily: fonts.mono, color: rom ? colors.textDim : colors.gold, width: rom ? 30 : 42, textAlign: 'right' }}>{v}{!rom && '%'}</T>}
    </View>
  );
}

/** Rad med tekst til venstre og noe til høyre (bryter, knapp, verdi). */
export function Linje({ tittel, under, children }: { tittel: string; under?: string; children?: ReactNode }) {
  const colors = useFarger();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 }}>
      <View style={{ flex: 1, gap: 2 }}>
        <T size={14} weight="medium">{tittel}</T>
        {under ? <T size={12} color={colors.textDim}>{under}</T> : null}
      </View>
      {children}
    </View>
  );
}

export const useSkjoldStil = lagStil(colors => StyleSheet.create({
  input: { height: 46, borderRadius: radius.md, backgroundColor: colors.bg, color: colors.text, paddingHorizontal: 12, fontFamily: fonts.regular, fontSize: 15, borderWidth: 1, borderColor: colors.line },
  feil: { color: colors.danger },
  rad: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
}));

const useStil = lagStil(colors => StyleSheet.create({
  seksjon: { marginHorizontal: 16, marginTop: 20, gap: 8 },
  seksjonTopp: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 4 },
  kort: { backgroundColor: colors.surface, borderRadius: 22, overflow: 'hidden' },
  prikk: { width: 8, height: 8, borderRadius: 4 },
  sirkel: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface3 },
  romlinje: { flex: 1, height: 44, justifyContent: 'center' },
  spor: { height: 6, borderRadius: 3, backgroundColor: colors.text + '38', overflow: 'hidden' },
  fyll: { position: 'absolute', left: 0, top: 0, bottom: 0, backgroundColor: colors.teal },
}));

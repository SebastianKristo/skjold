import { useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { StyleSheet, View, type GestureResponderEvent } from 'react-native';
import { Icon, type IconName } from '../components/Icon';
import { T } from '../components/ui';
import { Glass } from '../components/Glass';
import { colors, fonts, radius } from '../theme';

// Små byggeklosser for Skjold-fanen. Fargene kommer fra theme.ts; kortene er Liquid Glass på iOS 26 (Glass faller
// tilbake til en vanlig flate ellers).

/** Overskrift i mono, som merkelappene i Skjold-appen. */
export function Merkelapp({ children }: { children: string }) {
  return <T size={11} style={{ fontFamily: fonts.mono, letterSpacing: 1.2, color: colors.textFaint, textTransform: 'uppercase' }}>{children}</T>;
}

/** En seksjon på enhetssiden: merkelapp over et glasskort. */
export function Seksjon({ tittel, children, hoyre }: { tittel: string; children: ReactNode; hoyre?: ReactNode }) {
  return (
    <View style={s.seksjon}>
      <View style={s.seksjonTopp}>
        <Merkelapp>{tittel}</Merkelapp>
        {hoyre}
      </View>
      <Glass radius={radius.lg} style={s.kort}>
        <View style={{ padding: 14, gap: 12 }}>{children}</View>
      </Glass>
    </View>
  );
}

/** Grønn prikk = svarer, grå = ikke funnet nå. */
export function StatusPrikk({ pa }: { pa: boolean }) {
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
export function VolumLinje({ rom, verdi, onEndre, onSlipp, deaktivert }: { rom?: string; verdi: number; onEndre?: (v: number) => void; onSlipp: (v: number) => void; deaktivert?: boolean }) {
  const ref = useRef<ComponentRef<typeof View>>(null);
  const venstre = useRef(0);
  const [bredde, setBredde] = useState(1);
  const [drar, setDrar] = useState<number | null>(null);
  const start = useRef({ x: 0, y: 0 });
  const v = drar ?? verdi;
  const ved = (e: GestureResponderEvent) => Math.round(Math.max(0, Math.min(1, (e.nativeEvent.pageX - venstre.current) / Math.max(1, bredde))) * 100);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, opacity: deaktivert ? 0.5 : 1 }}>
      <Icon name={v === 0 ? 'mute' : 'volume'} size={18} color={colors.textDim} />
      <View
        ref={ref}
        style={rom ? s.romlinje : s.linje}
        onLayout={(e) => { setBredde(e.nativeEvent.layout.width); ref.current?.measure((_x, _y, _w, _h, px) => { venstre.current = px; }); }}
        onStartShouldSetResponder={e => {
          start.current = { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY };
          return !deaktivert && !rom;
        }}
        onMoveShouldSetResponder={e => {
          const dx = Math.abs(e.nativeEvent.pageX - start.current.x);
          const dy = Math.abs(e.nativeEvent.pageY - start.current.y);
          return !deaktivert && (!rom || (dx > 5 && dx > dy));
        }}
        onResponderTerminate={() => setDrar(null)}
        onResponderTerminationRequest={() => false}
        onResponderGrant={(e) => ref.current?.measure((_x, _y, _w, _h, px) => { venstre.current = px; const x = ved(e); setDrar(x); onEndre?.(x); })}
        onResponderMove={(e) => { const x = ved(e); setDrar(x); onEndre?.(x); }}
        onResponderRelease={(e) => { const x = ved(e); setDrar(null); onSlipp(x); }}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={rom ? "Volum i " + rom : "Volum"}
        accessibilityValue={{ min: 0, max: 100, now: v }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        accessibilityState={{ disabled: deaktivert }}
        onAccessibilityAction={(e) => !deaktivert && onSlipp(Math.max(0, Math.min(100, v + (e.nativeEvent.actionName === 'increment' ? 5 : -5))))}
      >
        <View pointerEvents="none" style={rom ? s.spor : StyleSheet.absoluteFill}>
          <View style={[s.fyll, rom && { backgroundColor: colors.text }, { width: `${v}%` }]} />
        </View>
      </View>
      <T size={12} style={{ fontFamily: fonts.mono, color: colors.textDim, width: 30, textAlign: 'right' }}>{v}</T>
    </View>
  );
}

/** Rad med tekst til venstre og noe til høyre (bryter, knapp, verdi). */
export function Linje({ tittel, under, children }: { tittel: string; under?: string; children?: ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <View style={{ flex: 1, gap: 2 }}>
        <T size={15}>{tittel}</T>
        {under ? <T size={12} color={colors.textDim}>{under}</T> : null}
      </View>
      {children}
    </View>
  );
}

export const skjoldStil = StyleSheet.create({
  input: { height: 46, borderRadius: radius.md, backgroundColor: colors.bg, color: colors.text, paddingHorizontal: 12, fontFamily: fonts.regular, fontSize: 15, borderWidth: 1, borderColor: colors.line },
  feil: { color: colors.danger },
  rad: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});

const s = StyleSheet.create({
  seksjon: { marginHorizontal: 16, marginTop: 20, gap: 8 },
  seksjonTopp: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 4 },
  kort: { overflow: 'hidden' },
  prikk: { width: 8, height: 8, borderRadius: 4 },
  romlinje: { flex: 1, height: 44, justifyContent: 'center' },
  spor: { height: 6, borderRadius: 3, backgroundColor: colors.text + '38', overflow: 'hidden' },
  linje: { flex: 1, height: 28, borderRadius: 14, backgroundColor: colors.surface3, overflow: 'hidden', justifyContent: 'center' },
  fyll: { position: 'absolute', left: 0, top: 0, bottom: 0, backgroundColor: colors.gold },
});

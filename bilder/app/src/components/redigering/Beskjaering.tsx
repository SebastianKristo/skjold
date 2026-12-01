import { memo, useMemo, useRef } from 'react';
import { PanResponder, StyleSheet, View } from 'react-native';
import { dragHjorne, flyttUtsnitt, type Hjorne, type Utsnitt } from '../../redigering/justering';
import { dunk } from './Hjul';

// Rammen i «Beskjær»: mørkt utenfor, tredjedelslinjer inni, hjørnehåndtak du drar i, og dra midt i rammen for å flytte.
// `bredde`/`hoyde` er størrelsen bildet er tegnet i (hele det orienterte bildet).

const HANDTAK = 44;

function useDrag(onMove: (dx: number, dy: number) => void, onStart: () => void, onEnd: () => void) {
  const ref = useRef({ onMove, onStart, onEnd });
  ref.current = { onMove, onStart, onEnd };
  return useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: () => ref.current.onStart(),
    onPanResponderMove: (_e, g) => ref.current.onMove(g.dx, g.dy),
    onPanResponderRelease: () => ref.current.onEnd(),
    onPanResponderTerminate: () => ref.current.onEnd(),
  }), []);
}

function Hjornet({ hj, x, y, start, flytt, slutt }: { hj: Hjorne; x: number; y: number; start: () => void; flytt: (hj: Hjorne, dx: number, dy: number) => void; slutt: () => void }) {
  const pan = useDrag((dx, dy) => flytt(hj, dx, dy), start, slutt);
  const venstre = hj === 'tv' || hj === 'nv';
  const topp = hj === 'tv' || hj === 'th';
  return (
    <View {...pan.panHandlers} style={[s.handtak, { left: x - HANDTAK / 2, top: y - HANDTAK / 2, cursor: venstre === topp ? 'nwse-resize' : 'nesw-resize' } as never]}>
      <View pointerEvents="none" style={[s.vinkel, {
        left: venstre ? HANDTAK / 2 - 3 : undefined, right: venstre ? undefined : HANDTAK / 2 - 3,
        top: topp ? HANDTAK / 2 - 3 : undefined, bottom: topp ? undefined : HANDTAK / 2 - 3,
        borderLeftWidth: venstre ? 3.5 : 0, borderRightWidth: venstre ? 0 : 3.5,
        borderTopWidth: topp ? 3.5 : 0, borderBottomWidth: topp ? 0 : 3.5,
      }]} />
    </View>
  );
}

export const Beskjaering = memo(function Beskjaering({ utsnitt, bredde, hoyde, ratio, bildeW, bildeH, onChange, onStart, onSlutt }: {
  utsnitt: Utsnitt; bredde: number; hoyde: number; ratio: number | null; bildeW: number; bildeH: number; onChange: (u: Utsnitt) => void;
  /** Fingeren kom og gikk: bildet kan tegnes enklere mens du drar. */
  onStart?: () => void; onSlutt?: () => void;
}) {
  const fra = useRef(utsnitt);
  const naa = useRef(utsnitt);
  naa.current = utsnitt;
  const start = () => { fra.current = naa.current; onStart?.(); };
  const slutt = () => { onSlutt?.(); dunk(); };
  const flytt = (hj: Hjorne, dx: number, dy: number) => onChange(dragHjorne(fra.current, hj, dx / bredde, dy / hoyde, ratio, bildeW, bildeH));
  const kropp = useDrag((dx, dy) => onChange(flyttUtsnitt(fra.current, dx / bredde, dy / hoyde)), start, slutt);

  const x = utsnitt.x * bredde;
  const y = utsnitt.y * hoyde;
  const w = utsnitt.w * bredde;
  const h = utsnitt.h * hoyde;
  return (
    <View style={{ position: 'absolute', left: 0, top: 0, width: bredde, height: hoyde }}>
      {/* Mørkt utenfor rammen. */}
      <View pointerEvents="none" style={[s.utenfor, { left: 0, top: 0, width: bredde, height: y }]} />
      <View pointerEvents="none" style={[s.utenfor, { left: 0, top: y + h, width: bredde, height: Math.max(0, hoyde - y - h) }]} />
      <View pointerEvents="none" style={[s.utenfor, { left: 0, top: y, width: x, height: h }]} />
      <View pointerEvents="none" style={[s.utenfor, { left: x + w, top: y, width: Math.max(0, bredde - x - w), height: h }]} />
      <View {...kropp.panHandlers} style={[s.ramme, { left: x, top: y, width: w, height: h, cursor: 'move' } as never]}>
        <View pointerEvents="none" style={[s.linjeV, { left: '33.33%' }]} />
        <View pointerEvents="none" style={[s.linjeV, { left: '66.66%' }]} />
        <View pointerEvents="none" style={[s.linjeH, { top: '33.33%' }]} />
        <View pointerEvents="none" style={[s.linjeH, { top: '66.66%' }]} />
      </View>
      <Hjornet hj="tv" x={x} y={y} start={start} flytt={flytt} slutt={slutt} />
      <Hjornet hj="th" x={x + w} y={y} start={start} flytt={flytt} slutt={slutt} />
      <Hjornet hj="nv" x={x} y={y + h} start={start} flytt={flytt} slutt={slutt} />
      <Hjornet hj="nh" x={x + w} y={y + h} start={start} flytt={flytt} slutt={slutt} />
    </View>
  );
});

const s = StyleSheet.create({
  utenfor: { position: 'absolute', backgroundColor: 'rgba(0,0,0,0.62)' },
  ramme: { position: 'absolute', borderWidth: 1, borderColor: 'rgba(255,255,255,0.9)' },
  linjeV: { position: 'absolute', top: 0, bottom: 0, width: StyleSheet.hairlineWidth, backgroundColor: 'rgba(255,255,255,0.45)' },
  linjeH: { position: 'absolute', left: 0, right: 0, height: StyleSheet.hairlineWidth, backgroundColor: 'rgba(255,255,255,0.45)' },
  handtak: { position: 'absolute', width: HANDTAK, height: HANDTAK },
  vinkel: { position: 'absolute', width: 22, height: 22, borderColor: '#fff' },
});

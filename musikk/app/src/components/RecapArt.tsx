import { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Polygon, Rect, Stop } from 'react-native-svg';

// Grafikken i Klang Recap: et vridd bånd med skannelinjer, en pikseltunnel og piksel-trapper.
// Alt tegnes med SVG ut fra enkle formler, så det skalerer til alle skjermer.

type P = [number, number];
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const mix = (a: string, b: string, t: number) => {
  const [r1, g1, b1] = hex(a);
  const [r2, g2, b2] = hex(b);
  return `rgb(${Math.round(lerp(r1, r2, t))},${Math.round(lerp(g1, g2, t))},${Math.round(lerp(b1, b2, t))})`;
};
const ramp = (stops: string[], t: number) => {
  const x = Math.min(0.9999, Math.max(0, t)) * (stops.length - 1);
  const i = Math.floor(x);
  return mix(stops[i], stops[i + 1], x - i);
};
const bez = (p: P[], t: number): P => {
  const u = 1 - t;
  return [
    u * u * u * p[0][0] + 3 * u * u * t * p[1][0] + 3 * u * t * t * p[2][0] + t * t * t * p[3][0],
    u * u * u * p[0][1] + 3 * u * u * t * p[1][1] + 3 * u * t * t * p[2][1] + t * t * t * p[3][1],
  ];
};

/**
 * Et bånd som vrir seg gjennom bildet. Forsiden får fargeskalaen `front`, baksiden `back`,
 * og tynne mørke linjer på tvers gir den trykte, «skannede» følelsen.
 */
export const Ribbon = memo(function Ribbon({
  width, height, path, front, back, thickness = 0.22, twists = 1.5, segments = 90,
}: { width: number; height: number; path: P[]; front: string[]; back: string[]; thickness?: number; twists?: number; segments?: number }) {
  const pts = path.map(([x, y]) => [x * width, y * height] as P);
  const W = thickness * Math.min(width, height) * 1.6;
  const polys: { pts: string; fill: string }[] = [];
  for (let i = 0; i < segments; i++) {
    const t0 = i / segments, t1 = (i + 1) / segments;
    const quad: P[] = [];
    let wMid = 0;
    for (const [t, side] of [[t0, 1], [t1, 1], [t1, -1], [t0, -1]] as [number, number][]) {
      const c = bez(pts, t);
      const d = bez(pts, Math.min(1, t + 0.002));
      const e = bez(pts, Math.max(0, t - 0.002));
      const dx = d[0] - e[0], dy = d[1] - e[1];
      const len = Math.hypot(dx, dy) || 1;
      const w = Math.cos(Math.PI * twists * t) * W * (0.55 + 0.45 * Math.sin(Math.PI * t));
      wMid += w / 4;
      quad.push([c[0] + (-dy / len) * (w / 2) * side, c[1] + (dx / len) * (w / 2) * side]);
    }
    const shade = Math.abs(wMid) / W; // smal = sett fra kanten = mørkere
    const base = wMid >= 0 ? ramp(front, t0) : ramp(back, t0);
    const fill = mix('#000000', base.startsWith('rgb') ? rgbToHex(base) : base, 0.55 + 0.45 * Math.min(1, shade * 1.8));
    // Hver tredje stripe litt mørkere: skannelinjer.
    polys.push({ pts: quad.map((p) => p.join(',')).join(' '), fill: i % 3 === 0 ? mix("#000000", rgbToHex(fill), 0.82) : fill });
  }
  return (
    <Svg width={width} height={height} style={StyleSheet.absoluteFill} pointerEvents="none">
      {polys.map((p, i) => <Polygon key={i} points={p.pts} fill={p.fill} stroke={p.fill} strokeWidth={0.6} />)}
    </Svg>
  );
});

function rgbToHex(rgb: string) {
  if (rgb.startsWith('#')) return rgb;
  const [r, g, b] = rgb.replace(/[^\d,]/g, '').split(',').map(Number);
  return `#${[r, g, b].map((x) => x.toString(16).padStart(2, '0')).join('')}`;
}

/** Firkanter i firkanter med avskårne hjørner, fra lyst ytterst til nesten svart i midten. */
export const Tunnel = memo(function Tunnel({ width, height, colors, rings = 16 }: { width: number; height: number; colors: string[]; rings?: number }) {
  const out: { pts: string; fill: string }[] = [];
  const cx = width / 2, cy = height * 0.55;
  for (let k = 0; k < rings; k++) {
    const t = k / (rings - 1);
    const w = lerp(width * 1.05, width * 0.12, Math.pow(t, 0.8)) / 2;
    const h = lerp(height * 1.05, height * 0.1, Math.pow(t, 0.8)) / 2;
    const c = Math.min(w, h) * 0.38; // avskåret hjørne
    const step = c / 3;
    // Trappetrinn i hjørnene, som pikselgrafikk.
    const corner = (sx: number, sy: number): P[] => [
      [cx + sx * w, cy + sy * (h - c)],
      [cx + sx * (w - step), cy + sy * (h - c)],
      [cx + sx * (w - step), cy + sy * (h - c + step)],
      [cx + sx * (w - 2 * step), cy + sy * (h - c + step)],
      [cx + sx * (w - 2 * step), cy + sy * (h - c + 2 * step)],
      [cx + sx * (w - c), cy + sy * (h - c + 2 * step)],
      [cx + sx * (w - c), cy + sy * h],
    ];
    const tr = corner(1, -1), br = corner(1, 1).reverse(), bl = corner(-1, 1), tl = corner(-1, -1).reverse();
    const poly = [...tl.reverse(), ...tr, ...br, ...bl.reverse()];
    out.push({ pts: poly.map((p) => p.join(',')).join(' '), fill: ramp(colors, t) });
  }
  return (
    <Svg width={width} height={height} style={StyleSheet.absoluteFill} pointerEvents="none">
      {out.map((p, i) => <Polygon key={i} points={p.pts} fill={p.fill} />)}
    </Svg>
  );
});

/** Pikseltrapper langs kanten: søyler av ruter som går opp og ned, med fargeovergang. */
export const PixelSteps = memo(function PixelSteps({ width, height, colors, edge, cell = 16, depth = 7 }: { width: number; height: number; colors: string[]; edge: 'top' | 'bottom'; cell?: number; depth?: number }) {
  const cols = Math.ceil(width / cell);
  const rects: { x: number; y: number; fill: string }[] = [];
  for (let c = 0; c < cols; c++) {
    // Trekantbølge: dyp i kantene, grunn på midten — som en trapp mot midten.
    const u = Math.abs((c / (cols - 1)) * 2 - 1);
    const n = Math.max(1, Math.round(1 + u * (depth - 1)));
    for (let r = 0; r < n; r++) {
      const y = edge === 'top' ? r * cell : height - (r + 1) * cell;
      rects.push({ x: c * cell, y, fill: ramp(colors, r / Math.max(1, depth - 1)) });
    }
  }
  return (
    <Svg width={width} height={height} style={StyleSheet.absoluteFill} pointerEvents="none">
      {rects.map((r, i) => <Rect key={i} x={r.x} y={r.y} width={cell + 0.5} height={cell + 0.5} fill={r.fill} />)}
    </Svg>
  );
});

/** Svak mørk toning over grafikken, så teksten under alltid er lesbar. */
export function Fade({ width, height, color, from = 0.35, to = 0.75 }: { width: number; height: number; color: string; from?: number; to?: number }) {
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Svg width={width} height={height}>
        <Defs>
          <LinearGradient id="f" x1="0" y1="0" x2="0" y2="1">
            <Stop offset={from} stopColor={color} stopOpacity={0} />
            <Stop offset={to} stopColor={color} stopOpacity={1} />
          </LinearGradient>
        </Defs>
        <Rect x={0} y={0} width={width} height={height} fill="url(#f)" />
      </Svg>
    </View>
  );
}

import React from 'react';
import { ICON_BARS, ICON_VARIANTS } from './brand.mjs';

// Appikonene: Skjold-merket i tre fargevarianter. Mørk (b) er standard.
// Nøklene er de samme som før, så et lagret ikonvalg peker fortsatt på et gyldig ikon.
export const APP_ICONS = Object.fromEntries(Object.entries(ICON_VARIANTS).map(([k, v]) => [k, v.label]));

export function AppIcon({ variant = 'b', size = 30 }) {
  const v = ICON_VARIANTS[variant] || ICON_VARIANTS.b;
  return <svg width={size} height={size} viewBox="0 0 64 64" style={{ display: 'block', flex: 'none' }}>
    <rect width="64" height="64" rx="14.25" fill={v.bg} />
    {ICON_BARS.map((b, i) => <rect key={i} x={b.x} y={b.y} width={b.w} height={b.h} rx={b.rx} fill={b.mid ? v.mid : v.bar} />)}
  </svg>;
}

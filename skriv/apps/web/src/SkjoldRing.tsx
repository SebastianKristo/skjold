// Skjold-ringen rundt profilbilder: fem buer (72° hver, 7° åpning), første bue sentrert øverst.
// Felles for hele appen. I malene (template.html) brukes den som <sk-avatar size="26" initials="…" color="…">.
import React from 'react';

export const RING_COLORS = ['#f0c46a', '#e0705a', '#b04a9a', '#7a8cff', '#5fb3a1'];

// conic-gradient fra -36°: bue i går fra 72·i + 3,5° til 72·i + 68,5°, og åpningene er gjennomsiktige (7°).
export const RING_GRADIENT = 'conic-gradient(from -36deg, transparent 0deg 3.5deg, ' + RING_COLORS.map((c, i) => {
  const a = 72 * i;
  return `${c} ${a + 3.5}deg ${a + 68.5}deg, transparent ${a + 68.5}deg ${i === 4 ? 360 : a + 75.5}deg`;
}).join(', ') + ')';

// Ringtykkelse og luft mellom ring og bilde, i px.
export const ringWidth = (px: number) => Math.max(2, Math.round(px / 18));
export const ringGap = (px: number) => Math.max(1.5, Math.round(px / 28));

type Props = {
  size?: number | string;
  initials?: string;
  color?: string;
  src?: string;
  title?: string;
  // Bakgrunnsfargen bak ringen (luften mellom ring og bilde).
  bg?: string;
  fontSize?: number | string;
  style?: React.CSSProperties;
  onClick?: (e: React.MouseEvent) => void;
};

export function SkjoldAvatar({ size = 28, initials = '', color = 'var(--k8d8982,#8d8982)', src = '', title, bg = 'var(--kfff,#fff)', fontSize, style, onClick }: Props) {
  const px = Number(size) || 28;
  const w = ringWidth(px), gap = ringGap(px);
  // Luften tegnes som skygge i bakgrunnsfargen innenfor polstringen, så ringen blir w px tykk.
  const pad = w + gap, inner = px - 2 * pad;
  const fs = Number(fontSize) || Math.max(8, Math.round(inner * 0.4));
  return (
    <div title={title} onClick={onClick} data-skjold-ring=""
      style={{ width: px, height: px, borderRadius: '50%', padding: pad, boxSizing: 'border-box', background: RING_GRADIENT, flex: 'none', cursor: onClick ? 'pointer' : undefined, ...style }}>
      <div style={{
        width: '100%', height: '100%', borderRadius: '50%', overflow: 'hidden', boxShadow: `0 0 0 ${gap}px ${bg}`,
        background: color, color: '#fff', fontSize: fs, fontWeight: 600, lineHeight: 1,
        display: 'flex', alignItems: 'center', justifyContent: 'center', userSelect: 'none'
      }}>
        {src ? <img src={src} alt="" referrerPolicy="no-referrer" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} /> : initials}
      </div>
    </div>
  );
}

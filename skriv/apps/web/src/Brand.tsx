// Skjold-merket og ordmerket «SKJOLD Skriv». Fargene følger temaet: --brand-bar er strekene
// (lyse på mørk bakgrunn, mørke på lys), den midterste streken er alltid gull.
import React from 'react';

// Fem avrundede stolper som henger fra en felles topp (proporsjoner fra det offisielle Skjold-merket):
// i en 28 høy boks er de 5,25 brede med 8,75 mellom starten på hver, og høydene 14, 21, 28, 21, 14.
export const MARK_W = 40.25;
export const MARK_H = 28;
export const MARK_BARS = [14, 21, 28, 21, 14].map((h, i) => ({ x: i * 8.75, y: 0, h }));

export function SkjoldMark({ height = 20, bar = 'var(--brand-bar,#0b0b0c)', gold = '#d9a441' }: { height?: number; bar?: string; gold?: string }) {
  return (
    <svg width={(height * MARK_W) / MARK_H} height={height} viewBox={`0 0 ${MARK_W} ${MARK_H}`} aria-hidden="true" style={{ flex: 'none', display: 'block' }}>
      {MARK_BARS.map((b, i) => <rect key={i} x={b.x} y={b.y} width={5.25} height={b.h} rx={2.625} fill={i === 2 ? gold : bar} />)}
    </svg>
  );
}

export function Wordmark({ size = 15 }: { size?: number }) {
  return (
    <div aria-label="Skjold Skriv" style={{ display: 'flex', alignItems: 'baseline', gap: size * 0.4, fontFamily: "'Sora',sans-serif", lineHeight: 1, whiteSpace: 'nowrap' }}>
      <span style={{ fontWeight: 600, fontSize: size * 0.9, letterSpacing: '3.5px', color: 'var(--ink, currentColor)' }}>SKJOLD</span>
      <span style={{ fontWeight: 300, fontSize: size, color: 'var(--brand-gold,#d9a441)' }}>Skriv</span>
    </div>
  );
}

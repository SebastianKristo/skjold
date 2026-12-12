// App-ikonet til Skjold Skriv, Skjold-merket og ordmerket «SKJOLD Skriv».
// Skjold-merket brukes på «Logg inn med Skjold». Fargene følger temaet: --brand-bar er strekene
// (lyse på mørk bakgrunn, mørke på lys), den midterste streken er alltid gull.
import React, { useId } from 'react';

// App-ikonet (samme tegning som merke/skjold-skriv-ikon.svg, fra merke/logoer.mjs; valgt 12.12.2026): to ark, gull bak og
// indigo foran, med en stor hvit Σ, på en mørk flis. id-ene får en forstavelse, så flere ikoner kan stå på samme side.
export function SkrivIkon({ size = 24 }: { size?: number }) {
  const p = 'skriv-ikon-' + useId().replace(/[^a-zA-Z0-9]/g, '') + '-';
  return (
    <svg width={size} height={size} viewBox="0 0 1024 1024" aria-hidden="true" style={{ flex: 'none', display: 'block' }}>
      <defs>
        <linearGradient id={p + 'bg'} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#26262a" /><stop offset="1" stopColor="#0b0b0c" /></linearGradient>
      </defs>
      <rect width="1024" height="1024" rx="230" fill={`url(#${p}bg)`} />
      <rect x="5" y="5" width="1014" height="1014" rx="225" fill="none" stroke="#fff" strokeOpacity=".08" strokeWidth="10" />
      <g transform="scale(5.12)">
        <rect x="40" y="46" width="96" height="120" rx="18" fill="#f0c46a" fillOpacity=".6" />
        <rect x="64" y="34" width="96" height="124" rx="18" fill="#7a8cff" fillOpacity=".95" />
        <path d="M136 64 H90 L118 96 L90 128 H136" fill="none" stroke="#f2f2ee" strokeWidth="11" strokeLinecap="round" strokeLinejoin="round" />
      </g>
    </svg>
  );
}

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

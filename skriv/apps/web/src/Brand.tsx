// App-ikonet til Skjold Skriv, Skjold-merket og ordmerket «SKJOLD Skriv».
// Skjold-merket brukes på «Logg inn med Skjold». Fargene følger temaet: --brand-bar er strekene
// (lyse på mørk bakgrunn, mørke på lys), den midterste streken er alltid gull.
import React, { useId } from 'react';

// App-ikonet (samme tegning som merke/skjold-skriv-ikon.svg): flis med gradient, fire stolper og en penn.
export function SkrivIkon({ size = 24 }: { size?: number }) {
  const g = 'skriv-ikon-' + useId().replace(/[^a-zA-Z0-9]/g, '');
  return (
    <svg width={size} height={size} viewBox="0 0 200 200" aria-hidden="true" style={{ flex: 'none', display: 'block' }}>
      <defs>
        <linearGradient id={g} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#7a8cff" stopOpacity=".38" />
          <stop offset=".55" stopColor="#18181a" />
          <stop offset="1" stopColor="#0b0b0c" />
        </linearGradient>
      </defs>
      <rect width="200" height="200" rx="46" fill="#0b0b0c" />
      <rect width="200" height="200" rx="46" fill={`url(#${g})`} />
      <rect x="1" y="1" width="198" height="198" rx="45" fill="none" stroke="#fff" strokeOpacity=".08" strokeWidth="2" />
      <rect x="44.5" y="44" width="15" height="44" rx="7.5" fill="#f2f2ee" />
      <rect x="68.5" y="44" width="15" height="66" rx="7.5" fill="#f2f2ee" />
      <rect x="116.5" y="44" width="15" height="66" rx="7.5" fill="#f2f2ee" />
      <rect x="140.5" y="44" width="15" height="44" rx="7.5" fill="#f2f2ee" />
      <path d="M92.5 51.5 a7.5 7.5 0 0 1 15 0 V112 L100 134 L92.5 112 Z" fill="#7a8cff" />
      <path d="M100 96 V128" stroke="#18181a" strokeWidth="2.6" strokeLinecap="round" />
      <circle cx="100" cy="98" r="3.6" fill="#18181a" />
      <path d="M108 146 q14 -8 26 0 t26 0" stroke="#7a8cff" strokeWidth="5" fill="none" strokeLinecap="round" opacity=".9" />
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

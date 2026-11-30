// App-ikonet til Skjold Skriv, Skjold-merket og ordmerket «SKJOLD Skriv».
// Skjold-merket brukes på «Logg inn med Skjold». Fargene følger temaet: --brand-bar er strekene
// (lyse på mørk bakgrunn, mørke på lys), den midterste streken er alltid gull.
import React, { useId } from 'react';

// App-ikonet (samme tegning som merke/skjold-skriv-ikon.svg, fra merke/logoer.mjs): en fylt fyllepennspiss i indigo og
// lilla med en gyllen blekkstrek, på en mørk flis med skygge og glans. id-ene får en forstavelse, så flere ikoner kan
// stå på samme side.
export function SkrivIkon({ size = 24 }: { size?: number }) {
  const p = 'skriv-ikon-' + useId().replace(/[^a-zA-Z0-9]/g, '') + '-';
  const u = (id: string) => `url(#${p}${id})`;
  const penn = 'M512,190 C620,300 700,420 700,560 L620,700 L548,700 L548,560 A36,36 0 1 0 476,560 L476,700 L404,700 L324,560 C324,420 404,300 512,190 Z';
  return (
    <svg width={size} height={size} viewBox="0 0 1024 1024" aria-hidden="true" style={{ flex: 'none', display: 'block' }}>
      <defs>
        <filter id={p + 'sh'} x="-30%" y="-30%" width="160%" height="170%"><feDropShadow dx="0" dy="18" stdDeviation="18" floodColor="#000" floodOpacity=".45" /></filter>
        <linearGradient id={p + 'gl'} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff" stopOpacity=".45" /><stop offset=".5" stopColor="#fff" stopOpacity=".04" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></linearGradient>
        <linearGradient id={p + 's1'} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#a5b4ff" /><stop offset="1" stopColor="#6a5cff" /></linearGradient>
        <linearGradient id={p + 's2'} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#4a46c9" /><stop offset="1" stopColor="#33309a" /></linearGradient>
        <linearGradient id={p + 'bg'} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#151735" /><stop offset="1" stopColor="#0b0c1f" /></linearGradient>
      </defs>
      <rect width="1024" height="1024" rx="230" fill={u('bg')} />
      <g filter={u('sh')}><path d={penn} fill={u('s1')} /><path d={penn} fill={u('gl')} /></g>
      <rect x="404" y="720" width="216" height="70" rx="22" fill={u('s2')} filter={u('sh')} />
      <path d="M300,850 C400,800 470,900 560,850 S700,820 740,840" fill="none" stroke="#F0C46A" strokeWidth="30" strokeLinecap="round" />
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

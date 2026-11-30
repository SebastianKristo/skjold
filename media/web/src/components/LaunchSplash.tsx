import { useEffect, useState, type CSSProperties } from 'react';

/*
 * Oppstartsanimasjonen «Vifte» – lik på alle klienter (Apple: Shared/Design/LaunchAnimation.swift,
 * Android: LaunchSplash.kt). Vises én gang per sideinnlasting, aldri ved navigasjon.
 *  1. Nesten svart bakgrunn med en svak, pustende lilla glød bak logoen.
 *  2. De fem trekantene kommer én etter én (80 ms mellom), bakerst først: hver starter stablet på den gule,
 *     litt mindre (0,92) og gjennomsiktig, og glir på plass (420 ms, myk fjær). Når den lander, blomstrer en
 *     glød i dens egen farge bak den og sloknes til en svak glorie.
 *  3. Når den hvite lander: ett mykt, diagonalt lysstreif over hele logoen (450 ms).
 *  3b. Navnet SKJOLD glir opp og tones inn under logoen (fra 560 ms, 520 ms).
 *  4. Holder til 1,44 s, så vokser logoen litt (1 → 1,05) og tones ut mens appen kommer frem (350 ms).
 * Er appen ikke klar, puster glorien videre til den er det (maks 4 s). Redusert bevegelse: statisk logo, rask toning.
 * index.html har en statisk kopi av første bilde (#boot-splash), så det aldri blinker hvitt før React er i gang.
 */

/** Timing in ms (same values on Apple and Android). */
export const SPLASH = {
  stagger: 80,
  glide: 420,
  sweepStart: 740,
  sweep: 450,
  holdEnd: 1440,
  exit: 350,
  cap: 4000,
  reducedHold: 500,
  reducedExit: 200,
} as const;

/** Gradient (top, bottom) per triangle, back (yellow) to front (white) – from brand/appikon/ikon-1-merke.svg. */
const COLORS: [string, string][] = [
  ['#ffe66d', '#ffb627'],
  ['#ffb627', '#ff7b00'],
  ['#ff7096', '#ff3d6e'],
  ['#c77dff', '#9d4edd'],
  ['#ffffff', '#e7dcff'],
];

/** Triangle `i` in its place in the fan (viewBox 150 222 720 600). */
function triangle(i: number): string {
  const x = 190 + 62 * i;
  return `M${x},322Q${x},262 ${x + 51.56},292.69L${x + 368.44},481.31Q${x + 420},512 ${x + 368.44},542.69L${x + 51.56},731.31Q${x},762 ${x},702Z`;
}

type Phase = 'intro' | 'wait' | 'exit' | 'done';

function prefersReducedMotion(): boolean {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

/** Removes the static first frame from index.html once React has painted the real one. */
function removeBootSplash() {
  document.getElementById('boot-splash')?.remove();
}

/**
 * The launch animation overlay. `ready` = the app knows its first screen (auth is resolved).
 * Unmounts itself when it has faded out.
 */
export function LaunchSplash({ ready, skip = false }: { ready: boolean; skip?: boolean }) {
  const [reduced] = useState(prefersReducedMotion);
  const [phase, setPhase] = useState<Phase>(skip ? 'done' : 'intro');

  useEffect(() => {
    removeBootSplash();
  }, []);

  // The short sequence always plays to the end, then waits for the app (at most `cap`).
  useEffect(() => {
    if (skip) return;
    const hold = window.setTimeout(() => setPhase((p) => (p === 'intro' ? 'wait' : p)), reduced ? SPLASH.reducedHold : SPLASH.holdEnd);
    const cap = window.setTimeout(() => setPhase((p) => (p === 'intro' || p === 'wait' ? 'exit' : p)), SPLASH.cap);
    return () => {
      window.clearTimeout(hold);
      window.clearTimeout(cap);
    };
  }, [reduced, skip]);

  useEffect(() => {
    if (phase === 'wait' && ready) setPhase('exit');
  }, [phase, ready]);

  useEffect(() => {
    if (phase !== 'exit') return;
    const t = window.setTimeout(() => setPhase('done'), reduced ? SPLASH.reducedExit : SPLASH.exit);
    return () => window.clearTimeout(t);
  }, [phase, reduced]);

  if (phase === 'done') return null;

  const cls = ['launch-splash', reduced && 'is-reduced', phase === 'wait' && 'is-wait', phase === 'exit' && 'is-exit'].filter(Boolean).join(' ');
  return (
    <div className={cls} aria-hidden="true">
      <div className="launch-splash__glow" />
      <svg className="launch-splash__logo" viewBox="150 222 720 600" overflow="visible" focusable="false">
        <defs>
          {COLORS.map(([top, bottom], i) => (
            <linearGradient key={i} id={`ls-g${i}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor={top} />
              <stop offset="1" stopColor={bottom} />
            </linearGradient>
          ))}
          <linearGradient id="ls-gloss" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#fff" stopOpacity=".5" />
            <stop offset=".45" stopColor="#fff" stopOpacity=".06" />
            <stop offset="1" stopColor="#fff" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="ls-sweep-g" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#fff" stopOpacity="0" />
            <stop offset=".5" stopColor="#fff" stopOpacity=".42" />
            <stop offset="1" stopColor="#fff" stopOpacity="0" />
          </linearGradient>
          <filter id="ls-sh" x="-30%" y="-30%" width="160%" height="170%">
            <feDropShadow dx="0" dy="20" stdDeviation="20" floodColor="#000" floodOpacity=".4" />
          </filter>
          <filter id="ls-blur" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="30" />
          </filter>
          <clipPath id="ls-clip">
            {COLORS.map((_, i) => (
              <path key={i} d={triangle(i)} />
            ))}
          </clipPath>
        </defs>
        {/* Halos under all triangles, so they only light up the edges of the fan. */}
        <g className="ls-halos">
          {COLORS.map(([top], i) => (
            <path key={i} className="ls-halo" d={triangle(i)} fill={top} filter="url(#ls-blur)" style={{ '--i': i } as CSSProperties} />
          ))}
        </g>
        {COLORS.map((_, i) => (
          <g key={i} className="ls-tri" style={{ '--i': i } as CSSProperties}>
            <g filter="url(#ls-sh)">
              <path d={triangle(i)} fill={`url(#ls-g${i})`} />
              <path d={triangle(i)} fill="url(#ls-gloss)" />
            </g>
          </g>
        ))}
        <g clipPath="url(#ls-clip)">
          <rect className="ls-sweep" x="-111" y="62" width="190" height="900" fill="url(#ls-sweep-g)" />
        </g>
      </svg>
      {/* Navnet under logoen (eierens valg 30.11.2026: bare SKJOLD, Sora SemiBold), tones inn når viften er på plass */}
      <div className="launch-splash__name">
        <span className="launch-splash__word">SKJOLD</span>
      </div>
    </div>
  );
}

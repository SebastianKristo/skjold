import { useMemo } from 'react';
import Svg, { Circle, Defs, Ellipse, G, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { shade } from '../core/color';
import { colors } from '../theme';

// Egne tegninger for Skjold Drive: mappene (samme tegning som web-appen), velkomstbildet og tomme tilstander.

let uid = 0;
const useUid = () => useMemo(() => `art${++uid}`, []);

/** Stor mappe med ark som stikker opp, i mappens farge. Samme tegning som `FolderArt` i drive/web. */
export function FolderArt({ color, size = 120 }: { color: string; size?: number }) {
  const id = useUid();
  const back = shade(color, -0.28);
  const front = shade(color, 0.08);
  const frontDark = shade(color, -0.12);
  return (
    <Svg width={size} height={size * 0.78} viewBox="0 0 160 124" accessibilityIgnoresInvertColors>
      <Defs>
        <LinearGradient id={`${id}f`} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={front} />
          <Stop offset="1" stopColor={frontDark} />
        </LinearGradient>
        <LinearGradient id={`${id}p`} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#ffffff" stopOpacity={0.96} />
          <Stop offset="1" stopColor="#e9e7e0" stopOpacity={0.9} />
        </LinearGradient>
      </Defs>
      {/* bakside med fane */}
      <Path d="M10 22a10 10 0 0 1 10-10h34l10 10h76a10 10 0 0 1 10 10v74a10 10 0 0 1-10 10H20a10 10 0 0 1-10-10z" fill={back} />
      {/* ark */}
      <Rect x="26" y="20" width="96" height="70" rx="6" fill={`url(#${id}p)`} transform="rotate(-4 74 55)" />
      <Rect x="38" y="26" width="96" height="70" rx="6" fill={`url(#${id}p)`} transform="rotate(3 86 61)" />
      <Path d="M52 40h50M52 49h62M52 58h40" stroke="#8b8b86" strokeOpacity={0.35} strokeWidth={4} strokeLinecap="round" transform="rotate(3 86 61)" />
      {/* forside */}
      <Path d="M6 50a10 10 0 0 1 10-10h128a10 10 0 0 1 10 10l-4 56a10 10 0 0 1-10 9.5H20A10 10 0 0 1 10 106z" fill={`url(#${id}f)`} />
      <Path d="M8 52a10 10 0 0 1 10-10h124" stroke="#ffffff" strokeOpacity={0.28} strokeWidth={2} fill="none" />
    </Svg>
  );
}

/** Liten mappe til lister: samme form uten ark, så den leses i 36–44 punkter. */
export function FolderMini({ color, size = 40, shared, locked }: { color: string; size?: number; shared?: boolean; locked?: boolean }) {
  const id = useUid();
  return (
    <Svg width={size} height={size} viewBox="0 0 40 40" accessibilityIgnoresInvertColors>
      <Defs>
        <LinearGradient id={`${id}m`} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={shade(color, 0.08)} />
          <Stop offset="1" stopColor={shade(color, -0.12)} />
        </LinearGradient>
      </Defs>
      <Path d="M3 10a3 3 0 0 1 3-3h9l3 3h16a3 3 0 0 1 3 3v19a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3z" fill={shade(color, -0.28)} />
      <Rect x="8" y="10" width="24" height="16" rx="2" fill="#ffffff" fillOpacity={0.92} transform="rotate(-3 20 18)" />
      <Path d="M2 17a3 3 0 0 1 3-3h30a3 3 0 0 1 3 3l-1.2 15.5A3 3 0 0 1 33.8 35H6.2a3 3 0 0 1-3-2.6z" fill={`url(#${id}m)`} />
      {locked ? (
        // Låst mappe: et gyllent hengelåsmerke nede til høyre.
        <>
          <Circle cx="30" cy="29" r="8.6" fill="#d9a441" stroke="#0b0b0c" strokeWidth={1.4} />
          <Path d="M27.2 28.2v-1.9a2.8 2.8 0 0 1 5.6 0v1.9" stroke="#0b0b0c" strokeWidth={1.6} strokeLinecap="round" fill="none" />
          <Rect x="25.8" y="28" width="8.4" height="6" rx="1.4" fill="#0b0b0c" />
          <Path d="M30 30.3v1.6" stroke="#d9a441" strokeWidth={1.4} strokeLinecap="round" />
        </>
      ) : null}
      {shared ? <Path d="M16.5 24.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM12 30c.5-2.2 2.3-3.5 4.5-3.5S20.5 27.8 21 30M23.5 20a2.3 2.3 0 0 1 0 4.4M24.5 26.7c1.3.4 2.3 1.6 2.6 3.3" stroke="#ffffff" strokeWidth={1.6} strokeLinecap="round" fill="none" /> : null}
    </Svg>
  );
}

/** Velkomstbildet: en telefon med mappekort, en server med lys og en sky mellom dem, i Skjold-fargene. */
export function WelcomeArt({ size = 300 }: { size?: number }) {
  const id = useUid();
  const c = colors;
  return (
    <Svg width={size} height={size * 0.86} viewBox="0 0 300 258" accessibilityIgnoresInvertColors>
      <Defs>
        <LinearGradient id={`${id}g`} x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor="#e0705a" stopOpacity={0.5} />
          <Stop offset="1" stopColor="#b04a9a" stopOpacity={0.08} />
        </LinearGradient>
      </Defs>
      <Circle cx="150" cy="128" r="118" fill={`url(#${id}g)`} />
      <Circle cx="150" cy="128" r="94" fill="none" stroke={c.line} strokeWidth={2} strokeDasharray="3 9" strokeLinecap="round" />
      {/* server */}
      <G transform="translate(30 132)">
        <Rect width="78" height="96" rx="14" fill={c.card} stroke={c.lineStrong} strokeWidth={2} />
        <Rect x="12" y="14" width="54" height="16" rx="5" fill={c.card3} />
        <Rect x="12" y="40" width="54" height="16" rx="5" fill={c.card3} />
        <Rect x="12" y="66" width="54" height="16" rx="5" fill={c.card3} />
        <Circle cx="22" cy="22" r="3" fill="#5fb3a1" />
        <Circle cx="22" cy="48" r="3" fill="#f0c46a" />
        <Circle cx="22" cy="74" r="3" fill="#5fb3a1" />
      </G>
      {/* telefon */}
      <G transform="translate(164 40)">
        <Rect width="104" height="190" rx="22" fill={c.card} stroke={c.lineStrong} strokeWidth={2.5} />
        <Rect x="38" y="10" width="28" height="6" rx="3" fill={c.card3} />
        <Rect x="12" y="28" width="80" height="44" rx="11" fill="#e0705a" />
        <Rect x="20" y="58" width="64" height="5" rx="2.5" fill="#ffffff" fillOpacity={0.35} />
        <Rect x="20" y="58" width="38" height="5" rx="2.5" fill="#ffffff" />
        <Rect x="20" y="38" width="30" height="7" rx="3.5" fill="#ffffff" fillOpacity={0.9} />
        <G transform="translate(12 84)">
          <Path d="M0 6a4 4 0 0 1 4-4h10l4 4h16a4 4 0 0 1 4 4v20a4 4 0 0 1-4 4H4a4 4 0 0 1-4-4z" fill="#7a8cff" />
          <Path d="M42 6a4 4 0 0 1 4-4h10l4 4h16a4 4 0 0 1 4 4v20a4 4 0 0 1-4 4H46a4 4 0 0 1-4-4z" fill="#5fb3a1" />
        </G>
        <Rect x="12" y="130" width="80" height="12" rx="6" fill={c.card3} />
        <Rect x="12" y="148" width="62" height="12" rx="6" fill={c.card3} />
        <Circle cx="52" cy="174" r="9" fill="#e0705a" />
        <Path d="M52 170v8M48 174h8" stroke="#ffffff" strokeWidth={2} strokeLinecap="round" />
      </G>
      {/* sky og pil */}
      <Path d="M92 82h34a12 12 0 0 0 1.2-23.9A17 17 0 0 0 94.5 61 10.5 10.5 0 0 0 92 82z" fill={c.card2} stroke={c.lineStrong} strokeWidth={2} />
      <Path d="M108 92c6 18 22 30 46 34" fill="none" stroke="#e0705a" strokeWidth={3} strokeLinecap="round" strokeDasharray="1 7" />
      <Path d="M88 130c10-14 28-22 50-22" fill="none" stroke={c.dim} strokeWidth={2.5} strokeLinecap="round" strokeDasharray="1 7" />
      <Path d="M40 40l3 7 7 3-7 3-3 7-3-7-7-3 7-3zM270 210l2.5 5.5 5.5 2.5-5.5 2.5-2.5 5.5-2.5-5.5-5.5-2.5 5.5-2.5z" fill="#f0c46a" />
      <Ellipse cx="150" cy="246" rx="110" ry="6" fill={c.card2} />
    </Svg>
  );
}

/** Tom side: en åpen skuff med et ark. */
export function EmptyArt({ accent = colors.accent }: { accent?: string }) {
  const c = colors;
  return (
    <Svg width={170} height={124} viewBox="0 0 180 130" accessibilityIgnoresInvertColors>
      <Ellipse cx="90" cy="118" rx="64" ry="7" fill={c.card2} />
      <Rect x="58" y="18" width="64" height="60" rx="7" fill={c.card} stroke={c.line} strokeWidth={2} transform="rotate(-6 90 48)" />
      <Path d="M68 34h36M68 44h44M68 54h28" stroke={c.dim} strokeWidth={3} strokeLinecap="round" opacity={0.5} transform="rotate(-6 90 48)" />
      <Path d="M30 64h120l-8 46H38z" fill={c.card2} stroke={c.line} strokeWidth={2} />
      <Path d="M30 64l16-14h88l16 14" fill="none" stroke={c.line} strokeWidth={2} />
      <Rect x="74" y="80" width="32" height="8" rx="4" fill={accent} opacity={0.75} />
    </Svg>
  );
}

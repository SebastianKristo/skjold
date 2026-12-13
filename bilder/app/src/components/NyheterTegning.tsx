import Svg, { Circle, G, Path, Rect } from 'react-native-svg';
import type { Illustrasjon } from '../nyheter';
import { colors } from '../theme';

// Tegningene i «Hva er nytt» (Nyheter.tsx). Egne, enkle motiver i Skjold-stil på den gylne flaten. Én per nyhet.
// Ny tegning: legg navnet til i `Illustrasjon` (nyheter.ts) og en gren her. viewBox er 240 × 220.

const MORK = '#141416';
const MORK2 = '#232325';
const LYS = '#f2f2ee';
const L = [46, 62, 74, 62, 46];

/** Vifta fra merket, sentrert i (x, y). `farger`: fem farger, eller én for alle. */
function Vifte({ x, y, skala, farger }: { x: number; y: number; skala: number; farger: string[] | string }) {
  const f = (i: number) => (Array.isArray(farger) ? farger[i]! : farger);
  return (
    <G transform={`translate(${x} ${y}) scale(${skala}) translate(0 41)`}>
      {L.map((l, i) => <Rect key={i} x={-13} y={-l} width={26} height={l + 4} rx={13} fill={f(i)} fillOpacity={0.9} transform={`rotate(${(i - 2) * 36})`} />)}
    </G>
  );
}

/** Et lite bilde: himmel, sol og to åser. */
function Foto({ x, y, b, h, r = 8 }: { x: number; y: number; b: number; h: number; r?: number }) {
  return (
    <G>
      <Rect x={x} y={y} width={b} height={h} rx={r} fill="#2e2a5e" />
      <Circle cx={x + b * 0.72} cy={y + h * 0.3} r={Math.min(b, h) * 0.12} fill={colors.gold} />
      <Path d={`M${x} ${y + h * 0.78} L${x + b * 0.3} ${y + h * 0.5} L${x + b * 0.5} ${y + h * 0.66} L${x + b * 0.68} ${y + h * 0.46} L${x + b} ${y + h * 0.74} L${x + b} ${y + h - r} Q${x + b} ${y + h} ${x + b - r} ${y + h} L${x + r} ${y + h} Q${x} ${y + h} ${x} ${y + h - r} Z`} fill="#5fb3a1" />
    </G>
  );
}

export function NyheterTegning({ navn, bredde }: { navn: Illustrasjon; bredde: number }) {
  const h = (bredde * 220) / 240;
  return (
    <Svg width={bredde} height={h} viewBox="0 0 240 220" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {innhold(navn)}
    </Svg>
  );
}

function innhold(navn: Illustrasjon) {
  switch (navn) {
    case 'del':
      // Telefonen med valgte bilder sender selve filene til en skjerm.
      return (
        <G>
          <Rect x="22" y="36" width="96" height="164" rx="20" fill={MORK} />
          <Rect x="28" y="42" width="84" height="152" rx="15" fill={MORK2} />
          {[0, 1, 2, 3].map((k) => (
            <G key={k}>
              <Foto x={34 + (k % 2) * 38} y={52 + Math.floor(k / 2) * 38} b={34} h={34} r={5} />
              <Circle cx={62 + (k % 2) * 38} cy={80 + Math.floor(k / 2) * 38} r="6" fill={colors.goldDeep} stroke={MORK} strokeWidth="1.5" />
              <Path d={`M${59 + (k % 2) * 38} ${80 + Math.floor(k / 2) * 38} l2 2 l4 -4`} stroke={MORK} strokeWidth="1.6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
            </G>
          ))}
          {/* Del-knappen */}
          <Rect x="52" y="158" width="36" height="26" rx="13" fill={LYS} />
          <Path d="M70 177 V165 M65 169 L70 164 L75 169" stroke={MORK} strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
          {/* Filene på vei */}
          <Path d="M112 70 C 140 40, 160 40, 172 70" stroke={MORK} strokeWidth="2.5" strokeDasharray="5 6" fill="none" strokeLinecap="round" />
          <Path d="M166 64 L173 72 L180 63" stroke={MORK} strokeWidth="2.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
          {/* Skjermen */}
          <Rect x="132" y="82" width="96" height="66" rx="8" fill={MORK} />
          <Foto x={138} y={88} b={84} h={54} r={4} />
          <Rect x="168" y="148" width="24" height="10" fill={MORK} />
          <Rect x="156" y="156" width="48" height="6" rx="3" fill={MORK} />
        </G>
      );
    case 'bevegelse':
      // Et bilde som dras ned og følger fingeren.
      return (
        <G>
          <Rect x="40" y="20" width="160" height="110" rx="14" fill={MORK} opacity="0.18" />
          <G transform="rotate(-6 120 120)">
            <Rect x="52" y="58" width="136" height="104" rx="14" fill={MORK} />
            <Foto x={60} y={66} b={120} h={88} r={9} />
          </G>
          {/* Bevegelsesbuer */}
          <Path d="M40 60 C 36 90, 36 120, 44 150" stroke={MORK} strokeWidth="3" fill="none" strokeLinecap="round" opacity="0.55" />
          <Path d="M28 76 C 25 98, 25 118, 30 138" stroke={MORK} strokeWidth="3" fill="none" strokeLinecap="round" opacity="0.3" />
          {/* Fingeren */}
          <Circle cx="150" cy="176" r="20" fill={LYS} opacity="0.9" />
          <Circle cx="150" cy="176" r="30" fill="none" stroke={LYS} strokeWidth="2" opacity="0.5" />
          <Path d="M150 196 V212 M143 205 L150 212 L157 205" stroke={MORK} strokeWidth="2.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        </G>
      );
    case 'ipad':
      // Nettbrettet med sidepanel og rutenett.
      return (
        <G>
          <Rect x="14" y="34" width="212" height="156" rx="16" fill={MORK} />
          <Rect x="22" y="42" width="196" height="140" rx="10" fill={MORK2} />
          <Rect x="28" y="48" width="56" height="128" rx="10" fill="#3a3a3c" />
          {[0, 1, 2, 3, 4].map((k) => (
            <Rect key={k} x="36" y={60 + k * 18} width={k === 0 ? 40 : 32} height="8" rx="4" fill={k === 0 ? colors.gold : '#8b8b86'} />
          ))}
          <Rect x="92" y="48" width="120" height="16" rx="8" fill="#3a3a3c" />
          {[0, 1, 2, 3, 4, 5, 6, 7, 8].map((k) => (
            <Foto key={k} x={92 + (k % 3) * 41} y={70 + Math.floor(k / 3) * 36} b={38} h={33} r={4} />
          ))}
        </G>
      );
    case 'ikoner':
      // Tre ikoner: lys, mørk og tonet.
      return (
        <G>
          <Rect x="14" y="70" width="64" height="64" rx="15" fill={LYS} />
          <Vifte x={46} y={96} skala={0.34} farger={colors.fan} />
          <Rect x="88" y="62" width="64" height="64" rx="15" fill="#0b0b0c" />
          <Vifte x={120} y={88} skala={0.34} farger={colors.fan} />
          <Rect x="162" y="70" width="64" height="64" rx="15" fill="#1b1b1d" />
          <Vifte x={194} y={96} skala={0.34} farger={colors.gold} />
          {[46, 120, 194].map((x, k) => <Rect key={x} x={x - 18} y={k === 1 ? 140 : 148} width="36" height="6" rx="3" fill={MORK} opacity="0.55" />)}
        </G>
      );
    case 'person':
      // Et ark med e-postfeltet og et forslag: personen får bildet.
      return (
        <G>
          <G transform="rotate(-7 66 70)">
            <Rect x="20" y="22" width="92" height="76" rx="10" fill={MORK} />
            <Foto x={26} y={28} b={80} h={64} r={6} />
          </G>
          <Rect x="44" y="84" width="176" height="118" rx="18" fill={MORK} />
          {/* Feltet med @ */}
          <Rect x="56" y="98" width="152" height="30" rx="9" fill={MORK2} stroke={colors.gold} strokeWidth="2" />
          <Circle cx="72" cy="113" r="7" fill="none" stroke={colors.gold} strokeWidth="2" />
          <Circle cx="72" cy="113" r="2.5" fill={colors.gold} />
          <Rect x="86" y="109" width="70" height="8" rx="4" fill={LYS} />
          {/* Forslaget med personen */}
          <Rect x="56" y="136" width="152" height="30" rx="9" fill={MORK2} />
          <Circle cx="72" cy="151" r="9" fill={colors.gold} />
          <Circle cx="72" cy="148" r="3.2" fill={MORK} />
          <Path d="M66 157 C 67 153, 77 153, 78 157" stroke={MORK} strokeWidth="2" fill="none" strokeLinecap="round" />
          <Rect x="88" y="146" width="56" height="7" rx="3.5" fill="#8b8b86" />
          <Rect x="168" y="145" width="32" height="12" rx="6" fill="none" stroke={colors.gold} strokeWidth="1.5" />
          {/* Knappen */}
          <Rect x="56" y="174" width="152" height="18" rx="9" fill={colors.goldDeep} />
          {/* Sendt */}
          <Path d="M150 54 C 180 40, 200 52, 206 76" stroke={MORK} strokeWidth="2.5" strokeDasharray="5 6" fill="none" strokeLinecap="round" />
          <Path d="M200 70 L206 78 L213 69" stroke={MORK} strokeWidth="2.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        </G>
      );
    case 'gjest':
      // En konvolutt med et bilde på vei ut.
      return (
        <G>
          <G transform="rotate(-8 120 80)">
            <Rect x="70" y="28" width="100" height="84" rx="10" fill={MORK} />
            <Foto x={77} y={35} b={86} h={70} r={6} />
          </G>
          <Rect x="40" y="92" width="160" height="100" rx="12" fill={LYS} />
          <Path d="M40 104 L120 154 L200 104" stroke="#cfcfc9" strokeWidth="3" fill="none" strokeLinejoin="round" />
          <Circle cx="186" cy="96" r="18" fill={MORK} />
          <Path d="M178 96 l5 5 l10 -11" stroke={colors.gold} strokeWidth="3" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        </G>
      );
    case 'filter':
      // En rad med brikker (den valgte i mørkt) over et rutenett med bare skjermbilder.
      return (
        <G>
          <Rect x="20" y="30" width="56" height="26" rx="13" fill={MORK} opacity="0.2" />
          <Rect x="84" y="30" width="86" height="26" rx="13" fill={MORK} />
          <Path d="M96 37 h8 a2 2 0 0 1 2 2 v10 a2 2 0 0 1 -2 2 h-8 a2 2 0 0 1 -2 -2 v-10 a2 2 0 0 1 2 -2z" stroke={colors.gold} strokeWidth="2" fill="none" />
          <Rect x="112" y="40" width="48" height="6" rx="3" fill={colors.gold} />
          <Rect x="178" y="30" width="46" height="26" rx="13" fill={MORK} opacity="0.2" />
          {[0, 1, 2, 3, 4, 5].map((k) => {
            const x = 34 + (k % 3) * 60;
            const y = 72 + Math.floor(k / 3) * 70;
            return (
              <G key={k}>
                <Rect x={x} y={y} width="52" height="62" rx="9" fill={MORK} />
                <Rect x={x + 5} y={y + 5} width="42" height="52" rx="5" fill={MORK2} />
                <Rect x={x + 10} y={y + 12} width={k % 2 ? 22 : 30} height="5" rx="2.5" fill={LYS} opacity="0.85" />
                <Rect x={x + 10} y={y + 22} width="32" height="14" rx="3" fill={colors.fan[k % 5]!} opacity="0.9" />
                <Rect x={x + 10} y={y + 42} width={k % 2 ? 26 : 18} height="5" rx="2.5" fill={LYS} opacity="0.5" />
              </G>
            );
          })}
        </G>
      );
    case 'laas':
      // En mappe med bilder bak et skjold med nøkkelhull, og en liten tidtaker («Hold åpen»).
      return (
        <G>
          <Path d="M40 70 a8 8 0 0 1 8 -8 h42 l12 14 h90 a8 8 0 0 1 8 8 v104 a8 8 0 0 1 -8 8 H48 a8 8 0 0 1 -8 -8 Z" fill={MORK} />
          <Foto x={54} y={92} b={56} h={44} r={6} />
          <Foto x={54} y={142} b={56} h={36} r={6} />
          <G opacity="0.35"><Foto x={116} y={92} b={56} h={86} r={6} /></G>
          <Path d="M150 74 L188 88 V116 C188 140 171 157 150 164 C129 157 112 140 112 116 V88 Z" fill={LYS} stroke={MORK} strokeWidth="3" />
          <Circle cx="150" cy="112" r="9" fill={MORK} />
          <Path d="M150 118 V134" stroke={MORK} strokeWidth="7" strokeLinecap="round" />
          <Circle cx="196" cy="56" r="20" fill={MORK} />
          <Circle cx="196" cy="56" r="13" fill="none" stroke={colors.gold} strokeWidth="2.5" />
          <Path d="M196 48 V56 L201 60" stroke={colors.gold} strokeWidth="2.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        </G>
      );
    default:
      return (
        <G>
          <Circle cx="120" cy="110" r="64" fill={MORK} />
          <Vifte x={120} y={102} skala={0.72} farger={colors.fan} />
        </G>
      );
  }
}

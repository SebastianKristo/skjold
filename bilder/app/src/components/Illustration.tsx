import Svg, { Circle, Defs, G, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { colors } from '../theme';

// Egen illustrasjon til tom-tilstanden i Søk: to bilder i en bunke (fjell, sol og vann i Skjold-fargene)
// og et forstørrelsesglass i gull. Tegnet for Skjold Bilder.

export function SearchIllustration({ size = 168 }: { size?: number }) {
  const h = size * (150 / 180);
  return (
    <Svg width={size} height={h} viewBox="0 0 180 150" accessibilityLabel="Illustrasjon: bilder og et forstørrelsesglass">
      <Defs>
        <LinearGradient id="himmel" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#2e2a5e" />
          <Stop offset="1" stopColor="#e0705a" />
        </LinearGradient>
        <LinearGradient id="glass" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor="#ffffff" stopOpacity="0.22" />
          <Stop offset="1" stopColor="#ffffff" stopOpacity="0.04" />
        </LinearGradient>
      </Defs>
      {/* Bakerste bilde, vridd mot venstre */}
      <G rotation={-9} origin="70, 70">
        <Rect x="22" y="22" width="96" height="76" rx="10" fill={colors.card3} stroke={colors.lineStrong} strokeWidth="1.5" />
        <Rect x="30" y="30" width="80" height="52" rx="5" fill="#5fb3a1" opacity="0.55" />
        <Path d="M30 72 L52 52 L66 64 L80 50 L110 78 L110 82 L30 82 Z" fill="#2d5546" opacity="0.8" />
      </G>
      {/* Fremste bilde */}
      <G rotation={6} origin="95, 80">
        <Rect x="44" y="34" width="104" height="84" rx="11" fill={colors.card2} stroke={colors.lineStrong} strokeWidth="1.5" />
        <Rect x="52" y="42" width="88" height="58" rx="6" fill="url(#himmel)" />
        <Circle cx="118" cy="58" r="8" fill={colors.gold} />
        <Path d="M52 88 L74 66 L88 78 L104 62 L140 94 L140 100 L52 100 Z" fill="#3c2f55" />
        <Path d="M52 93 C70 89 84 97 100 93 S128 89 140 93 L140 100 L52 100 Z" fill="#7a8cff" opacity="0.6" />
        <Rect x="52" y="105" width="38" height="5" rx="2.5" fill={colors.lineStrong} />
      </G>
      {/* Forstørrelsesglass */}
      <Path d="M139 120 L163 144" stroke={colors.goldDeep} strokeWidth="9" strokeLinecap="round" />
      <Circle cx="124" cy="104" r="24" fill="url(#glass)" stroke={colors.gold} strokeWidth="6" />
      <Path d="M112 96 A14 14 0 0 1 124 89" stroke="#ffffff" strokeOpacity="0.55" strokeWidth="3" strokeLinecap="round" fill="none" />
      {/* Gnister */}
      <Path d="M30 118 l2.5 6 6 2.5 -6 2.5 -2.5 6 -2.5 -6 -6 -2.5 6 -2.5z" fill="#b04a9a" />
      <Path d="M156 26 l2 4.5 4.5 2 -4.5 2 -2 4.5 -2 -4.5 -4.5 -2 4.5 -2z" fill="#7a8cff" />
      <Circle cx="18" cy="52" r="3" fill={colors.gold} opacity="0.8" />
    </Svg>
  );
}

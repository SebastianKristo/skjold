import { useFarger } from '../tema';
import { useId } from 'react';
import Svg, { Circle, Defs, Ellipse, LinearGradient, Path, Pattern, RadialGradient, Rect, Stop } from 'react-native-svg';

// Felles illustrasjon for rom, volum og kanaltest. Unike fyll når flere SVG-er vises på web.
export function Hoyttaler({ bredde, aktiv = true }: { bredde: number; aktiv?: boolean }) {
  const colors = useFarger();
  const id = 'rom' + useId().replace(/[^a-z0-9]/gi, '');
  const fyll = (navn: string) => 'url(#' + id + navn + ')';
  const lys = aktiv ? colors.gold : '#979797';
  return <Svg width={bredde} height={bredde * 0.8} viewBox="0 0 220 176" accessible={false} pointerEvents="none">
    <Defs>
      <RadialGradient id={id+'glod'} cx="50%" cy="50%" rx="50%" ry="50%">
        <Stop offset="0" stopColor={lys} stopOpacity={0.45} /><Stop offset="1" stopColor={lys} stopOpacity={0} />
      </RadialGradient>
      <LinearGradient id={id+'ull'} x1="0%" x2="100%" y1="0%" y2="0%">
        <Stop offset="0" stopColor="#171719" /><Stop offset=".21" stopColor="#464647" />
        <Stop offset=".72" stopColor="#252526" /><Stop offset="1" stopColor="#101011" />
      </LinearGradient>
      <Pattern id={id+'nett'} patternUnits="userSpaceOnUse" width={5} height={6}>
        <Circle cx={1} cy={1} r={1} fill="#090909" /><Circle cx={3.5} cy={4} r={1} fill="#090909" />
      </Pattern>
    </Defs>
    <Ellipse cx={110} cy={86} rx={110} ry={86} fill={fyll('glod')} />
    <Ellipse cx={110} cy={158} rx={64} ry={6} fill="#000" opacity={0.38} />
    <Rect x={53} y={24} width={114} height={134} rx={32} fill={fyll('ull')} stroke="#555556" />
    <Rect x={53} y={24} width={114} height={134} rx={32} fill={fyll('nett')} opacity={.8} />
    <Ellipse cx={110} cy={32} rx={43} ry={10} fill="#111113" stroke="#616163" />
    <Path d="M75 34 Q110 44 145 34" stroke={lys} strokeWidth={2.5} strokeLinecap="round" fill="none" />
    <Rect x={103} y={132} width={14} height={19} rx={4} fill="#1B1B1D" />
    <Path d="M107 140h6m-3 -3v6" stroke={lys} strokeWidth={1.6} strokeLinecap="round" />
  </Svg>;
}

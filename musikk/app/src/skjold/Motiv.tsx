import Svg, { Circle, Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { colors } from '../theme';
import type { OppsettSteg } from './logikk';

// Ett motiv per steg. Samme lys og bølger følger enheten gjennom oppsettet.
export function Motiv({ steg, kompakt }: { steg: OppsettSteg; kompakt: boolean }) {
  const sky = steg === 'sky';
  const kald = sky || steg === 'wifi' || steg === 'programvare';
  const lys = kald ? '#9CEBFF' : '#FFE4A1';
  const midt = kald ? '#769AFF' : '#FF9961';
  const dyp = kald ? '#9A65EE' : '#EE5577';
  const striper = [12,26,44,31,16,40,66,91,58,24,46,74,45,20,37,22,10];
  return <Svg width="100%" height={kompakt ? 116 : 180} viewBox="0 0 320 180" accessible={false}>
    <Defs>
      <LinearGradient id="lys" x1="0%" y1="0%" x2="95%" y2="100%">
        <Stop offset="0" stopColor={lys} /><Stop offset="0.55" stopColor={midt} /><Stop offset="1" stopColor={dyp} />
      </LinearGradient>
      <LinearGradient id="metall" x1="0%" y1="0%" x2="0%" y2="100%">
        <Stop offset="0" stopColor="#626368" /><Stop offset="0.18" stopColor="#353538" /><Stop offset="1" stopColor="#18181A" />
      </LinearGradient>
    </Defs>
    {[80,70,60,50].map((r,i) => <Circle key={r} cx={160} cy={90} r={r} fill={midt} fillOpacity={0.025 + i*0.012} />)}
    {Array.from({ length: 10 }, (_,i) => <Path key={i} d={`M8 ${91+i*3} C78 ${37+i*7}, 110 ${154-i*7}, 173 98 S268 ${30+i*8},312 ${76+i*4}`}
      fill="none" stroke="url(#lys)" strokeOpacity={0.12+i*0.025} strokeWidth={0.9} />)}
    {steg === 'finn' && <>
      <Rect x={62} y={57} width={196} height={73} rx={16} fill="url(#metall)" stroke="#77777B" />
      <Rect x={64} y={64} width={192} height={64} rx={14} fill="url(#metall)" />
      <Rect x={80} y={78} width={94} height={34} rx={6} fill={colors.bgDeep} />
      {striper.map((h,i) => <Path key={i} d={`M${87+i*5} ${95-h/8}v${h/4}`} stroke={i < 9 ? lys : midt} strokeWidth={3} strokeLinecap="round" />)}
      <Circle cx={218} cy={94} r={23} fill={colors.bgDeep} stroke="url(#lys)" strokeWidth={2} />
      <Circle cx={218} cy={94} r={19} fill="url(#metall)" />
      <Path d="M218 76v7" stroke={colors.text} strokeWidth={2} strokeLinecap="round" />
    </>}
    {sky && <>
      <Path d="M119 126a30 30 0 1 1 3-60a42 42 0 0 1 80 7a27 27 0 0 1 0 53Z" fill="url(#lys)" stroke={lys} strokeWidth={1.5} />
      <Path d="M92 106Q125 76 161 100T228 95Q230 126 200 126H120Q99 126 92 106Z" fill="#FFFFFF" fillOpacity={0.23} />
      {[15,25,36,25,15].map((h,i) => <Rect key={i} x={137+i*10} y={87-h/2} width={6} height={h} rx={3} fill={colors.text} />)}
    </>}
    {steg === 'wifi' && <>
      <Path d="M105 69Q160 20 215 69M123 89Q160 56 197 89M141 109Q160 91 179 109" stroke="url(#lys)" fill="none" strokeLinecap="round" strokeWidth={13} />
      <Circle cx={160} cy={130} r={8} fill={dyp} />
    </>}
    {steg === 'navn' && <>
      <Path d="M107 82L160 35L213 82V126Q213 138 201 138H119Q107 138 107 126Z" fill="url(#lys)" />
      <Rect x={145} y={82} width={30} height={45} rx={6} fill={colors.bg} />
      <Circle cx={160} cy={111} r={9} stroke={lys} fill="none" strokeWidth={2} />
      <Circle cx={160} cy={92} r={3} fill={lys} />
    </>}
    {steg === 'test' && striper.map((h,i) => <Rect key={i} x={77+i*10} y={90-h/2} width={6} height={h} rx={3} fill={i < 6 ? lys : i < 12 ? midt : dyp} />)}
    {(steg === 'programvare' || steg === 'klar') && <>
      <Circle cx={160} cy={90} r={51} stroke="url(#lys)" strokeWidth={7} fill={colors.bg} />
      <Path d={steg === 'klar' ? 'M135 91l17 17 34-38' : 'M160 65v49m-22-21 22 22 22-22'} stroke="url(#lys)" fill="none" strokeWidth={9} strokeLinecap="round" strokeLinejoin="round" />
    </>}
  </Svg>;
}

import { useState, type ReactNode } from 'react';
import { StyleSheet, Switch, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { Glass } from '../components/Glass';
import { Icon, type IconName } from '../components/Icon';
import { showMenu } from '../components/Menu';
import { Pressable } from '../components/Trykk';
import { T } from '../components/ui';
import { colors, fonts } from '../theme';
import { Linje, Seksjon } from './ui';
import type { Felt } from './skjerm';

const gull = '#F0C46A';
const trinn = ['Finn', 'Wi-Fi', 'Rom', 'Lyd', 'Klar'];

export function Oppsettspor({ steg, navn, tilbake }: { steg: number; navn?: string; tilbake?: () => void }) {
  return <LinearGradient colors={[colors.surface3, colors.surface, colors.bgDeep]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.spor}>
    <View style={s.rad}>
      <View style={{ flex: 1, gap: 6 }}>
        <T size={12} color={gull} style={s.mono}>SKJOLD   /   0{steg} AV 05</T>
        <T size={22} weight="bold" numberOfLines={2}>{navn || 'Ny enhet'}</T>
      </View>
      <Svg width={108} height={68} viewBox="0 0 108 68">
        {[29, 23, 17].map(r => <Circle key={r} cx={54} cy={32} r={r} stroke={gull} strokeOpacity={0.23} fill="none" />)}
        <Rect x={5} y={22} width={98} height={31} rx={7} fill="#141218" stroke="#D9A441" />
        <Rect x={14} y={30} width={41} height={15} rx={3} fill="#302432" />
        {[4, 7, 10, 5, 8, 4, 6, 3].map((h, i) => <Path key={i} d={`M${20+i*4} ${37.5-h/2}v${h}`} stroke={i < 5 ? gull : colors.accent} strokeLinecap="round" strokeWidth={2} />)}
        <Circle cx={83} cy={37.5} r={10} stroke={gull} fill="#302A29" />
        <Path d="M83 30v4" stroke={gull} strokeWidth={2} strokeLinecap="round" />
      </Svg>
    </View>
    <View accessibilityRole="progressbar" accessibilityValue={{ min: 1, max: 5, now: steg }} accessibilityLabel="Oppsett" style={s.rad}>
      {trinn.map((navn, i) => <View key={navn} style={{ flex: 1, gap: 7 }}>
        <View style={{ height: 3, borderRadius: 2, backgroundColor: i < steg ? gull : colors.surface3 }} />
        <T size={12} weight={i + 1 === steg ? 'bold' : 'regular'} color={i < steg ? gull : colors.textDim}>{navn}</T>
      </View>)}
    </View>
    {tilbake && <Pressable accessibilityRole="button" onPress={tilbake} style={[s.rad, { minHeight: 44 }]}>
      <Icon name="back" size={16} color={gull} /><T size={14} color={gull}>Forrige steg</T>
    </Pressable>}
  </LinearGradient>;
}

type Rad = { navn: string; info: string; ikon: IconName; innhold: ReactNode };
export function Oppsettmeny({ rader }: { rader: Rad[] }) {
  const [apen, settApen] = useState('');
  // Behold panelene slik at oppdateringer og ulagrede valg overlever et menybytte.
  const [besokt, settBesokt] = useState<string[]>([]);
  return <View style={{ marginTop: 24 }}>
    <T size={22} weight="bold" style={{ marginHorizontal: 20, marginBottom: 12 }}>Oppsett</T>
    {rader.map(({ navn, info, ikon, innhold }) => {
      const vis = apen === navn;
      return <View key={navn} style={{ marginBottom: vis ? 20 : 6 }}>
        <Glass radius={18} style={{ marginHorizontal: 16 }}>
          <Pressable accessibilityRole="button" accessibilityState={{ expanded: vis }} onPress={() => {
            settApen(vis ? '' : navn);
            if (!besokt.includes(navn)) settBesokt(old => [...old, navn]);
          }} style={[s.rad, s.valg, vis && { backgroundColor: '#D9A44118', borderColor: '#D9A44180' }]}>
            <View style={[s.ikon, vis && { backgroundColor: gull }]}><Icon name={ikon} color={vis ? colors.bgDeep : gull} /></View>
            <View style={{ flex: 1, gap: 3 }}>
              <T size={16} weight="semibold">{navn}</T>
              <T size={12} color={colors.textDim}>{info}</T>
            </View>
            <Icon name={vis ? 'chevronUp' : 'chevronDown'} size={18} color={vis ? gull : colors.textDim} />
          </Pressable>
        </Glass>
        {besokt.includes(navn) && <View style={{ display: vis ? 'flex' : 'none' }}>{innhold}</View>}
      </View>;
    })}
  </View>;
}

export function Innstillinger({ tittel, felt, send }: { tittel: string; felt: Felt[]; send: (sti: string, body: unknown) => Promise<boolean> }) {
  const [venter, settVenter] = useState(false);
  if (!felt.length) return null;
  const lagre = async (id: string, verdi: Felt['verdi']) => {
    settVenter(true);
    try { await send('/api/settings', { [id]: verdi }); }
    finally { settVenter(false); }
  };
  return <Seksjon tittel={tittel}>{felt.map(({ id, navn, verdi, valg, verdier, hint }) => {
    if (typeof verdi === 'boolean') return <Linje key={id} tittel={navn}>
      <Switch accessibilityLabel={navn} disabled={venter} trackColor={{ true: '#D9A441' }} value={verdi} onValueChange={on => void lagre(id, on)} />
    </Linje>;
    const label = valg[verdier.indexOf(verdi)] ?? 'Fra enheten';
    return <Pressable key={id} disabled={venter} accessibilityRole="button" accessibilityLabel={navn + ', ' + label} style={[s.rad, { minHeight: 44 }]}
      onPress={() => showMenu({ title: navn, subtitle: hint, actions: valg.map((text, i) => ({
        text, active: verdi === verdier[i], onPress: () => { if (verdi !== verdier[i]) void lagre(id, verdier[i]); },
      })) })}>
      <T size={15} style={{ flex: 1 }}>{navn}</T>
      <T size={14} color={gull} style={{ maxWidth: '48%', textAlign: 'right' }}>{label}</T>
      <Icon name="chevronRight" size={16} color={colors.textDim} />
    </Pressable>;
  })}</Seksjon>;
}

const s = StyleSheet.create({
  spor: { padding: 18, marginHorizontal: 16, marginVertical: 10, gap: 12, borderRadius: 24, borderWidth: 1, borderColor: '#D9A44140' },
  mono: { fontFamily: fonts.mono, letterSpacing: 1 },
  rad: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  valg: { padding: 14, borderRadius: 18, borderWidth: 1, borderColor: '#FFFFFF0F' },
  ikon: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: '#D9A44115' },
});

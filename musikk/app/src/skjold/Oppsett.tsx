import { useState, type ReactNode } from 'react';
import { StyleSheet, Switch, View } from 'react-native';
import { Icon, type IconName } from '../components/Icon';
import { showMenu } from '../components/Menu';
import { Pressable } from '../components/Trykk';
import { T } from '../components/ui';
import { colors } from '../theme';
import { Linje, Seksjon } from './ui';
import type { Felt } from './skjerm';

const gull = colors.gold;
const farger: Record<string, string> = {
  waves: colors.gold, moon: '#A8A2FF', speaker: colors.teal, radio: colors.accent, settings: '#8AB8FF',
};

type Rad = { navn: string; info: string; ikon: IconName; innhold: ReactNode };
export function Oppsettmeny({ rader }: { rader: Rad[] }) {
  const [apen, settApen] = useState('');
  // Behold panelene slik at oppdateringer og ulagrede valg overlever et menybytte.
  const [besokt, settBesokt] = useState<string[]>([]);
  return <View style={{ marginTop: 24 }}>
    <T size={22} weight="bold" style={{ marginHorizontal: 20, marginBottom: 12 }}>Lyd og oppsett</T>
    {rader.map(({ navn, info, ikon, innhold }) => {
      const vis = apen === navn;
      const farge = farger[ikon] ?? gull;
      return <View key={navn} style={{ marginBottom: vis ? 18 : 8 }}>
        <View style={{ marginHorizontal: 16, borderRadius: 22, backgroundColor: colors.surface }}>
          <Pressable accessibilityRole="button" accessibilityState={{ expanded: vis }} onPress={() => {
            settApen(vis ? '' : navn);
            if (!besokt.includes(navn)) settBesokt(old => [...old, navn]);
          }} style={[s.rad, s.valg, vis && { backgroundColor: farge + '12', borderColor: farge + '66' }]}>
            <View style={[s.ikon, { backgroundColor: vis ? farge : farge + '20' }]}><Icon name={ikon} color={vis ? colors.bgDeep : farge} /></View>
            <View style={{ flex: 1, gap: 3 }}>
              <T size={15} weight="semibold">{navn}</T>
              <T size={12} color={colors.textDim}>{info}</T>
            </View>
            <Icon name={vis ? 'chevronUp' : 'chevronDown'} size={18} color={vis ? farge : colors.textDim} />
          </Pressable>
        </View>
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
  return <Seksjon tittel={tittel}>{felt.map(({ id, navn, verdi, valg, verdier, hint }, i) => {
    const skille = i > 0 && s.skille;
    if (typeof verdi === 'boolean') return <View key={id} style={skille}><Linje tittel={navn} under={hint}>
      <Switch accessibilityLabel={navn} disabled={venter} trackColor={{ true: '#D9A441' }} value={verdi} onValueChange={on => void lagre(id, on)} />
    </Linje></View>;
    const label = valg[verdier.indexOf(verdi)] ?? 'Fra enheten';
    return <Pressable key={id} disabled={venter} accessibilityRole="button" accessibilityLabel={navn + ', ' + label} style={[s.rad, skille, { minHeight: 44 }]}
      onPress={() => showMenu({ title: navn, subtitle: hint, actions: valg.map((text, i) => ({
        text, active: verdi === verdier[i], onPress: () => { if (verdi !== verdier[i]) void lagre(id, verdier[i]); },
      })) })}>
      <View style={{ flex: 1, gap: 3 }}>
        <T size={14} weight="medium">{navn}</T>
        {!!hint && <T size={12} color={colors.textDim}>{hint}</T>}
      </View>
      <T size={14} color={gull} style={{ maxWidth: '48%', textAlign: 'right' }}>{label}</T>
      <Icon name="chevronRight" size={16} color={colors.textDim} />
    </Pressable>;
  })}</Seksjon>;
}

const s = StyleSheet.create({
  skille: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line, paddingTop: 12 },
  rad: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  valg: { padding: 15, borderRadius: 22, borderWidth: 1, borderColor: 'transparent' },
  ikon: { width: 40, height: 40, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: '#D9A44115' },
});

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

type Rad = { navn: string; info: string; ikon: IconName; innhold: ReactNode };
export function Oppsettmeny({ rader }: { rader: Rad[] }) {
  const [apen, settApen] = useState('');
  // Behold panelene slik at oppdateringer og ulagrede valg overlever et menybytte.
  const [besokt, settBesokt] = useState<string[]>([]);
  return <View style={{ marginTop: 24 }}>
    <T size={22} weight="bold" style={{ marginHorizontal: 20, marginBottom: 12 }}>Lyd og oppsett</T>
    {rader.map(({ navn, info, ikon, innhold }) => {
      const vis = apen === navn;
      return <View key={navn} style={{ marginBottom: vis ? 20 : 6 }}>
        <View style={{ marginHorizontal: 16, borderRadius: 18, backgroundColor: colors.surface }}>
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
  rad: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  valg: { padding: 14, borderRadius: 18, borderWidth: 1, borderColor: '#FFFFFF0F' },
  ikon: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: '#D9A44115' },
});

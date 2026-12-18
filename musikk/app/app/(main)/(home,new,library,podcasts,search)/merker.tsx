import { useState } from 'react';
import { View, useWindowDimensions } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { api } from '../../../src/api';
import { Icon } from '../../../src/components/Icon';
import { Screen } from '../../../src/components/Screen';
import { Cover, ErrorView, IconButton, Loading, T } from '../../../src/components/ui';
import { useQuery } from '../../../src/hooks';
import { lyttermerker } from '../../../src/merker';
import { colors, fonts } from '../../../src/theme';

export default function Merker() {
  const [offset, velg] = useState(0);
  const now = new Date();
  const dato = new Date(now.getFullYear(), now.getMonth() - offset, 1);
  const år = dato.getFullYear(), måned = dato.getMonth() + 1;
  const periode = dato.toLocaleDateString('nb-NO', { month: 'long', year: 'numeric' });
  const q = useQuery(() => api.recap(år, måned), [år, måned]);
  const kort = q.data?.year === år && q.data.month === måned ? lyttermerker(q.data) : [];
  const { width, fontScale } = useWindowDimensions();
  const str = width < 375 || fontScale > 1.25 ? 64 : 90;

  return <Screen title="Lyttermerker" back onRefresh={q.reload}>
    <View style={{ width: '100%', maxWidth: 620, alignSelf: 'center', paddingHorizontal: 16, gap: 14 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        {år > 2000 || måned > 1 ? <IconButton icon="back" label="Forrige måned" onPress={() => velg(n => n + 1)} /> : <View style={{ width: 44 }} />}
        <T weight="semibold" size={18}>{periode}</T>
        {offset ? <IconButton icon="chevronRight" label="Neste måned" onPress={() => velg(n => Math.max(0, n - 1))} /> : <View style={{ width: 44 }} />}
      </View>
      {q.loading ? <Loading /> : q.error ? <ErrorView message={q.error} onRetry={q.reload} /> :
        kort.length ? kort.map(m => <LinearGradient key={m.navn} colors={[m.farge, '#171618']} start={{x:0,y:0}} end={{x:1,y:1}}
          style={{ flexDirection: 'row', alignItems: 'center', padding: 20, borderRadius: 26, gap: 14 }}>
          <View style={{ flex: 1, gap: 7 }}>
            <T size={12} color="#FFE2A4" style={{ fontFamily: fonts.mono }}>{m.navn.toUpperCase()}</T>
            <T size={21} weight="bold" color="#FFFFFF">{m.tittel}</T>
            <T size={14} color="#F1EDEF" style={{ lineHeight: 21 }}>{m.tekst}</T>
          </View>
          <View style={{ padding: 4, borderRadius: 99, borderWidth: 1, borderColor: '#ffffff55' }}>
            {m.omslag ? <Cover size={str} coverId={m.omslag} seed={m.navn} rounded={str / 2} /> :
              <View style={{ width: str, height: str, borderRadius: str / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: '#17151E' }}>
                {[0.9, 0.79, 0.68, 0.57].map(f => <View key={f} style={{ position: 'absolute', width: str*f, height: str*f, borderRadius: str/2, borderWidth: 1, borderColor: '#A89CD44D' }} />)}
                <View style={{ backgroundColor: '#FFE2A4', borderRadius: 30, padding: 6 }}>
                  <Icon name="waves" size={str * 0.27} color="#382409" />
                </View>
              </View>}
            <View style={{ position: 'absolute', top: -3, left: -5, padding: 8, backgroundColor: '#FFE2A4', borderRadius: 22 }}>
              <Icon name={m.omslag ? 'star' : 'waves'} size={19} color="#382409" />
            </View>
          </View>
        </LinearGradient>) : <T weight="semibold" size={18}>Ingen merker denne måneden</T>}
      <T size={13} color={colors.textDim} style={{ lineHeight: 20 }}>Du får merker for fem avspillinger av artisten du har lyttet lengst til, tre avspillinger av samme sang eller én time med musikk. Tallene kommer fra din egen Recap.</T>
    </View>
  </Screen>;
}

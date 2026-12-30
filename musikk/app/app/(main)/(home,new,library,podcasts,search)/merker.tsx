import { lagStil, useFarger } from '../../../src/tema';
import { Picker } from '@react-native-picker/picker';
import { useState } from 'react';
import { Modal, Platform, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { api } from '../../../src/api';
import { Pressable } from '../../../src/components/Trykk';
import { Icon } from '../../../src/components/Icon';
import { Screen } from '../../../src/components/Screen';
import { Cover, ErrorView, IconButton, Loading, T } from '../../../src/components/ui';
import { useQuery } from '../../../src/hooks';
import { lyttermerker } from '../../../src/merker';
import { fonts } from '../../../src/theme';

export default function Merker() {
  const s = useStil();
  const colors = useFarger();
  const [offset, velg] = useState(0);
  const now = new Date();
  const dato = new Date(now.getFullYear(), now.getMonth() - offset, 1);
  const år = dato.getFullYear(), måned = dato.getMonth() + 1;
  const periode = dato.toLocaleDateString('nb-NO', { month: 'long', year: 'numeric' });
  const q = useQuery(() => api.recap(år, måned), [år, måned]);
  const kort = q.data?.year === år && q.data.month === måned ? lyttermerker(q.data) : [];
  const { width, fontScale } = useWindowDimensions();
  const str = width < 375 || fontScale > 1.25 ? 64 : 90;

  const [velger, vis] = useState<number | null>(null);
  const aaret = velger ?? år;
  const [utkast, settUtkast] = useState(måned);
  const maks = aaret === now.getFullYear() ? now.getMonth() + 1 : 12;
  const valgtMaaned = Math.min(utkast, maks);
  const velgMaaned = (n: number) => { velg(n); vis(null); };
  const knapp = <Pressable style={s.knapp} accessibilityRole="button" accessibilityLabel={'Velg måned, ' + periode}
    accessibilityState={{ expanded: velger !== null }} onPress={() => { settUtkast(måned); vis(år); }}>
    <T weight="semibold" size={14} numberOfLines={1} adjustsFontSizeToFit style={{ flexShrink: 1 }}>
      {dato.toLocaleDateString('nb-NO', { month: 'short', year: 'numeric' })}
    </T>
    <Icon name="chevronDown" size={16} color={colors.gold} />
  </Pressable>;

  return <Screen title="Lyttermerker" back actions={knapp} onRefresh={q.reload}>
    <Modal transparent animationType="fade" visible={velger !== null} onRequestClose={() => vis(null)}>
      <View style={s.bak}>
        <Pressable style={StyleSheet.absoluteFill} accessible={false} onPress={() => vis(null)} />
        <View style={s.ark} accessibilityViewIsModal onAccessibilityEscape={() => vis(null)}>
          {Platform.OS === 'ios' ? <>
            <View style={s.rad}>
              <Pressable accessibilityRole="button" style={s.valg} onPress={() => vis(null)}><T>Avbryt</T></Pressable>
              <Pressable accessibilityRole="button" style={s.valg}
                onPress={() => velgMaaned((now.getFullYear() - aaret) * 12 + now.getMonth() + 1 - valgtMaaned)}>
                <T weight="bold" color={colors.gold}>Ferdig</T>
              </Pressable>
            </View>
            <View style={s.rad}>
              <Picker accessibilityLabel="Måned" style={{ flex: 1.6 }} itemStyle={{ color: colors.text, fontSize: 20, height: 162 }}
                selectedValue={valgtMaaned} onValueChange={n => settUtkast(n)}>
                {Array.from({ length: maks }, (_, i) => {
                  const navn = new Date(aaret, i, 1).toLocaleDateString('nb-NO', { month: 'long' });
                  return <Picker.Item key={i} label={navn[0].toUpperCase() + navn.slice(1)} value={i + 1} />;
                })}
              </Picker>
              <Picker accessibilityLabel="År" style={{ flex: 1 }} itemStyle={{ color: colors.text, fontSize: 20, height: 162 }}
                selectedValue={aaret} onValueChange={n => vis(n)}>
                {Array.from({ length: now.getFullYear() - 1999 }, (_, i) =>
                  <Picker.Item key={i} label={String(2000 + i)} value={2000 + i} />)}
              </Picker>
            </View>
            <Pressable accessibilityRole="button" style={[s.valg, { alignSelf: 'center' }]} onPress={() => velgMaaned(0)}>
              <T weight="semibold" color={colors.gold}>Denne måneden</T>
            </Pressable>
          </> : <>
            <View style={s.rad}>
              <IconButton icon="back" label="Forrige år" onPress={aaret > 2000 ? () => vis(aaret - 1) : undefined}
                color={aaret > 2000 ? colors.text : colors.line} />
              <T size={20} weight="bold" accessibilityRole="header">{aaret}</T>
              <IconButton icon="chevronRight" label="Neste år" onPress={aaret < now.getFullYear() ? () => vis(aaret + 1) : undefined}
                color={aaret < now.getFullYear() ? colors.text : colors.line} />
            </View>
            <ScrollView contentContainerStyle={s.rutenett}>
              {Array.from({ length: 12 }, (_, i) => {
                const n = (now.getFullYear() - aaret) * 12 + now.getMonth() - i;
                const valgt = n === offset;
                const navn = new Date(aaret, i, 1).toLocaleDateString('nb-NO', { month: 'long' });
                return <Pressable key={i} accessibilityRole="button" accessibilityLabel={navn + ' ' + aaret}
                  accessibilityState={{ selected: valgt, disabled: n < 0 }} disabled={n < 0}
                  style={[s.maaned, valgt && { backgroundColor: colors.gold }]} onPress={() => velgMaaned(n)}>
                  <T size={13} weight="semibold" color={valgt ? colors.bg : n < 0 ? colors.textFaint : colors.text}
                    style={{ textTransform: 'capitalize' }} numberOfLines={1} adjustsFontSizeToFit>{navn}</T>
                </Pressable>;
              })}
            </ScrollView>
            <View style={s.rad}>
              <Pressable accessibilityRole="button" style={s.valg} onPress={() => velgMaaned(0)}><T weight="bold" color={colors.gold}>Denne måneden</T></Pressable>
              <Pressable accessibilityRole="button" style={s.valg} onPress={() => vis(null)}><T weight="medium">Lukk</T></Pressable>
            </View>
          </>}
        </View>
      </View>
    </Modal>
    <View style={{ width: '100%', maxWidth: 620, alignSelf: 'center', paddingHorizontal: 16, gap: 14 }}>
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

const useStil = lagStil(colors => StyleSheet.create({
  knapp: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 44, maxWidth: 148, paddingHorizontal: 14, borderRadius: 22, backgroundColor: colors.surface2 },
  bak: { flex: 1, backgroundColor: '#0009', justifyContent: 'center', alignItems: 'center', padding: 16 },
  ark: { backgroundColor: colors.surface, borderRadius: 26, padding: 14, gap: 12, width: '100%', maxWidth: 420, maxHeight: '90%' },
  rad: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  rutenett: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  maaned: { flexBasis: '30%', flexGrow: 1, height: 48, borderRadius: 16, backgroundColor: colors.surface2, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  valg: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 8 },
}));

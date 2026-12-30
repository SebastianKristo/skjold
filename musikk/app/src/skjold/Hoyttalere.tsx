import { useFarger } from '../tema';
import { useState, type ReactNode } from 'react';
import { Linking, Platform, ScrollView, View } from 'react-native';
import { AIRPLAY_PICKER, showAirPlayPicker } from '../../modules/klang-airplay';
import { CHROMECAST, chromecast } from '../cast/chromecast';
import { Icon } from '../components/Icon';
import { Glass } from '../components/Glass';
import { showMenu } from '../components/Menu';
import { Pressable } from '../components/Trykk';
import { T } from '../components/ui';
import type { Output } from '../types';
import { Produktbilde } from './Produktbilde';
import { grupper, spillerModell, tilkobling } from './modell';

const ios = Platform.OS === 'ios';
const navn: Record<string, string> = {
  airport: 'AirPort Express', nestHub: 'Nest Hub', cast: 'Chromecast', castAudio: 'Chromecast Audio',
  castTV: 'Chromecast med Google TV', sbTouch: 'Squeezebox Touch', sbBoom: 'Squeezebox Boom',
  sbRadio: 'Squeezebox Radio', symfoniskLampe: 'SYMFONISK bordlampe', argon: 'Argon Audio', rn602: 'Yamaha R-N602',
};

export function Hoyttalere({ liste, valgt, kort, aktivLyd }: {
  liste: Output[]; valgt?: string; kort: (o: Output) => ReactNode; aktivLyd: boolean;
}) {
  const colors = useFarger();
  const [etterMerke, settMerke] = useState(true);
  const [filter, settFilter] = useState('Alle');
  const [aapen, vis] = useState('');
  const grupperte = grupper(liste, etterMerke);
  const valg = ['Alle', ...grupperte.map(([felt]) => felt)];
  const valgtFilter = valg.includes(filter) ? filter : 'Alle';
  const bytt = () => { settMerke(!etterMerke); settFilter('Alle'); };
  const velg = (felt: string) => { settFilter(felt); };
  const meny = () => showMenu({
    title: 'Andre høyttalere', actions: [
      { text: etterMerke ? 'Vis etter tilkobling' : 'Vis etter merke', icon: 'sort', onPress: bytt },
      ...valg.map(text => ({ text, active: valgtFilter === text, onPress: () => velg(text) })),
    ],
  });
  const synlige = grupperte.filter(([felt]) => valgtFilter === 'Alle' || valgtFilter === felt);
  return <>
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <T weight="bold" size={ios ? 22 : 24} style={{ flex: 1 }}>Andre høyttalere</T>
      {ios ? <Glass radius={22} interactive>
        <Pressable accessibilityRole="button" accessibilityLabel={'Filtrer høyttalere, ' + valgtFilter} onPress={meny}
          style={{ minHeight: 44, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <T weight="semibold" size={14}>{valgtFilter}</T><Icon name="chevronDown" size={16} />
        </Pressable>
      </Glass> : <Pressable accessibilityRole="button" accessibilityLabel={etterMerke ? 'Vis etter tilkobling' : 'Vis etter merke'} onPress={bytt}
        style={({ pressed }) => ({ width: 48, height: 48, borderRadius: pressed ? 12 : 24, backgroundColor: pressed ? '#ffb4aa' : '#59332f', alignItems: 'center', justifyContent: 'center' })}>
        {({ pressed }) => <Icon name="sliders" size={23} color={pressed ? '#3b100c' : '#ffb4aa'} />}
      </Pressable>}
    </View>
    {!ios && liste.length > 0 && <ScrollView horizontal key={String(etterMerke)} showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
      {valg.map(felt => {
        const paa = felt === valgtFilter;
        return <Pressable key={felt} accessibilityRole="button" accessibilityState={{ selected: paa }} onPress={() => velg(felt)}
          style={({ pressed }) => ({ paddingHorizontal: 16, minHeight: 46, flexDirection: 'row', gap: 6, alignItems: 'center',
            borderRadius: pressed ? 14 : 24, backgroundColor: paa ? '#ffb4aa' : colors.surface2 })}>
          {paa && <Icon name="check" color="#3b100c" size={16} />}
          <T size={13} weight="bold" color={paa ? '#3b100c' : colors.text}>{felt}</T>
        </Pressable>;
      })}
    </ScrollView>}
    {!ios && liste.length > 0 && <T size={12} color={colors.textDim}>{synlige.reduce((sum, [, items]) => sum + items.length, 0)} funnet · Etter {etterMerke ? 'merke' : 'tilkobling'}</T>}
    {synlige.map(([felt, items]) => <View key={felt} style={{ gap: 7, marginTop: ios ? 8 : 4 }}>
      <T weight={ios ? 'medium' : 'bold'} size={ios ? 13 : 15} color={ios ? colors.textDim : colors.text} style={{ marginLeft: ios ? 14 : 4 }}>
        {ios ? felt.toUpperCase() : felt}  <T size={12} color={colors.textFaint}>{items.length}</T>
      </T>
      <View style={{ borderRadius: ios ? 18 : 24, overflow: 'hidden', gap: ios ? 0 : 3 }}>
        {items.map((o, i) => {
          const aktiv = valgt === o.id;
          const spiller = aktiv ? aktivLyd : o.playing;
          const utvidet = aapen === o.id;
          const modell = spillerModell(o.kind, o.model, o.name);
          const info = navn[modell] || o.model || o.product || tilkobling(o);
          const status = !o.connected && !aktiv ? 'Frakoblet' : spiller ? 'Spiller' : aktiv ? 'Valgt' : '';
          return <View key={o.id} style={{ backgroundColor: aktiv && !ios ? (colors.lys ? colors.faneValgt : '#462624') : colors.lys ? colors.surface : '#202020', borderRadius: ios ? 0 : 6 }}>
            {ios && i > 0 && <View style={{ height: 0.5, marginLeft: 91, backgroundColor: colors.line }} />}
            <Pressable accessibilityRole="button" accessibilityState={{ expanded: utvidet, selected: aktiv }}
              onPress={() => { vis(utvidet ? '' : o.id); }}
              style={({ pressed }) => ({ flexDirection: 'row', gap: 12, paddingHorizontal: 13, paddingVertical: 10, alignItems: 'center',
                backgroundColor: pressed ? `rgba(${colors.blekk},0.08)` : 'transparent' })}>
              <Produktbilde type={o.kind === 'skjold' ? undefined : o.kind} produkt={o.kind === 'skjold' ? o.product : o.model} navn={o.name} bredde={ios ? 64 : 74} hoyde={ios ? 52 : 62} />
              <View style={{ flex: 1, gap: 4 }}>
                <T size={16} weight={ios ? 'semibold' : 'bold'} numberOfLines={2} color={aktiv ? ios || colors.lys ? colors.accent : '#ffbaae' : colors.text}>{o.name}</T>
                <T color={aktiv && !ios && !colors.lys ? '#f3c6bf' : colors.textDim} size={12} numberOfLines={2}>{info}{status ? ' · ' + status : ''}</T>
              </View>
              <View style={{ width: ios ? 24 : 36, height: 36, borderRadius: 18, justifyContent: 'center', alignItems: 'center',
                backgroundColor: ios ? 'transparent' : aktiv ? '#ff7666' : colors.lys ? colors.surface3 : '#343333' }}>
                <Icon name={utvidet ? 'chevronUp' : spiller ? 'waves' : aktiv ? 'check' : 'chevronRight'} size={ios ? 18 : 21}
                  color={aktiv ? ios ? colors.accent : '#38120c' : ios ? colors.textFaint : colors.text} />
              </View>
            </Pressable>
            {utvidet && kort(o)}
            {utvidet && modell.startsWith('cast') && <View style={{ paddingHorizontal: 16, paddingBottom: 12 }}>
              <T size={11} color={colors.textDim}>Utsnitt av <T size={11} accessibilityRole="link" onPress={() => void Linking.openURL('https://commons.wikimedia.org/wiki/File:Collection_of_Chromecast_devices.jpg')} style={{ textDecorationLine: 'underline' }}>Y2kcrazyjoker4</T> · <T size={11} accessibilityRole="link" onPress={() => void Linking.openURL('https://creativecommons.org/licenses/by-sa/4.0/')} style={{ textDecorationLine: 'underline' }}>CC BY-SA 4.0</T></T>
            </View>}
          </View>;
        })}
      </View>
    </View>)}
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16 }}>
      {AIRPLAY_PICKER && <Pressable accessibilityRole="button" onPress={() => showAirPlayPicker()} style={{ flexDirection: 'row', gap: 8, alignItems: 'center', minHeight: 44 }}>
        <Icon name="airplay" size={19} color={colors.accent} /><T color={colors.accent}>AirPlay</T>
      </Pressable>}
      {CHROMECAST && <Pressable accessibilityRole="button" onPress={() => chromecast.showDialog()} style={{ flexDirection: 'row', gap: 8, alignItems: 'center', minHeight: 44 }}>
        <Icon name="cast" size={19} color={colors.accent} /><T color={colors.accent}>Google Cast</T>
      </Pressable>}
    </View>
  </>;
}

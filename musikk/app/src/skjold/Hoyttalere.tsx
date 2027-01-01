import { useFarger } from '../tema';
import { useState, type ReactNode } from 'react';
import { Linking, Platform, ScrollView, View } from 'react-native';
import { AIRPLAY_PICKER, showAirPlayPicker } from '../../modules/klang-airplay';
import { CHROMECAST, chromecast } from '../cast/chromecast';
import { Icon } from '../components/Icon';
import { spillerstatus } from './spillerstatus';
import { Enhetskort, Overskrift, useRomstil } from './Enhetskort';
import { showMenu } from '../components/Menu';
import { Pressable } from '../components/Trykk';
import { T } from '../components/ui';
import type { Output } from '../types';

import { grupper, spillerModell, tilkobling } from './modell';

const android = Platform.OS === 'android';
const navn: Record<string, string> = {
  airport: 'AirPort Express', nestHub: 'Nest Hub', cast: 'Chromecast', castAudio: 'Chromecast Audio',
  castTV: 'Chromecast med Google TV', sbTouch: 'Squeezebox Touch', sbBoom: 'Squeezebox Boom',
  sbRadio: 'Squeezebox Radio', symfoniskLampe: 'SYMFONISK bordlampe', argon: 'Argon Audio', rn602: 'Yamaha R-N602',
};

export function Hoyttalere({ liste, valgt, kort, aktivLyd }: {
  liste: Output[]; valgt?: string; kort: (o: Output) => ReactNode; aktivLyd: boolean;
}) {
  const colors = useFarger();
  const s = useRomstil();
  const [etterMerke, settMerke] = useState(true);
  const [filter, settFilter] = useState('Alle');
  const [aapen, vis] = useState('');
  const grupperte = grupper(liste, etterMerke);
  const valg = ['Alle', ...grupperte.map(([felt]) => felt)];
  const valgtFilter = valg.includes(filter) ? filter : 'Alle';
  const bytt = () => { settMerke(!etterMerke); settFilter('Alle'); };
  const velg = (felt: string) => { settFilter(felt); };
  const meny = () => showMenu({
    title: 'Vis spillere', subtitle: 'Grupper etter', quickStyle: 'tiles',
    quick: [
      { text: 'Merke', icon: 'speaker', active: etterMerke, onPress: () => { if (!etterMerke) bytt(); } },
      { text: 'Tilkobling', icon: 'devices', active: !etterMerke, onPress: () => { if (etterMerke) bytt(); } },
    ],
    actions: valg.map(text => ({ text, active: valgtFilter === text, onPress: () => velg(text) })),
  });
  const synlige = grupperte.filter(([felt]) => valgtFilter === 'Alle' || valgtFilter === felt);
  return <>
    <Overskrift tittel="Musikkspillere" barn={liste.length > 0 &&
      <Pressable accessibilityRole="button" accessibilityLabel={'Filtrer spillere, ' + valgtFilter} onPress={meny}
        style={({ pressed }) => [s.knapp, { maxWidth: '70%' }, pressed && { opacity: 0.7 }]}>
        <Icon name="sliders" size={16} />
        <T weight="semibold" style={{ flexShrink: 1 }} numberOfLines={1} size={13}>{valgtFilter !== 'Alle' ? valgtFilter : etterMerke ? 'Merke' : 'Tilkobling'}</T>
        <Icon name="chevronDown" size={14} />
      </Pressable>} />
    {android && liste.length > 0 && <ScrollView horizontal key={String(etterMerke)} showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
      {valg.map(felt => {
        const paa = felt === valgtFilter;
        return <Pressable key={felt} accessibilityRole="button" accessibilityState={{ selected: paa }} onPress={() => velg(felt)}
          style={({ pressed }) => [s.knapp, { borderRadius: pressed ? 14 : 24, backgroundColor: paa ? colors.text : colors.surface2 }]}>
          {paa && <Icon name="check" color={colors.bg} size={16} />}
          <T size={13} weight="bold" color={paa ? colors.bg : colors.text}>{felt}</T>
        </Pressable>;
      })}
    </ScrollView>}
    {synlige.map(([felt, items]) => <View key={felt} style={{ gap: 9 }}>
      <T size={13} weight="semibold" color={colors.textDim}>{felt} · {items.length}</T>
      <View style={{ gap: 9 }}>
        {items.map(o => {
          const aktiv = valgt === o.id;
          const { av, spiller, status } = spillerstatus(o, aktiv, aktivLyd);
          const utvidet = aapen === o.id;
          const modell = spillerModell(o.kind, o.model, o.name);
          const info = navn[modell] || o.model || o.product || tilkobling(o);
          return <Enhetskort key={o.id} navn={o.name} modell={info} status={status} spiller={spiller}
            valgt={aktiv} utilgjengelig={av} utvidet={utvidet} apne={() => vis(utvidet ? '' : o.id)}
            type={o.kind === 'skjold' ? undefined : o.kind} produkt={o.kind === 'skjold' ? o.product : o.model}>
            {utvidet && kort(o)}
            {utvidet && modell.startsWith('cast') && <View style={{ paddingHorizontal: 16, paddingBottom: 12 }}>
              <T size={11} color={colors.textDim}>Utsnitt av <T size={11} accessibilityRole="link" onPress={() => void Linking.openURL('https://commons.wikimedia.org/wiki/File:Collection_of_Chromecast_devices.jpg')} style={{ textDecorationLine: 'underline' }}>Y2kcrazyjoker4</T> · <T size={11} accessibilityRole="link" onPress={() => void Linking.openURL('https://creativecommons.org/licenses/by-sa/4.0/')} style={{ textDecorationLine: 'underline' }}>CC BY-SA 4.0</T></T>
            </View>}
          </Enhetskort>;
        })}
      </View>
    </View>)}
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {AIRPLAY_PICKER && <Pressable accessibilityRole="button" onPress={() => showAirPlayPicker()} style={[s.knapp, { backgroundColor: colors.lys ? colors.surface : '#202020' }]}>
        <Icon name="airplay" size={19} color={colors.accent} /><T color={colors.accent}>AirPlay</T>
      </Pressable>}
      {CHROMECAST && <Pressable accessibilityRole="button" onPress={() => chromecast.showDialog()} style={[s.knapp, { backgroundColor: colors.lys ? colors.surface : '#202020' }]}>
        <Icon name="cast" size={19} color={colors.accent} /><T color={colors.accent}>Google Cast</T>
      </Pressable>}
    </View>
  </>;
}

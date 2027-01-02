import { useFarger } from '../tema';
import { åpneSpiller } from '../nav';
import { DraArk } from './DraArk';
import { enhetUrl, type EnhetStatus } from './logikk';
import { lanId } from '../cast/lanLogikk';
import { useState } from 'react';
import { Image, Modal, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Pressable } from '../components/Trykk';
import { Cover, T, IconButton } from '../components/ui';
import { player } from '../player';
import type { Output } from '../types';
import { Produktbilde } from './Produktbilde';
import { Icon } from '../components/Icon';
import { useRomarkStil } from './romark';

export function TaOverRom({ st, vert, navn, farge }: { st: EnhetStatus; vert: string; navn?: string; farge?: string }) {
  if (!st.pa || !st.spiller || st.kilde !== 'radio' || !st.lyrionSpiller) return null;
  const server = st.lyrionServer ? 'http://' + st.lyrionServer : enhetUrl(vert, '/api/lms/rpc');
  return <TaOver enhet={{ id: lanId(server, st.lyrionSpiller), name: navn || st.navn, product: st.produkt,
    kind: 'skjold', playing: true, connected: true, lan: true }}
    tittel={st.tittel} artist={st.artist} tid={st.posisjon} omslag={st.omslag} farge={farge} />;
}

export function TaOver({ enhet, tittel, artist, tid, coverId, omslag, farge }: {
  enhet: Output; tittel?: string; artist?: string; tid?: number; coverId?: string; omslag?: string; farge?: string;
}) {
  const s = useRomarkStil();
  const colors = useFarger();
  const insets = useSafeAreaInsets();
  const [flytt, settFlytt] = useState(false);
  const [vis, settVis] = useState(false);
  const [venter, settVenter] = useState(false);
  const [feil, settFeil] = useState('');
  const lukk = () => { if (!venter) settVis(false); };
  async function velg(flytt: boolean) {
    if (venter) return;
    settVenter(true);
    settFeil('');
    try {
      await player.taOver(enhet, flytt);
      settVis(false);
      åpneSpiller();
    } catch (e) {
      settFeil(e instanceof Error ? e.message : 'Kunne ikke hente spillekøen.');
    } finally { settVenter(false); }
  }
  const valg = (hit: boolean, tekst: string, forklaring: string) => {
    const valgt = flytt === hit;
    return <Pressable accessibilityRole="radio" accessibilityState={{ checked: valgt, disabled: venter }}
      disabled={venter} onPress={() => { settFlytt(hit); settFeil(''); }}
      style={({ pressed }) => [rad, s.valg, valgt && s.markert, pressed && { opacity: 0.7 }]}>
      <View style={[s.mini, { backgroundColor: colors.surface3 }]}>
        {hit ? <Icon name="phone" size={30} /> :
          <Produktbilde bredde={62} hoyde={54} produkt={enhet.product || enhet.model}
            type={enhet.product ? undefined : enhet.kind} navn={enhet.name} />}
      </View>
      <View style={{ flex: 1, gap: 3 }}>
        <T weight="semibold">{tekst}</T>
        <T size={13} color={valgt ? colors.teal : colors.textDim}>{forklaring}</T>
      </View>
      <View style={[s.ring, valgt && { backgroundColor: colors.teal, borderColor: colors.teal }]}>
        {valgt && <Icon name="check" size={16} color={colors.bgDeep} />}
      </View>
    </Pressable>;
  };
  return <>
    <IconButton icon="devices" size={21} color={farge ?? colors.textDim}
      label={'Ta over musikken fra ' + enhet.name} onPress={() => { settFeil(''); settFlytt(false); settVis(true); }} />
    {vis && <Modal transparent animationType="slide" onRequestClose={lukk}>
      <View style={s.bakgrunn}>
        <Pressable style={StyleSheet.absoluteFill} onPress={lukk} accessible={false} />
        <DraArk glirInn={false} lukk={lukk} last={venter}
          style={[s.ark, { height: 'auto', maxHeight: '88%', paddingBottom: Math.max(24, insets.bottom + 10) }]}>
          <View style={rad}>
            {omslag ? <Image source={{ uri: omslag }} style={s.cover} /> : coverId ?
              <Cover coverId={coverId} size={46} rounded={11} /> :
              <View style={s.cover}><Icon name="speaker" size={23} /></View>}
            <View style={{ flex: 1 }}>
              <T weight="bold" numberOfLines={2}>{tittel || 'Spilles nå'}</T>
              <T size={13} color={colors.textDim} numberOfLines={1}>{[enhet.name, artist].filter(Boolean).join(' · ')}</T>
            </View>
            <IconButton icon="close" label="Lukk" onPress={venter ? undefined : lukk} />
          </View>
          <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={s.skille}>
            <T size={22} weight="bold">Ta over musikken</T>
            <T color={colors.textDim} size={13} style={{ marginVertical: 8 }}>
              {tid ? 'Fortsett fra ' + Math.floor(tid / 60) + ':' + String(Math.floor(tid % 60)).padStart(2, '0') + ' med samme kø.' : 'Se hva som spiller og hva som kommer etterpå.'}
            </T>
            <View accessibilityRole="radiogroup">
              {valg(false, 'Styr fra mobilen', 'Lyden fortsetter på ' + enhet.name + '.')}
              {valg(true, 'Flytt lyden hit', 'Enheten settes på pause når mobilen spiller.')}
            </View>
            {!!feil && <T accessibilityRole="alert" style={{ marginTop: 10 }} color={colors.danger}>{feil}</T>}
          </ScrollView>
          <Pressable accessibilityRole="button" accessibilityState={{ busy: venter, disabled: venter }}
            disabled={venter} style={({ pressed }) => [s.bruk, (pressed || venter) && { opacity: 0.6 }]}
            onPress={() => void velg(flytt)}>
            <T weight="bold" color={colors.bgDeep}>{venter ? 'Kobler til …' : flytt ? 'Flytt lyden hit' : 'Styr fra mobilen'}</T>
          </Pressable>
        </DraArk>
      </View>
    </Modal>}
  </>;
}

const rad = { flexDirection: 'row', alignItems: 'center', gap: 9 } as const;

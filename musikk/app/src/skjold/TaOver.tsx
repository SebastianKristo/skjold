import { enhetUrl, type EnhetStatus } from './logikk';
import { lanId } from '../cast/lanLogikk';
import { useState } from 'react';
import { Modal, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { Pressable } from '../components/Trykk';
import { T, IconButton } from '../components/ui';
import { player } from '../player';
import { colors } from '../theme';
import type { Output } from '../types';
import { Produktbilde } from './Produktbilde';
import { SkjoldMerke, Veivalg } from './Veiviser';

export function TaOverRom({ st, vert, navn }: { st: EnhetStatus; vert: string; navn?: string }) {
  if (!st.pa || !st.spiller || st.kilde !== 'radio' || !st.lyrionSpiller) return null;
  const server = st.lyrionServer ? 'http://' + st.lyrionServer : enhetUrl(vert, '/api/lms/rpc');
  return <TaOver enhet={{ id: lanId(server, st.lyrionSpiller), name: navn || st.navn, product: st.produkt,
    kind: 'skjold', playing: true, connected: true, lan: true }}
    tittel={st.tittel} artist={st.artist} tid={st.posisjon} />;
}

export function TaOver({ enhet, tittel, artist, tid }: {
  enhet: Output; tittel?: string; artist?: string; tid?: number;
}) {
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
      router.push('/player');
    } catch (e) {
      settFeil(e instanceof Error ? e.message : 'Kunne ikke hente spillekøen.');
    } finally { settVenter(false); }
  }
  return <>
    <Pressable accessibilityRole="button" onPress={() => { settFeil(''); settVis(true); }}
      style={{ minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 24, backgroundColor: '#0003' }}>
      <T size={14} weight="semibold" color={colors.gold}>Ta over musikken</T>
    </Pressable>
    {vis && <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={lukk}>
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
        <ScrollView contentContainerStyle={s.side}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <SkjoldMerke />
            <IconButton icon="close" label="Lukk" onPress={venter ? undefined : lukk} />
          </View>
          <Produktbilde bredde={310} hoyde={170} produkt={enhet.product || enhet.model}
            type={enhet.product ? undefined : enhet.kind} navn={enhet.name} />
          <T color={colors.teal} size={13} weight="semibold">●  Spiller i {enhet.name}</T>
          <T size={25} weight="extrabold" numberOfLines={2}>{tittel || 'Spilles nå'}</T>
          {!!artist && <T color={colors.textDim}>{artist}</T>}
          <View style={{ flex: 1 }} />
          <View style={s.ark}>
            <T size={22} weight="bold">Ta over musikken</T>
            <T color={colors.textDim} size={14}>{tid ? 'Fortsett fra ' + Math.floor(tid / 60) + ':' + String(Math.floor(tid % 60)).padStart(2, '0') + ' med samme kø.' : 'Se hva som spiller og hva som kommer etterpå.'}</T>
            {venter ? <T accessibilityLiveRegion="polite">Kobler til …</T> : <>
              <Veivalg ikon="speaker" navn="Styr fra mobilen" tekst={'Lyden fortsetter i ' + enhet.name + '.'} velg={() => void velg(false)} />
              <Veivalg ikon="phone" navn="Flytt lyden hit" tekst="Rommet settes på pause når mobilen spiller." velg={() => void velg(true)} />
            </>}
            {!!feil && <T accessibilityRole="alert" color={colors.danger}>{feil}</T>}
          </View>
        </ScrollView>
      </SafeAreaView>
    </Modal>}
  </>;
}

const s = StyleSheet.create({
  side: { flexGrow: 1, width: '100%', maxWidth: 540, alignSelf: 'center', padding: 18, gap: 10 },
  ark: { backgroundColor: colors.surface, borderRadius: 26, padding: 16, gap: 12 },
});

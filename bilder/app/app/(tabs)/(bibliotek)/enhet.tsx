import { colors } from '../../../src/theme';
import { Image } from 'expo-image';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, FlatList, Linking, Modal, Platform, ScrollView, View } from 'react-native';
import { Redirect, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { VideoView, useVideoPlayer } from 'expo-video';
import type { Album, Asset, PermissionResponse } from 'expo-media-library/legacy';
import { Button, Chip, Empty, ErrorView, Header, IconButton, Loading, T } from '../../../src/components/ui';
import { Pressable } from '../../../src/components/Trykk';
import { delLokale } from '../../../src/delFiler';
import { Icon } from '../../../src/components/Icon';
import { useFold, useBottomInset } from '../../../src/components/layout';
import { albumNavn } from '../../../src/normalize';
import { duration } from '../../../src/format';
import { useFarger } from '../../../src/Palett';

const bibliotek = () => require('expo-media-library/legacy') as typeof import('expo-media-library/legacy');

export default function Enhet() {
  if (Platform.OS === 'web') return <Redirect href="/bibliotek" />;
  return <Enhetsbilder />;
}

function Enhetsbilder() {
  const fold = useFold();
  const [modus, endre] = useState(false);
  const [rett, settRett] = useState<PermissionResponse>();
  const [feil, settFeil] = useState(false);
  const runde = useRef(0);
  const sjekk = useCallback(async (be = false) => {
    const nr = ++runde.current;
    settFeil(false);
    try {
      const ml = bibliotek();
      const p = await (be ? ml.requestPermissionsAsync : ml.getPermissionsAsync)(false, ['photo', 'video']);
      if (nr === runde.current) settRett(p);
    } catch { if (nr === runde.current) settFeil(true); }
  }, []);
  useFocusEffect(useCallback(() => {
    void sjekk();
    const sub = AppState.addEventListener('change', status => {
      if (status === 'active') void sjekk();
      else if (status === 'background') { ++runde.current; settRett(undefined); }
    });
    return () => { ++runde.current; sub.remove(); settRett(undefined); };
  }, [sjekk]));

  return <View style={{ flex: 1 }}>
    <Header back title="På denne enheten" large={fold} right={fold && rett?.granted ? <Chip label={modus ? 'Ferdig' : 'Velg'} tonal active onPress={() => endre(!modus)} /> : undefined} />
    {feil ? <ErrorView message="Fikk ikke sjekket tilgang til bilder." onRetry={() => sjekk()} />
      : !rett ? <Loading />
      : rett.granted || rett.accessPrivileges === 'limited' ? (
        <Lokalt modus={fold && modus} key={runde.current} begrenset={rett.accessPrivileges === 'limited'} />
      ) : (
        <Empty icon="phone" title="Vis bilder fra enheten" text="Gi tilgang til bildene og videoene du vil se her. Dette starter ingen backup.">
          <Button title={rett.canAskAgain ? 'Gi tilgang' : 'Åpne innstillinger'} onPress={() => rett.canAskAgain ? void sjekk(true) : void Linking.openSettings()} />
        </Empty>
      )}
  </View>;
}

function Lokalt({ begrenset, modus }: { begrenset: boolean; modus: boolean }) {
  const fold = useFold();
  const [album, settAlbum] = useState<Album[]>([]);
  const [valgt, velg] = useState<string>();
  useEffect(() => {
    let aktiv = true;
    bibliotek().getAlbumsAsync({ includeSmartAlbums: true }).then(liste => {
      if (aktiv) settAlbum(liste.filter(a => a.assetCount > 0).sort((a,b) => b.assetCount - a.assetCount));
    }).catch(() => {}); // Alle bilder virker også uten albumtilgang.
    return () => { aktiv = false; };
  }, []);
  return <>
    <View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ padding: 12, gap: 8 }}>
        <Chip tonal={fold} label="Alle" active={!valgt} onPress={() => velg(undefined)} />
        {begrenset && <Chip label="Endre tilgang" onPress={() => void Linking.openSettings()} />}
        {album.map(a => <Chip tonal={fold} key={a.id} label={albumNavn(a.title)} active={valgt === a.id} onPress={() => velg(a.id)} />)}
      </ScrollView>
    </View>
    <Ruter modus={modus} key={valgt ?? 'alle'} album={valgt} />
  </>;
}

function Ruter({ album, modus }: { album?: string; modus: boolean }) {
  const fold = useFold();
  const [valgte, marker] = useState<Asset[]>([]);
  const [deler, del] = useState(false);
  useEffect(() => { if (!modus) marker([]); }, [modus]);
  const farger = useFarger();
  const bunn = useBottomInset();
  const [bredde, settBredde] = useState(0);
  const [bilder, settBilder] = useState<Asset[]>([]);
  const [vis, velg] = useState<Asset>();
  const [feil, settFeil] = useState(false);
  const [klar, settKlar] = useState(false);
  const side = useRef({ etter: undefined as string | undefined, mer: true, henter: false });
  const hent = useCallback(async () => {
    const s = side.current;
    if (!s.mer || s.henter) return;
    s.henter = true;
    settFeil(false);
    try {
      const ml = bibliotek();
      const svar = await ml.getAssetsAsync({ album, first: 60, after: s.etter,
        mediaType: [ml.MediaType.photo, ml.MediaType.video], sortBy: [[ml.SortBy.creationTime, false]] });
      s.mer = svar.hasNextPage && !!svar.endCursor && svar.endCursor !== s.etter;
      s.etter = svar.endCursor;
      settBilder(forrige => {
        const ids = new Set(forrige.map(a => a.id));
        return forrige.concat(svar.assets.filter(a => !ids.has(a.id)));
      });
    } catch { settFeil(true); }
    finally { s.henter = false; settKlar(true); }
  }, [album]);
  useEffect(() => { void hent(); }, [hent]);
  const kolonner = Math.max(3, Math.floor(bredde / (fold ? 106 : 119)));
  const mal = bredde / kolonner;
  return <View style={{ flex: 1, marginHorizontal: fold ? 16 : 0 }} onLayout={e => settBredde(e.nativeEvent.layout.width)}>
    {!klar || !bredde ? <Loading /> : <FlatList key={kolonner} numColumns={kolonner} data={bilder}
      ListHeaderComponent={fold && bilder.length ? <T size={17} weight="semibold" style={{ marginVertical: 10 }}>{new Date(bilder[0].creationTime).toDateString() === new Date().toDateString() ? 'I dag' : 'Nyeste først'}</T> : undefined}
      keyExtractor={a => a.id} contentContainerStyle={{ paddingBottom: bunn + 16, flexGrow: 1 }}
      onEndReached={feil ? undefined : hent} onEndReachedThreshold={0.75}
      ListEmptyComponent={feil ? undefined : <Empty title="Ingen bilder eller videoer her" />}
      ListFooterComponent={feil ? <ErrorView message="Kunne ikke hente bilder." onRetry={hent} /> : undefined}
      renderItem={({ item }) => (
        <Pressable onPress={() => modus ? marker(v => v.includes(item) ? v.filter(f => f !== item) : [...v, item]) : velg(item)}
          accessibilityState={{ selected: modus && valgte.includes(item) }} accessibilityRole="imagebutton" accessibilityLabel={item.filename}
          style={{ width: mal, height: mal, padding: fold ? 2 : 1 }}>
          <Image cachePolicy="none" source={{ uri: item.uri }} style={{ flex: 1, backgroundColor: farger.card, borderRadius: fold ? 10 : 0 }} />
          {modus && <View style={{ position: 'absolute', left: 8, top: 8, width: 22, height: 22, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: '#fff', backgroundColor: valgte.includes(item) ? '#b9cdff' : '#0006', borderRadius: 12 }}>
            {valgte.includes(item) && <Icon name="check" color="#172644" size={16} />}
          </View>}
          {item.mediaType === 'video' && <View style={{ position: 'absolute', right: 5, bottom: 5, backgroundColor: '#000b', padding: 4, borderRadius: 6 }}>
            <T size={12} color="#fff">▶ {duration(item.duration * 1000)}</T>
          </View>}
        </Pressable>
      )} />}
    {modus && valgte.length > 0 && <View style={{ alignItems: 'center', paddingBottom: bunn + 10 }}>
      <Button title={deler ? 'Gjør klar …' : 'Del ' + valgte.length + ' valgte'} icon="share" disabled={deler}
        onPress={async () => { del(true); try { await delLokale(valgte); } finally { del(false); } }} />
    </View>}
    {vis && <Visning fil={vis} lukk={() => velg(undefined)} />}
  </View>;
}

function Visning({ fil, lukk }: { fil: Asset; lukk: () => void }) {
  const { top } = useSafeAreaInsets();
  const [uri, settUri] = useState<string>();
  const [feil, settFeil] = useState(false);
  useEffect(() => {
    let aktiv = true;
    bibliotek().getAssetInfoAsync(fil).then(info => {
      if (aktiv) settUri(info.localUri ?? fil.uri);
    }).catch(() => { if (aktiv) settFeil(true); });
    return () => { aktiv = false; };
  }, [fil]);
  return <Modal onRequestClose={lukk} animationType="fade">
    <View style={{ flex: 1, backgroundColor: colors.bg, paddingTop: top + 8 }}>
      <IconButton icon="close" label="Lukk" onPress={lukk} color="#fff" />
      {feil ? <ErrorView message="Kunne ikke åpne filen." /> : !uri ? <Loading />
        : fil.mediaType === 'video' ? <Film uri={uri} />
        : <Image cachePolicy="none" contentFit="contain" style={{ flex: 1 }} source={{ uri }} onError={() => settFeil(true)} />}
    </View>
  </Modal>;
}

function Film({ uri }: { uri: string }) {
  const spiller = useVideoPlayer(uri);
  return <VideoView style={{ flex: 1 }} player={spiller} nativeControls />;
}

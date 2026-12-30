import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Keyboard, Linking, Platform, ScrollView, StyleSheet, TextInput, TurboModuleRegistry, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import Constants from 'expo-constants';
import * as WebBrowser from 'expo-web-browser';
import { Screen } from '../../../src/components/Screen';
import { Button, Chip, Cover, IconButton, Loading, Row, T } from '../../../src/components/ui';
import { Icon } from '../../../src/components/Icon';
import { TrackRow } from '../../../src/components/media';
import { lagStil, useFarger } from '../../../src/tema';
import { fonts } from '../../../src/theme';
import { ytLenke, ytMal, ytTreff, type YtValg } from '../../../src/ytLenke';
import { forgetQuery, rememberQuery, useRecentSearches } from '../../../src/recentSearches';
import { Pressable } from '../../../src/components/Trykk';
import { go, åpneSpiller } from '../../../src/nav';
import { useOffline } from '../../../src/offline';
import { egneSpor, sammeSang } from '../../../src/egneSpor';
import { player } from '../../../src/player';
import { api } from '../../../src/api';
import { playFromYouTube } from '../../../src/downloads';
import { YtForside } from '../../../src/components/YtForside';
import { sok as sokAlt } from '../../../src/sok';
import { useForhaand } from '../../../src/useForhaand';
import { YUBAL_ENABLED } from '../../../src/features';
import { ytDirekte } from '../../../src/ytDirekteValg';
import { formatDuration, useQuery } from '../../../src/hooks';

// Eldre installasjoner mangler nettvisningen. Ikke last modulen før den er tilgjengelig.
const web = Platform.OS === 'web';
const WebView = web || !TurboModuleRegistry.get('RNCWebViewModule') ? null : (require('react-native-webview') as typeof import('react-native-webview')).WebView;
const appId = Platform.OS === 'ios' ? Constants.expoConfig?.ios?.bundleIdentifier : Constants.expoConfig?.android?.package;
const origin = 'https://' + (appId || 'no.kristo.skjold.musikk');
const headers = { Referer: origin + '/' };
const embed = 'https://www.youtube.com/embed/';

function omslag(t: YtValg) {
  if (web && t.thumbnail && api.imageUrl(t.thumbnail) === t.thumbnail) return undefined;
  return t.thumbnail;
}

export default function YtMusikk() {
  const s = useStil();
  const colors = useFarger();
  const { lokal, q: start } = useLocalSearchParams<{ lokal?: string; q?: string }>();
  const [filter, filtrer] = useState('Alt');
  const historikk = useRecentSearches();
  const [tekst, skriv] = useState(typeof start === 'string' ? start : '');
  const [sok, settSok] = useState('');
  const [mangler, settMangler] = useState<YtValg>();
  const [valgt, velg] = useState<YtValg>();
  const [feil, settFeil] = useState('');
  const felt = useRef<React.ComponentRef<typeof TextInput>>(null);
  const q = tekst.trim();
  const mal = ytMal(q);
  const lenke = ytLenke(q);
  const frakoblet = !web && lokal === '1';
  /** Før du har søkt. Butikkutgaven, demo og frakoblet har bare søkefeltet. */
  const forside = !q && !valgt && !frakoblet && YUBAL_ENABLED && !api.demo;
  const svar = useQuery(async () => ({ sok, treff: await sokAlt(sok, true) }), [sok, api.serverUrl], !!sok && !frakoblet);
  const data = sok && svar.data?.sok === sok ? svar.data.treff : undefined;
  const { sanger, album, lister } = ytTreff(data);
  const off = useOffline();
  const egne = egneSpor(sok, sok ? off.tracks() : [], data);
  useForhaand(sanger.filter((t) => !egne.some((spor) => sammeSang(t, spor))).map((t) => ({ url: 'https://music.youtube.com/' + t.side })), YUBAL_ENABLED && !frakoblet && !valgt);
  const lokalt = (t: YtValg) => t.side.startsWith('watch?') ? egne.findIndex(spor => sammeSang(t, spor)) : -1;
  // Serveren henter lyden for sanger du ikke har, som ellers i appen. Uten server er bare egne filer mulig.
  const viaServer = YUBAL_ENABLED && !frakoblet && !!data;
  const tomt = data && !sanger.length && !album.length && !lister.length && !egne.length;
  const venter = sok && !frakoblet && !data && !svar.error && !egne.length;
  const grupper = [['Sanger', sanger], ['Album', album], ['Spillelister', lister]] as const;
  const ko = grupper.find(([, treff]) => treff.some(t => t.side === valgt?.side))?.[1] ?? [];
  const indeks = ko.findIndex(t => t.side === valgt?.side);
  const topp = filter === 'Alt' ? sanger[0] : undefined;
  // I «Alt» har treff med lokal fil allerede sin egen spillknapp.
  const iSanger = new Set(sanger.map(lokalt));
  const egneRader = egne.map((spor, i) => ({ spor, i }));
  const vistIBibliotek = filter === 'Alt'
    ? egneRader.filter(({ i }) => !iSanger.has(i))
    : egneRader;
  const valg = ['Alt', ...grupper.filter(([, t]) => t.length).map(([navn]) => navn), ...(egne.length ? ['Bibliotek'] : [])];

  // Vis treff under skriving uten å lagre hvert delord i søkehistorikken.
  useEffect(() => {
    if (!mal || lenke || q.length < 2 || q === sok) return;
    const id = setTimeout(() => settSok(q), 350);
    return () => clearTimeout(id);
  }, [q, sok, mal, !!lenke]);
  // Nettleseren monterer siden på nytt ved bytte mellom smal og bred navigasjon.
  // Behold søket på denne ruten, men aldri en innlimt delingslenke.
  useFocusEffect(useCallback(() => {
    if (web && sok && sok !== start) router.setParams({ q: sok });
  }, [sok, start]));
  useFocusEffect(useCallback(() => {
    const sub = AppState.addEventListener('change', s => { if (s === 'background') velg(undefined); });
    return () => { sub.remove(); velg(undefined); };
  }, []));

  async function visSide(url: string) {
    try {
      settFeil('');
      if (web) await Linking.openURL(url);
      else await WebBrowser.openBrowserAsync(url, { controlsColor: colors.accent, toolbarColor: colors.bg });
    } catch { settFeil('Kunne ikke åpne YouTube Music. Sjekk internettforbindelsen.'); }
  }

  function spillEgen(i: number) {
    Keyboard.dismiss();
    settMangler(undefined);
    settFeil('');
    velg(undefined);
    rememberQuery(sok);
    void player.playList(egne, i).then(() => {
      if (player.current?.id === egne[i]?.id) åpneSpiller();
    }).catch(() => settFeil('Kunne ikke spille sangen fra biblioteket.'));
  }

  function spill(t: YtValg) {
    const i = lokalt(t);
    if (i >= 0) return spillEgen(i);
    Keyboard.dismiss();
    if (!viaServer) return settMangler(t);
    spillViaServer(t);
  }

  function spillViaServer(t: YtValg) {
    settMangler(undefined);
    settFeil('');
    velg(undefined);
    if (sok) rememberQuery(sok);
    const samling = /^playlist\?list=(.+)$/.exec(t.side)?.[1];
    if (samling) return go(`/ytplaylist/${encodeURIComponent(samling)}`);
    void playFromYouTube({ kind: 'song', title: t.title, artist: t.artist, durationMs: t.durationMs, thumbnail: t.thumbnail, url: 'https://music.youtube.com/' + t.side })
      .then(() => { if (player.current) åpneSpiller(); });
  }

  /** Fingeren på sangen: slå opp lyden med en gang. */
  function varm(t: YtValg) {
    const id = /^watch\?v=([\w-]{11})$/.exec(t.side)?.[1];
    if (!id || !viaServer || lokalt(t) >= 0) return;
    api.ytWarm([id]);
    void ytDirekte.finn('youtube:' + id);
  }

  const kanSpille = (t: YtValg) => lokalt(t) >= 0 || viaServer;

  function visYoutube(t: YtValg) {
    settMangler(undefined);
    Keyboard.dismiss();
    settFeil('');
    if (sok) rememberQuery(sok);
    if (web) return void visSide('https://music.youtube.com/' + t.side);
    if (player.state.playing && !player.state.output) player.toggle();
    if (!WebView) return void visSide(embed + t.spiller + '&origin=' + encodeURIComponent(origin));
    velg(t);
  }

  function finn() {
    Keyboard.dismiss();
    settFeil('');
    if (!mal || q.length < 2) return;
    if (lenke) return visYoutube({ ...lenke, title: 'YouTube Music', artist: '' });

    rememberQuery(q);
    if (sok === q) { if (svar.error) svar.reload(); }
    else settSok(q);
  }

  function endre(t: string) {
    if (web && !t && start) router.setParams({ q: '' });
    settMangler(undefined);
    filtrer('Alt');
    skriv(t);
    settSok('');
    settFeil('');
    velg(undefined);
  }

  function gruppe(tittel: string, treff: YtValg[]) {
    if (!treff.length || (filter !== 'Alt' && filter !== tittel)) return null;
    return (
      <View>
        <T weight="extrabold" size={21} style={s.tittel}>{tittel}</T>
        {treff.map(t => (
          <Row key={t.side} onPress={() => spill(t)} onPressIn={() => varm(t)} onLongPress={() => settMangler(t)} accessibilityRole="button"
            accessibilityLabel={`${!kanSpille(t) ? 'Vis valg for' : t.side.startsWith('watch?') ? 'Spill' : 'Åpne'} ${t.title} av ${t.artist}`} style={{ minHeight: 68 }}>
            <Cover size={52} rounded={8} seed={t.side} coverId={omslag(t)} />
            <View style={{ flex: 1, gap: 4 }}>
              <T numberOfLines={2} weight="semibold">{t.title}</T>
              {!!t.artist && <T numberOfLines={1} size={13} color={colors.textDim}>{t.artist}</T>}
            </View>
            {!!t.durationMs && <T size={12} color={colors.textDim}>{formatDuration(t.durationMs)}</T>}
            {viaServer && <IconButton icon="more" size={20} color={colors.textDim} label={'Flere valg for ' + t.title} onPress={() => settMangler(t)} />}
            {!(viaServer && !t.side.startsWith('watch?')) && <Icon name={kanSpille(t) ? 'play' : 'chevronRight'} color={kanSpille(t) ? colors.accent : colors.textDim} size={22} />}
          </Row>
        ))}
      </View>
    );
  }

  return (
    <Screen title="YouTube Music" back omslagslys>
      <View style={s.side}>
        <View style={s.felt}>
          <Icon name="search" size={21} color={colors.textDim} />
          <TextInput ref={felt} accessibilityLabel="Sang eller artist" placeholder="Sang eller artist" value={tekst}
            onChangeText={endre} autoCapitalize="none" autoCorrect={false} returnKeyType="search"
            onSubmitEditing={finn} style={s.input} placeholderTextColor={colors.textDim} />
          {!!tekst && <IconButton icon="close" size={17} label="Tøm søk" onPress={() => { endre(''); felt.current?.focus(); }} />}
        </View>
        {!web && lokal === '1' && !lenke && <T style={s.tekst} color={colors.textDim}>Søker i sangene du har lastet ned.</T>}
        {!mal && <T style={s.tekst}>Skriv et søkeord eller bruk en gyldig YouTube-lenke.</T>}
        {!forside && !valgt && !data && !venter && !egne.length && <Button style={s.tekst} disabled={!mal || q.length < 2}
          title={lenke ? 'Vis YouTube-spiller' : svar.error && sok ? 'Prøv igjen' : 'Søk'} onPress={finn} />}
        {!q && !!historikk.queries.length && <View>
          <T weight="bold" size={18} style={s.tittel}>Nylige søk</T>
          {historikk.queries.slice(0, 5).map(ord => (
            <Row key={ord} accessibilityRole="button" onPress={() => { endre(ord); Keyboard.dismiss(); }}>
              <Icon name="history" size={20} color={colors.textDim} />
              <T numberOfLines={1} style={{ flex: 1 }}>{ord}</T>
              <IconButton icon="close" size={18} label={'Fjern ' + ord} onPress={() => forgetQuery(ord)} />
            </Row>
          ))}
        </View>}
        {!!venter && <Loading />}
        {!!sok && (svar.error || data?.warnings?.some(w => w.sourceId === 'ytmusic')) &&
          <T style={s.tekst} color={colors.textDim}>Søket fikk ikke kontakt med YouTube Music via serveren.</T>}
        {tomt && !data.warnings?.length && <T style={s.tekst}>Ingen treff på «{sok}».</T>}
        {frakoblet && !!sok && !egne.length && <T style={s.tekst}>Ingen nedlastede sanger passer til «{sok}».</T>}
        {!!feil && <T style={s.tekst}>{feil}</T>}
        {mangler ? (
          <View style={{ paddingHorizontal: 16, gap: 12 }}>
            <T weight="bold" size={19}>{mangler.title}</T>
            <T color={colors.textDim}>{mangler.side.startsWith('watch?')
              ? viaServer ? mangler.artist : 'Fant ingen tilsvarende sang i biblioteket eller nedlastingene dine. Skjold-spilleren trenger serveren eller en egen lydfil.'
              : 'Denne samlingen finnes på YouTube Music.'}</T>
            {viaServer && <Button title={mangler.side.startsWith('watch?') ? 'Spill i Skjold' : 'Åpne i Skjold'} onPress={() => spill(mangler)} />}
            <Button title="Åpne YouTube-spiller" variant="secondary" onPress={() => visYoutube(mangler)} />
            <Button title="Tilbake til treff" variant={viaServer ? 'ghost' : 'primary'} onPress={() => settMangler(undefined)} />
          </View>
        ) : valgt && WebView ? (
          <View style={s.tekst}>
            <WebView key={valgt.side} source={{ uri: embed + valgt.spiller, headers }}
              style={{ height: 260, minWidth: 200 }} allowsInlineMediaPlayback allowsFullscreenVideo
              mediaPlaybackRequiresUserAction allowsPictureInPictureMediaPlayback={false}
              onError={() => { velg(undefined); settFeil('Kunne ikke laste spilleren. Sjekk internettforbindelsen.'); }} />
            <T weight="bold" size={18} style={{ marginVertical: 12 }}>{valgt.title}</T>
            {ko.length > 1 && <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
              <IconButton icon="prev" label="Forrige" color={indeks ? colors.text : colors.textFaint} onPress={indeks ? () => visYoutube(ko[indeks-1]) : undefined} />
              <T color={colors.textDim}>{indeks+1} av {ko.length}</T>
              <IconButton icon="next" label="Neste" color={indeks+1 < ko.length ? colors.text : colors.textFaint} onPress={indeks+1 < ko.length ? () => visYoutube(ko[indeks+1]) : undefined} />
            </View>}
            <Button variant="secondary" title={sok ? 'Tilbake til treff' : 'Lukk spiller'} onPress={() => velg(undefined)} />
          </View>
        ) : (
          <>
            {valg.length > 2 && <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ gap: 8, paddingHorizontal: 16 }}>
              {valg.map(navn => <Chip key={navn} label={navn} active={filter === navn} onPress={() => { filtrer(navn); Keyboard.dismiss(); }} />)}
            </ScrollView>}
            {!!vistIBibliotek.length && (filter === 'Alt' || filter === 'Bibliotek') && <View>
              <T weight="extrabold" size={21} style={s.tittel}>I biblioteket ditt</T>
              {vistIBibliotek.map(({ spor, i }) => <TrackRow key={spor.id} track={spor} onPress={() => spillEgen(i)} />)}
            </View>}
            {topp && <Pressable accessibilityRole="button" accessibilityLabel={(kanSpille(topp) ? 'Spill ' : 'Vis valg for ') + topp.title} onPress={() => spill(topp)} onPressIn={() => varm(topp)} onLongPress={() => settMangler(topp)} style={s.topp}>
              <Cover size={86} rounded={10} seed={topp.side} coverId={omslag(topp)} />
              <View style={{ flex: 1, gap: 4 }}>
                <T weight="semibold" color={colors.textDim} size={12}>{lokalt(topp) >= 0 ? 'I biblioteket ditt' : 'YouTube Music'}</T>
                <T weight="extrabold" size={20} numberOfLines={2}>{topp.title}</T>
                <T size={13} numberOfLines={1} color={colors.textDim}>{topp.artist}</T>
              </View>
              {kanSpille(topp) ? <View style={s.spill}><Icon name="play" size={23} color={colors.bg} /></View> :
                <Icon name="chevronRight" size={22} color={colors.textDim} />}
            </Pressable>}
            {gruppe('Sanger', topp ? sanger.slice(1) : sanger)}
            {gruppe('Album', album)}
            {gruppe('Spillelister', lister)}
          </>
        )}
        {!forside && mal && !mangler && (web || lenke || (sok && !valgt && !sanger.length)) &&
          <Button style={s.tekst} variant="secondary" title={web ? 'Åpne YouTube Music separat' : 'Vis YouTube Music i appen'}
            onPress={() => void visSide(mal)} />}
      </View>
      {forside && <YtForside />}
      {forside && web && mal && <Button style={{ marginHorizontal: 16, marginTop: 24, alignSelf: 'flex-start' }} variant="secondary" title="Åpne YouTube Music separat" onPress={() => void visSide(mal)} />}
    </Screen>
  );
}

const useStil = lagStil(colors => StyleSheet.create({
  side: { paddingVertical: 12, gap: 16, maxWidth: 680, width: '100%' },
  tekst: { marginHorizontal: 16 },
  topp: { marginHorizontal: 16, padding: 12, gap: 14, flexDirection: 'row', alignItems: 'center', backgroundColor: colors.surface, borderRadius: 18 },
  spill: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  felt: { marginHorizontal: 16, flexDirection: 'row', gap: 10, alignItems: 'center', backgroundColor: colors.surface,
    borderRadius: 26, paddingLeft: 16, paddingRight: 6 },
  input: { flex: 1, minWidth: 0, minHeight: 52, color: colors.text, fontFamily: fonts.semibold, fontSize: 16 },
  tittel: { marginHorizontal: 16, marginBottom: 8 },
}));

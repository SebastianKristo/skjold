import { lagStil, useFarger } from '../src/tema';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Platform, StyleSheet, TextInput, useWindowDimensions, View } from 'react-native';
import { Pressable } from '../src/components/Trykk';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '../src/api';
import { player } from '../src/player';
import { Icon } from '../src/components/Icon';
import { T } from '../src/components/ui';
import { fonts } from '../src/theme';
import type { PodcastVideo } from '../src/types';
import { rememberVideo, usePodcastVideo } from '../src/video/usePodcastVideo';
import { VideoSurface } from '../src/video/VideoSurface';
import { useMusikkvideo } from '../src/video/useMusikkvideo';
import { ytDirekte } from '../src/ytDirekteValg';

// Se podkasten som video (YouTube, VGTV …), eller sangens offisielle musikkvideo. Lyden pauses og videoen starter der du var;
// når du lukker, fortsetter lyden der videoen slapp. Snu telefonen for liggende fullskjerm.

const SOURCE = { youtube: 'YouTube', vgtv: 'VGTV', annet: 'Video' } as const;

export default function VideoScreen() {
  const colors = useFarger();
  const s = useStil();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const landscape = width > height;
  const [track] = useState(() => player.state.queue[player.state.index]);
  const found = usePodcastVideo(track);
  const [override, setOverride] = useState<PodcastVideo | null | undefined>(undefined);
  const video = override !== undefined ? override : found;
  // Musikk: den offisielle musikkvideoen. Telefonen henter den rett fra YouTube, og serveren er reserve.
  const musikk = !!track && !track.podcast;
  const mv = useMusikkvideo(musikk ? track : null);
  const [src, setSrc] = useState<{ uri: string; kind: 'hls' | 'mp4'; headers?: Record<string, string> } | null>(null);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(false);
  const [link, setLink] = useState('');
  const at = useRef(player.state.positionSec);
  const start = useRef(player.state.positionSec);
  const wasPlaying = useRef(player.state.playing);

  // Lyden pauses mens du ser; fortsetter der videoen slapp når du lukker.
  useEffect(() => {
    if (player.state.playing) player.toggle();
    return () => {
      // Musikkvideoen kan være lengre enn sangen (intro og slutt). Da fortsetter sangen litt før slutten.
      const lengde = (player.state.queue[player.state.index]?.durationMs ?? 0) / 1000;
      player.seek(musikk && lengde > 8 ? Math.min(at.current, lengde - 6) : at.current);
      // La video-spilleren slippe først, så låseskjermen og Dynamic Island tilhører musikken igjen.
      setTimeout(() => {
        void player.refreshLockScreen();
        if (wasPlaying.current && !player.state.playing) player.toggle();
      }, 400);
    };
  }, []);

  useEffect(() => {
    if (!video) return;
    setSrc(null);
    setError('');
    api.videoSource(video.url).then(setSrc).catch((e: Error) => setError(e.message));
  }, [video?.url]);

  const fraServer = useCallback((id: string, mp4 = false) => {
    if (api.utenServer) return setError('Fikk ikke hentet videoen fra YouTube. Prøv igjen om litt.');
    api.videoSource(`https://www.youtube.com/watch?v=${id}`, mp4).then(setSrc).catch((e: Error) => setError(e.message));
  }, []);
  useEffect(() => {
    if (!musikk || !mv) return;
    let lever = true;
    setSrc(null);
    setError('');
    void ytDirekte.video(mv).then((a) => {
      if (!lever) return;
      if (a) setSrc({ uri: a.uri, kind: 'hls', headers: a.headers });
      else fraServer(mv);
    });
    return () => { lever = false; };
  }, [musikk, mv, fraServer]);

  const onTime = useCallback((sec: number) => { at.current = sec; }, []);
  // Musikkvideo rett fra YouTube feilet: la serveren prøve én gang.
  const proevdServer = useRef(false);
  // HLS feilet (YouTube nekter iblant): prøv en vanlig mp4 én gang før vi viser feilen.
  const triedMp4 = useRef(false);
  const onError = useCallback((msg: string) => {
    if (musikk) {
      setSrc(null);
      if (mv && src?.headers && !proevdServer.current && !api.utenServer) { proevdServer.current = true; return fraServer(mv); }
      return setError(`${msg}. Prøv «Åpne i YouTube».`);
    }
    if (video && src?.kind === 'hls' && !triedMp4.current) {
      triedMp4.current = true;
      setSrc(null);
      api.videoSource(video.url, true).then(setSrc).catch((e: Error) => setError(e.message));
      return;
    }
    setSrc(null);
    setError(`${msg}. Prøv «Åpne i YouTube», eller lim inn en annen lenke under «Feil video?».`);
  }, [video, src?.kind, src?.headers, musikk, mv, fraServer]);

  const saveLink = async () => {
    if (!track?.podcast) return;
    const r = await api.setPodcastVideo(track.podcast.guid, link.trim() || null).catch((e: Error) => { setError(e.message); return null; });
    if (!r) return;
    rememberVideo(track.podcast.guid, r.video);
    setEditing(false);
    setOverride(r.video);
  };

  // Ingenting å vise: sangen har ingen musikkvideo.
  const tomt = !track || (musikk && mv === null);
  useEffect(() => { if (tomt) router.back(); }, [tomt]);
  if (tomt) return null;

  const frameH = landscape ? height : Math.min(height * 0.5, (width * 9) / 16);
  const frameW = landscape ? width : width;

  return (
    <View style={s.root}>
      <StatusBar hidden={landscape} style={colors.lys ? 'dark' : 'light'} />
      <View style={{ width: frameW, height: frameH, marginTop: landscape ? 0 : insets.top + 52, backgroundColor: '#000', alignSelf: 'center' }}>
        {src ? <VideoSurface key={src.uri} uri={src.uri} kind={src.kind} headers={src.headers} startSec={at.current} onTime={onTime} onError={onError} /> : null}
        {!src && !error ? (
          <View style={s.center}>
            <ActivityIndicator color="#fff" />
            <T size={13} color="rgba(255,255,255,0.6)" style={{ marginTop: 10 }}>{video ? `Henter videoen fra ${SOURCE[video.source]} …` : musikk && mv ? 'Henter musikkvideoen …' : 'Leter etter videoen …'}</T>
          </View>
        ) : null}
        {error ? (
          <View style={s.center}>
            <T size={14} color="rgba(255,255,255,0.8)" style={{ textAlign: 'center', paddingHorizontal: 24 }}>{error}</T>
          </View>
        ) : null}
      </View>

      <Pressable onPress={() => router.back()} style={[s.close, { top: (landscape ? 12 : insets.top + 8), left: landscape ? insets.left + 12 : 16 }]} accessibilityLabel="Lukk videoen" hitSlop={10}>
        <Icon name="chevronDown" size={22} color="#fff" />
      </Pressable>

      {landscape ? null : (
        <View style={{ padding: 20, gap: 6 }}>
          <T size={20} weight="extrabold" numberOfLines={3}>{track.title}</T>
          <T size={15} color={colors.textDim}>{track.artist}</T>
          {video ? (
            <T size={13} color={colors.textFaint} numberOfLines={2} style={{ marginTop: 6 }}>
              {SOURCE[video.source]}{video.channel ? ` · ${video.channel}` : ''}{video.title && video.title !== 'Video' ? ` · ${video.title}` : ''}
            </T>
          ) : null}
          <T size={13} color={colors.textFaint} style={{ marginTop: 4 }}>Snu {Platform.OS === 'web' ? 'skjermen' : Platform.OS === 'ios' && Platform.isPad ? 'iPaden' : 'telefonen'} eller trykk fullskjerm for å se liggende.</T>

          <View style={s.actions}>
            <Pressable onPress={() => router.back()} style={s.action} accessibilityRole="button">
              <Icon name="mic" size={18} />
              <T size={14} weight="bold">Bare lyd</T>
            </Pressable>
            {video ? (
              <Pressable onPress={() => Linking.openURL(video.url)} style={s.action} accessibilityRole="button">
                <Icon name="share" size={18} />
                <T size={14} weight="bold">Åpne i {SOURCE[video.source]}</T>
              </Pressable>
            ) : null}
            {musikk && mv ? (
              <Pressable onPress={() => Linking.openURL(`https://www.youtube.com/watch?v=${mv}`)} style={s.action} accessibilityRole="button">
                <Icon name="share" size={18} />
                <T size={14} weight="bold">Åpne i YouTube</T>
              </Pressable>
            ) : null}
            {musikk ? null : (
              <Pressable onPress={() => { setLink(video?.manual ? video.url : ''); setEditing((v) => !v); }} style={s.action} accessibilityRole="button">
                <Icon name="settings" size={18} />
                <T size={14} weight="bold">Feil video?</T>
              </Pressable>
            )}
          </View>
          {editing ? (
            <View style={{ gap: 8, marginTop: 8 }}>
              <T size={13} color={colors.textDim}>Lim inn lenken til riktig video (YouTube, VGTV eller en annen side yt-dlp kan spille). Tomt felt: finn den automatisk igjen.</T>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <TextInput keyboardAppearance="dark" value={link} onChangeText={setLink} autoFocus autoCapitalize="none" autoCorrect={false} placeholder="https://www.youtube.com/watch?v=…" placeholderTextColor={colors.textFaint} style={s.input} onSubmitEditing={saveLink} />
                <Pressable onPress={saveLink} style={[s.action, { backgroundColor: colors.text }]} accessibilityRole="button"><T size={14} weight="bold" color={colors.bgDeep}>Lagre</T></Pressable>
              </View>
            </View>
          ) : null}
          {!video && !musikk && !error ? <T size={13} color={colors.textDim} style={{ marginTop: 10 }}>Fant ingen video ennå. Lim inn lenken med «Feil video?» hvis du vet hvor den ligger.</T> : null}
        </View>
      )}
    </View>
  );
}

const useStil = lagStil(colors => StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.lys ? colors.bg : '#000' },
  center: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  close: { position: 'absolute', width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(40,40,44,0.75)' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 14 },
  action: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 40, paddingHorizontal: 16, borderRadius: 20, backgroundColor: colors.lys ? colors.surface2 : 'rgba(255,255,255,0.1)' },
  input: { flex: 1, height: 40, borderRadius: 10, backgroundColor: colors.lys ? colors.surface2 : 'rgba(255,255,255,0.1)', color: colors.text, paddingHorizontal: 12, fontFamily: fonts.regular, fontSize: 14 },
}));

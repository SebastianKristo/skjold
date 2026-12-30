import { lagStil, useFarger } from '../src/tema';
import { useEffect, useRef, useState } from 'react';
import { success } from '../src/haptics';
import { ActivityIndicator, Animated, Easing, Platform, StyleSheet, View } from 'react-native';
import { Pressable } from '../src/components/Trykk';
import { router } from 'expo-router';
import { BlurView } from 'expo-blur';
import { Image } from 'expo-image';
import { RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder } from 'expo-audio';
import * as FileSystem from 'expo-file-system/legacy';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '../src/api';
import { download, playFromYouTube, youtubeTrack } from '../src/downloads';
import { openAddToPlaylist } from '../src/addToPlaylist';
import { player } from '../src/player';
import { rememberQuery } from '../src/recentSearches';
import { Glass } from '../src/components/Glass';
import { Icon } from '../src/components/Icon';
import { T } from '../src/components/ui';
import { cancelShazamKit, recognizeWithShazamKit, SHAZAMKIT } from '../modules/klang-airplay';
import type { RemoteItem, Track } from '../src/types';

// «Hvilken sang er dette?» (som Shazam). iPhone, iPad og Mac: Apples ShazamKit lytter selv.
// Android og web: appen tar opp 8 sekunder og serveren gjenkjenner sangen (shazamio).
// Etterpå: spill din egen kopi hvis du har den, ellers fra YouTube Music, eller last den ned.

type Found = { title: string; artist: string; album?: string; cover?: string };
type Phase = 'listening' | 'searching' | 'found' | 'none' | 'error';

const RECORD_MS = 8000;
let shazamKitBroken = false;
const norm = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

async function uploadRecording(uri: string): Promise<Found | null> {
  const url = api.absolute('/api/recognize');
  if (Platform.OS === 'web') {
    const blob = await (await fetch(uri)).blob();
    const r = await fetch(url, { method: 'POST', body: blob, headers: { 'content-type': blob.type || 'audio/webm' } });
    const j = (await r.json()) as { match?: Found | null; error?: string; message?: string };
    if (!r.ok) throw new Error(j.message ?? j.error ?? `Serveren svarte ${r.status}`);
    return j.match ?? null;
  }
  const r = await FileSystem.uploadAsync(url, uri, {
    httpMethod: 'POST',
    uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT,
    headers: { 'content-type': 'audio/mp4' },
    // FOREGROUND: bakgrunnsøkten i expo-file-system lages på feil tråd og krasjer appen på iOS 27.
    sessionType: FileSystem.FileSystemSessionType.FOREGROUND,
  });
  const j = JSON.parse(r.body || '{}') as { match?: Found | null; error?: string; message?: string };
  if (r.status >= 400) throw new Error(j.message ?? j.error ?? `Serveren svarte ${r.status}`);
  return j.match ?? null;
}

export default function Recognize() {
  const s = useStil();
  const colors = useFarger();
  const insets = useSafeAreaInsets();
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const [phase, setPhase] = useState<Phase>('listening');
  const [error, setError] = useState('');
  const [found, setFound] = useState<Found | null>(null);
  const [local, setLocal] = useState<Track | null>(null);
  const [remote, setRemote] = useState<RemoteItem | null>(null);
  const [attempt, setAttempt] = useState(0);
  const pulse = useRef(new Animated.Value(0)).current;
  const alive = useRef(true);

  useEffect(() => {
    const loop = Animated.loop(Animated.timing(pulse, { toValue: 1, duration: 1600, easing: Easing.out(Easing.quad), useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      if (SHAZAMKIT) cancelShazamKit();
    };
  }, []);

  // Finn sangen i biblioteket ditt (og ellers i YouTube Music).
  const lookUp = async (f: Found) => {
    success();
    setFound(f);
    setPhase('found');
    void rememberQuery(`${f.artist} ${f.title}`.trim());
    try {
      const res = await api.search(`${f.artist} ${f.title}`.trim(), true);
      const t = norm(f.title);
      const a = norm(f.artist);
      const hit = res.tracks.find((x) => norm(x.title).startsWith(t) && (norm(x.artist).includes(a.split(' ')[0] ?? '') || !a)) ?? null;
      if (!alive.current) return;
      setLocal(hit);
      if (!hit) setRemote(res.remote.find((r) => r.kind === 'song') ?? null);
    } catch { /* bare vis treffet */ }
  };

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopTimeout: ReturnType<typeof setTimeout> | undefined;
    // Lukkes siden midt i et opptak, må mikrofonen slippes, ellers blir musikken lav etterpå.
    let tarOpp = false;
    const slipp = async () => {
      if (!tarOpp) return;
      tarOpp = false;
      try { await recorder.stop(); } catch { /* opptakeren er alt borte */ }
      if (Platform.OS !== 'web') await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => undefined);
      void player.refreshLockScreen();
    };
    const run = async () => {
      setPhase('listening');
      setError('');
      setFound(null);
      setLocal(null);
      setRemote(null);
      try {
        if (SHAZAMKIT && !shazamKitBroken) {
          // ShazamKit lytter til den finner noe; gi opp etter 20 sekunder.
          stopTimeout = setTimeout(() => cancelShazamKit(), 20_000);
          try {
            const m = await recognizeWithShazamKit();
            if (!alive.current) return;
            return m ? lookUp(m) : setPhase('none');
          } catch {
            // ShazamKit virker ikke (f.eks. feil 202 når ShazamKit ikke er slått på for app-ID-en hos
            // Apple): bruk serveren i stedet, også resten av tiden appen er åpen.
            shazamKitBroken = true;
            clearTimeout(stopTimeout);
            if (!alive.current) return;
          }
        }
        const perm = await requestRecordingPermissionsAsync();
        if (!perm.granted) throw new Error('Gi Skjold Musikk tilgang til mikrofonen for å gjenkjenne sanger.');
        if (!alive.current) return;
        tarOpp = true;
        if (Platform.OS !== 'web') await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
        await recorder.prepareToRecordAsync();
        recorder.record();
        await new Promise<void>((r) => { timer = setTimeout(r, RECORD_MS); });
        await slipp();
        if (!alive.current) return;
        const uri = recorder.uri;
        if (!uri) throw new Error('Fikk ikke tatt opp lyd');
        setPhase('searching');
        const m = await uploadRecording(uri);
        if (!alive.current) return;
        return m ? lookUp(m) : setPhase('none');
      } catch (e) {
        if (!alive.current) return;
        setError((e as Error).message);
        setPhase('error');
      } finally {
        clearTimeout(stopTimeout);
        await slipp();
      }
    };
    void run();
    return () => { clearTimeout(timer); void slipp(); };
  }, [attempt]); // eslint-disable-line react-hooks/exhaustive-deps

  const close = () => router.back();
  const ring = (delay: number) => ({
    opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.5 - delay * 0.2, 0] }),
    transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1 + delay * 0.25, 2.2 + delay * 0.3] }) }],
  });

  return (
    <View style={s.root}>
      {Platform.OS === 'web'
        ? <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.bgDeep + 'DB' }]} />
        : <BlurView intensity={60} tint={colors.lys ? 'light' : 'dark'} style={[StyleSheet.absoluteFill, { backgroundColor: colors.bgDeep + '73' }]} />}
      <Pressable onPress={close} style={StyleSheet.absoluteFill} accessibilityLabel="Lukk" />

      <View style={[s.top, { paddingTop: insets.top + 12 }]}>
        <Glass interactive radius={22} tint={colors.lys ? 'rgba(255,255,255,0.78)' : 'rgba(40,40,40,0.5)'} style={{ width: 44, height: 44 }}>
          <Pressable onPress={close} style={s.round} accessibilityRole="button" accessibilityLabel="Lukk">
            <Icon name="close" size={18} color={colors.text} strokeWidth={2.6} />
          </Pressable>
        </Glass>
      </View>

      <View style={s.center} pointerEvents="box-none">
        {phase === 'listening' || phase === 'searching' ? (
          <>
            <View style={s.orbWrap}>
              {phase === 'listening' ? [0, 1, 2].map((i) => <Animated.View key={i} style={[s.ring, ring(i)]} />) : null}
              <View style={s.orb}>
                {phase === 'searching' ? <ActivityIndicator color="#fff" size="large" /> : <Icon name="waves" size={54} color="#fff" strokeWidth={2.4} />}
              </View>
            </View>
            <T weight="extrabold" size={24} style={{ marginTop: 34 }}>{phase === 'listening' ? 'Lytter …' : 'Leter etter sangen …'}</T>
            <T size={15} color={colors.textDim} style={{ marginTop: 8, textAlign: 'center' }}>
              {phase === 'listening' ? 'Hold telefonen nær musikken' : 'Det tar bare et øyeblikk'}
            </T>
          </>
        ) : null}

        {phase === 'found' && found ? (
          <View style={s.card}>
            {found.cover || local?.coverId ? <Image source={{ uri: found.cover || api.coverUrl(local!.coverId!, 600) }} style={s.cover} /> : <View style={[s.cover, { backgroundColor: colors.surface3 }]} />}
            <T weight="extrabold" size={24} style={{ marginTop: 18, textAlign: 'center' }} numberOfLines={2}>{found.title}</T>
            <T size={16} color={colors.textDim} style={{ marginTop: 4, textAlign: 'center' }} numberOfLines={1}>{found.artist}</T>
            <View style={{ gap: 10, marginTop: 22, alignSelf: 'stretch' }}>
              {local || remote ? (
                <Pressable onPress={() => { if (local) player.playList([local], 0); else void playFromYouTube(remote!); close(); }} style={[s.btn, s.primary]} accessibilityRole="button">
                  <Icon name="play" size={18} color={colors.bgDeep} />
                  <T weight="bold" size={16} color={colors.bgDeep}>Spill i Skjold Musikk</T>
                </Pressable>
              ) : null}
              {local || (remote && youtubeTrack(remote)) ? (
                <Pressable
                  onPress={() => {
                    const t = local ?? youtubeTrack(remote!)!;
                    close();
                    setTimeout(() => openAddToPlaylist(t), 250);
                  }}
                  style={s.btn}
                  accessibilityRole="button"
                >
                  <Icon name="plusCircle" size={18} />
                  <T weight="bold" size={16}>Legg i spilleliste</T>
                </Pressable>
              ) : null}
              {!local && remote ? (
                <Pressable onPress={() => { download(remote); }} style={s.btn} accessibilityRole="button">
                  <Icon name="download" size={18} />
                  <T weight="bold" size={16}>Last ned til biblioteket</T>
                </Pressable>
              ) : null}
              {local ? <T size={13} color={colors.textDim} style={{ textAlign: 'center' }}>Du har denne i biblioteket</T> : null}
              <Pressable onPress={() => { close(); setTimeout(() => router.push(`/search?q=${encodeURIComponent(`${found.artist} ${found.title}`)}`), 150); }} style={s.btn} accessibilityRole="button">
                <Icon name="search" size={18} />
                <T weight="bold" size={16}>Vis i søket</T>
              </Pressable>
              <Pressable onPress={() => setAttempt((n) => n + 1)} style={s.link} accessibilityRole="button">
                <T size={14} color={colors.textDim}>Gjenkjenn en annen sang</T>
              </Pressable>
            </View>
          </View>
        ) : null}

        {phase === 'none' || phase === 'error' ? (
          <View style={s.card}>
            <View style={[s.orb, { backgroundColor: colors.surface3 }]}><Icon name="waves" size={44} color={colors.textDim} strokeWidth={2.2} /></View>
            <T weight="extrabold" size={22} style={{ marginTop: 22, textAlign: 'center' }}>{phase === 'none' ? 'Fant ingen sang' : 'Noe gikk galt'}</T>
            <T size={15} color={colors.textDim} style={{ marginTop: 6, textAlign: 'center', lineHeight: 21 }}>
              {phase === 'none' ? 'Prøv igjen nærmere musikken, gjerne når sangen er i gang.' : error}
            </T>
            <Pressable onPress={() => setAttempt((n) => n + 1)} style={[s.btn, s.primary, { marginTop: 22, alignSelf: 'stretch' }]} accessibilityRole="button">
              <T weight="bold" size={16} color={colors.bgDeep}>Prøv igjen</T>
            </Pressable>
          </View>
        ) : null}
      </View>
    </View>
  );
}

const useStil = lagStil(colors => StyleSheet.create({
  root: { flex: 1 },
  top: { position: 'absolute', right: 16, zIndex: 2 },
  round: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 28 },
  orbWrap: { width: 170, height: 170, alignItems: 'center', justifyContent: 'center' },
  ring: { position: 'absolute', width: 170, height: 170, borderRadius: 85, backgroundColor: colors.accent },
  orb: { width: 150, height: 150, borderRadius: 75, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center', shadowColor: colors.accent, shadowOpacity: 0.6, shadowRadius: 30 },
  card: { width: '100%', maxWidth: 380, alignItems: 'center' },
  cover: { width: 220, height: 220, borderRadius: 18, shadowColor: '#000', shadowOpacity: 0.5, shadowRadius: 24 },
  btn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, height: 52, borderRadius: 26, backgroundColor: `rgba(${colors.blekk},0.12)` },
  primary: { backgroundColor: colors.accent },
  link: { alignItems: 'center', paddingVertical: 10 },
}));

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Animated, Easing, Share, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Pressable } from '../src/components/Trykk';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '../src/api';
import { useQuery } from '../src/hooks';
import { markMonthlyRecapSeen } from '../src/monthlyRecap';
import { createAudioPlayer, type AudioPlayer } from 'expo-audio';
import { DEFAULT_LOGO } from '../src/logos';
import { player } from '../src/player';
import { YUBAL_ENABLED } from '../src/features';
import { Icon } from '../src/components/Icon';
import { Aarsringer, Fade, PixelSteps, Ribbon, Tunnel } from '../src/components/RecapArt';
import { Button, Cover, ErrorView, Loading, Logo, T } from '../src/components/ui';
import { colors, fonts } from '../src/theme';
import type { MusicAge, Recap } from '../src/types';
import { APP_NAME } from '../src/brand';
import { SkjoldMark } from '../src/components/SkjoldMark';

// Klang Recap: året ditt som historier i stående format — svarte, røde, blå og gule kort
// med vridde bånd, pikseltunnel og trapper. Trykk til høyre for neste, til venstre for forrige.

const fmt = (n: number) => n.toLocaleString('nb-NO');
const STORY_MS = 9000;

const PAL = {
  black: '#060608',
  red: '#E8361E',
  yellow: '#F7E62B',
  blue: '#1B1FD9',
  ink: '#140806',
  /** Skjold-svart og -gull (musikkalderen). */
  night: '#0B0B0C',
  gold: '#F0C46A',
  pink: ['#FF5DB1', '#FF2E88', '#D21CF0', '#7A1BD8'],
  pinkBack: ['#4A0B52', '#7A0F5A', '#3A0A4E', '#210636'],
  green: ['#E6FF3D', '#7DF23A', '#16B85A', '#075A3A'],
  greenBack: ['#0A3B24', '#0F5132', '#0A3B24', '#062A1A'],
  blueRib: ['#56E1FF', '#2C6BFF', '#4B2BFF', '#8A2BE2'],
  blueBack: ['#0B1A66', '#141A8C', '#1E0F6B', '#12083F'],
  tunnel: ['#3BF0FF', '#2E8BFF', '#2B3BF0', '#4A1FD0', '#22095E', '#05040C'],
  stepsBlue: ['#6BF0FF', '#2E8BFF', '#3A2BE0', '#14105A'],
  stepsGreen: ['#E6FF3D', '#5BEA3C', '#12A04E', '#06402A'],
};

export const MONTHS = ['Januar', 'Februar', 'Mars', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Desember'];

/**
 * Som Recap i YouTube Music: toppsangene dine spiller i bakgrunnen mens du blar, med demp i hjørnet.
 * Spilleren din pauses imens og fortsetter når du lukker.
 */
function useRecapMusic(r: Recap) {
  const [muted, setMuted] = useState(false);
  const ref = useRef<AudioPlayer | null>(null);
  const tracks = r.topTracks.slice(0, 5);
  useEffect(() => {
    if (!tracks.length) return;
    const wasPlaying = player.state.playing;
    if (wasPlaying) player.toggle();
    let k = 0;
    let fade: ReturnType<typeof setInterval> | null = null;
    let seekTimer: ReturnType<typeof setTimeout> | null = null;
    const a = createAudioPlayer({ uri: api.streamUrl(tracks[0].trackId) }, { updateInterval: 500 });
    ref.current = a;
    const start = (i: number) => {
      k = i % tracks.length;
      a.replace({ uri: api.streamUrl(tracks[k].trackId) });
      a.volume = 0;
      a.play();
      // Begynn et stykke inn i sangen (refrenget), og ton inn.
      if (seekTimer) clearTimeout(seekTimer);
      seekTimer = setTimeout(() => { if (a.duration > 90) a.seekTo(Math.min(45, a.duration * 0.3)).catch(() => undefined); }, 800);
      if (fade) clearInterval(fade);
      let v = 0;
      fade = setInterval(() => { v = Math.min(1, v + 0.1); a.volume = v; if (v >= 1 && fade) clearInterval(fade); }, 120);
    };
    // Hver sang får rundt et halvt minutt, så går den videre til neste toppsang.
    const sub = a.addListener('playbackStatusUpdate', (st) => {
      if (st.didJustFinish || (st.currentTime > 0 && a.duration > 90 && st.currentTime > Math.min(45, a.duration * 0.3) + 32)) start(k + 1);
    });
    start(0);
    return () => {
      if (fade) clearInterval(fade);
      if (seekTimer) clearTimeout(seekTimer);
      sub.remove();
      a.pause();
      a.remove();
      ref.current = null;
      setTimeout(() => {
        void player.refreshLockScreen();
        if (wasPlaying && !player.state.playing) player.toggle();
      }, 300);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [r]);
  const toggle = () => setMuted((m) => {
    const next = !m;
    if (ref.current) ref.current.muted = next;
    return next;
  });
  return { available: tracks.length > 0, muted, toggle };
}

/** Innholdskolonnen: på telefon hele bredden, på brede skjermer en stående kolonne midt i kortet. */
const U = (w: number, h: number) => Math.min(w, h * 0.62);
const SIDE = (w: number, h: number) => Math.max(24, (w - U(w, h)) / 2 + 24);

type Slide = { key: string; bg: string; fg: string; render: (w: number, h: number) => ReactNode };

export default function RecapScreen() {
  const params = useLocalSearchParams<{ year?: string; month?: string }>();
  const year = Number(params.year) || new Date().getFullYear();
  const month = Number(params.month) || undefined;
  const q = useQuery(() => api.recap(year, month), [year, month]);
  const label = month ? `${MONTHS[month - 1]} ${year}` : String(year);
  useEffect(() => { if (month) markMonthlyRecapSeen(year, month); }, [year, month]);
  const insets = useSafeAreaInsets();
  const win = useWindowDimensions();
  const r = q.data;

  // Telefon: hele skjermen. Bredt vindu (web/Mac/iPad): et stort kort som fyller vinduet, med båndene
  // over hele flaten og innholdet i en kolonne midt på (U og SIDE under).
  const wide = win.width >= 700;
  const h = wide ? win.height - 32 : win.height;
  const w = wide ? win.width - 32 : win.width;

  if (q.loading && !r) return <View style={[s.wrap, { backgroundColor: PAL.black }]}><Loading /></View>;
  if (q.error || !r) return <View style={[s.wrap, { backgroundColor: colors.bg }]}><ErrorView message={q.error ?? 'Fant ikke Recap'} onRetry={q.reload} /></View>;

  if (r.plays === 0) {
    return (
      <View style={[s.wrap, { backgroundColor: PAL.black, padding: 24, paddingTop: insets.top + 24, gap: 12 }]}>
        <SkjoldMark size={40} />
        <T weight="extrabold" size={32}>Recap {label}</T>
        <T color={colors.textDim}>Ingen avspillinger er logget i {label}. Spill musikk med {APP_NAME}, så fylles Recap opp av seg selv.</T>
        <Button title="Lukk" variant="secondary" onPress={() => router.back()} style={{ alignSelf: 'flex-start' }} />
      </View>
    );
  }

  return <Stories r={r} year={label} w={w} h={h} wide={wide} topInset={wide ? 16 : insets.top + 8} bottomInset={wide ? 18 : insets.bottom + 14} />;
}

function Stories({ r, year, w, h, wide, topInset, bottomInset }: { r: Recap; year: string; w: number; h: number; wide: boolean; topInset: number; bottomInset: number }) {
  const slides = useMemo(() => buildSlides(r, year), [r, year]);
  const music = useRecapMusic(r);
  const [i, setI] = useState(0);
  const progress = useRef(new Animated.Value(0)).current;
  const N = slides.length;
  const slide = slides[i];
  const last = i === N - 1;

  // Historiene går videre av seg selv, som i Wrapped. Den siste blir stående.
  useEffect(() => {
    progress.setValue(0);
    if (last) { progress.setValue(1); return; }
    const a = Animated.timing(progress, { toValue: 1, duration: STORY_MS, easing: Easing.linear, useNativeDriver: false });
    a.start(({ finished }) => finished && setI((x) => Math.min(N - 1, x + 1)));
    return () => a.stop();
  }, [i, last, N, progress]);

  const prev = () => setI((x) => Math.max(0, x - 1));
  const next = () => setI((x) => Math.min(N - 1, x + 1));
  const dim = slide.fg === '#FFFFFF' ? 'rgba(255,255,255,.3)' : 'rgba(20,8,6,.22)';

  const card = (
    <View style={{ width: w, height: h, backgroundColor: slide.bg, overflow: 'hidden', borderRadius: wide ? 22 : 0 }}>
      <Pressable style={[StyleSheet.absoluteFill, { right: '66%' }]} onPress={prev} accessibilityLabel="Forrige" />
      {!last ? <Pressable style={[StyleSheet.absoluteFill, { left: '34%' }]} onPress={next} accessibilityLabel="Neste" /> : null}
      <View style={StyleSheet.absoluteFill} pointerEvents="box-none">{slide.render(w, h)}</View>

      <View pointerEvents="box-none" style={[s.chrome, { paddingTop: topInset }]}>
        <View style={{ flexDirection: 'row', gap: 4 }} pointerEvents="none">
          {slides.map((sl, k) => (
            <View key={sl.key} style={[s.bar, { backgroundColor: dim }]}>
              {k < i ? <View style={[s.fill, { width: '100%', backgroundColor: slide.fg }]} />
                : k === i ? <Animated.View style={[s.fill, { backgroundColor: slide.fg, width: progress.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }) }]} />
                : null}
            </View>
          ))}
        </View>
        <View style={s.topRow}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }} pointerEvents="none">
            <SkjoldMark size={15} color={slide.fg} />
            <T size={13} weight="bold" color={slide.fg}>{APP_NAME} Recap {year}</T>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 18 }}>
            {music.available ? (
              <Pressable onPress={music.toggle} accessibilityLabel={music.muted ? 'Slå på musikken' : 'Demp musikken'} hitSlop={12}>
                <Icon name={music.muted ? 'mute' : 'volume'} size={22} color={slide.fg} />
              </Pressable>
            ) : null}
            <Pressable onPress={() => router.back()} accessibilityLabel="Lukk" hitSlop={12}>
              <Icon name="close" size={24} color={slide.fg} />
            </Pressable>
          </View>
        </View>
      </View>

      <View pointerEvents="none" style={[s.footer, { bottom: bottomInset }]}>
        <SkjoldMark size={20} color={slide.fg} />
        <T weight="extrabold" size={15} color={slide.fg} style={{ letterSpacing: 0.5 }}>RECAP</T>
      </View>
    </View>
  );

  if (!wide) return card;
  return (
    <View style={[s.wrap, { backgroundColor: '#000', alignItems: 'center', justifyContent: 'center' }]}>
      {card}
      <Pressable onPress={prev} disabled={i === 0} style={[s.arrow, s.arrowL, i === 0 && { opacity: 0.25 }]} accessibilityLabel="Forrige">
        <Icon name="back" size={22} />
      </Pressable>
            <Pressable onPress={next} disabled={last} style={[s.arrow, s.arrowR, last && { opacity: 0.25 }]} accessibilityLabel="Neste">
        <View style={{ transform: [{ scaleX: -1 }] }}><Icon name="back" size={22} /></View>
      </Pressable>
    </View>
  );
}

// ---------- historiene ----------

function buildSlides(r: Recap, year: string): Slide[] {
  const monthly = Boolean(r.month);
  const out: Slide[] = [];
  const W = '#FFFFFF';
  const top = r.topTracks[0];

  // 1. Forsiden: «2026 RECAP» med et rosa bånd som vrir seg over toppen.
  out.push({
    key: 'intro', bg: PAL.black, fg: W,
    render: (w, h) => (
      <>
        <Ribbon width={w} height={h} path={[[-0.25, 0.08], [0.55, -0.12], [0.35, 0.62], [1.3, 0.28]]} front={PAL.pink} back={PAL.pinkBack} thickness={0.3} twists={2.2} />
        <Fade width={w} height={h} color={PAL.black} from={0.42} to={0.62} />
        <Center>
          <T weight="extrabold" size={U(w, h) * 0.15} color={W} style={{ letterSpacing: -2, textAlign: 'center' }}>{monthly ? MONTHS[(r.month ?? 1) - 1].toUpperCase() : year}</T>
          <T weight="extrabold" size={U(w, h) * 0.15} color={W} style={{ letterSpacing: -2, textAlign: 'center', marginTop: -U(w, h) * 0.03 }}>RECAP</T>
          <T size={15} color="rgba(255,255,255,.75)" style={{ textAlign: 'center', marginTop: 14 }}>{monthly ? `Dette hørte du mest på i ${MONTHS[(r.month ?? 1) - 1].toLowerCase()}` : `Året ditt i ${APP_NAME}`}, fra Navidrome, Jellyfin og Plex.</T>
        </Center>
      </>
    ),
  });

  // 2. Minutter lyttet.
  const day = r.biggestDay;
  out.push({
    key: 'minutes', bg: PAL.black, fg: W,
    render: (w, h) => (
      <>
        <Ribbon width={w} height={h} path={[[1.25, 0.02], [0.55, 0.22], [0.25, -0.08], [-0.25, 0.16]]} front={PAL.pink} back={PAL.pinkBack} thickness={0.22} twists={1.6} />
        <Ribbon width={w} height={h} path={[[-0.25, 0.95], [0.3, 0.74], [0.7, 1.08], [1.25, 0.82]]} front={PAL.pink} back={PAL.pinkBack} thickness={0.2} twists={1.4} />
        <Center>
          <T weight="bold" size={15} color={W} style={{ textAlign: 'center' }}>Minutter lyttet</T>
          <T weight="extrabold" size={fitSize(fmt(r.minutes), U(w, h) * 0.86, 84)} color={W} style={{ textAlign: 'center', letterSpacing: -2 }}>{fmt(r.minutes)}</T>
          {day ? <T size={14} weight="semibold" color={W} style={{ textAlign: 'center', marginTop: 16 }}>Største lyttedag: {dateLong(day.date)} med {fmt(day.minutes)} minutter</T> : null}
          <T size={14} weight="semibold" color={W} style={{ textAlign: 'center', marginTop: 10, opacity: 0.85 }}>
            {r.topPercent != null ? `Topp ${r.topPercent} % av lytterne på serveren` : `${fmt(r.plays)} avspillinger`}
          </T>
        </Center>
      </>
    ),
  });

  // 3. Topp sanger: rødt kort med grønt bånd.
  if (r.topTracks.length) out.push({
    key: 'songs', bg: PAL.red, fg: PAL.ink,
    render: (w, h) => (
      <>
        <Ribbon width={w} height={h} path={[[-0.2, 0.0], [0.3, 0.16], [0.6, -0.1], [1.2, 0.08]]} front={PAL.green} back={PAL.greenBack} thickness={0.16} twists={1.8} />
        <List title="Mine topp-sanger" fg={PAL.ink} w={w} h={h} items={r.topTracks.slice(0, 5).map((t) => ({ key: t.trackId, coverId: t.coverId, title: t.title, sub: `${t.artist} · ${fmt(t.plays)} avspillinger` }))} />
      </>
    ),
  });

  // 4. Topp artister: blå pikseltunnel.
  if (r.topArtists.length) out.push({
    key: 'artists', bg: PAL.blue, fg: W,
    render: (w, h) => (
      <>
        <Tunnel width={w} height={h} colors={PAL.tunnel} />
        <List title="Mine topp-artister" fg={W} w={w} h={h} items={r.topArtists.slice(0, 5).map((a) => ({ key: a.name, coverId: a.coverId ?? null, title: a.name, sub: `${fmt(a.minutes)} minutter` }))} />
      </>
    ),
  });

  // 5. Årets sang: gult kort, stort omslag foran et blått bånd.
  if (top) out.push({
    key: 'song', bg: PAL.yellow, fg: PAL.ink,
    render: (w, h) => {
      const c = Math.min(U(w, h) * 0.6, h * 0.34);
      return (
        <>
          <Ribbon width={w} height={h} path={[[-0.3, 0.42], [0.2, 0.02], [0.75, 0.55], [1.3, 0.12]]} front={PAL.blueRib} back={PAL.blueBack} thickness={0.32} twists={1.7} />
          <View style={{ position: 'absolute', top: h * 0.14, left: 0, right: 0, alignItems: 'center' }}>
            <Cover coverId={top.coverId} seed={top.trackId} size={c} rounded={4} style={s.shadow} />
          </View>
          <View style={{ position: 'absolute', top: h * 0.14 + c + 34, left: SIDE(w, h), right: SIDE(w, h), alignItems: 'center' }}>
            <T weight="bold" size={15} color={PAL.ink}>{monthly ? 'Månedens sang' : 'Årets sang'}</T>
            <T weight="extrabold" size={30} color={PAL.ink} numberOfLines={2} style={{ textAlign: 'center', letterSpacing: -1, marginTop: 6 }}>{top.title}</T>
            <T size={15} color={PAL.ink} style={{ opacity: 0.7 }}>{top.artist}</T>
            <T size={12} weight="semibold" color={PAL.ink} style={{ marginTop: 18, opacity: 0.75 }}>Avspillinger</T>
            <T weight="extrabold" size={40} color={PAL.ink} style={{ letterSpacing: -1 }}>{fmt(top.plays)}</T>
          </View>
        </>
      );
    },
  });

  // 6. Musikkalder: stort tall over årsringer i Skjold-gull.
  const age = musicAgeOf(r);
  if (age) out.push({
    key: 'age', bg: PAL.night, fg: W,
    render: (w, h) => <MusicAgeSlide age={age} year={year} monthly={monthly} w={w} h={h} />,
  });

  // 7. Min utvikling: hvem som preget første og andre halvår.
  (r.halves ?? []).forEach((half, k) => {
    if (!half.artist) return;
    const yellow = k % 2 === 0;
    const fg = PAL.ink;
    out.push({
      key: `half${k}`, bg: yellow ? PAL.yellow : PAL.red, fg,
      render: (w, h) => (
        <>
          <PixelSteps width={w} height={h} colors={yellow ? PAL.stepsBlue : PAL.stepsGreen} edge="top" cell={Math.round(Math.max(w, h * 0.56) / 18)} depth={6} />
          <PixelSteps width={w} height={h} colors={yellow ? PAL.stepsBlue : PAL.stepsGreen} edge="bottom" cell={Math.round(Math.max(w, h * 0.56) / 18)} depth={6} />
          <Center>
            <T weight="bold" size={16} color={fg} style={{ textAlign: 'center' }}>Min utvikling</T>
            <T size={13} color={fg} style={{ textAlign: 'center', opacity: 0.7, marginTop: 4 }}>{half.label} {year}</T>
            <T weight="extrabold" size={fitSize(half.artist ?? "", U(w, h) * 0.84 * 2, 44)} color={fg} numberOfLines={3} style={{ textAlign: 'center', letterSpacing: -1.2, marginTop: 22 }}>{half.artist}</T>
            <T size={14} color={fg} style={{ textAlign: 'center', marginTop: 22, lineHeight: 20, opacity: 0.85 }}>
              {[
                half.track ? `Mest spilt: «${half.track.title}»` : null,
                half.genre ? `mest ${half.genre.toLowerCase()}` : null,
                `${fmt(half.minutes)} minutter`,
              ].filter(Boolean).join(' · ')}
            </T>
          </Center>
        </>
      ),
    });
  });

  // 7b. Hva du hørte hvor (lyttekartet, bare når det er slått på og stedene har navn).
  const places = (r.places ?? []).filter((p) => p.minutes > 0);
  if (places.length) out.push({
    key: 'places', bg: PAL.night, fg: W,
    render: (w, h) => (
      <>
        <Ribbon width={w} height={h} path={[[-0.25, 0.9], [0.35, 0.7], [0.65, 1.05], [1.25, 0.78]]} front={PAL.green} back={PAL.greenBack} thickness={0.18} twists={1.5} />
        <Center>
          <T weight="bold" size={16} color={W} style={{ textAlign: 'center' }}>Hva du hørte hvor</T>
          {places.map((p, k) => (
            <View key={p.name} style={{ alignItems: 'center', marginTop: k ? 18 : 24 }}>
              <T weight="extrabold" size={k ? 26 : 38} color={W} numberOfLines={1} style={{ letterSpacing: -1, textAlign: 'center' }}>{p.name}</T>
              <T size={14} color="rgba(255,255,255,.8)" style={{ textAlign: 'center', marginTop: 2 }}>
                {p.artist ? `Mest ${p.artist} · ` : ''}{p.minutes >= 60 ? `${fmt(Math.round(p.minutes / 60))} timer` : `${fmt(p.minutes)} minutter`}
              </T>
            </View>
          ))}
        </Center>
      </>
    ),
  });

  // 8. Oppsummering: kortet du deler.
  out.push({
    key: 'summary', bg: PAL.black, fg: W,
    render: (w, h) => <Summary r={r} year={year} w={w} h={h} />,
  });
  return out;
}

function Summary({ r, year, w, h }: { r: Recap; year: string; w: number; h: number }) {
  const W = '#FFFFFF';
  const top = r.topTracks[0];
  const c = Math.min(U(w, h) * 0.42, h * 0.24);
  const playTop = () => {
    const tracks = r.topTracks.map((t) => ({ id: t.trackId, sourceId: t.trackId.split(':')[0], title: t.title, artist: t.artist, coverId: t.coverId ?? undefined }));
    router.back();
    player.playList(tracks, 0);
  };
  const share = () =>
    Share.share({
      message:
        `${APP_NAME} Recap ${year}\n${fmt(r.minutes)} minutter musikk\n` +
        `Topp artister: ${r.topArtists.slice(0, 5).map((a, k) => `${k + 1}. ${a.name}`).join(', ')}\n` +
        `Topp sanger: ${r.topTracks.slice(0, 5).map((t, k) => `${k + 1}. ${t.title}`).join(', ')}` +
        (musicAgeOf(r) ? `\nMusikkalder: ${musicAgeOf(r)!.alder} (mest musikk fra ${musicAgeOf(r)!.tiarNavn})` : ''),
    }).catch(() => undefined);
  return (
    <>
      <Ribbon width={w} height={h} path={[[-0.3, 0.12], [0.25, -0.1], [0.7, 0.4], [1.3, 0.02]]} front={PAL.blueRib} back={PAL.blueBack} thickness={0.26} twists={2} />
      <Ribbon width={w} height={h} path={[[-0.2, 0.86], [0.4, 0.7], [0.75, 0.98], [1.3, 0.74]]} front={PAL.blueRib} back={PAL.blueBack} thickness={0.18} twists={1.3} />
      <View style={{ position: 'absolute', top: h * 0.1, left: 0, right: 0, alignItems: 'center' }} pointerEvents="none">
        <View style={{ padding: 6, backgroundColor: W }}>
          <Cover coverId={top?.coverId} seed={top?.trackId} size={c} rounded={0} />
        </View>
      </View>
      <View style={{ position: 'absolute', top: h * 0.1 + c + 30, left: SIDE(w, h), right: SIDE(w, h) }} pointerEvents="box-none">
        <View style={{ flexDirection: 'row', gap: 16 }} pointerEvents="none">
          <View style={{ flex: 1 }}>
            <T size={12} weight="semibold" color="rgba(255,255,255,.7)">Topp-artister</T>
            {r.topArtists.slice(0, 5).map((a, k) => <T key={a.name} size={13} weight="bold" color={W} numberOfLines={1} style={{ marginTop: 3 }}>{k + 1} {a.name}</T>)}
          </View>
          <View style={{ flex: 1 }}>
            <T size={12} weight="semibold" color="rgba(255,255,255,.7)">Topp-sanger</T>
            {r.topTracks.slice(0, 5).map((t, k) => <T key={t.trackId} size={13} weight="bold" color={W} numberOfLines={1} style={{ marginTop: 3 }}>{k + 1} {t.title}</T>)}
          </View>
        </View>
        <View style={{ flexDirection: 'row', gap: 16, marginTop: 16 }} pointerEvents="none">
          <View style={{ flex: 1 }}>
            <T size={12} weight="semibold" color="rgba(255,255,255,.7)">Minutter lyttet</T>
            <T size={26} weight="extrabold" color={W}>{fmt(r.minutes)}</T>
          </View>
          <View style={{ flex: 1 }}>
            <T size={12} weight="semibold" color="rgba(255,255,255,.7)">{r.topGenre ? 'Topp-sjanger' : 'Avspillinger'}</T>
            <T size={r.topGenre ? 20 : 26} weight="extrabold" color={W} numberOfLines={1}>{r.topGenre ?? fmt(r.plays)}</T>
          </View>
        </View>
        {YUBAL_ENABLED && r.yubal.albums ? <T size={12} color="rgba(255,255,255,.75)" style={{ marginTop: 10 }}>+{fmt(r.yubal.albums)} album hentet med Yubal</T> : null}
        <View style={{ flexDirection: 'row', gap: 10, marginTop: 20 }}>
          <Button title="Del" onPress={share} style={{ flex: 1, backgroundColor: W }} />
          <Button title={`Spill topp ${Math.min(50, r.topTracks.length)}`} variant="secondary" style={{ flex: 1.3 }} onPress={playTop} />
        </View>
      </View>
    </>
  );
}

/** Musikkalderen, når det finnes nok data til den. */
function musicAgeOf(r: Recap): MusicAge | null {
  const a = r.musicAge;
  return a && !('forLiteData' in a) ? a : null;
}

/**
 * Musikkalderen: «Musikkalderen din» over et stort tall, tiåret du hører mest på, og sangene som
 * trekker alderen opp (med året i en liten mono-brikke). Årsringene nederst viser fordelingen per tiår.
 */
function MusicAgeSlide({ age, year, monthly, w, h }: { age: MusicAge; year: string; monthly: boolean; w: number; h: number }) {
  const W = '#FFFFFF';
  const u = U(w, h);
  const num = Math.min(u * 0.44, h * 0.19);
  const share = () =>
    Share.share({
      message: `Musikkalderen min er ${age.alder}. Jeg hører mest på musikk fra ${age.tiarNavn}.\n${APP_NAME} Recap ${year}`,
    }).catch(() => undefined);
  return (
    <>
      <Aarsringer width={w} height={h} fordeling={age.tiarFordeling} topp={age.tiar} />
      <View style={{ position: 'absolute', top: h * 0.13, left: SIDE(w, h), right: SIDE(w, h) }} pointerEvents="box-none">
        <View pointerEvents="none">
          <T weight="bold" size={15} color={PAL.gold}>{monthly ? 'Musikkalderen din denne måneden' : 'Musikkalderen din'}</T>
          <T weight="extrabold" size={num} color={W} style={{ letterSpacing: -num * 0.06, lineHeight: num * 1.04, marginTop: 4 }}>{age.alder}</T>
          <T weight="semibold" size={17} color={W}>Du hører mest på musikk fra</T>
          <T weight="extrabold" size={Math.min(34, u * 0.09)} color={PAL.gold} style={{ letterSpacing: -0.8 }}>{age.tiarNavn}</T>
          <T size={12} color="rgba(255,255,255,.6)" style={{ fontFamily: fonts.mono, marginTop: 8 }}>
            TOPPÅR {age.aar} · {Math.round(age.tiarAndel * 100)} % FRA {age.tiar}-TALLET
          </T>
          {age.trekker.length ? (
            <View style={{ marginTop: 22, gap: 9 }}>
              <T size={12} weight="semibold" color="rgba(255,255,255,.7)">Disse trekker alderen opp</T>
              {age.trekker.slice(0, 3).map((t) => (
                <View key={`${t.artist}|${t.title}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                  <View style={s.yearChip}><T size={12} color={PAL.night} style={{ fontFamily: fonts.mono }}>{t.year}</T></View>
                  <Cover coverId={t.coverId} seed={t.trackId ?? t.title} size={36} rounded={4} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <T weight="bold" size={14} color={W} numberOfLines={1}>{t.title}</T>
                    <T size={12} color="rgba(255,255,255,.65)" numberOfLines={1}>{t.artist} · {fmt(t.minutter)} min</T>
                  </View>
                </View>
              ))}
            </View>
          ) : null}
          <T size={11} color="rgba(255,255,255,.45)" style={{ marginTop: 16, lineHeight: 16 }}>
            Alderen du ville hatt hvis musikken du hører mest på, kom ut da du var 18.
          </T>
        </View>
        <Button title="Del musikkalderen" icon="share" onPress={share} style={{ marginTop: 18, alignSelf: 'flex-start', backgroundColor: PAL.gold }} />
      </View>
    </>
  );
}

// ---------- byggeklosser ----------

function Center({ children }: { children: ReactNode }) {
  return <View style={s.center} pointerEvents="none"><View style={{ width: '100%', maxWidth: 560, alignSelf: 'center' }}>{children}</View></View>;
}

/** Nummerert topp-5 med kvadratiske bilder, som i malen. */
function List({ title, fg, w, h, items }: { title: string; fg: string; w: number; h: number; items: { key: string; coverId: string | null; title: string; sub: string }[] }) {
  const size = Math.min(U(w, h) * 0.2, (h * 0.58) / 5 - 12);
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: SIDE(w, h), right: SIDE(w, h), top: h * 0.2 }}>
      <T weight="extrabold" size={17} color={fg}>{title}</T>
      <View style={{ gap: 12, marginTop: 18 }}>
        {items.map((it, k) => (
          <View key={it.key} style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
            <T weight="extrabold" size={28} color={fg} style={{ width: 24, textAlign: 'center' }}>{k + 1}</T>
            <Cover coverId={it.coverId} seed={it.key} size={size} rounded={2} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <T weight="extrabold" size={16} color={fg} numberOfLines={1}>{it.title}</T>
              <T size={12} weight="semibold" color={fg} numberOfLines={1} style={{ opacity: 0.75, marginTop: 2 }}>{it.sub}</T>
            </View>
          </View>
        ))}
      </View>
    </View>
  );
}

/** Grov tilpassing av skriftstørrelse så lange tall og navn får plass. */
function fitSize(text: string, width: number, max: number) {
  return Math.max(26, Math.min(max, (width / Math.max(1, text.length)) * 1.7));
}

function dateLong(d: string) {
  const x = new Date(`${d}T12:00:00Z`);
  return x.toLocaleDateString('nb-NO', { day: 'numeric', month: 'long' });
}

const s = StyleSheet.create({
  wrap: { flex: 1 },
  chrome: { position: 'absolute', left: 14, right: 14, top: 0 },
  bar: { flex: 1, height: 3, borderRadius: 2, overflow: 'hidden' },
  fill: { height: 3, borderRadius: 2 },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 12 },
  center: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, justifyContent: 'center', paddingHorizontal: 28 },
  footer: { position: 'absolute', left: 22, right: 22, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  yearChip: { backgroundColor: '#F0C46A', borderRadius: 6, paddingHorizontal: 7, paddingVertical: 3 },
  badge: { width: 34, height: 34, borderRadius: 17, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  arrowL: { position: 'absolute', left: 40, top: '50%', marginTop: -24 },
  arrowR: { position: 'absolute', right: 40, top: '50%', marginTop: -24 },
  arrow: { width: 48, height: 48, borderRadius: 24, backgroundColor: 'rgba(255,255,255,.1)', alignItems: 'center', justifyContent: 'center' },
  shadow: { shadowColor: '#000', shadowOpacity: 0.35, shadowRadius: 24, shadowOffset: { width: 0, height: 14 } },
});

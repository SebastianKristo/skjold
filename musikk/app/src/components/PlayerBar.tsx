import { lukkSpiller } from '../lukkSpiller';
import { Marquee } from './Marquee';
import { dismissTrack } from '../dismissed';
import { select, success, tap, thud } from '../haptics';
import { OutputButton } from './Outputs';
import { useEffect, useState, useRef, type ComponentRef } from 'react';
import { Platform, StyleSheet, View, useWindowDimensions, type GestureResponderEvent } from 'react-native';
import { Pressable } from './Trykk';
import { router } from 'expo-router';
import { api } from '../api';
import { openAddToPlaylist } from '../addToPlaylist';
import { formatDuration } from '../hooks';
import { go } from '../nav';
import { chapterMenu } from './BookControls';
import { usePodcastVideo } from '../video/usePodcastVideo';
import { player, usePlayer } from '../player';
import { colors } from '../theme';
import { Icon, type IconName } from './Icon';
import { trackMenu } from './media';
import { Cover, T } from './ui';
import { ArtistAlbum } from './ArtistAlbum';
import { useTomromTrykk } from '../tomrom';

// Spillelinjen nederst på web, Mac og iPad: Spotify sin inndeling (sang til venstre, kontroller og
// tidslinje i midten, volum og verktøy til høyre) med YT Music sin tynne fremdriftsstripe langs toppen.

const klemt = (x: number) => Math.max(0, Math.min(1, x));

/**
 * `live`: onChange kalles mens du drar (volum endres med en gang), ellers når du slipper (tidslinje).
 * `step`: hvor langt piltastene flytter (andel av hele streken). PageUp/PageDown flytter dobbelt, Home/End til endene.
 */
export function Slider({ value, onChange, height = 4, label, live, step = 0.05 }: { value: number; onChange: (v: number) => void; height?: number; label: string; live?: boolean; step?: number }) {
  const [w, setW] = useState(1);
  const [drag, setDrag] = useState<number | null>(null);
  const [hover, setHover] = useState(false);
  const ref = useRef<ComponentRef<typeof View>>(null);
  const left = useRef(0);
  // pageX minus stolpens venstrekant: riktig også når fingeren er over et barn (locationX er relativ til det).
  const at = (e: GestureResponderEvent) => Math.max(0, Math.min(1, (e.nativeEvent.pageX - left.current) / w));
  const set = (x: number) => {
    setDrag(x);
    if (live) onChange(x);
  };
  const v = drag ?? value;
  // Tastaturet (web og Mac): glideren kan få fokus med Tab og styres med piltastene.
  const tast = (e: { key?: string; nativeEvent?: { key?: string }; preventDefault?: () => void; stopPropagation?: () => void }) => {
    const k = e.nativeEvent?.key ?? e.key;
    const d = k === 'ArrowRight' || k === 'ArrowUp' ? step : k === 'ArrowLeft' || k === 'ArrowDown' ? -step : k === 'PageUp' ? step * 2 : k === 'PageDown' ? -step * 2 : null;
    const ny = k === 'Home' ? 0 : k === 'End' ? 1 : d != null ? value + d : null;
    if (ny == null) return;
    e.preventDefault?.();
    e.stopPropagation?.();
    onChange(klemt(ny));
  };
  // Web: klikket som kommer etter at du har trykket eller dratt, skal ikke gå videre til flaten rundt.
  const stopp = (e: { stopPropagation?: () => void }) => e.stopPropagation?.();
  return (
    <View
      ref={ref}
      onLayout={(e) => {
        setW(e.nativeEvent.layout.width);
        ref.current?.measure((_x, _y, _w, _h, px) => { left.current = px; });
      }}
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      onResponderTerminationRequest={() => false}
      onResponderGrant={(e) => {
        ref.current?.measure((_x, _y, _w, _h, px) => { left.current = px; set(at(e)); });
      }}
      onResponderMove={(e) => set(at(e))}
      onResponderRelease={(e) => {
        onChange(at(e));
        setDrag(null);
      }}
      {...({ onMouseEnter: () => setHover(true), onMouseLeave: () => setHover(false), onClick: stopp, onKeyDown: tast, 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': Math.round(v * 100) } as object)}
      focusable
      style={[{ height: 16, justifyContent: 'center', flex: 1 }, Platform.OS === 'web' && ({ cursor: 'pointer' } as object)]}
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(v * 100) }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => onChange(klemt(value + (e.nativeEvent.actionName === 'increment' ? step : -step)))}
    >
      <View style={{ height, borderRadius: height / 2, backgroundColor: 'rgba(255,255,255,0.22)', overflow: 'hidden' }}>
        <View style={{ height, width: `${v * 100}%`, backgroundColor: hover || drag != null ? colors.accent : colors.text }} />
      </View>
      {hover || drag != null ? <View pointerEvents="none" style={[s.knob, { left: v * w - 6 }]} /> : null}
    </View>
  );
}

/**
 * Rullehjulet og to fingre på styreflaten styrer volumet mens musepekeren står over volumet (ikonet eller glideren).
 * Styreflaten sender mange små deltaer og musehjulet større hopp (ca. 100 per hakk): volumet følger deltaene, så
 * styreflaten blir glatt, og hvert hopp er tatt ned til høyst 5 %, så ett hakk på hjulet er ett jevnt trinn.
 * Opp, eller til høyre, er høyere. Lytteren ligger bare på volumet, så siden ruller som vanlig ellers.
 */
export function volumFraHjul(e: { deltaX: number; deltaY: number; deltaMode: number }): number {
  const skala = e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 400 : 1; // linjer og sider til piksler
  const dy = e.deltaY * skala;
  const dx = e.deltaX * skala;
  const d = Math.abs(dy) >= Math.abs(dx) ? -dy : dx;
  return Math.max(-0.05, Math.min(0.05, d * 0.0005));
}

function useHjul(el: unknown, endre: (d: number) => void) {
  const fn = useRef(endre);
  fn.current = endre;
  useEffect(() => {
    const node = el as HTMLElement | null;
    if (Platform.OS !== 'web' || !node?.addEventListener) return;
    const h = (e: WheelEvent) => {
      const d = volumFraHjul(e);
      if (!d) return;
      // Ikke la siden rulle mens pekeren står over volumet (krever en lytter som ikke er passiv).
      e.preventDefault();
      fn.current(d);
    };
    node.addEventListener('wheel', h, { passive: false });
    return () => node.removeEventListener('wheel', h);
  }, [el]);
}

/** Åpne spilleren, eller lukk den om den allerede er åpen. */
function openPlayer() {
  if (typeof window !== 'undefined' && window.location?.pathname?.replace(/\/$/, '') === '/player') lukkSpiller(router);
  else router.push('/player');
}

function Tool({ icon, label, onPress, active }: { icon: IconName; label: string; onPress: () => void; active?: boolean }) {
  return (
    <Pressable onPress={onPress} hitSlop={6} style={({ pressed }) => [s.tool, pressed && { opacity: 0.6 }]} accessibilityRole="button" accessibilityLabel={label}>
      <Icon name={icon} size={20} color={active ? colors.accent : colors.textDim} />
    </Pressable>
  );
}

export function PlayerBar({ expanded = false }: { expanded?: boolean } = {}) {
  const st = usePlayer();
  const t = st.queue[st.index];
  const { width } = useWindowDimensions();
  const kompakt = Platform.OS === 'web' && width < 1200;
  const [lastVolume, setLastVolume] = useState(1);
  const video = usePodcastVideo(t);
  // Volumet mens du ruller: regn videre fra siste verdi, også før appen har rukket å tegne på nytt.
  const vol = useRef(st.volume);
  vol.current = st.volume;
  const [volumFlate, setVolumFlate] = useState<unknown>(null);
  useHjul(volumFlate, (d) => {
    // Dempet (0) og ruller opp: volumet stiger fra 0, og dempingen er av. Ruller ned: blir på 0.
    const ny = klemt(vol.current + d);
    if (ny === vol.current) return;
    if (ny === 0 && vol.current > 0) setLastVolume(vol.current);
    vol.current = ny;
    player.setVolume(ny);
  });
  // Klikk på tom plass i linja gjør det samme som pila: åpner (eller lukker) spilleren i fullskjerm.
  const tomrom = useTomromTrykk(() => (expanded ? lukkSpiller(router) : openPlayer()), expanded ? 'Lukk spilleren' : 'Åpne spilleren');
  if (!t) return null;
  const progress = st.durationSec ? Math.min(1, st.positionSec / st.durationSec) : 0;
  const seek = (f: number) => player.seek(f * st.durationSec);
  const toggleStar = () => { success(); api.star(t, !t.starred).then(() => player.setStarred(t.id, !t.starred)).catch(() => undefined); };
  const muted = st.volume === 0;

  const dislike = () => {
    thud();
    dismissTrack(t);
    void api.dislike(t).catch(() => undefined);
    void player.next();
  };

  // Som YouTube Music: kontrollene til venstre, sangen midt på (med tommel opp/ned og meny), verktøyene til
  // høyre, og en tynn tidslinje langs hele toppen.
  // Omslaget, tittelen, pila og tom plass i linja åpner (eller lukker) spilleren i fullskjerm. Før var hele linja én
  // knapp, så et klikk eller drag i volumet (eller tidslinja) gikk videre til linja og byttet visning. Nå sjekker
  // useTomromTrykk hvor klikket startet og om det var et drag, så knapper, glidere og menyer bare gjør sitt.
  const veksle = () => (expanded ? lukkSpiller(router) : openPlayer());
  return (
    <View {...tomrom} style={[s.bar, Platform.OS === 'web' && ({ cursor: 'pointer' } as object)]}>
      <View style={s.topLine}>
        <Slider value={progress} onChange={seek} height={5} label="Posisjon i sangen" step={st.durationSec ? Math.min(0.05, 5 / st.durationSec) : 0.05} />
      </View>

      <View style={[s.left, kompakt && s.fastBredde]}>
        {t.podcast || t.book
          ? <Tool icon="back15" label="15 sekunder tilbake" onPress={() => (t.book ? player.seekBook(Math.max(0, player.bookPosition() - 15)) : player.seek(Math.max(0, st.positionSec - 15)))} />
          : <Pressable onPress={() => { tap(); void player.previous(); }} style={s.skip} accessibilityRole="button" accessibilityLabel="Forrige"><Icon name="prev" size={24} /></Pressable>}
        <Pressable onPress={() => { tap(); void player.toggle(); }} style={s.play} accessibilityRole="button" accessibilityLabel={st.playing ? 'Pause' : 'Spill av'}>
          <Icon name={st.playing ? 'pause' : 'play'} size={34} color={colors.text} />
        </Pressable>
        {t.podcast || t.book
          ? <Tool icon="fwd30" label="30 sekunder frem" onPress={() => (t.book ? player.seekBook(Math.min(t.book.durationSec, player.bookPosition() + 30)) : player.seek(Math.min(st.durationSec || Infinity, st.positionSec + 30)))} />
          : <Pressable onPress={() => { tap(); void player.next(); }} style={s.skip} accessibilityRole="button" accessibilityLabel="Neste"><Icon name="next" size={24} /></Pressable>}
        <T size={12} color={colors.textDim} style={s.time}>{formatDuration(st.positionSec * 1000) || '0:00'} / {formatDuration(st.durationSec * 1000) || '0:00'}</T>
      </View>

      <View style={[s.center, kompakt && { gap: 6 }]}>
        <Pressable onPress={veksle} accessibilityRole="button" accessibilityLabel={expanded ? 'Lukk spilleren' : 'Åpne spilleren'}>
          <Cover coverId={t.coverId} seed={t.albumId ?? t.id} size={54} rounded={6} />
        </Pressable>
        <View style={{ flexShrink: 1, minWidth: 0, maxWidth: 420 }}>
          {/* Tittelen åpner og lukker spilleren. Albumet og artisten er egne lenker i linja under. */}
          <Pressable onPress={veksle} accessibilityRole="button" accessibilityLabel={`${t.title}, ${expanded ? 'lukk' : 'åpne'} spilleren`} style={Platform.OS === 'web' ? ({ cursor: 'pointer', alignSelf: 'flex-start', maxWidth: '100%' } as object) : undefined}>
            {({ hovered, pressed }: { hovered?: boolean; pressed: boolean }) => (
              // Tynn strek under tittelen når pekeren er over eller den trykkes, så du ser at den er en lenke.
              <View style={[s.tittelLenke, (hovered || pressed) && s.tittelLenkeOn]}>
                <Marquee weight="semibold" size={15}>{t.title}</Marquee>
              </View>
            )}
          </Pressable>
          <View>
            <ArtistAlbum t={t} sep=" • " size={13} color={colors.textDim} naviger={go} />
          </View>
        </View>
        {t.podcast || t.book ? null : (
          <>
            <Pressable onPress={toggleStar} hitSlop={6} style={s.tool} accessibilityRole="button" accessibilityLabel={t.starred ? 'Fjern fra favoritter' : 'Liker'}>
              <Icon name="thumbUp" size={21} color={t.starred ? colors.text : colors.textDim} strokeWidth={t.starred ? 2.6 : 1.9} />
            </Pressable>
            <Pressable onPress={dislike} hitSlop={6} style={s.tool} accessibilityRole="button" accessibilityLabel="Ikke interessert">
              <Icon name="thumbDown" size={21} color={colors.textDim} strokeWidth={1.9} />
            </Pressable>
          </>
        )}
        <Tool icon="more" label="Flere valg" onPress={() => trackMenu(t)} />
      </View>

      <View style={[s.right, kompakt && s.fastBredde]}>
        {video ? <Tool icon="play" label="Se som video" onPress={() => router.push('/video')} /> : null}
        <View style={{ paddingHorizontal: 4 }}><OutputButton size={20} color={colors.textDim} /></View>
        <View ref={setVolumFlate as never} style={s.volum}>
        <Pressable
          onPress={() => {
            if (muted) player.setVolume(lastVolume || 1);
            else {
              setLastVolume(st.volume);
              player.setVolume(0);
            }
          }}
          style={s.tool}
          accessibilityRole="button"
          accessibilityLabel={muted ? 'Slå på lyd' : 'Demp'}
        >
          <Icon name={muted ? 'mute' : 'volume'} size={21} color={colors.textDim} />
        </Pressable>
        <View style={{ width: kompakt ? 60 : 90 }}>
          <Slider value={st.volume} onChange={(v) => player.setVolume(v)} label="Volum" live />
        </View>
        </View>
        {t.book ? <Tool icon="list" label="Kapitler" onPress={chapterMenu} /> : null}
        {t.podcast || t.book ? null : (
          <>
            <View>
              <Tool icon="repeat" label={`Gjenta: ${st.repeat}`} onPress={() => { tap(); void player.cycleRepeat(); }} active={st.repeat !== 'none'} />
              {st.repeat === 'single' ? <T size={8} weight="bold" color={colors.accent} style={{ position: 'absolute', right: 4, top: 3 }}>1</T> : null}
            </View>
            <Tool icon="shuffle" label="Tilfeldig rekkefølge" onPress={() => { tap(); void player.toggleShuffle(); }} active={st.shuffle} />
          </>
        )}
        {expanded
          ? <Tool icon="chevronDown" label="Lukk spilleren" onPress={veksle} />
          : <Tool icon="chevronUp" label="Åpne spilleren" onPress={veksle} />}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  tittelLenke: { alignSelf: 'flex-start', maxWidth: '100%', borderBottomWidth: 1, borderBottomColor: 'transparent' },
  tittelLenkeOn: { borderBottomColor: colors.textDim },
  bar: { height: 84, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, gap: 16, backgroundColor: colors.surface },
  topLine: { position: 'absolute', left: 0, right: 0, top: -8, height: 16, justifyContent: 'center' },
  fastBredde: { flexGrow: 0, flexShrink: 0, flexBasis: 'auto' },
  left: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6, minWidth: 0 },
  center: { flex: 1.6, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12, minWidth: 0 },
  controls: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  skip: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  play: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  timeline: { flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'stretch' },
  time: { marginLeft: 10, fontVariant: ['tabular-nums'] },
  right: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 4 },
  volum: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  tool: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center' },
  saved: { width: 20, height: 20, borderRadius: 10, backgroundColor: colors.ok, alignItems: 'center', justifyContent: 'center' },
  // Midt på streken uansett hvor høy glideren blir (den strekker seg i høyden i noen oppsett).
  knob: { position: 'absolute', width: 12, height: 12, borderRadius: 6, backgroundColor: colors.text, top: '50%', marginTop: -6 },
});

import { lagStil, useFarger } from '../src/tema';
import { LyrionPaNettet, useLyrionPaNettet } from '../src/cast/LyrionPaNettet';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, AppState, BackHandler, PanResponder, Animated, Easing, Platform, ScrollView, StyleSheet, useWindowDimensions, View, type GestureResponderEvent } from 'react-native';
import { Pressable } from '../src/components/Trykk';
import { router, useFocusEffect } from 'expo-router';
import { NATIVE, useReduceMotion } from '../src/motion';
import { BlurView } from 'expo-blur';
import { api } from '../src/api';
import { useQuery } from '../src/hooks';
import { go } from '../src/nav';
import { player, usePlayerValue } from '../src/player';
import { Icon, type IconName } from '../src/components/Icon';
import { Marquee } from '../src/components/Marquee';
import { SkjoldCastIcon } from '../src/components/SkjoldCastIcon';
import { Cover, T } from '../src/components/ui';
import { Glass } from '../src/components/Glass';
import { chromecast, CHROMECAST } from '../src/cast/chromecast';
import { AIRPLAY_PICKER, showAirPlayPicker } from '../modules/klang-airplay';
import { isChromecast } from '../src/cast/remote';
import { finnPaNettet, LAN_SOK } from '../src/cast/lan';
import { I_MAC_APPEN } from '../modules/klang-lan';
import { delOpp } from '../src/cast/lanLogikk';
import type { Output } from '../src/types';

// Skjold Cast som AirPlay-menyen: en glasskapsel med sangen øverst og enhetene som piller under.
// Den valgte enheten er en lys pille som også er volumet: dra bortover på den for å endre lydnivået.

const PRODUCT: Record<string, string> = { s1: 'Skjold S1', node: 'Skjold Node', core: 'Skjold Core', touch: 'Skjold Touch', rost: 'Skjold Røst', hub: 'Skjold Hub' };
const iphone = Platform.OS === 'ios' && !Platform.isPad;
const isPad = Platform.OS === 'ios' && Platform.isPad;
const thisDevice = Platform.OS === 'ios' ? (isPad ? 'iPad-høyttaler' : 'iPhone-høyttaler') : Platform.OS === 'web' ? 'Denne nettleseren' : 'Telefonens høyttaler';
const what = (o: Output) => (o.kind === 'skjold' ? (o.product ? PRODUCT[o.product] ?? `Skjold ${o.product}` : 'Skjold') : o.kind === 'dlna' ? `DLNA · ${o.model ?? 'spiller'}` : o.model ?? 'Squeezebox');
const ikonFor = (o: Output): IconName | 'cast' => (o.kind === 'skjold' ? 'cast' : o.kind === 'dlna' ? 'dlna' : 'speaker');


/** Pille for én enhet. Den valgte er lys og fungerer som volumslider (som AirPlay). */
function DeviceRow({
  icon, title, detail, selected, busy, dim, volume, onPress, onVolume,
}: { icon: IconName | 'cast'; title: string; detail?: string; selected?: boolean; busy?: boolean; dim?: boolean; volume: number; onPress: () => void; onVolume: (v: number) => void }) {
  const s = useStil();
  const colors = useFarger();
  const [w, setW] = useState(1);
  const [drag, setDrag] = useState<number | null>(null);
  const ref = useRef<ComponentRef<typeof View>>(null);
  const left = useRef(0);
  const start = useRef({ x: 0, y: 0 });
  const at = (e: GestureResponderEvent) => Math.max(0, Math.min(1, (e.nativeEvent.pageX - left.current) / w));
  const v = drag ?? volume;
  const iconEl = (color: string) =>
    icon === 'cast' ? <SkjoldCastIcon size={22} color={color} state={busy ? 'connecting' : 'off'} /> : <Icon name={icon} size={22} color={color} />;
  const content = (color: string, sub: string) => (
    <View style={s.rowInner}>
      <View style={{ width: 30, alignItems: 'center' }}>{iconEl(color)}</View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <T weight="bold" size={17} color={color} numberOfLines={2} style={{ letterSpacing: -0.3 }}>{title}</T>
        {detail ? <T size={12} color={sub} numberOfLines={1}>{detail}</T> : null}
      </View>
      {busy ? <ActivityIndicator color={color} /> : selected ? <Icon name="check" size={22} color={color} strokeWidth={2.6} /> : null}
    </View>
  );

  if (!selected) {
    return (
      <Pressable onPress={onPress} style={({ pressed }) => [s.row, s.rowIdle, pressed && { transform: [{ scale: 0.98 }] }, dim && { opacity: 0.5 }]} accessibilityRole="button" accessibilityLabel={title}>
        {content(colors.text, `rgba(${colors.blekk},0.6)`)}
      </Pressable>
    );
  }
  // Valgt: to lag tekst, lys på mørk bunn og mørk på den lyse volumfyllingen (klippet til volumet).
  return (
    <View
      ref={ref}
      onLayout={(e) => { setW(e.nativeEvent.layout.width); ref.current?.measure((_x, _y, _w, _h, px) => { left.current = px; }); }}
      onStartShouldSetResponder={e => {
        start.current = { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY };
        return false;
      }}
      onMoveShouldSetResponder={e => {
        const dx = Math.abs(e.nativeEvent.pageX - start.current.x);
        return dx > 5 && dx > Math.abs(e.nativeEvent.pageY - start.current.y);
      }}
      onResponderTerminate={() => setDrag(null)}
      onResponderTerminationRequest={() => false}
      onResponderGrant={(e) => ref.current?.measure((_x, _y, _w, _h, px) => { left.current = px; const x = at(e); setDrag(x); onVolume(x); })}
      onResponderMove={(e) => { const x = at(e); setDrag(x); onVolume(x); }}
      onResponderRelease={() => setDrag(null)}
      style={[s.row, s.rowSel]}
      accessibilityRole="adjustable"
      accessibilityLabel={`${title}, volum ${Math.round(v * 100)} prosent`}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => onVolume(Math.max(0, Math.min(1, v + (e.nativeEvent.actionName === 'increment' ? 0.1 : -0.1))))}
    >
      {content(colors.text, `rgba(${colors.blekk},0.6)`)}
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { width: `${v * 100}%`, overflow: 'hidden', backgroundColor: `rgba(${colors.blekk},0.86)` }]}>
        <View style={{ width: w, height: '100%' }}>{content(colors.bg, colors.surface + '99')}</View>
      </View>
    </View>
  );
}

function Waveform({ playing }: { playing: boolean }) {
  const colors = useFarger();
  const t = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!playing) { t.stopAnimation(); t.setValue(0); return; }
    const loop = Animated.loop(Animated.timing(t, { toValue: 1, duration: 900, easing: Easing.linear, useNativeDriver: Platform.OS !== 'web' }));
    loop.start();
    return () => loop.stop();
  }, [playing, t]);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3, height: 26 }}>
      {[0.2, 0.6, 0.35, 0.8, 0.5].map((d, i) => (
        <Animated.View
          key={i}
          style={{
            width: 2.5, height: 22, borderRadius: 2, backgroundColor: `rgba(${colors.blekk},0.55)`,
            transform: [{ scaleY: playing ? t.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0.3 + d * 0.3, 1 - d * 0.4, 0.3 + d * 0.3] }) : 0.35 }],
          }}
        />
      ))}
    </View>
  );
}

function tilbakeFraCast() {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}

export default function Cast() {
  const s = useStil();
  const colors = useFarger();
  const { width, height } = useWindowDimensions();
  const out = usePlayerValue((st) => st.output);
  const connecting = usePlayerValue((st) => Boolean(st.connecting));
  const error = usePlayerValue((st) => st.connectError ?? null);
  const lydFeil = usePlayerValue((st) => st.outputFeil ?? null);
  const volume = usePlayerValue((st) => st.volume);
  const playing = usePlayerValue(st => st.playing);
  const safe = useSafeAreaInsets();
  const rolig = useReduceMotion();
  const pop = useRef(new Animated.Value(0)).current;
  const lukker = useRef(false);
  useEffect(() => {
    if (lukker.current) return;
    const inn = Animated.timing(pop, { toValue: 1, duration: rolig ? 100 : 210,
      easing: Easing.out(Easing.cubic), useNativeDriver: NATIVE });
    inn.start();
    return () => inn.stop();
  }, [pop, rolig]);

  // Ett felles forløp. Behold spilleren under et gjennomsiktig lag helt til siste bilde.
  const lukk = useCallback((etter?: () => void) => {
    if (lukker.current) return;
    lukker.current = true;
    Animated.timing(pop, { toValue: 0, duration: rolig ? 90 : 160,
      easing: Easing.inOut(Easing.quad), useNativeDriver: NATIVE }).start(({ finished }) => {
      if (!finished) { lukker.current = false; return; }
      tilbakeFraCast();
      etter?.();
    });
  }, [pop, rolig]);
  const lukkCast = useCallback(() => lukk(), [lukk]);
  useFocusEffect(useCallback(() => {
    if (Platform.OS !== 'android') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { lukkCast(); return true; });
    return () => sub.remove();
  }, [lukkCast]));

  const dragY = useRef(new Animated.Value(0)).current;
  // På iPhone kan arket fortsatt dras mellom 70 % og full høyde.
  const utvidet = useRef(false);
  const utvidelse = useRef(new Animated.Value(0)).current;
  const liten = Math.min(height * 0.7, height - safe.top);
  const ekstra = Math.max(0, height - safe.top - liten);
  const dra = useMemo(() => {
    const tilbake = () => {
      if (iphone) Animated.timing(utvidelse, { toValue: utvidet.current ? 1 : 0,
        duration: rolig ? 0 : 180, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
      Animated.spring(dragY, { toValue: 0, useNativeDriver: NATIVE, overshootClamping: true }).start();
    };
    return PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => (iphone ? Math.abs(g.dy) : g.dy) > Math.max(7, Math.abs(g.dx)),
      onPanResponderMove: (_, g) => {
        const dy = g.dy - (utvidet.current ? ekstra : 0);
        if (iphone && ekstra) utvidelse.setValue(Math.min(1, Math.max(0, -dy / ekstra)));
        dragY.setValue(Math.max(0, dy));
      },
      onPanResponderRelease: (_, g) => {
        const dy = g.dy - (utvidet.current ? ekstra : 0);
        if (dy > 64 || (dy > 18 && g.vy > 0.75)) { lukkCast(); return; }
        if (iphone && Math.abs(g.dy) > 30) utvidet.current = g.dy < 0;
        tilbake();
      },
      onPanResponderTerminate: tilbake,
    });
  }, [dragY, ekstra, lukkCast, rolig, utvidelse]);
  const t = usePlayerValue((st) => st.queue[st.index]);
  const list = useQuery(() => api.outputs(), [], true, 'hoyttalere');
  // iPhone, iPad, Android og Mac-appen: let også på nettet du er på (som Cast og Spotify Connect), ikke bare hjemme.
  const lan = useQuery(() => finnPaNettet(), [], LAN_SOK);

  // Hold lista fersk mens menyen er åpen.
  useEffect(() => {
    const id = setInterval(() => { list.reload(); if (LAN_SOK) lan.reload(); }, 8000);
    const subscription = LAN_SOK ? AppState.addEventListener('change', state => {
      if (state === 'active') lan.reload();
    }) : undefined;
    return () => { clearInterval(id); subscription?.remove(); };
  }, [list.reload, lan.reload]);

  const sorter = (l: Output[]) => l.slice().sort((a, b) => Number(b.kind === 'skjold') - Number(a.kind === 'skjold') || a.name.localeCompare(b.name, 'nb'));
  // «På dette nettet» (appen fant dem selv) og «Hjemme» (serverens liste). Hjemme er det de samme, og da står de bare én gang.
  const direkte = useLyrionPaNettet(LAN_SOK, lan.data);
  const delt = delOpp(list.data?.outputs ?? [], direkte.liste);
  const outputs = sorter(delt.hjemme);
  // Flere Lyrion-servere: spillerne gruppert per server. DLNA-spillerne for seg.
  const servere = list.data?.servere ?? [];
  const grupper: { tittel: string | null; liste: Output[] }[] = servere.length
    ? [
      ...servere.map((sv) => ({ tittel: `LYRION · ${sv.navn.toUpperCase()}`, liste: outputs.filter((o) => o.server?.id === sv.id) })),
      { tittel: 'ANDRE', liste: outputs.filter((o) => !o.server && o.kind !== 'dlna') },
      { tittel: 'DLNA', liste: outputs.filter((o) => o.kind === 'dlna') },
    ].filter((g) => g.liste.length)
    : [{ tittel: null, liste: outputs.filter((o) => o.kind !== 'dlna') }, { tittel: 'DLNA', liste: outputs.filter((o) => o.kind === 'dlna') }].filter((g) => g.liste.length);
  const [søker, setSøker] = useState(false);
  const søkPåNytt = async () => {
    setSøker(true);
    if (LAN_SOK) { lan.reload(); if (direkte.url) direkte.reload(); }
    try { await api.outputsSok(); } catch { /* lista viser det som finnes */ }
    finally { setSøker(false); list.reload(); }
  };
  const lokale = sorter(delt.lokale);
  // DLNA-spillerne på dette nettet for seg (som DLNA-gruppen under «Hjemme»).
  const lokaleLyrion = lokale.filter((o) => o.kind !== 'dlna');
  const lokaleDlna = lokale.filter((o) => o.kind === 'dlna');
  const leter = (list.loading && !list.data) || (LAN_SOK && lan.loading && !lan.data);
  const admin = api.isAdmin;
  const row = (o: Output) => {
    const on = out?.id === o.id;
    return (
      <DeviceRow
        key={o.id}
        icon={ikonFor(o)}
        title={o.name}
        detail={on && connecting ? 'Kobler til …' : [what(o), o.room && o.room !== o.name ? o.room : null, o.merke ?? null, o.funnet ?? null, o.tilgjengelig === false ? 'utilgjengelig' : !o.connected ? 'frakoblet' : o.playing && !on ? 'spiller noe annet' : null].filter(Boolean).join(' · ')}
        selected={on && !connecting}
        busy={on && connecting}
        dim={!o.connected}
        volume={volume}
        onPress={() => (on ? void player.cancelOutput() : pick(o))}
        onVolume={setVol}
      />
    );
  };
  const pick = (o: Output | null) => void player.setOutput(o);
  const setVol = (v: number) => player.setVolume(v);
  // Som AirPlay: på telefonen nederst (over hjem-streken), ellers midt på.
  const phone = Platform.OS !== 'web' && !isPad && width < 600;
  const cardW = phone ? Math.min(380, width - 48) : Math.min(440, width - 32);

  const topp = (
    <View collapsable={false} {...dra.panHandlers} style={iphone ? { paddingTop: 10, paddingHorizontal: 16 } : undefined}>
      <View style={s.grep} />
      <View style={s.head}>
        <Cover coverId={t?.coverId} seed={t?.albumId ?? t?.id ?? 'skjold'} size={height < 450 ? 40 : 58} rounded={12} />
        <View style={{ flex: 1, minWidth: 0 }}>
          {t ? <Marquee weight="bold" size={17}>{t.title}</Marquee> : <T weight="bold" size={17}>Skjold Cast</T>}
          <T size={15} color={`rgba(${colors.blekk},0.6)`} numberOfLines={1}>{t ? t.artist : 'Velg hvor musikken skal spilles'}</T>
        </View>
        {cardW >= 330 && <Waveform playing={playing && !connecting} />}
        <Pressable onPress={lukkCast} accessibilityRole="button" accessibilityLabel="Lukk Cast" style={s.lukk}>
          <Icon name="close" size={19} color="#fff" />
        </Pressable>
      </View>
    </View>
  );
  const kobleFra = out ? (
    <Pressable onPress={() => void player.cancelOutput()} style={({ pressed }) => [s.row, s.rowIdle, { marginTop: 10, alignItems: 'center' }, pressed && { transform: [{ scale: 0.98 }] }]} accessibilityRole="button">
      <T weight="bold" size={17}>{connecting ? 'Avbryt' : 'Koble fra'}</T>
    </Pressable>
  ) : null;
  const liste = (
    <ScrollView style={iphone ? { flex: 1 } : { flexGrow: 0, flexShrink: 1 }}
      contentInsetAdjustmentBehavior="never"
      contentContainerStyle={{ gap: 8, paddingBottom: iphone ? Math.max(safe.bottom, 16) : 4, paddingHorizontal: iphone ? 16 : 0 }} showsVerticalScrollIndicator>
      <DeviceRow icon={isPad ? 'devices' : 'phone'} title={thisDevice} selected={!out} volume={volume} onPress={() => pick(null)} onVolume={setVol} />
      {lokaleLyrion.length ? <T size={12} weight="semibold" color={`rgba(${colors.blekk},0.6)`} style={s.section}>PÅ DETTE NETTET</T> : null}
      {lokaleLyrion.map(row)}
      {lokaleDlna.length ? <T size={12} weight="semibold" color={`rgba(${colors.blekk},0.6)`} style={s.section}>PÅ DETTE NETTET · DLNA</T> : null}
      {lokaleDlna.map(row)}
      {lokale.length && outputs.length ? <T size={12} weight="semibold" color={`rgba(${colors.blekk},0.6)`} style={s.section}>HJEMME</T> : null}
      {grupper.map((g) => (
        <View key={g.tittel ?? 'hjemme'} style={{ gap: 10 }}>
          {g.tittel && (grupper.length > 1 || lokale.length) ? <T size={12} weight="semibold" color={`rgba(${colors.blekk},0.6)`} style={s.section}>{g.tittel}</T> : null}
          {g.liste.map(row)}
        </View>
      ))}
      {/* iPhone/iPad: AirPlay (HomePod, Apple TV, AirPlay-høyttalere) via systemets egen velger. */}
      {AIRPLAY_PICKER ? (
        <DeviceRow icon="airplay" title="AirPlay" detail="HomePod, Apple TV og AirPlay-høyttalere" selected={false} volume={volume} onPress={() => lukk(() => setTimeout(() => showAirPlayPicker(), 300))} onVolume={setVol} />
      ) : null}
      {/* Chromecast og Google-høyttalere (Googles egen Cast-dialog). */}
      {CHROMECAST ? (
        out && isChromecast(out.id) ? (
          <DeviceRow icon="cast" title={out.name} detail={connecting ? 'Kobler til …' : 'Chromecast'} selected={!connecting} busy={connecting} volume={volume} onPress={() => void player.cancelOutput()} onVolume={setVol} />
        ) : (
          <DeviceRow icon="cast" title="Chromecast" detail="Google Cast-enheter på nettet" selected={false} volume={volume} onPress={() => lukk(() => setTimeout(() => chromecast.showDialog(), 250))} onVolume={setVol} />
        )
      ) : null}
      {/* Søk på nytt: Skjold-finner, Skjold-enhetene, nettsøket (DLNA og Lyrion). */}
      <Pressable onPress={() => void søkPåNytt()} disabled={søker} style={({ pressed }) => [s.sok, pressed && { opacity: 0.7 }]} accessibilityRole="button" accessibilityLabel="Søk på nytt etter spillere">
        {søker ? <ActivityIndicator size="small" color={colors.textDim} /> : <Icon name="refresh" size={16} color={`rgba(${colors.blekk},0.75)`} />}
        <T size={13} weight="semibold" color={`rgba(${colors.blekk},0.75)`}>{søker ? 'Søker etter spillere …' : 'Søk på nytt'}</T>
      </Pressable>
      {leter ? (
        <View style={s.leter} accessibilityLiveRegion="polite">
          <ActivityIndicator size="small" color={colors.textDim} />
          <T size={13} color={`rgba(${colors.blekk},0.6)`}>Leter …</T>
        </View>
      ) : null}
      {LAN_SOK && <LyrionPaNettet sok={direkte} />}
      {Platform.OS === 'ios' && LAN_SOK && !leter && !lokale.length && !outputs.some(o => o.connected) ? (
        <T size={13} color={`rgba(${colors.blekk},0.75)`}>På samme Wi-Fi? Gi Musikk tilgang til Lokalt nettverk i Innstillinger og velg «Søk på nytt».</T>
      ) : null}
      {list.data && !leter && !list.data.configured && !outputs.length && !lokale.length ? (
        admin ? (
          <Pressable onPress={() => lukk(() => go('/settings?pane=enheter'))} style={({ pressed }) => [s.row, s.rowIdle, pressed && { transform: [{ scale: 0.98 }] }]} accessibilityRole="button">
            <View style={s.rowInner}>
              <View style={{ width: 30, alignItems: 'center' }}><Icon name="settings" size={22} /></View>
              <View style={{ flex: 1 }}>
                <T weight="bold" size={17}>Finn Skjold-enheter og Lyrion</T>
                <T size={12} color={`rgba(${colors.blekk},0.6)`}>Skjold-enheter og Squeezebox spiller via Lyrion. Åpne innstillingene for utganger.</T>
              </View>
            </View>
          </Pressable>
        ) : (
          <View style={[s.row, s.rowIdle]}>
            <View style={s.rowInner}>
              <View style={{ width: 30, alignItems: 'center' }}><Icon name="speaker" size={22} /></View>
              <View style={{ flex: 1 }}>
                <T weight="bold" size={17}>Finn Skjold-enheter og Lyrion</T>
                <T size={12} color={`rgba(${colors.blekk},0.6)`}>Be administratoren koble til Lyrion.</T>
              </View>
            </View>
          </View>
        )
      ) : null}
      {/* Feilteksten fra serveren (f.eks. «Fant ingen Lyrion …» med råd om Docker), når det ikke finnes noe å vise. */}
      {list.data?.error && !lokale.length && !outputs.length ? <T size={12} color={`rgba(${colors.blekk},0.6)`} style={{ paddingHorizontal: 8 }}>{list.data.error}</T> : null}
      {Platform.OS === 'web' ? (
        <T size={12} color={`rgba(${colors.blekk},0.5)`} style={{ paddingHorizontal: 8 }}>
          {I_MAC_APPEN
            ? 'Mac-appen leter også på nettet Mac-en er på: Skjold-enheter, Lyrion og DLNA-spillere.'
            : 'Nettleseren viser bare det serveren finner. Mac-appen og appene for iPhone, iPad og Android finner også enhetene på nettet du er på.'}
        </T>
      ) : null}
      {error ? <T size={13} color="#FFB4A9" style={{ paddingHorizontal: 8, paddingTop: 2 }}>Fikk ikke startet: {error}</T> : null}
      {/* Enheten hoppet gjennom køen (fikk ikke hentet sangene): stoppet, med årsak og råd. */}
      {lydFeil ? (
        <View style={{ paddingHorizontal: 8, paddingTop: 4, gap: 2 }} accessibilityRole="alert">
          <T size={13} weight="bold" color="#FFB4A9">{lydFeil.melding}</T>
          <T size={12} color={`rgba(${colors.blekk},0.75)`}>{lydFeil.årsak}</T>
          <T size={12} color={`rgba(${colors.blekk},0.6)`}>{lydFeil.råd}</T>
          {lydFeil.prøvd?.length ? (
            <View style={{ gap: 1, paddingTop: 2 }}>
              <T size={11} weight="semibold" color={`rgba(${colors.blekk},0.6)`}>Prøvd:</T>
              {lydFeil.prøvd.map((p) => <T key={p} size={11} color={`rgba(${colors.blekk},0.55)`}>{p}</T>)}
            </View>
          ) : null}
          {lydFeil.innstilling && admin ? (
            <Pressable onPress={() => lukk(() => go('/settings?pane=enheter'))} style={({ pressed }) => [s.feilKnapp, pressed && { opacity: 0.7 }]} accessibilityRole="button">
              <T size={13} weight="bold">Åpne innstillingen</T>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      {iphone && kobleFra}
    </ScrollView>
  );

  const nederst = phone || iphone;
  return (
    <View style={[s.root, nederst && { justifyContent: 'flex-end', paddingBottom: iphone ? 0 : Math.max(safe.bottom, 14) }]}>
      <Animated.View style={[StyleSheet.absoluteFill, { opacity: pop, backgroundColor: 'rgba(0,0,0,0.42)' }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={lukkCast} accessibilityRole="button" accessibilityLabel="Lukk" />
      </Animated.View>
      <Animated.View accessibilityViewIsModal onAccessibilityEscape={lukkCast}
        style={{ opacity: pop, transform: [{ translateY: dragY }, { translateY: pop.interpolate({
          inputRange: [0, 1], outputRange: [rolig || !nederst ? 0 : 60, 0],
        }) }, { scale: pop.interpolate({ inputRange: [0, 1], outputRange: [rolig || iphone ? 1 : 0.96, 1] }) }] }}>
        {iphone ? (
          <Animated.View style={{ width, height: utvidelse.interpolate({ inputRange: [0, 1], outputRange: [liten, liten + ekstra] }),
            backgroundColor: colors.lys ? colors.surface : '#201e21', borderTopLeftRadius: 40, borderTopRightRadius: 40, overflow: 'hidden' }}>
            {topp}
            {liste}
          </Animated.View>
        ) : (
          <Glass radius={44} tint="rgba(120,118,128,0.4)" style={[s.card, { width: cardW, maxHeight: Math.min(height - safe.top - safe.bottom - 30, height * (phone ? 0.68 : 0.85)) }]}>
            {/* Frostet som AirPlay-kortet: det som ligger bak, blir kraftig uskarpt (ikke gjennomsiktig glass). */}
            <BlurView pointerEvents="none" intensity={70} tint={colors.lys ? 'light' : 'dark'} style={[StyleSheet.absoluteFill, { borderRadius: 44, overflow: 'hidden', backgroundColor: 'rgba(96,94,104,0.42)' }]} />
            {topp}
            {liste}
            {kobleFra}
          </Glass>
        )}
      </Animated.View>
    </View>
  );
}

const useStil = lagStil(colors => StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: 'transparent' },
  grep: { width: 36, height: 4, borderRadius: 2, alignSelf: 'center', backgroundColor: `rgba(${colors.blekk},0.42)`, marginBottom: 12 },
  lukk: { width: 44, height: 44, borderRadius: 22, backgroundColor: `rgba(${colors.blekk},0.13)`, alignItems: 'center', justifyContent: 'center' },
  card: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 16, borderWidth: StyleSheet.hairlineWidth, borderColor: `rgba(${colors.blekk},0.22)` },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 14, paddingHorizontal: 4 },
  row: { minHeight: 54, borderRadius: 33, overflow: 'hidden', justifyContent: 'center' },
  rowIdle: { backgroundColor: `rgba(${colors.blekk},0.1)` },
  feilKnapp: { alignSelf: 'flex-start', marginTop: 6, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, backgroundColor: `rgba(${colors.blekk},0.16)` },
  rowSel: { backgroundColor: `rgba(${colors.blekk},0.42)` },
  rowInner: { flexDirection: 'row', alignItems: 'center', gap: 11, paddingHorizontal: 16, paddingVertical: 6, minHeight: 54 },
  section: { paddingHorizontal: 8, paddingTop: 6, letterSpacing: 0.6 },
  sok: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, alignSelf: 'center', paddingHorizontal: 16, paddingVertical: 9, borderRadius: 999, backgroundColor: `rgba(${colors.blekk},0.08)` },
  leter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 10 },
}));

import { useEffect, useRef, useState } from 'react';
import { Modal, Platform, ScrollView, Share, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Image } from 'expo-image';
import Svg, { Circle } from 'react-native-svg';
import { api } from '../api';
import { getItem, setItem } from '../storage';
import { useReduceMotion } from '../motion';
import { toast } from '../toast';
import type { PodcastRecap } from '../types';
import { Cover, T } from './ui';
import { Pressable } from './Trykk';
import { Icon } from './Icon';
import { Glass } from './Glass';

const months = 'januar februar mars april mai juni juli august september oktober november desember'.split(' ');
const episodes = (n: number) => n + (n === 1 ? ' episode' : ' episoder');
const shows = (n: number) => n + (n === 1 ? ' podkast' : ' podkaster');
const time = (sec: number) => {
  const m = Math.round(sec / 60);
  return m < 1 ? 'Under ett minutt' : m.toLocaleString('nb-NO') + (m === 1 ? ' minutt' : ' minutter');
};

function Backdrop({ image, flip = false }: { image?: string | null; flip?: boolean }) {
  const uri = image && api.coverUrl(image, 600);
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <LinearGradient colors={['#9238db', '#5022ce', '#351486', '#912fbe']} style={StyleSheet.absoluteFill} />
      {uri ? (
        <>
          <Image source={{ uri }} blurRadius={60} style={StyleSheet.absoluteFill} />
          <LinearGradient colors={['#11101a85', '#100c1bda']} style={StyleSheet.absoluteFill} />
        </>
      ) : (
        <Svg width="100%" height="100%" viewBox="0 0 400 720" preserveAspectRatio="xMidYMid slice">
          {Array.from({ length: 42 }, (_, i) => (
            <Circle key={i} cx={flip ? 106 : 296} cy={flip ? 110 : 608} r={32 + i * 10}
              stroke={i % 12 < 6 ? '#fac2ff' : '#b6a2ff'} strokeOpacity={0.12 + 0.18 * Math.sin(i / 4) ** 2}
              strokeWidth={i % 12 < 6 ? 6 : 3} strokeDasharray="1 4" fill="none" />
          ))}
        </Svg>
      )}
    </View>
  );
}

export function usePodcastYear(data?: PodcastRecap | null) {
  const server = encodeURIComponent(api.externalUrl || api.localUrl || api.serverUrl).replace(/[^a-zA-Z0-9._-]/g, '_');
  const key = data && api.user ? ['podkastaar', server, api.user.id, data.year].join('.') : '';
  const [saved, save] = useState({ key: '', hidden: false });
  useEffect(() => {
    if (!key) return;
    let active = true;
    getItem(key).catch(() => null).then(v => { if (active) save({ key, hidden: v === '1' }); });
    return () => { active = false; };
  }, [key]);
  const now = new Date();
  const month = now.getUTCMonth();
  if (!key || saved.key !== key || !data?.top.length || (month !== 11 && month !== 0)
    || data.year !== now.getUTCFullYear() - (month === 0 ? 1 : 0)) return null;
  const hide = () => {
    save({ key, hidden: true });
    void setItem(key, '1').catch(() => {});
  };
  return { bottom: saved.hidden, element: <PodcastYear key={key} data={data} hidden={saved.hidden} hide={hide} /> };
}

function PodcastYear({ data, hidden, hide }: { data: PodcastRecap; hidden: boolean; hide: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <View style={{ marginHorizontal: 16, marginTop: 24 }}>
      {hidden ? (
        <Pressable accessibilityRole="button" onPress={() => setOpen(true)} style={s.shortcut}>
          <Icon name="mic" size={18} color="#D6BFFF" />
          <T weight="semibold" color="#D6BFFF">Podkaståret {data.year}</T>
          <Icon name="chevronRight" size={16} color="#D6BFFF" />
        </Pressable>
      ) : (
        <View style={s.banner}>
          <Backdrop />
          <View style={s.line}>
            <T size={24} weight="extrabold" style={{ flex: 1 }}>Podkaståret {data.year}</T>
            <Pressable accessibilityLabel="Skjul årskortet" accessibilityRole="button" hitSlop={7} style={s.hide}
              onPress={hide}>
              <Icon name="close" size={19} strokeWidth={3} />
            </Pressable>
          </View>
          <T weight="medium">Hvilke podkaster hørte du mest på?</T>
          <Pressable accessibilityRole="button" style={s.button} onPress={() => setOpen(true)}>
            <T weight="bold">Se podkaståret ditt</T>
          </Pressable>
        </View>
      )}
      {open && <Story data={data} close={() => setOpen(false)} />}
    </View>
  );
}

function Story({ data: d, close }: { data: PodcastRecap; close: () => void }) {
  const safe = useSafeAreaInsets();
  const calm = useReduceMotion();
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const cards = useRef<(React.ComponentRef<typeof View> | null)[]>([]);
  const [page, setPage] = useState(0);
  const [busy, setBusy] = useState(false);
  const [{ width, height }, size] = useState({ width: 0, height: 0 });
  const best = d.top[0];
  const pages = ['start', 'time', ...(d.finishedDays ? ['days'] : []), 'best', 'list',
    ...(d.categories.length ? ['genres'] : []), 'summary'];
  const title = 'Podkaståret ' + d.year;
  const summary = [title, 'Anslått lyttetid: ' + time(d.seconds), episodes(d.episodes) + ' fra ' + shows(d.showCount),
    ...d.top.map((show, i) => (i + 1) + '. ' + show.title + ' · ' + episodes(show.episodes)),
    ...d.categories.map(c => c.name + ' · ' + shows(c.count))].join('\n');
  const share = async (all = false) => {
    if (busy) return;
    setBusy(true);
    try {
      const card = cards.current[page];
      if (!all && card && Platform.OS !== 'web') {
        const sharing = await import('expo-sharing');
        if (await sharing.isAvailableAsync()) {
          const { captureRef } = await import('react-native-view-shot');
          const uri = await captureRef(card, { format: 'png', result: 'tmpfile' });
          await sharing.shareAsync(uri, { mimeType: 'image/png', dialogTitle: title });
          return;
        }
      }
      await Share.share({ message: summary });
    } catch { toast('Kunne ikke dele podkaståret. Prøv igjen.'); }
    finally { setBusy(false); }
  };
  const unit = Math.min(width, height * 0.63, 490);
  const compact = height - safe.top - safe.bottom < 490;
  const big = Math.max(20, Math.floor(unit * 0.092));
  const cover = Math.max(28, Math.floor(unit * 0.16));
  const last = page === pages.length - 1;
  return (
    <Modal visible animationType={calm ? 'none' : 'slide'} onRequestClose={close} presentationStyle="fullScreen">
      <View style={{ flex: 1, backgroundColor: '#24104A' }} onLayout={e => size(e.nativeEvent.layout)}>
        {!!height && <ScrollView key={height + '-' + width} ref={scroll} pagingEnabled showsVerticalScrollIndicator={false}
          onLayout={() => scroll.current?.scrollTo({ y: page * height, animated: false })} bounces={false} scrollEventThrottle={32}
          onScroll={e => setPage(Math.max(0, Math.min(pages.length - 1, Math.round(e.nativeEvent.contentOffset.y / height))))}>
          {pages.map((kind, i) => (
            <View key={kind} collapsable={false} ref={v => { cards.current[i] = v; }}
              style={{ height, width, paddingTop: safe.top + (compact ? 50 : 64), paddingBottom: safe.bottom + (compact ? 50 : 60), overflow: 'hidden' }}>
              <Backdrop image={kind === 'best' ? best.image : null} flip={i % 2 === 1} />
              <View style={[s.body, { gap: compact ? 5 : 16, paddingHorizontal: Math.min(36, width * 0.08) }]}>
                <T size={14} weight="bold" color="#EEE3FF">SKJOLD  /  PODKASTÅRET {d.year}</T>
                {kind === 'start' && <>
                  <T size={big} weight="extrabold">Du lyttet til {shows(d.showCount)} i {d.year}.</T>
                  <View style={[s.grid, { width: unit * 0.74 + 6 }]}>
                    {d.top.map((show, n) => <Cover key={n} coverId={show.image} seed={show.title} size={unit * (compact ? 0.25 : 0.37)} rounded={10} />)}
                  </View>
                </>}
                {kind === 'time' && <>
                  <T size={big * 1.36} weight="extrabold">{time(d.seconds)}</T>
                  <T size={big * 0.72} weight="bold">Så mye podkast hørte du på, fordelt på {episodes(d.episodes)}.</T>
                  <T size={14}>Anslag basert på lagret fremdrift. Hver episode teller én gang, i året den sist ble oppdatert.</T>
                </>}
                {kind === 'days' && <>
                  <T weight="extrabold" size={big * 1.45}>{d.finishedDays} {d.finishedDays === 1 ? 'dag' : 'dager'}</T>
                  <T size={big * 0.74} weight="bold">Så mange dager registrerte Skjold minst én ferdigspilt episode.</T>
                </>}
                {kind === 'best' && <>
                  <Cover coverId={best.image} seed={best.title} size={Math.min(unit * 0.68, height * (compact ? 0.2 : 0.32))} rounded={18} />
                  <T size={big * 0.8} weight="extrabold" numberOfLines={2} adjustsFontSizeToFit>{best.title}</T>
                  <T size={big * 0.53} weight="semibold">{episodes(best.episodes)} og omtrent {time(best.seconds).toLowerCase()}. Du hørte mest i {months[best.peakMonth - 1]}.</T>
                </>}
                {kind === 'list' && <>
                  <T size={big * 0.79} weight="extrabold">Mest lyttet til</T>
                  {d.top.map((show, n) => (
                    <View key={n} style={s.line}>
                      <T weight="bold" size={23}>{n + 1}</T>
                      <Cover coverId={show.image} seed={show.title} size={cover} rounded={9} />
                      <View style={{ flex: 1 }}>
                        <T weight="bold" size={Math.max(14, big * 0.51)} numberOfLines={2}>{show.title}</T>
                        <T size={14} color="#EEE3FF">{episodes(show.episodes)}</T>
                      </View>
                    </View>
                  ))}
                </>}
                {kind === 'genres' && <>
                  <T size={big * 0.78} weight="extrabold">Dine toppkategorier</T>
                  {d.categories.map(c => <View key={c.name}>
                    <T size={big * 0.7} weight="bold" numberOfLines={2}>{c.name}</T>
                    <T size={16}>{shows(c.count)}</T>
                  </View>)}
                </>}
                {kind === 'summary' && <>
                  <T size={big} weight="extrabold">{time(d.seconds)} fordelt på {shows(d.showCount)}.</T>
                  <T size={big * 0.65} weight="semibold" numberOfLines={3}>På førsteplass kom {best.title}.</T>
                  <View style={s.line}>{d.top.map((show, n) => <Cover key={n} coverId={show.image} seed={show.title} size={cover} rounded={9} />)}</View>
                  <T size={13}>Anslått lyttetid i Skjold Musikk</T>
                </>}
              </View>
            </View>
          ))}
        </ScrollView>}
        <View style={[s.bar, { top: safe.top + 8 }]}>
          <Glass interactive radius={22}><Pressable style={s.round} accessibilityRole="button" accessibilityLabel="Lukk" onPress={close}><Icon name="close" size={26} /></Pressable></Glass>
          <T weight="bold" accessibilityLiveRegion="polite">{page + 1} av {pages.length}</T>
          <Glass interactive radius={22}><Pressable style={s.round} accessibilityRole="button" accessibilityLabel="Del" disabled={busy} onPress={() => share()}><Icon name="share" size={23} /></Pressable></Glass>
        </View>
        <View pointerEvents="none" style={s.dots}>
          {pages.map((k, i) => <View key={k} style={[s.dot, { opacity: i === page ? 1 : 0.32 }]} />)}
        </View>
        <View style={[s.bar, { bottom: safe.bottom + 6, justifyContent: 'center' }]}>
          {last ? <>
            {Platform.OS !== 'web' && <Pressable style={s.button} accessibilityRole="button" disabled={busy} onPress={() => share()}><T weight="bold">Del bilde</T></Pressable>}
            <Pressable style={s.button} accessibilityRole="button" disabled={busy} onPress={() => share(true)}><T weight="bold">Del sammendrag</T></Pressable>
          </> : <Pressable style={s.round} accessibilityRole="button" accessibilityLabel="Neste side" onPress={() => scroll.current?.scrollTo({ y: (page + 1) * height, animated: !calm })}><Icon name="chevronDown" size={32} /></Pressable>}
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  banner: { borderRadius: 24, padding: 18, gap: 9, overflow: 'hidden', backgroundColor: '#5125B3' },
  line: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  shortcut: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8 },
  hide: { backgroundColor: '#ffffff38', width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  button: { minHeight: 46, paddingHorizontal: 12, backgroundColor: '#ffffff36', borderRadius: 26, alignItems: 'center', justifyContent: 'center' },
  bar: { position: 'absolute', left: 14, right: 14, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'space-between' },
  body: { flex: 1, maxWidth: 560, width: '100%', alignSelf: 'center', justifyContent: 'center', gap: 16 },
  round: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  dots: { position: 'absolute', right: 10, top: '40%', gap: 9 },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: 'white' },
});

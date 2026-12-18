import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, ScrollView, View } from 'react-native';
import { Pressable } from './Trykk';
import { Image } from 'expo-image';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { sendTo, systemPreview } from '../actions';
import { api } from '../api';
import { KIND_LABEL, kindOf } from '../core/filetype';
import { formatBytes } from '../core/format';
import type { Entry } from '../core/types';
import { localUri } from '../offline';
import { colors, fonts, radius } from '../theme';
import { FileIcon } from './FileIcon';
import { Icon } from './Icon';
import { PdfView } from './PdfView';
import { Button, T } from './ui';

// Forhåndsvisning: bilde, video, lyd, PDF og tekst. Bruker den lokale kopien når filen er tilgjengelig offline.

function src(e: Entry) {
  const local = localUri(e);
  return local ? { uri: local } : api.inline({ id: e.id });
}

type Bla = (steg: -1 | 1) => void;

function ImagePreview({ e, bla }: { e: Entry; bla?: Bla }) {
  const start = useRef<{ x: number; y: number } | null>(null);
  const zoom = useRef(1);
  const img = <Image source={src(e)} placeholder={e.has_thumb ? api.thumb({ id: e.id }, 256) : undefined} style={{ width: '100%', height: '100%' }} contentFit="contain" transition={150} accessibilityLabel={e.name} />;
  return <View style={{ flex: 1 }}
    onTouchStart={({ nativeEvent: ev }) => {
      start.current = bla && ev.touches.length === 1 && zoom.current <= 1
        ? { x: ev.pageX, y: ev.pageY } : null;
    }}
    onTouchCancel={() => { start.current = null; }}
    onTouchEnd={({ nativeEvent: ev }) => {
      const fra = start.current;
      start.current = null;
      if (!fra || zoom.current > 1) return;
      const dx = ev.pageX - fra.x;
      if (Math.abs(dx) > Math.max(54, 1.5 * Math.abs(ev.pageY - fra.y))) bla?.(dx < 0 ? 1 : -1);
    }}>
    {Platform.OS === 'ios' ? <ScrollView style={{ flex: 1 }} contentContainerStyle={{ flex: 1 }}
      maximumZoomScale={5} minimumZoomScale={1} centerContent showsHorizontalScrollIndicator={false}
      showsVerticalScrollIndicator={false} onScroll={(ev) => { zoom.current = ev.nativeEvent.zoomScale ?? 1; }}>
      {img}
    </ScrollView> : img}
  </View>;
}

function VideoPreview({ e }: { e: Entry }) {
  const player = useVideoPlayer(src(e), (p) => { p.loop = false; });
  return <VideoView player={player} style={{ width: '100%', height: '100%' }} contentFit="contain" nativeControls allowsPictureInPicture />;
}

const time = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

function AudioPreview({ e }: { e: Entry }) {
  const player = useAudioPlayer(src(e));
  const st = useAudioPlayerStatus(player);
  const [w, setW] = useState(1);
  const f = st.duration ? st.currentTime / st.duration : 0;
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 28 }}>
      <View style={{ width: 168, height: 168, borderRadius: 32, backgroundColor: colors.card2, borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name="music" size={72} color={colors.accent} strokeWidth={1.4} />
      </View>
      <T weight="semibold" size={18} numberOfLines={2} style={{ textAlign: 'center' }}>{e.name}</T>
      <View style={{ width: '100%', maxWidth: 420, gap: 8 }}>
        <Pressable onLayout={(x) => setW(x.nativeEvent.layout.width)} onPress={(x) => st.duration && player.seekTo((x.nativeEvent.locationX / w) * st.duration)} style={{ height: 22, justifyContent: 'center' }} accessibilityRole="adjustable" accessibilityLabel="Posisjon">
          <View style={{ height: 4, borderRadius: 2, backgroundColor: colors.card3 }}>
            <View style={{ width: `${f * 100}%`, height: 4, borderRadius: 2, backgroundColor: colors.accent }} />
          </View>
        </Pressable>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <T size={12} mono color={colors.dim}>{time(st.currentTime)}</T>
          <T size={12} mono color={colors.dim}>{st.duration ? time(st.duration) : '–:––'}</T>
        </View>
      </View>
      <Pressable onPress={() => (st.playing ? player.pause() : (st.duration && st.currentTime >= st.duration - 0.2 ? (player.seekTo(0), player.play()) : player.play()))} style={{ width: 72, height: 72, borderRadius: 36, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }} accessibilityRole="button" accessibilityLabel={st.playing ? 'Pause' : 'Spill'}>
        <Icon name={st.playing ? 'pause' : 'play'} size={30} color={colors.bgDeep} fill={st.playing ? undefined : colors.bgDeep} strokeWidth={2.4} />
      </Pressable>
    </View>
  );
}

function TextPreview({ e }: { e: Entry }) {
  const [text, setText] = useState<string | null>(null);
  const [truncated, setTruncated] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    let alive = true;
    (async () => {
      const local = localUri(e);
      if (local && Platform.OS !== 'web') {
        const { File } = await import('expo-file-system');
        const t = await new File(local).text();
        return { text: t.slice(0, 512 * 1024), truncated: t.length > 512 * 1024 };
      }
      return api.client.text({ id: e.id });
    })()
      .then((r) => { if (alive) { setText(r.text); setTruncated(r.truncated); } })
      .catch((x: Error) => { if (alive) setError(x.message); });
    return () => { alive = false; };
  }, [e.id, e.etag]);
  if (error) return <T color={colors.danger} style={{ padding: 20 }}>{error}</T>;
  if (text === null) return <ActivityIndicator color={colors.accent} style={{ marginTop: 40 }} />;
  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 18 }}>
      <ScrollView horizontal={kindOf(e) === 'code'} showsHorizontalScrollIndicator={false}>
        <T selectable style={{ fontFamily: fonts.mono, fontSize: 13.5, lineHeight: 21, color: colors.text }}>{text || '(tom fil)'}</T>
      </ScrollView>
      {truncated ? <T size={12} color={colors.dim} style={{ marginTop: 16 }}>Viser de første 512 kB. Last ned filen for å se resten.</T> : null}
    </ScrollView>
  );
}

function NoPreview({ e }: { e: Entry }) {
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 24 }}>
      <View style={{ padding: 22, borderRadius: radius.xl, backgroundColor: colors.card }}><FileIcon entry={e} size={88} /></View>
      <T weight="semibold" size={17} style={{ textAlign: 'center' }} numberOfLines={2}>{e.name}</T>
      <T size={13} color={colors.dim}>{KIND_LABEL[kindOf(e)]} · {formatBytes(e.size)}</T>
      <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap', justifyContent: 'center' }}>
        {Platform.OS !== 'web' ? <Button title="Åpne" icon="open" variant="secondary" onPress={() => void systemPreview(e)} /> : null}
        <Button title={Platform.OS === 'web' ? 'Last ned' : 'Send til …'} icon={Platform.OS === 'web' ? 'download' : 'share'} onPress={() => void sendTo(e)} />
      </View>
    </View>
  );
}

export function Preview({ entry, bla }: { entry: Entry; bla?: Bla }) {
  const k = kindOf(entry);
  // key: bytt spiller når filen eller innholdet endres.
  const key = `${entry.id}:${entry.etag}`;
  if (k === 'image') return <ImagePreview key={key} e={entry} bla={bla} />;
  if (k === 'video') return <VideoPreview key={key} e={entry} />;
  if (k === 'audio') return <AudioPreview key={key} e={entry} />;
  if (k === 'pdf') return <PdfView key={key} entry={entry} local={localUri(entry)} />;
  if (k === 'text' || k === 'code') return <TextPreview key={key} e={entry} />;
  return <NoPreview e={entry} />;
}

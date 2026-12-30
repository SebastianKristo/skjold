import { memo, useEffect, useState } from 'react';
import { Linking, Text, View } from 'react-native';
import { useReduceMotion } from '../motion';
import { andel } from '../ordtid';
import { useFarger } from '../tema';
import type { Lyrics } from '../types';
import { T } from './ui';

type Linje = Lyrics['lines'][number];

// Spilleren gir posisjon hvert halve sekund. Bare aktiv linje tegnes mellom målingene.
export const Ordlinje = memo(function Ordlinje({ ord, pos, spiller, størrelse, høyde, kort, dempet = 0.28 }: {
  ord: NonNullable<Linje['words']>; pos: number | null; dempet?: number; spiller: boolean; størrelse: number; høyde: number; kort?: boolean;
}) {
  const colors = useFarger();
  const rolig = useReduceMotion();
  const [tid, settTid] = useState(pos ?? 0);
  useEffect(() => {
    if (pos === null) return;
    settTid(pos);
    if (!spiller) return;
    const start = Date.now();
    const timer = setInterval(() => {
      const delta = Date.now() - start;
      settTid(pos + Math.min(550, delta));
      if (delta >= 550) clearInterval(timer);
    }, rolig ? 100 : 33);
    return () => clearInterval(timer);
  }, [pos, spiller, rolig]);
  const ms = pos === null ? 0 : spiller && Math.abs(tid - pos) < 550 ? Math.max(pos, tid) : pos;
  return (
    <View accessible accessibilityLabel={ord.map(o => o.text).join('')}
      style={{ flexDirection: 'row', flexWrap: 'wrap', marginVertical: kort ? 2 : 10 }}>
      {ord.map((o, i) => {
        const fylt = pos === null ? 0 : rolig ? Number(ms >= o.startMs) : andel(o, ms);
        const stil = { lineHeight: høyde, letterSpacing: kort ? 0 : -0.8 };
        return (
          <View key={i} style={{ maxWidth: '100%' }}>
            <T weight="extrabold" size={størrelse} style={stil} color={fylt === 1 ? colors.text : pos === null ? `rgba(${colors.blekk},${dempet})` : `rgba(${colors.blekk},0.45)`}>{o.text}</T>
            {fylt > 0 && fylt < 1 ? (
              <View aria-hidden style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${fylt * 100}%`, overflow: 'hidden' }}>
                <T weight="extrabold" size={størrelse} style={{ ...stil, width: 4000 }} color={colors.text}>{o.text}</T>
              </View>
            ) : null}
          </View>
        );
      })}
    </View>
  );
});

export function Tekstkilde({ lyrics, kort }: { lyrics?: Lyrics | null; kort?: boolean }) {
  const colors = useFarger();
  const u = lyrics?.unison;
  if (!u && lyrics?.provider !== 'lrclib') return null;
  const base = 'https://unison.betterlyrics.org/';
  return (
    <T size={kort ? 11 : 13} color={`rgba(${colors.blekk},${u ? 0.78 : 0.45})`} style={{ marginTop: kort ? 12 : 18 }}>
      {u ? <>
        <Text accessibilityRole="link" onPress={() => void Linking.openURL(base + 'song/' + encodeURIComponent(u.videoId))}>Tekst fra Unison</Text>
        {' · '}
        <Text accessibilityRole="link" onPress={() => void Linking.openURL(base + 'curator/' + encodeURIComponent(u.keyId))}>{u.displayName}</Text>
      </> : 'Tekst fra LRCLIB'}
    </T>
  );
}

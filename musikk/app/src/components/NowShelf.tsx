import { StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Pressable } from './Trykk';
import { go } from '../nav';
import { player } from '../player';
import { colors } from '../theme';
import type { NowList, NowResponse } from '../types';
import { Icon, type IconName } from './Icon';
import { Shelf } from './HomeShelves';
import { Cover, T } from './ui';

// «Akkurat nå» på Hjem: lister etter været og tiden på døgnet («Regnværsmorgen», «Rolig kveld»,
// «Fredagskveld»), med forklaringen under («Regn og 6° – rolige sanger»). Lagd på nytt hver time.

/** Farger og ikon per liste: kaldt og blått i regnvær, gull i sol, rosa og fiolett på festkveld. */
export function nowLook(id: string): { colors: [string, string]; icon: IconName } {
  if (id.startsWith('regn')) return { colors: ['#2F4C8F', '#171327'], icon: 'rain' };
  if (id === 'sno') return { colors: ['#6F86A8', '#171327'], icon: 'snow' };
  if (id === 'torden') return { colors: ['#4B3A78', '#0E0B14'], icon: 'rain' };
  if (id === 'take' || id.startsWith('graa')) return { colors: ['#4A4558', '#171327'], icon: 'cloud' };
  if (id.startsWith('sol') || id === 'sommer') return { colors: [colors.gold, '#B3471F'], icon: 'sun' };
  if (id === 'gyllenkveld') return { colors: ['#D9822B', '#4A1F3D'], icon: 'sun' };
  if (id === 'fredagskveld') return { colors: [colors.pink, colors.violet], icon: 'sparkle' };
  if (id === 'helgemorgen' || id === 'roligmorgen') return { colors: ['#C9794F', '#3B2340'], icon: 'sun' };
  if (id === 'fokus' || id === 'ettermiddag') return { colors: [colors.teal, '#1F3B57'], icon: 'headphones' };
  return { colors: ['#3B3290', '#120E1D'], icon: 'moon' };
}

export function NowShelf({ data, wide, size }: { data: NowResponse | null | undefined; wide: boolean; size: number }) {
  if (!data?.lister.length) return null;
  const kicker = data.vaer ? `${data.vaer.tekst}${data.sted ? ` i ${data.sted}` : ''}` : 'Etter tiden på døgnet';
  return (
    <Shelf wide={wide} kicker={kicker} title="Akkurat nå">
      {data.lister.map((l) => <NowCard key={l.id} list={l} width={Math.round(size * 1.6)} />)}
    </Shelf>
  );
}

function NowCard({ list, width }: { list: NowList; width: number }) {
  const look = nowLook(list.id);
  const covers = list.tracks.filter((t) => t.coverId).slice(0, 3);
  return (
    <Pressable
      onPress={() => go(`/naa/${encodeURIComponent(list.id)}`)}
      style={({ pressed }) => [{ width }, pressed && { transform: [{ scale: 0.97 }] }]}
      accessibilityRole="button"
      accessibilityLabel={`${list.tittel}. ${list.forklaring}`}
    >
      <LinearGradient colors={look.colors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[s.card, { height: Math.round(width * 0.62) }]}>
        <View style={s.top}>
          <Icon name={look.icon} size={22} color="#fff" />
          <View style={s.covers}>
            {covers.map((t, i) => (
              <View key={t.id} style={[s.cover, { marginLeft: i ? -14 : 0, zIndex: 3 - i }]}>
                <Cover coverId={t.coverId} seed={t.albumId ?? t.id} size={40} rounded={6} />
              </View>
            ))}
          </View>
        </View>
        <View style={{ flex: 1 }} />
        <T weight="extrabold" size={19} numberOfLines={1} color="#fff" style={{ letterSpacing: -0.4 }}>{list.tittel}</T>
        <View style={s.bottom}>
          <T size={12} numberOfLines={2} color="rgba(255,255,255,0.82)" style={{ flex: 1 }}>{list.forklaring}</T>
          <Pressable onPress={() => player.playList(list.tracks, 0, { context: `naa:${list.id}` })} hitSlop={8} style={s.play} accessibilityRole="button" accessibilityLabel={`Spill ${list.tittel}`}>
            <Icon name="play" size={18} color={colors.bgDeep} />
          </Pressable>
        </View>
      </LinearGradient>
    </Pressable>
  );
}

const s = StyleSheet.create({
  card: { borderRadius: 14, padding: 14, overflow: 'hidden' },
  top: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' },
  covers: { flexDirection: 'row' },
  cover: { borderRadius: 7, borderWidth: 1, borderColor: 'rgba(0,0,0,0.35)', overflow: 'hidden' },
  bottom: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 4 },
  play: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
});

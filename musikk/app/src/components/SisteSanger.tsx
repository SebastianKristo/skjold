import { sisteSanger } from '../sisteSanger';
import type { ArtistDiscography, Track } from '../types';
import { player } from '../player';
import { DiscSongRow } from './Download';
import { TrackRow } from './media';
import { T } from './ui';

export function SisteSanger({ artist, spor = [], katalog }: {
  artist: string; spor?: Track[]; katalog?: ArtistDiscography | null;
}) {
  const liste = sisteSanger(artist, spor, katalog);
  if (!liste.length) return null;
  const kø = liste.flatMap(s => s.track ? [s.track] : []);
  return <>
    <T weight="extrabold" size={24} style={{ letterSpacing: -0.6, paddingHorizontal: 20, paddingTop: 30, paddingBottom: 10 }}>Siste sanger</T>
    {liste.map(s => s.track ? (
      <TrackRow key={s.track.id} track={s.track} utgivelsesår={s.year} onPress={() => player.playList(kø, kø.indexOf(s.track!))} />
    ) : s.item ? (
      <DiscSongRow key={s.item.url} item={s.item} subtitle={String(s.year)} />
    ) : null)}
  </>;
}

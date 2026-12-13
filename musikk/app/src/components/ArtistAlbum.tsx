import { Text, type GestureResponderEvent } from 'react-native';
import { artistPath } from '../podcast';
import type { Track } from '../types';
import { T } from './ui';

// «Artist • Album» under sangtittelen: artisten og albumet er hver sin lenke.
// Før var hele linja én knapp som alltid gikk til artisten, også når man trykket på albumet.
// stopPropagation hindrer at trykket også går til flaten rundt (for eksempel spillerlinja, som åpner fullskjerm).
export function ArtistAlbum({ t, sep, size, color, naviger }: {
  t: Track; sep: string; size: number; color: string; naviger: (sti: string) => void;
}) {
  const artist = artistPath(t);
  const visAlbum = !t.podcast && !t.book && !!t.album;
  const album = visAlbum && t.albumId ? `/album/${encodeURIComponent(t.albumId)}` : null;
  const til = (sti: string) => (e: GestureResponderEvent) => { (e as unknown as { stopPropagation?: () => void })?.stopPropagation?.(); naviger(sti); };
  const hva = t.book ? 'boka' : t.podcast ? 'podkasten' : 'artisten';
  return (
    <T size={size} color={color} numberOfLines={1}>
      <Text onPress={artist ? til(artist) : undefined} accessibilityRole={artist ? 'link' : undefined} accessibilityLabel={artist ? `${t.artist}, gå til ${hva}` : undefined}>{t.artist}</Text>
      {visAlbum ? <>
        {sep}
        <Text onPress={album ? til(album) : undefined} accessibilityRole={album ? 'link' : undefined} accessibilityLabel={album ? `${t.album}, gå til albumet` : undefined}>{t.album}</Text>
      </> : null}
    </T>
  );
}

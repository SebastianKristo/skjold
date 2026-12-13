import { useState } from 'react';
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
      <Lenke onPress={artist ? til(artist) : undefined} etikett={artist ? `${t.artist}, gå til ${hva}` : undefined}>{t.artist}</Lenke>
      {visAlbum ? <>
        {sep}
        <Lenke onPress={album ? til(album) : undefined} etikett={album ? `${t.album}, gå til albumet` : undefined}>{t.album}</Lenke>
      </> : null}
    </T>
  );
}

/**
 * En lenke inni en tekstlinje: understreket når musepekeren er over (web og Mac) og mens den trykkes (telefon),
 * så du ser hva du trykker på.
 */
export function Lenke({ onPress, etikett, children }: { onPress?: (e: GestureResponderEvent) => void; etikett?: string; children: React.ReactNode }) {
  const [over, setOver] = useState(false);
  const [nede, setNede] = useState(false);
  if (!onPress) return <Text>{children}</Text>;
  const markert = over || nede;
  const peker = { onPointerEnter: () => setOver(true), onPointerLeave: () => setOver(false) } as object;
  return (
    <Text
      onPress={onPress}
      onPressIn={() => setNede(true)}
      onPressOut={() => setNede(false)}
      {...peker}
      accessibilityRole="link"
      accessibilityLabel={etikett}
      style={markert ? { textDecorationLine: 'underline', textDecorationColor: 'currentColor' } as object : undefined}
    >
      {children}
    </Text>
  );
}

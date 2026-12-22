import { Image } from 'expo-image';
import type { SourceKind } from '../types';

const logo = {
  navidrome: require('../../assets/kilder/navidrome.png'),
  jellyfin: require('../../assets/kilder/jellyfin.png'),
  plex: require('../../assets/kilder/plex.png'),
} satisfies Record<SourceKind, number>;

export function Kildelogo({ kind, size = 36 }: { kind: SourceKind; size?: number }) {
  return <Image accessible={false} source={logo[kind]} contentFit="contain"
    style={{ width: size, height: size, borderRadius: size / 4 }} />;
}

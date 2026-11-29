import { Image } from 'expo-image';
import { View } from 'react-native';
import { api } from '../api';
import { colors } from '../theme';
import type { User } from '../types';
import { SkjoldRing, ringInner } from './SkjoldRing';
import { T } from './ui';

/**
 * Profilbildet med Skjold-ringen rundt, eller initialene på gull bakgrunn når det ikke finnes noe bilde.
 * `size` er hele bredden, ringen medregnet. `ring={false}` gir bare bildet.
 */
export function Avatar({ user, size = 32, bg = colors.gold, fg = colors.bgDeep, ring = true }: { user: Pick<User, 'id' | 'avatar' | 'username' | 'displayName'> | null | undefined; size?: number; bg?: string; fg?: string; ring?: boolean }) {
  const url = api.avatarUrl(user);
  const initials = (user?.displayName || user?.username || '?').slice(0, 2).toUpperCase();
  const inner = ring ? ringInner(size) : size;
  const face = (
    <View style={{ width: inner, height: inner, borderRadius: inner / 2, backgroundColor: bg, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
      {url ? (
        <Image source={{ uri: url }} style={{ width: inner, height: inner }} contentFit="cover" transition={150} cachePolicy="disk" accessibilityIgnoresInvertColors />
      ) : (
        <T size={Math.round(inner * 0.38)} weight="bold" color={fg}>{initials}</T>
      )}
    </View>
  );
  return ring ? <SkjoldRing size={size}>{face}</SkjoldRing> : face;
}

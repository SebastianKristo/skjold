import { Image } from 'expo-image';
import { View } from 'react-native';
import { api } from '../api';
import { colors } from '../theme';
import type { User } from '../types';
import { T } from './ui';

/** Profilbildet, eller initialene på gull bakgrunn når det ikke finnes noe bilde. */
export function Avatar({ user, size = 32, bg = colors.gold, fg = colors.bgDeep }: { user: Pick<User, 'id' | 'avatar' | 'username' | 'displayName'> | null | undefined; size?: number; bg?: string; fg?: string }) {
  const url = api.avatarUrl(user);
  const initials = (user?.displayName || user?.username || '?').slice(0, 2).toUpperCase();
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: bg, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
      {url ? (
        <Image source={{ uri: url }} style={{ width: size, height: size }} contentFit="cover" transition={150} cachePolicy="disk" accessibilityIgnoresInvertColors />
      ) : (
        <T size={Math.round(size * 0.38)} weight="bold" color={fg}>{initials}</T>
      )}
    </View>
  );
}

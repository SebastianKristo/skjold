import { Image } from 'expo-image';
import { useSyncExternalStore } from 'react';
import { View } from 'react-native';
import { api } from '../api';
import { okt } from '../skjoldOs';
import { visRing } from '../skjoldRing';
import { colors } from '../theme';
import type { User } from '../types';
import { SkjoldRing, ringInner } from './SkjoldRing';
import { T } from './ui';

/** Skal `user` ha Skjold-ring nå? Følger innloggingen mens skjermen står åpen. */
export function useVisRing(user: Pick<User, 'id' | 'ring'> | null | undefined) {
  const meg = useSyncExternalStore((cb) => api.subscribe(cb), () => (api.loggedIn ? api.user : null));
  // Bak Skjold OS kan siden bli stående etter at økten er avvist (noe er ikke lagret). Da er ringen borte.
  const ute = useSyncExternalStore(okt.folg, okt.ute);
  return visRing(user, ute ? null : meg);
}

/**
 * Profilbildet (fra Skjold eller lastet opp her), eller initialene på gull bakgrunn når det ikke finnes noe bilde.
 * `size` er hele bredden, ringen medregnet. Skjold-ringen følger serveren og kan ikke slås på utenfra (skjoldRing.ts):
 * bare når økten er startet med «Logg inn med Skjold», og i lister bare rundt dem som har Skjold-konto.
 */
export function Avatar({ user, size = 32, bg = colors.gold, fg = colors.bgDeep }: { user: Pick<User, 'id' | 'avatar' | 'picture' | 'username' | 'displayName' | 'ring'> | null | undefined; size?: number; bg?: string; fg?: string }) {
  const ring = useVisRing(user);
  const url = api.avatarUrl(user);
  const initials = (user?.displayName || user?.username || '?').slice(0, 2).toUpperCase();
  const inner = ring ? ringInner(size) : size;
  const face = (
    <View style={{ width: inner, height: inner, borderRadius: inner / 2, backgroundColor: bg, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
      {url ? (
        <Image source={{ uri: url }} style={{ width: inner, height: inner }} contentFit="cover" transition={0} cachePolicy="memory-disk" accessibilityIgnoresInvertColors />
      ) : (
        <T size={Math.round(inner * 0.38)} weight="bold" color={fg}>{initials}</T>
      )}
    </View>
  );
  return ring ? <SkjoldRing size={size}>{face}</SkjoldRing> : face;
}

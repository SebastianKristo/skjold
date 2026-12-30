import { lagStil } from '../tema';
import { DEFAULT_LOGO } from '../logos';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { ProfilMeny } from './ProfilMeny';
import { Platform, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Pressable } from './Trykk';
import { router } from 'expo-router';
import { api } from '../api';
import { currentIcon } from '../appIcon';
import { YUBAL_ENABLED } from '../features';
import { go, NATIVE_TABS } from '../nav';
import { useNotificationCount } from '../notifications';
import { fonts } from '../theme';
import { AppvelgerKnapp } from './Appvelger';
import { Avatar } from './Avatar';
import { Icon } from './Icon';
import { Logo, T } from './ui';
import { AppMark as SkjoldMark } from './AppMark';
import { APP_NAME, BRAND_WORD } from '../brand';

// Toppen av Hjem, som i YT Music: logo og navn til venstre; varsler, Recap, eventuell appvelger og profilbilde til høyre.

export function Brand() {
  const s = useStil();
  const [icon, setIcon] = useState(DEFAULT_LOGO);
  useEffect(() => {
    currentIcon().then(setIcon);
  }, []);
  return (
    <View style={s.brand} accessibilityRole="header" accessibilityLabel={APP_NAME}>
      <SkjoldMark size={25} />
      <T weight="bold" size={23} style={{ letterSpacing: -0.6 }}>{BRAND_WORD}</T>
    </View>
  );
}

const hentApper = () => api.apps();
const SKRIFT = { regular: fonts.regular, medium: fonts.medium, semibold: fonts.semibold };

export function TopActions() {
  const { width } = useWindowDimensions();
  const smal = Platform.OS === 'web' && width < 360;
  const s = useStil();
  const user = useSyncExternalStore((cb) => api.subscribe(cb), () => api.user);
  const count = useNotificationCount();
  const [profil, visProfil] = useState(false);
  const year = new Date().getMonth() === 0 ? new Date().getFullYear() - 1 : new Date().getFullYear();
  return (
    <View style={[s.actions, smal && { gap: 10 }]}>
      {YUBAL_ENABLED ? (
        <Pressable onPress={() => go('/yubal')} hitSlop={6} style={s.btn} accessibilityRole="button" accessibilityLabel={count ? `Varsler, ${count} nye` : 'Varsler'}>
          <Icon name="bell" size={24} />
          {count ? (
            <View style={s.badge}>
              <T size={11} weight="bold" color="#fff">{count > 9 ? '9+' : count}</T>
            </View>
          ) : null}
        </Pressable>
      ) : null}
      <Pressable onPress={() => router.push(`/recap?year=${year}`)} hitSlop={6} style={s.btn} accessibilityRole="button" accessibilityLabel={`Recap ${year}`}>
        <Icon name="sparkle" size={24} />
      </Pressable>
      {Platform.OS === 'web' && (
        <AppvelgerKnapp hent={hentApper} skrift={SKRIFT} størrelse={34} />
      )}
      <Pressable onPress={() => (Platform.OS === 'android' || NATIVE_TABS) && user ? visProfil(true) : go('/settings')} hitSlop={6} accessibilityRole="button" accessibilityLabel="Konto og innstillinger">
        <Avatar user={user} size={38} ring />
      </Pressable>
      {profil && user && <ProfilMeny user={user} lukk={() => visProfil(false)} />}
    </View>
  );
}

const useStil = lagStil(colors => StyleSheet.create({
  brand: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingRight: 10 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  btn: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center' },
  badge: { position: 'absolute', top: -2, right: -6, minWidth: 20, height: 20, paddingHorizontal: 5, borderRadius: 10, backgroundColor: '#E5322D', alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: colors.bg },
}));

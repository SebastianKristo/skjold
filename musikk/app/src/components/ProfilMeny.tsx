import { lagStil, useFarger } from '../tema';
import { Fragment, useRef, useState } from 'react';
import { Modal, Platform, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '../api';
import { go } from '../nav';
import { formatBytes, lagringsplass, OFFLINE_SUPPORTED, useOffline } from '../offline';
import type { User } from '../types';
import { AppMark } from './AppMark';
import { Glass } from './Glass';
import { Avatar } from './Avatar';
import { Icon, type IconName } from './Icon';
import { Pressable } from './Trykk';
import { T } from './ui';

type Valg = [IconName, string, string];

export function ProfilMeny({ user, lukk }: { user: User; lukk: () => void }) {
  const s = useStil();
  const colors = useFarger();
  const ios = Platform.OS === 'ios';
  const [synlig, settSynlig] = useState(true);
  const mal = useRef<string | undefined>(undefined);
  const [detaljer, vis] = useState(false);
  const kant = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const bred = Math.min(width, height) >= 600;
  const bruk = useOffline().usage();
  const total = lagringsplass();
  const prosent = total > 0 && Number.isFinite(bruk.free) ? Math.max(0, Math.min(100, Math.round(100 * (1 - bruk.free / total)))) : null;
  const ferdig = () => {
    lukk();
    if (mal.current) go(mal.current);
  };
  const avslutt = () => ios ? settSynlig(false) : ferdig();
  const aapne = (sti: string) => () => { mal.current = sti; avslutt(); };
  const administrer = (
    <Pressable style={ios ? s.kontoknapp : [s.kort, s.rad]} accessibilityRole="button" onPress={aapne('/settings?pane=konto')}>
      <AppMark size={21} /><T weight="semibold" size={14}>Administrer konto</T>
    </Pressable>
  );
  const gruppe = (valg: Valg[]) => (
    <View style={s.kort}>
      {valg.map(([ikon, tekst, sti], i) => (
        <Fragment key={sti}>
          {i > 0 && <View style={s.skille} />}
          <Pressable style={s.rad} accessibilityRole="button" onPress={aapne(sti)}>
            <Icon name={ikon} color={colors.lys ? colors.textDim : '#c7c6cb'} size={22} />
            <T weight="semibold" size={14} style={{ flex: 1 }}>{tekst}</T>
          </Pressable>
        </Fragment>
      ))}
    </View>
  );
  const innstillinger: Valg[] = [['settings', 'Innstillinger for Skjold Musikk', '/settings']];
  if (user.role === 'admin') innstillinger.push(
    ['person', 'Brukeradministrasjon', '/users'],
    ['library', 'Mediekilder', '/settings?pane=kilder'],
    ['speaker', 'Skjold Cast og høyttalere', '/settings?pane=enheter'],
  );
  return (
    <Modal visible={synlig} transparent={!ios || bred} presentationStyle={ios && !bred ? 'pageSheet' : 'overFullScreen'}
      statusBarTranslucent={!ios} navigationBarTranslucent={!ios} animationType={bred ? 'fade' : 'slide'}
      onRequestClose={avslutt} onDismiss={ios ? ferdig : undefined}>
      <View style={{ flex: 1, backgroundColor: '#0008', alignItems: 'center', justifyContent: bred ? 'center' : 'flex-end',
        paddingTop: bred ? kant.top + 16 : 0, paddingBottom: bred ? kant.bottom + 16 : 0,
        paddingLeft: kant.left, paddingRight: kant.right }}>
        <Pressable style={StyleSheet.absoluteFill} onPress={avslutt} accessible={false} trykk={false} />
        <View style={[s.ark, bred ? { maxWidth: 424, maxHeight: '100%', borderRadius: 32 } : { flex: 1, paddingTop: ios ? 0 : kant.top }]}>
          {ios ? (
            <Glass interactive radius={22} style={{ alignSelf: 'flex-end', marginRight: 18, marginVertical: 7 }}>
              <Pressable accessibilityRole="button" onPress={avslutt} style={{ minHeight: 44, paddingHorizontal: 18, justifyContent: 'center' }}>
                <T weight="bold" size={15}>Ferdig</T>
              </Pressable>
            </Glass>
          ) : (
            <Pressable accessibilityLabel="Lukk profilmenyen" accessibilityRole="button" onPress={avslutt} style={s.lukk}>
              <Icon name="close" size={23} color={colors.lys ? colors.textDim : '#c7c6cb'} />
            </Pressable>
          )}
          <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={{ paddingHorizontal: 12, gap: 12, paddingBottom: 20 + (bred ? 0 : kant.bottom) }}>
            <View style={s.kort}>
              <Pressable accessibilityRole="button" accessibilityState={{ expanded: detaljer }} style={[s.rad, { paddingHorizontal: 12, paddingVertical: 12 }]} onPress={() => vis(!detaljer)}>
                <Avatar user={user} size={58} />
                <View style={{ flex: 1, gap: 3 }}>
                  <T weight="bold" size={18} numberOfLines={detaljer ? undefined : 1}>{user.displayName || user.username}</T>
                  <T size={14} numberOfLines={detaljer ? undefined : 1}>{api.lokal ? 'Uten server' : user.email || '@' + user.username}</T>
                </View>
                <View style={s.pil}><Icon name={detaljer ? 'chevronUp' : 'chevronDown'} size={18} /></View>
              </Pressable>
              {detaljer && <T color={colors.textDim} size={13} style={{ paddingHorizontal: 18, paddingBottom: 16 }} selectable>{api.lokal ? 'Alt ligger på denne telefonen.' : api.serverUrl}</T>}
              {ios && administrer}
            </View>
            {!ios && administrer}
            {OFFLINE_SUPPORTED && (
              <Pressable style={[s.kort, s.rad, { alignItems: 'flex-start' }]} accessibilityRole="button" onPress={aapne('/downloads')}>
                <Icon name="download" size={22} color={colors.accent} />
                <View style={{ flex: 1, gap: 6 }}>
                  <T weight="semibold" size={14}>{prosent == null ? 'Nedlastinger' : prosent + ' % av lagringsplassen på enheten brukt'}</T>
                  {prosent != null && <View style={{ height: 5, backgroundColor: colors.lys ? colors.line : '#414144', borderRadius: 4 }}>
                    <View style={{ height: 5, width: `${prosent}%`, backgroundColor: colors.accent, borderRadius: 4 }} />
                  </View>}
                  <T size={13} color={colors.textDim}>{bruk.count} spor lastet ned · {formatBytes(bruk.bytes)}</T>
                  {bruk.pending > 0 && <T size={13}>{bruk.pending} pågår</T>}
                  <T size={14} weight="semibold" color={colors.lys ? colors.accent : '#ffb4aa'} style={{ alignSelf: 'flex-end', marginTop: 8 }}>Vis nedlastinger</T>
                </View>
              </Pressable>
            )}
            {gruppe([['starOutline', 'Favoritter', '/favorites'], ['history', 'Lyttehistorikk', '/history']])}
            {gruppe(innstillinger)}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const useStil = lagStil(colors => StyleSheet.create({
  kontoknapp: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9,
    marginHorizontal: 12, marginBottom: 14, borderRadius: 24, minHeight: 44, backgroundColor: colors.lys ? colors.surface2 : '#353639' },
  ark: { width: '100%', backgroundColor: colors.lys ? colors.surface : '#292a2d', overflow: 'hidden' },
  lukk: { alignSelf: 'flex-end', height: 54, width: 62, justifyContent: 'center', alignItems: 'center' },
  kort: { backgroundColor: colors.lys ? colors.bgDeep : '#19191b', borderRadius: 28, overflow: 'hidden' },
  rad: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 13, paddingHorizontal: 16, paddingVertical: 14 },
  pil: { width: 30, height: 40, backgroundColor: colors.lys ? colors.surface2 : '#353639', borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  skille: { height: StyleSheet.hairlineWidth, backgroundColor: colors.lys ? colors.line : '#434346' },
}));

import { MenuBadge } from './MenuBadge';
import { useState, type ReactNode } from 'react';
import { Modal, Platform, ScrollView, StyleSheet, View, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { api } from '../api';
import { formatBytes } from '../core/format';
import { useQuery } from '../hooks';
import { reduserBevegelse } from '../bevegelse';
import { useUploads } from '../uploads';
import { colors, themed } from '../theme';
import { usedShare } from './Storage';
import { DriveMark } from './Brand';
import { Icon, type IconName } from './Icon';
import { MeAvatar } from './SkjoldRing';
import { Pressable } from './Trykk';
import { T } from './ui';

const flater = themed(() => ({
  kort: colors.card, bakgrunn: colors.bg, dempet: colors.dim,
  knapp: colors.card2, spor: colors.card3, lenke: colors.accentText,
}));

export function ProfilKnapp({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const [aapen, vis] = useState(false);
  return <>
    <Pressable accessibilityLabel="Konto og innstillinger" accessibilityRole="button" style={[style, {
        minWidth: Platform.OS === 'android' ? 48 : 44, minHeight: Platform.OS === 'android' ? 48 : 44,
        alignItems: 'center', justifyContent: 'center',
      }]}
      onPress={() => Platform.OS === 'web' ? router.navigate('/meg') : vis(true)}>
      {children}
    </Pressable>
    {aapen && <ProfilMeny lukk={() => vis(false)} />}
  </>;
}

export function ProfilMeny({ lukk }: { lukk: () => void }) {
  const s = S();
  const { kort, bakgrunn, dempet, lenke } = flater();
  const { width, height } = useWindowDimensions();
  const kant = useSafeAreaInsets();
  const bred = width - kant.left - kant.right >= 600 && (Platform.OS !== 'android' || height >= 600);
  const fullskjerm = Platform.OS === 'android' && !bred;
  const ios = Platform.OS === 'ios';
  const kortstil = ios ? [s.kort, { borderRadius: 30 }] : s.kort;
  const [detaljer, visDetaljer] = useState(false);
  const u = api.user;
  const kø = useUploads();
  const aktive = kø.filter(x => x.status === 'laster' || x.status === 'venter').length;
  const feil = kø.filter(x => x.status === 'feil').length;
  const status = [aktive && aktive + ' igjen', feil && feil + ' mislyktes'].filter(Boolean).join(' · ') || 'Ingen aktive opplastinger';
  const lagring = useQuery(() => api.client.home(), []);
  const d = lagring.data?.storage;
  const andel = d && (d.quota_bytes || d.free_bytes != null) ? usedShare(d) : null;
  const plass = d ? formatBytes(d.used_bytes) + (d.quota_bytes ? ' av ' + formatBytes(d.quota_bytes)
    : d.free_bytes != null ? ' brukt · ' + formatBytes(d.free_bytes) + ' ledig' : ' brukt') : null;
  const gaa = (sti: string) => () => {
    lukk();
    router.navigate(sti as never);
  };
  const rad = (ikon: IconName, tittel: string, sti: string) => (
    <Pressable style={s.rad} onPress={gaa(sti)} accessibilityRole="button">
      <MenuBadge icon={ikon} />
      <View style={{ flex: 1, gap: 3 }}>
        <T weight="semibold" size={14}>{tittel}</T>
      </View>
    </Pressable>
  );
  const administrer = (
    <Pressable accessibilityRole="button" onPress={gaa('/meg')} style={!ios ? [s.kort, s.rad] : s.administrer}>
      <DriveMark size={20} /><T weight="semibold" size={14} style={{ flexShrink: 1 }}>Administrer konto</T>
    </Pressable>
  );
  return (
    <Modal transparent animationType={reduserBevegelse() ? 'none' : bred ? 'fade' : 'slide'} onRequestClose={lukk} statusBarTranslucent navigationBarTranslucent>
      <View style={{ flex: 1, backgroundColor: fullskjerm ? bakgrunn : colors.overlay, alignItems: 'center', justifyContent: bred ? 'center' : 'flex-end',
        paddingTop: kant.top + (bred ? 20 : 0), paddingBottom: bred ? kant.bottom + 16 : 0, paddingLeft: kant.left, paddingRight: kant.right }}>
        {!fullskjerm && <Pressable style={StyleSheet.absoluteFill} onPress={lukk} accessible={false} trykk={false} />}
        <View style={[s.ark, fullskjerm && { borderTopLeftRadius: 0, borderTopRightRadius: 0 }, bred ? { maxWidth: 424, maxHeight: '100%', borderRadius: 32 } : { flex: 1 }]}>
          <Pressable accessibilityLabel={ios ? 'Ferdig' : 'Lukk profilmenyen'} accessibilityRole="button" onPress={lukk} style={s.lukk}>
            {ios ? <T size={16} weight="semibold" color={lenke}>Ferdig</T> : <Icon name="close" size={23} color={dempet} />}
          </Pressable>
          <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={{ paddingHorizontal: fullskjerm ? 12 : 16, gap: 12, paddingBottom: 20 + (bred ? 0 : kant.bottom) }}>
            <View style={[kortstil, ios ? { padding: 12, paddingTop: 8, paddingBottom: 16, gap: 8 } : { padding: 12, gap: 12 }]}>
              <Pressable accessibilityRole="button" accessibilityState={{ expanded: detaljer }} style={s.konto} onPress={() => visDetaljer(!detaljer)}>
                <MeAvatar size={bred ? 62 : ios ? 64 : 58} background={kort} />
                <View style={{ flex: 1, gap: 3 }}>
                  <T weight="bold" size={ios ? 19 : 18} numberOfLines={detaljer ? undefined : 1}>{u?.name || u?.username || 'Min konto'}</T>
                  <T size={14} numberOfLines={detaljer ? undefined : 1}>{u?.email || u?.username}</T>
                </View>
                <View style={s.pil}><View style={{ transform: [{ rotate: detaljer ? '180deg' : '0deg' }] }}><Icon name="chevronDown" size={18} /></View></View>
              </Pressable>
              {detaljer && <T color={dempet} size={13} selectable>{api.serverUrl}</T>}
              {ios && administrer}
            </View>
            {!ios && administrer}
            <View style={[kortstil, s.rad, { alignItems: 'flex-start', paddingTop: 18 }]}>
              <Icon name="cloud" size={23} color={lenke} />
              <View style={{ flex: 1, gap: 8 }}>
                <T weight="semibold" size={14}>{andel == null ? 'Lagring' : Math.round(andel * 100) + ' % av lagringsplassen brukt'}</T>
                {andel != null && <View style={s.spor}><View style={{ width: `${andel * 100}%`, height: 5, backgroundColor: lenke, borderRadius: 4 }} /></View>}
                <T size={13} color={dempet}>{plass ?? (lagring.loading ? 'Henter lagring …' : 'Lagring er utilgjengelig')}</T>
                <Pressable accessibilityRole="button" onPress={gaa('/papirkurv')} style={s.lenke}>
                  <T size={14} color={lenke} weight="semibold">Åpne papirkurven</T>
                </Pressable>
              </View>
            </View>
            <View style={[kortstil, s.rad]}>
              <Icon name={feil ? 'info' : 'upload'} color={feil ? colors.danger : dempet} />
              <View style={{ flex: 1, gap: 3 }}>
                <T weight="semibold" size={14}>Opplastinger</T>
                <T size={13} color={dempet}>{status}</T>
              </View>
            </View>
            <View style={kortstil}>
              {rad('offline', 'På denne enheten', '/offline')}
              <View style={s.skille} />
              {rad('link', 'Delte lenker', '/delt?vis=lenker')}
            </View>
            <View style={kortstil}>
              {api.isAdmin && <>{rad('cloud', 'Skybackup', '/skybackup')}<View style={s.skille} /></>}
              {rad('settings', 'Innstillinger', '/innstillinger')}
              <View style={s.skille} />
              {rad('lock', 'Godkjenn innlogging', '/godkjenn')}
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const S = themed(() => {
  const { bakgrunn, kort, knapp, spor } = flater();
  return StyleSheet.create({
    ark: { width: '100%', backgroundColor: bakgrunn, borderTopLeftRadius: 34, borderTopRightRadius: 34, overflow: 'hidden' },
    lukk: { alignSelf: 'flex-end', height: Platform.OS === 'ios' ? 60 : 54, minWidth: 58, paddingHorizontal: 20, justifyContent: 'center', alignItems: 'center' },
    kort: { borderRadius: 20, overflow: 'hidden', backgroundColor: kort },
    rad: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 13, paddingHorizontal: 16, paddingVertical: 10 },
    konto: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    pil: { borderRadius: 16, backgroundColor: knapp, height: 40, width: 28, alignItems: 'center', justifyContent: 'center' },
    administrer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9, minHeight: 44, paddingHorizontal: 12, backgroundColor: knapp, borderRadius: 26 },
    spor: { backgroundColor: spor, borderRadius: 4, marginTop: 3 },
    lenke: { alignSelf: 'flex-end', minHeight: 44, justifyContent: 'center' },
    skille: { height: StyleSheet.hairlineWidth, backgroundColor: colors.line, marginLeft: 65 },
  });
});

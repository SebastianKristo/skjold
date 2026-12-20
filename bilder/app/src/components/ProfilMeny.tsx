import { GlassTrykk } from './Glass';
import { useState, type ReactNode } from 'react';
import { Modal, Platform, ScrollView, StyleSheet, View, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { api } from '../api';
import { byteTekst, diskTekst, lagringTekst } from '../adminLogikk';
import { useQuery } from '../hooks';
import { useBackupStatus } from '../backup/engine';
import { statusTekst } from '../backup/nett';
import { BilderMark } from './Brand';
import { Icon, type IconName } from './Icon';
import { MeAvatar } from './SkjoldRing';
import { Pressable } from './Trykk';
import { T } from './ui';

const blaa = '#a9c8ff';
const dempet = '#c5c6ca';
const kort = '#19191b';
const bakgrunn = '#292a2d';
type Lagring = { used_bytes: number; quota_bytes: number | null; disk_total_bytes?: number; disk_free_bytes?: number };

export function ProfilKnapp({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const [aapen, vis] = useState(false);
  return <>
    <Pressable accessibilityLabel="Konto og innstillinger" accessibilityRole="button" style={style}
      onPress={() => Platform.OS === 'web' ? router.navigate('/innstillinger' as never) : vis(true)}>
      {children}
    </Pressable>
    {aapen && <ProfilMeny lukk={() => vis(false)} />}
  </>;
}

function ProfilMeny({ lukk }: { lukk: () => void }) {
  const { width, height } = useWindowDimensions();
  const kant = useSafeAreaInsets();
  const bred = width - kant.left - kant.right >= 600 && (Platform.OS !== 'android' || height >= 600);
  const fullskjerm = Platform.OS === 'android' && !bred;
  const ios = Platform.OS === 'ios';
  const kortstil = ios ? [s.kort, { borderRadius: 30 }] : s.kort;
  const [detaljer, visDetaljer] = useState(false);
  const u = api.user;
  const b = useBackupStatus();
  const ferdig = b.enabled && (b.state === 'done' || b.state === 'idle') && !b.remaining && (b.total > 0 || b.state === 'done');
  const lagring = useQuery(() => api.req<Lagring>('/api/me/storage'), [], api.loggedIn);
  const d = lagring.data;
  const bruk = d && lagringTekst(d.used_bytes, d.quota_bytes);
  const disk = d && !d.quota_bytes ? diskTekst(d.disk_total_bytes, d.disk_free_bytes) : null;
  const andel = bruk?.andel ?? disk?.andel;
  const gaa = (sti: string) => () => {
    lukk();
    router.navigate(sti as never);
  };
  const rad = (ikon: IconName, tittel: string, sti: string, tekst?: string, farge = dempet) => (
    <Pressable style={s.rad} onPress={gaa(sti)} accessibilityRole="button">
      <Icon name={ikon} size={23} color={farge} />
      <View style={{ flex: 1, gap: 3 }}>
        <T weight="semibold" size={14}>{tittel}</T>
        {tekst && <T size={13} color={dempet}>{tekst}</T>}
      </View>
    </Pressable>
  );
  const administrer = (
    <Pressable accessibilityRole="button" onPress={gaa('/innstillinger')} style={fullskjerm ? [s.kort, s.rad] : s.administrer}>
      <BilderMark size={20} /><T weight="semibold" size={14} style={{ flexShrink: 1 }}>Administrer konto</T>
    </Pressable>
  );
  return (
    <Modal transparent animationType={bred ? 'fade' : 'slide'} onRequestClose={lukk} statusBarTranslucent navigationBarTranslucent>
      <View style={{ flex: 1, backgroundColor: fullskjerm ? bakgrunn : '#0008', alignItems: 'center', justifyContent: bred ? 'center' : 'flex-end',
        paddingTop: kant.top + (bred ? 20 : 0), paddingBottom: bred ? kant.bottom + 16 : 0, paddingLeft: kant.left, paddingRight: kant.right }}>
        {!fullskjerm && <Pressable style={StyleSheet.absoluteFill} onPress={lukk} accessible={false} trykk={false} />}
        <View style={[s.ark, fullskjerm && { borderTopLeftRadius: 0, borderTopRightRadius: 0 }, bred ? { maxWidth: 424, maxHeight: '100%', borderRadius: 32 } : { flex: 1 }]}>
          {ios ? (
            <View style={s.lukk}>
              <GlassTrykk accessibilityRole="button" accessibilityLabel="Lukk profilmenyen" onPress={lukk}
                style={{ width: 44, height: 44 }} innhold={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
                <Icon name="close" size={21} color="#fff" strokeWidth={2.5} />
              </GlassTrykk>
            </View>
          ) : (
            <Pressable accessibilityLabel="Lukk profilmenyen" accessibilityRole="button" onPress={lukk} style={s.lukk}>
              <Icon name="close" size={23} color={dempet} />
            </Pressable>
          )}
          <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={{ paddingHorizontal: fullskjerm ? 12 : 16, gap: 12, paddingBottom: 20 + (bred ? 0 : kant.bottom) }}>
            <View style={[kortstil, ios ? { padding: 12, paddingTop: 8, paddingBottom: 16, gap: 8 } : { padding: 12, gap: 12 }]}>
              <Pressable accessibilityRole="button" accessibilityState={{ expanded: detaljer }} style={s.konto} onPress={() => visDetaljer(!detaljer)}>
                <MeAvatar size={bred ? 62 : ios ? 64 : 58} background={kort} />
                <View style={{ flex: 1, gap: 3 }}>
                  <T weight="bold" size={ios ? 19 : 18} numberOfLines={detaljer ? undefined : 1}>{u?.name || 'Min konto'}</T>
                  <T size={14} numberOfLines={detaljer ? undefined : 1}>{u?.email}</T>
                </View>
                <View style={s.pil}><Icon name={detaljer ? 'chevronUp' : 'chevronDown'} size={18} /></View>
              </Pressable>
              {detaljer && <T color={dempet} size={13} selectable>{api.serverUrl}</T>}
              {!fullskjerm && administrer}
            </View>
            {fullskjerm && administrer}
            <View style={[kortstil, s.rad, { alignItems: 'flex-start', paddingTop: 18 }]}>
              <Icon name="cloud" size={23} color={blaa} />
              <View style={{ flex: 1, gap: 8 }}>
                <T weight="semibold" size={14}>{andel == null ? 'Lagring' : Math.round(andel * 100) + (disk ? ' % av serverplassen brukt' : ' % av lagringsplassen brukt')}</T>
                {andel != null && <View style={s.spor}><View style={{ width: `${andel * 100}%`, height: 5, backgroundColor: blaa, borderRadius: 4 }} /></View>}
                <T size={13} color={dempet}>{disk && d ? disk.tekst + ' · Du bruker ' + byteTekst(d.used_bytes) : bruk?.tekst ?? (lagring.loading ? 'Henter lagring …' : 'Lagring er utilgjengelig')}</T>
                <Pressable accessibilityRole="button" onPress={gaa('/papirkurv')} style={s.lenke}>
                  <T size={14} color={blaa} weight="semibold">Åpne papirkurven</T>
                </Pressable>
              </View>
            </View>
            <View style={kortstil}>
              {rad(ferdig ? 'check' : statusTekst(b).includes('Wi-Fi') ? 'wifi' : 'backup', 'Backup', '/backup', statusTekst(b) + (b.state === 'waiting' && b.remaining ? ' · ' + b.remaining + ' igjen' : ''), ferdig ? '#80da9c' : dempet)}
            </View>
            <View style={kortstil}>
              {rad('phone', 'På denne enheten', '/enhet')}
              <View style={[s.skille, ios && { height: 2, backgroundColor: bakgrunn }]} />
              {rad('share', 'Delte lenker', '/delt')}
            </View>
            <View style={kortstil}>
              {rad('settings', 'Innstillinger for Skjold Bilder', '/innstillinger')}
              {api.isAdmin && <><View style={[s.skille, ios && { height: 2, backgroundColor: bakgrunn }]} />{rad('sliders', 'Administrasjon', '/admin')}</>}
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  ark: { width: '100%', backgroundColor: bakgrunn, borderTopLeftRadius: 34, borderTopRightRadius: 34, overflow: 'hidden' },
  lukk: { alignSelf: 'flex-end', height: Platform.OS === 'ios' ? 60 : 54, minWidth: 58, paddingHorizontal: 20, justifyContent: 'center', alignItems: 'center' },
  kort: { borderRadius: 28, overflow: 'hidden', backgroundColor: kort },
  rad: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 13, paddingHorizontal: 16, paddingVertical: 14 },
  konto: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  pil: { borderRadius: 16, backgroundColor: '#343538', height: 40, width: 28, alignItems: 'center', justifyContent: 'center' },
  administrer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9, minHeight: 44, paddingHorizontal: 12, backgroundColor: '#343538', borderRadius: 26 },
  spor: { backgroundColor: '#404145', borderRadius: 4, marginTop: 3 },
  lenke: { alignSelf: 'flex-end', minHeight: 44, justifyContent: 'center' },
  skille: { height: 1, backgroundColor: '#303135' },
});

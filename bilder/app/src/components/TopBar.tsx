import { MaterialHandling } from './MaterialHandling';
import { ProfilKnapp } from './ProfilMeny';
import { PlussArk } from './PlussArk';
import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { useInterval } from '../hooks';
import { useFarger } from '../Palett';
import { Platform, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Pressable } from './Trykk';
import { router } from 'expo-router';
import { api } from '../api';
import { useQuery } from '../hooks';
import { openSearch } from '../search';
import { WebSearch } from './WebSearch';
import { velgOgLastOpp } from '../backup/webOpplasting';
import { colors, fonts, oppsett, space } from '../theme';
import { AppvelgerKnapp, type AppvelgerSvar } from './Appvelger';
import { GlassTrykk } from './Glass';
import { Icon } from './Icon';
import { Wordmark } from './Brand';
import { BackupProfil } from './BackupProfil';
import { WebProfil } from './BackupProfil';
import { T } from './ui';

// Linja øverst på web og nettbrett: et bredt søkefelt som åpner søkepanelet, «Last opp», varsler og avataren.

export const TOPBAR_H = 60;

/** Appvelgeren («Skjold-tjenestene»): listen fra serveren (GET /api/apps). */
export const hentApper = () => api.req<AppvelgerSvar>('/api/apps');
export const SKRIFT = { regular: fonts.regular, medium: fonts.medium, semibold: fonts.semibold };

export function TopBar({ sidemeny = false, visPluss = false }: { sidemeny?: boolean; visPluss?: boolean }) {
  const [pluss, settPluss] = useState(false);
  const webstripe = Platform.OS === 'web' && !sidemeny;
  const width = useWindowDimensions().width;
  const knapp = sidemeny ? oppsett.toppKnapp : oppsett.stripeKnapp;
  return (
    <View style={[s.bar, webstripe && {height:80, gap: width < 550 ? 3 : 10}, sidemeny && { backgroundColor: colors.bg, height: 64, paddingLeft: 24, paddingRight: 20, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.faint }]}>
      {sidemeny ? <Wordmark fast size={20} /> : Platform.OS === 'web' ? <WebSearch/> : (
        <Pressable
          onPress={() => openSearch()}
          style={(st) => [s.search, (st as { hovered?: boolean }).hovered && { borderColor: colors.lineStrong }]}
          accessibilityRole="search"
          accessibilityLabel="Søk i bildene dine"
        >
          <Icon name="search" size={18} color={colors.dim} />
          <T size={14} color={colors.faint} style={{ flex: 1 }} numberOfLines={1}>Søk i bildene dine</T>
          <Icon name="sliders" size={18} color={colors.dim} />
        </Pressable>
      )}
      <View style={{ flex: Platform.OS === 'web' ? 0 : 1, marginLeft:'auto' }} />
      {!sidemeny && Platform.OS === 'web' ? (
        <><Pressable accessibilityRole="button" accessibilityLabel="Last opp mappe" onPress={() => velgOgLastOpp(true)}><Icon name="folder" size={21} color={colors.dim}/></Pressable>
        <Pressable accessibilityLabel="Last opp filer" onPress={() => void velgOgLastOpp()} style={(st) => [s.upload, width < 720 && {paddingHorizontal:8}, (st as { hovered?: boolean }).hovered && { backgroundColor: colors.card3 }]} accessibilityRole="button">
          <Icon name="upload" size={18} color={colors.accent} />
          <span className="uploadLabel">Last opp</span>
        </Pressable></>
      ) : null}
      {visPluss && <MaterialHandling ikon="add" label="Legg til" størrelse={knapp} onPress={() => settPluss(true)} />}
      <Notifications glass={sidemeny} />
      {pluss && <PlussArk apen={pluss} onLukk={() => settPluss(false)} />}
      <AppvelgerKnapp hent={hentApper} skrift={SKRIFT} størrelse={knapp} />
      {sidemeny ? <BackupProfil size={knapp} /> : Platform.OS === 'web' ? <Pressable accessibilityLabel="Innstillinger" accessibilityRole="button" onPress={() => router.navigate('/innstillinger' as never)}><WebProfil size={knapp}/></Pressable> : <ProfilKnapp style={{ marginLeft: space.xs }}>
        <WebProfil size={oppsett.stripeKnapp} />
      </ProfilKnapp>}
    </View>
  );
}

type Note = { icon: 'activity' | 'star' | 'info'; text: string; href: string; warn?: boolean };

/** Enkle varsler: minner i dag, og for administratorer jobbkøen (feilede og ventende jobber). */
export function useVarsler() {
  const mem = useQuery(() => api.memories(), []);
  const jobs = useQuery(() => api.jobs(), [], api.isAdmin);
  const notes: Note[] = [];
  const memCount = mem.data?.length ?? 0;
  if (memCount) notes.push({ icon: 'star', text: memCount === 1 ? 'Du har ett minne i dag' : `Du har ${memCount} minner i dag`, href: '/minner' });
  if (api.isAdmin && jobs.data) {
    const sum = (k: string) => jobs.data!.reduce((n, j) => n + (j.counts[k] ?? 0), 0);
    const failed = sum('failed');
    const pending = sum('pending') + sum('running');
    if (failed) notes.push({ icon: 'activity', text: failed === 1 ? 'Én jobb feilet' : `${failed} jobber feilet`, href: '/admin/jobber', warn: true });
    if (pending) notes.push({ icon: 'activity', text: `${pending} jobber i køen`, href: '/admin/jobber' });
  }
  return { mem, jobs, notes };
}

export function Notifications({ glass = false, onOpen }: { glass?: boolean; onOpen?: () => void }) {
  const colors = useFarger();
  const { notes } = useVarsler();
  const samtaler = useQuery(() => api.samtaler(), []);
  useFocusEffect(useCallback(() => { samtaler.reload(); }, [samtaler.reload]));
  useInterval(samtaler.reload, 45000);
  const antall = notes.length + (samtaler.data?.filter(s => s.ulest).length ?? 0);
  const dot = notes.some(n => n.warn);
  const trykk = () => {
    onOpen?.();
    router.navigate((Platform.OS === 'web' ? '/nytt' : '/oppdateringer') as never);
  };
  const etikett = `Varsler${antall ? `, ${antall}` : ''}`;
  if (Platform.OS === 'android') return (
    <MaterialHandling ikon="notifications" label={etikett} onPress={trykk} størrelse={oppsett.toppKnapp}
      prikk={antall ? (dot ? colors.danger : colors.accent) : undefined} />
  );
  const ikon = (
    <>
      <Icon name="bell" size={glass ? 21 : 20} color={colors.text} />
      {antall ? <View style={[s.dot, glass && s.dotGlass, { backgroundColor: dot ? colors.danger : colors.accent }]} /> : null}
    </>
  );
  return (
    <View>
      {glass ? (
        <GlassTrykk onPress={trykk} style={s.bellGlass} innhold={s.bellInne} accessibilityRole="button" accessibilityLabel={etikett}>{ikon}</GlassTrykk>
      ) : (
        <Pressable onPress={trykk} style={s.bell} accessibilityRole="button" accessibilityLabel={etikett}>{ikon}</Pressable>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  // Søkefeltet, «Last opp», varsler, appvelgeren og profilbildet er like høye (oppsett.stripeKnapp) og står på én linje.
  // Høyre kant følger kortet med innholdet under (marginRight i sidemenyoppsettet).
  bar: { height: TOPBAR_H, flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingRight: space.sm, zIndex: 10 },
  search: { flexDirection: 'row', alignItems: 'center', gap: space.sm, height: oppsett.stripeKnapp, width: '100%', maxWidth: 620, flexShrink: 1, paddingHorizontal: space.md, borderRadius: oppsett.stripeKnapp / 2, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line },
  upload: { flexDirection: 'row', alignItems: 'center', gap: space.sm, height: oppsett.stripeKnapp, paddingHorizontal: space.md, borderRadius: oppsett.stripeKnapp / 2, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.card },
  bell: { width: oppsett.stripeKnapp, height: oppsett.stripeKnapp, borderRadius: oppsett.stripeKnapp / 2, alignItems: 'center', justifyContent: 'center' },
  // Glassknappen står i toppfeltet ved siden av + og profilbildet: samme høyde som dem.
  bellGlass: { width: oppsett.toppKnapp, height: oppsett.toppKnapp },
  bellInne: { alignItems: 'center', justifyContent: 'center' },
  dot: { position: 'absolute', top: 9, right: 10, width: 8, height: 8, borderRadius: 4, backgroundColor: colors.accent, borderWidth: 1.5, borderColor: colors.bgDeep },
  dotGlass: { top: 11, right: 12, borderColor: 'transparent' },
});

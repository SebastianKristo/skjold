import { useFilvalg, type Filvalg } from './Filvalg';
import { router } from 'expo-router';
import { useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { remember } from '../actions';
import { api } from '../api';
import { kindOf, KIND_COLOR } from '../core/filetype';
import { formatDate } from '../core/format';
import { baseName, parentPath } from '../core/paths';
import type { Entry, HomeData } from '../core/types';
import { useQuery, type Query } from '../hooks';
import { colors, tint } from '../theme';
import { addMenu } from './AddSheet';
import { showActions } from './EntrySheet';
import { FileIcon } from './FileIcon';
import { FoldNy } from './Fold';
import { Icon } from './Icon';
import { GlassIconButton, GlassTrykk } from './Glass';
import { AddButton } from './Shell';
import { ipadTopp } from '../ipadTopp';
import { useToppfelt, useToppfeltAktiv } from '../toppfelt';
import { useBottomInset, useFoldLayout, useNativeTabs, useSidebarLayout, useSidepanelPlass } from './layout';
import { ProfilKnapp } from './ProfilMeny';
import { MeAvatar } from './SkjoldRing';
import { Pressable } from './Trykk';
import { ErrorView, IconButton, Loading, T } from './ui';

type Fil = HomeData['files'][number];
const grunn = { opened: 'Åpnet', edited: 'Endret', uploaded: 'Lastet opp', shared: 'Delt' };

function NyligFil({ valg, fil, bredde, liste }: { valg: Filvalg; fil: Fil; bredde: number; liste: boolean }) {
  const mappe = baseName(parentPath(fil.path)) || 'Min Drive';
  const farge = KIND_COLOR[kindOf(fil)];
  return (
    <View style={[s.kort, { width: bredde, backgroundColor: colors.card }, liste && s.rad, valg.style(fil)]}>
      <Pressable accessibilityRole="button" accessibilityLabel={fil.name} {...valg.handlers(fil)} style={liste ? [s.rad, s.liste] : s.flis}>
        <View style={[s.bilde, { backgroundColor: tint(farge, 0.13) }, liste ? s.mini : s.stor]}>
          <FileIcon entry={fil} size={liste ? 36 : 64} fill={!liste} rounded={12} />
        </View>
        <View style={liste ? { flex: 1 } : s.tekst}>
          <T weight="semibold" size={15} numberOfLines={1} ellipsizeMode="middle">{fil.name}</T>
          <T size={12} color={colors.dim} numberOfLines={1}>{liste ? mappe + ' · ' : ''}{liste || bredde >= 200 ? grunn[fil.reason] + ' ' : ''}{formatDate(fil.reason_at)}</T>
        </View>
      </Pressable>
      <IconButton icon="more" label={`Mer for ${fil.name}`} color={colors.dim} onPress={() => showActions(fil)} style={liste ? undefined : s.mer} />
    </View>
  );
}

export function MobilHjem({ home }: { home: Query<HomeData> }) {
  const valg = useFilvalg();
  const fold = useFoldLayout();
  const sidebar = useSidebarLayout();
  const ipad = useToppfeltAktiv();
  const kompaktIOS = useNativeTabs();
  const insets = useSafeAreaInsets();
  const venstre = kompaktIOS ? insets.left : 0;
  const hoyre = kompaktIOS ? insets.right : 0;
  const bunn = useBottomInset();
  const { width, fontScale } = useWindowDimensions();
  const tilgjengelig = width - useSidepanelPlass() - venstre - hoyre;
  const bredde = (ipad ? tilgjengelig : Math.min(tilgjengelig, 1100)) - 32;
  const [liste, visListe] = useState(false);
  useToppfelt(ipad ? {
    tittel: 'Skjold Drive',
    ikoner: [{ icon: liste ? 'grid' : 'list', label: liste ? 'Vis som rutenett' : 'Vis som liste', onPress: () => visListe(!liste) }],
    fri: (
      <View style={[s.rad, { gap: 10 }]}>
        <GlassTrykk radius={22} style={{ width: 44, height: 44 }} innhold={{ alignItems: 'center', justifyContent: 'center' }}
          onPress={() => router.navigate('/aktivitet')} accessibilityRole="button" accessibilityLabel="Aktivitet">
          <Icon name="bell" size={21} />
        </GlassTrykk>
        <ProfilKnapp><MeAvatar size={44} background={colors.bg} /></ProfilKnapp>
      </View>
    ),
  } : null);
  const minsteKort = ipad ? 196 : 158;
  const kolonner = liste ? 1 : Math.max(1, Math.floor((bredde + 12) / (Math.max(1, fontScale) * minsteKort + 12)));
  const kort = Math.floor((bredde + 12) / kolonner) - 12;
  const favoritter = useQuery(async () => {
    const entries = await api.client.starred();
    remember(entries);
    return entries;
  }, []);
  const data = home.data;
  const festet = new Set(data?.pins.map(e => e.id));
  const snarveier = [...(data?.pins ?? []), ...(favoritter.data ?? []).filter(e => !festet.has(e.id)).slice(0, 8)];
  const oppdater = () => { home.reload(); favoritter.reload(); };

  return (
    <View style={{ flex: 1 }}><ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: bunn + (valg.active ? 96 : 32), paddingLeft: venstre, paddingRight: hoyre }}
      refreshControl={<RefreshControl refreshing={!!data && home.loading} onRefresh={oppdater} tintColor={colors.accent} colors={[colors.accent]} />}>
      <View style={[s.side, !ipad && { maxWidth: 1100 }, { paddingTop: ipad ? ipadTopp(width).hoyde : sidebar ? 18 : insets.top + 10 }]}>
        {kompaktIOS && (
          <View style={[s.rad, { gap: 10, marginBottom: 14 }]}>
            <T size={32} weight="bold" style={s.tittel} numberOfLines={1} adjustsFontSizeToFit>Hjem</T>
            <GlassIconButton icon="bell" label="Aktivitet" onPress={() => router.navigate('/aktivitet')} />
            <AddButton />
            <ProfilKnapp><MeAvatar size={44} background={colors.bg} /></ProfilKnapp>
          </View>
        )}
        {!ipad && <View style={[s.rad, { gap: 10 }]}>
          <View style={[s.rad, s.sok, { backgroundColor: colors.card2 }]}>
            <Pressable onPress={() => router.navigate('/sok')} accessibilityRole="button" accessibilityLabel="Søk i Drive" style={[s.rad, s.sokKnapp, kompaktIOS && { minHeight: 46 }]}>
              <Icon name="search" size={22} color={colors.dim} />
              <T size={16} color={colors.dim} numberOfLines={1} style={{ flexShrink: 1 }}>Søk i Drive</T>
            </Pressable>
            {!fold && !kompaktIOS && <>
              <IconButton icon="bell" label="Aktivitet" onPress={() => router.navigate('/aktivitet')} />
              <ProfilKnapp><MeAvatar size={38} background={colors.card2} /></ProfilKnapp>
            </>}
          </View>
          {fold && <FoldNy dir="/" />}
        </View>}
        {!data ? (home.error ? <ErrorView message={home.error} onRetry={oppdater} /> : <Loading />) : <>
          {snarveier.length > 0 && <>
            <View style={[s.rad, s.hode]}>
              <T weight="semibold" size={21} style={s.tittel}>Snarveier</T>
              <Pressable accessibilityRole="button" onPress={() => router.navigate('/stjernemerket')} style={s.lenke}>
                <T size={14} weight="semibold" color={colors.accentText}>Favoritter</T>
                <Icon name="arrowRight" size={16} color={colors.accentText} />
              </Pressable>
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
              {snarveier.map(e => (
                <Pressable key={e.id} accessibilityRole="button" accessibilityLabel={e.name} {...valg.handlers(e)} style={[s.rad, s.snarvei, { backgroundColor: colors.card, borderColor: colors.lineStrong }, valg.style(e)]}>
                  <FileIcon entry={e} size={34} />
                  <T weight="medium" size={14} numberOfLines={1} style={{ flexShrink: 1 }}>{e.name}</T>
                  <Icon name={festet.has(e.id) ? 'pushpin' : 'starFilled'} size={15} color={festet.has(e.id) ? colors.accentText : '#dfa538'} />
                </Pressable>
              ))}
            </ScrollView>
          </>}
          <View style={[s.rad, s.hode]}>
            <T weight="semibold" size={23} style={s.tittel}>Nylige filer</T>
            {!ipad && data.files.length > 0 && <IconButton icon={liste ? 'grid' : 'list'} label={liste ? 'Vis som rutenett' : 'Vis som liste'} onPress={() => visListe(!liste)} />}
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: liste ? 4 : 12 }}>
            {data.files.map(fil => <NyligFil valg={valg} key={fil.id} fil={fil} bredde={kort} liste={liste} />)}
          </View>
          {data.files.length ? (
            <Pressable style={s.lenke} accessibilityRole="button" onPress={() => router.navigate('/nylige')}>
              <T weight="semibold" color={colors.accentText}>Se alle nylige filer</T>
              <Icon name="arrowRight" size={18} color={colors.accentText} />
            </Pressable>
          ) : (
            <View style={s.tom}>
              <Icon name="folder" color={colors.accentText} size={48} />
              <T color={colors.dim} style={{ textAlign: 'center' }}>Filer du åpner eller laster opp, vises her.</T>
              <Pressable accessibilityRole="button" onPress={() => addMenu('/')} style={[s.ny, { backgroundColor: colors.accentSoft }]}>
                <T weight="semibold" color={colors.accentText}>Legg til filer</T>
              </Pressable>
            </View>
          )}
        </>}
      </View>
    </ScrollView>{valg.bar}</View>
  );
}

const s = StyleSheet.create({
  side: { paddingHorizontal: 16, width: '100%', alignSelf: 'center' },
  rad: { flexDirection: 'row', alignItems: 'center' },
  sok: { flex: 1, borderRadius: 30, paddingRight: 8 },
  sokKnapp: { flex: 1, minHeight: 54, paddingLeft: 18, gap: 12 },
  hode: { marginTop: 16, marginBottom: 6, minHeight: 48 },
  tittel: { flex: 1, letterSpacing: -0.6 },
  lenke: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 48 },
  snarvei: { gap: 10, maxWidth: 242, borderWidth: StyleSheet.hairlineWidth, borderRadius: 18, paddingLeft: 10, paddingRight: 16, minHeight: 58 },
  kort: { borderRadius: 20, overflow: 'hidden' },
  flis: { padding: 6 },
  bilde: { alignItems: 'center', justifyContent: 'center', borderRadius: 15, overflow: 'hidden' },
  stor: { width: '100%', aspectRatio: 1.65 },
  mini: { width: 44, height: 44 },
  tekst: { paddingLeft: 6, paddingRight: 34, paddingVertical: 8, gap: 3, minHeight: 58, justifyContent: 'center' },
  mer: { position: 'absolute', bottom: 18, right: 0 },
  liste: { padding: 10, flex: 1, gap: 12 },
  tom: { alignItems: 'center', gap: 16, padding: 32 },
  ny: { borderRadius: 24, paddingHorizontal: 20, paddingVertical: 14 },
});

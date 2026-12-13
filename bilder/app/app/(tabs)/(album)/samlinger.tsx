import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Pressable } from '../../../src/components/Trykk';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '../../../src/api';
import { createAlbum } from '../../../src/actions';
import { LinearGradientFallback } from '../../../src/components/Gradient';
import { Icon, type IconName } from '../../../src/components/Icon';
import { useBottomInset, useSidebarLayout } from '../../../src/components/layout';
import { FaceAvatar } from '../../../src/components/SkjoldRing';
import { CoverTile } from '../../../src/components/Tiles';
import { AssetImage } from '../../../src/components/Thumb';
import { GlassKnapp } from '../../../src/components/visning/Kontroller';
import { ErrorView, Loading, T } from '../../../src/components/ui';
import { count } from '../../../src/format';
import { useApiVersion, useQuery } from '../../../src/hooks';
import { colors, oppsett, space } from '../../../src/theme';
import type { Album, Person } from '../../../src/types';
import { useToppfelt, useToppfeltAktiv } from '../../../src/toppfelt';

/**
 * Samlinger (nettbrett, og fra «Samlinger» i sidepanelet og kapselen): rader du ruller sidelengs i.
 * Festet (Favoritter, Arkivert, Papirkurv, Videoer, Kart), Album (høye kort med omslag, og «+» for nytt album),
 * Delte album, Personer (runde ansikter) og Steder. Rader uten innhold vises ikke.
 */
export default function Samlinger() {
  const ver = useApiVersion();
  const album = useQuery(() => api.albums(), [ver]);
  const folk = useQuery(() => api.people(), [ver]);
  const ex = useQuery(() => api.explore(), [ver]);
  const insets = useSafeAreaInsets();
  const sidebar = useSidebarLayout();
  const bottom = useBottomInset();
  const { width } = useWindowDimensions();
  const stor = width >= 700;
  const kort = stor ? 168 : 132;
  // iPad: «Samlinger» står i toppfeltet, og «Nytt album» i ikonkapselen der.
  const toppfelt = useToppfeltAktiv();
  useToppfelt(toppfelt ? { tittel: 'Samlinger', ikoner: [{ icon: 'album', label: 'Nytt album', onPress: () => void createAlbum() }] } : null);

  const egne = (album.data ?? []).filter((a) => !a.role || a.role === 'owner');
  const delte = (album.data ?? []).filter((a) => a.role && a.role !== 'owner');
  const personer = (folk.data ?? []).filter((p) => !p.isHidden && p.count > 0).sort((a, b) => Number(Boolean(b.name)) - Number(Boolean(a.name)) || b.count - a.count);
  const steder = ex.data?.places ?? [];

  const festet: { icon: IconName; label: string; href: string }[] = [
    { icon: 'heart', label: 'Favoritter', href: '/favoritter' },
    { icon: 'archive', label: 'Arkivert', href: '/arkiv' },
    { icon: 'trash', label: 'Papirkurv', href: '/papirkurv' },
    { icon: 'video', label: 'Videoer', href: '/videoer' },
    { icon: 'screenshot', label: 'Skjermbilder', href: '/skjermbilder' },
    { icon: 'map', label: 'Kart', href: '/kart' },
  ];

  if (album.loading && !album.data) return <Loading />;
  if (album.error && !album.data) return <ErrorView message={album.error} onRetry={album.reload} />;

  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingTop: toppfelt ? 0 : sidebar ? space.md : insets.top + space.sm, paddingBottom: bottom + space.xl }}>
      {toppfelt ? null : <View style={s.topp}>
        <T weight="extrabold" size={34} style={{ letterSpacing: -0.8, flex: 1 }} accessibilityRole="header">Samlinger</T>
        <GlassKnapp icon="plus" label="Nytt album" onPress={() => void createAlbum()} />
      </View>}

      <Rad tittel="Festet">
        {festet.map((f) => (
          <Pressable key={f.href} onPress={() => router.navigate(f.href as never)} style={(st) => [s.festet, { width: kort * 0.82, height: kort * 0.92 }, st.pressed && { opacity: 0.75 }]} accessibilityRole="link" accessibilityLabel={f.label}>
            <View style={[s.festetIkon, { width: kort * 0.46, height: kort * 0.46, borderRadius: kort * 0.23 }]}>
              <Icon name={f.icon} size={24} color={colors.gold} />
            </View>
            <T size={14} weight="semibold" numberOfLines={1}>{f.label}</T>
          </Pressable>
        ))}
      </Rad>

      <Rad tittel="Album" handling="Se alle" onHandling={() => router.navigate('/album' as never)}>
        {egne.map((a) => <AlbumKort key={a.id} a={a} bredde={kort} />)}
        <Pressable onPress={() => void createAlbum()} style={(st) => [s.nytt, { width: kort, height: kort * 1.42 }, st.pressed && { opacity: 0.7 }]} accessibilityRole="button" accessibilityLabel="Nytt album">
          <Icon name="plus" size={28} color={colors.dim} />
          <T size={13} color={colors.dim}>Nytt album</T>
        </Pressable>
      </Rad>

      {delte.length ? (
        <Rad tittel="Delte album">
          {delte.map((a) => <AlbumKort key={a.id} a={a} bredde={kort} />)}
        </Rad>
      ) : null}

      {personer.length ? (
        <Rad tittel="Personer" handling="Se alle" onHandling={() => router.navigate('/personer' as never)}>
          {personer.slice(0, 24).map((p) => <PersonKort key={p.id} p={p} bredde={kort} />)}
        </Rad>
      ) : null}

      {steder.length ? (
        <Rad tittel="Steder" handling="Se alle" onHandling={() => router.navigate('/kart' as never)}>
          {steder.map((p) => (
            <CoverTile key={p.city} cover={p.cover} title={p.city} subtitle={[p.country, `${count(p.count)} bilder`].filter(Boolean).join(' · ')} width={kort * 1.25} height={kort} icon="pin" onPress={() => router.navigate(`/sted/${encodeURIComponent(p.city)}` as never)} />
          ))}
        </Rad>
      ) : null}
    </ScrollView>
  );
}

function Rad({ tittel, handling, onHandling, children }: { tittel: string; handling?: string; onHandling?: () => void; children: ReactNode }) {
  return (
    <View style={{ marginTop: space.lg }}>
      <View style={s.radHode}>
        <T weight="bold" size={20} style={{ flex: 1 }} accessibilityRole="header">{tittel}</T>
        {handling ? (
          <Pressable onPress={onHandling} hitSlop={8} accessibilityRole="button" accessibilityLabel={`${handling}: ${tittel}`}>
            <T size={14} weight="semibold" color={colors.gold}>{handling}</T>
          </Pressable>
        ) : null}
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.rad}>{children}</ScrollView>
    </View>
  );
}

function AlbumKort({ a, bredde }: { a: Album; bredde: number }) {
  return (
    <Pressable onPress={() => router.navigate(`/album/${encodeURIComponent(a.id)}` as never)} style={(st) => [{ width: bredde }, st.pressed && { opacity: 0.8 }]} accessibilityRole="link" accessibilityLabel={`${a.name}, ${count(a.count)} bilder`}>
      <View style={[s.albumKort, { height: bredde * 1.42 }]}>
        {a.coverAssetId ? <AssetImage id={a.coverAssetId} kind="preview" /> : <View style={s.utenOmslag}><Icon name="album" size={30} color={colors.faint} /></View>}
        <LinearGradientFallback style={StyleSheet.absoluteFill} />
        <View style={s.albumTekst}>
          <T size={15} weight="semibold" color="#fff" numberOfLines={2}>{a.name}</T>
          <T size={11.5} mono color="rgba(242,242,238,0.75)">{count(a.count)}</T>
        </View>
      </View>
    </Pressable>
  );
}

function PersonKort({ p, bredde }: { p: Person; bredde: number }) {
  const r = bredde * 0.78;
  return (
    <Pressable onPress={() => router.navigate(`/personer/${encodeURIComponent(p.id)}` as never)} style={(st) => [s.person, { width: bredde * 0.92 }, st.pressed && { opacity: 0.75 }]} accessibilityRole="link" accessibilityLabel={p.name || 'Person uten navn'}>
      <FaceAvatar personId={p.id} size={r} skjoldCover={p.useAvatar} />
      <T size={14} weight={p.name ? 'semibold' : 'regular'} color={p.name ? colors.text : colors.dim} numberOfLines={1} style={[{ textAlign: 'center' }, !p.name && { fontStyle: 'italic' }]}>
        {p.isMe ? `${p.name || 'Deg'} (deg)` : p.name || 'Uten navn'}
      </T>
    </Pressable>
  );
}

const s = StyleSheet.create({
  // Samme marg som «Bibliotek» (oppsett.marg): tittelen, overskriftene og det første kortet i hver rad står på én linje.
  topp: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: oppsett.marg, minHeight: 56 },
  radHode: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: oppsett.marg, marginBottom: 12 },
  rad: { gap: 12, paddingHorizontal: oppsett.marg },
  festet: { borderRadius: 22, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center', gap: 12 },
  festetIkon: { backgroundColor: colors.bgDeep, alignItems: 'center', justifyContent: 'center' },
  albumKort: { borderRadius: 22, overflow: 'hidden', backgroundColor: colors.card2, borderWidth: 1, borderColor: colors.line },
  utenOmslag: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  albumTekst: { position: 'absolute', left: 12, right: 12, bottom: 12, gap: 2 },
  nytt: { borderRadius: 22, borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.lineStrong, alignItems: 'center', justifyContent: 'center', gap: 8 },
  person: { alignItems: 'center', gap: 10, paddingVertical: 12, borderRadius: 22, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line },
});

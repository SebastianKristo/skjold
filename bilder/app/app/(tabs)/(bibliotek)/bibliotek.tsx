import { ipadSnarvei } from '../../../src/ipadTopp';
import { BackupProfil } from '../../../src/components/BackupProfil';
import { Image } from 'expo-image';
import { useFarger } from '../../../src/Palett';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Platform, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Pressable } from '../../../src/components/Trykk';
import { router, useFocusEffect } from 'expo-router';
import { api } from '../../../src/api';
import { LinearGradient } from 'expo-linear-gradient';
import { BackupKort } from '../../../src/components/BackupKort';
import { AppvelgerKnapp } from '../../../src/components/Appvelger';
import { Icon, type IconName } from '../../../src/components/Icon';
import { SKRIFT, hentApper } from '../../../src/components/TopBar';
import { ipadOppsettMulig, useIpadOppsett, useFold, useBottomInset, useSidebarLayout, useSidepanelPlass } from '../../../src/components/layout';
import { memoryTitle, useMemories } from '../../../src/components/Memories';
import { MiniMap } from '../../../src/components/MiniMap';
import { FaceAvatar } from '../../../src/components/SkjoldRing';
import { AssetImage } from '../../../src/components/Thumb';
import { Header, Section, T } from '../../../src/components/ui';
import { count } from '../../../src/format';
import { useApiVersion, useQuery } from '../../../src/hooks';
import { colors } from '../../../src/theme';
import { useGodkjenn } from '../../../src/godkjenn';

const go = (p: string) => () => router.navigate(p as never);

/**
 * Bibliotek-fanen: kort for Favoritter, Arkivert, Delte lenker og Papirkurv; så Personer (2×2 ansikter), Steder
 * (kart), På denne enheten og Minner, og til slutt Mapper, Videoer, backup og innstillingene.
 */
export default function Library() {
  const colors = useFarger();
  useApiVersion();
  const gk = useGodkjenn();
  const { width } = useWindowDimensions();
  const fold = useFold();
  const sidebar = useSidebarLayout();
  const plass = useSidepanelPlass();
  const bottom = useBottomInset();
  const ex = useQuery(() => api.explore(), []);
  const mem = useMemories();
  // iPad: sidepanelet sier selv hvor mye plass det tar. Web og Android: den faste sidemenyen.
  const ipad = ipadOppsettMulig && sidebar;
  const avail = Math.min((plass || ipadOppsettMulig ? width - plass : sidebar ? width - 318 : width) - 32, ipad ? width : 1100);
  const bigCols = avail >= 700 ? 4 : 2;
  const smallCols = avail >= 700 ? 4 : 2;
  const big = (avail - (bigCols - 1) * 14) / bigCols;
  const android = Platform.OS === 'android';
  const gap = android ? 5 : 10;
  const small = (avail - (smallCols - 1) * gap) / smallCols;
  const pills: { icon: IconName; label: string; href: string }[] = [
    ...(sidebar && ipadOppsettMulig ? [{ icon: 'album' as const, label: 'Samlinger', href: '/samlinger' }] : []),
    { icon: 'heart', label: 'Favoritter', href: '/favoritter' },
    { icon: 'archive', label: 'Arkivert', href: '/arkiv' },
    { icon: 'link', label: 'Delte lenker', href: '/delt' },
    { icon: 'trash', label: 'Papirkurv', href: '/papirkurv' },
  ];
  const people = ex.data?.people.slice(0, 4) ?? [];
  const place = ex.data?.places[0];
  const memories = mem.data ?? [];
  const bokforside = memories[1]?.assets[0]?.id ?? place?.cover;

  return (
    <View style={{ flex: 1 }}>
      <Header fane
        title="Bibliotek"
        right={sidebar ? undefined : (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            {/* Telefon: appvelgeren («Skjold-tjenestene») ved siden av profilbildet. */}
            <AppvelgerKnapp hent={hentApper} skrift={SKRIFT} />
            <BackupProfil size={38} />
          </View>
        )}
      />
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: bottom + 24 }}>
        <View style={{ paddingHorizontal: 16, maxWidth: ipad ? undefined : 1132, width: '100%' }}>
          <View style={[s.wrap, android && { gap, borderRadius: 26, overflow: 'hidden' }]}>
            {pills.map((p,i) => (
              <Pressable key={p.href} onPress={go(p.href)} style={(st) => [s.pill, android && { borderRadius: 8, borderWidth: 0, height: 59, gap: 9, paddingHorizontal: 12, backgroundColor: '#333134' }, { width: ipad ? ipadSnarvei(avail, i, gap) : small }, st.pressed && { opacity: 0.7 }, (st as { hovered?: boolean }).hovered && { borderColor: colors.lineStrong }]} accessibilityRole="link">
                <Icon name={p.icon} size={android ? 22 : 19} color={android ? ['#ffb4a3','#a5c8ff','#b3e3d3','#e2c4fc'][i] : colors.text} />
                <T style={{ flexShrink: 1 }} adjustsFontSizeToFit size={android ? 13 : 14.5} weight="medium" numberOfLines={1}>{p.label}</T>
              </Pressable>
            ))}
          </View>

          <View style={[s.wrap, { gap: 14, marginTop: 18 }]}>
            <BigCard title="Personer" subtitle={ex.data ? `${count(ex.data.people.length)}` : undefined} size={big} onPress={go('/personer')}>
              {people.length ? (
                <View style={s.faces}>
                  {people.map((p) => (
                    <View key={p.id} style={{ width: '50%', height: '50%', alignItems: 'center', justifyContent: 'center' }}>
                      <FaceAvatar personId={p.id} size={(big - 34) / 2} />
                    </View>
                  ))}
                </View>
              ) : <Placeholder icon="people" />}
            </BigCard>

            <BigCard title="Steder" subtitle={ex.data?.places.length ? `${count(ex.data.places.length)}` : undefined} size={big} onPress={go('/kart')} flush>
              {place?.cover ? (
                <View style={{ flex: 1 }}>
                  <PlaceMap lat={place} size={big} />
                  <View style={s.placeLabel} pointerEvents="none">
                    <Icon name="pin" size={14} color={colors.accent} />
                    <T size={15} weight="bold" color="#fff" numberOfLines={1}>{place.city}</T>
                  </View>
                </View>
              ) : <Placeholder icon="map" />}
            </BigCard>

            <BigCard title={Platform.OS === 'web' ? 'Last opp' : 'På denne enheten'} size={big} onPress={go(Platform.OS === 'web' ? '/backup' : '/enhet')}>
              <DeviceTiles size={big} />
            </BigCard>

            <BigCard title="Minner" subtitle={memories.length ? `${memories.length}` : undefined} size={big} onPress={go('/minner')}>
              {memories.length ? (
                <View style={s.mosaic}>
                  {memories.slice(0, 4).map((m, i) => (
                    <View key={`${m.title}-${i}`} style={s.mosaicCell} accessibilityLabel={memoryTitle(m)}>
                      <AssetImage id={m.assets[0].id} thumbhash={m.assets[0].thumbhash} />
                    </View>
                  ))}
                </View>
              ) : <Placeholder icon="sparkle" />}
            </BigCard>
          </View>

          <Section title="Medietyper">
            <View style={s.rad}>
              <Medie type="video" tittel="Videoer" ikon="video" href="/videoer" farge={colors.indigo} />
              <Medie type="live" tittel="Levende bilder" ikon="live" href="/levende" farge={colors.teal} />
              <Medie type="screenshot" tittel="Skjermbilder" ikon="screenshot" href="/skjermbilder" farge={colors.plum} />
            </View>
          </Section>
          <View style={[s.rad, { marginTop: 12 }]}>
            <Snarvei ikon="folder" tittel="Mapper og låste bilder" href="/mapper" farge={colors.sand} />
            <Snarvei ikon="map" tittel="Kart" href="/kart" farge={colors.mint} />
          </View>
          <Section title="Minner og deling">
            <View style={s.rad}>
              <Prosjekt tittel="Skjermsparer" href="/skjermsparere" farge={colors.slate} ikon="slideshow">
                {memories[0]?.assets[0] ? <View style={s.tv}><AssetImage id={memories[0].assets[0].id} /></View> : null}
              </Prosjekt>
              <Prosjekt tittel="Automatisk deling" href="/autodeling" farge={colors.plum} ikon="people">
                {people.length ? <View style={s.portrett}>{people.slice(0, 2).map((p) => <View key={p.id} style={s.ansikt}><FaceAvatar personId={p.id} size={36} /></View>)}</View> : null}
              </Prosjekt>
              <Prosjekt tittel="Fotobok" href="/fotobok" farge={colors.bronze} ikon="file">
                {bokforside ? <View style={s.bok}><AssetImage id={bokforside} /></View> : null}
              </Prosjekt>
            </View>
          </Section>
          <View style={{ marginTop: 24, marginBottom: 8 }}><BackupKort /></View>
          <View style={fold && { borderRadius: 22, overflow: "hidden", gap: 3 }}>
          {api.isAdmin ? <Lenke ikon="server" tittel="Administrasjon" href="/admin" /> : null}
          <Lenke ikon="lock" tittel="Godkjenn innlogging" href="/godkjenn" info={gk?.ventende.length ? `${gk.ventende.length} venter` : undefined} />
          <Lenke ikon="settings" tittel="Innstillinger" href="/innstillinger" />
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

type Lenkevalg = { ikon: IconName; tittel: string; href: string };

function Medie({ type, tittel, ikon, href, farge }: Lenkevalg & { type: 'video' | 'live' | 'screenshot'; farge: string }) {
  const ipad = useIpadOppsett();
  const bilde = useQuery(() => api.search({ type }, { limit: 1 }), [type]).data?.[0];
  const fold = useFold();
  return (
    <Pressable onPress={go(href)} accessibilityRole="link" accessibilityLabel={tittel} style={({ pressed }) => [s.tredel, { opacity: pressed ? 0.7 : 1 }]}>
      <View style={[s.omslag, ipad && { aspectRatio: undefined, height: 180 }, fold && { aspectRatio: 2.1 }, { backgroundColor: farge }]}>
        {bilde ? <AssetImage id={bilde.id} thumbhash={bilde.thumbhash} /> : null}
        <LinearGradient style={[StyleSheet.absoluteFill, { justifyContent: 'flex-end', padding: 10 }]} colors={['transparent', colors.overlay]}>
          <Icon name={ikon} size={21} color={colors.text} />
        </LinearGradient>
      </View>
      <T size={13} weight="medium">{tittel}</T>
    </Pressable>
  );
}

function Prosjekt({ tittel, ikon, href, farge, children }: Lenkevalg & { farge: string; children: ReactNode }) {
  return (
    <Pressable onPress={go(href)} accessibilityRole="link" accessibilityLabel={tittel} style={({ pressed }) => [s.tredel, { opacity: pressed ? 0.7 : 1 }]}>
      <LinearGradient colors={[farge, colors.card2]} style={s.prosjekt}>
        {children || <Icon name={ikon} size={30} color={colors.text} />}
      </LinearGradient>
      <T weight="medium" size={13}>{tittel}</T>
    </Pressable>
  );
}

function Snarvei({ tittel, ikon, href, farge }: Lenkevalg & { farge: string }) {
  return (
    <Pressable onPress={go(href)} accessibilityRole="link" style={({ pressed }) => [s.snarvei, { opacity: pressed ? 0.7 : 1 }]}>
      <Icon name={ikon} size={20} color={farge} />
      <T size={13} weight="medium" style={{ flex: 1 }}>{tittel}</T>
    </Pressable>
  );
}

function Lenke({ tittel, ikon, href, info }: Lenkevalg & { info?: string }) {
  const fold = useFold();
  return (
    <Pressable onPress={go(href)} accessibilityRole="link" style={({ pressed }) => [s.lenke, fold && { paddingHorizontal: 16, minHeight: 48, backgroundColor: colors.card, borderBottomWidth: 0 }, { opacity: pressed ? 0.7 : 1 }]}>
      <Icon name={ikon} size={19} color={fold ? "#ffb49f" : colors.silver} />
      <T size={14} weight="medium" style={{ flex: 1 }}>{tittel}</T>
      {info ? <T size={12} color={colors.gold}>{info}</T> : null}
      <Icon name="chevronRight" size={16} color={colors.faint} />
    </Pressable>
  );
}

function BigCard({ title, subtitle, size, onPress, children, flush }: { title: string; subtitle?: string; size: number; onPress: () => void; children: ReactNode; flush?: boolean }) {
  return (
    <Pressable onPress={onPress} style={(st) => [{ width: size, gap: 8 }, st.pressed && { opacity: 0.75 }]} accessibilityRole="link" accessibilityLabel={title}>
      <View style={[s.big, { width: size, height: size }, !flush && { padding: 8 }]}>{children}</View>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8, paddingHorizontal: 4 }}>
        <T size={15.5} weight="semibold" numberOfLines={2} style={{ flexShrink: 1 }}>{title}</T>
        {subtitle ? <T size={12} mono color={colors.faint} numberOfLines={1}>{subtitle}</T> : null}
      </View>
    </Pressable>
  );
}

function Placeholder({ icon }: { icon: IconName }) {
  return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><Icon name={icon} size={30} color={colors.faint} /></View>;
}

/** Kartet over stedet med flest bilder. Trykk går til kartsiden (kartet selv tar ikke imot trykk). */
function PlaceMap({ lat: place, size }: { lat: { city: string; cover?: string | null }; size: number }) {
  const markers = useQuery(() => api.markers(), []);
  const first = markers.data?.find((m) => m.id === place.cover) ?? markers.data?.[0];
  if (!first) return place.cover ? <AssetImage id={place.cover} /> : null;
  return (
    <View style={{ flex: 1 }} pointerEvents="none">
      <MiniMap lat={first.lat} lon={first.lon} height={size} zoom={7} framed={false} />
    </View>
  );
}

/** «På denne enheten»: de nyeste bildene på telefonen (bare når appen allerede har tilgang). På web: last opp. */
function DeviceTiles({ size }: { size: number }) {
  const colors = useFarger();
  const [uris, setUris] = useState<string[] | null>(null);
  useFocusEffect(useCallback(() => {
    if (Platform.OS === 'web') return;
    let alive = true;
    (async () => {
      try {
        const ML = require('expo-media-library/legacy') as typeof import('expo-media-library/legacy');
        const p = await ML.getPermissionsAsync(false, ['photo']);
        if (!p.granted) { if (alive) setUris([]); return; }
        const page = await ML.getAssetsAsync({ first: 4, mediaType: [ML.MediaType.photo], sortBy: [[ML.SortBy.creationTime, false]] });
        if (alive) setUris(page.assets.map((a) => a.uri));
      } catch { if (alive) setUris([]); }
    })();
    return () => { alive = false; };
  }, []));
  if (Platform.OS === 'web' || !uris?.length) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8 }}>
        <View style={[s.deviceIcon, { backgroundColor: colors.accentSoft }]}><Icon name={Platform.OS === 'web' ? 'upload' : 'phone'} size={26} color={colors.accent} /></View>
        <T size={12} color={colors.dim} style={{ textAlign: 'center', maxWidth: size - 30 }}>{Platform.OS === 'web' ? 'Fra datamaskinen' : 'Se bilder og videoer'}</T>
      </View>
    );
  }
  return (
    <View style={s.mosaic}>
      {uris.map((u) => <View key={u} style={s.mosaicCell}><Image cachePolicy="none" source={{ uri: u }} style={{ width: '100%', height: '100%' }} /></View>)}
    </View>
  );
}

const s = StyleSheet.create({
  rad: { flexDirection: 'row', gap: 10 },
  tredel: { flex: 1, minWidth: 0, gap: 8 },
  omslag: { width: '100%', aspectRatio: 1.12, maxHeight: 180, borderRadius: 17, overflow: 'hidden' },
  prosjekt: { height: 90, alignItems: 'center', justifyContent: 'center', borderRadius: 17 },
  tv: { width: 68, height: 44, padding: 3, paddingBottom: 5, backgroundColor: colors.silver, borderRadius: 6, overflow: 'hidden' },
  portrett: { flexDirection: 'row', paddingLeft: 9 },
  ansikt: { marginLeft: -9, borderWidth: 2, borderColor: colors.plum, borderRadius: 21 },
  bok: { width: 42, height: 54, padding: 3, paddingLeft: 6, borderRadius: 3, backgroundColor: colors.sand, borderLeftWidth: 3, borderColor: colors.goldDeep, transform: [{ rotate: '9deg' }] },
  snarvei: { flex: 1, flexDirection: 'row', gap: 10, padding: 13, minHeight: 58, alignItems: 'center', borderRadius: 16, backgroundColor: colors.card2 },
  lenke: { minHeight: 54, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 6, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.line },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 12, height: 54, paddingHorizontal: 16, borderRadius: 18, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line },
  big: { borderRadius: 22, overflow: 'hidden', backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line },
  faces: { flex: 1, flexDirection: 'row', flexWrap: 'wrap' },
  mosaic: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  mosaicCell: { width: '48%', flexGrow: 1, height: '48%', borderRadius: 12, overflow: 'hidden', backgroundColor: colors.card2 },
  placeLabel: { position: 'absolute', left: 12, top: 12, right: 12, flexDirection: 'row', alignItems: 'center', gap: 5 },
  deviceIcon: { width: 54, height: 54, borderRadius: 27, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' },
});

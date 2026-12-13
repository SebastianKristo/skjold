import { useEffect, useState, type ReactNode } from 'react';
import { Image, Platform, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Pressable } from '../../../src/components/Trykk';
import { router } from 'expo-router';
import { api } from '../../../src/api';
import { useBackupStatus } from '../../../src/backup/engine';
import { AppvelgerKnapp } from '../../../src/components/Appvelger';
import { Icon, type IconName } from '../../../src/components/Icon';
import { SKRIFT, hentApper } from '../../../src/components/TopBar';
import { ipadOppsettMulig, useBottomInset, useSidebarLayout, useSidepanelPlass } from '../../../src/components/layout';
import { memoryTitle, useMemories } from '../../../src/components/Memories';
import { MiniMap } from '../../../src/components/MiniMap';
import { FaceAvatar, MeAvatar } from '../../../src/components/SkjoldRing';
import { AssetImage } from '../../../src/components/Thumb';
import { Card, Header, Kicker, Row, T } from '../../../src/components/ui';
import { count } from '../../../src/format';
import { useApiVersion, useQuery } from '../../../src/hooks';
import { kartTilgjengelig } from '../../../src/kart';
import { colors } from '../../../src/theme';
import { useGodkjenn } from '../../../src/godkjenn';

const go = (p: string) => () => router.navigate(p as never);

/**
 * Bibliotek-fanen: kort for Favoritter, Arkivert, Delte lenker og Papirkurv; så Personer (2×2 ansikter), Steder
 * (kart), På denne enheten og Minner, og til slutt Mapper, Videoer, backup og innstillingene.
 */
export default function Library() {
  useApiVersion();
  const b = useBackupStatus();
  const gk = useGodkjenn();
  const { width } = useWindowDimensions();
  const sidebar = useSidebarLayout();
  const plass = useSidepanelPlass();
  const bottom = useBottomInset();
  const ex = useQuery(() => api.explore(), []);
  const mem = useMemories();
  // iPad: sidepanelet sier selv hvor mye plass det tar. Web og Android: den faste sidemenyen.
  const avail = Math.min((ipadOppsettMulig ? width - plass : sidebar ? width - 318 : width) - 32, 1100);
  const bigCols = avail >= 700 ? 4 : 2;
  const smallCols = avail >= 700 ? 4 : 2;
  const big = (avail - (bigCols - 1) * 14) / bigCols;
  const small = (avail - (smallCols - 1) * 10) / smallCols;
  const backupSub = Platform.OS === 'web' ? 'Last opp bilder fra datamaskinen' : !b.enabled ? 'Av' : b.remaining ? `${b.remaining} igjen` : 'Alt er tatt vare på';

  const pills: { icon: IconName; label: string; href: string }[] = [
    { icon: 'heart', label: 'Favoritter', href: '/favoritter' },
    { icon: 'archive', label: 'Arkivert', href: '/arkiv' },
    { icon: 'link', label: 'Delte lenker', href: '/delt' },
    { icon: 'trash', label: 'Papirkurv', href: '/papirkurv' },
  ];
  const people = ex.data?.people.slice(0, 4) ?? [];
  const place = ex.data?.places[0];
  const memories = mem.data ?? [];

  return (
    <View style={{ flex: 1 }}>
      <Header
        title="Bibliotek"
        right={sidebar ? undefined : (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            {/* Telefon: appvelgeren («Skjold-tjenestene») ved siden av profilbildet. */}
            <AppvelgerKnapp hent={hentApper} skrift={SKRIFT} />
            <Pressable onPress={go('/innstillinger')} accessibilityRole="button" accessibilityLabel="Konto og innstillinger"><MeAvatar size={38} /></Pressable>
          </View>
        )}
      />
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: bottom + 24 }}>
        <View style={{ paddingHorizontal: 16, maxWidth: 1132, width: '100%' }}>
          <View style={s.wrap}>
            {pills.map((p) => (
              <Pressable key={p.href} onPress={go(p.href)} style={(st) => [s.pill, { width: small }, st.pressed && { opacity: 0.7 }, (st as { hovered?: boolean }).hovered && { borderColor: colors.lineStrong }]} accessibilityRole="link">
                <Icon name={p.icon} size={19} color={colors.text} />
                <T size={14.5} weight="medium" numberOfLines={1}>{p.label}</T>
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

            <BigCard title={Platform.OS === 'web' ? 'Last opp' : 'På denne enheten'} subtitle={Platform.OS === 'web' ? undefined : backupSub} size={big} onPress={go('/backup')}>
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

          <Card style={{ marginTop: 22 }}>
            <Row icon="lock" title="Låste mapper og mapper" subtitle="Bilder bak passord eller PIN-kode, og bildene etter mappen de ligger i på serveren" onPress={go('/mapper')} />
            <Row icon="video" title="Videoer" onPress={go('/videoer')} />
            <Row icon="live" title="Levende bilder" subtitle="Bilder med bevegelse fra iPhone, Pixel og Samsung" onPress={go('/levende')} />
            <Row icon="screenshot" title="Skjermbilder" subtitle="Bilder av skjermen fra telefonen og datamaskinen" onPress={go('/skjermbilder')} />
            <Row icon="map" title="Kart" subtitle="Hvor bildene er tatt" onPress={go('/kart')} last />
          </Card>
          <Kicker style={{ marginTop: 26, marginBottom: 10, marginLeft: 4 }}>Minner og deling</Kicker>
          <Card>
            <Row icon="slideshow" title="Skjermsparer" subtitle="«På denne dagen» på Skjold-enhetene og TV-en" onPress={go('/skjermsparere')} />
            <Row icon="people" title="Automatisk deling" subtitle="Del alle bilder av noen med familien, av seg selv" onPress={go('/autodeling')} />
            <Row icon="file" title="Fotobok" subtitle="PDF av et album eller et tidsrom" onPress={go('/fotobok')} last />
          </Card>
          <Kicker style={{ marginTop: 26, marginBottom: 10, marginLeft: 4 }}>Mer</Kicker>
          <Card>
            <Row icon="backup" title={Platform.OS === 'web' ? 'Last opp' : 'Backup'} subtitle={backupSub} onPress={go('/backup')} />
            {api.isAdmin ? <Row icon="server" title="Administrasjon" subtitle="Jobber, biblioteker, brukere, Immich-import og Skjold Cloud" onPress={go('/admin')} /> : null}
            <Row icon="lock" title="Godkjenn innlogging" subtitle={gk?.ventende.length ? `${gk.ventende.length} venter på svar` : 'Ingen venter nå · skriv inn kode'} onPress={go('/godkjenn')} />
            <Row icon="settings" title="Innstillinger" subtitle={api.user?.email} onPress={go('/innstillinger')} last />
          </Card>
        </View>
      </ScrollView>
    </View>
  );
}

function BigCard({ title, subtitle, size, onPress, children, flush }: { title: string; subtitle?: string; size: number; onPress: () => void; children: ReactNode; flush?: boolean }) {
  return (
    <Pressable onPress={onPress} style={(st) => [{ width: size, gap: 8 }, st.pressed && { opacity: 0.75 }]} accessibilityRole="link" accessibilityLabel={title}>
      <View style={[s.big, { width: size, height: size }, !flush && { padding: 8 }]}>{children}</View>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8, paddingHorizontal: 4 }}>
        <T size={15.5} weight="semibold" numberOfLines={1} style={{ flexShrink: 1 }}>{title}</T>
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
  // Uten kart (Android uten Google Maps-nøkkel): vis forsidebildet til stedet.
  if (!first || !kartTilgjengelig) return place.cover ? <AssetImage id={place.cover} /> : null;
  return (
    <View style={{ flex: 1 }} pointerEvents="none">
      <MiniMap lat={first.lat} lon={first.lon} height={size} zoom={7} framed={false} />
    </View>
  );
}

/** «På denne enheten»: de nyeste bildene på telefonen (bare når appen allerede har tilgang). På web: last opp. */
function DeviceTiles({ size }: { size: number }) {
  const [uris, setUris] = useState<string[] | null>(null);
  useEffect(() => {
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
  }, []);
  if (Platform.OS === 'web' || !uris?.length) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8 }}>
        <View style={s.deviceIcon}><Icon name={Platform.OS === 'web' ? 'upload' : 'phone'} size={26} color={colors.accent} /></View>
        <T size={12} color={colors.dim} style={{ textAlign: 'center', maxWidth: size - 30 }}>{Platform.OS === 'web' ? 'Fra datamaskinen' : 'Velg album for backup'}</T>
      </View>
    );
  }
  return (
    <View style={s.mosaic}>
      {uris.map((u) => <View key={u} style={s.mosaicCell}><Image source={{ uri: u }} style={{ width: '100%', height: '100%' }} /></View>)}
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 12, height: 54, paddingHorizontal: 16, borderRadius: 18, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line },
  big: { borderRadius: 22, overflow: 'hidden', backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line },
  faces: { flex: 1, flexDirection: 'row', flexWrap: 'wrap' },
  mosaic: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  mosaicCell: { width: '48%', flexGrow: 1, height: '48%', borderRadius: 12, overflow: 'hidden', backgroundColor: colors.card2 },
  placeLabel: { position: 'absolute', left: 12, top: 12, right: 12, flexDirection: 'row', alignItems: 'center', gap: 5 },
  deviceIcon: { width: 54, height: 54, borderRadius: 27, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' },
});

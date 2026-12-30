import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Linking, FlatList, Platform, StyleSheet, View, useWindowDimensions } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '../../../src/api';
import type { Cluster } from '../../../src/cluster';
import { useBottomInset, useMarg, useSidebarLayout } from '../../../src/components/layout';
import { KartUtforsker } from '../../../src/components/KartUtforsker';
import { PhotoMap } from '../../../src/components/PhotoMap';
import { Thumb } from '../../../src/components/Thumb';
import { ErrorView, IconButton, Loading, T } from '../../../src/components/ui';
import { plural } from '../../../src/format';
import { useIsWide, useQuery } from '../../../src/hooks';
import * as Location from 'expo-location';
import { finnMeg, type kartutsnitt } from '../../../src/minPosisjon';
import { confirm } from '../../../src/components/Dialog';
import { useFarger } from '../../../src/Palett';
import { toast, setViewerList } from '../../../src/store';
import { colors, space } from '../../../src/theme';
import type { Asset } from '../../../src/types';

/** Kart-fanen: hvor bildene er tatt. Trykk på en klynge for å se bildene der. */
export default function MapScreen() {
  const q = useQuery(() => api.markers(), []);
  const [sel, setSel] = useState<Cluster | null>(null);
  const colors = useFarger();
  const [maal, settMaal] = useState<ReturnType<typeof kartutsnitt>>(null);
  const [leter, settLeter] = useState(false);
  const forsok = useRef(0);
  useFocusEffect(useCallback(() => () => {
    forsok.current++;
    settMaal(null);
    settLeter(false);
  }, []));

  const sentrer = async () => {
    if (leter) return;
    const nr = ++forsok.current;
    settLeter(true);
    const resultat = await finnMeg({
      tjenester: Location.hasServicesEnabledAsync,
      tilgang: Location.requestForegroundPermissionsAsync,
      hent: () => Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }),
    });
    if (nr !== forsok.current) return;
    settLeter(false);
    if (resultat === 'nektet') {
      if (await confirm('Gi tilgang til posisjonen', 'Tillat stedstilgang mens du bruker Skjold Bilder, og trykk på sikteknappen igjen.', { ok: 'Åpne innstillinger' })) {
        await Linking.openSettings().catch(() => toast('Kunne ikke åpne innstillingene'));
      }
    } else if (resultat === 'av') {
      toast('Slå på stedstjenester på enheten og prøv igjen');
    } else if (!resultat) {
      toast('Fant ikke posisjonen din. Prøv igjen.');
    } else {
      setSel(null);
      settMaal(resultat);
    }
  };
  const insets = useSafeAreaInsets();
  const sidebar = useSidebarLayout();
  const wide = useIsWide();
  const bottom = useBottomInset();
  const { width } = useWindowDimensions();
  const marg = useMarg();

  // Kartutforskeren velger systemkart på mobil og klode på nett. Fold-forhåndsvisningen bruker åpne kartruter.
  if ((Platform.OS !== 'web' || process.env.EXPO_PUBLIC_FOLD_OPPSETT !== '1') && q.data && !q.error) {
    return <KartUtforsker markers={q.data} maal={maal} sentrer={sentrer} leter={leter} />;
  }

  const assets: Asset[] = (sel?.ids ?? []).map((id) => ({ id, type: 'image', takenAt: '', isFavorite: false, isArchived: false, isTrashed: false }));
  const panelW = wide ? 340 : width;
  const cols = wide ? 3 : 4;
  const cell = (panelW - 24) / cols;

  const open = (a: Asset) => {
    setViewerList(assets);
    router.push(`/bilde/${encodeURIComponent(a.id)}` as never);
  };

  return (
    <View style={{ flex: 1, flexDirection: wide ? 'row' : 'column' }}>
      <View style={{ flex: 1 }}>
        {q.loading && !q.data ? <Loading label="Henter kartet …" /> : q.error ? <ErrorView message={q.error} onRetry={q.reload} /> : (
          <PhotoMap markers={q.data ?? []} onSelect={setSel} maal={maal} panelAapent={!!sel && !wide} />
        )}
        {/* Tittelen står med samme marg som tittelen på de andre sidene (oppsett.marg på iPad). */}
        <View pointerEvents="box-none" style={[s.top, { top: Math.max(space.md, (sidebar ? space.sm : insets.top) + space.sm), left: marg, right: marg }]}>
          <View style={s.title}>
            <T weight="semibold" size={16}>Kart</T>
            {q.data ? <T size={12} mono color={colors.dim}>{plural(q.data.length, 'bilde', 'bilder')} med sted</T> : null}
          </View>
          {Platform.OS !== 'web' && q.data && !q.error ? (
            leter ? <View style={[s.round, { width: 44, height: 44, justifyContent: 'center' }]}><ActivityIndicator color={colors.accent} accessibilityLabel="Finner posisjonen din" /></View>
              : <IconButton icon="locate" label="Gå til min posisjon" onPress={sentrer} color={maal ? colors.accent : colors.text} style={s.round} />
          ) : null}
        </View>
      </View>
      {sel ? (
        <View style={[wide ? s.side : [s.sheet, { marginBottom: bottom }], { width: wide ? panelW : undefined }]}>
          <View style={s.sheetHead}>
            <T weight="semibold" size={15} style={{ flex: 1 }}>{plural(sel.ids.length, 'bilde', 'bilder')} her</T>
            <IconButton icon="close" label="Lukk" onPress={() => setSel(null)} />
          </View>
          <FlatList
            data={assets}
            key={cols}
            numColumns={cols}
            keyExtractor={(a) => a.id}
            contentContainerStyle={{ paddingHorizontal: 12, paddingBottom: 12 }}
            renderItem={({ item }) => <Thumb asset={item} size={cell} onPress={open} />}
          />
        </View>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  top: { position: 'absolute', flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' },
  title: { backgroundColor: 'rgba(20,20,21,0.92)', borderRadius: 14, borderWidth: 1, borderColor: colors.line, paddingHorizontal: 14, paddingVertical: 8, ...(Platform.OS === 'web' ? { marginLeft: 34 + space.sm } : {}) }, // web: plass til zoomknappene (34 brede) fra Leaflet
  round: { backgroundColor: 'rgba(20,20,21,0.92)', borderWidth: 1, borderColor: colors.line },
  side: { backgroundColor: colors.card, borderLeftWidth: 1, borderLeftColor: colors.line },
  sheet: { height: '42%', backgroundColor: colors.card, borderTopLeftRadius: 18, borderTopRightRadius: 18, borderTopWidth: 1, borderColor: colors.line },
  sheetHead: { flexDirection: 'row', alignItems: 'center', paddingLeft: 16, paddingRight: 6, height: 52 },
});

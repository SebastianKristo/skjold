import { useState } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Pressable } from '../../src/components/Trykk';
import { Glød, StorTittel } from '../../src/hjem';
import { malBilde, maler, ny, status } from '../../src/kontor';
import { HvorLagresValg, useHvorLagres } from '../../src/hvorLagres';
import { useHent } from '../../src/hooks';
import { erTom, kategorier, type Mal } from '../../src/logikk/maler';
import { SLAG } from '../../src/logikk/filtyper';
import { Piller } from '../../src/redigering/glass';
import { Feil, Ikon, Laster, T } from '../../src/ui';
import { colors, WIDE } from '../../src/theme';
import { ETT_PROGRAM, VARIANT } from '../../src/variant';
import { FANELUFT, nyTekst } from '../../src/komponenter';

/**
 * «Ny»: stor tittel, kategoripiller (Alle, Anbefalt, Brev …) og en rad med maler per kategori med «Se alle». Første
 * kort er et tomt dokument med +. Et trykk lager filen i Min Drive og åpner den med en gang (navnet kan endres i
 * Drive). Malene er Skjolds egne, fra Drive (GET /api/kontor/maler).
 */
export default function NyFane() {
  const inn = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const m = useHent(async () => (await Promise.all(VARIANT.slag.map((s) => maler(s)))).flat());
  const [valgt, setValgt] = useState('alle');
  const [lager, setLager] = useState<string | null>(null);
  const [feil, setFeil] = useState('');
  // «Lagres i»: Skjold Drive eller bare på denne enheten (når Drive har midlertidige filer).
  const k = useHent(status);
  const [hvor, setHvor] = useHvorLagres();
  const støtte = Boolean(k.data?.lagring);
  const bred = width >= WIDE;
  const kant = bred ? 32 : 18;
  const rader = kategorier(m.data ?? [], VARIANT.slag);
  const kategori = rader.find((k) => k.id === valgt);
  const kort = bred ? 168 : 150;

  const lag = async (mal: Mal) => {
    if (lager) return;
    setFeil('');
    setLager(mal.id);
    try { await ny(mal, '/', undefined, { midlertidig: støtte && hvor === 'enhet' }); } catch (e) { setFeil((e as Error).message); } finally { setLager(null); }
  };

  const malKort = (mal: Mal, bredde: number) => (
    <MalKort key={`${mal.id}`} mal={mal} bredde={bredde} lager={lager === mal.id} onPress={() => void lag(mal)} />
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <Glød høyde={inn.top + 260} />
      <ScrollView style={{ flex: 1 }} contentInsetAdjustmentBehavior="never"
        refreshControl={<RefreshControl refreshing={false} onRefresh={() => void m.last()} tintColor={colors.accent} />}
        contentContainerStyle={{ paddingTop: inn.top + 8, paddingBottom: inn.bottom + FANELUFT }}>
        <View style={{ paddingHorizontal: kant }}><StorTittel tittel="Ny" /></View>
        <View style={{ marginTop: 16 }}>
          <Piller kant={kant} verdi={kategori ? valgt : 'alle'} onEndre={setValgt}
            valg={[{ id: 'alle', tittel: 'Alle' }, ...rader.map((k) => ({ id: k.id, tittel: k.tittel }))]} />
        </View>
        {støtte ? (
          <View style={{ paddingHorizontal: kant, marginTop: 14 }}>
            <HvorLagresValg verdi={hvor} onEndre={setHvor} forklaring={hvor === 'enhet'} />
          </View>
        ) : null}
        <View style={{ paddingHorizontal: kant, marginTop: 8 }}><Feil tekst={feil || m.feil} /></View>
        {m.laster && !m.data ? <View style={{ height: 240 }}><Laster /></View> : kategori ? (
          // Én kategori: alle malene i et rutenett.
          <View style={{ paddingHorizontal: kant, marginTop: 18, flexDirection: 'row', flexWrap: 'wrap', gap: 14 }}>
            {kategori.maler.map((x) => malKort(x, rutenettBredde(width, kant, x)))}
          </View>
        ) : rader.map((k) => (
          <View key={k.id} style={{ marginTop: 26 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: kant, marginBottom: 14 }}>
              <T size={22} weight="bold" accessibilityRole="header" style={{ letterSpacing: -0.5 }}>{k.tittel}</T>
              {k.maler.length > 2 ? (
                <Pressable onPress={() => setValgt(k.id)} accessibilityRole="button" accessibilityLabel={`Se alle: ${k.tittel}`} hitSlop={8}>
                  <T size={16} weight="semibold" color={colors.accent}>Se alle</T>
                </Pressable>
              ) : null}
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: kant, gap: 14 }}>
              {k.maler.map((x) => malKort(x, x.slag === 'presentasjon' ? kort * 1.45 : kort))}
            </ScrollView>
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

function rutenettBredde(skjerm: number, kant: number, mal: Mal) {
  const innhold = Math.min(skjerm, 1100) - kant * 2;
  const pres = mal.slag === 'presentasjon';
  const kol = Math.max(pres ? 1 : 2, Math.floor(innhold / (pres ? 240 : 170)));
  return Math.floor((innhold - (kol - 1) * 14) / kol);
}

/** En mal som en side (A4, presentasjoner 16:9) med navnet under. Den tomme har en stor + i gull. */
function MalKort({ mal, bredde, lager, onPress }: { mal: Mal; bredde: number; lager: boolean; onPress: () => void }) {
  const pres = mal.slag === 'presentasjon';
  const tom = erTom(mal);
  const bilde = tom ? null : malBilde(mal);
  const navn = tom ? (ETT_PROGRAM ? 'Tomt' : nyTekst(mal.slag)) : mal.navn;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={tom ? nyTekst(mal.slag) : `Ny fra malen ${mal.navn}`}
      style={(p) => [{ width: bredde, gap: 8 }, p.pressed && { opacity: 0.8, transform: [{ scale: 0.97 }] }]}>
      <View style={{ width: bredde, aspectRatio: pres ? 16 / 9 : 210 / 297, borderRadius: 14, overflow: 'hidden',
        backgroundColor: tom ? colors.card2 : colors.paper, borderWidth: tom ? 1.5 : StyleSheet.hairlineWidth, borderColor: tom ? colors.accentDeep : colors.lineStrong,
        alignItems: 'center', justifyContent: 'center' }}>
        {tom ? <Ikon navn="pluss" size={bredde * 0.32} color={colors.accent} strek={1.6} />
          : bilde ? <Image source={{ uri: bilde }} style={StyleSheet.absoluteFill} contentFit="cover" contentPosition="top" transition={150} /> : null}
        {lager ? <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.35)', alignItems: 'center', justifyContent: 'center' }]}><ActivityIndicator color="#fff" /></View> : null}
      </View>
      <T size={14} weight="semibold" numberOfLines={1}>{navn}</T>
      {!ETT_PROGRAM && !tom ? <T size={12} color={colors.dim} numberOfLines={1}>{SLAG[mal.slag].navn}</T> : null}
    </Pressable>
  );
}

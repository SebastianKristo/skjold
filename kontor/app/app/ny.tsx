import { useState } from 'react';
import { ScrollView, View, useWindowDimensions } from 'react-native';
import { Pressable } from '../src/components/Trykk';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MalSide, nyTekst } from '../src/komponenter';
import { maler, ny, status } from '../src/kontor';
import { HvorLagresValg, useHvorLagres } from '../src/hvorLagres';
import { useHent } from '../src/hooks';
import { SLAG, type Slag } from '../src/logikk/filtyper';
import { visSti } from '../src/logikk/innkommende';
import { standardNavn, type Mal } from '../src/logikk/maler';
import { Feil, Felt, FilIkon, harGlass, Knapp, Laster, T } from '../src/ui';
import { colors } from '../src/theme';
import { ETT_PROGRAM, HOVEDSLAG, VARIANT } from '../src/variant';

/**
 * «Ny»: velg Dokument, Regneark eller Presentasjon og en mal, gi filen et navn og opprett. I appene med ett program
 * (Skjold Dokument osv.) er det bare malene til det programmet, uten velgeren.
 */
export default function Ny() {
  const p = useLocalSearchParams<{ slag?: string; mappe?: string }>();
  const inn = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [slag, setSlag] = useState<Slag>(VARIANT.slag.find((s) => s === p.slag) ?? HOVEDSLAG);
  const mappe = p.mappe || '/';
  const m = useHent(() => maler(slag), [slag]);
  const [valgt, setValgt] = useState<Mal | null>(null);
  const [navn, setNavn] = useState('');
  const [feil, setFeil] = useState('');
  const [opptatt, setOpptatt] = useState(false);
  const k = useHent(status);
  const [hvor, setHvor] = useHvorLagres();
  const midlertidig = Boolean(k.data?.lagring) && hvor === 'enhet';
  const mal = valgt && valgt.slag === slag ? valgt : m.data?.[0] ?? null;
  const kolonner = Math.max(2, Math.floor((Math.min(width, 900) - 36) / (slag === 'presentasjon' ? 190 : 128)));
  const bredde = Math.floor((Math.min(width, 900) - 36 - (kolonner - 1) * 14) / kolonner / (slag === 'presentasjon' ? 1.5 : 1));

  const opprett = async () => {
    if (!mal) return;
    setFeil('');
    setOpptatt(true);
    try {
      await ny(mal, mappe, navn, { midlertidig });
      router.back();
    } catch (e) {
      setFeil((e as Error).message);
    } finally {
      setOpptatt(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: harGlass ? 'transparent' : colors.bg }}>
      <ScrollView contentContainerStyle={{ padding: 18, paddingTop: 22, paddingBottom: 24, maxWidth: 900, width: '100%', alignSelf: 'center' }}>
        <T size={26} weight="bold" style={{ letterSpacing: -0.6 }}>{ETT_PROGRAM ? nyTekst(slag) : 'Ny'}</T>
        <T size={12.5} mono color={colors.dim} style={{ marginTop: 4 }}>{midlertidig ? 'Bare på denne enheten' : `I ${visSti(mappe)}`}</T>
        {ETT_PROGRAM ? null : <View style={{ flexDirection: 'row', gap: 6, marginTop: 16, padding: 4, borderRadius: 14, backgroundColor: colors.card2, borderWidth: 1, borderColor: colors.line }}>
          {VARIANT.slag.map((s) => (
            <Pressable key={s} onPress={() => setSlag(s)} accessibilityRole="tab" accessibilityState={{ selected: s === slag }}
              style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, height: 40, borderRadius: 10, backgroundColor: s === slag ? colors.card3 : 'transparent' }}>
              <FilIkon slag={s} size={24} />
              <T size={13} weight={s === slag ? 'semibold' : 'regular'} color={s === slag ? colors.text : colors.dim} numberOfLines={1}>{SLAG[s].navn}</T>
            </Pressable>
          ))}
        </View>}
        <T size={15} weight="semibold" style={{ marginTop: 22, marginBottom: 12 }}>Maler</T>
        {m.data ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14 }}>
            {m.data.map((x) => <MalSide key={x.id} mal={x} bredde={bredde} valgt={mal?.id === x.id} onPress={() => setValgt(x)} />)}
          </View>
        ) : <View style={{ height: 200 }}><Laster /></View>}
        {k.data?.lagring ? <View style={{ marginTop: 22 }}><HvorLagresValg verdi={hvor} onEndre={setHvor} /></View> : null}
        <View style={{ marginTop: 22 }}>
          <Felt etikett="Navn" value={navn} onChangeText={setNavn} placeholder={mal ? standardNavn(mal) : ''} returnKeyType="done" onSubmitEditing={() => void opprett()} />
        </View>
      </ScrollView>
      <View style={{ flexDirection: 'row', gap: 10, padding: 18, paddingBottom: inn.bottom + 14, ...(harGlass ? null : { borderTopWidth: 1, borderTopColor: colors.line, backgroundColor: colors.card }) }}>
        <View style={{ flex: 1 }}><Feil tekst={feil} /></View>
        <Knapp variant="flate" tittel="Avbryt" onPress={() => router.back()} style={{ height: 44 }} />
        <Knapp tittel="Opprett" laster={opptatt} disabled={!mal} onPress={() => void opprett()} style={{ height: 44 }} />
      </View>
    </View>
  );
}

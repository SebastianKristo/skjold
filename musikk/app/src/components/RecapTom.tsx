import { useFarger } from '../tema';
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '../api';
import { Icon, type IconName } from './Icon';
import { Fade, Ribbon } from './RecapArt';
import { SkjoldMark } from './SkjoldMark';
import { Pressable } from './Trykk';
import { Button, T } from './ui';

const SVART = '#060608';
const KOMMER: { icon: IconName; navn: string; tekst: string }[] = [
  { icon: 'headphones', navn: 'Tiden din', tekst: 'Minutter og den største dagen' },
  { icon: 'person', navn: 'Artistene', tekst: 'Hvem du hørte mest på' },
  { icon: 'disc', navn: 'Sangene', tekst: 'De du kom tilbake til' },
  { icon: 'sparkle', navn: 'Musikkalderen', tekst: 'Tiåret du hører hjemme i' },
];

const lukk = () => (router.canGoBack() ? router.back() : router.replace('/'));

/** Recap før det er spilt noe: hva som kommer, og en vei videre. */
export function RecapTom({ label, year, month }: { label: string; year: number; month?: number }) {
  const colors = useFarger();
  const insets = useSafeAreaInsets();
  const { width: w, height: h } = useWindowDimensions();
  const bred = w >= 700;
  const navn = label.toLowerCase();
  const naa = new Date();
  const ferdig = year < naa.getFullYear() || (month != null && year === naa.getFullYear() && month < naa.getMonth() + 1);
  // Har du et fjorår å se på, er det bedre enn en tom side.
  const [fjor, setFjor] = useState(false);
  useEffect(() => {
    let med = true;
    setFjor(false);
    api.recap(year - 1).then((r) => { if (med) setFjor(r.plays > 0); }).catch(() => undefined);
    return () => { med = false; };
  }, [year]);

  return (
    <View style={s.side}>
      <Ribbon width={w} height={h} path={[[-0.25, 0.1], [0.4, -0.12], [0.55, 0.5], [1.3, 0.12]]} front={['#56E1FF', '#2C6BFF', '#4B2BFF', '#8A2BE2']} back={['#0B1A66', '#141A8C', '#1E0F6B', '#12083F']} thickness={bred ? 0.26 : 0.3} twists={2} />
      <Fade width={w} height={h} color={SVART} from={0.08} to={0.46} />
      <ScrollView contentContainerStyle={[s.rull, { paddingTop: insets.top + (bred ? 120 : 96), paddingBottom: insets.bottom + 28 }]}>
        <View style={s.kolonne}>
          <SkjoldMark size={36} />
          <View style={{ gap: 10 }}>
            <T weight="extrabold" size={bred ? 52 : 38} style={{ lineHeight: bred ? 56 : 42 }} accessibilityRole="header">Recap {navn}</T>
            <T size={bred ? 18 : 16} color="rgba(255,255,255,0.78)" style={{ lineHeight: bred ? 27 : 24 }}>
              {ferdig ? `Du spilte ingenting her i ${navn}.` : 'Den begynner med den første sangen du spiller. Resten fylles inn mens du lytter.'}
            </T>
          </View>
          {ferdig ? null : (
            <View style={s.rute}>
              {KOMMER.map((k) => (
                <View key={k.navn} style={s.kort}>
                  <Icon name={k.icon} size={20} color={colors.gold} />
                  <View style={{ gap: 2 }}>
                    <T weight="bold" size={15}>{k.navn}</T>
                    <T size={13} color={colors.textDim} style={{ lineHeight: 18 }}>{k.tekst}</T>
                  </View>
                </View>
              ))}
            </View>
          )}
          <View style={s.knapper}>
            <Button title="Finn noe å spille" icon="search" onPress={() => router.replace('/search')} />
            {fjor ? <Button title={`Se Recap ${year - 1}`} variant="secondary" onPress={() => router.replace(`/recap?year=${year - 1}`)} /> : null}
          </View>
        </View>
      </ScrollView>
      <Pressable onPress={lukk} hitSlop={8} style={[s.lukk, { top: insets.top + 16 }]} accessibilityRole="button" accessibilityLabel="Lukk Recap">
        <Icon name="close" size={20} color="#fff" />
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  side: { flex: 1, backgroundColor: SVART },
  rull: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: 24 },
  kolonne: { width: '100%', maxWidth: 560, alignSelf: 'center', gap: 24 },
  rute: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  kort: { flexGrow: 1, flexBasis: '46%', minWidth: 140, gap: 12, padding: 16, borderRadius: 16, backgroundColor: 'rgba(24,24,28,0.86)' },
  knapper: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  lukk: { position: 'absolute', right: 16, width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.45)' },
});

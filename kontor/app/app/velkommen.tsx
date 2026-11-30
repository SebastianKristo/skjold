import { ScrollView, View, useWindowDimensions } from 'react-native';
import { router } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FilIkon, Ikon, Knapp, KontorMerke, Ordmerke, SkjoldMerke, T } from '../src/ui';
import { colors } from '../src/theme';

const PUNKTER: [ 'dokument' | 'regneark' | 'presentasjon', string][] = [
  ['dokument', 'Dokument: brev, CV og notater, også .docx'],
  ['regneark', 'Regneark: budsjett og lister, også .xlsx'],
  ['presentasjon', 'Presentasjon: lysbilder, også .pptx'],
];

/** Velkomstskjermen før innlogging. */
export default function Velkommen() {
  const inn = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const bred = width >= 820;
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <LinearGradient colors={['rgba(240,196,106,0.26)', 'rgba(122,140,255,0.08)', colors.bg]} start={{ x: 0, y: 0 }} end={{ x: 0.6, y: 1 }} style={{ position: 'absolute', left: 0, right: 0, top: 0, height: height * 0.7 }} />
      <ScrollView contentContainerStyle={{ flexGrow: 1, paddingTop: inn.top + 16, paddingBottom: inn.bottom + 24, paddingHorizontal: 24 }}>
        <Ordmerke size={18} />
        <View style={{ flex: 1, flexDirection: bred ? 'row' : 'column', alignItems: 'center', justifyContent: 'center', gap: bred ? 64 : 24, maxWidth: 1100, width: '100%', alignSelf: 'center' }}>
          <KontorMerke size={Math.min(bred ? 280 : width * 0.42, 280)} />
          <View style={{ width: bred ? 440 : '100%', maxWidth: 480 }}>
            <T size={bred ? 44 : 34} weight="bold" style={{ letterSpacing: bred ? -1.6 : -1.2, lineHeight: bred ? 50 : 39 }}>Dokumentene dine, på din egen server.</T>
            <T size={15} color={colors.dim} style={{ marginTop: 12, lineHeight: 22 }}>
              Skriv, regn og lag lysbilder i Skjold Drive. Del med andre og skriv sammen. Appen trenger nett: redigeringen skjer på serveren.
            </T>
            <View style={{ marginTop: 22, gap: 10 }}>
              {PUNKTER.map(([s, t]) => (
                <View key={s} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                  <FilIkon slag={s} size={32} />
                  <T size={14}>{t}</T>
                </View>
              ))}
            </View>
            <View style={{ gap: 12, marginTop: 28 }}>
              <Knapp variant="kapsel" tittel="Logg inn med Skjold" ikon={<SkjoldMerke size={15} />} onPress={() => router.push({ pathname: '/login', params: { skjold: '1' } })} />
              <Knapp variant="flate" tittel="Bruk serveradresse" ikon={<Ikon navn="server" size={19} />} onPress={() => router.push('/login')} />
            </View>
            <T size={12} color={colors.faint} style={{ marginTop: 22, textAlign: bred ? 'left' : 'center' }}>Skjold Kontor · bygger på Collabora Online og LibreOffice · MIT-lisens</T>
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

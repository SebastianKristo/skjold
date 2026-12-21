import { DomeneKnapp } from '../src/Installasjon';
import { DemoMeny } from '../src/DemoMeny';
import { FjordValg, FjordPanel, fjordBrett } from '../src/components/Fjord';
import { ScrollView, View, useWindowDimensions } from 'react-native';
import { router } from 'expo-router';
import { FjordBakgrunn } from '../src/components/Fjord';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FilIkon, Ikon, Knapp, KontorMerke, Ordmerke, T } from '../src/ui';
import { colors } from '../src/theme';
import { SkjoldLoginKnapp } from '../src/components/SkjoldLoginKnapp';
import { VARIANT } from '../src/variant';

const PUNKTER: ['dokument' | 'regneark' | 'presentasjon', string][] = [
  ['dokument', 'Dokument: brev, CV og notater, også .docx'],
  ['regneark', 'Regneark: budsjett og lister, også .xlsx'],
  ['presentasjon', 'Presentasjon: lysbilder, også .pptx'],
];

/** Punktene i appene med ett program. */
const ETT: Record<'dokument' | 'regneark' | 'presentasjon', string[]> = {
  dokument: ['Brev, CV, rapporter og notater fra maler', 'Åpner .docx, .odt, .doc, .rtf og .txt', 'Skriv sammen, del og gå tilbake til eldre versjoner'],
  regneark: ['Budsjett, timelister og lister fra maler', 'Åpner .xlsx, .ods, .xls og .csv', 'Formler, flere ark og diagrammer, sammen med andre'],
  presentasjon: ['Foredrag og lysbilder fra maler', 'Åpner .pptx, .odp og .ppt', 'Lag lysbildene sammen, og vis dem fra telefonen'],
};

/** Velkomstskjermen før innlogging. */
export default function Velkommen() {
  const inn = useSafeAreaInsets();
  const { width, height, fontScale } = useWindowDimensions();
  const { delt: bred, polstring, felt, gap } = fjordBrett(width, height, fontScale);

  const innledning = (
    <View>
      <T size={bred && felt >= 390 ? 44 : 34} weight="bold" style={{ letterSpacing: bred ? -1.6 : -1.2, lineHeight: bred ? 50 : 39 }}>{VARIANT.tittel}</T>
      <T size={15} color={colors.dim} style={{ marginTop: 12, lineHeight: 22 }}>
        {VARIANT.ingress}
      </T>
      <View style={{ marginTop: 22, gap: 10 }}>
        {(VARIANT.id === 'kontor' ? PUNKTER : ETT[VARIANT.id].map((t): (typeof PUNKTER)[number] => [VARIANT.slag[0]!, t])).map(([s, t]) => (
          <View key={t} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <FilIkon slag={s} size={32} />
            {/* flex: 1 så lange linjer brytes i stedet for å kuttes til høyre */}
            <T size={14} style={{ flex: 1, lineHeight: 20 }}>{t}</T>
          </View>
        ))}
      </View>
    </View>
  );
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <FjordBakgrunn />
      <ScrollView contentContainerStyle={{ flexGrow: 1, paddingTop: inn.top + 16, paddingBottom: inn.bottom + 24, paddingHorizontal: 24 }}>
        <Ordmerke size={18} />
        {/* flexGrow (ikke flex: 1): på små skjermer blir innholdet høyere enn skjermen og ruller, i stedet for å klemmes inn under knappene. */}
        <View style={{ flexGrow: 1, flexDirection: bred ? 'row' : 'column', alignItems: 'center', justifyContent: 'center', gap: bred ? gap : 24, paddingTop: bred ? 0 : 16, maxWidth: 1100, width: '100%', alignSelf: 'center' }}>
          {bred ? <View style={{ width: felt }}>{innledning}</View> :
            <KontorMerke size={Math.min(width * 0.42, height * 0.2, 280)} />}
          <View style={{ width: bred ? felt : '100%', maxWidth: 480 }}>
            <FjordPanel polstring={polstring}>
              {!bred && innledning}
              <View style={{ gap: 12, marginTop: bred ? 0 : 28 }}>
                <SkjoldLoginKnapp onPress={() => router.push({ pathname: '/login', params: { skjold: '1' } })} />
                <FjordValg velg={metode => router.push({ pathname: '/login', params: { skjold: '1', metode } })} />
                <Knapp variant="flate" tittel="Bruk serveradresse" ikon={<Ikon navn="server" size={19} />} onPress={() => router.push('/login')} />
              </View>
              <T size={12} color={colors.faint} style={{ marginTop: 22, textAlign: bred ? 'left' : 'center' }}>{VARIANT.navn} · bygger på Collabora Online og LibreOffice · MIT-lisens</T>
              <><DemoMeny /><DomeneKnapp /></>
            </FjordPanel>
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

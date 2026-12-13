import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { KURVE_INN, KURVE_UT, NATIVE, VARIGHET, useReduserBevegelse } from '../bevegelse';
import { avbrytDeling, useDelTilstand, type DelTilstand } from '../delFiler';
import { fremdriftTekst } from '../delFilerLogikk';
import { Glass } from './Glass';
import { Button, Progress, T } from './ui';

// Kortet nederst mens filene til «Del» lastes ned: «Gjør klar 3 av 12 …», en linje som fylles, og Avbryt.
// Ingen <Modal>: delingsarket (UIActivityViewController) skal kunne vises rett etterpå. Bildevisningen er en egen
// modal skjerm på iOS og har derfor sin egen `lokal` vert, som Dialog og Toast (se Dialog.tsx).

let lokale: number[] = [];
let nesteId = 1;
const lyttere = new Set<() => void>();
const abonner = (l: () => void) => { lyttere.add(l); return () => { lyttere.delete(l); }; };
const hent = () => lokale;

export function DelFremdrift({ lokal = false }: { lokal?: boolean }) {
  const t = useDelTilstand();
  const id = useRef(0);
  if (lokal && !id.current) id.current = nesteId++;
  useEffect(() => {
    if (!lokal) return;
    const min = id.current;
    lokale = [...lokale, min];
    lyttere.forEach((l) => l());
    return () => { lokale = lokale.filter((x) => x !== min); lyttere.forEach((l) => l()); };
  }, [lokal]);
  const liste = useSyncExternalStore(abonner, hent, hent);
  const min = lokal ? liste[liste.length - 1] === id.current : liste.length === 0;

  const insets = useSafeAreaInsets();
  const redusert = useReduserBevegelse();
  const v = useRef(new Animated.Value(0)).current;
  const [vist, setVist] = useState<DelTilstand>(t);
  if (t.fase !== 'av' && t !== vist) setVist(t);
  const synlig = t.fase !== 'av';
  useEffect(() => {
    if (synlig) {
      Animated.timing(v, { toValue: 1, duration: VARIGHET.middels, easing: KURVE_INN, useNativeDriver: NATIVE }).start();
      return;
    }
    Animated.timing(v, { toValue: 0, duration: VARIGHET.middelsUt, easing: KURVE_UT, useNativeDriver: NATIVE })
      .start(({ finished }) => { if (finished) setVist({ fase: 'av' }); });
  }, [synlig, v]);

  if (!min || vist.fase === 'av') return null;
  const y = redusert ? 0 : v.interpolate({ inputRange: [0, 1], outputRange: [12, 0] });
  const tekst = vist.fase === 'henter'
    ? fremdriftTekst(vist.ferdig, vist.totalt)
    : vist.totalt > 1 ? `${vist.totalt} filer er klare` : 'Filen er klar';
  const andel = vist.fase === 'henter' ? vist.ferdig / Math.max(1, vist.totalt) : 1;
  return (
    <View pointerEvents="box-none" style={[st.plass, { bottom: insets.bottom + 24 }]}>
      <Animated.View style={[st.bredde, { opacity: v, transform: [{ translateY: y }] }]}>
        <Glass strong radius={22} style={st.kort}>
          <View style={st.rad}>
            <View style={{ flex: 1, gap: 8 }} accessibilityLiveRegion="polite">
              <T weight="semibold" size={15}>{tekst}</T>
              <Progress value={andel} />
            </View>
            {vist.fase === 'klar' ? <Button small title="Del" icon="share" onPress={vist.del} /> : null}
            <Button small variant="secondary" title="Avbryt" onPress={avbrytDeling} />
          </View>
        </Glass>
      </Animated.View>
    </View>
  );
}

const st = StyleSheet.create({
  plass: { position: 'absolute', left: 0, right: 0, alignItems: 'center', paddingHorizontal: 12, zIndex: 1001, elevation: 1001 },
  bredde: { width: '100%', maxWidth: 440 },
  kort: { paddingHorizontal: 16, paddingVertical: 14 },
  rad: { flexDirection: 'row', alignItems: 'center', gap: 12 },
});

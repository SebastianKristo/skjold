import { ScrollView, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { Pressable } from '../components/Trykk';
import { colors } from '../theme';
import { T } from '../ui';
import { FlatKnapp, Glass } from './glass';
import type { Deler } from './Ark';

/** Høyden på stripa nederst (uten den nederste kanten på skjermen), og bredden når den står til venstre (iPad). */
export const STRIPE_HØYDE = 92;
export const STRIPE_BREDDE = 172;

/**
 * Lysbildestripa i Skjold Presentasjon: miniatyrene av lysbildene på rad nederst (på brede skjermer i en kolonne til
 * venstre), med + (nytt lysbilde) og «…» (dupliser, slett, flytt og oppsett). Et trykk på et lysbilde går dit.
 * Miniatyrene og antallet kommer fra motoren gjennom broen; uten den står bare + og «…» (motorens egen liste vises da).
 * Stripa er én glassflate (navigasjonslaget); + og «…» er vanlige knapper i den, ikke glass på glass. Miniatyrene er
 * innhold og har ikke glass.
 */
export function Lysbildestripe({ deler, miniatyrer, loddrett, bunnKant, onGå, onNy, onMeny }: {
  deler: Deler | null;
  miniatyrer: Record<number, string>;
  /** I en kolonne til venstre (iPad og brede skjermer). */
  loddrett: boolean;
  /** Plassen under stripa (hjemlinja på iPhone). */
  bunnKant: number;
  onGå: (nr: number) => void;
  onNy: () => void;
  onMeny: () => void;
}) {
  const antall = deler?.antall ?? 0;
  const kortB = loddrett ? STRIPE_BREDDE - 44 : 104;
  const kort = Array.from({ length: antall }, (_, i) => (
    <Miniatyr key={i} nr={i} bilde={miniatyrer[i]} valgt={deler?.valgt === i} bredde={kortB} visNummer={loddrett} onPress={() => onGå(i)} />
  ));
  const knapper = (
    <View style={{ flexDirection: loddrett ? 'row' : 'column', gap: 8, alignItems: 'center', justifyContent: 'center' }}>
      <FlatKnapp ikon="sett-inn" etikett="Nytt lysbilde" onPress={onNy} size={loddrett ? 40 : 36} strek={2} />
      <FlatKnapp ikon="mer" etikett="Valg for lysbildet" onPress={onMeny} size={loddrett ? 40 : 36} />
    </View>
  );

  if (loddrett) {
    return (
      <View style={{ width: STRIPE_BREDDE, paddingVertical: 8, paddingLeft: 8, paddingBottom: bunnKant + 8 }}>
        <Glass rund={24} style={{ flex: 1, paddingTop: 10 }}>
          {knapper}
          <ScrollView contentContainerStyle={{ padding: 12, gap: 12, alignItems: 'center' }} showsVerticalScrollIndicator={false}>{kort}</ScrollView>
        </Glass>
      </View>
    );
  }
  return (
    <View style={{ paddingHorizontal: 8, paddingTop: 6, paddingBottom: bunnKant + 6 }}>
      <Glass rund={26} style={{ height: STRIPE_HØYDE - 12, flexDirection: 'row', alignItems: 'center', paddingLeft: 10 }}>
        {knapper}
        {antall ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 10, gap: 10, alignItems: 'center' }}>{kort}</ScrollView>
        ) : (
          <T size={13.5} color={colors.dim} style={{ flex: 1, marginHorizontal: 12 }} numberOfLines={2}>Lysbildene står i lista i presentasjonen.</T>
        )}
      </Glass>
    </View>
  );
}

function Miniatyr({ nr, bilde, valgt, bredde, visNummer, onPress }: { nr: number; bilde?: string; valgt: boolean; bredde: number; visNummer: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`Lysbilde ${nr + 1}`} accessibilityState={{ selected: valgt }}
      style={(s) => [{ alignItems: 'center', gap: 4 }, s.pressed && { opacity: 0.8, transform: [{ scale: 0.97 }] }]}>
      <View style={{ width: bredde, aspectRatio: 16 / 9, borderRadius: 8, overflow: 'hidden', backgroundColor: colors.paper,
        borderWidth: valgt ? 2.5 : StyleSheet.hairlineWidth, borderColor: valgt ? colors.accent : colors.lineStrong, alignItems: 'center', justifyContent: 'center' }}>
        {bilde ? <Image source={{ uri: bilde }} style={StyleSheet.absoluteFill} contentFit="cover" transition={120} />
          : <T size={15} weight="semibold" mono color="#8b8b86">{nr + 1}</T>}
      </View>
      {visNummer ? <T size={12} mono color={valgt ? colors.accent : colors.dim}>{nr + 1}</T> : null}
    </Pressable>
  );
}

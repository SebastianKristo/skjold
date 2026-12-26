import { erIOS, programfarge } from './ios';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { Pressable } from '../components/Trykk';
import { colors, currentScheme } from '../theme';
import { T } from '../ui';
import { bryterPå, delTekst, lysbildeKnapper, type Handling, type Tilstander } from '../logikk/redigering';
import { FlatKnapp, Glass } from './glass';
import { RIkon } from './ikoner';
import type { Deler } from './Ark';

/** Høyden på stripa nederst (uten den nederste kanten på skjermen), og bredden når den står til venstre (iPad). */
export const STRIPE_HØYDE = 100;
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
    <View style={{ flexDirection: loddrett ? 'row' : 'column', gap: 0, alignItems: 'center', justifyContent: 'center' }}>
      <FlatKnapp ikon="sett-inn" etikett="Nytt lysbilde" onPress={onNy} size={44} strek={2} />
      <FlatKnapp ikon="mer" etikett="Valg for lysbildet" onPress={onMeny} size={44} />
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
      style={(s) => [{ alignItems: 'center', gap: 4 }, s.pressed && { opacity: 0.8 }]}>
      <View style={{ width: bredde, aspectRatio: 16 / 9, borderRadius: 8, overflow: 'hidden', backgroundColor: colors.paper,
        borderWidth: valgt ? 2.5 : StyleSheet.hairlineWidth, borderColor: valgt ? colors.accent : colors.lineStrong, alignItems: 'center', justifyContent: 'center' }}>
        {bilde ? <Image source={{ uri: bilde }} style={StyleSheet.absoluteFill} contentFit="contain" transition={120} />
          : <T size={15} weight="semibold" mono color="#8b8b86">{nr + 1}</T>}
      </View>
      {visNummer ? <T size={12} mono color={valgt ? colors.text : colors.dim}>{nr + 1}</T> : null}
    </Pressable>
  );
}

/** Høyden på raden med «Lysbilde 1 av 3» og stripa under den (iPhone). */
export const LYSBILDEPANEL_HØYDE = 44 + 92;

/**
 * Presentasjon på iPhone, under lysbildet: raden med «Lysbilde 1 av 3» til venstre og Notater og Kommentarer til høyre,
 * og miniatyrstripa (svart flate, ca. 96 × 58 pt, nummer under, det valgte lysbildet med gullramme). Til høyre en
 * loddrett strek og + (nytt lysbilde). Langt trykk på en miniatyr: valgene for lysbildet (dupliser, slett, flytt).
 * Uten Skjold-broen i motoren står bare + (motorens egen liste vises da).
 */
export function LysbildepanelTelefon({ deler, miniatyrer, tilstander, lokalt, onGå, onNy, onMeny, onHandling }: {
  deler: Deler | null;
  miniatyrer: Record<number, string>;
  tilstander: Tilstander;
  /** Brytere appen husker selv (Notater, når motoren ikke melder tilstanden). */
  lokalt: Record<string, boolean>;
  onGå: (nr: number) => void;
  onNy: () => void;
  onMeny: () => void;
  onHandling: (h: Handling, bryter?: string) => void;
}) {
  const antall = deler?.antall ?? 0;
  const mørk = currentScheme() === 'dark';
  const stripeFlate = mørk ? '#000000' : colors.card2;
  return (
    <View>
      <View style={{ height: 44, flexDirection: 'row', alignItems: 'center', paddingLeft: 18, paddingRight: 12, gap: 8 }}>
        <T size={15} weight="semibold" style={{ flex: 1 }} numberOfLines={1} accessibilityRole="header">{delTekst('presentasjon', deler)}</T>
        {lysbildeKnapper().map((k) => {
          const på = k.bryter ? bryterPå({ id: k.id, tittel: k.etikett, ikon: k.ikon, bryter: k.bryter }, tilstander, lokalt) : false;
          return (
            <Pressable key={k.id} onPress={() => onHandling(k.handling, k.bryter)} accessibilityRole="button" accessibilityLabel={k.etikett}
              accessibilityState={k.bryter ? { checked: på } : undefined}
              style={(s) => [{ height: 44, minWidth: 44, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 11, borderRadius: 16 },
                på && { backgroundColor: colors.accentSoft }, s.pressed && { opacity: 0.6 }]}>
              <RIkon navn={k.ikon} size={18} color={på ? colors.accent : colors.text} />
              <T size={14} weight="medium" color={på ? colors.accent : colors.text}>{k.etikett}</T>
            </Pressable>
          );
        })}
      </View>
      <View style={{ height: 92, backgroundColor: stripeFlate, flexDirection: 'row', alignItems: 'center' }}>
        {antall ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 12, gap: 12, alignItems: 'center' }}>
            {Array.from({ length: antall }, (_, i) => {
              const valgt = deler?.valgt === i;
              const bilde = miniatyrer[i];
              return (
                <Pressable key={i} onPress={() => onGå(i)} onLongPress={() => { onGå(i); onMeny(); }} accessibilityRole="button"
                  accessibilityLabel={`Lysbilde ${i + 1}`} accessibilityHint="Hold inne for dupliser, slett og flytt" accessibilityState={{ selected: valgt }}
                  style={(s) => [{ alignItems: 'center', gap: 5 }, s.pressed && { opacity: 0.85 }]}>
                  <View style={{ width: 96, height: 58, borderRadius: 8, padding: 2, borderWidth: 2, borderColor: valgt ? (erIOS ? programfarge('presentasjon') : colors.accentDeep) : 'transparent' }}>
                    <View style={{ flex: 1, borderRadius: 5, overflow: 'hidden', backgroundColor: colors.paper, alignItems: 'center', justifyContent: 'center' }}>
                      {bilde ? <Image source={{ uri: bilde }} style={StyleSheet.absoluteFill} contentFit="contain" transition={120} />
                        : <T size={14} weight="semibold" mono color="#8b8b86">{i + 1}</T>}
                    </View>
                  </View>
                  <T size={12} mono weight={valgt ? 'semibold' : 'regular'} color={valgt ? (erIOS ? programfarge('presentasjon') : colors.text) : colors.dim}>{i + 1}</T>
                </Pressable>
              );
            })}
          </ScrollView>
        ) : (
          <T size={13.5} color={colors.dim} style={{ flex: 1, marginHorizontal: 18 }} numberOfLines={2}>Lysbildene står i lista i presentasjonen.</T>
        )}
        <View style={{ width: StyleSheet.hairlineWidth, height: 58, backgroundColor: mørk ? '#3a3a3e' : colors.lineStrong }} />
        <View style={{ width: 64, alignItems: 'center', justifyContent: 'center' }}>
          <FlatKnapp ikon="sett-inn" etikett="Nytt lysbilde" onPress={onNy} size={44} strek={2} />
        </View>
      </View>
    </View>
  );
}

import { View } from 'react-native';
import { Pressable } from '../components/Trykk';
import { erAv, type ToppKnapp, type Tilstander } from '../logikk/redigering';
import { colors } from '../theme';
import { T } from '../ui';
import { Glass, KapselKnapp, RundGlass } from './glass';
import { RIkon } from './ikoner';

export const TOPPFELT_HØYDE = 56;

/**
 * Toppfeltet over dokumentet: til venstre «Ferdig» (fylt gull med hake) mens du skriver, ellers ‹ tilbake. Til høyre
 * én glasskapsel med Angre, Sett inn, Kommentarer, Format og «…». På brede skjermer (iPad) står navnet i midten.
 */
export function Toppfelt({ knapper, tilstander, skriver, navn, bred, onFerdig, onTilbake, onKnapp, åpen }: {
  knapper: ToppKnapp[];
  tilstander: Tilstander;
  skriver: boolean;
  navn: string;
  bred: boolean;
  onFerdig: () => void;
  onTilbake: () => void;
  onKnapp: (k: ToppKnapp) => void;
  /** Knappen som har menyen sin åpen (vises som aktiv). */
  åpen?: string | null;
}) {
  return (
    <View style={{ height: TOPPFELT_HØYDE, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, gap: 10, backgroundColor: colors.bg }}>
      {skriver ? (
        <Pressable onPress={onFerdig} accessibilityRole="button" accessibilityLabel="Ferdig" accessibilityHint="Lukker tastaturet"
          style={(s) => [{ width: 44, height: 44, borderRadius: 22, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }, s.pressed && { opacity: 0.85 }]}>
          <RIkon navn="ferdig" size={24} color={colors.onAccent} strek={2.2} />
        </Pressable>
      ) : (
        <RundGlass ikon="tilbake" etikett="Ferdig, tilbake til filene" onPress={onTilbake} size={44} />
      )}
      <View style={{ flex: 1, alignItems: 'center' }}>
        {bred ? <T size={15} weight="semibold" numberOfLines={1} style={{ maxWidth: '90%' }} accessibilityRole="header">{navn}</T> : null}
      </View>
      <Glass interaktiv style={{ flexDirection: 'row', paddingHorizontal: 2 }}>
        {knapper.map((k) => (
          <KapselKnapp key={k.id} ikon={k.ikon} etikett={k.etikett} onPress={() => onKnapp(k)}
            av={k.avNår ? erAv(tilstander, k.avNår) : false} aktiv={åpen === k.id} />
        ))}
      </Glass>
    </View>
  );
}

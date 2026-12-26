import { Platform, ScrollView } from 'react-native';
import { erPå, gjeldendeSteg, type FormatKnapp, type Tilstander } from '../logikk/redigering';
import { Glass, KapselKnapp } from './glass';

export const FORMATLINJE_HØYDE = 48;

/**
 * Formatlinja som flyter rett over tastaturet mens du skriver: én kapsel med knappene til programmet
 * (Dokument: ¶, fet, kursiv, understreket, justering, liste, sett inn). Ruller sidelengs hvis skjermen er smal.
 */
export function Formatlinje({ knapper, tilstander, sist, onKnapp, maksBredde }: {
  knapper: FormatKnapp[];
  tilstander: Tilstander;
  /** Siste steg appen valgte for syklusknappene (justering, liste), når motoren ikke melder tilstanden. */
  sist: Record<string, number>;
  onKnapp: (k: FormatKnapp) => void;
  maksBredde: number;
}) {
  return (
    // Papiret er hvitt også i mørkt tema. Gjennomsiktig iOS-glass gir da lyse ikoner på hvitt.
    <Glass tett={Platform.OS === 'ios'} interaktiv rund={24} style={{ height: FORMATLINJE_HØYDE, maxWidth: maksBredde, alignSelf: 'center' }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="always" contentContainerStyle={{ alignItems: 'center', paddingHorizontal: 2, flexGrow: 1 }}>
        {knapper.map((k) => {
          const steg = k.syklus ? k.syklus.steg[gjeldendeSteg(k.syklus, tilstander, sist[k.id] ?? 0)] : undefined;
          return (
            <KapselKnapp key={k.id} ikon={steg?.ikon ?? k.ikon} etikett={steg ? `${k.etikett}: ${steg.etikett}` : k.etikett}
              aktiv={k.aktiv ? erPå(tilstander, k.aktiv) : false} onPress={() => onKnapp(k)} />
          );
        })}
      </ScrollView>
    </Glass>
  );
}

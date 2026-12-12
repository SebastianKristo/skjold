import { useEffect, useRef, useState } from 'react';
import { Animated, ScrollView, StyleSheet, View } from 'react-native';
import { Pressable } from '../components/Trykk';
import {
  AVSNITTSSTILER, JUSTERING, menyFor, menyTittel, SKRIFTER, skriftFra, skriftHandling, stilFra, stilKommando,
  type ArkId, type Handling, type MenyId, type Tilstander,
} from '../logikk/redigering';
import type { Slag } from '../logikk/filtyper';
import { T } from '../ui';
import { Glass, RundGlass } from './glass';
import { Kort, Knapperad, Linje, Liste, listeKnapper, SkriftKort, StilKnapp, ValgKort } from './arkdeler';
import { ArkfanerInnhold, FormatRegneark } from './ArkRegneark';
import { FormatPresentasjon, OppsettSkisse } from './ArkPresentasjon';

export interface Deler { antall: number; valgt: number; navn: string[] }

/** Én side i arket: hovedsiden, en liste (stil, skrift) eller en undermeny (funksjoner, nytt lysbilde). */
type Side = 'hoved' | 'stil' | 'skrift' | { meny: MenyId };

/**
 * Arkene nederst: en glassflate som flyter over dokumentet, med tittelen i midten og en rund X til høyre (som
 * arkene i iOS 26), og ‹ når du er på en underside. Samme ark i alle tre programmene, med innholdet til programmet:
 *  - Dokument: Tekst (avsnittsstil, skrift, F/K/U/S, størrelse, justering og lister) og Sett inn.
 *  - Regneark: Format (fanene Tekst, Celle og Tall), Sett inn (rader, kolonner, funksjoner …) og Ark (fanene).
 *  - Presentasjon: Format (fanene Tekst, Form og Lysbilde) og Sett inn. «Lysbilde» åpner Format på Lysbilde-fanen.
 * Alt sendes til motoren som vanlige UNO-kommandoer (src/logikk/redigering.ts).
 */
export function Ark({ id, slag, tilstander, evne, deler, bunn, maksHøyde, onHandling, onFlere, onLukk }: {
  id: ArkId;
  slag: Slag;
  tilstander: Tilstander;
  evne: { bro: boolean; mobil: boolean };
  /** Arkene eller lysbildene, når motoren melder dem (Ark-arket i Regneark). */
  deler?: Deler | null;
  /** Avstanden fra bunnen av skjermen. */
  bunn: number;
  maksHøyde: number;
  onHandling: (h: Handling) => void;
  /** «…» i tekstkortet: motorens eget formatpanel (alt annet). */
  onFlere?: () => void;
  onLukk: () => void;
}) {
  const [stabel, setStabel] = useState<Side[]>(['hoved']);
  const side = stabel[stabel.length - 1]!;
  const til = (s: Side) => setStabel([...stabel, s]);
  const tilbake = () => setStabel(stabel.slice(0, -1));
  const inn = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.spring(inn, { toValue: 1, useNativeDriver: true, speed: 20, bounciness: 4 }).start();
  }, []);
  const hovedTittel: Record<ArkId, string> = { tekst: 'Tekst', 'sett-inn': 'Sett inn', format: 'Format', arkfaner: 'Ark', lysbilde: 'Format' };
  const tittel = side === 'stil' ? 'Avsnittsstil' : side === 'skrift' ? 'Skrift' : side !== 'hoved' ? menyTittel(side.meny, slag) : hovedTittel[id];
  const vis = {
    opacity: inn,
    transform: [{ translateY: inn.interpolate({ inputRange: [0, 1], outputRange: [80, 0] }) }],
  };
  const flere = evne.bro ? onFlere : undefined;

  let innhold;
  if (side === 'stil') {
    innhold = <Liste valg={AVSNITTSSTILER.map((s) => ({ id: s.stil, tittel: s.tittel }))} valgt={stilFra(tilstander)}
      onVelg={(stil) => { onHandling({ type: 'uno', kommando: stilKommando(stil) }); tilbake(); }} />;
  } else if (side === 'skrift') {
    innhold = <Liste valg={SKRIFTER.map((s) => ({ id: s, tittel: s }))} valgt={skriftFra(tilstander)}
      onVelg={(s) => { onHandling(skriftHandling(s)); tilbake(); }} />;
  } else if (side !== 'hoved') {
    // Undermeny (funksjonene, nytt lysbilde med oppsett): velg, og gå tilbake til hovedsiden av arket.
    innhold = <ValgKort meny={menyFor(side.meny, slag)} evne={evne} tilstander={tilstander}
      foran={(v) => (v.oppsett !== undefined ? <OppsettSkisse nr={v.oppsett} bredde={40} /> : undefined)}
      onHandling={(h) => { onHandling(h); tilbake(); }} />;
  } else if (id === 'sett-inn') {
    innhold = <ValgKort meny={menyFor('innsett', slag)} evne={evne} tilstander={tilstander} onHandling={onHandling}
      onUnder={(v) => v.undermeny && til({ meny: v.undermeny })} />;
  } else if (id === 'arkfaner') {
    innhold = <ArkfanerInnhold deler={deler ?? null} evne={evne} tilstander={tilstander} onHandling={onHandling} />;
  } else if (slag === 'regneark') {
    innhold = <FormatRegneark tilstander={tilstander} evne={evne} onHandling={onHandling} onSkrift={() => til('skrift')} onFlere={flere} />;
  } else if (slag === 'presentasjon') {
    innhold = <FormatPresentasjon start={id === 'lysbilde' ? 'lysbilde' : 'tekst'} tilstander={tilstander} evne={evne}
      onHandling={onHandling} onSkrift={() => til('skrift')} onFlere={flere} />;
  } else {
    innhold = (
      <>
        <StilKnapp tilstander={tilstander} onPress={() => til('stil')} />
        <SkriftKort tilstander={tilstander} onHandling={onHandling} onSkrift={() => til('skrift')} onFlere={flere} />
        <Kort>
          <Knapperad knapper={JUSTERING.map((j) => ({ ...j, aktiv: true as const }))} tilstander={tilstander} onHandling={onHandling} />
          <Linje />
          <Knapperad knapper={listeKnapper.map((l) => ({ ...l, aktiv: l.aktiv ? (true as const) : undefined }))} tilstander={tilstander} onHandling={onHandling} />
        </Kort>
      </>
    );
  }

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      <Pressable trykk={false} haptikk={false} onPress={onLukk} accessibilityLabel="Lukk arket" style={StyleSheet.absoluteFill} />
      <Animated.View style={[{ position: 'absolute', left: 8, right: 8, bottom: bunn, alignItems: 'center' }, vis]}>
        <Glass rund={36} style={{ width: '100%', maxWidth: 560, maxHeight: maksHøyde }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', height: 64, paddingHorizontal: 12 }}>
            <View style={{ width: 44 }}>
              {side !== 'hoved' ? <RundGlass ikon="tilbake" etikett="Tilbake" onPress={tilbake} size={44} /> : null}
            </View>
            <T size={17} weight="semibold" style={{ flex: 1, textAlign: 'center' }} accessibilityRole="header">{tittel}</T>
            <RundGlass ikon="lukk" etikett="Lukk" onPress={onLukk} size={44} strek={2.2} />
          </View>
          <ScrollView bounces={false} keyboardShouldPersistTaps="always" contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 18, gap: 12 }}>
            {innhold}
          </ScrollView>
        </Glass>
      </Animated.View>
    </View>
  );
}

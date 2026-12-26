import { erIOS, Program, programfarge } from './ios';
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, PanResponder, ScrollView, StyleSheet, View } from 'react-native';
import { Pressable } from '../components/Trykk';
import { fjær, tonInn, tonUt, useReduserBevegelse, VARIGHET } from '../bevegelse';
import { gummibånd, skalLukke } from '../logikk/bevegelse';
import { Haptics } from '../haptikk';
import { colors } from '../theme';
import {
  AVSNITTSSTILER, innsettGrupper, JUSTERING, MARKERING, markeringHandling, menyFor, menyTittel, skriftFra, skriftHandling, stilFra, stilKommando,
  tabellHandling, TEKSTFARGER, tekstfargeHandling,
  type ArkId, type Handling, type MenyId, type Tilstander,
} from '../logikk/redigering';
import type { Slag } from '../logikk/filtyper';
import { T } from '../ui';
import { Glass, RundGlass } from './glass';
import { Faner, Fargerad, Fliser, Kort, Knapperad, Liste, listeKnapper, Overskrift, SkriftKort, Skriftliste, Stilprøve, Stilrad, Tabellvelger, ValgKort } from './arkdeler';
import { ArkfanerInnhold, FormatRegneark } from './ArkRegneark';
import { FormatPresentasjon, OppsettSkisse } from './ArkPresentasjon';

export interface Deler { antall: number; valgt: number; navn: string[] }

/** Én side i arket: hovedsiden, en liste (stil, skrift) eller en undermeny (funksjoner, nytt lysbilde). */
type Side = 'hoved' | 'stil' | 'skrift' | 'tabell' | { meny: MenyId };

/**
 * Arkene nederst: en glassflate som flyter over dokumentet, med tittelen i midten og en rund X til høyre (som
 * arkene i iOS 26), og ‹ når du er på en underside. Samme ark i alle tre programmene, med innholdet til programmet:
 *  - Dokument: Tekst (stilene på rad, skrift og størrelse, F/K/U/S, justering, lister, tekstfarge og markering) og Sett inn.
 *  - Regneark: Format (fanene Tekst, Celle og Tall), Sett inn (rader, kolonner, funksjoner …) og Ark (fanene).
 *  - Presentasjon: Format (fanene Tekst, Form og Lysbilde) og Sett inn. «Lysbilde» åpner Format på Lysbilde-fanen.
 * Alt sendes til motoren som vanlige UNO-kommandoer (src/logikk/redigering.ts).
 *
 * Bevegelse (docs/bevegelse.md): arket glir opp og vokser fra 0,96 med decelerate-kurven, og går ut litt raskere.
 * Dra i toppen for å lukke: følger fingeren, motstand oppover, fjærer tilbake hvis du ikke drar langt eller raskt nok.
 * Undersidene glir inn fra høyre (og tilbake fra venstre).
 */
export function Ark({ id, slag, tilstander, evne, deler, bunn, maksHøyde, lukker, onHandling, onFlere, onLukk }: {
  id: ArkId;
  slag: Slag;
  tilstander: Tilstander;
  evne: { bro: boolean; mobil: boolean };
  /** Arkene eller lysbildene, når motoren melder dem (Ark-arket i Regneark). */
  deler?: Deler | null;
  /** Avstanden fra bunnen av skjermen. */
  bunn: number;
  maksHøyde: number;
  /** Arket er lukket og er på vei ut (rediger-skjermen holder det til animasjonen er ferdig). */
  lukker?: boolean;
  onHandling: (h: Handling) => void;
  /** «…» i tekstkortet: motorens eget formatpanel (alt annet). */
  onFlere?: () => void;
  onLukk: () => void;
}) {
  const [fane, setFane] = useState<'tekst' | 'avsnitt'>('tekst');
  const [stabel, setStabel] = useState<Side[]>(['hoved']);
  const side = stabel[stabel.length - 1]!;
  const reduser = useReduserBevegelse();
  // Undersidene: glir inn fra høyre når du går inn, fra venstre når du går tilbake.
  const sideInn = useRef(new Animated.Value(1)).current;
  const retning = useRef(1);
  const bytt = (ny: Side[], r: number) => {
    retning.current = r;
    sideInn.setValue(0);
    setStabel(ny);
    tonInn(sideInn, VARIGHET.middels).start();
  };
  const til = (s: Side) => bytt([...stabel, s], 1);
  const tilbake = () => bytt(stabel.slice(0, -1), -1);
  const inn = useRef(new Animated.Value(0)).current;
  const dra = useRef(new Animated.Value(0)).current;
  const dratt = useRef(0);
  const høyde = useRef(0);
  useEffect(() => {
    if (!lukker) { dratt.current = 0; dra.setValue(0); tonInn(inn, VARIGHET.lang).start(); return; }
    tonUt(inn, VARIGHET.lang).start();
    // Dratt ned: fortsett nedover i stedet for å hoppe tilbake.
    if (dratt.current > 0) Animated.timing(dra, { toValue: dratt.current + 160, duration: 200, useNativeDriver: true }).start();
  }, [lukker]);
  const lukkRef = useRef(onLukk);
  lukkRef.current = onLukk;
  const grep = useMemo(() => {
    let varslet = false;
    return PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => g.dy > 4 && Math.abs(g.dy) > Math.abs(g.dx),
      onPanResponderGrant: () => { dra.stopAnimation(); varslet = false; },
      onPanResponderMove: (_, g) => {
        const y = g.dy > 0 ? g.dy : gummibånd(g.dy, 60);
        dratt.current = y;
        dra.setValue(y);
        const over = skalLukke(g.dy, 0, høyde.current);
        if (over !== varslet) { varslet = over; if (over) void Haptics.selectionAsync(); }
      },
      onPanResponderRelease: (_, g) => {
        if (skalLukke(g.dy, g.vy, høyde.current)) { lukkRef.current(); return; }
        dratt.current = 0;
        Animated.spring(dra, fjær(0, g.vy)).start();
      },
      onPanResponderTerminate: () => { dratt.current = 0; Animated.spring(dra, fjær(0)).start(); },
    });
  }, []);
  const hovedTittel: Record<ArkId, string> = { tekst: erIOS ? 'Format' : 'Tekst', 'sett-inn': 'Sett inn', format: 'Format', arkfaner: 'Ark', lysbilde: 'Format' };
  const tittel = side === 'stil' ? 'Avsnittsstil' : side === 'skrift' ? 'Skrift' : side === 'tabell' ? 'Tabell' : side !== 'hoved' ? menyTittel(side.meny, slag) : hovedTittel[id];
  const vis = {
    opacity: inn,
    transform: reduser ? [{ translateY: dra }] : [
      { translateY: Animated.add(dra, inn.interpolate({ inputRange: [0, 1], outputRange: [48, 0] })) },
      { scale: inn.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] }) },
    ],
  };
  const sideVis = reduser ? { opacity: sideInn } : {
    opacity: sideInn,
    transform: [{ translateX: sideInn.interpolate({ inputRange: [0, 1], outputRange: [28 * retning.current, 0] }) }],
  };
  const flere = evne.bro ? onFlere : undefined;

  let innhold;
  if (side === 'stil') {
    innhold = <Liste valg={AVSNITTSSTILER.map((s) => ({ id: s.stil, tittel: s.tittel }))} valgt={stilFra(tilstander)} prøve={(v) => <Stilprøve stil={v.id} tittel={v.tittel} />}
      onVelg={(stil) => { onHandling({ type: 'uno', kommando: stilKommando(stil) }); tilbake(); }} />;
  } else if (side === 'skrift') {
    innhold = <Skriftliste valgt={skriftFra(tilstander)} onVelg={(s) => { onHandling(skriftHandling(s)); tilbake(); }} />;
  } else if (side === 'tabell') {
    innhold = <Tabellvelger onVelg={(k, r) => { onHandling(tabellHandling(k, r)); onLukk(); }} />;
  } else if (side !== 'hoved') {
    // Undermeny (funksjonene, nytt lysbilde med oppsett): velg, og gå tilbake til hovedsiden av arket.
    innhold = <ValgKort meny={menyFor(side.meny, slag)} evne={evne} tilstander={tilstander}
      foran={(v) => (v.oppsett !== undefined ? <OppsettSkisse nr={v.oppsett} bredde={40} /> : undefined)}
      onHandling={(h) => { onHandling(h); tilbake(); }} />;
  } else if (id === 'sett-inn') {
    innhold = innsettGrupper(slag, evne).map((g) => (
      <Fragment key={g.tittel}>
        <Overskrift>{g.tittel}</Overskrift>
        <Fliser valg={g.valg} onValg={(v) => {
          if (v.id === 'tabell') til('tabell');
          else if (v.undermeny) til({ meny: v.undermeny });
          else if (v.handling) onHandling(v.handling);
        }} />
      </Fragment>
    ));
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
        {erIOS && <Faner valg={[{ id: 'tekst', tittel: 'Tekst' }, { id: 'avsnitt', tittel: 'Avsnitt' }]} verdi={fane} onEndre={setFane} />}
        {fane === 'tekst' && <>
          <Stilrad tilstander={tilstander} onHandling={onHandling} onAlle={() => til('stil')} />
          <SkriftKort tilstander={tilstander} onHandling={onHandling} onSkrift={() => til('skrift')} onFlere={flere} />
        </>}
        {(!erIOS || fane === 'avsnitt') && <>
          {erIOS && <Overskrift>Justering</Overskrift>}
          <Knapperad knapper={JUSTERING.map((j) => ({ ...j, aktiv: true as const }))} tilstander={tilstander} onHandling={onHandling} />
          {erIOS && <Overskrift>Lister og innrykk</Overskrift>}
          <Knapperad knapper={listeKnapper.map((l) => ({ ...l, aktiv: l.aktiv ? (true as const) : undefined }))} tilstander={tilstander} onHandling={onHandling} />
          {erIOS && <>
            <Overskrift>Avsnittsstil</Overskrift>
            <Stilrad tilstander={tilstander} onHandling={onHandling} onAlle={() => til('stil')} />
          </>}
        </>}
        {fane === 'tekst' && <>
          <Overskrift>Tekstfarge</Overskrift>
          <Kort><Fargerad farger={TEKSTFARGER} etikett="Tekstfarge" onVelg={(f) => onHandling(tekstfargeHandling('dokument', f))} /></Kort>
          <Overskrift>Markering</Overskrift>
          <Kort><Fargerad farger={MARKERING} etikett="Markering" onVelg={(f) => onHandling(markeringHandling(f))} /></Kort>
        </>}
      </>
    );
  }

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents={lukker ? 'none' : 'box-none'}>
      <Pressable trykk={false} haptikk={false} onPress={onLukk} accessibilityLabel="Lukk arket" style={StyleSheet.absoluteFill} />
      <Animated.View onLayout={(e) => { høyde.current = e.nativeEvent.layout.height; }}
        style={[{ position: 'absolute', left: 8, right: 8, bottom: bunn, alignItems: 'center', transformOrigin: 'bottom' }, vis]}>
        <Glass tett={erIOS} rund={erIOS ? 28 : 36} style={{ width: '100%', maxWidth: 560, maxHeight: maksHøyde }}>
          {/* Toppen er håndtaket: dra ned for å lukke. */}
          <View {...grep.panHandlers} style={{ flexDirection: 'row', alignItems: 'center', height: 64, paddingHorizontal: 12 }}>
            <View pointerEvents="none" style={{ position: 'absolute', top: 6, left: 0, right: 0, alignItems: 'center' }}>
              <View style={{ width: 36, height: 5, borderRadius: 2.5, backgroundColor: colors.lineStrong }} />
            </View>
            <View style={{ width: erIOS ? (side === 'hoved' ? 6 : 46) : 44 }}>
              {side !== 'hoved' ? <RundGlass ikon="tilbake" etikett="Tilbake" onPress={tilbake} size={erIOS ? 46 : 44} /> : null}
            </View>
            <T size={erIOS ? 21 : 17} weight="semibold" color={erIOS ? programfarge(slag) : colors.text} style={{ flex: 1, textAlign: erIOS ? 'left' : 'center' }} accessibilityRole="header">{tittel}</T>
            <RundGlass ikon="lukk" etikett="Lukk" onPress={onLukk} size={erIOS ? 46 : 44} strek={2.2} />
          </View>
          <ScrollView bounces={false} keyboardShouldPersistTaps="always" contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 18 }}>
            <Animated.View style={[{ gap: 12 }, sideVis]}><Program.Provider value={slag}>{innhold}</Program.Provider></Animated.View>
          </ScrollView>
        </Glass>
      </Animated.View>
    </View>
  );
}

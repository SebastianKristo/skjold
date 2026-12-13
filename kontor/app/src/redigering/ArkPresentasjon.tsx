import { useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { Pressable } from '../components/Trykk';
import { Glid } from '../bevegelse';
import {
  FORM_VALG, FORMFARGER, formFyllHandling, JUSTERING, linjefargeHandling, LYSBILDE_VALG, OPPSETT, oppsettHandling, TEKSTFARGER,
  tekstfargeHandling, type Handling, type Tilstander,
} from '../logikk/redigering';
import { colors } from '../theme';
import { T } from '../ui';
import { Fargerad, Faner, Knapperad, Kort, Linje, listeKnapper, Overskrift, SkriftKort, ValgKort } from './arkdeler';

type Fane = 'tekst' | 'form' | 'lysbilde';

/**
 * Format-arket i Skjold Presentasjon, med tre faner:
 *  - Tekst: skrift, F/K/U/S, størrelse, tekstfarge, justering og lister.
 *  - Form: fyll og linje for former og tekstbokser, og legg fremst/bakerst.
 *  - Lysbilde: oppsett, bakgrunn, overgang og animasjon.
 */
export function FormatPresentasjon({ start, tilstander, evne, onHandling, onSkrift, onFlere }: {
  start: Fane; tilstander: Tilstander; evne: { bro: boolean; mobil: boolean }; onHandling: (h: Handling) => void; onSkrift: () => void; onFlere?: () => void;
}) {
  const [retning, setRetning] = useState(1);
  const [fane, settFane] = useState<Fane>(start);
  // Innholdet glir inn fra siden fanen ligger på.
  const REKKE: Fane[] = ['tekst', 'form', 'lysbilde'];
  const setFane = (f: Fane) => { setRetning(REKKE.indexOf(f) >= REKKE.indexOf(fane) ? 1 : -1); settFane(f); };
  return (
    <>
      <Faner<Fane> verdi={fane} onEndre={setFane} valg={[{ id: 'tekst', tittel: 'Tekst' }, { id: 'form', tittel: 'Form' }, { id: 'lysbilde', tittel: 'Lysbilde' }]} />
      <Glid key={fane} retning={retning} style={{ gap: 12 }}>
      {fane === 'tekst' ? (
        <>
          <SkriftKort tilstander={tilstander} onHandling={onHandling} onSkrift={onSkrift} onFlere={onFlere} />
          <Overskrift>Tekstfarge</Overskrift>
          <Kort><Fargerad farger={TEKSTFARGER} etikett="Tekstfarge" onVelg={(f) => onHandling(tekstfargeHandling('presentasjon', f))} /></Kort>
          <Kort>
            <Knapperad knapper={JUSTERING.map((j) => ({ ...j, aktiv: true as const }))} tilstander={tilstander} onHandling={onHandling} />
            <Linje />
            <Knapperad knapper={listeKnapper.map((l) => ({ ...l, aktiv: l.aktiv ? (true as const) : undefined }))} tilstander={tilstander} onHandling={onHandling} />
          </Kort>
        </>
      ) : fane === 'form' ? (
        <>
          <Overskrift>Fyll</Overskrift>
          <Kort><Fargerad farger={FORMFARGER} etikett="Fyll" onVelg={(f) => f && onHandling(formFyllHandling(f))} /></Kort>
          <Overskrift>Linje</Overskrift>
          <Kort><Fargerad farger={FORMFARGER} etikett="Linjefarge" onVelg={(f) => f && onHandling(linjefargeHandling(f))} /></Kort>
          <ValgKort meny={[FORM_VALG]} evne={evne} tilstander={tilstander} onHandling={onHandling} />
        </>
      ) : (
        <>
          <Overskrift>Oppsett</Overskrift>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            {OPPSETT.map((o) => (
              <Pressable key={o.nr} onPress={() => onHandling(oppsettHandling(o.nr))} accessibilityRole="button" accessibilityLabel={`Oppsett: ${o.tittel}`}
                style={(s) => [{ width: '31%', flexGrow: 1, gap: 6, alignItems: 'center' }, s.pressed && { opacity: 0.7 }]}>
                <OppsettSkisse nr={o.nr} bredde={96} />
                <T size={12.5} color={colors.dim} numberOfLines={1}>{o.tittel}</T>
              </Pressable>
            ))}
          </View>
          <ValgKort meny={[LYSBILDE_VALG]} evne={evne} tilstander={tilstander} onHandling={onHandling} />
        </>
      )}
      </Glid>
    </>
  );
}

/** En liten skisse av et oppsett (16:9): tittel, innhold og kolonner som grå streker på et hvitt lysbilde. */
export function OppsettSkisse({ nr, bredde }: { nr: number; bredde: number }) {
  const h = Math.round((bredde * 9) / 16);
  const s = bredde / 96; // målene under er for en skisse som er 96 bred
  const boks = (x: number, y: number, w: number, hh: number, farge = '#d6d3c9') => (
    <View key={`${x}-${y}-${w}`} style={{ position: 'absolute', left: x * s, top: y * s, width: w * s, height: hh * s, borderRadius: 2 * s, backgroundColor: farge }} />
  );
  const tittel = (y: number) => boks(14, y, 68, 7, '#9a6f1f');
  const deler: Record<number, ReactNode[]> = {
    0: [tittel(19), boks(26, 31, 44, 4)],
    1: [tittel(7), boks(14, 19, 68, 27)],
    3: [tittel(7), boks(14, 19, 32, 27), boks(50, 19, 32, 27)],
    19: [tittel(7)],
    32: [boks(20, 23, 56, 7)],
    20: [],
  };
  return (
    <View style={{ width: bredde, height: h, borderRadius: 6 * s, backgroundColor: '#ffffff', borderWidth: 1, borderColor: colors.lineStrong, overflow: 'hidden' }}>
      {deler[nr] ?? []}
    </View>
  );
}

import { Fragment, useState } from 'react';
import { View } from 'react-native';
import {
  CELLE_DIALOG, CELLE_JUSTERING, CELLE_LODDRETT, CELLE_VALG, FYLL, fyllArgs, gåTilHandling, kantHandling, KANTER, menyFor, SORTERING,
  TALL_EKSTRA, TEKSTFARGER, tekstfargeHandling, type Handling, type Tilstander, type Valg,
} from '../logikk/redigering';
import { colors } from '../theme';
import { T } from '../ui';
import { Fargerad, Faner, Knapperad, Kort, Linje, Overskrift, Rad, SkriftKort, ValgKort } from './arkdeler';
import { RIkon } from './ikoner';
import type { Deler } from './Ark';

type Fane = 'tekst' | 'celle' | 'tall';

/**
 * Format-arket i Skjold Regneark, med tre faner:
 *  - Tekst: skrift, F/K/U/S, størrelse, tekstfarge og justering (vannrett og loddrett).
 *  - Celle: fyllfarge, kantlinjer, bryt tekst, slå sammen celler, sorter og filtrer.
 *  - Tall: tallformatene (tall, valuta, prosent, dato …), desimaler og tusenskille.
 */
export function FormatRegneark({ tilstander, evne, onHandling, onSkrift, onFlere }: {
  tilstander: Tilstander; evne: { bro: boolean; mobil: boolean }; onHandling: (h: Handling) => void; onSkrift: () => void; onFlere?: () => void;
}) {
  const [fane, setFane] = useState<Fane>('celle');
  const dialog: Valg = { id: 'flere', tittel: 'Flere cellevalg …', ikon: 'valg', handling: CELLE_DIALOG };
  return (
    <>
      <Faner<Fane> verdi={fane} onEndre={setFane} valg={[{ id: 'tekst', tittel: 'Tekst' }, { id: 'celle', tittel: 'Celle' }, { id: 'tall', tittel: 'Tall' }]} />
      {fane === 'tekst' ? (
        <>
          <SkriftKort tilstander={tilstander} onHandling={onHandling} onSkrift={onSkrift} onFlere={onFlere} />
          <Overskrift>Tekstfarge</Overskrift>
          <Kort><Fargerad farger={TEKSTFARGER} etikett="Tekstfarge" onVelg={(f) => onHandling(tekstfargeHandling('regneark', f))} /></Kort>
          <Overskrift>Justering</Overskrift>
          <Kort>
            <Knapperad knapper={CELLE_JUSTERING.map((j) => ({ ...j, aktiv: true as const }))} tilstander={tilstander} onHandling={onHandling} />
            <Linje />
            <Knapperad knapper={CELLE_LODDRETT.map((j) => ({ ...j, aktiv: true as const }))} tilstander={tilstander} onHandling={onHandling} />
          </Kort>
        </>
      ) : fane === 'celle' ? (
        <>
          <Overskrift>Fyllfarge</Overskrift>
          <Kort><Fargerad farger={FYLL} etikett="Fyllfarge" onVelg={(f) => onHandling({ type: 'uno', kommando: '.uno:BackgroundColor', args: fyllArgs(f) })} /></Kort>
          <Overskrift>Kantlinjer</Overskrift>
          <Kort>
            <Knapperad knapper={KANTER.map((k) => ({ ikon: k.ikon, etikett: k.tittel, handling: kantHandling(k.kanter) }))} tilstander={tilstander} onHandling={onHandling} />
            <Linje />
            <Rad v={{ id: 'flere-kanter', tittel: 'Flere kantlinjer …', ikon: 'kant-alle' }} onPress={() => onHandling(CELLE_DIALOG)} />
          </Kort>
          <ValgKort meny={[CELLE_VALG]} evne={evne} tilstander={tilstander} onHandling={onHandling} />
          <Overskrift>Sorter og filtrer</Overskrift>
          <ValgKort meny={[SORTERING]} evne={evne} tilstander={tilstander} onHandling={onHandling} />
        </>
      ) : (
        <ValgKort meny={[...menyFor('tall', 'regneark'), TALL_EKSTRA, [dialog]]} evne={evne} tilstander={tilstander} onHandling={onHandling} />
      )}
    </>
  );
}

/**
 * Ark-arket i Skjold Regneark: arkene i regnearket (trykk for å gå dit), og nytt ark, gi nytt navn, dupliser og slett.
 * Lista kommer fra motoren gjennom broen; uten den står bare valgene (fanene nederst i regnearket viser arkene).
 */
export function ArkfanerInnhold({ deler, evne, tilstander, onHandling }: {
  deler: Deler | null; evne: { bro: boolean; mobil: boolean }; tilstander: Tilstander; onHandling: (h: Handling) => void;
}) {
  return (
    <>
      {deler && deler.antall > 0 ? (
        <Kort>
          {Array.from({ length: deler.antall }, (_, i) => {
            const navn = deler.navn[i] || `Ark ${i + 1}`;
            const valgt = i === deler.valgt;
            return (
              <Fragment key={i}>
                {i > 0 ? <Linje inn={62} /> : null}
                <Rad v={{ id: `ark-${i}`, tittel: navn, ikon: 'ark' }} onPress={() => onHandling(gåTilHandling(i))}
                  foran={<RIkon navn="ark" size={23} color={valgt ? colors.accent : colors.text} />} />
                {valgt ? <View pointerEvents="none" style={{ position: 'absolute', right: 18, top: 0, bottom: 0, justifyContent: 'center' }}><RIkon navn="ferdig" size={19} color={colors.accent} strek={2.2} /></View> : null}
              </Fragment>
            );
          })}
        </Kort>
      ) : (
        <T size={14} color={colors.dim} style={{ marginHorizontal: 6 }}>Fanene nederst i regnearket viser alle arkene. Trykk på en fane for å gå dit.</T>
      )}
      <ValgKort meny={menyFor('arkfaner', 'regneark')} evne={evne} tilstander={tilstander} onHandling={onHandling} />
    </>
  );
}

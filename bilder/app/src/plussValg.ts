// Valgene i «+»-arket øverst på Bilder-skjermen (ren logikk, uten React Native, så den kan testes).
// To grupper: det du kan lage, og måtene å få bilder inn på. Bare valg appen faktisk har.

import type { IconName } from './components/Icon';

export type PlussId = 'album' | 'backup' | 'velg';
export type PlussValg = { id: PlussId; icon: IconName; tittel: string; undertekst: string };
export type PlussGruppe = { tittel: string; valg: PlussValg[] };

/** `web`: i nettleseren laster du opp filer i stedet for å ta backup fra telefonen. */
export function plussGrupper(web: boolean): PlussGruppe[] {
  return [
    {
      tittel: 'Lag nytt',
      valg: [{ id: 'album', icon: 'album', tittel: 'Album', undertekst: 'Samle bilder under ett navn' }],
    },
    {
      tittel: 'Hent bilder',
      valg: [
        web
          ? { id: 'backup', icon: 'upload', tittel: 'Last opp bilder', undertekst: 'Fra datamaskinen' }
          : { id: 'backup', icon: 'backup', tittel: 'Backup fra telefonen', undertekst: 'Ta vare på bildene fra denne enheten' },
        { id: 'velg', icon: 'select', tittel: 'Velg bilder', undertekst: 'Merk bilder i tidslinjen' },
      ],
    },
  ];
}

// «Nytt i Skjold Drive» i appen (iPhone, iPad, Android og web). Vises i et ark etter en oppdatering
// (components/NyheterArk.tsx), og igjen under Innstillinger › Om › «Hva er nytt».
//
// Slik legger du til en nyhet:
// 1. Legg den ØVERST i NYHETER under. id må være unik og aldri endres (den lagres som sett på enheten).
// 2. illustrasjon er navnet på en tegning i src/core/nyhetstegninger.ts (lag en ny der om du trenger det).
// 3. plattformer: 'ios' (iPhone og iPad), 'android', 'web'. Tom = overalt.
// 4. Finnes nyheten også i Drive-web eller Drive for Mac og Windows (drive/web/src/nyheter/drive.ts), eller i
//    Finder-appen (drive/mac/App/Nyheter.swift), bruk samme id der.
// Skriv kort og klart, på bokmål. Bare om ting som finnes.
import { lagNyhetslager, type Nyhet } from './core/nyheter';

export const NYHETER: Nyhet[] = [
  {
    id: 'drive-medievisning',
    tittel: 'Bilder og videoer i Drive',
    tekst: 'Bla med filmstripen og åpne Info for å se detaljer om filen. Under Rediger visning kan du rotere og speilvende bilder uten å endre originalen.',
    illustrasjon: 'bevegelse',
  },
  {
    id: 'drive-laaste-mapper',
    tittel: 'Låste mapper',
    tekst: 'Gi en mappe sitt eget passord. Filene krypteres på serveren og vises ikke i søk, Nylige, synk eller deling før du låser opp. Med Face ID, Touch ID eller fingeravtrykk kan appen låse opp for deg. «Lås nå» låser med en gang.',
    illustrasjon: 'laast-mappe',
  },
  {
    id: 'drive-bevegelse',
    tittel: 'Mykere bevegelser',
    tekst: 'Knapper gir litt etter når du trykker, og fjærer tilbake. Ark kan dras ned og glir ut, og de første radene i en mappe toner inn. Har du slått på «Reduser bevegelse», blir det bare korte toninger.',
    illustrasjon: 'bevegelse',
  },
  {
    id: 'drive-ipad',
    tittel: 'Nytt oppsett på iPad',
    tekst: 'På iPad ser Drive ut som Filer-appen: et sidepanel med Plasseringer, og et toppfelt i Liquid Glass med tilbake, Velg, visning og søk. Skjul sidepanelet når du vil ha mer plass.',
    illustrasjon: 'ipad',
    plattformer: ['ios'],
  },
  {
    id: 'drive-del-epost',
    tittel: 'Del med e-post',
    tekst: 'Del en fil eller mappe med en e-postadresse, også med folk uten konto. Velg hva de kan gjøre, og hvor lenge. Under «Delt med» ser du hvem som har åpnet, og du kan fjerne tilgangen.',
    illustrasjon: 'del-epost',
    plattformer: ['ios', 'android'],
  },
  {
    id: 'drive-ikoner',
    tittel: 'Nye ikoner',
    tekst: 'Appikonet finnes nå i lys, mørk og tonet utgave, og følger valget ditt på Hjem-skjermen (iOS 18 og nyere).',
    illustrasjon: 'ikoner',
    plattformer: ['ios'],
  },
];

// Lagret som en JSON-fil i appen (localStorage på web). storage.ts hentes først når det trengs, så lista kan testes uten
// React Native (tests/nyheter.test.ts).
export const driveNyheter = lagNyhetslager({
  les: async () => (await import('./storage')).getJson<unknown>('nyheter-sett', null),
  skriv: async (ids) => (await import('./storage')).setJson('nyheter-sett', ids),
}, NYHETER);

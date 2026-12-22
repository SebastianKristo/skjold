// «Nytt i Skjold Drive» for Drive-web og Drive for Mac og Windows (drive/desktop). Vises i et ark etter en oppdatering.
//
// Slik legger du til en nyhet:
// 1. Legg den ØVERST i NYHETER under. id må være unik og aldri endres (den lagres som sett på enheten).
// 2. illustrasjon er navnet på en tegning i tegninger.ts (lag en ny der om du trenger det).
// 3. plattformer: 'web' (nettleseren) og/eller 'desktop' (innstillingsvinduet i Drive for Mac og Windows). Tom = begge.
// 4. Finnes nyheten også i appen (drive/app/src/nyheter.ts) eller i Finder-appen (drive/mac/App/Nyheter.swift), bruk
//    samme id der.
// Skriv kort og klart, på bokmål. Bare om ting som finnes.
import './ark.css';
import { visNyhetsark } from './ark';
import { lagNyhetslager, type Nyhet, type Plattform } from './nyheter';
import { TEGNINGER } from './tegninger';

export const NYHETER: Nyhet[] = [
  {
    id: 'drive-bildeverktoy',
    tittel: 'Samme bildeverktøy som i Skjold Bilder',
    tekst: 'Bla med pilene, åpne menyen med de tre prikkene og velg Endre størrelse og format. Når du lagrer en redigering, får du en kopi i samme mappe.',
    illustrasjon: 'bevegelse',
    plattformer: ['web'],
  },
  {
    id: 'drive-medievisning',
    tittel: 'Bilder og videoer i Drive',
    tekst: 'Bla med filmstripen og åpne Info for å se detaljer om filen. Under Rediger visning kan du rotere og speilvende bilder uten å endre originalen.',
    illustrasjon: 'bevegelse',
    plattformer: ['web'],
  },
  {
    id: 'drive-appvelger-favoritter',
    tittel: 'Favoritter i appvelgeren',
    tekst: 'Øverst i appvelgeren (rutenettet med Skjold-tjenestene) står nå «Favoritter» i et eget, varmt panel. Trykk på blyanten for å velge: trykk for å fjerne eller legge til, og flytt med pilene eller dra. Resten av tjenestene står under. Torden, Huske og Konto har fått sine egne ikoner.',
    illustrasjon: 'ikoner',
    plattformer: ['web'],
  },
  {
    id: 'drive-laaste-mapper',
    tittel: 'Låste mapper',
    tekst: 'Gi en mappe sitt eget passord. Filene krypteres på serveren og vises ikke i søk, Nylige, synk eller deling før du låser opp. Mappa låses igjen etter 15 minutter, eller med «Lås nå». Ta vare på gjenopprettingsnøkkelen.',
    illustrasjon: 'laast-mappe',
    plattformer: ['web'],
  },
  {
    id: 'drive-bevegelse',
    tittel: 'Mykere bevegelser',
    tekst: 'Knapper gir litt etter når du trykker. Menyer, dialoger, meldinger og lister glir og toner inn i stedet for å hoppe fram. Har du slått på «Reduser bevegelse», blir det bare korte toninger.',
    illustrasjon: 'bevegelse',
  },
  {
    id: 'drive-del-epost',
    tittel: 'Del med e-post',
    tekst: 'Del en fil eller mappe med en e-postadresse, også med folk uten konto. De får en lenke, skriver navnet sitt og er i gang. Under «Delt med» ser du hvem som har åpnet, og du kan fjerne tilgangen.',
    illustrasjon: 'del-epost',
    plattformer: ['web'],
  },
  {
    id: 'drive-tofaktor',
    tittel: 'Tofaktor med kode',
    tekst: 'Logger du inn med passord, kan du be om en kode fra en autentiseringsapp i tillegg. Slå det på under Innstillinger › Innlogging og sikkerhet. Du får ti reservekoder til å ta vare på.',
    illustrasjon: 'tofaktor',
    plattformer: ['web'],
  },
  {
    id: 'drive-skjold-login-desktop',
    tittel: 'Logg inn med Skjold',
    tekst: 'Du kan logge inn med Skjold-kontoen din. Programmet åpner innloggingen i nettleseren og går videre av seg selv. Tokenet lagres i nøkkelringen på maskinen.',
    illustrasjon: 'skjold-login',
    plattformer: ['desktop'],
  },
];

export const driveNyheter = lagNyhetslager('skjold-drive:nyheter-sett', NYHETER);

const vis = (liste: Nyhet[]) => visNyhetsark(liste, { app: 'Skjold Drive', tegninger: TEGNINGER, påFerdig: (ids) => driveNyheter.merkSett(ids) });

/** Etter en oppdatering: viser nyhetene som ikke er sett (én gang). Aldri under innlogging; kall den bare når brukeren er inne. */
export function visNyeDriveNyheter(p: Plattform): void {
  const u = driveNyheter.usette(p);
  if (u.length) vis(u);
}

/** «Hva er nytt» i innstillingene: hele lista igjen, også det som er sett. */
export function visAlleDriveNyheter(p: Plattform): void {
  vis(driveNyheter.alle(p));
}

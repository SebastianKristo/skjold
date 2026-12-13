// «Nytt i Skjold Kontor» (og Dokument, Regneark, Presentasjon) for Mac og Windows. Vises i et ark etter en oppdatering.
// Arket, lagringen og tegningene er de samme som i Drive-web (drive/web/src/nyheter), så de importeres derfra.
//
// Slik legger du til en nyhet:
// 1. Legg den ØVERST i NYHETER under. id må være unik og aldri endres (den lagres som sett på maskinen).
// 2. illustrasjon er navnet på en tegning i drive/web/src/nyheter/tegninger.ts (lag en ny der om du trenger det).
// 3. plattformer: ['desktop'] for det som bare gjelder programmet her. Tom = også i appen.
// 4. Finnes nyheten også i Kontor-appen (kontor/app/src/nyheter.ts), bruk samme id der.
// Skriv kort og klart, på bokmål. Bare om ting som finnes.
import '../../../drive/web/src/nyheter/ark.css';
import { visNyhetsark } from '../../../drive/web/src/nyheter/ark';
import { lagNyhetslager, type Nyhet } from '../../../drive/web/src/nyheter/nyheter';
import { TEGNINGER } from '../../../drive/web/src/nyheter/tegninger';

export const NYHETER: Nyhet[] = [
  {
    id: 'kontor-bevegelse',
    tittel: 'Mykere bevegelser',
    tekst: 'Knapper gir litt etter når du klikker. Startvinduet, menyene og lagre-dialogen glir og toner inn i stedet for å hoppe fram. Har du slått på «Reduser bevegelse», blir det bare korte toninger.',
    illustrasjon: 'bevegelse',
  },
  {
    id: 'kontor-kontorprogram',
    tittel: 'Kjent oppsett i Dokument og Regneark',
    tekst: 'Øverst finner du «Lagre automatisk», Hjem, Lagre, Angre og Skriv ut. Fanene har kjente navn, og statuslinja har zoom. I Regneark ser du gjennomsnitt, antall og sum for cellene du har valgt.',
    illustrasjon: 'kontorprogram',
    plattformer: ['desktop'],
  },
  {
    id: 'kontor-skjold-login-desktop',
    tittel: 'Logg inn med Skjold',
    tekst: 'Du kan logge inn med Skjold-kontoen din. Programmet åpner innloggingen i nettleseren og går videre av seg selv. Tokenet lagres i nøkkelringen på maskinen.',
    illustrasjon: 'skjold-login',
    plattformer: ['desktop'],
  },
];

export const kontorNyheter = lagNyhetslager('skjold-kontor:nyheter-sett', NYHETER);

const vis = (app: string, liste: Nyhet[]) => visNyhetsark(liste, { app, tegninger: TEGNINGER, bredt: true, påFerdig: (ids) => kontorNyheter.merkSett(ids) });

/** Etter en oppdatering: nyhetene som ikke er sett, én gang. Kall den bare når startvinduet vises (aldri ved innlogging). */
export function visNyeKontorNyheter(app: string): void {
  const u = kontorNyheter.usette('desktop');
  if (u.length) vis(app, u);
}

/** «Nytt» i startvinduet: hele lista igjen. */
export const visAlleKontorNyheter = (app: string) => vis(app, kontorNyheter.alle('desktop'));

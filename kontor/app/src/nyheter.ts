// «Nytt i Skjold Kontor» (og Dokument, Regneark, Presentasjon) i appen: iPhone, iPad, Android og web. Vises i et ark
// etter en oppdatering (components/NyheterArk.tsx), og igjen under Meg › «Hva er nytt».
//
// Slik legger du til en nyhet:
// 1. Legg den ØVERST i NYHETER under. id må være unik og aldri endres (den lagres som sett på enheten).
// 2. illustrasjon er navnet på en tegning i drive/app/src/core/nyhetstegninger.ts (delt med Drive-appen).
// 3. plattformer: 'ios' (iPhone og iPad), 'android', 'web'. Tom = overalt.
// 4. Finnes nyheten også i Kontor for Mac og Windows (kontor/desktop/src/nyheter.ts), bruk samme id der.
// Skriv kort og klart, på bokmål. Bare om ting som finnes.
import { lagNyhetslager, type Nyhet } from '../../../drive/app/src/core/nyheter';

export const NYHETER: Nyhet[] = [
  {
    id: 'kontor-egne-verktoy-0110',
    tittel: 'Bare Skjolds verktøy',
    tekst: 'Appen skjuler nå selv menyene, hamburgeren og den gule blyanten fra redigeringsmotoren, også når serveren er eldre. Må du slå på redigering selv, heter knappen «Rediger». Presentasjon åpner som den skal på iPad, og tastaturet kan lukkes der.',
    plattformer: ['ios'],
  },
  {
    id: 'kontor-en-linje-019',
    tittel: 'Bare én verktøylinje',
    tekst: 'Fil, Del og flere valg står nå ved filnavnet, og Format og Sett inn har fått navn. Knappene over tastaturet har fått en tett bakgrunn, så de synes på hvitt papir. Menyene fra redigeringsmotoren vises ikke lenger oppå appens egne når Skjold Kontor på serveren er oppdatert.',
    plattformer: ['ios'],
  },
  {
    id: 'kontor-verktoy-018',
    tittel: 'Lettere å finne verktøyene',
    tekst: 'Skrift og avsnitt har fått hver sin fane, du kan søke i skriftene, og en tabell velger du ved å markere rader og kolonner. Knappene er større. På iPad og på tvers står filnavnet og verktøyene på samme rad, så dokumentet får mer plass.',
  },
  {
    id: 'kontor-kjennemerke',
    tittel: 'Se at det er din server',
    tekst: 'Kobler du til Skjold på hjemmenettet, kan appen vise serverens kjennemerke under koden. Sammenlign det med det Skjold OS viser før du godkjenner. Får serveren et annet kjennemerke senere, sier appen fra og ber deg godkjenne på nytt.',
    // Ikke Android: der stoler ikke systemet på et sertifikat brukeren selv har installert, så merket vises ikke.
    plattformer: ['ios'],
  },
  {
    id: 'kontor-bevegelse',
    tittel: 'Mykere bevegelser',
    tekst: 'Knapper gir litt etter når du trykker, og fjærer tilbake. Ark, menyer og dialoger glir og toner inn, og nye rader kommer en etter en. Har du slått på «Reduser bevegelse», blir det bare korte toninger.',
    illustrasjon: 'bevegelse',
  },
  {
    id: 'kontor-iphone-glass',
    tittel: 'Liquid Glass på iPhone',
    tekst: 'Dokument, Regneark og Presentasjon har fått et oppsett som kontorprogrammene på iOS 26, med glasskapsler øverst og nederst rundt dokumentet. Fanelinja er systemets egen, og krymper når du ruller.',
    illustrasjon: 'iphone-glass',
    plattformer: ['ios'],
  },
  {
    id: 'kontor-ipad',
    tittel: 'Nytt oppsett på iPad',
    tekst: 'På iPad har appen en sidestolpe du kan skjule, et toppfelt og store kort for de nylige filene. Velg mellom Nylige, Favoritter og Delt midt i toppen.',
    illustrasjon: 'ipad',
    plattformer: ['ios'],
  },
  {
    id: 'kontor-del-epost',
    tittel: 'Del med e-post',
    tekst: 'Trykk Del i dokumentet og skriv en e-postadresse. Velg om mottakeren kan se, kommentere eller redigere. Hun trenger ingen konto, og redigerer med navnet sitt. Under «Delt med» kan du sende igjen eller fjerne tilgangen.',
    illustrasjon: 'del-epost',
  },
];

// Lagret som en JSON-fil i appen (localStorage på web). storage.ts hentes først når det trengs.
export const kontorNyheter = lagNyhetslager({
  les: async () => (await import('./storage')).getJson<unknown>('nyheter-sett', null),
  skriv: async (ids) => (await import('./storage')).setJson('nyheter-sett', ids),
}, NYHETER);

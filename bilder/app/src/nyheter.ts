// «Hva er nytt i Skjold Bilder»: nyhetene som vises i et ark etter en oppdatering (components/Nyheter.tsx).
// Samme liste for iPhone, iPad, Android og web-appen (alle er bygget fra bilder/app). Forbildet er notat/src/nyheter.mjs.
//
// Slik legger du til en nyhet:
// 1. Legg den ØVERST i NYHETER under. `id` må være unik og aldri endres: den lagres som «sett» på enheten.
// 2. `illustrasjon` er navnet på en tegning i components/NyheterTegning.tsx. Lag en ny der, eller bruk 'merke'.
// 3. `plattformer`: hvor nyheten vises ('ios' = iPhone og iPad, 'ipad' = bare iPad, 'android', 'web').
//    Tom eller utelatt = overalt. `tekstFor` gir en annen tekst på én plattform.
// 4. Bare skriv om ting som finnes i appen. Norsk bokmål, korte setninger.
// Arket vises én gang etter oppdateringen. Alle nyhetene, også de sette, finnes under Innstillinger → Om → Hva er nytt.
// Mer i docs/nyheter.md.

export type Plattform = 'ios' | 'ipad' | 'android' | 'web';

export type Illustrasjon = 'person' | 'del' | 'bevegelse' | 'ipad' | 'ikoner' | 'gjest' | 'laas' | 'filter' | 'merke';

export interface Nyhet {
  id: string;
  /** Appversjonen nyheten kom i (vises i arket), eller ''. */
  versjon: string;
  tittel: string;
  tekst: string;
  tekstFor?: Partial<Record<Plattform, string>>;
  illustrasjon: Illustrasjon;
  plattformer?: Plattform[];
}

export const NYHETER: Nyhet[] = [
  {
    id: 'kart-glimt-lokal-ai',
    versjon: '0.2.51',
    tittel: 'Opplev bildene dine på en helt ny måte',
    tekst: 'Utforsk minnene dine på en interaktiv jordklode, finn bilder og videoer med naturlig språk gjennom Glimt, og søk i norsk tale fra videoene dine. Med lokal AI beholder du kontrollen over dine egne minner. Krever oppdatert server med analysen slått på.',
    // Jordkloden finnes bare på web. Mobilappene har miniatyrer på et vanlig kart.
    tekstFor: {
      ios: 'Se bildene som miniatyrer på kartet, finn bilder og videoer med naturlig språk gjennom Glimt, og søk i norsk tale fra videoene dine. Med lokal AI beholder du kontrollen over dine egne minner. Varmekartet finner du i kartmenyen. Krever oppdatert server med analysen slått på.',
      android: 'Se bildene som miniatyrer på kartet, finn bilder og videoer med naturlig språk gjennom Glimt, og søk i norsk tale fra videoene dine. Med lokal AI beholder du kontrollen over dine egne minner. Varmekartet finner du i kartmenyen. Krever oppdatert server med analysen slått på.',
    },
    illustrasjon: 'merke',
  },
  {
    id: 'tidligere-bilder',
    versjon: '0.2.50',
    tittel: 'Hent inn tidligere Skjold Bilder',
    tekst: 'Administratoren kan ta i bruk mappen fra en gammel installasjon under Administrasjon › Import. Album, personer og favoritter følger med når den gamle databasen finnes. Krever oppdatert server.',
    illustrasjon: 'merke',
  },
  {
    id: 'kart-folger-arket',
    versjon: '0.2.49',
    tittel: 'Kartet følger bildene',
    tekst: 'Rull i bildene under kartet, så viser kartet hvor bildet øverst ble tatt. Varmesonene går fra lilla til rødt og gult der du har flest bilder.',
    tekstFor: { android: 'Kartet har fått varmesoner og et ark med bildene i utsnittet. Rull i bildene, så viser kartet hvor bildet øverst ble tatt.' },
    illustrasjon: 'merke',
    plattformer: ['ios', 'android'],
  },
  {
    id: 'rolig-tidslinje',
    versjon: '0.2.49',
    tittel: 'Roligere rulling',
    tekst: 'Når du ruller fort, ligger de grå rutene der bildene kommer. Bildene hopper ikke lenger når de lastes inn. Krever oppdatert server.',
    illustrasjon: 'bevegelse',
    plattformer: ['ios', 'android'],
  },
  {
    id: 'ett-skjold-domene',
    versjon: '0.2.47',
    tittel: 'Enklere innlogging',
    tekst: 'Du skriver Skjold-domenet ditt én gang. Etterpå velger du passnøkkel, QR-kode, passord eller godkjenning i Skjold OS. Egen server finner du under «Finn eller bytt server».',
    tekstFor: { web: 'Innloggingen har fått nytt utseende. Egen server finner du under «Finn eller bytt server».' },
    illustrasjon: 'laas',
  },
  {
    id: 'svart-bildebakgrunn',
    versjon: '0.2.46',
    tittel: 'Svart bakgrunn i bildeviseren',
    tekst: 'Området rundt bildet er nå helt svart, også over og under liggende bilder.',
    illustrasjon: 'merke',
    plattformer: ['ipad', 'android'],
  },
  {
    id: 'jevn-bildezoom',
    versjon: '0.2.45',
    tittel: 'Jevnere zoom',
    tekst: 'Zoom inn og ut i én bevegelse. Bildet følger punktet mellom fingrene. Løft begge fingrene før du sveiper til neste bilde.',
    illustrasjon: 'bevegelse',
    plattformer: ['ios', 'ipad', 'android'],
  },
  {
    id: 'web-sok-og-piler',
    versjon: '0.2.44',
    tittel: 'Enklere å søke og bla',
    tekst: 'Søkefeltet er tilbake når du går fra Utforsk til Bilder. Bildeviseren har fått tydeligere piler og en kortere meny. Du finner resten under Flere valg.',
    illustrasjon: 'filter',
    plattformer: ['web'],
  },
  {
    id: 'web-tidslinje',
    versjon: '0.2.43',
    tittel: 'Ny bildeside på nett',
    tekst: 'Bla gjennom minner, dra langs årstallene for å finne en måned og velg alle bildene i måneden med ett trykk.',
    illustrasjon: 'merke',
    plattformer: ['web'],
  },
  {
    id: 'ipad-rulling-visning',
    versjon: '0.2.41',
    tittel: 'Raskere gjennom bildene',
    tekst: 'Dra i håndtaket til høyre for å hoppe mellom måneder i kartet.',
    tekstFor: { ipad: 'Dra i håndtaket til høyre i tidslinjen og kartet. Filmstripen laster bildene rundt det du ser på først. Bibliotek, Personer, Søk og Oppdateringer tilpasser seg bredden på vinduet.' },
    illustrasjon: 'ipad',
    plattformer: ['ios', 'ipad'],
  },
  {
    id: 'android-fold-topp',
    versjon: '0.2.41',
    tittel: 'Samme toppfelt på begge Fold-skjermene',
    tekst: 'Plussknappen og varselbjellen følger med når du åpner telefonen. Logoen og navnet endrer størrelse sammen.',
    illustrasjon: 'merke',
    plattformer: ['android'],
  },
  {
    id: 'ios-kart-profil',
    versjon: '0.2.41',
    tittel: 'Jevnere varmekart',
    tekst: 'Varmekartet følger med når du drar og zoomer. I profilmenyen har Ferdig-knappen fått mer luft over og under.',
    illustrasjon: 'person',
    plattformer: ['ios'],
  },
  {
    id: 'ios-bilde-og-wifi',
    versjon: '0.2.40',
    tittel: 'Jevnere åpning av bilder',
    tekst: 'Filmstripen lastes etter at bildet er åpnet. Backup kan bruke Wi-Fi selv når mobildata er på.',
    illustrasjon: 'bevegelse',
    plattformer: ['ios', 'ipad'],
  },
  {
    id: 'android-bilder-auto',
    versjon: '0.2.36',
    tittel: 'Nye bildeverktøy på Android',
    tekst: 'Prøv tre stiler under Auto og velg sideforhold i Beskjær. Jobber viser fremdrift og feil hver for seg. På åpen Fold kan du søke i album ved siden av bildene du har valgt.',
    illustrasjon: 'filter',
    plattformer: ['android'],
  },
  {
    id: 'ipad-uten-sidepanel',
    versjon: '0.2.34',
    tittel: 'Mer plass til bilder på iPad',
    tekst: 'Bilder, Album, Bibliotek og Søk ligger øverst i begge skjermretninger. Du finner Samlinger under Bibliotek.',
    illustrasjon: 'ipad',
    plattformer: ['ipad'],
  },
  {
    id: 'minner-og-opplasting',
    versjon: '0.2.33',
    tittel: 'Bla mellom minner',
    tekst: 'Sveip opp for å se neste minne. Trykk midt på bildet for å pause. Ringen rundt profilbildet viser fremdriften under opplasting.',
    illustrasjon: 'bevegelse',
  },
  {
    id: 'bildesteder-kart',
    versjon: '0.2.33',
    tittel: 'Se bildene dine på kartet',
    tekst: 'Flytt kartet for å se bilder fra området. Trykk på et farget punkt for å finne bildet i listen.',
    illustrasjon: 'filter',
    plattformer: ['ios'],
  },
  {
    id: 'fold-bilder',
    versjon: '0.2.33',
    tittel: 'Mer plass på Fold',
    tekst: 'Velg bilder og bruk den flytende menyen til å dele eller legge dem i album. Søk, favoritter og bibliotek har fått ny utforming.',
    illustrasjon: 'del',
    plattformer: ['android'],
  },
  {
    id: 'bildezoom',
    versjon: '0.2.32',
    tittel: 'Raskere inn og ut av bilder',
    tekst: 'Bildene åpnes med en mykere zoom. På iPhone kan du trykke på info igjen for å snu bevegelsen mens panelet lukkes.',
    illustrasjon: 'bevegelse',
    plattformer: ['ios'],
  },
  {
    id: 'android-flervalg',
    versjon: '0.2.32',
    tittel: 'Velg flere bilder på én gang',
    tekst: 'Hold inne et bilde og trykk på Velg alle. I søk velger du bare treffene. Deling, backup og innstillinger har også fått ny utforming.',
    illustrasjon: 'del',
    plattformer: ['android'],
  },
  {
    id: 'ferdig-skjold-ring',
    versjon: '0.2.31',
    tittel: 'Skjold Bilder under backup',
    tekst: 'Trykk på Skjold Bilder for å lukke backup på mobilen. Er du logget inn med Skjold, kommer fargeringen tilbake rundt profilbildet når backupen er ferdig.',
    tekstFor: { android: 'Dra langs årstallene med små vibrasjoner. Sveip opp på et bilde for å se detaljer og lese opp tekst. Trykk på profilbildet for å se backup i fullskjerm på mobilen.' },
    illustrasjon: 'person',
    plattformer: ['ios', 'android'],
  },
  {
    id: 'profilmeny',
    versjon: '0.2.29',
    tittel: 'Konto og backup på ett sted',
    tekst: 'Trykk på profilbildet for å se lagringsplass og backupstatus eller åpne innstillingene.',
    illustrasjon: 'person',
    plattformer: ['ios', 'android'],
  },
  {
    id: 'android-avbryt-valg',
    versjon: '0.2.29',
    tittel: 'Enklere å velge bilder',
    tekst: 'Sveip tilbake for å avslutte flervalg og bli der du var. Valgmenyen er lettere å lese. Sveip til siden på videoer og Live-bilder for å bla, og opp for å se info.',
    illustrasjon: 'bevegelse',
    plattformer: ['android'],
  },
  {
    id: 'tekst-i-bilder',
    versjon: '0.2.28',
    tittel: 'Les tekst i bilder',
    tekst: 'Trykk på tekstsymbolet i et bilde for å markere ord eller kopiere hele teksten. Søk etter tekst på etiketter, skilt og skjermbilder. Krever oppdatert Bilder-server.',
    illustrasjon: 'ikoner',
  },
  {
    id: 'oppdateringer',
    versjon: '0.2.27',
    tittel: 'Oppdateringer',
    tekst: 'Trykk på klokken for å se dagens minner og delte album. På en oppdatert server kan du også chatte, sende bilder og lagre delte bilder i tidslinjen.',
    illustrasjon: 'del',
  },
  {
    id: 'flyt-filmstripe',
    versjon: '0.2.27',
    tittel: 'Jevnere bildevisning',
    tekst: 'Filmstripen følger bildet når du blar. På iPhone og iPad glir bildet tilbake til miniatyren også når du trykker på tilbakeknappen.',
    illustrasjon: 'bevegelse',
  },
  {
    id: 'bilder-til-toppen',
    versjon: '0.2.26',
    tittel: 'Tilbake til toppen',
    tekst: 'Trykk på Bilder i navigasjonen for å rulle tilbake til de nyeste bildene.',
    illustrasjon: 'bevegelse',
  },
  {
    id: 'sveip-bildeinfo',
    versjon: '0.2.26',
    tittel: 'Sveip ned i bildeinfo',
    tekst: 'På iPhone kan du sveipe ned hvor som helst i infopanelet for å se hele bildet. Stikkord åpnes i et eget tekstfelt over tastaturet.',
    plattformer: ['ios'],
    illustrasjon: 'bevegelse',
  },
  {
    id: 'dra-bildeinfo',
    versjon: '0.2.25',
    tittel: 'Dra ned for å se hele bildet',
    tekst: 'På iPhone kan du dra i håndtaket over bildedetaljene. Bildet følger bevegelsen tilbake til fullskjerm.',
    plattformer: ['ios'],
    illustrasjon: 'bevegelse',
  },
  {
    id: 'iphone-bildeinfo',
    versjon: '0.2.24',
    tittel: 'Bildeinfo på iPhone',
    tekst: 'Trykk på info for å se kart, fil og kameradetaljer. Du kan også endre bildeteksten og stikkordene her.',
    plattformer: ['ios'],
    illustrasjon: 'merke',
  },
  {
    id: 'hurtigrulling',
    versjon: '0.2.23',
    tittel: 'Bla gjennom årene',
    tekst: 'Bilderutenettet følger håndtaket begge veier. Med en oppdatert server får du forhåndsbilder mens resten av måneden lastes.',
    illustrasjon: 'merke',
  },
  {
    id: 'minnekort',
    versjon: '0.2.22',
    tittel: 'Nytt utseende på minner',
    tekst: 'Bildene fyller hele minnekortet. Tittelen står midtstilt nederst, med en korallfarget bølge øverst. Bildene i rutenettet ligger litt tettere.',
    illustrasjon: 'merke',
  },
  {
    id: 'motivsok',
    versjon: '0.2.21',
    tittel: 'Søk med navn og motiv',
    tekst: 'Prøv «sort bil» eller «hund på stranda». Når du har gitt noen et navn i Personer, kan du også skrive «Nora foran et tre». Krever oppdatert Bilder-server med bildeanalyse.',
    illustrasjon: 'person',
  },
  {
    id: 'kart-android',
    versjon: '0.2.20',
    tittel: 'Bildene dine på kartet',
    tekst: 'Åpne Steder i Bibliotek og trykk på en bildegruppe for å se bildene derfra. På Android viser vi OpenStreetMap når Google Maps ikke er satt opp.',
    illustrasjon: 'merke',
    plattformer: ['android'],
  },
  {
    id: 'backup-i-tidslinjen',
    versjon: '0.2.20',
    tittel: 'Se backup uten å forlate bildene',
    tekst: 'Trykk på backupstatusen eller dra ned øverst i Bilder. Sveip opp for å lukke. Når du blar, vises bare håndtaket langs kanten. Dra i det for å se måned og år.',
    illustrasjon: 'bevegelse',
    plattformer: ['ios', 'android'],
  },
  {
    id: 'fortsett-backup',
    versjon: '0.2.10',
    tittel: 'Fortsett der du slapp',
    tekst: 'Backup husker hver fil som serveren har bekreftet. Dra i pilene langs høyre kant av tidslinjen for å hoppe til en måned.',
    illustrasjon: 'bevegelse',
    plattformer: ['ios', 'ipad', 'android'],
    tekstFor: {
      android: 'Backup husker hver bekreftet fil. Når du åpner en Fold, flytter fanene seg til venstre og gir plass til flere snarveier.',
      ipad: 'Backup husker hver fil som serveren har bekreftet. Se fremdriften i Bibliotek og Innstillinger.',
    },
  },
  {
    id: 'raskere-blading',
    versjon: '0.2.9',
    tittel: 'Raskere blading i store biblioteker',
    tekst: 'Når du hopper i tidslinjen, hentes månedene du ser først. Dra langs filmstripen for å bla uten å starte videoene du passerer.',
    illustrasjon: 'bevegelse',
  },
  {
    id: 'android-faner',
    versjon: '0.2.8',
    tittel: 'Ny fanelinje på Android',
    tekst: 'Den valgte fanen får et ikon og en farget bakgrunn. Søk har sin egen runde knapp. Trykk på den igjen for å skrive i søkefeltet.',
    illustrasjon: 'merke',
    plattformer: ['android'],
  },
  {
    id: 'android-backup-lesing',
    versjon: '0.2.7',
    tittel: 'Backup på Android',
    tekst: 'Appen kan nå kontrollere bilder og videoer som den bare har lov til å lese. Hvis backupen stoppet, kan du trykke på «Ta backup nå».',
    illustrasjon: 'merke',
    plattformer: ['android'],
  },
  {
    id: 'backup-nettbytte',
    versjon: '0.2.6',
    tittel: 'Backup følger nettvalgene dine',
    tekst: 'Når telefonen bytter nett, stopper appen opplastingen og sjekker forbindelsen på nytt. Den kontrollerer hva serveren fikk før den fortsetter.',
    illustrasjon: 'merke',
    plattformer: ['ios', 'ipad', 'android'],
  },
  {
    id: 'bekreftet-backup',
    versjon: '0.2.5',
    tittel: 'Backup kontrollerer originalene',
    tekst: 'Oppdater Bilder-serveren først. Telefonen går gjennom biblioteket på nytt. Det kan ta tid og hente originaler fra iCloud. Levende bilder telles først når både bildet og videoen er bekreftet.',
    illustrasjon: 'merke',
    plattformer: ['ios', 'android'],
  },
  {
    id: 'appvelger-favoritter',
    versjon: '0.2.3',
    tittel: 'Favoritter i appvelgeren',
    tekst: 'Øverst i appvelgeren (rutenettet med Skjold-tjenestene) står nå «Favoritter» i et eget, varmt panel. Trykk på blyanten for å velge: trykk på en tjeneste for å fjerne eller legge den til, og flytt med pilene. Resten av tjenestene står under. Torden, Huske og Konto har fått sine egne ikoner.',
    illustrasjon: 'ikoner',
  },
  {
    id: 'delt-lenke-side',
    versjon: '0.2.2',
    tittel: 'Delte lenker åpnes som de skal',
    tekst: 'Når du deler bilder med en lenke, får mottakeren en egen side med bildene, også uten konto. Der kan de bla mellom bildene, spille av videoer og laste ned, hvis du har tillatt det. Har lenken passord, spør siden etter det. E-posten om delingen er også lettere å lese i mørk modus.',
    illustrasjon: 'del',
  },
  {
    id: 'filter-i-sok',
    versjon: '0.2.0',
    tittel: 'Filter og sortering ligger nå i Søk',
    tekst: 'Brikkene for Bilder, Videoer, Skjermbilder, Levende bilder, Selfier, Favoritter, RAW, Panorama og Uten sted, og sorteringen, står nå under søkefeltet i Søk. Velg et filter for å se bare de bildene, eller bruk det sammen med et søk. Hjem viser alltid alle bildene, nyeste først.',
    illustrasjon: 'filter',
  },
  {
    id: 'del-med-person',
    versjon: '',
    tittel: 'Del med en person',
    tekst: 'Trykk Del og skriv inn e-posten til den du vil dele med. Har personen konto her, havner bildene i et delt album, og du velger om personen kan se eller legge til. Ellers får personen en lenke på e-post, med utløpsdato og passord hvis du vil. Mens du skriver, foreslår appen folk du har delt med før.',
    illustrasjon: 'person',
  },
  {
    id: 'filter-og-sortering',
    versjon: '',
    tittel: 'Bare skjermbildene',
    tekst: 'I Søk finner du brikker for Bilder, Videoer, Skjermbilder, Levende bilder, Selfier, Favoritter, RAW, Panorama og Uten sted. Sorter etter nyeste, eldste, sist lagt til, størrelse eller navn. Valget huskes, og «Nullstill» viser alt igjen. Skjermbilder har også fått en egen snarvei under Bibliotek.',
    illustrasjon: 'filter',
  },
  {
    id: 'laast-mappe',
    versjon: '',
    tittel: 'Låste mapper',
    tekst: 'Legg bilder bak et passord eller en PIN-kode. Velg bilder, trykk ⋯ og «Flytt til låst mappe». Bildene vises ikke i tidslinjen, søk, minner, kart eller delte lenker. Lås opp med Face ID, velg hvor lenge mappa skal være åpen, og trykk «Lås nå» når du er ferdig.',
    tekstFor: {
      android: 'Legg bilder bak et passord eller en PIN-kode. Velg bilder, trykk ⋯ og «Flytt til låst mappe». Bildene vises ikke i tidslinjen, søk, minner, kart eller delte lenker. Lås opp med fingeravtrykket, velg hvor lenge mappa skal være åpen, og trykk «Lås nå» når du er ferdig.',
      web: 'Legg bilder bak et passord eller en PIN-kode. Velg bilder, trykk ⋯ og «Flytt til låst mappe». Bildene vises ikke i tidslinjen, søk, minner, kart eller delte lenker. Velg hvor lenge mappa skal være åpen, og trykk «Lås nå» når du er ferdig.',
    },
    illustrasjon: 'laas',
  },
  {
    id: 'del-bildefilene',
    versjon: '',
    tittel: 'Del selve bildene',
    tekst: 'Velg bilder, trykk Del og «Send bildene …». Nå sendes selve bildefilene i full kvalitet, ikke en lenke. Da kan du vise dem med AirPlay, lagre dem med «Arkiver bilde» og sende dem med AirDrop eller Meldinger. Vil du heller sende en lenke, velg «Del lenke».',
    tekstFor: {
      android: 'Velg bilder, trykk Del og «Send bildene …». Nå sendes selve bildefilene i full kvalitet, ikke en lenke. Da kan du lagre dem, vise dem på en skjerm og sende dem i hvilken som helst app. Vil du heller sende en lenke, velg «Del lenke».',
      web: 'Velg bilder, trykk Del og «Send bildene …». Nå deles selve bildefilene i full kvalitet. Kan ikke nettleseren dele filer, lastes de ned i stedet. Vil du heller sende en lenke, velg «Del lenke».',
    },
    illustrasjon: 'del',
  },
  {
    id: 'myke-bevegelser',
    versjon: '',
    tittel: 'Bevegelser som følger fingeren',
    tekst: 'Dra et bilde ned for å lukke det, dra over rutenettet for å velge mange, og bla i filmstripen. Alt følger fingeren. Ark, lister og sidepanelet glir jevnere, og knappene gir et lite trykk tilbake.',
    illustrasjon: 'bevegelse',
    plattformer: ['ios', 'android'],
  },
  {
    id: 'ipad-sidepanel',
    versjon: '',
    tittel: 'Nytt oppsett på iPad',
    tekst: 'Bilder har fått et sidepanel og et toppfelt i Liquid Glass, som Filer-appen. Skjul panelet når du vil se bildene i hele bredden.',
    illustrasjon: 'ipad',
    plattformer: ['ipad'],
  },
  {
    id: 'ikoner-lys-mork-tonet',
    versjon: '',
    tittel: 'Ikonet i tre utgaver',
    tekst: 'Ikonet til Bilder finnes nå i lys, mørk og tonet utgave. Det følger valget du gjør for hjemskjermen.',
    illustrasjon: 'ikoner',
    plattformer: ['ios'],
  },
  {
    id: 'album-til-gjester',
    versjon: '',
    tittel: 'Del album med e-post',
    tekst: 'Del et album med hvem som helst. Gjesten får en invitasjon på e-post og trenger ingen konto. Du ser hvem som har åpnet den, og kan fjerne tilgangen.',
    illustrasjon: 'gjest',
    plattformer: ['android', 'web'],
  },
];

/** Plattformene en enhet hører til. iPad er også 'ios'. */
export function plattformerFor(os: string, erIpad: boolean): Plattform[] {
  if (os === 'ios') return erIpad ? ['ipad', 'ios'] : ['ios'];
  if (os === 'android') return ['android'];
  return ['web'];
}

/** Nyhetene som gjelder denne enheten, med riktig tekst. */
export function forEnhet(plattformer: Plattform[], liste: Nyhet[] = NYHETER): Nyhet[] {
  return liste
    .filter((n) => !n.plattformer?.length || n.plattformer.some((p) => plattformer.includes(p)))
    .map((n) => {
      const egen = plattformer.map((p) => n.tekstFor?.[p]).find(Boolean);
      return egen ? { ...n, tekst: egen } : n;
    });
}

/**
 * Hva som skal lagres som «sett» første gang appen starter med nyheter. `lagret` er null når ingenting er lagret ennå.
 * Ny installasjon (ingen innlogging fra før): alt regnes som sett, så arket ikke vises.
 * Oppdatering (innlogget fra før): ingenting er sett, så arket viser nyhetene.
 * Gir null når ingenting skal skrives.
 */
export function startSett(lagret: string[] | null, innloggetFraFor: boolean, liste: Nyhet[] = NYHETER): string[] | null {
  if (lagret) return null;
  return innloggetFraFor ? [] : liste.map((n) => n.id);
}

/** Nyhetene brukeren ikke har sett på denne enheten. Uten lagret liste: ingen (vi vet ikke, så vi viser ingenting). */
export function usette(lagret: string[] | null, plattformer: Plattform[], liste: Nyhet[] = NYHETER): Nyhet[] {
  if (!lagret) return [];
  const sett = new Set(lagret);
  return forEnhet(plattformer, liste).filter((n) => !sett.has(n.id));
}

/** Den nye lagrede listen etter at `ids` er vist. */
export function medSett(lagret: string[] | null, ids: string[]): string[] {
  return [...new Set([...(lagret ?? []), ...ids])];
}

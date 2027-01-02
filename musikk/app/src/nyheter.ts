// «Nytt i Skjold Musikk»: nyhetene som vises i et ark etter en oppdatering (arket: src/components/Nyheter.tsx).
// Samme liste for iPhone, iPad, Android og web. Apple Watch har ikke arket.
//
// Slik legger du til en nyhet:
// 1. Legg den øverst i NYHETER.
// 2. id må være unik og aldri endres. Den lagres som «sett» på enheten.
// 3. illustrasjon er navnet på en tegning i Nyheter.tsx (Illustrasjon). Lag en ny tegning der, eller bruk 'merke'.
// 4. plattformer: hvor nyheten vises ('ios' er iPhone og iPad). Tom eller utelatt = overalt.
// 5. Bare skriv om ting som finnes i appen. Korte setninger.
// Ren logikk uten React Native, så den kan testes i Node (test/nyheter.test.ts).

export type Plattform = 'ios' | 'android' | 'web';

export type Nyhet = {
  id: string;
  versjon?: string;
  tittel: string;
  tekst: string;
  illustrasjon: 'bevegelse' | 'ko' | 'adresse' | 'ikoner' | 'merke';
  plattformer?: Plattform[];
};

export const NYHETER: Nyhet[] = [
  {
    id: 'jevnere-ark', versjon: '0.3.95', illustrasjon: 'merke',
    tittel: 'Jevnere menyer og ark',
    tekst: 'Ark glir opp fra bunnen, menyer hopper ikke på plass, og spilleren hakker ikke når du drar den.',
  },
  {
    id: 'sok-forslag', versjon: '0.3.94', illustrasjon: 'merke', plattformer: ['ios', 'android'],
    tittel: 'Søk som svarer mens du skriver',
    tekst: 'Søket viser forslag, artister, album og sanger for hver bokstav. Trykk på en sang for å spille den med en gang.',
  },
  {
    id: 'karaoke-youtube-start', versjon: '0.3.93', illustrasjon: 'merke', plattformer: ['ios'],
    tittel: 'Karaoke blir ikke avbrutt',
    tekst: 'Karaoke på sanger fra YouTube stoppet sangen mens lyden lastet. Nå laster den ferdig og fortsetter der du var.',
  },
  {
    id: 'youtube-starter', versjon: '0.3.92', illustrasjon: 'merke', plattformer: ['ios'],
    tittel: 'YouTube-sanger starter',
    tekst: 'Sanger rett fra YouTube kunne bli stående stille uten lyd. Nå starter de etter omtrent ett sekund.',
  },
  {
    id: 'menyer-raskere', versjon: '0.3.91', illustrasjon: 'merke',
    tittel: 'Raskere menyer',
    tekst: 'Spillelistevelgeren, høyttalervelgeren og Innstillinger viser innholdet med en gang. Overgangene fra sangmenyen og spilleren er jevnere.',
  },
  {
    id: 'musikkvideo', versjon: '0.3.91', illustrasjon: 'merke', plattformer: ['ios', 'android'],
    tittel: 'Se musikkvideoen',
    tekst: 'Har sangen en offisiell musikkvideo, får spilleren en videoknapp. Videoen starter der sangen var, og sangen fortsetter når du lukker den.',
  },
  {
    id: 'youtube-besok', versjon: '0.3.90', illustrasjon: 'merke', plattformer: ['ios', 'android'],
    tittel: 'Sanger fra YouTube starter mye raskere',
    tekst: 'YouTube avviste de fleste sangene, så appen måtte gå omveien om serveren. Det er rettet. Appen sjekker også at lyden faktisk kommer før sangen starter.',
  },
  {
    id: 'youtube-ny-adresse', versjon: '0.3.89', illustrasjon: 'merke', plattformer: ['ios', 'android'],
    tittel: 'Sanger fra YouTube starter sikrere',
    tekst: 'Kommer ikke lyden i gang, henter appen sangen på nytt fra YouTube og fortsetter der den var. Det går også bedre når du bytter mellom wifi og mobilnett.',
  },
  {
    id: 'tekst-ordtider-lrclib', versjon: '0.3.88', illustrasjon: 'merke',
    tittel: 'Flere sanger følges ord for ord',
    tekst: 'Appen henter nå ekte ordtider fra enda en tekstkilde. Tekst fra en remiks eller et konsertopptak brukes ikke på originalen.',
  },
  {
    id: 'stokk-spredt', versjon: '0.3.88', illustrasjon: 'merke',
    tittel: 'Jevnere tilfeldig rekkefølge',
    tekst: 'Sanger av samme artist spres utover køen, så de ikke kommer rett etter hverandre.',
  },
  {
    id: 'tekst-justering', versjon: '0.3.87', illustrasjon: 'merke',
    tittel: 'Få teksten i takt',
    tekst: 'Er teksten for tidlig eller sen, flytter du den med pluss og minus under teksten. Valget huskes for sangen. Teksten ruller også litt før linja synges.',
  },
  {
    id: 'uten-server-smak', versjon: '0.3.87', illustrasjon: 'merke', plattformer: ['ios', 'android'],
    tittel: 'Forslag som passer tiden',
    tekst: 'Uten server viser Hjem det du pleier å høre på denne tiden av døgnet. Radioen spiller mindre av artister du hopper over.',
  },
  {
    id: 'tekst-flere-kilder', versjon: '0.3.87', illustrasjon: 'merke',
    tittel: 'Sangtekst til flere sanger',
    tekst: 'Appen spør flere tekstkilder samtidig og velger den som følger sangen ord for ord. Har kilden bare linjer, anslår appen ordene. Da står det under teksten.',
  },
  {
    id: 'akkurat-na-spor', versjon: '0.3.87', illustrasjon: 'merke',
    tittel: 'Spill direkte fra «Akkurat nå»',
    tekst: 'Velg en sang på Hjem, eller åpne hele miksen. Du ser flere sanger når du har god plass.',
  },
  {
    id: 'karaoke-knapp', versjon: '0.3.86', illustrasjon: 'merke', plattformer: ['ios'],
    tittel: 'Karaoke på iPhone',
    tekst: 'Trykk på «Karaoke» i spilleren. Telefonen demper vokalen selv, og teksten følger sangen ord for ord når den finnes. Sangen må være i stereo.',
  },
  {
    id: 'mer-uten-server', versjon: '0.3.86', illustrasjon: 'merke', plattformer: ['ios', 'android'],
    tittel: 'Mer virker uten server',
    tekst: 'Podkaster, nettradio, topplister, sangtekster og nedlasting virker nå også når du bruker Musikk uten server.',
  },
  {
    id: 'uten-server', versjon: '0.3.85', illustrasjon: 'merke', plattformer: ['ios', 'android'],
    tittel: 'Bruk Musikk uten server',
    tekst: 'Velg «Bruk uten server» på innloggingen. Søk, radio og lyd hentes rett fra YouTube. Favoritter, spillelister og historikk lagres på telefonen.',
  },
  {
    id: 'yt-rett-til-telefonen', versjon: '0.3.85', illustrasjon: 'merke', plattformer: ['ios', 'android'],
    tittel: 'Sanger serveren ikke har',
    tekst: 'Telefonen henter nå lyden rett fra YouTube. Går det ikke, tar serveren over. Du kan slå det av under Innstillinger → Feilsøking.',
  },
  {
    id: 'listeimport', versjon: '0.3.84', illustrasjon: 'merke',
    tittel: 'Hent spillelister til biblioteket',
    tekst: 'Med serveren satt opp kan du importere fra Spotify og YouTube. Bruk samme lenke for å synkronisere nye sanger. Du kan også velge tekstkilde under sangteksten.',
  },
  {
    id: 'spilleliste-glassvalg', versjon: '0.3.84', illustrasjon: 'merke', plattformer: ['ios'],
    tittel: 'Sortering i spillelister',
    tekst: 'Trykk på rekkefølgen i spillelisten. I den nye glassmenyen står en hake ved valget ditt.',
  },
  {
    id: 'pause-ved-start', versjon: '0.3.84', illustrasjon: 'merke', plattformer: ['ios', 'android'],
    tittel: 'Pause med én gang',
    tekst: 'Du kan sette sangen på pause allerede mens den lastes inn.',
  },
  {
    id: 'tekst-bak-mikrofon', versjon: '0.3.84', illustrasjon: 'merke',
    tittel: 'Mer plass til sangteksten',
    tekst: 'Sangteksten ruller bak mikrofonen og tones ut nederst på skjermen.',
  },
  {
    id: 'ordtider-forst', versjon: '0.3.84', illustrasjon: 'merke',
    tittel: 'Følg sangen ord for ord',
    tekst: 'Med oppdatert server velger spilleren ordtider fra Unison først. Hvis de mangler, prøver den biblioteket ditt og deretter LRCLIB.',
  },
  {
    id: 'karaoke-stereo', versjon: '0.3.84', illustrasjon: 'merke',
    tittel: 'Syng med',
    tekst: 'Åpne sangteksten og trykk på mikrofonen for å dempe vokalen i stereosanger fra biblioteket. På mobilen drar du opp for mer vokal og ned for mindre. Effekten avhenger av miksen og krever oppdatert server.',
  },
  {
    id: 'startmerke-384', versjon: '0.3.84', illustrasjon: 'bevegelse', plattformer: ['ios', 'android'],
    tittel: 'Ny oppstart',
    tekst: 'Skjoldet, spillpilen og lydbølgene kommer til syne mens appen åpnes. Med redusert bevegelse toner merket rolig ut.',
  },
  {
    id: 'omslag-384', versjon: '0.3.84', illustrasjon: 'ko',
    tittel: 'Mykere overganger mellom sanger',
    tekst: 'Spilleren gjør neste omslag klart på forhånd. På datamaskinen kan du bla i søkeforslag med piltastene og velge med Enter.',
  },
  {
    id: 'tekst-384', versjon: '0.3.84', illustrasjon: 'merke', plattformer: ['ios'],
    tittel: 'Sangtekst i fargene fra omslaget',
    tekst: 'På iPhone starter teksten høyere på skjermen over fargene fra omslaget. Når ordene har tidskoder, fylles de gradvis og løftes litt på lange toner. På iPhone hentes snarveier og omslag tidligere. Logoen venter til første side er klar.',
  },
  {
    id: 'sok-384', versjon: '0.3.84', illustrasjon: 'merke',
    tittel: 'Raskere søk i biblioteket',
    tekst: 'Du får artistforslag mens du skriver. Treff fra biblioteket kan vises før de andre musikktjenestene svarer.',
  },
  {
    id: 'sporbytte-384', versjon: '0.3.84', illustrasjon: 'ko', plattformer: ['ios'],
    tittel: 'Når neste sang skal starte',
    tekst: 'Spilleren bruker vanlig bufring mellom sangene og prøver samme spor igjen hvis det ikke starter i bakgrunnen.',
  },
  {
    id: 'hjem-384', versjon: '0.3.84', illustrasjon: 'bevegelse',
    tittel: 'Raskere tilbake til musikken',
    tekst: 'Startbildet har fått en kortere, roligere overgang. Trykk på sangen som spiller på Hjem for å åpne spilleren. Bakgrunnen skifter mykt mellom omslagsfargene. På mobil kan du sveipe gjennom filtrene uten en pil over teksten. Flere sider viser forrige innhold mens de henter nytt.',
  },
  {
    id: 'sonos-384', versjon: '0.3.84', illustrasjon: 'ikoner',
    tittel: 'Sonos-valg i Skjold',
    tekst: 'Åpne en Sonos-spiller på lokalnettet for å dempe lyden eller spille sammen med et annet Sonos-rom.',
  },
  {
    id: 'romstyring-384', versjon: '0.3.84', illustrasjon: 'merke',
    tittel: 'En samlet oversikt over spillerne dine',
    tekst: 'Se hva som spiller i hvert rom. Trykk på en høyttaler for å styre lyden eller velge lydprofil under Lyd og oppsett. Grupper spillerne etter merke eller tilkobling.',
  },
  {
    id: 'spillerglass-383', versjon: '0.3.83', illustrasjon: 'bevegelse', plattformer: ['ios'],
    tittel: 'Jevnere bakgrunn i søket',
    tekst: 'Søkefeltet og treffene deler nå bakgrunn også i mørk modus. Glassknappene i spilleren får effekten når spilleren er helt åpen.',
  },
  {
    id: 'tilpasning-382', versjon: '0.3.82', illustrasjon: 'bevegelse',
    tittel: 'Siste sanger fra artister og band',
    tekst: 'Se de nyeste sangene på artistsiden, sortert etter utgivelsesår. Minispilleren på iPad tilpasser seg smale vinduer. Android beholder valgt fane når du bretter ut skjermen. På nett kan du fortsette å skrive mens serveren svarer.',
  },
  {
    id: 'fjordpuls-381', versjon: '0.3.81', illustrasjon: 'merke', plattformer: ['web'],
    tittel: 'Ny innlogging i Skjold Musikk',
    tekst: 'På nett, Mac og Windows velger du innloggingsmåte direkte. Under Flere valg finner du blant annet servervalg og konto.',
  },
  {
    id: 'konto-skrivebord-379', versjon: '0.3.79', illustrasjon: 'merke', plattformer: ['web'],
    tittel: 'Ny innloggingsside på Mac og Windows',
    tekst: 'Når du har koblet til serveren, kjenner du igjen plateomslaget fra velkomstskjermen.',
  },
  {
    id: 'yt-reserve-378', versjon: '0.3.78', illustrasjon: 'merke', plattformer: ['ios', 'android'],
    tittel: 'Søket virker når serveren er nede',
    tekst: 'Da ser du sangene du har lastet ned, og treff rett fra YouTube Music. Telefonen henter lyden selv når YouTube tillater det.',
  },
  {
    id: 'yt-forside-377', versjon: '0.3.77', illustrasjon: 'ikoner',
    tittel: 'YouTube Music har fått egen forside',
    tekst: 'Se populære låter, topplister og forslag før du søker. Trykk på en sang for å spille den i den vanlige spilleren.',
  },
  {
    id: 'omslagslys-377', versjon: '0.3.77', illustrasjon: 'bevegelse',
    tittel: 'Appen tar farge fra sangen',
    tekst: 'Hjem, Søk, Nytt og YouTube Music får fargene fra omslaget til sangen som spilles. Beste treff i søket vises som et stort kort.',
  },
  {
    id: 'yt-klar-377', versjon: '0.3.77', illustrasjon: 'merke',
    tittel: 'Sanger fra YouTube gjøres klare på forhånd',
    tekst: 'De to øverste sangene fra YouTube Music hentes mens du ser på treffene, så de kan starte raskere når du trykker.',
  },
  {
    id: 'lys-modus-375', versjon: '0.3.76', illustrasjon: 'merke',
    tittel: 'Lys modus i Skjold Musikk',
    tekst: 'Musikk følger nå lys og mørk modus på enheten din. På Hjem får lange titler mer plass, og en pil viser når du kan bla til flere filtre.',
  },
  {
    id: 'lys-widget-375', versjon: '0.3.76', illustrasjon: 'merke', plattformer: ['ios'],
    tittel: 'Lettere å lese widgetene i lys modus',
    tekst: 'Widgetene på Hjem-skjermen har fått lys bakgrunn og mørk tekst når du bruker lys modus.',
  },
  {
    id: 'lokal-hjem-375', versjon: '0.3.76', illustrasjon: 'merke', plattformer: ['ios', 'android'],
    tittel: 'Musikk når serveren er nede',
    tekst: 'Hjem viser nedlastet musikk, spillelister og Skjold-enheter på lokalnettet. Forbindelsen prøves igjen av seg selv.',
  },
  {
    id: 'lokal-nett-375', versjon: '0.3.76', illustrasjon: 'merke', plattformer: ['web'],
    tittel: 'Hjem prøver igjen automatisk',
    tekst: 'Mister nettsiden kontakten med serveren, prøver Hjem igjen av seg selv.',
  },
  {
    id: 'yt-sok-376', versjon: '0.3.76', illustrasjon: 'ikoner',
    tittel: 'Eget søk i YouTube Music',
    tekst: 'Trykk på «YouTube Music» på Hjem eller i søket. Sangene spilles i den vanlige spilleren, og det du har fra før, spilles fra ditt eget bibliotek.',
  },
  {
    id: 'unison-ord', versjon: '0.3.76', illustrasjon: 'bevegelse',
    tittel: 'Følg sangen ord for ord',
    tekst: 'Når Unison har tidskoder for ordene, lyser de opp i takt med sangen. Du kan fortsatt trykke på en linje for å hoppe dit. Serveren må være oppdatert.',
  },
  {
    id: 'mobilsok-370', versjon: '0.3.76', illustrasjon: 'ikoner', plattformer: ['ios', 'android'],
    tittel: 'Ny søkelinje på mobil',
    tekst: 'Trykk på lydbølgen ved siden av søkefeltet for å finne ut hvilken sang som spilles. Mikrofonen lar deg si det du vil søke etter.',
  },
  {
    id: 'spillerbolge-370', versjon: '0.3.76', illustrasjon: 'bevegelse',
    tittel: 'Se hva som spiller',
    tekst: 'En liten lydbølge beveger seg ved sangtittelen i hurtigvalgene på Hjem. Den står stille hvis du har valgt redusert bevegelse.',
  },
  {
    id: 'ios-mp3-370', versjon: '0.3.76', illustrasjon: 'ko', plattformer: ['ios'],
    tittel: 'Kortere startbuffer for MP3',
    tekst: 'Spilleren ber om mindre lyd på forhånd når du starter en MP3-sang fra biblioteket. Vanlig bufring tar over når sangen er i gang.',
  },
  {
    id: 'yt-direkte-375', versjon: '0.3.76', illustrasjon: 'ko', plattformer: ['ios', 'android'],
    tittel: 'Prøv YouTube rett til telefonen',
    tekst: 'Telefonen kan nå hente YouTube-lyden selv. Slå det på under «Feilsøking» i Innstillinger. Går det ikke, brukes serveren som før.',
  },
  {
    id: 'domene-374', versjon: '0.3.74', illustrasjon: 'merke', plattformer: ['ios', 'android'],
    tittel: 'Enklere å koble til Skjold OS',
    tekst: 'Skriv bare domenet ditt, så finner Musikk Skjold OS. Må du koble til på nytt, viser appen det med en gang.',
  },
  {
    id: 'telefon-373', versjon: '0.3.73', illustrasjon: 'merke', plattformer: ['ios', 'android'],
    tittel: 'Logg inn med telefonen',
    tekst: 'Når Skjold OS er oppdatert, kan du logge inn på nettsiden med Musikk-appen. Ha appen åpen og velg tallet du ser på nettsiden. Er det ikke deg, velger du Nei.',
  },
  {
    id: 'youtube-372', versjon: '0.3.72', illustrasjon: 'bevegelse',
    tittel: 'Raskere start fra YouTube Music',
    tekst: 'Sanger du ikke har selv, starter mye raskere når serveren også er oppdatert. Recap viser hva som kommer før du har spilt noe, og Bøker forteller hvor du velger mappa.',
  },
  {
    id: 'rettelser-371', versjon: '0.3.71', illustrasjon: 'bevegelse',
    tittel: 'Bedre styring av rommene',
    tekst: 'Bytter du fra ett rom til et annet, stopper det første. Sovetimeren og tilfeldig rekkefølge virker også i rommene. Appen sier fra når noe ikke ble lagret, og spør før noe slettes.',
  },
  {
    id: 'oppstart-371', versjon: '0.3.71', illustrasjon: 'bevegelse', plattformer: ['ios', 'android'],
    tittel: 'Raskere oppstart',
    tekst: 'Appen åpner raskere, og du slipper den svarte skjermen før innholdet kommer. Hjem viser det du så sist med en gang og oppdaterer seg mens du ser på. Siden blir stående når appen bytter mellom adressen hjemme og ute.',
  },
  {
    id: 'domene-370', versjon: '0.3.70', illustrasjon: 'adresse', plattformer: ['ios', 'android'],
    tittel: 'Skriv domenet én gang',
    tekst: 'Har du skrevet Skjold-domenet i en annen Skjold-app på enheten, kjenner Musikk det og spør ikke igjen. Skriver du det her, kan de andre appene bruke det. Bare domenet deles, aldri innloggingen din.',
  },
  {
    id: 'velger-369', versjon: '0.3.69', illustrasjon: 'merke', plattformer: ['ios'],
    tittel: 'Velg spilleliste i ny drakt',
    tekst: 'Arket der du velger spilleliste ser nå ut som sangmenyen. Øverst kan du søke, sortere etter flest sanger eller la appen velge for deg. Når du huker av sanger, står linja med valgene rett over menyen nederst, eller over sangen som spilles.',
  },
  {
    id: 'menyer-368', versjon: '0.3.68', illustrasjon: 'merke', plattformer: ['ios', 'android'],
    tittel: 'Like menyer',
    tekst: 'Valg av spilleliste og menyene for spillelister, album, podkaster og radiokanaler ser nå ut som sangmenyen. Søkeknappen øverst på Media finnes nå også når du står på Radio. Krysset ved søkefeltet vises bare når du har skrevet noe.',
  },
  {
    id: 'feilsoking-367', versjon: '0.3.67', illustrasjon: 'merke', plattformer: ['ios', 'android'],
    tittel: 'Feilsøking i innstillingene',
    tekst: 'Nederst i innstillingene ligger «Feilsøking». Der ser du hva spilleren har gjort, og kan dele loggen hvis musikken stopper. Adresser og tilgang lagres ikke.',
  },
  {
    id: 'innstillinger-367', versjon: '0.3.67', illustrasjon: 'merke', plattformer: ['ios', 'android'],
    tittel: 'Ryddigere innstillinger',
    tekst: 'Innstillingene er delt i grupper, og radene viser hva som er valgt. Radio og autospill ligger øverst, og søket finner flere valg.',
  },
  {
    id: 'innlogging-366', versjon: '0.3.66', illustrasjon: 'adresse',
    tittel: 'Ny innlogging',
    tekst: 'Du skriver Skjold-domenet ditt én gang og logger inn med Skjold. Innlogging rett mot Musikk-serveren ligger under «Bruk lokal server».',
  },
  {
    id: 'ios-start-365', versjon: '0.3.65', illustrasjon: 'ko', plattformer: ['ios'],
    tittel: 'Kortere ventetid før musikken starter',
    tekst: 'Sanger fra biblioteket kan starte tidligere. Når musikken er i gang, tilpasser spilleren bufringen til forbindelsen din.',
  },
  {
    id: 'android-start-365', versjon: '0.3.65', illustrasjon: 'ko', plattformer: ['android'],
    tittel: 'Raskere fra bibliotek til avspilling',
    tekst: 'Spilleren åpner køen på sangen du valgte. Lange spillelister laster de synlige radene først, og nylig besøkte sider vises mens de oppdateres.',
  },
  {
    id: 'ios-ko-364', versjon: '0.3.64', illustrasjon: 'ko', plattformer: ['ios'],
    tittel: 'Raskere i gang med musikken',
    tekst: 'Store spillelister starter direkte på sangen du velger. Vi har også rettet en krasj når Chromecast-enheter dukker opp på nettverket.',
  },
  {
    id: 'oppstart-363', versjon: '0.3.63', illustrasjon: 'merke',
    tittel: 'En ny start for Skjold Musikk',
    tekst: 'Når du starter appen, glir skjoldet på plass mens musikken lastes inn. Oppstarten følger lys og mørk modus og tilpasser seg redusert bevegelse.',
  },
  {
    id: 'widgeter-362', versjon: '0.3.62', illustrasjon: 'ikoner', plattformer: ['ios', 'android'],
    tittel: 'Musikk og podkaster på startskjermen',
    tekst: 'Legg til «Hør på nytt» for å spille det siste albumet igjen. Med podkastwidgeten kan du starte en episode rett fra startskjermen.',
  },
  {
    id: 'spiller-361', versjon: '0.3.61', illustrasjon: 'bevegelse', plattformer: ['ios', 'android'],
    tittel: 'Fra fullskjerm til minispiller',
    tekst: 'Sveip spilleren ned, så glir den på plass i minispilleren. Et kort drag lar deg bli i fullskjerm.',
  },
  {
    id: 'hoyttalere-360', versjon: '0.3.60', illustrasjon: 'ikoner',
    tittel: 'Finn høyttaleren din',
    tekst: 'Under Skjold kan du se andre høyttalere etter merke eller tilkobling. Trykk på et rom for å se avspillingsvalgene.',
  },
  {
    id: 'fane-359', versjon: '0.3.59', illustrasjon: 'bevegelse', plattformer: ['ios', 'android'],
    tittel: 'Rett til toppen',
    tekst: 'Trykk på fanen du allerede er i for å rulle til toppen. Har du sveipet frem Fjern på minispilleren? Trykk på sangen for å lukke knappen og fortsette å lytte.',
  },
  {
    id: 'ko-358', versjon: '0.3.58', illustrasjon: 'ko',
    tittel: 'Flere valg i køen',
    tekst: 'Hold inne en sang i Neste i kø for å legge den i en spilleliste, dele den eller åpne albumet. På nett kan du høyreklikke.',
  },
  {
    id: 'haptikk-358', versjon: '0.3.58', illustrasjon: 'bevegelse', plattformer: ['android'],
    tittel: 'Kjenn når du kan slippe',
    tekst: 'Sveip minispilleren mot venstre. Et lite klikk forteller deg når du kan slippe for å vise Fjern. Musikk bruker nå telefonens egne vibrasjonseffekter.',
  },
  {
    id: 'spilleliste-357', versjon: '0.3.57', illustrasjon: 'bevegelse', plattformer: ['ios', 'android'],
    tittel: 'Hold inne en spilleliste',
    tekst: 'I Bibliotek kan du holde inne en spilleliste for å flytte den, slå den sammen med en annen, velge sanger, laste ned, dele eller slette.',
  },
  {
    id: 'nedlastet-357', versjon: '0.3.57', illustrasjon: 'ko', plattformer: ['ios', 'android'],
    tittel: 'Se hva som lastes ned',
    tekst: 'Under Nedlastet kan du følge fremdriften og velge Album, Enkeltsanger eller Spillelister. Mens appen er åpen, sjekker den oftere om Wi-Fi er tilbake.',
  },
  {
    id: 'podme-deling-356', versjon: '0.3.56', illustrasjon: 'ikoner',
    tittel: 'Del Podme med andre i Musikk',
    tekst: 'På en oppdatert Musikk-server kan administratorer dele lyttetilgang under Innstillinger → Podme. De som får tilgang, følger podkaster og lagrer fremdrift på sin egen bruker.',
  },
  {
    id: 'android-ko-355', versjon: '0.3.55', illustrasjon: 'ko', plattformer: ['android'],
    tittel: 'Tilbake avslutter flervalg',
    tekst: 'Når du har valgt sanger, kan du sveipe tilbake for å oppheve valget og bli i spillelisten. Køen fyller hele bredden, og det er lettere å se hvilke spillelister sangen er lagret i.',
  },
  {
    id: 'android-valg-353', versjon: '0.3.53', illustrasjon: 'ikoner', plattformer: ['android'],
    tittel: 'Større knapper i sangmenyen',
    tekst: 'Spill neste, Legg i spilleliste og Del har fått større knapper. På Radio finner du en ny plussknapp ved søket. Når du velger snarvei til Hjem, ser du hvilken spilleliste som er valgt.',
  },
  {
    id: 'fjern-351', versjon: '0.3.51', illustrasjon: 'bevegelse', plattformer: ['ios', 'android'],
    tittel: 'Velg hvor langt du sveiper',
    tekst: 'Sveip minispilleren halvveis mot venstre for å vise Fjern. Sveip tilbake for å angre, eller helt ut for å stoppe avspillingen og tømme køen.',
  },
  {
    id: 'sveip-350', versjon: '0.3.50', illustrasjon: 'bevegelse', plattformer: ['ios', 'android'],
    tittel: 'Sveip bort minispilleren',
    tekst: 'Sveip mot venstre på minispilleren for å stoppe avspillingen og tømme køen. Et kort drag lar spilleren bli stående.',
  },
  {
    id: 'bluetooth-326', versjon: '0.3.26', illustrasjon: 'merke', plattformer: ['ios', 'android'],
    tittel: 'Sett opp Wi-Fi med Bluetooth',
    tekst: 'Under Legg til enhet finner appen Skjold-enheter i Bluetooth-oppsett. Velg enheten og skann Wi-Fi-koden på ruteren eller skriv inn passordet. Mobilen kan bli på hjemmenettet.',
  },
  {
    id: 'godkjenn-325', versjon: '0.3.25', illustrasjon: 'merke', plattformer: ['ios', 'android'],
    tittel: 'Godkjenn innlogging i Musikk',
    tekst: 'Logg inn på nytt med Skjold via HTTPS på en oppdatert Musikk-server. Når du logger inn på en annen enhet, kan du åpne Musikk og velge tallet du ser der.',
  },
  {
    id: 'bakgrunn-320', versjon: '0.3.20', illustrasjon: 'ko', plattformer: ['ios', 'android'],
    tittel: 'Ny musikk i bakgrunnen',
    tekst: 'På Wi-Fi kan nedlastede spillelister og det smarte utvalget oppdateres mens appen er lukket. Enheten bestemmer når.',
  },
  {
    id: 'smart-319', versjon: '0.3.19', illustrasjon: 'ko', plattformer: ['ios', 'android'],
    tittel: 'Smarte nedlastinger',
    tekst: 'Nedlastede spillelister oppdateres på Wi-Fi. Under Nedlastet kan du også velge et automatisk utvalg fra de siste 7 eller 30 dagene.',
  },
  {
    id: 'spillerbilder-318', versjon: '0.3.18', illustrasjon: 'ikoner',
    tittel: 'Kjenn igjen høyttalerne dine',
    tekst: 'Argon, Yamaha R-N602 og SYMFONISK-bordlampen har fått egne bilder under Andre høyttalere.',
  },
  {
    id: 'ipad-rom-317', versjon: '0.3.17', plattformer: ['ios'], illustrasjon: 'merke',
    tittel: 'Rom og kontroller side om side på iPad',
    tekst: 'Velg et rom til venstre og styr lyden til høyre i brede vinduer. Sidemenyen bruker nå iPadens eget sidepanel.',
  },
  {
    id: 'android-faner-0317',
    versjon: '0.3.17',
    tittel: 'Raskere fanebytte',
    tekst: 'På Android beholder fanene innholdet og rulleposisjonen når du bytter mellom dem.',
    illustrasjon: 'bevegelse',
    plattformer: ['android'],
  },
  {
    id: 'media-spiller-0316',
    versjon: '0.3.16',
    tittel: 'Podkaster og radio i Media',
    tekst: 'Du finner podkaster og radio i fanen Media. Trykk hvor som helst på omslaget for å spille av eller pause. Ikonet vises alltid i midten.',
    illustrasjon: 'bevegelse',
  },
  {
    id: 'rommaaling-mobil',
    versjon: '0.3.15',
    tittel: 'Mål lyden der du sitter',
    tekst: 'Under Rom og høyttalere kan du spille testlyder, måle med mobilen og tilpasse stereo og romkorreksjon.',
    illustrasjon: 'merke',
    plattformer: ['ios', 'android'],
  },
  {
    id: 'android-fem-faner',
    versjon: '0.3.14',
    tittel: 'Bøker ligger i Bibliotek',
    tekst: 'Du finner lydbøkene og e-bøkene dine under Bibliotek. Det gir mer plass til de fem fanene i menyen.',
    illustrasjon: 'merke',
    plattformer: ['android'],
  },
  {
    id: 'eq-drag',
    versjon: '0.3.13',
    tittel: 'Juster equalizeren uten at siden flytter seg',
    tekst: 'Dra opp eller ned på et frekvensbånd for å endre lyden. Dra mellom båndene for å rulle videre.',
    illustrasjon: 'bevegelse',
  },
  {
    id: 'squeezebox-rom',
    versjon: '0.3.12',
    tittel: 'Egen spiller for Squeezebox',
    tekst: 'Styr volum og avspilling rett fra romkortet. Trykk på navnet eller bildet for å se hva som spiller og styre musikken uten å bytte kø.',
    illustrasjon: 'merke',
  },
  {
    id: 'sky-oppsett',
    versjon: '0.3.11',
    tittel: 'Enklere oppsett med Skjold-konto',
    tekst: 'Når du har gitt Musikk tilgang, kobles nye enheter til kontoen din under oppsett. Har du flere hjem, velger du hvor enheten skal stå.',
    illustrasjon: 'merke',
  },
  {
    id: 'volum-direkte',
    versjon: '0.3.10',
    tittel: 'Hør volumet mens du drar',
    tekst: 'På enhetssiden følger lyden fingeren din. Dra litt lenger for å åpne innstillingene under spilleren, eller trykk på Kilder og brytere.',
    illustrasjon: 'bevegelse',
    plattformer: ['ios', 'android'],
  },
  {
    id: 'lokal-lyrion',
    versjon: '0.3.9',
    tittel: 'Finn Squeezebox på et annet nett',
    tekst: 'Hvis radioen mangler under Andre høyttalere, kan du lime inn den lokale nettadressen til Lyrion. Innstillingene hjemme forblir uendret.',
    illustrasjon: 'adresse',
    plattformer: ['ios', 'android'],
  },
  {
    id: 'lyd-soner',
    versjon: '0.3.8',
    tittel: 'Velg rom og finjuster lyden',
    tekst: 'Se hva som spiller mens du velger rom. Du kan justere volumet for hvert rom i sonevelgeren og dra i de fem båndene i equalizeren.',
    illustrasjon: 'ikoner',
    plattformer: ['ios', 'android'],
  },
  {
    id: 'web-innstillinger',
    versjon: '0.3.8',
    tittel: 'Finn innstillingene raskere',
    tekst: 'På brede skjermer kan du søke etter funksjoner og mediekilder i sidemenyen. Under Mediekilder kan du velge hva som skjer når flere kilder har samme låt.',
    illustrasjon: 'ikoner',
    plattformer: ['web'],
  },
  {
    id: 'rom-kontroller',
    versjon: '0.3.7',
    tittel: 'Skann og styr høyttalerne',
    tekst: 'Skann enhetens QR-kode i mobilappen. Romkortene har fått farger og spillknappen står ved låten. Dra i volumlinjen eller spol i låter som støtter det.',
    illustrasjon: 'ikoner',
  },
  {
    id: 'rom-modeller',
    versjon: '0.3.6',
    tittel: 'Kjenn igjen høyttalerne dine',
    tekst: 'Se modellbilder i romoversikten og under oppsett. Velg lydprofil fra høyttalersiden og finn andre spillere med filtrene for Lyrion og UPnP/DLNA.',
    illustrasjon: 'ikoner',
  },
  {
    id: 'rom-lyd-cast',
    versjon: '0.3.5',
    tittel: 'Høyttalerne samlet på ett sted',
    tekst: 'Se månedens lyttermerker i Bibliotek. Under Skjold finner du også Lyrion og UPnP/DLNA. Juster lyden med fem stående bånd på Skjold-enhetene. Lukk Cast med krysset eller dra ned fra toppen av kortet.',
    illustrasjon: 'ikoner',
  },
  {
    id: 'yubal-sporfeil',
    versjon: '0.3.4',
    tittel: 'Prøv nedlastingen igjen',
    tekst: 'Under Nedlastinger ser du hvilke spor som feilet og hvilke som venter på biblioteket. Velg «Prøv igjen» for å hente et spor på nytt.',
    illustrasjon: 'ko',
  },
  {
    id: 'cast-lokalnett',
    versjon: '0.3.3',
    tittel: 'Spill på hytta',
    tekst: 'Skjold Cast leter på nettet telefonen er koblet til. Velg «Søk på nytt» når du har byttet nett.',
    illustrasjon: 'merke',
    plattformer: ['ios', 'android'],
  },
  {
    id: 'musikk-koksgrå',
    versjon: '0.3.2',
    tittel: 'Ny bakgrunn i Musikk',
    tekst: 'Musikk har fått en nøytral, nesten svart bakgrunn og koksgrå menyer og kort.',
    illustrasjon: 'merke',
  },
  {
    id: 'skjold-veiviser',
    versjon: '0.3.2',
    tittel: 'Sett opp en Skjold-enhet',
    tekst: 'Plussknappen i Skjold viser veien fra Wi-Fi eller Ethernet til rom, Skjold Cloud og lydtest. Du kan også fortsette lokalt.',
    illustrasjon: 'merke',
    plattformer: ['ios', 'android'],
  },
  {
    id: 'skjold-romkort',
    versjon: '0.3.2',
    tittel: 'Samle rom i én sone',
    tekst: 'Åpne Skjold og velg Sone på rommet som skal styre musikken. Velg flere rom, juster volumet eller del sonen igjen.',
    illustrasjon: 'merke',
    plattformer: ['ios', 'android'],
  },
  {
    id: 'skjold-lokal-styring',
    tittel: 'Styr Skjold uten innlogging',
    tekst: 'Velg «Styr Skjold lokalt» på velkomstskjermen for å sette opp enheter og styre rom på samme nett. Du trenger verken konto eller musikkserver.',
    illustrasjon: 'merke',
    plattformer: ['ios', 'android'],
  },
  {
    id: 'yubal-synk-na',
    versjon: '0.3.1',
    tittel: 'Synk spillelister med én gang',
    tekst: 'Lim inn en spilleliste under Nedlastinger. Følg den i køen, og åpne den fra biblioteket når sangene er importert.',
    illustrasjon: 'merke',
  },
  {
    id: 'skjold-lys-radio',
    versjon: '0.3.1',
    tittel: 'Lys og radio i Skjold-fanen',
    tekst: 'Velg en enhet for å spille eller legge til radiofavoritter. På Skjold Touch kan du også stille inn LED-stripen og snu volumhjulet.',
    illustrasjon: 'merke',
  },
  {
    id: 'skjold-fanen',
    versjon: '0.3.0',
    tittel: 'Skjold-enhetene i Musikk',
    tekst: 'Den nye fanen «Skjold» viser Skjold-enhetene på nettet ditt: hva som spiller, volum og kilde. Trykk på en enhet for lyd og EQ, høyttalerprofil, navn, Wi-Fi, programvare og omstart. Velg rom som skal spille sammen, og legg til nye enheter med «Legg til Skjold-enhet». I en nettleser vises bare en forklaring, siden den ikke kan finne enhetene. «Nytt» har flyttet inn på Hjem: trykk på brikken «Nytt» øverst.',
    illustrasjon: 'merke',
  },
  {
    id: 'appvelger-favoritter',
    tittel: 'Favoritter i appvelgeren',
    tekst: 'Øverst i appvelgeren (rutenettet med Skjold-tjenestene) står nå «Favoritter» i et eget, varmt panel. Trykk på blyanten for å velge: trykk på en tjeneste for å fjerne eller legge den til, og flytt med pilene. Resten av tjenestene står under. Torden, Huske og Konto har fått sine egne ikoner.',
    illustrasjon: 'ikoner',
  },
  {
    id: 'spillerlinja-tom-plass',
    tittel: 'Trykk hvor som helst på spillerlinja',
    tekst: 'Klikk eller trykk på tom plass i spillerlinja nederst, så åpnes spilleren i fullskjerm, akkurat som med pila. Knappene, volumet og tidslinja gjør fortsatt bare sitt, og du kan spole som før. Med tastaturet: Tab til linja og trykk Enter eller mellomrom.',
    illustrasjon: 'merke',
  },
  {
    id: 'dlna-og-flere-lyrion',
    tittel: 'Spill på DLNA-spillere',
    tekst: 'TV-er, forsterkere og høyttalere med DLNA står nå i Skjold Cast, sammen med Skjold-enhetene. Du kan spole, endre volum og gå til neste sang. Alle Lyrion-serverne hjemme legges også til av seg selv. Ser du ikke en spiller, trykk «Søk på nytt».',
    illustrasjon: 'merke',
  },
  {
    id: 'mykere-bevegelse',
    tittel: 'Mykere bevegelser',
    tekst: 'Spilleren følger fingeren når du drar den ned, og glir videre når du slipper. Menyer, lister og knapper kommer rolig inn, uten sprett. Har du slått på «Reduser bevegelse», toner alt i stedet.',
    illustrasjon: 'bevegelse',
  },
  {
    id: 'ko-og-sveip',
    tittel: 'Sorter køen og sveip på sanger',
    tekst: 'Dra i håndtaket i køen for å flytte en sang. Sveip mot venstre for å fjerne den. I sanglistene sveiper du mot høyre for å spille neste, og mot venstre for å legge i kø.',
    illustrasjon: 'ko',
    plattformer: ['ios', 'android'],
  },
  {
    id: 'beste-adresse',
    tittel: 'Finner serveren selv',
    tekst: 'Appen prøver alle adressene til serveren samtidig, og bruker den beste som svarer: hjemme, Tailscale eller ute. En adresse som ikke svarer, velges aldri. Vil du begynne på nytt, trykk «Glem server» i innstillingene.',
    illustrasjon: 'adresse',
    plattformer: ['ios', 'android'],
  },
  {
    id: 'ikoner-lys-mork-tonet',
    tittel: 'Mørkt og tonet ikon',
    tekst: 'App-ikonet følger hjemskjermen. Det er lyst, mørkt eller tonet, slik du har valgt i iOS 18 og nyere.',
    illustrasjon: 'ikoner',
    plattformer: ['ios'],
  },
];

/** Tolker det som er lagret på enheten. Ugyldig eller ingenting = null. */
export function lesSett(lagret: string | null): string[] | null {
  if (!lagret) return null;
  try {
    const v = JSON.parse(lagret);
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : null;
  } catch {
    return null;
  }
}

/**
 * Hva som regnes som sett ved oppstart.
 * - Lagret liste: den brukes.
 * - Ingen liste, men appen var i bruk fra før (innlogget): en oppdatering. Ingenting er sett, så arket vises.
 * - Ingen liste og ikke i bruk: ny installasjon. Alt regnes som sett, så arket ikke vises.
 */
export function settVedStart(lagret: string[] | null, varIBruk: boolean, liste: Nyhet[] = NYHETER): string[] {
  if (lagret) return lagret;
  return varIBruk ? [] : liste.map((n) => n.id);
}

/** Nyhetene brukeren ikke har sett, for denne plattformen. */
export function usette(sett: Iterable<string>, plattform: string, liste: Nyhet[] = NYHETER): Nyhet[] {
  const s = new Set(sett);
  return liste.filter((n) => !s.has(n.id) && gjelder(n, plattform));
}

/** Alle nyhetene for denne plattformen (for «Hva er nytt» i innstillingene). */
export function forPlattform(plattform: string, liste: Nyhet[] = NYHETER): Nyhet[] {
  return liste.filter((n) => gjelder(n, plattform));
}

const gjelder = (n: Nyhet, plattform: string) => !n.plattformer?.length || (n.plattformer as string[]).includes(plattform);

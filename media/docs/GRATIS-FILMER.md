# Gratis filmer

Gratis filmer viser filmer og serier som er lovlige å se gratis. Skjold strømmer dem rett fra kilden. Administratorer kan
også laste dem ned til biblioteket (se «Last ned til biblioteket») – men aldri fra YouTube.
Modulen er **av som standard**. Når en administrator slår den på, ser bare administratorer den, til «Alle brukere» velges
(Innstillinger › Server › Gratis filmer). Barneprofiler ser den aldri – kildene har ingen aldersgrenser.

API-et står i [API.md](API.md#gratis-filmer-docsgratis-filmermd). Koden ligger i `server/src/free/`.

## Hva som er med

Bare innhold som er i offentlig eiendom, har en Creative Commons-lisens, eller er lagt ut gratis av rettighetshaveren selv.
Lisensen og opphavet vises på hver film.

| Kilde | Hva | Hvordan | Lisensregel |
|---|---|---|---|
| **Internet Archive** | Spillefilmer: klassikere, film noir, skrekk og science fiction, stumfilm, komedie | `advancedsearch.php` (lister og søk) og `metadata/<id>` (fil og detaljer). Bilde fra `services/img/<id>` | Bare de kuraterte samlingene (`feature_films`, `film_noir`, `SciFi_Horror`, `silent_films`, `Comedy_Films`). Med CC- eller PD-adresse i `licenseurl`: godtatt. Uten lisens: bare filmer fra 1970 eller eldre. Nyere filmer uten lisens og filmer uten kjent år hoppes over |
| **YouTube** | Hele filmer fra offisielle kanaler | Offentlige RSS-strømmer, ingen nøkkel. Spilles i YouTube sin innebygde spiller (`youtube-nocookie.com`) | Bare kanalene i `server/src/free/channels.ts`. Videoer fra andre kanaler avvises (`404`). Trailere, klipp og #shorts filtreres bort |
| **Blender Studio** | De åpne filmene (Elephants Dream, Big Buck Bunny, Sintel, Tears of Steel, Cosmos Laundromat, Agent 327, Spring, Coffee Run, Sprite Fright, Charge, Wing It!) | Fast liste i `server/src/free/blender.ts`. Fil, bilde og lisens fra Wikimedia Commons; reserve: Internet Archive og download.blender.org | CC BY (Blender Foundation). Kreditering: «Blender Foundation – studio.blender.org» |
| **Wikimedia Commons** | Kortfilmer og dokumentarer | MediaWiki-API-et (`generator=search`, `filetype:video`). Lisens og opphav fra `extmetadata` | Bare videoer med offentlig eiendom, CC0 eller CC-lisens, minst 4 minutter i radene |

### Velge fil

- **Internet Archive:** H.264 i `.mp4` først, så MPEG4, 512 kb MPEG4, WebM og Ogg. Trailere, prøver og filer under 5 MB
  hoppes over. Største fil innenfor samme format.
- **Commons:** en ferdig omkoding (MP4, ellers VP9/WebM, helst 720p–1080p), ellers originalfilen.

## Serier

Internet Archive har mye som egentlig er serier: filmserier med kapitler, tegnefilmer og TV-episoder. Gratis filmer viser
dem som serier med episoder (`kind: "series"`), og de lastes ned til seriebiblioteket.

- **Episodemønster i tittelen:** «S01E02», «1x02», «Episode 12», «Ep. 3», «Chapter 4» (også romertall). Poster med samme
  serienavn blir ett seriekort (`archive:serie:auto-<navn>`). «Part 1/2», «Reel» og «Del» er deler av en film, ikke episoder.
- **Én post med mange filer:** minst tre videoer med episodemønster i navnet (eller en kuratert serie) blir en serie i
  detaljene, én episode per fil.
- **Kuraterte serier** (`server/src/free/curated.ts`, `CURATED_SERIES`): søkes opp i Internet Archive, også i noen få
  samlinger utenfor de vanlige (`classic_cartoons`, `animationandcartoons`, `classic_tv`). Der godtas en post bare når
  tittelen passer serien og året ligger innenfor årene i listen. Lange poster (hele serien i én fil) hoppes over.

| Serie | År | Regel | Hvorfor (og hva som er usikkert) |
|---|---|---|---|
| Superman (Fleischer-tegnefilmene) | 1941–1943 | alder | Opphavsretten ble ikke fornyet. Regnes som offentlig eiendom i USA. |
| Popeye – fargespesialene | 1936–1939 | alder | Bare Sindbad (1936), Ali Baba (1937) og Aladdin (1939), som ikke ble fornyet. Andre Popeye-filmer er ikke med: bare noen av dem er offentlig eiendom, og det er uklart hvilke. |
| Felix the Cat (stumfilmene) | 1919–1930 | alder | Alt som ble utgitt i USA før 1931 er offentlig eiendom der (fra 1. januar 2026). |
| Flash Gordon (filmseriene) | 1936–1940 | alder | Bare kapitler i de vanlige kuraterte samlingene (samme regel som filmene). Allment regnet som offentlig eiendom, men ikke helt avklart. |
| The Lone Ranger (TV) | 1949–1957 | lisens | Bare noen episoder er offentlig eiendom. Utenfor de kuraterte samlingene tas bare episoder med fri lisens i `licenseurl` med. |
| Dragnet (TV) | 1951–1959 | lisens | Som The Lone Ranger. |

Ikke med med vilje: senere Mikke Mus-filmer (bare **Steamboat Willie** (1928) står blant klassikerne), Bonanza, The Beverly
Hillbillies og andre TV-serier der bare enkelte episoder er offentlig eiendom og det er uklart hvilke. Legg bare til serier
når statusen er godt kjent, og skriv hvorfor i `note`.

## Forslag

Øverst på siden (når Internet Archive er på):

- **Populært å laste ned** (vanlige brukere ser «Populært»): `advancedsearch` i de kuraterte samlingene sortert på
  `downloads desc`, rangert etter nedlastinger (logaritmisk) pluss litt for snittvurderingen (`avg_rating`, når minst to har
  vurdert). Lisensregelen gjelder som ellers.
- **Kjente klassikere:** en fast liste i `CLASSICS` (Night of the Living Dead, Nosferatu, Metropolis, His Girl Friday, Charade,
  The General, Plan 9 from Outer Space, The Little Shop of Horrors, Detour, D.O.A., Carnival of Souls, Caligari, The Kid,
  Sherlock Jr., The Phantom of the Opera, A Trip to the Moon, The Last Man on Earth, House on Haunted Hill, Meet John Doe og
  Steamboat Willie). Alle søkes opp i én spørring, og posten med best rangering der tittel og år (±1) passer velges. Listen
  avgjør ikke lisensen: en klassiker som ikke ligger i en kuratert samling (eller er nyere enn 1970 uten fri lisens), vises
  ikke. Metropolis (1927) er offentlig eiendom i USA fra 2023 fordi den er eldre enn 95 år – det er regelen som slipper den
  gjennom, ikke listen.
- **Serier og tegnefilmer:** de kuraterte seriene som har episoder hos Internet Archive.
- **Ikke i biblioteket ennå** (bare administratorer): klassikerne og de populære, uten det som er lastet ned eller i kø, og uten
  titler som allerede finnes i biblioteket (samme tittel og år ±1).

## Last ned til biblioteket

Bare administratorer. «Last ned til biblioteket» finnes på detaljsiden og i menyen på kortene, og «Last ned alle» på en serie
(hver episode har også sin egen knapp). Kortene viser «Lastes ned 42 %», «I kø» og «I biblioteket».

- **Hva:** bare det modulen selv viser. Serveren henter detaljene på nytt (samme lisensregel), og filen må ligge hos
  `archive.org`, `upload.wikimedia.org` eller `download.blender.org` (https). **YouTube lastes aldri ned** – der står
  «Kan bare strømmes».
- **Hvor:** filmer til en bibliotekmappe for filmer, serier til en for serier. Med Jellyfin-motoren er det Jellyfins biblioteker
  (`/Library/VirtualFolders`, `Locations` med `CollectionType` `movies`/`tvshows`); stien Skjold ser finnes som i den delvise
  skanningen (samme sti, `SKJOLD_PATH_MAP` eller Skjolds egne mapper). Med den innebygde motoren er det tabellen `libraries`.
  Velg mappe under Innstillinger › Server › Gratis filmer («Mappe for filmer», «Mappe for serier»); standard er den første Skjold kan
  skrive til.
- **Skrivetilgang:** Skjold sjekker at mappen kan skrives til (`fs.access` W_OK). Er mappen montert `:ro` i docker-compose, eller
  mangler brukeren (PUID/PGID) tilgang, står det en norsk forklaring i innstillingene og i feilmeldingen.
- **Navn (Jellyfin):** filmer `Tittel (År)/Tittel (År).ext`, serier `Serie/Season 01/Serie - S01E01 - Episodenavn.ext`.
  Tegn som `<>:"/\|?*` og kontrolltegn fjernes, navn kortes til 120 tegn, og ingen sti kan gå utenfor mappen. Kuraterte serier
  har et mappenavn Jellyfin kan finne (f.eks. `Superman (1941)`).
- **Kreditering:** ved siden av filen skrives `<filnavn>.nfo` med lisensen og kilden i `<plot>`
  («Lisens: … · Opphav: … · Kilde: …»), og en `kilde.txt` i film- eller seriemappen (serier: én linje per episode, og
  `tvshow.nfo`). Slik følger krediteringen filen.
- **Køen:** tasks.ts sin kø `free-download`, med 1 eller 2 samtidige (Innstillinger). Filen skrives først til
  `<bibliotek>/.skjold-nedlasting/<id>.part` og flyttes på plass med `rename` når den er ferdig (samme disk, så Jellyfin ser
  aldri en halv fil). Stopper serveren eller kilden, fortsetter nedlastingen der den slapp med HTTP Range når serveren starter
  igjen eller den prøves på nytt. Avbryt sletter `.part`-filen.
- **Grenser:** største fil (standard 20 GB) og ledig plass (minst 1 GB skal være igjen) sjekkes før og under nedlastingen.
  Kilden må sende data minst hvert 60. sekund.
- **Skanning:** når filen er på plass, skannes bare den nye mappen: Jellyfin med `jellyfinScanChanges` (delvis skanning), den
  innebygde motoren med skanneren for biblioteket. En hel serie gir én skanning.
- **Nedlastinger** under Innstillinger › Server › Gratis filmer viser køen med fremdrift og fart, og har Avbryt, Prøv igjen og Fjern
  (fjerner fra listen, ikke filen).

### YouTube-kanalene

Listen er kort med vilje og kan endres i `server/src/free/channels.ts` (kommentarene der forklarer feltene). Ta bare med
kanaler som tilhører rettighetshaveren og selv legger ut hele filmer. Uten nøkkel viser RSS-strømmen de siste 15 videoene
per kanal eller spilleliste. Med en YouTube Data API-nøkkel (valgfri) slår Skjold opp kanal-id-er, filtrerer bort korte
klipp etter lengde, og søker i kanalene.

## Om lovligheten

- «Offentlig eiendom» er slik Internet Archive oppgir det, som regel etter amerikansk lov. Vernetiden kan være lengre i Norge
  (70 år etter at den siste av regissøren, manusforfatteren, dialogforfatteren og komponisten døde). Administratoren
  bestemmer selv om modulen skal være på.
- YouTube-filmene vises med YouTube sin egen spiller, slik rettighetshaveren har lagt dem ut. Skjold laster aldri ned
  fra YouTube (YouTube sine vilkår).
- Nedlastinger til biblioteket er en kopi av en fil som er i offentlig eiendom eller har en fri lisens. Det gjelder samme
  forbehold som over: vernetiden i Norge kan være lengre. Mange av tegnefilmene og seriene er for eksempel fortsatt vernet i
  Norge (Fleischer-brødrene døde i 1972 og 1979). Administratoren bestemmer selv hva som lastes ned.
- Det meste av dette er testet med falske svar fra kildene. Hvilke Internet Archive-samlinger og poster som faktisk finnes for
  hver kuratert serie og klassiker, er ikke sjekket mot archive.org – en serie eller klassiker uten treff vises bare ikke.
- Creative Commons-filmer krediteres med tittel, opphav og lisens, slik lisensen krever.
- Plakater og bilder hentes fra kildene (archive.org, i.ytimg.com, upload.wikimedia.org) av nettleseren.

## Feil og buffer

Kildene spørres med 12 sekunders tidsavbrudd. Svarene bufres i minnet og i SQLite (`free_cache`): rader 6 timer, detaljer
24 timer, søk og RSS 1 time. Feiler en kilde, brukes et eldre svar hvis det finnes, og siden viser hvilke kilder som ikke
svarer. «Test kildene» under Innstillinger › Server › Gratis filmer sjekker alle kildene og tømmer bufferen. Seriene (episodelisten) og
forslagene bufres som rader og detaljer.

# Gratis filmer

Gratis filmer viser filmer som er lovlige å se gratis. Skjold strømmer dem rett fra kilden og lagrer ingenting.
Modulen er **av som standard**. Når en administrator slår den på, ser bare administratorer den, til «Alle brukere» velges
(Innstillinger › Gratis filmer). Barneprofiler ser den aldri – kildene har ingen aldersgrenser.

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
  fra YouTube.
- Creative Commons-filmer krediteres med tittel, opphav og lisens, slik lisensen krever.
- Plakater og bilder hentes fra kildene (archive.org, i.ytimg.com, upload.wikimedia.org) av nettleseren.

## Feil og buffer

Kildene spørres med 12 sekunders tidsavbrudd. Svarene bufres i minnet og i SQLite (`free_cache`): rader 6 timer, detaljer
24 timer, søk og RSS 1 time. Feiler en kilde, brukes et eldre svar hvis det finnes, og siden viser hvilke kilder som ikke
svarer. «Test kildene» under Innstillinger › Gratis filmer sjekker alle kildene og tømmer bufferen.

# Nyheter

## Tom plass i spillerlinja åpner spilleren

- Et klikk eller trykk på tom plass i spillerlinja (web, Mac og iPad) åpner spilleren i fullskjerm, som pila (^).
  I fullskjerm lukker det samme klikket den igjen. Omslaget og tittelen gjør det samme som før.
- Knapper, lenker, volumet, tidslinja og menyene gjør bare sitt: web ser hvor klikket startet (`closest`), og et drag
  (spoling, volum, markering) åpner aldri spilleren. Logikken ligger i `app/src/tomrom.ts` og `app/src/tomromSjekk.ts`.
- Tastatur: linja kan få fokus med Tab (`aria-label` «Åpne spilleren»), og Enter eller mellomrom åpner spilleren.
- Minispilleren på mobil (iPhone, mobil-web), Android-kortet og iPad-kapselen: tom plass ved kantene og mellom
  knappene åpner også spilleren.

## DLNA-spillere og flere Lyrion-servere

- DLNA/UPnP-spillere er utganger (`dlna:<UDN>`) i velgeren, med eget ikon, navnet fra spilleren og hvor den ble funnet.
  Køen, spoling (`Seek`), volum (`SetVolume`), neste sang (`SetNextAVTransportURI` når spilleren kan) og DIDL-Lite med omslag.
- Formatet velges ut fra `GetProtocolInfo`: originalen, ellers WAV med kjent lengde (`?dlna=wav`), ellers MP3.
- Alle Lyrion-serverne på hjemmenettet legges til av seg selv, gruppert per server (`servere` i `GET /api/outputs`).
- «Søk på nytt» i velgeren og «Søk etter spillere» i innstillingene (`POST /api/outputs/sok`).
- Uten host-nettverk: Skjold-finner (`musikk/finner/`, `--network host`), Skjold-enhetene (`GET /api/finn`, kontrakt) og
  nettsøk i hjemmenettets /24. «Legg til DLNA-spiller» for hånd (`POST /api/outputs/dlna`).
- Nye variabler: `SKJOLD_FINNER_URL`, `KLANG_DLNA_GRENSESNITT`, `KLANG_NETTSOK` (standard på), `VERT_IP`.

Mer i [finner.md](finner.md).

## Lydadressen i Docker (oppfølging av #600)

- Serveren finner adressen Lyrion og Skjold-enhetene henter lyden fra, også i Docker: containernavnet, containerens IP,
  Lyrions maskin med vertsporten (`KLANG_HOST_PORT`), og `SKJOLD_LOCAL_URL` fra `VERT_IP` i stacken.
- Testlyden prøver adressene etter tur i Lyrion og lagrer den første som virker (`lydBaseBekreftet`). Første gang en
  avspilling feiler, skjer det av seg selv, og køen spilles igjen.
- To felt: «Adressen Lyrion henter musikk fra» (`streamBase`) og «Adressen Skjold-enhetene henter musikk fra» (`streamBaseEnhet`).
- En gammel offentlig adresse i feltet fjernes (`streamBaseFjernet`), og en offentlig adresse brukes aldri blindt.
- Appen sender bare feltene du har endret.
- Feilmeldingen viser adressene som ble prøvd og hvorfor, og har knappen «Åpne innstillingen».

Mer i [lydadresse.md](lydadresse.md).

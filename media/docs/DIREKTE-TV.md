# Direkte-TV

Skjold Media kan vise TV-kanaler med programoversikt (TV-guide). Vi bruker bare strømmer som **rettighetshaveren selv
tilbyr gratis og åpent**. Innsamlede IPTV-lister med betal- og kabelkanaler er ikke lovlige, og Skjold leverer dem ikke.

API-et står i [API.md § Direkte-TV](API.md#direkte-tv-docsdirekte-tvmd).

## Slik virker det

- **Jellyfin er motoren.** Hver påslått kilde blir en *M3U-tuner* og en *XMLTV-programoversikt* i Jellyfin
  (`/LiveTv/TunerHosts`, `/LiveTv/ListingProviders`). Jellyfin lager kanalene, kobler dem mot oversikten
  (`tvg-id` i spillelisten = kanal-id i XMLTV), åpner strømmen ved avspilling og remuxer eller omkoder den til HLS.
- **Skjold lager kildene.** For de ferdige kanalene lager Skjold sin egen spilleliste og sin egen XMLTV:
  - `/api/livetv/feed/presets.m3u` – kanalene med nummer (`tvg-chno`). Adressen til hver kanal peker tilbake til Skjold.
  - `/api/livetv/feed/ch/<kanal>.m3u8` – slår opp strømmen hos kringkasteren **når Jellyfin åpner kanalen** (NRK og SVT
    gir adresser med tidsbegrensede nøkler) og gir hovedlisten videre med én variant. Adressen til medielisten peker
    tilbake til Skjold (se «Krypterte strømmer» under).
  - `/api/livetv/stream/<kanal>/media.m3u8` og `/api/livetv/stream/<kanal>/key` – medielisten og AES-128-nøkkelen for
    Jellyfin. Adressene er signert og tidsbegrenset (medielisten 24 timer, nøkkelen 10–20 min).
  - `/api/livetv/feed/presets.xml` – programoversikten fra kringkasternes egne tablå-API-er (fra i går til 7 dager frem).
    Kanaler uten offentlig tablå får plassholdere («DW English – direkte») så rutenettet ikke er tomt.
  Adressene har en hemmelig nøkkel og er bare ment for Jellyfin. Den innebygde Jellyfin når dem på
  `http://127.0.0.1:7979`. Bruker du en ekstern Jellyfin, setter du Skjold-adressen under
  *Innstillinger › Server › Direkte-TV › Avansert*.
- **Skjold eier API-et og visningen.** Webklienten har «Direkte-TV» i sidemenyen (bare når det finnes kanaler):
  *Nå* (kanalbrikker med det som går, fremdrift og neste) og *TV-guide* (kanaler som rader, tid bortover i halvtimer,
  «nå»-linje, i dag + 6 dager). Spilleren går i direktemodus: «DIREKTE»-merke, ingen tidslinje å spole i, kanal opp/ned
  (↑/↓), TV-guide-rute (g) og «Til direkte» etter pause.
- **Barneprofiler** ser bare barnekanalene (NRK Super, SVT Barn, DR Ramasjang).

## Direkte avspilling via Skjold (uten Jellyfin-omkoding)

Kanaler med H.264 og AAC spilles direkte: klienten spiller kringkasterens egen HLS-strøm, men alt går gjennom
Skjold-serveren. Jellyfin og ffmpeg er ikke med, så omkoding (vaapi) og tuner-adresser i Jellyfin kan ikke gi svart bilde.

- **Når:** hovedlisten sier H.264 (`avc1`/`avc3`) og AAC (`mp4a.40.x`) i `CODECS`, lyden ligger i samme spor som bildet,
  og medielisten svarer uten DRM. NRK1/NRK2/NRK3 (muxed-strømmen) er slik. Mangler `CODECS`, eller er det HEVC, AC-3 eller
  egne lydspor, brukes Jellyfin som før.
- **Hovedlisten** (`/api/livetv/play/<kanal>/master.m3u8`) har variantene opp til kvaliteten brukeren har valgt
  (Skjolds valg først). Medielistene peker til Skjold.
- **Medielisten** hentes fersk fra kringkasteren og kortes ned til de siste 15 segmentene, med live-kanten som start
  (`#EXT-X-START`). Nøkkelen (AES-128) og segmentene skrives om til Skjold.
- **Segmentene** strømmes rett gjennom (ingen bufring), med `Content-Type` (`video/mp2t`), `Cache-Control` og CORS.
  Klienten slipper CORS mot CDN-et, og geosperren gjelder serverens IP.
- **Sikkerhet:** adressene er signert per bruker og kanal (hovedlisten og medielisten i 8 timer, nøkkelen og segmentene
  i 10–20 minutter). Proxyen henter bare adresser Skjold selv har skrevet inn, og bare fra vertene i den valgte strømmen.
  Den er ingen åpen proxy. Deaktiveres brukeren eller slås kanalen av, slutter adressene å virke.
- **Reserve:** feiler spilleren (fatal feil), eller kommer det ikke bilde innen 8 sekunder, ber klienten om Jellyfin-
  strømmen. Grunnen står i serverloggen.
- **Klientene:** web (hls.js; Safari bruker innebygd HLS) og Mac-appen (AVPlayer). iPhone, iPad, Apple TV og Android
  har ikke Direkte-TV ennå.

Serverloggen sier hvilken vei hver avspilling bruker:

- `direkte-TV: NRK2 spilles direkte via Skjold (avc1.64001f, mp4a.40.2)`
- `direkte-TV: NRK2 kan ikke spilles direkte (…) – bruker Jellyfin`
- `direkte-TV: direkte avspilling feilet i klienten (ingen bilde etter 8 s) – faller tilbake til Jellyfin`
- `direkte-TV: NRK2 spilles via Jellyfin (omkoding)` eller `(remux)`

## Ferdige kanaler

| Nr. | Kanal | Hvor | Strøm (offisiell kilde) | Programoversikt |
|---|---|---|---|---|
| 1 | NRK1 | bare i Norge | NRKs offentlige API: `psapi.nrk.no/playback/manifest/channel/nrk1` ([tv.nrk.no/direkte/nrk1](https://tv.nrk.no/direkte/nrk1)) | NRK: `psapi.nrk.no/epg/nrk1?date=…` |
| 2 | NRK2 | bare i Norge | psapi `…/channel/nrk2` | NRK psapi |
| 3 | NRK3 | bare i Norge | psapi `…/channel/nrk3` | NRK psapi |
| 4 | NRK Super | bare i Norge | psapi `…/channel/nrksuper` | NRK psapi |
| 5 | NRK Tegnspråk | bare i Norge | psapi (id-en er ikke dokumentert – Skjold prøver `nrk1_tegnspraak`, `nrktegnspraak`, `tegnspraak`) | ingen egen tablå |
| 11 | SVT1 | bare i Sverige | SVTs video-API: `api.svt.se/video/ch-svt1` ([svtplay.se/kanaler/svt1](https://www.svtplay.se/kanaler/svt1)) | SVT Tablåtjänsten (krever nøkkel) |
| 12 | SVT2 | bare i Sverige | `api.svt.se/video/ch-svt2` | Tablåtjänsten |
| 13 | SVT Barn | bare i Sverige | `api.svt.se/video/ch-svtbarn` | Tablåtjänsten |
| 14 | Kunskapskanalen | bare i Sverige | `api.svt.se/video/ch-kunskapskanalen` | Tablåtjänsten |
| 15 | SVT24 | bare i Sverige | `api.svt.se/video/ch-svt24` | Tablåtjänsten |
| 21 | DR1 | bare i Danmark | DRs egen strøm i DRTV (`drlive01hls.akamaized.net`) ([dr.dk/drtv](https://www.dr.dk/drtv/)) | ingen offentlig tablå-API |
| 22 | DR2 | bare i Danmark | DRTV (`drlive02hls.akamaized.net`) | – |
| 23 | DR Ramasjang | bare i Danmark | DRTV (`drlive03hls.akamaized.net`) | – |
| 31 | DW English | hele verden | Deutsche Welles egen strøm (`dwamdstream102.akamaized.net`), [dw.com/en/live-tv](https://www.dw.com/en/live-tv/channel-english) | – |
| 32 | France 24 English | hele verden | France 24s egen strøm (`static.france24.com/live/F24_EN_HI_HLS`), [france24.com/en/live](https://www.france24.com/en/live) | – |
| 33 | France 24 Français | hele verden | `static.france24.com/live/F24_FR_HI_HLS`, [france24.com/fr/direct](https://www.france24.com/fr/direct) | – |
| 34 | Al Jazeera English | hele verden | Al Jazeeras egen strøm (`live-hls-web-aje.getaj.net`), [aljazeera.com/live](https://www.aljazeera.com/live) | – |
| 35 | NHK WORLD-JAPAN | hele verden | NHKs egen strøm (`nhkwlive-ojp.akamaized.net`), [nhk.or.jp/nhkworld/en/live](https://www3.nhk.or.jp/nhkworld/en/live/) | – |

Alle kildene står i `server/src/livetv/presets.ts` med kilde-side, vilkår/dokumentasjon og en kort merknad. Testene sjekker
at hver kanal har en offisiell kilde på kringkasterens eget domene.

Vilkår i korte trekk: NRK, SVT og DR tilbyr direktestrømmene gratis til privat bruk i hjemlandet (geosperret – mye av NRK
er sperret utenfor Norge, DR åpner noe for EU/EØS). DW, France 24, Al Jazeera English og NHK WORLD-JAPAN sender gratis
over hele verden på egne nettsider. Bruk det privat, og ikke del Skjold-serveren med folk utenfor husstanden for å
omgå geosperrer.

**Viktig:** Adressene er ikke prøvd fra et norsk nett før utgivelse (utviklingsmiljøet hadde ikke tilgang til
kringkasternes servere). Bruk **Test** ved hver kanal i *Innstillinger › Server › Direkte-TV*. Kringkasterne kan endre adressene;
da må `presets.ts` oppdateres.

### SVT-tablå

SVTs tablå-API (Tablåtjänsten, [api.svt.se/tablatjansten/docs](https://api.svt.se/tablatjansten/docs)) krever en gratis
nøkkel fra SVT Kommunikation. Legg den inn under *Innstillinger › Server › Direkte-TV › Avansert › SVT-nøkkel*. Uten nøkkel spilles
SVT-kanalene som vanlig, men med plassholdere i TV-guiden. Kanalkodene Skjold bruker (`SVT1`, `SVT2`, `SVTB`,
`KUNSKAPSKANALEN`, `SVT24`) må sjekkes mot SVTs dokumentasjon når du har nøkkel.

## Kanaler som ikke er lovlig gratis

Eieren ba om disse. De kan ikke tilbys lovlig gratis her:

| Kanal | Hvorfor ikke | Lovlig alternativ |
|---|---|---|
| CNN | Betal-TV; CNN har ingen åpen direktestrøm (CNN International ligger i TV-pakkene). | CNN-appen/cnn.com (klipp; direkte krever TV-abonnement) eller CNN i TV-pakken. |
| ABC | Amerikansk nettverkskanal, bare via amerikanske TV-leverandører og sperret utenfor USA. | ABC News Live er gratis i ABC News-appen og på abcnews.go.com (i USA). |
| Fox | Amerikansk nettverks-/betalkanal, sperret utenfor USA. | FOX Weather og LiveNOW from FOX i egne apper (gratis med reklame der de er tilgjengelige). |
| BBC One | Bare i Storbritannia med TV-lisens (BBC iPlayer). | BBC iPlayer i Storbritannia; BBC-programmer i Norge via NRK eller strømmetjenester. |
| BBC Food | Kanalen ble lagt ned i 2008 (etterfølgeren BBC Lifestyle forsvant fra Norden i 2016). BBC Nordic er betal-TV. | BBC Nordic i TV-pakken, eller matprogrammer i NRK TV. |
| Top Gear | Et program, ikke en åpen kanal. Top Gear-kanalen finnes bare i FAST-tjenester som Pluto TV, som ikke publiserer strømadresser. | Top Gear-kanalen i **Pluto TV-appen** (gratis med reklame) eller strømmetjenestene som har serien. |
| Star Trek | Star Trek-kanalen finnes bare i Pluto TV-appen (Paramount), som ikke publiserer strømadresser. | Star Trek-kanalen i **Pluto TV-appen** eller Paramount+. |
| TV 2 (Danmark) | Kommersiell kanal; direktestrømmen krever TV 2 Play-abonnement. | TV 2 Play eller antenne-TV i Danmark. |
| NASA TV | NASA la ned NASA TV-kanalen; NASA+ har ingen offentlig HLS-adresse. | NASA+ på plus.nasa.gov eller i NASA-appen (gratis). |
| Euronews | Strømmen på euronews.com har tidsbegrensede nøkler uten offentlig API. | euronews.com/live eller Euronews' YouTube-kanal. |

FAST-tjenester (Pluto TV, Samsung TV Plus, Plex, Roku) er lovlige i sine egne apper, men adressene inne i appene er ikke
publisert for andre. Skjold henter dem ikke ut.

## Gratis kanaler fra hele verden (Free-TV)

*Innstillinger › Server › Direkte-TV › Gratis kanaler fra hele verden*: én knapp per land (Norge, Sverige, Danmark,
Finland, Island, Storbritannia, Irland, USA, Canada, Australia, Tyskland, Nederland, Frankrike, Spania, Italia).

- Listene kommer fra [Free-TV/IPTV](https://github.com/Free-TV/IPTV), et åpent prosjekt som bare tar med kanaler som
  sendes gratis i hjemlandet (bakkenett, satellitt eller kringkasterens egen nettstrøm). Ingen betalingskanaler.
- Hvert land blir en egen kilde under «Egne kilder», med TV-guide fra epgshare01 der den finnes. Jellyfin henter
  guiden selv; finnes den ikke, blir kanalene bare uten guide.
- Kanaler som bare er en YouTube-side tas ikke med (Jellyfin kan ikke spille dem), og merkene i navnene (Ⓖ = sperret
  utenfor landet, Ⓨ, Ⓢ) fjernes.
- Mange kanaler er sperret utenfor landet sitt. Listene vedlikeholdes av andre og kan endre seg; bruk «Les inn» for å
  hente siste versjon, og «Test» per kanal.
- Andre lister (f.eks. iptv-org) kan legges inn som egen kilde. De er større, men har også uoffisielle videresendinger –
  sjekk selv at du har lov til å se kanalene.

NRK1, NRK2, NRK3 og NRK Super spilles fra NRKs egen «muxed»-strøm (bilde og lyd i samme spor) og faller tilbake til
NRKs API hvis den ikke svarer.

Jellyfin får én variant av strømmen: aldri en ren lydvariant, helst H.264, helst med lyden i samme spor (da leser ffmpeg
én spilleliste), den beste opp til 6 Mbit/s. Serverloggen sier hvilken variant som ble valgt («variant valgt for
Jellyfin») og hvilke spor Jellyfin fant («direkte-TV (jellyfin)», med en advarsel når det ikke finnes noe bildespor).

### Krypterte strømmer (AES-128) og lange lister

NRK sender direktestrømmene med vanlig HLS-kryptering: `#EXT-X-KEY:METHOD=AES-128,URI=…`. Det er ikke DRM. Nøkkelen
ligger på en åpen adresse, og hls.js og alle nettlesere spiller strømmen direkte. Men ffmpeg i Jellyfin henter nøkkelen
uten overskriftene nettleseren sender, og NRK-listen har over 3000 segmenter (ca. 3,8 timer tidsforskyvning). Får ikke
ffmpeg nøkkelen, blir segmentene uleselige: svart bilde og en lastesirkel.

Derfor går medielisten gjennom Skjold-serveren for alle de ferdige kanalene (NRK, SVT, DR og de andre):

- **Fersk liste:** Skjold henter hovedlisten og medielisten fra kringkasteren hver gang Jellyfin ber om dem. Svarer
  kringkasteren 401/403/404/410 på medielisten (utløpt token), slås kanalen opp på nytt, og samme variant brukes.
- **Live-kanten:** listen kortes ned til de siste 10 segmentene. `EXT-X-MEDIA-SEQUENCE` og
  `EXT-X-DISCONTINUITY-SEQUENCE` justeres, så IV-en og tidslinjen stemmer. En EVENT-liste blir en vanlig direkte-liste.
- **Nøkkelen:** `URI` i `#EXT-X-KEY` skrives om til `/api/livetv/stream/<kanal>/key`. Serveren henter nøkkelen slik en
  spiller gjør: først uten overskrifter, så med `Origin`/`Referer` fra kanalens egen side (NRK: `https://tv.nrk.no`,
  SVT: `https://www.svtplay.se`, DR: `https://www.dr.dk`). Svaret må være 16 byte. Nøkkelen bufres i 2 minutter, og
  serveren husker hvilke overskrifter som virket.
- **Segmentene** går rett til kringkasterens CDN. De virker uten overskrifter. (Ved direkte avspilling går de gjennom
  Skjold, se over.)
- **Bare Jellyfin:** adressene under `/stream/` er signert med den hemmelige feed-nøkkelen (HMAC) og har utløpstid.
  Signaturen gjelder én kanal og én adresse hos kringkasteren, så de kan ikke brukes til å hente noe annet.
- SAMPLE-AES, FairPlay og Widevine røres ikke (det er DRM), og geosperrer omgås ikke: nøkkelen hentes fra
  Skjold-serveren, som står i hjemlandet.

Kan ikke nøkkelen hentes, står feilen rødt ved kanalen i *Innstillinger › Server › Direkte-TV › Kanaler*, for eksempel
«NRK ga 403 på nøkkelen – strømmen kan bare ses fra Norge (eller adressen er utløpt)». Serverloggen har samme linje
(`direkte-TV: NRK1: …`), og `direkte-TV: nøkkelen hentet for Jellyfin` (med hvilke overskrifter) når den virker.

### Svart bilde? Bruk «Test»

*Innstillinger › Server › Direkte-TV › Kanaler › Test* henter kanalen fra serveren slik Jellyfin gjør det og viser
under «Detaljer»: hvor strømmen kom fra, alle variantene med bitrate og kodeker, hvilken som er valgt, om lyden ligger i
eget spor, om segmentene er MPEG-TS eller fMP4, om de er kryptert, og om det faktisk finnes et bildespor. Konklusjonen
sier hva som er galt: ingen variant med bilde, segmenter uten bildespor, 403 fra kilden (geosperre/utløpt nøkkel), DRM –
eller at strømmen har bilde og lyd, og at feilen da ligger i omkodingen (se Logger › Varsler, og prøv
Transkoding › Maskinvareakselerasjon = Av).

For krypterte strømmer viser «Test» også:

- **Medielisten:** antall segmenter, listetypen (`EXT-X-PLAYLIST-TYPE`, f.eks. EVENT) og første sekvensnummer
  (`EXT-X-MEDIA-SEQUENCE`). **Lang liste** sier hvor mye tidsforskyvning listen har, og at Jellyfin bare får de siste 10.
- **Nøkkelen:** vertsnavnet og den maskerte adressen (tokens vises aldri, og heller ikke selve nøkkelen), svaret
  uten overskrifter og med Origin/Referer (HTTP-status og antall byte, ✓ på det som virker), og om IV-en kommer fra
  taggen eller fra sekvensnummeret.
- **Segment (dekryptert):** segmentet fra live-kanten dekryptert med AES-128-CBC, og bilde- og lydsporene i det.

Konklusjonen sier hva som var galt (f.eks. at nøkkelen bare virker med overskrifter, eller at NRK ga 403) og hva Skjold
gjør med det.

«Test» sier også om kanalen kan **spilles direkte via Skjold** (og hvorfor ikke), og viser **Jellyfin-veien**:

- **Tuneren:** om tuneren i Jellyfin peker til Skjolds spilleliste med dagens adresse og nøkkel.
- **Hentet fra Skjold:** når Jellyfin sist hentet hovedlisten, medielisten og nøkkelen fra Skjold (siden serveren
  startet). «aldri» betyr at Jellyfin ikke når Skjold på adressen under *Avansert*.
- **ffmpeg:** den siste ffmpeg-loggen Jellyfin skrev for kanalen (fra `/System/Logs`): når, hvor ffmpeg leser kanalen
  fra (Skjold-adressen, en gammel Skjold-adresse eller rett fra kringkasteren), feillinjene og kommandoen. Adressene i
  kommandoen er maskert.
- Leser Jellyfin kanalen fra en gammel adresse, står det «Trykk «Oppdater kanaler i Jellyfin»», med knappen. Den synker
  tunerne og starter «Refresh Guide», så Jellyfin leser spillelisten på nytt. Det skjer også av seg selv et par sekunder
  etter at kanalene er lagret.

## Legge til en egen lovlig kilde

*Innstillinger › Server › Direkte-TV › Egne kilder › Egen kilde*:

1. **Navn**, f.eks. «TV-boksen».
2. **M3U-adresse** – spillelisten (`#EXTM3U`). Eksempel: `http://192.168.1.20:8080/kanaler.m3u` fra en egen
   TV-tuner (HDHomeRun, Tvheadend, Enigma2) eller en IPTV-leverandør du betaler for.
3. **XMLTV-adresse** (valgfri) – programoversikten. Kanal-id-ene i XMLTV må være de samme som `tvg-id` i spillelisten.
   Komprimert (`.xml.gz`) går fint.
4. **Brukeragent** (valgfri) – hvis kilden krever en bestemt `User-Agent`.

Skjold leser spillelisten med en gang og legger inn kanalene (alle på hvis lista har 100 kanaler eller færre, ellers av –
slå på dem du vil ha). `tvg-chno` blir kanalnummeret hvis det er ledig. **Les inn** henter lista på nytt og beholder nummer
og på/av. Bruk bare kilder du har lov til å bruke.

## Admin

*Innstillinger › Server › Direkte-TV*:

- **Status** – antall påslåtte kanaler (og hvor mange Jellyfin har hentet inn), når programoversikten sist ble laget, feil
  fra tablå-API-ene og Jellyfins «Refresh Guide»-oppgave. **Oppdater tablå nå** bygger oversikten på nytt, synker kildene
  til Jellyfin og starter «Refresh Guide».
- **Kanaler** – nummer (bestemmer rekkefølgen), på/av, **Test** (prøver strømmen fra serveren) og fjern.
  **Nummerer på nytt** gir 1, 2, 3 … i dagens rekkefølge.
- **Legg til kanaler** – de ferdige kanalene gruppert på land/språk med juridisk merknad og «bare i Norge»-merker.
- **Ikke tilgjengelig gratis** – lista over.
- **Avansert** – adressen Jellyfin bruker for å nå Skjold, SVT-nøkkelen.

## Begrensninger

- Krever Jellyfin som medie-motor.
- Live-økter vises ikke under *Status › Aktivitet* og lagres ikke i historikken.
- Ingen opptak (DVR) og ingen tidsforskyvning utover det HLS-vinduet strømmen selv har.
- Spilleren for direkte-TV er en egen skjerm (`/tv/play/:kanal`) med filmspillerens utseende – den har ikke miniavspiller
  eller casting ennå.
- Direkte avspilling via Skjold tar ikke med undertekster fra kringkasteren (egne undertekstlister) eller egne lydspor.
- Appene (Apple/Android) kommer senere; API-et er laget for dem.

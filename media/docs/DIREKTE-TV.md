# Direkte-TV

Skjold Media kan vise TV-kanaler med programoversikt (TV-guide). Vi bruker bare strømmer som **rettighetshaveren selv
tilbyr gratis og åpent**: de offentlige kringkasterne, gratis nyhetskanaler og Pluto TV (gratis med reklame, se
[Pluto TV](#pluto-tv)). Innsamlede IPTV-lister med betal- og kabelkanaler er ikke lovlige, og Skjold leverer dem ikke.

Kanaler som er sperret utenfor et land, kan hentes gjennom en Skjold-node du selv har i landet – f.eks. SVT via hytta i
Sverige (se [Utgang via en annen Skjold-node](#utgang-via-en-annen-skjold-node)) – eller gjennom Proton VPN rett i
Skjold, f.eks. DR fra Danmark (se [VPN-utgang med Proton VPN](#vpn-utgang-med-proton-vpn)).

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
  (↑/↓), TV-guide-rute (g) og «Til direkte» etter pause. Kanalene vises med egen logo (se [Kanallogoer](#kanallogoer)).
- **Barneprofiler** ser bare barnekanalene (NRK Super, SVT Barn, DR Ramasjang).

## Direkte avspilling via Skjold (uten Jellyfin-omkoding)

Kanaler med H.264 og AAC spilles direkte: klienten spiller kringkasterens egen HLS-strøm, men alt går gjennom
Skjold-serveren. Jellyfin og ffmpeg er ikke med, så omkoding (vaapi) og tuner-adresser i Jellyfin kan ikke gi svart bilde.

- **Når:** hovedlisten sier H.264 (`avc1`/`avc3`) og AAC (`mp4a.40.x`) i `CODECS`, og medielisten svarer uten DRM.
  Varianter med lyden i samme spor som bildet foretrekkes (NRK1/NRK2/NRK3). Har ingen variant det, spilles lyden fra et
  eget spor (SVT, fMP4/CMAF): hovedlisten har da lydsporene med, og norsk/svensk/dansk originallyd er standard – aldri
  synstolking («Uppläst undertext», `sv-x-tal`) når det finnes andre. Nettleseren bruker da hele hls.js (filmer og serier
  bruker «light»-utgaven), Apple-appene AVPlayer og Android ExoPlayer. Mangler `CODECS`, eller er det HEVC eller AC-3,
  brukes Jellyfin som før.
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
- **Klientene:** web (hls.js; Safari bruker innebygd HLS), Mac, iPhone, iPad og Apple TV (AVPlayer), Android og
  Android TV (Media3 HLS). Alle prøver direkte først og faller tilbake på samme måte.

Serverloggen sier hvilken vei hver avspilling bruker:

- `direkte-TV: NRK2 spilles direkte via Skjold (avc1.64001f, mp4a.40.2)`
- `direkte-TV: NRK2 kan ikke spilles direkte (…) – bruker Jellyfin`
- `direkte-TV: direkte avspilling feilet i klienten (ingen bilde etter 8 s) – faller tilbake til Jellyfin`
- `direkte-TV: NRK2 spilles via Jellyfin (omkoding)` eller `(remux)`

## Kanallogoer

Kanalene vises med sin egen logo i «Nå», TV-guiden, spilleren, kanallista og innstillingene – slik TV-guider, Plex og
Jellyfin gjør. Logoene ligger **ikke** i Skjold: serveren henter dem når den kjører og bufrer dem
(`server/src/livetv/logos.ts`).

- **Kildene, i rekkefølge:** `tvg-logo` fra kildens egen spilleliste (egne kilder, Free-TV, iptv-org-lister), Plutos
  kanalliste (`colorLogoPNG`) for Pluto-kanalene, og iptv-orgs åpne database
  ([iptv-org.github.io/api/logos.json](https://iptv-org.github.io/api/logos.json)). I iptv-org slås kanalen opp på `tvg-id`
  (f.eks. `NRK1.no`), de ferdige kanalene på kjente id-er, og ellers på navnet i landet kanalen sendes fra. Bare
  punktgrafikk (PNG, JPEG, WebP) brukes, og hovedkanalen foran regionale varianter. NRKs og SVTs API-er har ingen
  dokumentert kanallogo, så de ferdige kanalene får logoen fra iptv-org.
- **Bufferen:** logoene lagres i bildebufferen (`<data>/cache/images/livetv/`), og iptv-org-databasen i
  `<data>/cache/livetv-iptv-org-logos.json` (hentes på nytt hver 7. dag). Manglende logoer hentes ved oppstart og etter
  endringer i kanalene, alle på nytt hver 7. dag. Uten treff prøves det igjen etter 12 timer. Feiler en ny henting,
  beholdes den gamle logoen. Hentingen bruker samme vern som andre eksterne bilder (bare offentlige adresser, maks 2 MB).
- **Levering:** klientene får `logoUrl` = `/api/images/livetv/<kanal>?v=…` (Skjolds bildeproxy). **Jellyfin får samme bilde:**
  `tvg-logo` i spillelisten og `<icon>` i XMLTV peker til samme adresse på den interne Skjold-adressen, og Jellyfin leser
  spillelisten på nytt når en logo er ny.
- **Lesbarhet:** serveren leser logoen med ffmpeg (32×32 punkter) og gir `logoBackground`: logoer med egen bakgrunn
  vises på kantfargen sin, lyse logoer på gjennomsiktig bakgrunn på kanalens farge (eller mørk grå), og mørke og fargede
  logoer på en lys brikke.
- **Uten logo** vises tekstmerket som før (kanalnavnet på kanalens farge). Det gjelder også når bildet ikke lastes.
- **Admin:** *Status › Kanallogoer* viser hvor mange kanaler som har logo, hvilke som mangler, og **Hent på nytt**.
- Logoene tilhører kanalene. De vises bare for å kjenne igjen kanalen, slik en TV-guide gjør, og deles ikke videre.
- Testene og utviklingsmiljøet henter ingenting: `SKJOLD_LIVETV_LOGOS=off` slår av den automatiske hentingen,
  og `SKJOLD_IPTV_ORG_LOGOS=` (tom) slår av iptv-org.

## Opptak (DVR) og reklamehopp

Skjold kan ta opp kanalene og lagre opptakene lokalt, slik en PVR gjør. Det er **privat opptak av gratis-TV til eget
bruk**: ingen DRM-omgåelse (Skjold tar bare opp strømmer det også kan spille), og opptakene deles ikke.

**Opptaksmaskinen** (`/tv/opptak`, fanen «Opptak» i Direkte-TV og i Mac-appen) er stedet der du planlegger og ser
opptakene. Den har tre faner:

- **Oversikt:** det som **tar opp nå** (kanal-logo, tittel, fremdrift, **Se fra start** og **Stopp**), **lagring**
  («Plass til ca. 42 timer i 720p», hva opptakene og det planlagte bruker, grensen for samtidige opptak), varsler om
  **konflikter**, for lite plass og feilede opptak, og **de neste opptakene** som en tidslinje per dag («I dag»,
  «I morgen», «Fredag 5. des.») med klokkeslett, kanal-logo, tittel, episode, kvalitet, varighet, anslått størrelse og
  om det er en serie eller en gjentakelse. Menyen på hvert opptak endrer kvaliteten og komprimeringen, eller avbryter.
- **Serier og gjentakelser:** ett kort per regel – tittel, kanal (eller «Alle kanaler»), kvalitet, valgene (bare nye,
  tidsrom, behold / slett), hvor mange som **ligger** og hvor mange som **kommer**, og neste gang. **Rediger**, **Pause**
  (planlagte opptak fjernes til regelen settes i gang igjen) og **Slett** (ferdige opptak beholdes).
- **Ferdige:** rutenett med bilde, varighet, kvalitet, størrelse og reklame («Reklame merket: 4 pauser»), og
  **Spill av**, **Behold for alltid** (sletteregelen for serien hopper over opptaket) og **Slett**. Feilede står under.
  Komprimeringen står på kortet («Komprimerer … 42 %», «2,1 GB → 540 MB»), og ⋯-menyen har **Komprimer nå**.

**Nytt opptak** åpner en veiviser med tre valg:

1. **Fra programoversikten:** søk etter en tittel i programoversikten på tvers av kanalene (8 dager frem) og velg sendingen.
2. **Serie:** søk etter tittelen og velg kanal eller **Alle kanaler**. Valg: **Bare nye episoder** (ikke reprise, og
   ikke en episodetittel som allerede er tatt opp), **Behold de siste N**, **Slett etter X dager** og **tidsrom**
   (hele døgnet, kvelder, dagtid, natt eller egendefinert – bare sendinger som starter i tidsrommet, også over midnatt).
3. **Manuelt:** kanal, dato, start og slutt (høyst 12 timer) og **gjentakelse**: én gang, daglig, ukedager (mandag–fredag)
   eller ukentlig. Gjentatte opptak blir en regel; gangene legges inn 8 dager frem, på samme lokale klokkeslett også
   når sommertiden skifter.

Alle valgene har **kvalitet**, **komprimering** (se under) og **buffer** før og etter. Veiviseren viser ventet størrelse
(«Ventet størrelse etter komprimering: ≈ 560 MB for 40 min»).

- *TV-guiden › et program:* **Ta opp** (rød prikk) eller **Ta opp serien**, med kvalitet. *Spilleren:* opptaksknappen (●).
- **Buffer:** opptaket starter 1 minutt før og slutter 5 minutter etter programmet. Standarden endres under
  *Innstillinger › Server › Direkte-TV › Opptak*; hver regel og hvert opptak kan ha sin egen.
- **Guiden:** rød prikk på programmer som er planlagt, pulserende prikk og rød ramme på det som tas opp akkurat nå.
- Feiler et opptak, står det rødt på siden og i sidepanelet, og under *Logger › Varsler* (kilde «Opptak»). Barneprofiler
  kan ikke ta opp.

**Kvalitet**

- **Beste tilgjengelige**, **1080p**, **720p**, **540p** og **Spar plass** (laveste). Skjold leser kanalens hovedliste og
  velger varianten med høyest oppløsning som ikke er høyere enn valget (`pickVariant` i `server/src/livetv/m3u.ts`;
  mangler `RESOLUTION`, brukes bitraten). «Beste» tar den høyeste, også over 6 Mbit/s; «Spar plass» den med lavest
  bitrate. Passer ingen, tas den minste. Varianten kopieres med `-c copy` – **ingen omkoding**.
- For kanaler via Skjold ber opptakeren om `feed/ch/<kanal>.m3u8?…&q=<kvalitet>`; egne kilder tas opp rett fra varianten
  (og et eget lydspor når lyden ligger for seg).
- **Anslått størrelse per time** kommer fra variantens `BANDWIDTH` (eller `AVERAGE-BANDWIDTH`): 3,5 Mbit/s ≈ 1,6 GB per
  time. Veiviseren viser den for kanalen; før kanalen er lest, brukes typiske verdier (Beste 6, 1080p 5, 720p 3,2,
  540p 1,8 og Spar plass 0,8 Mbit/s). Oppløsningen som faktisk ble tatt opp, står på opptaket («720p»).
- **Standardkvaliteten** velges under *Innstillinger › Server › Direkte-TV › Opptak* (standard: Beste) og kan overstyres
  per opptak og per regel.

**Konflikter og grensen for samtidige opptak**

- *Innstillinger › Opptak › Opptak samtidig:* inntil 1–8, eller ingen grense (standard 2).
- Opptaksmaskinen varsler når et planlagt opptak (med buffer) ikke får plass: «Mästarnas mästare kolliderer med
  Dagsrevyen 21 og Urix». Det som allerede tar opp, går først, deretter det som starter tidligst.
- Et opptak som ikke får plass, **venter** og starter når et annet er ferdig. Blir det aldri plass, feiler det med
  «Ikke tatt opp: grensen er N opptak samtidig».

**Diskplass:** ledig plass regnes om til timer i standardkvaliteten («Plass til ca. 42 timer i 720p», ut fra variantene
som er lest, ellers typisk bitrate). Er komprimering på, regnes det med størrelsen etter komprimering, og siden viser
begge («Komprimert (Liten, ≈ 840 MB/t) · uten: ca. 9 t»). Planlagte opptak summeres på samme måte; er det ikke nok
plass, varsler siden.

**Se fra start:** ffmpeg skriver hver del som HLS (6 sekunders MPEG-TS-segmenter og `index.m3u8`), så et opptak som
pågår, kan spilles fra begynnelsen mens det fortsatt tas opp. Skjold setter delene sammen til én spilleliste
(`/api/livetv/rec/<id>/index.m3u8`, signert og tidsbegrenset). Når opptaket er ferdig, skjøtes segmentene til én `.ts`-fil
som før, og opptaket spilles fra biblioteket.

**Hvordan det virker** (`server/src/livetv/dvr.ts`)

- **Skjold tar opp selv, ikke Jellyfins DVR.** Jellyfin har DVR (`LiveTv/Timers`, `LiveTv/SeriesTimers`), men den
  åpner kanalen som en vanlig direktestrøm og tar opp med sin egen ffmpeg. Den gir ikke Skjold beskjed når et opptak er
  ferdig, så reklamedeteksjonen og segmentene måtte gjettes. Den starter heller ikke opptaket igjen når strømmen
  stopper: NRKs nøkler går ut, og Pluto skjøter inn reklame med `#EXT-X-DISCONTINUITY`, der ffmpeg kan stoppe.
- **ffmpeg kopierer strømmen** (`-c copy`, ingen omkoding) fra Skjolds egen kanaladresse – den samme
  `feed/ch/<kanal>.m3u8` Jellyfin bruker, med kvaliteten (`q`), og med medielisten og AES-128-nøkkelen hentet av Skjold
  (se «Krypterte strømmer»). Egne kilder tas opp fra varianten i kildens hovedliste (med kildens brukeragent).
- **Stopper ffmpeg før tiden**, startes den igjen (opptil 30 ganger), og delene skjøtes til én `.ts`-fil (MPEG-TS kan
  skjøtes byte for byte). Mens opptaket går, ligger delene i `<opptaksmappe>/.skjold-opptak/<id>.<n>/` som HLS.
- **Starter serveren på nytt** midt i et opptak, fortsetter det. Var serveren nede hele tiden, feiler opptaket med
  «Serveren var ikke i gang da opptaket skulle gå».
- **Serier** planlegges fra programoversikten hvert 10. minutt, 8 dager frem (på alle kanaler når regelen gjelder
  alle). Gjentatte manuelle opptak planlegges på samme måte, uten programoversikten.

**Lagring og biblioteket «Opptak»**

- Opptaksmappen velges under *Innstillinger › Server › Direkte-TV › Opptak* (standard `/media/opptak`, eller
  `SKJOLD_RECORDINGS_DIR`). Skjold sjekker at den kan skrive der, og viser ledig plass.
- Hvert opptak blir `<Tittel>/<Tittel> S<år>E<nr> - 2026-12-02 19.00 - <Episodetittel>.ts`, med en `.nfo` (tittel,
  omtale, dato, kanal, låst så Jellyfin ikke bytter metadata) og programbildet som `-thumb.jpg`.
- Skjold lager **biblioteket «Opptak»** (serier) i Jellyfin for mappen og ber Jellyfin skanne hvert nytt opptak. Opptakene
  spilles derfor som vanlige titler på **alle klientene** (web, Mac, iPhone, iPad, Apple TV, Android og Android TV).
- **Rett i Serier:** innstillingene har knapper for mappene til seriebibliotekene (f.eks. «Bruk Serier · /media/tv»).
  Da legges opptakene i seriemappen (én mappe per program) og vises i Serier-biblioteket; Skjold lager ikke noe eget
  «Opptak»-bibliotek. Stien må være skrivbar (Unraid: «Access Mode: Read/Write»; Compose: uten `:ro`). Skjold lager bare
  `tvshow.nfo`/`poster.jpg` når de mangler, og sletter bare filene til egne opptak.
- **Docker/Unraid:** mappen må være koblet til containeren og være skrivbar. Unraid-malen har «Opptak (Direkte-TV)» →
  `/media/opptak`; i `install/compose` er det `MEDIA_OPPTAK_DIR`. Bruker du en ekstern Jellyfin, må den se mappen på
  samme sti. En container som ble laget før opptak fantes, mangler ofte stien; da er `/media` skrivebeskyttet og
  `/media/opptak` kan ikke lages. Skjold sier da nøyaktig hva som er galt (skrivebeskyttet, mangler, ingen tilgang, lenke
  til ingenting) og lagrer opptakene i **reservemappen** `<data>/opptak` (`/config/opptak` i Docker) så lenge det er minst
  5 GB ledig der. Opptakssiden og innstillingene viser det, og biblioteket «Opptak» får reservemappen som ekstra mappe.
  Når den valgte mappen virker igjen, brukes den automatisk.
- **Behold de siste N / slett etter X dager** gjelder per serie. Eldre opptak slettes (filen, `.nfo` og bildet).

**Reklamehopp** (`server/src/livetv/commercials.ts`)

- Etter hvert opptak leter serveren etter reklamepauser, ett opptak om gangen.
- **Comskip** (åpen kildekode, GPL-2.0, [github.com/erikkaashoek/Comskip](https://github.com/erikkaashoek/Comskip)) er
  standard. Docker-bildet bygger det fra kilden i et eget byggetrinn. Oppsettet for norsk/europeisk TV ligger i
  `server/comskip.ini` (svarte bilder, logo, sideforhold og stillhet; pauser på 20 s–10 min). Skjold leser `.edl`-filen
  (eller `.txt`).
- **Uten Comskip** brukes ffmpeg: `blackdetect` + `silencedetect`. Der svart bilde og stillhet faller sammen, er det et
  skifte. Minst tre skifter med 5–90 sekunder mellom (reklameinnslag) blir en pause.
- Pausene lagres som **segmenter av typen «reklame»** i Skjolds segmentsystem – samme sted som intro og rulletekst
  (`jf_segments`, kilde «comskip»). Spillerne viser **Hopp over reklame**, og **Hopp automatisk over reklame** står i
  avspillingsinnstillingene (web: *Hopp over › Reklamepauser*; Apple og Android: bryteren i innstillingene og i
  spillerens avspillingsvalg). Tidslinjen viser reklamen i blågrønt.
- Feil? Rett pausene i **segmentredigereren** (detaljsiden › Rediger segmenter). Da beholdes dine segmenter, og
  deteksjonen overskriver dem ikke. Administratorer kan be om ny deteksjon på opptakssiden.
- NRK har ikke reklame, så der finner Comskip normalt ingenting. Pluto-kanalene har reklame.
- *Innstillinger › Opptak › Reklamehopp:* Comskip (ffmpeg som reserve), bare ffmpeg, eller av.

**Komprimering** (`server/src/livetv/compress.ts`, køen i `dvr.ts`)

Opptakene kopieres som de sendes, og en time i 1080p kan bli 2–3 GB. **Komprimer opptak** koder filen om til en
fast størrelse etter opptaket.

| Valg | Mål | 40 min |
|---|---|---|
| **Av** (standard) | som sendt | – |
| **Liten** | 840 MB per time (≈ 1,87 Mbit/s) | ≈ 560 MB |
| **Middels** | 1,5 GB per time (≈ 3,3 Mbit/s) | ≈ 1 GB |
| **Egendefinert** | 200–6000 MB per time | – |

MB er 1 000 000 byte. Blir målet større enn opptaket allerede er, brukes opptakets størrelse.

- **Hvor:** *Innstillinger › Server › Direkte-TV › Opptak › Komprimer opptak* er standarden for nye opptak (med
  «Størrelse per time» for Egendefinert og **Kodek**). Hvert opptak og hver serie/gjentakelse kan overstyre den i
  veiviseren, i regelredigeringen og i menyen på planlagte opptak. Ferdige opptak har **Komprimer nå** (Liten, Middels,
  Egendefinert, med ventet størrelse) og **Stopp komprimeringen**.
- **Kodek:** *Automatisk* (standard) bruker H.265 (HEVC) når maskinvaren kan kode det, ellers H.264. Du kan også velge
  H.265 eller H.264. Maskinvarekoding (VAAPI, Intel QSV eller NVENC fra *Innstillinger › Omkoding*) brukes når den er
  satt opp. Feiler den, prøver Skjold neste koder og til slutt programvare (libx264 / libx265, `-preset fast`).
  Maskinvaren hoppes da over i 6 timer, eller til innstillingene endres; innstillingene viser hvorfor.
- **Bitrate:** målet per time gir totalen. Videoen får totalen × 0,95 (plass til MPEG-TS) minus 128 kbit/s per lydspor,
  med `maxrate` 1,5 × og `bufsize` 2 ×. Lyden blir AAC 128 kbit/s stereo. Oppløsningen beholdes, men blir videoen for
  tynn, skaleres den ned (1080p → 720p → 540p). Grensene er 2,0 / 0,9 Mbit/s for H.264 og 1,2 / 0,55 Mbit/s for H.265
  (1080p / 720p). «Liten» gir derfor 720p med H.264 og 1080p med H.265. Undertekster og tekst-TV (DVB) kopieres med.
- **Når:** etter at delene er skjøtt og etter reklamesøket (pausene er tider i filen, og de stemmer fortsatt). Ett
  opptak om gangen, med lav prioritet (`nice` 19). Fremdriften står på opptaket: «Komprimerer … 42 %».
- **Trygt bytte:** ffmpeg skriver til en skjult fil i samme mappe (`.<navn>.komprimerer`). Skjold sjekker den med
  ffprobe (har video, varigheten stemmer innenfor 2 % eller 10 s, og filen er mindre). Først da byttes den inn med
  samme navn, så Jellyfin beholder tittelen, og Skjold ber Jellyfin lese filen på nytt. Ble den ikke mindre, beholdes
  originalen («Ble ikke mindre – originalen er beholdt»).
- **Feil:** originalen beholdes alltid. Opptaket viser «Komprimeringen feilet – originalen er beholdt» med grunnen, og det
  kommer et varsel under *Logger › Varsler* (kilde «Opptak»). Slettes opptaket mens det komprimeres, stoppes jobben.
- **Resultatet** står på kortet: «2,1 GB → 540 MB» og kodeken (H.265 / H.264).

Prøvd med ekte ffmpeg 6.1 (programvare, 4 kjerner) på et 2 minutters 1080p-klipp med mye støy (95 MB), regnet om til
40 min med «Liten»: libx264 → 720p, 561 MB (≈ 2,8 × sanntid); libx265 → 1080p, 563 MB (≈ 1,1 × sanntid). VAAPI feilet
(ingen `/dev/dri` i miljøet), og Skjold gikk over til libx264 med samme resultat. Med maskinvarekoding går det mye
raskere; et ekte TV-opptak med reklame og mindre støy treffer målet like godt, siden bitraten er fast.

**Klientene:** web og Mac har opptaksmaskinen (Mac: høyreklikk på en kanal › «Ta opp dette programmet» / «Ta opp
serien», og fanen «Opptak» med samme oversikt; veiviseren er et ark). iPhone, iPad, Apple TV, Android og Android TV har
«Ta opp» i programdetaljene og spilleren, og opptakslisten (Planlagt / Tar opp nå / Ferdige og seriene). Opptakene
spilles fra biblioteket «Opptak» med «Hopp over reklame». API-et er generelt nok for appene (kvalitet, gjentakelse,
konflikter, komprimering og anslag er felt i svarene), men appene velger ikke kvalitet eller komprimering ennå. Web og Mac
har komprimeringen i veiviseren, i regelredigeringen og «Komprimer nå» på ferdige opptak.

**Appene (2.12.2026):** Direkte-TV er en kopi av nettversjonen – «Nå», «TV-guide», programdetaljer, spilleren med
kanalbytte og opptakene. iPad: egen fane i kapselen øverst. iPhone og Android: «Direkte-TV» i profilmenyen (fanelinjen har
fem faner). Apple TV og Android TV: «Direkte-TV» og «Opptak» i sidemenyen; TV-guiden styres med retningstastene, og opp/ned
bytter kanal i spilleren. Koden: `apps/apple/Shared/LiveTV/` og `apps/android/{app,tv}/…/livetv/`
(`player/LivePlayerController.kt`).

**Ikke prøvd herfra:** utviklingsmiljøet nådde ikke kringkasterne, Debian-speilene eller en ekte Jellyfin. Opptakeren er
testet med en falsk ffmpeg og falsk Jellyfin, ffmpeg-argumentene mot en lokal HLS-strøm, reserve-deteksjonen med ekte
ffmpeg, og Comskip ble bygget fra kilden lokalt (mot FFmpeg 6.1) og fant reklamepausen i et prøveklipp med `comskip.ini`
(240,2–299,7 s, der reklamen lå på 240–300 s). Debian-pakkene i byggetrinnet kunne ikke hentes herfra; Docker-bildet
bygges av «Docker-images» når endringen er på `main`.

## Ferdige kanaler

| Nr. | Kanal | Hvor | Strøm (offisiell kilde) | Programoversikt |
|---|---|---|---|---|
| 1 | NRK1 | bare i Norge | NRKs offentlige API: `psapi.nrk.no/playback/manifest/channel/nrk1` ([tv.nrk.no/direkte/nrk1](https://tv.nrk.no/direkte/nrk1)) | NRK: `psapi.nrk.no/epg/nrk1?date=…` |
| 2 | NRK2 | bare i Norge | psapi `…/channel/nrk2` | NRK psapi |
| 3 | NRK3 | bare i Norge | psapi `…/channel/nrk3` | NRK psapi |
| 4 | NRK Super | bare i Norge | psapi `…/channel/nrksuper` | NRK psapi |
| 5 | NRK Tegnspråk | bare i Norge | psapi (id-en er ikke dokumentert – Skjold prøver `nrk1_tegnspraak`, `nrktegnspraak`, `tegnspraak`) | ingen egen tablå |
| 11 | SVT1 | bare i Sverige | SVTs video-API: `api.svt.se/video/ch-svt1` ([svtplay.se/kanaler/svt1](https://www.svtplay.se/kanaler/svt1)) | SVT Tablåtjänsten (med nøkkel), ellers åpen XMLTV (epgshare01 `SE1`) |
| 12 | SVT2 | bare i Sverige | `api.svt.se/video/ch-svt2` | Tablåtjänsten / `SE1` |
| 13 | SVT Barn | bare i Sverige | `api.svt.se/video/ch-svtbarn` | Tablåtjänsten / `SE1` |
| 14 | Kunskapskanalen | bare i Sverige | `api.svt.se/video/ch-kunskapskanalen` | Tablåtjänsten / `SE1` |
| 15 | SVT24 | bare i Sverige | `api.svt.se/video/ch-svt24` | Tablåtjänsten / `SE1` |
| 21 | DR1 | bare i Danmark | DRs egen strøm i DRTV (`drlive01hls.akamaized.net`) ([dr.dk/drtv](https://www.dr.dk/drtv/)) | åpen XMLTV (epgshare01 `DK1`) – DR har ingen offentlig tablå-API |
| 22 | DR2 | bare i Danmark | DRTV (`drlive02hls.akamaized.net`) | `DK1` |
| 23 | DR Ramasjang | bare i Danmark | DRTV (`drlive03hls.akamaized.net`) | `DK1` |
| 24 | Folketinget TV | trolig bare i Danmark | Folketingets egen strøm (Kaltura, `cdnapi.kaltura.com`), [ft.dk](https://www.ft.dk/da/aktuelt/tv-fra-folketinget) | `DK1` |
| 25 | TV Syd+ | trolig bare i Danmark | TV SYDs egen strøm (`cdn.jwplayer.com`), [tvsyd.dk](https://www.tvsyd.dk/) | `DK1` |
| 26 | TV 2 Bornholm | trolig bare i Danmark | TV 2 Bornholms egen strøm (`jwplive.com`), [tv2bornholm.dk](https://www.tv2bornholm.dk/) | `DK1` |
| 31 | DW English | hele verden | Deutsche Welles egen strøm (`dwamdstream102.akamaized.net`), [dw.com/en/live-tv](https://www.dw.com/en/live-tv/channel-english) | – |
| 32 | France 24 English | hele verden | France 24s egen strøm (`static.france24.com/live/F24_EN_HI_HLS`), [france24.com/en/live](https://www.france24.com/en/live) | – |
| 33 | France 24 Français | hele verden | `static.france24.com/live/F24_FR_HI_HLS`, [france24.com/fr/direct](https://www.france24.com/fr/direct) | – |
| 34 | Al Jazeera English | hele verden | Al Jazeeras egen strøm (`live-hls-web-aje.getaj.net`), [aljazeera.com/live](https://www.aljazeera.com/live) | – |
| 35 | NHK WORLD-JAPAN | hele verden | NHKs egen strøm (`nhkwlive-ojp.akamaized.net`), [nhk.or.jp/nhkworld/en/live](https://www3.nhk.or.jp/nhkworld/en/live/) | – |
| 41 | Top Gear | Pluto TV, landet serveren står i | Plutos kanalliste (navnet «Top Gear»), spilt med en Pluto-økt | Plutos guide |
| 42 | Star Trek | Pluto TV | «Star Trek: The Original Series» (Norge/Sverige), «Star Trek» (USA) | Plutos guide |
| 43 | Star Trek Movies | Pluto TV | «Star Trek Movies» | Plutos guide |
| 44 | Come Dine with Me | Pluto TV | «Come Dine with Me» (BBC-format) | Plutos guide |
| 45 | Escape to the Country | Pluto TV | «Escape to the Country» (BBC) | Plutos guide |
| 46 | The Graham Norton Show | Pluto TV | «The Graham Norton Show» (BBC) | Plutos guide |
| 47 | Pluto TV Sci-Fi | Pluto TV | «Pluto TV Sci-Fi» | Plutos guide |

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
nøkkel fra SVT Kommunikation. Legg den inn under *Innstillinger › Server › Direkte-TV › Avansert › SVT-nøkkel*. Uten nøkkel henter
Skjold SVT-tablået fra den åpne XMLTV-kilden (se under). Kanalkodene Skjold bruker (`SVT1`, `SVT2`, `SVTB`,
`KUNSKAPSKANALEN`, `SVT24`) må sjekkes mot SVTs dokumentasjon når du har nøkkel.

### Åpen tablå (SVT uten nøkkel, DR og regionale danske kanaler)

DR har ingen offentlig tablå-API. For DR, de danske regionkanalene og SVT uten nøkkel henter Skjold programoversikten fra
epgshare01, en gratis og åpen XMLTV-kilde (samme kilde som Free-TV-listene peker på): `epg_ripper_SE1.xml.gz` for Sverige og
`epg_ripper_DK1.xml.gz` for Danmark. Filen hentes rett fra serveren (ikke via noden), bufres i seks timer, og kanalene finnes
på navn eller id (`SVT1.se`, `DR1.dk` …, se `openGuide` i `presets.ts` og `server/src/livetv/openguide.ts`). Finner Skjold
ikke en kanal i filen, står det i tablåstatusen, og kanalen får plassholdere. Med SVT-nøkkel brukes SVTs egen tablå først.

## Kanaler som ikke er lovlig gratis

Eieren ba om disse. De kan ikke tilbys lovlig gratis her:

| Kanal | Hvorfor ikke | Lovlig alternativ |
|---|---|---|
| CNN | Betal-TV; CNN har ingen åpen direktestrøm (CNN International ligger i TV-pakkene). | CNN-appen/cnn.com (klipp; direkte krever TV-abonnement) eller CNN i TV-pakken. |
| ABC | Amerikansk nettverkskanal, bare via amerikanske TV-leverandører og sperret utenfor USA. | ABC News Live er gratis i ABC News-appen og på abcnews.go.com (i USA). |
| Fox | Amerikansk nettverks-/betalkanal, sperret utenfor USA. | FOX Weather og LiveNOW from FOX i egne apper (gratis med reklame der de er tilgjengelige). |
| BBC One | Bare i Storbritannia med TV-lisens (BBC iPlayer). | BBC iPlayer i Storbritannia; BBC-programmer i Norge via NRK eller strømmetjenester. |
| BBC Food / BBC Home & Garden | BBC Food ble lagt ned i 2008, og BBC-kanalene i Norden er betal-TV. Pluto TV har ingen BBC Food- eller Home & Garden-kanal i Norge eller Sverige (iptv-org-listene 2.12.2026). | Pluto-kanalene med BBC-programmer: Top Gear, Come Dine with Me, Escape to the Country og The Graham Norton Show (over), eller matprogrammer i NRK TV. |
| TV 2 (Danmark) | Kommersiell kanal; direktestrømmen krever TV 2 Play-abonnement. | TV 2 Play eller antenne-TV i Danmark. |
| NASA TV | NASA la ned NASA TV-kanalen; NASA+ har ingen offentlig HLS-adresse. | NASA+ på plus.nasa.gov eller i NASA-appen (gratis). |
| Euronews | Strømmen på euronews.com har tidsbegrensede nøkler uten offentlig API. | euronews.com/live eller Euronews' YouTube-kanal. |

Top Gear og Star Trek står ikke lenger her: de er Pluto TV-kanaler (se under). Andre FAST-tjenester (Samsung TV Plus,
Plex, Roku) er lovlige i sine egne apper; Skjold henter ikke ut adresser fra dem.

## Pluto TV


**Feilklippet («plutotv_error»):** godtar ikke Pluto økten, sender stitcheren et kort feilklipp i stedet for sendingen
(segmentadresser med `plutotv_error` – ofte uten oppløsning og kodeker i hovedlisten). Skjold kjenner det igjen og
prøver neste måte å be om økten på (`PLUTO_PROFILES` i `server/src/livetv/pluto.ts`):

1. **Korte adresser:** reklamen settes inn hos Pluto (`serverSideAds=true`) og «ikke spor meg» (`isClientDNT`).
2. **Som nettleseren:** slik Plutos nettspiller og de kjente åpne Pluto-verktøyene spør (`serverSideAds=false`, ingen DNT,
   `includeExtendedEvents=true`).
3. **Gammel stitcher:** Plutos v1-stitcher uten økt.

Måten som virker, huskes per nett (direkte eller via en node). Etter en hel runde uten hell får serveren ny enhets-id, og
spilleren får en klar feilmelding («Pluto TV sender bare feilklippet sitt …»). Nye forsøk startes bare innenfor 25 sekunder.
«Test» prøver de samme måtene, viser feilklippet som et eget steg, og sier i kildelinjen hvilken måte som ble brukt.
Alt mot Pluto (boot, kanalliste, lister, nøkkel og segmenter) sendes med en vanlig nettleser-brukeragent og opphavet
pluto.tv, slik Plutos nettspiller gjør. Pluto-varianter uten oppløsning og kodeker regnes som H.264 + AAC med bilde, så
de spilles direkte via Skjold.
Pluto TV (Paramount) er en gratis, reklamefinansiert TV-tjeneste (FAST). Kanalene er åpne på pluto.tv og i Pluto-appene,
og Plex tilbyr de samme kanalene. **Reklamen ligger i strømmen og spilles slik Pluto sender den.** Skjold fjerner den ikke
og hopper ikke over den. Plutos vilkår gjelder; bruk det privat.

**Hvorfor Pluto-adressene fra iptv-org ikke virket:**

- iptv-org-listene peker nå til `jmp2.uk/plu-<id>.m3u8`, en omdirigering hos en tredjepart som lager en Pluto-økt fra
  sitt eget land. Eldre lister har Plutos gamle «stitcher»-adresse (`service-stitcher.clusters.pluto.tv/v1/stitch/…`) med
  `deviceId=`, `sid=` tomme eller som plassholdere (`{{deviceId}}`). Plutos stitcher vil ha en gyldig økt: en enhets-id, en
  økt-id per avspilling og (nå) et token fra Plutos oppstarts-API (`boot.pluto.tv`), slik Plutos egen nettspiller gjør.
- Kanal-id-ene er ulike fra land til land (Top Gear har én id i Norge, en annen i Sverige), og Pluto gir strømmen til
  landet økten er laget i.
- Stitcheren skjøter inn reklamen med `#EXT-X-DISCONTINUITY`. I skjøtene kan kodek, oppløsning og tidsstempler endre seg.
  Jellyfin fikk adressen rett, og ffmpeg kan stoppe ved en slik skjøt.
- Plutos hovedliste sier ofte ikke hvilke kodeker strømmen har (`CODECS` mangler). Da valgte Skjold Jellyfin-veien.

**Hva Skjold gjør nå** (`server/src/livetv/pluto.ts`):

- Én fast enhets-id per server (`plutoDeviceId` i `livetv_meta`), en Pluto-økt fra `boot.pluto.tv/v4/start` (fornyes når
  Pluto sier det, høyst hver 8. time) og en **ny `sid` per avspilling**, `deviceType=web`. Strømmen hentes med Plutos v2-
  adresse (`…/v2/stitch/hls/channel/<id>/master.m3u8?…&jwt=…`). Svarer ikke oppstarts-API-et, brukes den gamle v1-adressen
  med alle parameterne fylt inn.
- Pluto-adresser i egne kilder (iptv-org, både `jmp2.uk/plu-<id>` og stitcher-adresser) gjenkjennes. Skjold tar kanal-id-en
  og spiller den med sin egen økt; Jellyfin får `feed/ch/<kanal>.m3u8` i stedet for adressen i lista.
- Pluto spilles **direkte via Skjold** (hls.js i nettleseren og spillerne i appene tåler skjøtene). Pluto sender alltid
  H.264 + AAC, så manglende `CODECS` stopper ikke direkte avspilling for Pluto. Faller klienten tilbake til Jellyfin,
  får ffmpeg listene gjennom Skjold med skjøtene urørt (`DISCONTINUITY-SEQUENCE` justeres når listen kortes ned), og
  tuneren har «Ignore DTS» på.
- Programoversikten kommer fra Plutos egen guide (`service-channels.clusters.pluto.tv/v2/guide/timelines`, ellers
  `api.pluto.tv/v2/channels`), 24 timer frem. Det gjelder både de ferdige Pluto-kanalene og egne kilder med Pluto-kanaler
  uten egen XMLTV-adresse (Skjold lager `feed/<kilde>.xml`).

**Kanalene.** De ferdige Pluto-kanalene (nr. 41–47) slås opp på **navn** i Plutos kanalliste for landet. Navnene er hentet
fra iptv-orgs `no_pluto.m3u` og `se_pluto.m3u` (2.12.2026). Finnes ikke kanalen i landet, sier **Test** det
(«Pluto TV har ikke «…» i landet serveren står i»). Vil du ha alle Pluto-kanalene i et land, bruk *Alle Pluto TV-kanalene i
et land* (Norge, Sverige, Danmark, Storbritannia, USA, Tyskland – listene fra iptv-org). Kanalene legges inn avslått; slå på
dem du vil ha.

**Region.** Pluto bestemmer landet ut fra IP-adressen. Skjold later ikke som det er et annet sted. Vil du ha Plutos svenske
utvalg, sett «Pluto TV – gratis med reklame» (eller kilden) til å gå via en node i Sverige (under). Noden må da tillate
`pluto.tv` og `plutotv.net`, og reklamen kan komme fra andre verter – se «Avvist nylig» på noden.

**Test** viser reklameavbruddene: antall skjøter (`#EXT-X-DISCONTINUITY`) i medielisten, og de siste delene mellom dem med
lengde og kodeker (første segment i hver del leses). «Ulike kodeker i delene» betyr at reklamen er kodet annerledes enn
programmet – direkte avspilling tåler det, Jellyfin-veien kan stoppe.

**Lange adresser (3.12.2026).** Plutos økt-token (jwt) står i adressen til hovedlisten og igjen i adressene til
medielistene – flere kB. Skjold la hele kildeadressen inn i sine egne signerte adresser (`u=`), og adressen Jellyfin fikk
til medielisten ble over 4096 tegn. ffmpeg kutter adresser i HLS-lister der, signaturen stemte ikke lenger, og kanalen
viste ingenting. Nå står kildeadresser over 1000 tegn som en kort referanse (`u=ref:<id>`, `packUpstream` i
`server/src/livetv/stream.ts`): Skjold husker adressen i minnet (opptil 26 timer, fornyes når den brukes). Etter en
omstart av serveren må kanalen startes på nytt. Oppstarten ber også om «ikke spor meg» (`isClientDNT=true`), så Pluto
ikke legger reklame-id-ene inn i tokenet.

**Tydelige feil.** Får ikke Skjold Pluto-strømmen (ingen økt, noden avviser vertene, Pluto svarer med en feil), sier
spilleren hvorfor i stedet for å prøve Jellyfin – Jellyfin henter samme strøm og ville bare vist et svart bilde. Eksempler:
«Pluto TV ga 404 på hovedlisten – kanalen finnes ikke hos Pluto i dette landet», «Pluto TV ga ingen økt
(boot.pluto.tv svarte 403 – Pluto TV finnes trolig ikke i landet serveren (eller noden) står i)», og fra noden:
«Noden «Hytta»: Vertsnavnet boot.pluto.tv er ikke tillatt på noden. Trykk på verten under «Avvist nylig» …». Feilen står
også rødt ved kanalen i innstillingene. Går Pluto via en node som ikke tillater Pluto-vertene, prøves ikke den gamle
stitcheren gjennom samme node.

**Ikke prøvd mot Pluto:** utviklingsmiljøet nådde ikke pluto.tv. Oppstarts-API-et, guiden og stitcheren er laget etter
hvordan Plutos nettspiller og åpne prosjekter bruker dem, og testet mot falske servere. Bruk **Test** på en Pluto-kanal.

## Utgang via en annen Skjold-node

NRK, SVT og DR sperrer direktestrømmene til hjemlandet. Har du en Skjold-node i et annet land – f.eks. Skjold Backup på
hytta i Strømstad – kan Skjold Media hjemme hente kanalene gjennom den. Kringkasteren ser da nodens adresse. Bruk det
privat, til kanaler du kunne sett der noden står.

**Slik virker det** (`server/src/livetv/net.ts`, noden i `backup/videresend.js`):

- Du velger node per kanalgruppe (f.eks. «Sverige – SVT»), per egen kilde eller per kanal. Kanal går foran gruppe/kilde,
  og en kanal kan settes til «rett fra serveren» selv om gruppen går via noden.
- For en kanal via noden går **alt** gjennom noden: oppslaget hos kringkasteren (f.eks. `api.svt.se`), hovedlisten,
  medielistene, nøkkelen og segmentene – både ved direkte avspilling og i Jellyfin-veien (der går også segmentene via
  Skjold, `/api/livetv/stream/<kanal>/seg/…`).
- Skjold Media kaller `GET <node>/api/videresend?u=<https-adresse>` med `Authorization: Bearer <token>`. Noden strømmer
  svaret rett videre og sier hvor det kom fra (`x-skjold-url`) etter omdirigeringer.
- **Noden er ingen åpen proxy:** av som standard, delt token, bare fra Tailscale-adresser (kan slås av), bare HTTPS GET på
  port 443, bare vertsnavnene du har tillatt (`svt.se` gir også `api.svt.se`), ingen IP-adresser, ingen vertsnavn som peker
  til private adresser, omdirigeringer bare til tillatte verter, og bare `Range`, `Origin`, `Referer`, `User-Agent` og
  `Accept` sendes videre (ingen informasjonskapsler).
- **Ingen DRM-omgåelse.** Noden henter bare bytes. Skjold spiller ikke strømmer med SAMPLE-AES, FairPlay eller Widevine,
  uansett hvor de hentes fra («Strømmen er DRM-beskyttet»). SVTs og DRs direktekanaler bruker vanlig HLS uten DRM i dag;
  endrer det seg, sier «Test» fra.

**Oppsett, steg for steg**

På hytta (Skjold Backup, `http://hytta.<tailnet>.ts.net:8090`):

1. Oppdater Skjold Backup (Innstillinger › Oppdatering) til en versjon med «Videresending for Skjold Media».
2. Innstillinger › **Videresending for Skjold Media** › slå på. Et token lages.
3. Sjekk **Tillatte verter**. Standard er `svt.se`, `svtplay.se` og `svtstatic.se`. Knappene «SVT», «DR» og «Pluto TV»
   legger til forslag. La **Bare over Tailscale** stå på.
4. Kopier **adressen** (maskin-til-maskin-porten, f.eks. `http://hytta.tailnet-navn.ts.net:8091`) og **tokenet**.
5. Tailscale-ACL: hjemmeserveren (Skjold Media) må nå hytta på port 8091 (samme port som vakten bruker).

I Skjold Media (Innstillinger › Server › Direkte-TV):

1. **Utgang via en annen Skjold-node** › **Legg til node**: navn «Hytta», adressen og tokenet fra hytta.
2. Trykk **Test forbindelse**. Den viser om noden svarer og godtar tokenet, hvilket land noden står i (og hvilket land
   serveren står i), og om SVT svarer gjennom noden.
3. Den første noden settes automatisk på «Sverige – SVT» (SVT1, SVT2, SVT Barn, Kunskapskanalen, SVT24). Legg til SVT-
   kanalene under *Legg til kanaler* hvis de ikke er lagt til.
4. Trykk **Test** på SVT1. Første steg viser «· via Hytta». Avviser noden en vert (SVTs CDN kan ha et annet vertsnavn enn
   `svt.se`), står den under **Avvist nylig** på hytta – trykk på den for å tillate den, og test igjen.
5. **DR (Danmark)** er bare et valg: sett «Danmark – DR og regionale» til en node i Danmark når du har en. På noden: knappen «DR». Folketinget, TV Syd+ og TV 2 Bornholm ligger på andre verter (Kaltura, JW Player); tillat dem under **Avvist nylig** på noden. Uten node i Danmark: se [VPN-utgang med Proton VPN](#vpn-utgang-med-proton-vpn).

**Ikke prøvd herfra:** utviklingsmiljøet nådde ikke SVT, Cloudflare eller hytta. Videresendingen og Skjold Media er
testet mot hverandre med falske kilder (samme protokoll).

## VPN-utgang med Proton VPN

Har du ingen Skjold-node i Danmark, kan DR og de regionale danske kanalene hentes gjennom en VPN-utgang med Proton VPN.
Den anbefalte veien er rett i Skjold Media: du limer inn WireGuard-filen fra Proton i webinnstillingene. Ingen `.env`-fil,
ingen ekstra beholder og ingen spesielle rettigheter. Bare kanalene du velger, går gjennom VPN-en. Resten av serveren går
rett ut, også NRK. NRK sperrer utenlandske adresser og VPN, så la «Norge – NRK» stå på «Rett fra serveren».

**Les dette først**

- DR tilbyr kanalene til seere i Danmark. Å se dem via VPN fra et annet land bryter DRs vilkår. Det er ditt ansvar.
- DR (og andre kringkastere) kan sperre kjente VPN-adresser, også Protons. Da hjelper det å bytte dansk server i Proton,
  men ikke alltid. Det som virker sikrest, er en Skjold-node på en vanlig dansk adresse (se avsnittet over).
- Proton Free har trolig ikke servere i Danmark. Du trenger sannsynligvis et betalt Proton VPN-abonnement for å velge
  Danmark. Sjekk det hos Proton.
- Ingen DRM-omgåelse: det samme gjelder som for nodene.

### Anbefalt: Proton VPN / WireGuard rett i Skjold (innebygd)

**Hent filen hos Proton**

1. Logg inn på account.proton.me › **Nedlastinger** › **WireGuard-konfigurasjon**.
2. Gi den et navn (f.eks. «skjold»), velg **Router** eller **GNU/Linux**, og velg en server i **Danmark**.
3. Last ned `.conf`-filen. Den har den private nøkkelen: del den ikke, og legg den aldri i git eller i en skjermdump.

**Legg den inn i Skjold Media** (*Innstillinger › Server › Direkte-TV*)

1. **Utganger: Skjold-noder og VPN** › **Legg til utgang** › **Proton VPN / WireGuard (innebygd)** (står øverst og er
   anbefalt).
2. Navn, f.eks. «Danmark (Proton)». Lim inn hele filen i tekstfeltet, eller trykk **Last opp fil**. **Legg til**.
3. Utgangen får pillen **Tunnel oppe** når WireGuard har kontakt med Protons server. Under utgangen står serveren
   (f.eks. `DK#145`), adressen til serveren og adressen i tunnelen, og «nøkkel satt». **Logg** viser de siste linjene fra
   tunnelen.
4. Trykk **Test forbindelse**. Den skal vise «Tunnelen kjører», «trafikken kommer ut i Danmark» og «DR gjennom VPN-en:
   svarer».
5. Den første VPN-utgangen settes automatisk på «Danmark – DR og regionale». Sjekk at «Norge – NRK» står på «Rett fra
   serveren». Legg til DR-kanalene under *Legg til kanaler* hvis de mangler, og trykk **Test** på DR1.

**Bytt fil** erstatter hele oppsettet (nøkkel, adresse og server) og starter tunnelen på nytt. Bruk det for å bytte til en
annen dansk server, f.eks. hvis DR sperrer den du har.

**Slik virker det** (`server/src/livetv/wireguard.ts`, `server/src/livetv/wgproc.ts`, `server/src/livetv/net.ts`)

- En utgang er en **innebygd WireGuard-utgang** (`kind: "wireguard"`), en **VPN-proxy med egen adresse**
  (`kind: "proxy"`, f.eks. Gluetun) eller en **Skjold-node** (`kind: "node"`). Lagrede utganger uten `kind` er noder.
- Skjold leser filen: `[Interface]` (`PrivateKey`, `Address`, `DNS`, `MTU`) og `[Peer]` (`PublicKey`, `PresharedKey`,
  `Endpoint`, `AllowedIPs`, `PersistentKeepalive`). Kommentarer er lov, og felt som `PostUp` og `Table` ignoreres. Feil gir
  tydelige meldinger, f.eks. «[Interface] mangler PrivateKey», «Endpoint mangler port» eller «Dette ser ut som en
  OpenVPN-fil». Én `[Peer]` per utgang.
- Oppsettet lagres i serverens database. `PrivateKey` og `PresharedKey` sendes aldri tilbake til nettleseren og står
  aldri i loggen. Nettleseren får bare vite at nøkkelen er satt, og ser serveren og adressen.
- Docker-imaget har **wireproxy** (ISC-lisens, github.com/whyvl/wireproxy, v1.1.3, bygget fra kilden). Det kjører
  WireGuard helt i brukerrom (wireguard-go med netstack) og trenger verken `NET_ADMIN` eller `/dev/net/tun`.
- For hver WireGuard-utgang skriver Skjold en konfig for wireproxy til `<data>/livetv/wireguard/<id>.conf` (tilgang
  `0600`, mappen `0700`), og starter wireproxy med en HTTP-proxy på `127.0.0.1:<ledig port>`. Proxyen har et brukernavn
  og passord som lages ved hver oppstart, så bare Skjold bruker den. Ingen port åpnes ut av beholderen.
- Tunnelen startes når serveren starter og når utgangen lagres. Den stoppes når utgangen slettes eller filen byttes, og
  når serveren stopper (da slettes konfigen fra datamappen; den skrives på nytt ved neste start). Krasjer wireproxy,
  startes det på nytt etter 2 s, 4 s, 8 s … (maks 5 minutter).
- Om tunnelen er oppe, leser Skjold fra wireproxys helsesider (`-i 127.0.0.1:<port>`, `last_handshake_time_sec` i
  `/metrics`). De siste logglinjene holdes i minnet til statusen. Alt som ligner en nøkkel, maskeres.
- Resten er som for en VPN-proxy: Skjold Media bruker den lokale proxyen med HTTPS CONNECT (undici `ProxyAgent`).
  Oppslaget, hovedlisten, medielistene, nøkkelen og segmentene (med `Range`) går gjennom tunnelen, både ved direkte
  avspilling og i Jellyfin-veien. DNS-oppslagene går også gjennom tunnelen (til `DNS` fra filen).
- Mangler wireproxy (f.eks. når serveren kjører utenfor Docker), lagres utgangen likevel. Statusen sier «wireproxy
  mangler», og kanalene via den gir en tydelig feil. Sett `SKJOLD_WIREPROXY` til programmet, eller bruk en VPN-proxy.

**Test forbindelse** for en WireGuard-utgang viser om tunnelen kjører, landet trafikken kommer ut i (Cloudflares «trace»
gjennom tunnelen) og om DR svarer. Feilmeldingene sier hva som er galt:

- «Tunnelen kom ikke opp – sjekk at filen er fra Proton og at abonnementet har Danmark»: WireGuard får ikke kontakt med
  serveren. Filen kan være gammel (slettet hos Proton), feil, eller abonnementet har ikke den serveren.
- «wireproxy finnes ikke på serveren»: serveren kjører ikke Docker-imaget til Skjold Media.
- «Landet er ikke Danmark»: last ned en ny fil med en server i Danmark, og trykk **Bytt fil**.
- «DR svarer 403 – DR sperrer trolig Protons adresser»: prøv en annen dansk server (ny fil), eller bruk en node.

### Alternativ: Gluetun som egen beholder (VPN via egen proxy)

Vil du heller kjøre VPN-en i en egen beholder, virker Gluetun fortsatt: Proton VPN med WireGuard og en HTTP-proxy på port
8888 (`HTTPPROXY=on`). I Skjold Media er det typen **VPN via egen proxy (Gluetun o.l.)**. Gluetun trenger `NET_ADMIN` og
`/dev/net/tun`, og nøkkelen står i `.env` eller i Unraid-malen.

- Adressen til proxyen må begynne med `http://` eller `https://`, og har bare vert og port. Brukernavn og passord for
  proxyen står i egne felt, aldri i adressen. Passordet sendes aldri tilbake til nettleseren og står ikke i loggen.
- **Test forbindelse** henter Cloudflares «trace» gjennom proxyen og viser landet trafikken kommer ut i (og landet
  serveren står i). Så prøver den DR1 gjennom VPN-en. Feilmeldingene:
  - «VPN-beholderen svarer ikke»: Gluetun kjører ikke, feil navn eller port, eller ikke samme Docker-nett.
  - «Proxyen avviser forespørselen (407)»: feil brukernavn eller passord for proxyen. (502/503: VPN-tunnelen er trolig nede.)
  - «Landet er ikke Danmark»: sett `SERVER_COUNTRIES=Denmark` i Gluetun og start den på nytt.
  - «DR svarer 403»: DR sperrer trolig VPN-adressen. Prøv en annen dansk server, eller bruk en node.

**Docker Compose** (`install/compose/docker-compose.yml`, tjenesten `skjold-vpn` med profilen `vpn`)

1. Hent `PrivateKey` fra WireGuard-filen hos Proton (se over), og legg den i `.env` ved siden av compose-fila (ikke i
   compose-fila):
   ```
   COMPOSE_PROFILES=vpn
   PROTON_WIREGUARD_KEY=<PrivateKey fra Proton>
   # Valgfritt: et annet land, og brukernavn/passord for proxyen
   # VPN_LAND=Denmark
   # VPN_PROXY_USER=skjold
   # VPN_PROXY_PASSWORD=<langt passord>
   ```
   Har du andre profiler, list dem sammen: `COMPOSE_PROFILES=oppdaterer,vpn`.
2. Start: `docker compose --profile vpn up -d skjold-vpn`. Loggen (`docker logs skjold-vpn`) skal vise at VPN-en er
   oppe og at HTTP-proxyen lytter på `:8888`.
3. I Skjold Media: **Legg til utgang** › **VPN via egen proxy (Gluetun o.l.)**. Navn «Danmark (VPN)», adresse
   `http://skjold-vpn:8888`, og brukernavn/passord hvis du satte dem.
4. Trykk **Test forbindelse**, og sjekk rutene som i steg 4–5 over.

**Unraid** (malen `install/unraid/skjold-vpn.xml`, alternativ)

1. Hent malen (se `install/unraid/README.md`, steg 2): `skjold-vpn`.
2. **Docker › Add Container › Template › skjold-vpn**. Lim `PrivateKey` inn i **WireGuard-nøkkel** (feltet er maskert).
   La **Land** stå på `Denmark`. Brukernavn og passord for proxyen ligger under *Show more settings* (valgfritt).
3. **Network Type** skal være `skjold`, samme nett som `skjold-media`. Ikke legg til en port: bare containerne på
   `skjold` skal nå proxyen.
4. **Apply**, og sjekk loggen.
5. I Skjold Media: som steg 3–4 for Docker Compose, med adressen `http://skjold-vpn:8888`.

**Ikke prøvd herfra:** utviklingsmiljøet nådde ikke Proton, Gluetun eller DR. Den innebygde utgangen er testet med et
falskt wireproxy (en liten HTTP-proxy med CONNECT) og en falsk HTTPS-kilde (`server/test/livetv-wireguard.test.ts`):
lesing av filen, konfigen, start, ruting med `Range`, krasj og omstart, bytte av fil, stopp, og at nøklene aldri kommer
ut. Konfigen er sjekket med ekte wireproxy v1.1.3 (`wireproxy -n`), og ekte wireproxy er startet av Skjold uten en
ekte VPN-server («Tunnelen kom ikke opp»). Gluetun-veien er testet med en falsk HTTP-proxy
(`server/test/livetv-vpn.test.ts`).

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
  **Nummerer på nytt** gir 1, 2, 3 … i dagens rekkefølge. Lista er kompakt (én linje per kanal, landet, barn, reklame,
  node og feil som små piller) og gruppert per kilde. Kilder med mer enn 20 kanaler (som «Pluto TV – Norge» med 179) er
  foldet sammen til du åpner dem; nettleseren husker valget. **Søkefeltet** øverst finner kanaler på navn, nummer, kilde,
  land og node («pluto», «sverige», «star»), og **Alle / På / Av** viser bare påslåtte eller avslåtte. Telleren sier
  «5 av 197 kanaler».
- **Legg til kanaler** – de ferdige kanalene gruppert på land/språk med juridisk merknad og «bare i Norge»-merker.
- **Utganger: Skjold-noder og VPN** – nodene og VPN-utgangene (Test forbindelse, land, DR for VPN, og for den innebygde
  WireGuard-utgangen tunnelens status, «Bytt fil» og «Logg»), og hvor hver kanalgruppe og egen kilde hentes fra.
  **Legg til utgang** spør om type: **Proton VPN / WireGuard (innebygd)** (anbefalt, lim inn filen fra Proton), **VPN via
  egen proxy (Gluetun o.l.)** eller **Skjold-node**. Per kanal velges det i kanallista («Som gruppen», «Rett fra
  serveren», «Via Hytta», «Via Danmark (Proton)»).
- **Alle Pluto TV-kanalene i et land** – iptv-orgs Pluto-lister per land.
- **Ikke tilgjengelig gratis** – lista over.
- **Avansert** – adressen Jellyfin bruker for å nå Skjold, SVT-nøkkelen.

## Begrensninger

- Krever Jellyfin som medie-motor.
- Live-økter vises ikke under *Status › Aktivitet* og lagres ikke i historikken.
- Ingen tidsforskyvning utover det HLS-vinduet strømmen selv har (men planlagte opptak, se [Opptak](#opptak-dvr-og-reklamehopp)).
- Spilleren for direkte-TV er en egen skjerm (`/tv/play/:kanal`) med filmspillerens utseende – den har ikke miniavspiller
  eller casting ennå.
- Direkte avspilling via Skjold tar ikke med undertekster fra kringkasteren (egne undertekstlister).
- Appene har ikke «Manuelt opptak» (kanal, start og slutt) ennå; det finnes på web.

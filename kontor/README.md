<p align="center"><img src="merke/skjold-kontor-ordmerke-mork-bakgrunn.svg" width="360" alt="Skjold Kontor"></p>

# Skjold Kontor

**Dokument, Regneark og Presentasjon i Skjold Drive.** Åpne og lag .docx, .xlsx og .pptx (og .odt, .ods, .odp, .doc,
.xls, .ppt, .rtf, .csv og .txt) rett i nettleseren, og i tre egne apper for Mac, Windows, iPhone, iPad og Android:
**Skjold Dokument**, **Skjold Regneark** og **Skjold Presentasjon** (og den samlede Skjold Kontor), alle fra samme kode. Flere kan skrive i samme fil samtidig, og du kan dele med
lenke til folk uten konto: de kan se, kommentere eller redigere.

> **Bygger på Collabora Online og LibreOffice.** Redigeringsmotoren er *Collabora Online Development Edition* (CODE),
> som er LibreOffice i nettleseren, under **MPL-2.0**. Skjold Kontor er motorens offisielle Docker-image med vårt eget
> tema (farger, fonter, logo) og en liten startfil. Koden i Drive som snakker med motoren (WOPI) er vår egen (MIT).
> «Collabora Online» og «LibreOffice» er varemerkene til eierne sine; vi bruker dem bare for å si hva vi bygger på.

Hvorfor denne motoren, og hva vi har tatt med fra de store kontorpakkene: [docs/VALG.md](docs/VALG.md).

## Slik virker det

```
Drive-web /kontor/<id>  ──▶  Drive lager en tilgangsnøkkel (HMAC, kort levetid, én fil og én bruker)
        │
        └─ iframe ──▶ Skjold Kontor (motoren)  ── WOPI ──▶  Drive: henter og lagrer filen, låser, versjoner
```

- **Drive eier alt:** filene, hvem som har tilgang, versjonene. Kontor lagrer ingen dokumenter selv (bare koblingen
  til Skjold Cloud i `/data`), så backup av Drive er nok.
- **Tilgang:** eier og «Kan redigere» redigerer, «Kan kommentere» kommenterer, «Kan se» leser. Det sjekkes på nytt ved
  hvert kall fra motoren, så en deling som stoppes virker med en gang.
- **Lagring:** motoren lagrer av seg selv mens du skriver og når du lukker. Hver lagring blir en ny versjon i Drive
  (Versjoner i høyreklikkmenyen).
- **Samredigering:** alle som har filen åpen, er i samme økt og ser hverandres pekere.
- **Deling:** Drive sin vanlige deling. «Del» til høyre i fanelinja (og «Del» i motorens Fil-meny) åpner Drive sin del-dialog.
  Lenker kan gi «Kan se», «Kan kommentere» eller «Kan redigere». Gjester skriver inn et navn som de andre ser.

## Programmene og appene

| | Hvor | Hva |
|---|---|---|
| **Nettleseren** | Drive-web: `/kontor/ny?slag=` og `/kontor/<id>` | Startvinduet og redigeringen |
| **Mac og Windows** | [`desktop/`](desktop/README.md) (Tauri 2, ett overlag per app) | Startvinduet, ett vindu per dokument, menyer og hurtigtaster, dobbeltklikk på .docx/.xlsx/.pptx … i Finder og Utforsker |
| **iPhone, iPad og Android** | [`app/`](app/README.md) (Expo, `KONTOR_APP`) | Hjem med Ny, Maler, Nylig og Drive; «Åpne i Skjold Dokument» (osv.) fra Filer, e-post og andre apper. Bygg i Xcode: `app/scripts/xcode.sh dokument` |

Alle snakker bare med **Drive** (filer, maler, engangslenker), aldri direkte med motoren. Redigeringen skjer i motoren
på serveren, så de trenger nett. Å redigere uten nett (LibreOffice inne i appen) er ikke med.

### Startvinduet og redigeringen

Oppsettet følger de store kontorpakkene, men utseendet er Skjolds eget (Sora, IBM Plex Mono, nesten svarte flater og
Skjold-gull, ingen logoer eller navn fra andre; nettutgaven har egne programfarger og Fluent-ikoner, se `docs/DESIGN-ENDRINGER.md`):

- **Startvinduet** (`drive/web/src/startvindu/`, felles for web og Mac/Windows): smal skinne med profil, Hjem, Ny,
  Nylig, Delt og Åpne; **Maler** som sider (valgt mal med gull ring); **Anbefalt** (det andre har delt med deg);
  fanene **Nylig / Favoritter / Delt med meg** over en tabell med «Sist åpnet av deg»; **Avbryt** og **Opprett**.
  «Ny → Dokument / Regneark / Presentasjon» i Drive går hit.
- **Hele vinduet** i redigeringen: Drive har ingen egen linje over motoren. Alt står på én linje, som i et
  kontorprogram på maskinen: **‹** helt til venstre før «Fil» (tilbake til mappa i Drive, til delelenken eller til
  startvinduet), fanene, **navnet** og «SKJOLD Lagret i Drive» i midten (klikk på navnet for å gi nytt navn, WOPI
  `RenameFile`), og **last ned**, **Del** (gull, eieren) og **⋯** (del, kopier lenken, last ned, versjoner, finn og
  erstatt, spor endringer, visning, åpne mappa) til høyre. Navnet står også i vindustittelen. Knappene lages av
  `tema/branding.js` inne i motoren:
  - ‹ kjører motorens egen lukkehandling (`closeapp`, samme som motorens lukkeknapp): den godtar en celle som er under
    redigering og sender `UI_Close`. Drive har slått av motorens egen lukking (`Disable_Default_UIAction`), sender
    `Action_Save` og går tilbake først når `Action_Save_Resp` er kommet (høyst 8 s), så filen i Drive er oppdatert.
  - Last ned, Del og ⋯ sender `Skjold_Knapp` til Drive, som åpner sin egen deledialog eller meny ved knappen.
  - Drive sender `Skjold_Tilstand` (status og hvilke knapper som vises). Meldingene går bare til og fra
    `PostMessageOrigin` fra CheckFileInfo.
  - Eldre Kontor-image uten denne linja: Drive får ikke `Skjold_Fanerad` og viser en enkel reservelinje over motoren.
  - Mobil: motorens egen mobillinje med ‹ (samme lukkehandling), og Del og ⋯ før menyknappen.
  - Hvorfor egne knapper og ikke motorens `closebutton`/`Insert_Button`: motorens lukkeknapp står helt til høyre i
    linja, og `Insert_Button` legger knapper i hurtiglinja ved siden av fanene. Ingen av dem kan stå før «Fil» eller
    til høyre for navnet, så knappene lages i `branding.js`, men ‹ bruker motorens egen lukkehandling.
- **Tittellinja (desember 2026):** oppsettet fra kontorprogrammene på Mac. Til venstre **Lagre automatisk** (bryter),
  **Hjem** (samme lukkehandling som ‹ over; i Mac- og Windows-programmet viser den startvinduet), **Lagre**,
  **Angre**, **Gjør om**, **Skriv ut** og **⋯**. I midten navnet og status («Lagret», «Lagrer …», «Ikke lagret»).
  Til høyre **kommentarer**, **Redigerer ⌄** (Redigerer / Ser gjennom: spor endringer / Viser: bare lesing, laget i
  motoren), **Del ⌄** i gull og **søk**. Fanene står i samme rekkefølge som i de kjente kontorpakkene, med samme ord:
  Dokument: Hjem, Sett inn, (Tegn), Utforming, Oppsett, Referanser, Korrektur, Visning. Regneark: Hjem, Sett inn,
  (Tegn), Sideoppsett, Formler, Data, Se gjennom, Visning. Statuslinja har Fokus, visningsknappene og zoom med
  glidebryter til høyre og tilgjengelighet til venstre. Regnearket viser gjennomsnitt, antall og sum for det som er
  merket. Ikonene i båndet er Skjolds egne strek-ikoner (`tema/ikoner.js`, satt sammen med `branding.js` i
  Dockerfile); ikonene som ikke er tegnet ennå, vises i gråtoner. Skjermbilder: artefakten `kontor-skjermbilder` fra
  arbeidsflyten «Kontor – røyktest» (`test/skjermbilder.mjs`).
- **Båndet:** fanene med gull understrek, båndet som et avrundet, litt hevet panel, gruppene skilt med tynne streker
  uten navn under. Angre/Gjenta står først i Hjem.
- **Siden** står på 100 % midt på en mørk flate (`#141416`) på store skjermer, med statuslinja nederst.

Det som ikke kan gjøres med motorens tema og innstillinger (uten å bygge motoren selv):

| Ønsket | Status |
|---|---|
| Fanene Tegn, Utforming og Masseutsendelse | Finnes ikke i motoren. Fanene er Fil, Hjem, Sett inn, Oppsett, Referanser, Se gjennom (omdøpt fra «Gjennomgang»), Format og Vis. Skjema og Hjelp er skjult |
| Stilkortene «Normal», «Ingen avstand», «Overskrift 1/2» | Stilgalleriet er motorens (LibreOffice-navnene «Standard avsnitt», «Overskrift» …), tegnet av motoren. Vi gir det ramme og gull markering |
| Store knapper «Stiler», «Diktering», «Redigering» | Diktering finnes ikke i motoren. Søk og Erstatt står til høyre i Hjem; stilene i Format og sidepanelet |
| «Lagre automatisk» av | Bryteren finnes. Av: «Ikke lagret» vises fra første endring til du trykker Lagre (⌘/Ctrl+S). Men motoren tar likevel vare på endringene i bakgrunnen (og hver lagring blir en versjon); det kan ikke slås av fra nettleseren uten endringer i Drive (WOPI-hodet `X-COOL-WOPI-IsAutosave`) |
| Statuslinja: tilgjengelighet, Fokus, glidebryter for zoom | Laget i `branding.js` med motorens egne grep (zoom, `collapsenotebookbar`, `.uno:AccessibilityCheck`) |
| Fanene Tegn og Utforming | «Utforming» er motorens Format-fane med nytt navn. «Tegn» vises bare der motoren har den |
| Siden lys i mørk modus | Motoren tegner dokumentet mørkt i mørk modus (som de fleste kontorpakker). Flaten rundt er vår farge |

## Installer i Unraid, steg for steg

Du trenger Skjold Drive (`skjold-drive`) på nettverket `skjold` først, koblet til Skjold Cloud med
`SKJOLD_CLOUD_KEY`. Se [install/unraid](../install/unraid/README.md).

1. **Hent malen** (Unraid-terminalen):
   ```bash
   curl -fsSL -o /boot/config/plugins/dockerMan/templates-user/my-skjold-kontor.xml \
     https://raw.githubusercontent.com/SebastianKristo/skjold/main/install/unraid/skjold-kontor.xml
   ```
2. **Docker → Add Container → Template → skjold-kontor**, og lim inn **Skjold Cloud-nøkkel** (`SKJOLD_CLOUD_KEY`,
   samme nøkkel som i de andre Skjold-containerne). Resten kan stå. **Apply.** Første start tar et halvt minutt.
3. **Ferdig.** Prøv i Drive: **Ny → Dokument**. Dokumentet åpnes i Skjold Kontor.

Har du Kontor fra før: **Force update** henter det nye imaget. Hent malen på nytt (steg 1) for å få feltene
**Skjold Cloud-nøkkel** og **Data**, eller legg dem til selv (`SKJOLD_CLOUD_KEY` og stien `/data` →
`/mnt/user/appdata/skjold-kontor`). Den manuelle Public Hostname i Cloudflare Zero Trust kan slettes.

### Dette skjer av seg selv

- **Kontor kobler seg til Skjold Cloud** med nøkkelen (`kind: skjold-kontor`) og får adressen
  `https://kontor.example.org` (andre administratorer: `kontor-<navn>.example.org`). Skjold Cloud lager tunnelen
  og peker den til motoren; `cloudflared` kjører inne i Kontor-containeren. Koblingen ligger i `/data`
  (`skjold-cloud`, modus 600), så samme container får samme adresse igjen etter en oppdatering.
- **Motoren starter med riktig adresse:** `KONTOR_ADRESSE` blir adressen fra Skjold Cloud når den er tom. Første gang
  venter motoren høyst 45 sekunder på koblingen (`KONTOR_SKY_VENT`). Kommer adressen senere (f.eks. uten nett ved
  oppstart), starter containeren på nytt av seg selv.
- **Kontor stoler på Drive:** Drive-serverne på samme konto i Skjold Cloud (Skjold-adressen og de interne adressene)
  blir WOPI-verter og får vise redigeringen (`frame-ancestors`), i tillegg til `DRIVE_INTERN` og `DRIVE_ADRESSE`.
  Kontor sjekker hvert 5. minutt; er adressene endret, starter motoren på nytt når ingen dokumenter er åpne.
- **Drive finner Kontor:** Drive spør Skjold Cloud om Kontor på samme konto (`naboer?kind=skjold-kontor`), ellers
  standardadressen `https://kontor.<resten>` fra `https://drive.<resten>` (samme navn: `kontor.example.org`).
  Drive prøver så `http://skjold-kontor:9980` og Kontor sine interne adresser fra Skjold Cloud; svarer en, hentes
  `/hosting/discovery` der, og motoren henter filene på Drive sin interne adresse (`http://skjold-drive:8484`, eller
  Drive sin egen IP på nettet når containeren heter noe annet). Ingenting går ut på nettet og inn igjen.
  **Administrasjon → Skjold Kontor** viser hva som ble funnet; feltene der er bare overstyringer.

Hvorfor et lite skript og ikke Node eller Python: motorens image har ikke noe skall, Python eller Node, men har
`openssl`. `sky.sh` kjøres av busybox (som startfila) og bruker `openssl s_client` til HTTPS med sertifikatsjekk.
Imaget blir bare `cloudflared` større (offisielt image, fast versjon).

### Uten Skjold Cloud

1. Malen som over, men uten nøkkel. Fyll inn (under «Show more settings»):
   - **Adressen til Kontor:** `https://kontor.eksempel.no`.
   - **Adressen til Drive:** adressene du åpner Drive på, skilt med mellomrom, f.eks.
     `https://drive.eksempel.no http://192.168.1.20:8484`.
2. **Gi Kontor en adresse utenfra (Cloudflare Tunnel).** Motoren må nås fra nettleseren over HTTPS når Drive brukes
   over HTTPS. I Cloudflare: **Zero Trust → Networks → Tunnels →** tunnelen som går til Unraid → **Public Hostname →
   Add**: `kontor` · `eksempel.no` → **Service** `HTTP` · `skjold-kontor:9980`. (Tunnel-containeren må ligge på
   nettverket `skjold`, ellers bruk `<unraid-ip>:9980`.) WebSocket er på som standard i Cloudflare.
3. **Koble Drive til Kontor:** åpne Drive som administrator → **Administrasjon → Skjold Kontor** → adressen fra steg 2
   → **Lagre og test**. Prikken blir grønn. (Er Drive på `https://drive.eksempel.no`, prøver Drive
   `https://kontor.eksempel.no` selv.) Eller sett `KONTOR_URL=https://kontor.eksempel.no` på `skjold-drive`.

Bare på hjemmenettet, uten HTTPS: bruk `http://<unraid-ip>:9980` som adresse, og åpne Drive på
`http://<unraid-ip>:8484`. (En HTTPS-side kan ikke vise en HTTP-ramme, så bland ikke.)

### Docker Compose / Portainer

[`docker-compose.yml`](docker-compose.yml) i denne mappa. Samme variabler som over. Drive og Kontor må være på samme
Docker-nett (`skjold`).

## Innstillingene

**Skjold Kontor-containeren**

| Variabel | Standard | |
|---|---|---|
| `SKJOLD_CLOUD_KEY` | | Koblingsnøkkelen fra Skjold Cloud. Gir Skjold-adressen og Drive-adressene på kontoen av seg selv |
| `SKJOLD_CLOUD_URL` | | Adressen til Skjold Cloud, f.eks. `https://hjem.example.org`. Må settes sammen med `SKJOLD_CLOUD_KEY`; ingen adresse er innebygd. Uten den kjører Kontor uten Skjold Cloud |
| `KONTOR_DATA` | `/data` | Koblingen til Skjold Cloud. Legg et volum her |
| `KONTOR_SKY_VENT` | `45` | Sekunder motoren venter på Skjold Cloud ved første kobling |
| `SKJOLD_CLOUD_REMOTE` | | `av`: koble til uten Skjold-adresse (ingen tunnel) |
| `KONTOR_ADRESSE` | adressen fra Skjold Cloud | Adressen nettleserne bruker. `https://…` gir riktige adresser bak Cloudflare (SSL avsluttes der) |
| `DRIVE_ADRESSE` | | Adressen(e) Drive åpnes på. Bare de (og Drive-adressene på kontoen i Skjold Cloud) får vise redigeringen i en ramme (`frame-ancestors`), og de godtas som WOPI-vert |
| `DRIVE_INTERN` | `http://skjold-drive:8484` | Adressen motoren når Drive på. Godtas som WOPI-vert, i tillegg til `DRIVE_ADRESSE` og Drive-adressene i Skjold Cloud |
| `KONTOR_HJEMMEMODUS` | `true` | Ingen velkomst- og tilbakemeldingsvinduer; høyst 20 tilkoblinger og 10 åpne dokumenter. `false`: ingen grense, men vinduene kommer |
| `KONTOR_NETT` | `all` | `IPv4` hvis motoren stopper med «Failed to listen» (Docker uten IPv6) |
| `KONTOR_SPRAK` | `nb_NO nn_NO en_US en_GB sv_SE da_DK de_DE` | Språkene for stavekontroll, orddeling og synonymer. Motoren laster bare disse (standarden i motoren har ikke norsk) |
| `KONTOR_FORHANDSSTART` | `4` (motorens) | Hvor mange motorprosesser som står klare, så dokumenter åpnes raskere |
| `KONTOR_ADMIN_BRUKER`, `KONTOR_ADMIN_PASSORD` | | Motorens egen adminside, `/browser/dist/admin/admin.html` |
| `extra_params` | | Flere innstillinger rett til motoren (`--o:navn=verdi`) |

**Skjold Drive** (eller Administrasjon → Skjold Kontor)

| Variabel | | |
|---|---|---|
| `KONTOR_URL` | | Adressen til Kontor for nettleseren. Når den er satt, vinner den over innstillingen i Drive |
| `KONTOR_INTERN_URL` | funnet selv | Der Drive henter `/hosting/discovery`. Tom: `http://skjold-kontor:9980` eller Kontor sine interne adresser i Skjold Cloud hvis de svarer, ellers `KONTOR_URL` |
| `KONTOR_WOPI_URL` | funnet selv | Der motoren når Drive. Tom: `http://skjold-drive:8484` (eller Drive sin IP) når Kontor svarer internt, ellers Drive-adressen |
| `KONTOR_NOKKEL_MINUTTER` | `240` | Hvor lenge en tilgangsnøkkel varer (5–1440). Etterpå må siden lastes på nytt |
| `KONTOR_MINIATYRER` | `true` | Drive ber Kontor om første side av dokumentene som miniatyr (se under). `false`: Drive tegner en enkel side selv |

**Standardadressen** (som for Skriv og Notat): har Drive Skjold-adressen `https://drive.<resten>`, prøver Drive
`https://kontor.<resten>` når ingen adresse er satt. Svarer den ikke, er Kontor skjult. I Kontor-containeren er
`DRIVE_ADRESSE` tilsvarende `https://drive.<resten>` når `KONTOR_ADRESSE` er `https://kontor.<resten>`, og den
adressen godtas også som WOPI-vert i tillegg til `DRIVE_INTERN`. Med `kontor.example.org` som Skjold-adresse trenger
du altså ikke fylle inn noe annet enn `KONTOR_ADRESSE`.

Uten adresse er Kontor skjult i Drive (ingen menyvalg). Rekkefølgen for adressen: `KONTOR_URL`, innstillingen i Drive,
Skjold Cloud (Kontor på samme konto, `GET /api/cloud/servers/<id>/naboer?kind=skjold-kontor`), standardadressen.

### Miniatyrer i Drive

Drive viser første side av dokumentene i kortene (Hjem, rutenettet, Nylige, Delt med meg). Siden lages av Kontor:
Drive sender fila til `POST <KONTOR_INTERN_URL>/cool/convert-to/png` (eldre motorer: `/lool/convert-to/png`) i
bakgrunnen når den lagres, og lagrer svaret som en miniatyr.

- **Ingen oppsett trengs** når Drive og Kontor er på samme Docker-nett (Unraid-malen og Compose). Motoren godtar
  convert-to fra adressene i `net.post_allow`, og standarden der er de private nettene (`10.x`, `172.16–31.x`,
  `192.168.x`) og `127.0.0.1`. Går Drive gjennom Skjold-adressen (tunnelen i Kontor-containeren), kommer forespørselen
  fra containeren selv og godtas også.
- **Drive på en annen maskin med offentlig IP:** legg IP-en til Drive i `net.post_allow` (eget `coolwsd.xml`), ellers
  svarer motoren 403. Drive skriver da «motoren nektet convert-to (403)» i loggen, venter fem minutter og bruker
  reserven i mellomtiden.
- **Reserven** (Kontor svarer ikke, eller `KONTOR_MINIATYRER=false`): Drive leser teksten i ODF- og OOXML-filene, RTF og
  ren tekst og tegner en enkel side med de første linjene. Gamle binære Office-filer (`.doc .xls .ppt`) får bare ikonet.
- Convert-to bruker én motorprosess en kort stund per fil. Drive sender én fil av gangen i bakgrunnen.

## Temaet: hva vi kan og ikke kan endre

Temaet ligger i [`tema/`](tema/) og legges *etter* motorens egne filer i imaget ([`Dockerfile`](Dockerfile)). Drive
ber om det med `theme=skjold`, og sender lys eller mørk etter Drive sitt valg.

| Kan endres (gjort) | Kan ikke endres (eller ikke uten å bygge motoren selv) |
|---|---|
| Alle farger i rammen (CSS-variabler), lys og mørk. Siden, cellene og lysbildene er hvite også i mørk modus (motorens «snu bakgrunnen» er av som standard; brukeren kan slå den på i Vis) | Innholdet i dokumentflaten tegnes av LibreOffice |
| Aksentfargen: Skjold-gull i alle tre (motoren har grønn/blå/oransje) | Ikonene i båndet (motorens ikonsett; kan byttes ut, men det er mange hundre) |
| Fonten i grensesnittet: Sora, og IBM Plex Mono for celleadresser og tall | Forhåndsvisningene i stilgalleriet (bildene lages av LibreOffice i fast størrelse; lange navn kuttes) |
| Fontene *i* dokumentene: motorens egne (Carlito, Caladea, Liberation, DejaVu, Noto, Open Sans …) pluss Inter, IBM Plex Sans/Serif/Mono, Sora, Lato, Roboto, Montserrat, Merriweather, EB Garamond, Lora, Gelasio, Source Serif 4, Source Sans 3 og Noto Sans Mono (`Dockerfile`, låst med sha256). Erstatninger for vanlige fonter som ikke kan følge med (Aptos → Inter, Georgia → Gelasio, Calibri → Carlito …) står i [`motor/fonter.conf`](motor/fonter.conf) | |
| Standarden i LibreOffice ([`motor/skjold.xcd`](motor/skjold.xcd)): norsk bokmål som dokumentspråk, stavekontroll mens du skriver, Carlito i nye dokumenter | |
| Logoen i motoren, navnet «Skjold Kontor», «Velkommen til Skjold Kontor» i omvisningen | «Om»-vinduet viser fortsatt Collabora Online og LibreOffice (og at vi bygger på dem) |
| Båndet med faner, sidepanel av/på, linjal (`ui_defaults`) | Hjemmemodus-grensen (20/10) når velkomstvinduene skal være av |
| Tittellinja (`branding.js`): ‹ tilbake, «✓ Lagret 14:32», angre/gjør om, navnet i midten, kommentar, «Redigerer ⌄», Del, søk og ⋯. Fanene på egen rad, båndet som et avrundet panel, stilkort i mørk stil, statuslinja ren. Oppsettet er inspirert av vanlige kontorprogrammer, men utseendet og ikonene er Skjolds egne | |
| Lasteskjermen med Skjold-merket mens dokumentet åpnes (ren CSS, så ingenting blinker) | |

## Malene

«Ny → Dokument / Regneark / Presentasjon» lager en tom .docx, .xlsx eller .pptx. Malene er laget av motoren selv
(norsk bokmål som språk) og ligger i `drive/server/src/kontor/maler.ts`. Lag dem på nytt med
[`maler/lag-maler.sh`](maler/lag-maler.sh) mens motoren kjører.

**Malgalleriet** i startvinduet: Velkommen til Skjold Kontor, Notater, Kalender, CV og Søknadsbrev (Dokument), Budsjett,
Timeliste og Gjøremål (Regneark), Mørk, Lys og Prosjektstatus (Presentasjon). Kildene står i
[`maler/lag-galleri.mjs`](maler/lag-galleri.mjs) (HTML for dokumentene, flat ODS/ODP for de andre). Motoren gjør dem
om til ekte .docx/.xlsx/.pptx og lager et bilde av første side; resultatet er `drive/server/src/kontor/galleri.ts`.
`node kontor/maler/lag-galleri.mjs` mens motoren kjører.

**Norske maler** («Hjem og økonomi», øverst i «Ny fra mal»): Faktura (MVA 25/15/12 %, forfallsdato og KID) og
Husholdningsbudsjett (tolv måneder, kategorier, summer) som .ods, Møtereferat og Husleiekontrakt som .odt.
Husleiekontrakten er merket «MAL – IKKE JURIDISK RÅDGIVNING» øverst og i bunnteksten. De lages som ODF rett i Node
(`drive/server/src/kontor/norske-maler.ts` og `odf.ts`), uten motoren, så de kan endres i koden og testes uten Docker.
Formlene regnes ut når fila åpnes. Utseendet er Skjolds: Sora i titler, IBM Plex Sans og Mono, Skjold-gull, og lyse
gule felt der du fyller inn.

## Deling med e-post (Skjold Post)

Kontor gjør ikke e-post selv. Del-dialogen i Drive sender invitasjonen med Skjold Post (`POST /api/shares/email`,
se `drive/server/src/epost.ts`), med rollen **Kan se**, **Kan kommentere** eller **Kan redigere**. For filer Kontor
åpner, går lenken i e-posten rett til redigeringen:

- Mottaker uten konto: en egen delelenke + `/kontor` (f.eks. `https://drive.eksempel.no/s/<token>/kontor`). For en
  fil i en delt mappe: `…/s/<token>/kontor?path=/Referat.docx` (`kontorDeleLenke()` i `drive/server/src/kontor/index.ts`).
- Mottaker med konto på serveren: `https://drive.eksempel.no/kontor/<id>`.
- `GET /api/public/<token>/kontor` sier om Kontor er satt opp og hvilke filtyper den åpner.

## Utvikling

```bash
docker build -t skjold-kontor kontor/
docker network create skjold 2>/dev/null
docker run -d --name skjold-kontor --network skjold -p 9980:9980 \
  -e DRIVE_INTERN=http://172.17.0.1:8484 -e DRIVE_ADRESSE="http://127.0.0.1:8484" -e KONTOR_NETT=IPv4 skjold-kontor
# Drive (drive/server): KONTOR_URL=http://127.0.0.1:9980 KONTOR_WOPI_URL=http://172.17.0.1:8484 npm run dev
```

WOPI-delen og testene: `drive/server/src/kontor/` og `drive/server/test/kontor.test.ts`. Kontrakten:
[drive/docs/KONTRAKT.md](../drive/docs/KONTRAKT.md#skjold-kontor-v13).

## Lisenser

- Skjold Kontor-temaet, startfila og WOPI-koden i Drive: MIT (som resten av Skjold-programvaren).
- Collabora Online og LibreOffice: [MPL-2.0](https://www.mozilla.org/MPL/2.0/). Kildekoden:
  [github.com/CollaboraOnline/online](https://github.com/CollaboraOnline/online) og
  [libreoffice.org](https://www.libreoffice.org/about-us/source-code/).
- Ikonene i nettutgaven: [Fluent UI System Icons](https://github.com/microsoft/fluentui-system-icons), MIT (lisensteksten står i `tema/ikoner.js`).
- Fontene i temaet: Sora og IBM Plex Mono, [SIL Open Font License 1.1](https://openfontlicense.org).
- Fontene som legges inn i motoren (fra Google Fonts sitt repo): SIL Open Font License 1.1. Lisensfilene ligger i
  imaget i `/opt/collaboraoffice/share/fonts/truetype/skjold/lisenser/`.
- Logoen (`merke/`): Skjold Lab, CC BY-NC-SA 4.0 som annen Skjold-design.

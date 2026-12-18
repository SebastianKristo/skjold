# Skjold Lab – nettsiden

Statisk nettsted for **skjold-lab.com**, nettsiden til **Skjold Lab**. Skjold Lab er merkenavnet (den som lager), mens produktene fortsatt heter Skjold S1, Skjold Node, Skjold Touch, Skjold Røst og Skjold Stav. Bruk «Skjold Lab» i logoen (`SKJOLD` + `LAB` i `.logo-lab`), bunnteksten, `og:site_name` og sidetitlene (`… – Skjold Lab`). Det er bygget med ren HTML, CSS og JavaScript, uten byggesteg. Interesseskjemaet sendes til en Cloudflare Pages Function.

Designreferansen ligger i `skjold/design/nettside/` (`*.dc.html`) og i `skjold/design/README.md` (tokens og animasjoner).

## Innhold

| Sti | Side |
|---|---|
| `index.html` | Forside |
| `s1/`, `node/`, `touch/`, `rost/`, `core/` | Produktsidene (hero-zoom, sticky bildesekvens, kilder, integrasjoner, spesifikasjoner). `touch/` har også en 3D-modell med `<model-viewer>` |
| `spole/` | Skjold Spole, kassettspilleren fra `kabinett/kassett/` (NFC-kassetter, spoler som går rundt). `/kassett/` sender videre hit; `kassett/del/` er delesiden appen lenker til |
| `brage/` | Skjold Brage, smartenhetene (ESPHome mot Home Assistant, uten sky). Første enhet er Brage Vippe 5. Bildene er konseptbilder; enheten er en prototype |
| `sensor/`, `bryter/` | Skjold Sensor (romsensor, `kabinett/sensor/`) og Skjold Bryter (fem vippebrytere under pulten, `kabinett/bryter/`). Byggeprosjekter som ikke er bygget ennå; sidene sier det. Bildene er renders fra OpenSCAD |
| `stav/` | Skjold Stav, fjernkontrollen fra `kabinett/fjernkontroll/` (med Skjold Dokk). Et byggeprosjekt som ikke er bygget eller testet ennå; siden sier det |
| `apper/`, `apper/<id>/` | Apper og tjenester: oversikten over all programvaren og én side per produkt med interaktiv demo. Lages av `tools/lag_apper.py` |
| `last-ned/`, `installer/`, `maskinvare/` | Alle nedlastingene (Torget først for Android, TestFlight, Mac, Windows, Linux og Docker-imagene), installasjonen på serveren og maskinvaren. Lages av `tools/lag_apper.py` |
| `programvare/`, `sammenlign/`, `stotte/`, `om/` | Øvrige sider |
| `takk/`, `takk/feil/` | Svarsider for skjemaet uten JavaScript |
| `en/` | Engelske sider: `en/`, `en/s1/`, `en/node/`, `en/touch/`, `en/stav/`, `en/software/`, `en/compare/`, `en/support/`, `en/about/`, `en/thanks/`, `en/thanks/error/` |
| `404.html` | Feilside på norsk og engelsk (Cloudflare Pages bruker den automatisk) |
| `assets/skjold.css`, `assets/skjold.js` | Felles stil og oppførsel (reveal, zoom, bildesekvens, forsidens stolpeteppe og produktvelger, USB-demo, skjema) |
| `assets/img/` | Renders som PNG/JPEG og WebP (`<picture>`), `og.jpg` for deling |
| `assets/univers/` | Bakgrunnsfilmen på forsiden: `f-<hash>/0001.webp`–`0288.webp` (mappenavnet har en hash, så nettlesere henter nye rammer når filmen endres) (1920 × 1080, ca. 15 MB til sammen) i fire kapitler (fjorden, porten, stjernebildet, hjem), der de siste rammene står stille på skjenken. `k1.jpg` er bakgrunnen før rammene er lastet |
| `assets/img/*-studio.jpg` | Studiobilder av S1, Touch, Røst og Stav (1344 × 752), laget med bildegenerering ut fra renderne. De brukes i toppen av produktsidene og i produktvelgeren på forsiden (`img.studio`). Småtekst på produktene kan avvike fra tegningene; Node har derfor fortsatt den vanlige renderen |
| `assets/3d/skjold-touch.glb` | 3D-modellen av Touch (helsort, meter, Y opp), med skjermglass og skjermbildet fra renderen lagt inn som to flater |
| `assets/vendor/model-viewer-4.1.0/` | Google `<model-viewer>` 4.1.0 (BSD-3-Clause, med `LICENSE`), lagt inn lokalt så CSP-en kan beholde `script-src 'self'` |
| `functions/api/interesse.js` | Pages Function: `POST`/`GET /api/interesse` |
| `admin/`, `functions/api/admin/[[path]].js` | Visuell editor og API-et bak den (se «Redigere nettsiden») |
| `_headers`, `_redirects` | Sikkerhetshoder, caching og omdirigering fra de gamle `.dc.html`-navnene |
| `sitemap.xml`, `robots.txt` | |
| `favicon.ico`, `favicon.svg`, `favicon-32.png`, `apple-touch-icon.png`, `icon-192.png`, `icon-512.png`, `site.webmanifest` | Ikonet i nettleserfanen, på hjemskjermen og i søkeresultater. Alle er tegnet fra `favicon.svg` |

Nav og bunntekst står i hver side. Produktene ligger i nedtrekksmenyen «Produkter» (`.nav-gruppe`); uten JS og på smale skjermer vises de flatt i menyen. Endrer du menyen, må den endres i alle `index.html`-filene (også under `en/`) og i `404.html`.

**Språk:** norsk ligger på de vanlige adressene og engelsk under `/en/`. Hver side har `NO | EN` i menyen, som lenker til samme side på det andre språket, og har `hreflang` (`nb`, `en`, `x-default` = norsk) og `og:locale`. `sitemap.xml` lister begge språkene. Endrer du en tekst, endre den på begge språkene. Skjemaet på engelske sider sender `lang=en`, og da sender funksjonen besøkende uten JS til `/en/thanks/` eller `/en/thanks/error/`. Tekstene i `skjold.js` velges ut fra `<html lang>`.

**Design (november 2026):** siden er tegnet på nytt rundt logoen, fem stolper der den midterste er gull (`--gull`, `#d9a441`). Gullet er eneste aksentfarge, og små etiketter har en gullstolpe foran. Alt er skrevet for hånd i `skjold.css` og `skjold.js`, uten biblioteker, fordi CSP-en bare tillater skript fra siden selv.

Forsiden (`index.html`, `en/index.html`) har egne blokker med `f-` foran klassenavnet:

- `.univers` (`data-univers`): reisen gjennom Skjold Lab-universet ligger bak hele forsiden. Det er én film på 24 sekunder (fjorden med fem lysstolper, porten, hallen med S1, stjernebildet med de andre produktene, og hjem til stua), lagt ut som 288 WebP-bilder i `assets/univers/f/` og spilt av på et `<canvas>` i takt med rullingen. Bildene lastes grovt først (hvert 8.) og fylles inn etterpå. `.univers-kart` viser kapitlene langs høyre kant. Nøkkelbildene ligger i `assets/univers/k1.jpg` til `k5.jpg`; `k1` er bakgrunnen uten JS og med redusert bevegelse. Filmen er laget med bildegenerering og videogenerering ut fra produktbildene.
- `.studio.start`: interaktiv appvelger over den opprinnelige reisen.
- `.f-scene`: familiebildet vokser inn mens du ruller, og har punkter (`.f-punkt`, plassert med `--x` og `--y` i prosent) som lenker til produktsidene. Bytter du bilde, må punktene flyttes.
- `.f-band`: løpende bånd med kilder og integrasjoner.
- `.f-vis-ramme` (`data-vis`): produktvelgeren, bygget som faner (`role="tab"`) med piltaster. Den bytter selv hvert 6. sekund til noen velger. Uten JavaScript vises alle produktene under hverandre.
- `.f-bento`: fire grunner, med små demoer (grupper rommene, pakker på nettet).
- `.f-lenker`: lenkeliste til de øvrige sidene.

På alle sider: en gullstrek under menyen viser hvor langt du har lest, kort lyser der pekeren er (`--mx`, `--my`), knapper trekkes svakt mot pekeren, produktbildet i toppen av produktsidene vipper litt, og sidebytter tones med View Transitions der nettleseren støtter det. Inngang ved rulling er 0,9 s med 26 px og litt uskarphet, og den sticky bildesekvensen går over 400vh. Med `prefers-reduced-motion: reduce`, eller uten JavaScript, vises alt uten animasjon, og bildesekvensen blir vanlige blokker.

## Forhåndsvisning lokalt

Statisk (skjemaet svarer da med 404/501):

```sh
cd skjold/nettside
python3 -m http.server 8000
# http://localhost:8000
```

Med Pages Function og en lokal KV:

```sh
cd skjold/nettside
npx wrangler pages dev . --kv INTERESSE --binding ADMIN_NOKKEL=test
# http://localhost:8788  ·  liste: http://localhost:8788/api/interesse?nokkel=test
```

## Cloudflare Pages

Bruk Cloudflares Git-integrasjon. Det trengs ingen GitHub Actions-workflow.

1. dash.cloudflare.com → Workers & Pages → Create → Pages → **Connect to Git** → velg `SebastianKristo/skjold`.
2. Production branch: `main`. Framework preset: **None**. Build command: *(tom)*. Build output directory: `/`. **Root directory: `skjold/nettside`**.
   - Functions-mappen hentes fra rotmappen (`skjold/nettside/functions`).
   - Under Build watch paths kan du sette include-stien til `skjold/nettside/*`, så bygges siden bare når den er endret.
3. KV: Workers & Pages → KV → Create namespace `skjold-interesse`. Gå så til Pages-prosjektet → Settings → Bindings → Add → KV namespace. Variabelnavn: **`INTERESSE`**. Gjør dette for både Production og Preview.
4. Settings → Variables and Secrets:
   - `ADMIN_NOKKEL` (Secret) er en lang tilfeldig verdi du lager selv.
   - `VARSEL_WEBHOOK` er valgfri: en Discord-, Slack- eller Homey-webhook som får varsel ved nye meldinger.
5. Custom domains → Set up a domain → `skjold-lab.com`. Ligger sonen på Cloudflare, lages DNS-posten automatisk. Hvis ikke, pek domenet til `<prosjekt>.pages.dev`. Det gamle domenet `skjold.smarthjemexperten.no` bør sendes videre hit (Cloudflare → Rules → Redirect Rules), så gamle lenker og delte kassettlenker fortsatt virker.

Hver push til `main` publiserer en ny versjon.

### Se innmeldinger

- JSON: `https://skjold-lab.com/api/interesse?nokkel=<ADMIN_NOKKEL>`
- CSV: legg til `&format=csv`

Hver e-postadresse lagres som én nøkkel (`i:<epost>`). En ny innsending fra samme adresse overskriver den gamle.

### Vern i funksjonen

- Validering av navn og e-post, lengdegrenser og hvitlister for produkt og type
- Honningfelt `nettsted`: roboter får «ok», men ingenting lagres
- Maks 8 KB per forespørsel, og Origin må være samme domene
- Rate-limit: 5 innsendinger per IP per 10 min. Bare en hash av IP-en lagres, med TTL. KV er «eventually consistent», så dette er et grovt vern. Trengs mer, legg på en Cloudflare WAF rate limiting-regel for `/api/interesse`.
- Admin-nøkkelen sammenlignes i konstant tid. CSV-eksporten nøytraliserer formler.
- Uten JavaScript poster skjemaet vanlig og får `303` til `/takk/` eller `/takk/feil/` (`/en/thanks/` eller `/en/thanks/error/` når `lang=en`).

## Redigere nettsiden

Nettsiden kan redigeres i nettleseren på **https://skjold-lab.com/admin/** – også fra mobilen. Klikk på en tekst for å skrive i den (fet, kursiv og lenker), klikk på et bilde for å bytte det eller endre alt-teksten, og bruk den oransje blokkrammen til å flytte (↑ ↓), kopiere eller slette seksjoner, fliser, kilder, rader og produktkort. «Sideinfo» endrer tittel, beskrivelse og delingsbilde. «HTML»-fanen viser kildekoden for avanserte endringer, og «+ Ny side» lager en kopi av en eksisterende side. Angre/gjør om: Ctrl+Z / Ctrl+Shift+Z.

**«Lagre og publiser»** lagrer siden som en commit på `main` i GitHub. Da kjører `.github/workflows/nettside.yml`, og siden er oppdatert om ca. ett minutt. Opplastede bilder committes med en gang til `assets/img/opplastet/` (de vises i editoren med en gang, men på nettsiden først når siden er publisert). Editoren endrer bare det du faktisk har endret – resten av filen lagres tegn for tegn som før – så historikken i Git viser nøyaktig hva som ble endret.

### Oppsett (én gang)

1. **GitHub-token:** github.com → Settings → Developer settings → Personal access tokens → **Fine-grained tokens** → Generate new token.
   - Repository access: *Only select repositories* → `SebastianKristo/skjold`
   - Permissions → Repository permissions → **Contents: Read and write** (Metadata: Read følger med)
   - Sett en utløpsdato du husker, og lag et nytt token når det går ut.
2. **Cloudflare:** Workers & Pages → `skjold` → Settings → Variables and Secrets → Add (Production):
   - `GITHUB_TOKEN` (type *Secret*) = tokenet fra punkt 1
   - `ADMIN_NOKKEL` (Secret) finnes fra før – det er dette passordet du logger inn med
   - Valgfritt: `GITHUB_REPO` (standard `SebastianKristo/skjold`), `GITHUB_BRANCH` (standard `main`), `GIT_AUTHOR_NAME` / `GIT_AUTHOR_EMAIL` (valgfritt).
   - Publiser på nytt (eller vent til neste push) så funksjonen får de nye verdiene.
3. Åpne https://skjold-lab.com/admin/ og logg inn med `ADMIN_NOKKEL`.

### Hvordan det virker

| Fil | Rolle |
|---|---|
| `admin/index.html`, `admin/editor.js`, `admin/editor.css` | Editoren. Siden vises i en iframe (skript slått av), og bare endrede elementer skrives på nytt ved lagring. |
| `functions/api/admin/[[path]].js` | API: `GET pages`, `GET page?path=`, `POST page`, `POST upload`, `POST new`, `GET ping`. Leser og skriver via GitHub Contents API. |

- Innlogging: `Authorization: Bearer <ADMIN_NOKKEL>`, sammenlignet i konstant tid. Etter 10 feil forsøk fra samme IP på 15 min blokkeres IP-en (telles i KV `INTERESSE`, nøkkel `arl:<hash>`).
- Bare `.html`-filer under `skjold/nettside` kan endres (ikke `admin/` eller `functions/`, ingen `..`). Bilder: PNG, JPG, WebP, GIF eller AVIF, maks 5 MB, sjekket på filinnholdet (SVG er ikke tillatt).
- Har noen andre endret filen siden du åpnet den (f.eks. en commit fra PC-en), avvises lagringen med beskjed om å laste siden på nytt, i stedet for å overskrive.
- `/admin/` har `noindex` (meta og `X-Robots-Tag`), `Cache-Control: no-store`, er stengt i `robots.txt` og står ikke i `sitemap.xml`. Det er ingen lenke til den fra nettsiden.
- Nøkkelen lagres bare i fanen (sessionStorage), eller i nettleseren hvis du krysser av for «Husk meg».

## Bilder

Renders fra 3D-modellene ligger i `assets/img/` som `.png` og `.webp`. Når de skal byttes mot foto, legg inn begge formatene med samme navn, for eksempel:

```sh
python3 -c "from PIL import Image; Image.open('01-s1.png').save('01-s1.webp', quality=86, method=6)"
```

Nye bilder legges inn som WebP med JPEG som reserve, maks ca. 1800 px bredt. Originalene (store PNG-er) holdes utenfor nettsiden:

```sh
python3 -c "from PIL import Image; im=Image.open('original.png').convert('RGB'); im.thumbnail((1800,1800)); im.save('navn.webp', quality=82, method=6); im.save('navn.jpg', quality=82, optimize=True, progressive=True)"
```

| Filer | Brukes på |
|---|---|
| `*-studio.jpg` | Hero på produktsidene, forsidens produktvelger og sammenlign. 1344 × 752 (Stav 2048 × 1152) |
| `*-foto.jpg` (+ `.webp`) | Produktfoto i studio av hver vinkel: S1, Node, Touch, Røst, Stav, Spole og Hjul. 1600 × 900, klasse `foto` |
| `familie-studio` | Forsiden: hele familien på skjenken |
| `s1-skjerm-*`, `stav-skjerm-*`, `web`, `app` | Skjermbilder av grensesnittet |
| `01-s1` … `04-node` | Gamle renders, brukes fortsatt av designfilene og Homey-driverbildene, ikke av nettsiden |

Fotoene er laget fra 3D-renderne med bilde-til-bilde-generering (renderen som bilde 1, studiobildet av samme produkt som stilreferanse), så form, taster og skjerm følger modellen. De gamle `-fri.png` og `node-tft-*` er fjernet.

### Apper og tjenester

`apper/`, `apper/<id>/`, `last-ned/`, `installer/` og `maskinvare/` lages av `tools/lag_apper.py` (kjør fra `skjold/nettside`). Skriptet henter hode, meny og bunn fra `programvare/`, legger lenkene «Apper», «Last ned» og «Maskinvare» i menyen og snarveiene i bunnteksten på alle de norske sidene, setter inn seksjonen «Apper og tjenester» på forsiden og oppdaterer `sitemap.xml`. Endre tekstene i skriptet, ikke i HTML-filene, og kjør det på nytt. Oppdater også `?v=` (de første 8 tegnene av SHA-256) på `skjold.css` i alle sidene når stilen endres.

- Faktaene (plattformer, utgivelser, Docker-imagene og «bygger på») er hentet fra `README.md`, `docs/produkter/*.md`, `docs/android.md` og arbeidsflytene. «Bygger på» står bare der `CLAUDE.md` sier det.
- Ikonene i `assets/img/apper/ikon/` er de samme som i README-en (`docs/produkter/img/<id>-ikon.png`, laget av `docs/produkter/logo/lag-ikoner.mjs`). Bytt dem når logoene endres.
- Skjermbildene i `assets/img/apper/` er hentet fra `bilder/app/skjermbilder/` og `glimt/skjermbilder/` (testdata). Bannerne (`banner-*.webp`) er illustrasjonene fra `docs/produkter/img/`, og er merket «Illustrasjon». Skjermbildene av Skriv, Notat, Stack og Backup ligger fortsatt i `assets/img/sw/` (Backup er fra da den het Hytte Backup).
- Sidene finnes bare på norsk. `EN` i menyen går til den engelske forsiden. `/software/` sender videre til `/apper/`. `en/self-hosted/` står som før.

### Video

`assets/video/` har korte produktklipp (`s1`, `node`, `touch`, `rost`, `stav`, `familie`, 12 s, spilt frem og tilbake så de går i loop) med første bilde som plakat (`.jpg`), og reklamefilmen (`film-no.mp4` med musikk, `film-en.mp4` med engelsk stemme). Klippene er hero på produktsidene (klasse `hero-video`) og i produktvelgeren på forsiden; filmen ligger i seksjonen «Filmen». Videoene spilles bare når de er synlige, og står stille ved `prefers-reduced-motion`.

### 3D-modellen på Touch

3D-seksjonen er tatt ut av `touch/` og `en/touch/` fordi `skjold-touch.glb` viser den gamle utformingen (stofftrukket base). Fila og model-viewer ligger fortsatt her, så seksjonen kan settes inn igjen når det finnes en GLB av den nye Touch. Slik var den koblet opp:

`touch/` og `en/touch/` laster `/assets/vendor/model-viewer-4.1.0/model-viewer.min.js` som `type="module"`, og `<model-viewer>` henter `/assets/3d/skjold-touch.glb`. Biblioteket er lagt inn lokalt (som Redoc og PDF.js), så `script-src` kan fortsatt være `'self'`. CSP-en i `_headers` har to tillegg for det: `'wasm-unsafe-eval'` i `script-src` (model-viewer setter opp en WebAssembly-dekoder) og `blob:` i `img-src` og `connect-src` (teksturen i GLB-fila, skjermbildet, lastes som en blob-URL). Bytt versjon ved å legge en ny mappe ved siden av og endre stien i de to sidene.

### Apputstillingen

Kjør `python3 tools/lag_apper.py` med Pillow etter endringer i produktene.
Det bygger begge forsidene, katalogen og produktsidene. Ekstra produkter,
knapper og forsiden ligger i `tools/utstilling.py`. Legg inn en offentlig
App Store-lenke i `APP_STORE` først når den er verifisert. Inntil da får
Apple-brukere veiledning om betatilgang og en lenke til TestFlight.
Android-knappen henter Torget. De øvrige nedlastingene står under «Alle valg».

`assets/studio.js` lager lokale demoer med eksempeldata. Musikk bruker Web Audio
etter et trykk på spill. Animasjonene i `assets/studio.css` og lerretet
følger systemvalget for redusert bevegelse. Kjør `python3 tools/sjekk_studio.py`
med Playwright og Chrome for å teste produktvelger, søk og demoer.

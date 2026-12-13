# Skjold Dokument, Regneark og Presentasjon – appene

Tre egne apper for iPhone, iPad og Android fra samme kode (Expo og React Native, TypeScript, expo-router), som tre
egne apper i App Store og Google Play. Samme Expo-SDK som Skjold Drive-appen (`drive/app`). Den samme koden kan
eksporteres til web, men web-utgaven av Kontor er `/kontor` i Drive-web. Apple-team `23A28PYU2U`. Lisens MIT.

| `KONTOR_APP` | Navn | Bundle-ID | Skjema | Filtyper |
|---|---|---|---|---|
| `dokument` | **Skjold Dokument** | `no.kristo.skjold.dokument` | `skjolddokument` | .docx .odt .doc .rtf .txt |
| `regneark` | **Skjold Regneark** | `no.kristo.skjold.regneark` | `skjoldregneark` | .xlsx .ods .xls .csv |
| `presentasjon` | **Skjold Presentasjon** | `no.kristo.skjold.presentasjon` | `skjoldpresentasjon` | .pptx .odp .ppt |
| `kontor` (standard) | Skjold Kontor (alle tre) | `no.kristo.skjold.kontor` | `skjoldkontor` | alle over |

Hver app har sitt eget navn, ikon (logoene i `kontor/merke/skjold-<app>-ikon.svg`, `assets/<app>/`), sine
dokumenttyper på iOS og intent-filtre på Android, sin egen adresse tilbake fra «Logg inn med Skjold»
(`skjolddokument://auth` …) og en Hjem-skjerm med bare sine egne maler og filer. Alt står i `src/logikk/variant.ts`;
`app.config.ts` velger ut fra `KONTOR_APP`, og appen leser valget med expo-constants (`src/variant.ts`).

**Hvorfor den samlede Skjold Kontor er med fortsatt:** den er standard når `KONTOR_APP` mangler, så `npx expo start`,
web-eksporten og bygg som finnes fra før, virker som før, og de som har den fra TestFlight, mister den ikke. Den
bygges ikke lenger av seg selv i arbeidsflyten (bare når du krysser av for den). Når de tre er ute, kan den fjernes:
slett `kontor` i `VARIANTER` og bytt standarden til `dokument`.

**Appen trenger nett.** Redigeringen skjer i Skjold Kontor (motoren, Collabora Online/LibreOffice) på serveren. Appen
snakker bare med **Skjold Drive**: filene, malene og engangslenkene. Å redigere uten nett (LibreOffice inne i appen) er
ikke med.

**Lagring, som i Word** (Dokument, Regneark og Presentasjon, iPhone, iPad og Android):

- **«Lagre i Skjold Drive»** er en bryter øverst i «…». **På** (standard): endringene lagres fortløpende i Drive, som
  før. **Av:** endringene lagres bare når du trykker **Lagre** («…» eller merket øverst til venstre). Merket viser
  **«Ikke lagret»** eller **«Lagret»**, og lukker du med endringer, spør appen om du vil lagre. Valget huskes i Drive
  for deg og hver fil (`GET/PUT /api/kontor/lagring/:id`). Motoren lagrer fortsatt av seg selv (det kan den ikke slås
  av for), men Drive legger ikke disse lagringene i filen når bryteren er av (`drive/server/src/kontor/lagring.ts`).
  Nettleseren i Drive har ikke bryteren og lagrer alltid fortløpende.
- **«Lagre en kopi på enheten»** («…», i samme format som filen) og **Eksporter** (Word/Excel/PowerPoint, OpenDocument,
  PDF …): iPhone og iPad får delingsarket med «Arkiver i Filer» (iCloud Drive, På min iPhone, en mappe). Android får
  mappevelgeren (Storage Access Framework: også Google Disk og minnekort). Web laster ned filen.
- **Ny fil:** «Lagres i» **Skjold Drive** eller **Bare på denne enheten** (Ny-fanen og «+» i Åpne; valget huskes).
  «Bare på denne enheten» er en midlertidig fil på serveren (`/Skjold Kontor/Midlertidig`) mens du redigerer. Når du
  lukker, velger du «Lagre på enheten» (filen slettes på serveren først når den er lagret), «Behold i Skjold Drive»
  (flyttes til «Skjold Kontor») eller «Slett uten å lagre». Glemmes den, slettes den på serveren etter sju dager.
- **Filer fra telefonen** («Åpne i …» fra Filer og andre apper, eller «Åpne en fil fra telefonen» i Meg): legg den i
  Drive, eller velg «Bare på denne enheten» for å redigere den og lagre den tilbake på telefonen etterpå. iOS gir appen
  en kopi, så originalen erstattes ikke av seg selv; du lagrer en ny versjon der du vil.
- **Ærlig om begrensningen:** motoren (Collabora Online/LibreOffice) trenger serveren for å redigere. Også «Bare på
  denne enheten» redigeres på serveren. Uten nett kan du ikke redigere, og ren frakoblet redigering blir det ikke.
  Appen sier det i Meg og når du åpner en fil fra telefonen. Eldre Drive-servere uten lagringsvalgene: bryteren og
  «Bare på denne enheten» vises ikke, og alt lagres fortløpende som før.

## Kom i gang

```bash
cd kontor/app
npm ci
KONTOR_APP=dokument npx expo start      # i for iPhone-simulator, a for Android, w for web
npm test                  # vitest: filtyper, MIME, «Ny»-malene, filer fra andre apper, de fire appene
npx tsc --noEmit
KONTOR_APP=regneark npx expo config --type public   # se navn, bundle-ID og dokumenttyper for en app
npx expo export -p web --output-dir dist
npm run icons             # ikonene til Dokument, Regneark og Presentasjon fra kontor/merke/ («npm run icons -- dokument» for én)
node ../merke/lag-merke.mjs   # Skjold Kontor (assets/, også merke.png i appen; trenger Playwright)
```

Uten `KONTOR_APP` brukes appen i `.kontor-app` (skrevet av `scripts/xcode.sh`, ikke i git), ellers Skjold Kontor.

Logg inn med adressen til Skjold Drive (f.eks. `drive.eksempel.no` eller `192.168.1.20:8484`). Drive må ha Skjold
Kontor satt opp (Administrasjon → Skjold Kontor), ellers sier appen fra.

## Bygg i Xcode (iPhone og iPad)

Én app om gangen: Expo lager alltid iOS-prosjektet i `ios/`, så skriptet lager det på nytt for appen du velger. Det
er trygt: alt i `ios/` kommer fra `app.config.ts` og koden.

1. **Én gang på Macen:** Xcode fra App Store (åpne det én gang og godta lisensen), Node 22
   (`brew install node@22`) og CocoaPods (`brew install cocoapods`).
2. **Lag prosjektet og åpne Xcode:**
   ```bash
   cd kontor/app
   ./scripts/xcode.sh dokument        # Skjold Dokument   → ios/SkjoldDokument.xcworkspace
   ./scripts/xcode.sh regneark        # Skjold Regneark   → ios/SkjoldRegneark.xcworkspace
   ./scripts/xcode.sh presentasjon    # Skjold Presentasjon → ios/SkjoldPresentasjon.xcworkspace
   ```
   Skriptet sjekker Node, Xcode og CocoaPods, kjører `npm ci`, `expo prebuild -p ios --clean` for appen og
   `pod install`, og åpner arbeidsområdet i Xcode. Teamet er `23A28PYU2U`; et annet team:
   `APPLE_TEAM_ID=ABCDE12345 ./scripts/xcode.sh dokument`.
3. **Signering (første gang):** velg prosjektet (f.eks. «SkjoldDokument») til venstre og målet med samme navn →
   **Signing & Capabilities** → «Automatically manage signing» på, Team «Skjold Lab». Xcode lager profilen selv.
   Bygger du med en annen Apple-konto, velger du ditt team og endrer bundle-ID-en til noe eget.
4. **Kjør:** velg iPhonen (koblet til med kabel, eller samme nett) eller en simulator øverst, og trykk ▶.
5. **Last opp til TestFlight:**
   1. Appen må finnes i App Store Connect (se under).
   2. Målet → **General** → **Build**: et nytt, høyere byggnummer for hver opplasting (versjonen står i `app.config.ts`).
   3. Velg **Any iOS Device (arm64)** øverst, og **Product → Archive**.
   4. **Organizer** åpnes: velg arkivet → **Distribute App** → **App Store Connect** → **Upload** (standardvalgene).
   5. Etter noen minutter ligger bygget i App Store Connect → appen → **TestFlight**. Legg til testere der.
6. Neste app: kjør skriptet med et annet navn (`./scripts/xcode.sh regneark`) og gjør trinn 3–5 på nytt.

## Appene i App Store Connect

Lag tre apper (My Apps → **+** → **New App**), plattform iOS, primærspråk Norsk (bokmål), SKU f.eks. `skjold-dokument`.
Bundle-ID-ene må registreres først (Certificates, Identifiers & Profiles → Identifiers → **+** → App IDs), eller
velges fra lista om Xcode alt har laget dem:

| Navn | Bundle-ID | Tekstene |
|---|---|---|
| Skjold Dokument | `no.kristo.skjold.dokument` | [`store/dokument.md`](store/dokument.md) |
| Skjold Regneark | `no.kristo.skjold.regneark` | [`store/regneark.md`](store/regneark.md) |
| Skjold Presentasjon | `no.kristo.skjold.presentasjon` | [`store/presentasjon.md`](store/presentasjon.md) |

Navnene må være ledige i App Store; er ett tatt, bruk f.eks. «Skjold Dokument – Drive» som navn i butikken (navnet
under ikonet er fortsatt «Skjold Dokument»). Den samlede Skjold Kontor (`no.kristo.skjold.kontor`,
[`store/app-store.md`](store/app-store.md)) trengs ikke.

## Hva appene kan

Skjold Dokument, Regneark og Presentasjon viser bare sitt eget program: ett «Ny»-kort, bare sine maler, og bare sine
filer i Nylig, Delt med meg og Drive. Skjold Kontor viser alle tre.

Fanene er **Hjem**, **Ny**, **Åpne** og **Søk** i én bunnmeny med Skjolds egne ikoner, lik på iPhone, Android og web.
iPad og brede skjermer har sitt eget oppsett med sidestolpe (se **iPad** under). Oppsettet ligner skriveprogrammene på iPhone (stor tittel, glass), men
ikonene, fargene, malene og ordene er Skjolds egne. iPhone skal se ut som web-utgaven av appen; den eneste forskjellen
er at glasset er ekte Liquid Glass på iOS 26.

- **Hjem:** stor tittel med profilbildet til venstre (kontoen), en segmentert glassvelger **Nylige / Favoritter / Delt**
  og lista under (eller som sider). Nylige: `GET /api/kontor/nylige` (det du sist åpnet i Kontor, også delte filer, og
  så dine sist endrede Kontor-filer). Favoritter: filene du har stjernemerket i Drive (`GET /api/starred`). Delt:
  `GET /api/shared-with-me`.
- **iPad (og brede vinduer, fra 700 pt; 600 dp på Android):** `BredSkall` i `src/bred.tsx` og Hjem i `src/hjemBred.tsx`.
  - **Sidestolpe** til venstre (300 pt), som kan skjules med den runde knappen øverst. Øverst kontoen (initialer, navn,
    e-post og en pil som åpner kontoen, der du bytter konto eller server). Så **Søk**, **Hjem**, **Nytt** og **Åpne**; den
    valgte er en fylt kapsel i gull. Nederst **Skjold-apper** (de andre Kontor-appene og Skjold Drive i nettleseren),
    **Hjelp og tilbakemelding** og **Innstillinger** (kontoen). Valget huskes. Står det på automatisk, er stolpen skjult
    under 1000 pt (iPad på høykant, delt visning).
  - **Toppfeltet** på Hjem: stor tittel, glassvelgeren **Nylige / Favoritter / Delt** i midten og en rund varselknapp
    som åpner **Aktivitetsfeed** (tom foreløpig: Drive har ingen strøm av hendelser til appen ennå). Når stolpen er
    skjult, ligger fanene i en kapsel [sidestolpe | Hjem | Nytt | Åpne | søk] over velgeren, og profilbildet står ved
    tittelen. De andre fanene får kapselen øverst.
  - **Nylige:** «Anbefalt» (tre kort: «Du redigerte» når filen ble endret mens du hadde den åpen, ellers «Du åpnet
    nylig»; «…» har Åpne og Lagre en kopi på enheten), så store kort i to kolonner med hvem og når, miniatyren fra Drive
    og plasseringen («Skjold Drive · Dokumenter»). Sortering: nyeste først eller navn.
  - **Favoritter** og **Delt med meg:** overskrift, sortering og en tom tilstand med stort ikon.
  - **Utløpt økt:** i stedet for å logge deg ut med en gang viser iPad et banner nederst («Logg på …-kontoen.» og
    «Logg på»). Telefonen logger deg ut som før.
  - Liquid Glass på iOS 26 (sidestolpen, kapslene, knappene og arkene), materialet ellers. iPhone er som før.
- **Ny:** stor tittel, kategoripiller (Alle, Anbefalt og kategoriene til appen: Dokument Brev, Rapporter, CV,
  Planlegging; Regneark Budsjett, Lister, Planlegging; Presentasjon Rapport, Pitch, Undervisning, Temaer) og en rad
  per kategori med «Se alle».
  Første kort er et tomt dokument med +. Et trykk lager filen i Min Drive (`POST /api/kontor/ny`) og åpner den.
  Malene er Skjolds egne fra Drive (`GET /api/kontor/maler`); kategoriene settes i appen ut fra navnet
  (`src/logikk/maler.ts`, `kategorier`). Tomme kategorier vises ikke. Skjold Kontor (alle tre) får én rad per program.
- **Åpne:** mappene og bare Kontor-filene i dem. **+** lager nytt i mappa du står i (velg mal og navn).
- **Søk:** søkefelt i glass med X, og treffene som et rutenett med miniatyr, navn, dato og størrelse (`GET /api/search`).
  Uten søkeord: det du sist åpnet.
- **Meg** (profilbildet): kontoen, «Åpne en fil fra telefonen» (filvelgeren, også iCloud og Google Disk) og logg ut.
- **Redigering i Skjold Dokument** (`app/rediger.tsx`, `src/redigering/`): motorens egne linjer og menyer er skjult
  (`html.skjold-app` i `kontor/tema/skjold.css`), og arket er hvitt i hele bredden. Over arket: en rund glassknapp med
  hake (Ferdig: lukker tastaturet, eller lagrer og lukker) og én glasskapsel med **Angre, Tekst, Sett inn, Søk, Del og
  «…»**. Over tastaturet flyter formatlinja i glass: **+ (Sett inn), ¶ (Tekst), F, K, U, S, tekstfarge og skjul
  tastaturet** (diktering har tastaturet selv). **Tekst** og **Sett inn** er ark nederst (glass, tittel i midten, rund
  X): avsnittsstil, skrift, F/K/U/S, størrelse med − og +, justering og lister; tab, linjeskift, sideskift, seksjon,
  dato og tid, sidetall, bokmerke, bilde, tabell, lenke, fotnote og kommentar. **Søk** gjør toppfeltet til et søkefelt
  med forrige/neste (`.uno:ExecuteSearch`). «…» er en flytende glassmeny (dokumentvalg, eksport, utskrift,
  skjermvisning, tekststørrelse, kommentarer, ordtelling). Alt sendes som UNO-kommandoer (`src/logikk/redigering.ts`,
  `src/logikk/bro.ts`); tab og eksport går gjennom Skjold-broen i `kontor/tema/branding.js`.
- **Redigering i Skjold Regneark** (samme oppsett, tilpasset regneark): hake og glasskapsel med **Angre, Celle og
  format, Sett inn, Søk, Del og «…»**. Over tastaturet: **innholdsfeltet** (cellen, f.eks. B2, og innholdet eller
  formelen; ↵ skriver det inn med `.uno:EnterString`) og formatlinja **F, K, U, tallformat, justering, fyllfarge,
  tekstfarge, Σ og skjul tastaturet**. Arkene: **Format** med fanene Tekst (skrift, størrelse, F/K/U/S, tekstfarge,
  vannrett og loddrett justering), Celle (fyllfarge, kantlinjer, bryt tekst, slå sammen celler, sorter og filtrer) og
  Tall (tall, valuta, prosent, dato, klokkeslett, desimaler, tusenskille); **Sett inn** (rad over/under, kolonne
  venstre/høyre, slett rad/kolonne, funksjon: SUM, GJENNOMSNITT, ANTALL, MIN og MAKS med motorens autosum og HVIS i
  funksjonsveiviseren, diagram, bilde, kommentar, lenke, dato og klokkeslett); **Ark** fra «…» (arkene i regnearket,
  nytt ark, gi nytt navn, dupliser og slett). Kommentarer, frys, rutenett og autofilter ligger i «…».
- **Redigering i Skjold Presentasjon:** hake og glasskapsel med **Angre, Format, Sett inn, Spill av, Del og «…»**.
  **Lysbildestripa** nederst (til venstre på iPad og brede skjermer) viser miniatyrene, med **+** (nytt lysbilde) og
  **«…»** (dupliser, slett, flytt én fram/bak, oppsett). Et trykk går til lysbildet. Arkene: **Format** med fanene
  Tekst (skrift, størrelse, F/K/U/S, tekstfarge, justering og lister), Form (fyll, linje, legg fremst/bakerst) og
  Lysbilde (oppsett, bakgrunn, overgang, animasjon, størrelse); **Sett inn** (nytt lysbilde med oppsett, dupliser,
  tekstboks, bilde, rektangel, sirkel, pil, linje, tabell, diagram, lenke, kommentar). Formatlinja over tastaturet når
  du skriver i en tekstboks: + (Sett inn), Format, F, K, U, justering, liste, tekstfarge og skjul tastaturet.
- **Broen for Regneark og Presentasjon** (`kontor/tema/branding.js`): `Skjold_Deler` (antallet ark eller lysbilder,
  hvilket som vises, navnene), `Skjold_Miniatyr` (motorens egne forhåndsvisninger som data-adresser, bare når appen
  ber om stripa med `stripe`; da skjules motorens egen lysbildeliste med klassen `skjold-app-stripe`), `Skjold_Celle`
  (cellen og formelen) og `side` (nytt, dupliser, gå til). En eldre motor uten dette: stripa har bare + og «…», motorens
  egen liste står, og innholdsfeltet er tomt (men skriver likevel inn).
- **iPhone-oppsettet i Regneark og Presentasjon** (smale skjermer; iPad og Dokument har oppsettet over), som
  kontorpakkene på iOS 26, med Skjolds ikoner, farger og ord (`ToppfeltTelefon`, `Bunnkapsel`, `Formellinje`,
  `LysbildepanelTelefon` og `FilArk` i `src/redigering/`; knappene i `toppKnapperTelefon`, `bunnKnapper` og
  `filHandlinger` i `src/logikk/redigering.ts`):
  - **Presentasjon:** rund ✓ og glasskapselen **Angre, Format, Fremvis, Søk, Del og «…»** øverst, mørk, gradert
    bakgrunn rundt lysbildet, raden **«Lysbilde 1 av 3»** med **Notater** (`.uno:NotesMode`) og **Kommentarer**, den
    svarte miniatyrstripa (gullramme rundt det valgte, nummer under, + til høyre; langt trykk: dupliser, slett, flytt) og
    den flytende kapselen **Nytt lysbilde, Oppsett, Bilde, Kamera, Ny kommentar, Tekstboks, Tabell, Figur og Sett inn**.
    Kamera er dempet (motoren kan ikke åpne kameraet; Bilde kan).
  - **Regneark:** rund ‹, filnavnet med ⌄ og kapselen **Del og «…»** øverst; **formellinja** (fx, «Skriv tekst eller
    formel her» og ⌃ for et høyere felt) og kapselen **Ark1 | Søk | Filter | Fyllfarge | «…»** nederst. «…» er
    Verktøy (Angre, Gjør om, Celle og format, Sett inn, rader og kolonner, tallformat, Ark, kommentarer, frys og
    rutenett). Trykk på Ark1 viser arkfanene (det valgte lyst med gull tekst, + for nytt ark, langt trykk for nytt navn,
    dupliser og slett). Formellinja og fanene krever broen versjon 3 (`linjer`, klassen `skjold-app-linjer` skjuler
    motorens egne); med en eldre motor står motorens formellinje og faner, og innholdsfeltet over tastaturet brukes.
  - **Fil-arket** (⌄ eller «…»): Skjold-ikonet, navnet og filendelsen med blyant (nytt navn gjennom Drive), plasseringen,
    **Autolagre** og **Tilgjengelig frakoblet** (dempet), og **Filhandlinger**: Lagre en kopi (i samme mappe i Drive),
    Send en kopi (filens format eller PDF), Eksporter, Skriv ut, Gi nytt navn, Versjonshistorikk (dempet: se Drive) og
    Egenskaper (`.uno:SetDocumentProperties`). «Visning og flere valg» åpner den gamle «…»-menyen.
- **Redigering:** appen ber Drive om en engangslenke (`POST /api/kontor/lenke`, 2 minutter, bare én gang) og åpner
  Drive sin Kontor-side i appen selv (`app/rediger.tsx`, react-native-webview), ikke i nettleseren. Motoren har egne
  visninger for telefon og nettbrett. ‹ i Kontor lagrer og lukker skjermen; på Android gjør tilbakeknappen det samme.
  Appens token sendes aldri i adressen. Nytt innebygd modul: appen må bygges på nytt (Xcode / ny APK).
- **Redigeringsvisningen** har appens egne kontroller rundt dokumentet, i samme oppsett som skriveprogrammene på
  iPhone og iPad, men med Skjolds ikoner og farger (Liquid Glass på iOS 26, material ellers):
  - Toppfeltet: «Ferdig» (gull, lukker tastaturet; lagrer og lukker når du ikke skriver) og én glasskapsel (se over).
  - «…»: miniatyr, navn, type og størrelse, Del (lenken i Drive), Dokumentvalg ›, Eksporter › (PDF og formatene til
    programmet), Skriv ut, Skjermvisning (dokument), Tekststørrelse, og valg for programmet (Dokument: Kommentarer,
    Finn, Ordtelling, Spor endringer; Regneark: Ark, Kommentarer, Finn, Frys, Rutenett, Autofilter; Presentasjon:
    Lysbilde, Kommentarer, Spill av fra dette lysbildet, notater, Finn).
  - Formatlinja over tastaturet: se over. Korte beskjeder øverst til høyre («Skjermvisning er på.»).
  - Hva hver variant får og hvilke UNO-kommandoer knappene sender: `src/logikk/redigering.ts` (testet). Meldingene går
    gjennom en bro i Drive-siden (`src/logikk/bro.ts`) og Skjold-broen i motoren (`kontor/tema/branding.js`,
    `Skjold_App`), som også skjuler motorens egne linjer i appen (`skjold.css`, `html.skjold-app`). En motor uten
    broen (eldre Kontor-image) får bare valgene som virker med motorens vanlige API.
- **«Åpne i Skjold Dokument» (osv.) fra andre apper**, bare for appens egne filtyper:
  - iOS: `CFBundleDocumentTypes` med systemets typer (Word, Excel, PowerPoint, OpenDocument, RTF, CSV, ren tekst), rolle
    *Editor*, rang *Alternate*. Appen står i «Åpne i …» og i delingsarket i Filer og Mail.
    `LSSupportsOpeningDocumentsInPlace` er **av** med vilje: iOS gir appen en kopi, som lastes opp til Drive. Å redigere
    originalen der den ligger, ville krevd at motoren kunne skrive tilbake til telefonen.
  - Android: intent-filter for `VIEW` med MIME-typene (content:// og file://), altså «Åpne med Skjold Dokument» (osv.) fra
    filbehandlere, Gmail og nettlesere.
  - Filen kommer til `app/+native-intent.tsx`, som sender den til `/mottatt`. Der lastes den opp til mappa
    **«Skjold Kontor»** i Drive (eller en mappe du velger) med `PUT /api/kontor/last-opp`, og åpnes.
  - Er du logget ut, venter filen til du har logget inn.
  - **Ikke med:** «Del» (`ACTION_SEND`) på Android. React Native får ikke filen fra en del-handling uten en egen
    innebygd modul (f.eks. `expo-share-intent`). «Åpne med» virker.
- **Åpne fra Skjold Drive-appen:** `skjolddokument://fil?id=<fil-id>&server=<Drive-adressen>&navn=<filnavn>` (og
  `skjoldregneark://`, `skjoldpresentasjon://`, `skjoldkontor://`) åpner filen rett i redigeringen (`app/fil.tsx`,
  `src/logikk/dyplenke.ts`). Logget ut: filen venter mens du logger inn på serveren i lenken. Logget inn på en annen
  server: du kan logge inn på serveren til filen eller prøve likevel. Drive-appen lager lenken når appen er installert.
- **Liquid Glass:** fanelinja er vår egen på alle plattformer (`Skall` i `src/komponenter.tsx`), ikke systemets
  (`NativeTabs` ga SF Symbols, systemets skrift og en egen søkeknapp, så iPhone så annerledes ut). På iOS 26 er
  bunnmenyen, knappene, kapslene, menyene og arkene ekte Liquid Glass (`GlassView`) når `isLiquidGlassAvailable()`,
  med samme form og plass; eldre iOS og web får materialet (en mørk, nesten tett flate med tynn kant), Android en hevet
  flate.
- **Innlogging** som i Drive-appen: adressen til Drive, så **«Logg inn med Skjold»** (PKCE, `skjolddokument://auth`,
  `skjoldregneark://auth`, `skjoldpresentasjon://auth` eller `skjoldkontor://auth`, `POST /api/auth/skjold/app`) eller
  brukernavn og passord. Tokenet i Keychain/Keystore, for hver app. Drive godtar alle fire som app-adresser hos Skjold
  (`OIDC_APP_REDIRECT_URIS`, se `drive/server/src/config.ts`). En Drive som var koblet til Skjold Cloud før, sender
  de nye adressene neste gang den oppdaterer seg der.

## Felles kode med Drive-appen

Den rene Drive-klienten (`drive/app/src/core`: klienten, stier, typer, PKCE) importeres **direkte** fra Drive-appen
(`src/drive.ts`), ikke kopiert. Den er ren TypeScript uten npm-pakker, så det er trygt:

- Metro får se mappa (`metro.config.js`, `watchFolders`).
- TypeScript sjekker den med denne appens `tsconfig.json`.
- Vitest oversetter den med TypeScript selv (`vitest.config.mjs`), fordi tsconfig-en i `drive/app` arver fra en pakke
  som bare finnes når Drive-appen er installert.
- Arbeidsflyten bygger også når `drive/app/src/core` endres.

Det som bruker React Native og har Kontor sine egne verdier (lagringen, innloggingen med `skjoldkontor://auth`,
nøklene `kontor.*`), ligger i denne appen. `src/storage.ts` og `src/skjoldLogin.ts` er kopier fra Drive-appen med en
merknad øverst.

## Mappene

| | |
|---|---|
| `app/` | Skjermene: `velkommen`, `login`, `(faner)/index` (Hjem), `(faner)/maler` (Ny), `(faner)/drive` (Åpne), `(faner)/sok` (Søk), `meg`, `ny` (mal og navn i en mappe), `rediger`, `mottatt`, `+native-intent` |
| `src/redigering/` | Redigeringen: `Toppfelt` (hake, kapselen og søkefeltet), `Formatlinje`, `Ark` (arkene nederst; delene i `arkdeler`, innholdet for Regneark i `ArkRegneark` og for Presentasjon i `ArkPresentasjon`), `Innholdsfelt` (Regneark), `Lysbildestripe` (Presentasjon), `Meny` («…»), iPhone: `ToppfeltTelefon`, `Bunnkapsel`, `Formellinje`, `LysbildepanelTelefon` og `FilArk`, `Beskjed`, `glass` (Liquid Glass med materialer som reserve, segmentvelgeren og pillene), `ikoner` |
| `src/logikk/` | Ren TypeScript, testet: `filtyper.ts` (endelser, MIME, UTI, dokumenttypene på iOS, intent-filtrene på Android), `maler.ts` («Ny»), `innkommende.ts` (filer fra andre apper), `bred.ts` (iPad: «Anbefalt», sortering, plassering, sidestolpen) |
| `src/` | `api.ts` (innloggingen), `kontor.ts` (kallene mot Drive), `ui.tsx` (tekst, knapper, ikoner, logoen, glass), `komponenter.tsx` (rader, malsider, skallet), `bred.tsx` og `hjemBred.tsx` (iPad: sidestolpe, toppfelt, Hjem), `theme.ts` |
| `tests/` | vitest |
| `src/logikk/variant.ts` | De fire appene: navn, bundle-ID, skjema, programmer, farge og ikoner |
| `store/` | Tekstene til App Store (norsk og engelsk): `dokument.md`, `regneark.md`, `presentasjon.md` (og `app-store.md` for den samlede) |
| `scripts/ikoner.mjs` | Ikonene til alle fire appene (`assets/`, `assets/<app>/`); kjører `kontor/merke/lag-merke.mjs` |
| `scripts/xcode.sh` | Lager iOS-prosjektet for én app og åpner Xcode |

## Bygg

- **Arbeidsflyten** `.github/workflows/kontor-app.yml`, én jobb per app (Dokument, Regneark, Presentasjon): APK
  (artefakt, og utgivelsen `kontor-<app>-android-latest` på main), usignert `.ipa`, og TestFlight på main når
  hemmelighetene `ASC_KEY_ID`, `ASC_ISSUER_ID`, `ASC_KEY_P8` og `APPLE_TEAM_ID` finnes (de samme som Drive og Bilder).
  Appene må finnes i App Store Connect først (over). Den samlede Skjold Kontor bygges bare når du starter
  arbeidsflyten selv og krysser av for den.
- Lokalt: `./scripts/xcode.sh <app>` (over), eller `KONTOR_APP=dokument npx expo run:android` for Android Studio.
  `eas.json` finnes hvis du heller vil bruke EAS (`KONTOR_APP=dokument eas build -p ios`).

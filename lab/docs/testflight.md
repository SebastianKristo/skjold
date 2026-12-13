# TestFlight (iPhone og Mac)

Workflowen **Lab – TestFlight** (`.github/workflows/lab-testflight.yml` i samle-repoet `skjold`) bygger appene, signerer dem og laster dem opp til
App Store Connect. Så venter den til Apple har behandlet byggene, og legger dem i de interne testgruppene. Da dukker de opp
i TestFlight-appen på iPhone, iPad og Mac av seg selv, uten sideloading og uten at signaturen må fornyes hver 7. dag.

| App | Target | Bundle-id | Widgets |
|---|---|---|---|
| **Skjoldlab** | `FinansHub` | `no.kristo.finanshub` | `FinansHubWidgets` (`no.kristo.finanshub.widgets`), og klokka `HomelabWatch` (`no.kristo.finanshub.watchkitapp`) inni appen |
| **Kalender** | `Kalender` | `no.kristo.kalender` | `KalenderWidgets` (`no.kristo.kalender.widgets`) |
| **Kalender for Mac** | `KalenderMac` | `no.kristo.kalender` i TestFlight (universelt kjøp), `no.kristo.kalender.mac` i DMG-en | `KalenderMacWidgets` (`no.kristo.kalender.widgets` i TestFlight) |
| **Skjold Huske** | `Huske` | `no.kristo.skjold.huske` | `HuskeWidgets` (`no.kristo.skjold.huske.widgets`) |
| **Huske for Mac** | `HuskeMac` | `no.kristo.skjold.huske` i TestFlight (universelt kjøp), `no.kristo.skjold.huske.mac` lokalt | Ingen ennå |

Den usignerte IPA-en og DMG-en lages av **Lab – Release** (`.github/workflows/lab-release.yml` i `skjold`) når du pusher
en tagg som `lab-v5.11.0`. Android-appene bygges i `skjold` av **Lab – Android** (`.github/workflows/lab-android.yml`, se
`docs/android.md` i `skjold`) og av Lab – Release.

Signeringen gjøres av Xcode selv (automatisk signering) med en App Store Connect API-nøkkel. Xcode lager sertifikatet og
profilene under bygget, så du trenger ingen `.p12`-fil eller profiler i GitHub. Du trenger et betalt medlemskap i
Apple Developer Program.

**Kort fortalt, det du må gjøre én gang:**

1. Lag appene i App Store Connect (steg 2): Skjoldlab (`no.kristo.finanshub`) og Skjold Kalender (`no.kristo.kalender`,
   med både iOS og macOS).
2. Lag en **intern testgruppe** i hver av de to appene og legg deg selv til (steg 5). Gruppa i Skjold Kalender gjelder både
   iPhone og Mac.
3. Legg inn de fire hemmelighetene i `skjold` på GitHub (steg 3). Har du lagt dem inn for Skjold Musikk, Bilder eller Drive,
   er de der allerede.

Etter det bygges og deles appene ut av seg selv (steg 4).

## 1. Apple Developer

Logg inn på [developer.apple.com/account](https://developer.apple.com/account).

1. **Team ID:** under Membership details. Ti tegn, f.eks. `AB12CD34EF`. Dette blir `APPLE_TEAM_ID`.
2. **App Group:** Certificates, IDs & Profiles → Identifiers → **+** → App Groups. Identifier
   `group.no.kristo.finanshub`. Gruppen deles av begge appene og widgetene (innlogging, widgetdata og Nøkkelringen).
3. **App ID-er:** Identifiers → **+** → App IDs → App, med «Explicit» bundle-id. Lag fem (App ID-ene gjelder både iOS og macOS):

   | Bundle-id | Capabilities |
   |---|---|
   | `no.kristo.finanshub` | **App Groups** (velg `group.no.kristo.finanshub`), **HealthKit** (kryss også av for «Background Delivery» hvis valget finnes), **Push Notifications** (Live Activities og varsler) |
   | `no.kristo.finanshub.widgets` | **App Groups** (`group.no.kristo.finanshub`) |
   | `no.kristo.finanshub.watchkitapp` (plattform watchOS) | ingen |
   | `no.kristo.kalender` | **App Groups** (`group.no.kristo.finanshub`) |
   | `no.kristo.kalender.widgets` | **App Groups** (`group.no.kristo.finanshub`) |

   Xcode kan registrere App ID-ene selv første gang, men App Group-tilknytningen er sikrest å gjøre for hånd.
   Rettighetene appene får, står i `apps/ios/project.yml` (`entitlements`). Push, Communication Notifications, delt
   Nøkkelring (`keychain-access-groups`) og Associated Domains er **ikke** slått på. Appene virker uten dem (se
   kommentarene i `project.yml`), og de ville brukket de usignerte byggene for AltStore og SideStore.

### Push (Live Activities)

TestFlight-bygget av Skjoldlab har push (`aps-environment`). Det legges bare inn i TestFlight-jobben, så de usignerte byggene og sideloading er som før. For at serveren skal kunne starte og oppdatere Live Activities:

1. developer.apple.com → **Keys** → «+» → kryss av **Apple Push Notifications service (APNs)** → last ned nøkkelen (`.p8`, kan bare lastes ned én gang) og noter **Key ID**.
2. Skjoldlab → Innstillinger → Tilkoblinger → **APNs**: Team-ID, Nøkkel-ID, nøkkelen og **Miljø: produksjon** (`apns_env`). TestFlight og App Store bruker produksjon; bygg fra Xcode bruker sandbox.

Nøkkelen ligger bare på serveren, ikke i GitHub og ikke i appen.

### Apple Watch

Klokka (`HomelabWatch`) er et eget target i `project.yml`. App Store krever at en klokke-app med følgeapp ligger inne i
iPhone-appen, så TestFlight-jobben bygger den inn i Skjoldlab-appen (`Watch/FinansHubWatch.app`) før `xcodegen`, og sjekker
at den er med i arkivet. Den kommer med i den samme TestFlight-builden som Skjoldlab; det trengs ingen egen app i App Store
Connect. Installer Skjoldlab fra TestFlight på iPhone, så kan klokka installeres fra Watch-appen (eller automatisk). Klokka
kan også kjøre uten iPhone (`WKRunsIndependentlyOfCompanionApp`). De usignerte byggene legger den ikke i appen, som før.

### Kalender for Mac

TestFlight-bygget av Mac-appen er litt annerledes enn DMG-en i Releases, fordi App Store krever det:

- De midlertidige unntakene i sandkassen (`/Applications` og `/Volumes`) er fjernet. Dem trenger bare appens egen oppdaterer.
- Appens egen oppdaterer er av (`KAL_APP_STORE=YES` → `KalAppStore`). Oppdateringer kommer fra TestFlight, og Innstillinger → Oppdateringer sier det.
- App Group-en for skrivebords-widgetene (`<Team-ID>.group.no.kristo.kalender`) er slått på, så widgetene får data.

DMG-en i Releases er uendret og oppdaterer seg selv som før. Ha bare én av dem installert.

### Skjold Huske

Huske (påminnelsene, `docs/huske-kontrakt.md`) har én SwiftUI-kode for iPhone, iPad og Mac (`apps/ios/Huske/`). Før
arkiveringen sjekker jobben om appen finnes i App Store Connect (`scripts/testflight/forbered-app.mjs` i `skjold`):

- Finnes den, bygges, lastes opp og deles den ut som de andre. Mac-bygget får macOS-plattformen lagt til av seg selv
  (`scripts/testflight/mac-plattform.mjs`).
- Finnes den ikke, registreres bundle-id-en hos Apple, og appen arkiveres likevel (så byggefeil vises), men lastes ikke opp.
  Oppsummeringen av kjøringen sier hva du må gjøre. Kjøringen er grønn.

Det du må gjøre én gang (en app kan ikke lages med API-nøkkelen):

1. App Store Connect → Apper → **+** → Ny app. Kryss av for **iOS** og **macOS**. Navn «Skjold Huske» (eller et ledig navn),
   bundle-id `no.kristo.skjold.huske` (den står i lista etter første kjøring), SKU f.eks. `huske`.
2. Appen → TestFlight → Intern testing → **+**. Legg deg selv til, og slå på automatisk distribusjon.
3. Kjør «Lab – TestFlight» med `huske` og `huske-mac` (eller `alle`).

Får arkiveringen feil om App Groups, slå på **App Groups** med `group.no.kristo.finanshub` for `no.kristo.skjold.huske` og
`no.kristo.skjold.huske.widgets` i Apple Developer (Identifiers). Widgetene leser oversikten derfra.

## 2. App Store Connect

Logg inn på [appstoreconnect.apple.com](https://appstoreconnect.apple.com).

1. **Appene:** Apper → **+** → Ny app, plattform iOS. Lag én for hver:
   - Navn «Skjoldlab» (eller et ledig navn), bundle-id `no.kristo.finanshub`, SKU f.eks. `homelab`.
   - Navn «Kalender» (eller et ledig navn), bundle-id `no.kristo.kalender`, SKU f.eks. `kalender`.
   - **Mac:** legg til plattformen **macOS** i den samme appen som Kalender for iPhone (universelt kjøp, f.eks. «Skjold Kalender» med iOS og macOS). TestFlight-jobben gir Mac-appen de samme bundle-id-ene som iPhone-appen (`no.kristo.kalender` og `no.kristo.kalender.widgets`), så builden havner under macOS i den appen. DMG-en i Releases beholder `no.kristo.kalender.mac`. Fra Xcode: sett Product Bundle Identifier på KalenderMac og KalenderMacWidgets til de samme før du arkiverer.

   Navnet i App Store Connect må være unikt i hele App Store. Navnet på hjemskjermen kommer fra appen og er uendret.
2. **API-nøkkel:** Brukere og tilgang → Integrasjoner → App Store Connect API → Teamnøkler → **+**.
   Gi den navnet «GitHub TestFlight» og rollen **Admin**. Admin trengs for at Xcode skal kunne lage
   distribusjonssertifikatet og profilene (rollen App Manager er ikke nok til det).
   - **Issuer ID** står øverst på siden. Dette blir `ASC_ISSUER_ID`.
   - **Key ID** står i listen. Dette blir `ASC_KEY_ID`.
   - Last ned `AuthKey_<Key ID>.p8`. Den kan bare lastes ned én gang. Ikke legg den i repoet.

## 3. Hemmelighetene i GitHub

Repoet `skjold` → Settings → Secrets and variables → Actions → New repository secret. Det er de samme hemmelighetene som
Skjold Musikk, Bilder og Drive bruker, så de finnes kanskje allerede:

| Hemmelighet | Verdi |
|---|---|
| `ASC_KEY_ID` | Key ID fra steg 2 |
| `ASC_ISSUER_ID` | Issuer ID fra steg 2 |
| `ASC_KEY_P8` | Hele innholdet i `.p8`-fila, med linjene `-----BEGIN PRIVATE KEY-----` og `-----END PRIVATE KEY-----` (samme verdi som i de andre repoene dine) |
| `APPLE_TEAM_ID` | Team ID fra steg 1 |

Hemmeligheter deles ikke mellom repoer, så de må legges inn her selv om de finnes i et annet repo. Lim verdiene inn bare i GitHub, ikke i en chat.

Vil du heller lagre nøkkelen base64-kodet, bruk `ASC_KEY_P8_BASE64` i stedet (`base64 -i AuthKey_ABC123DEFG.p8 | pbcopy`). Finnes begge, brukes `ASC_KEY_P8`.

Slett den lokale `.p8`-fila etterpå, eller legg den et trygt sted. Den valgfrie signerte IPA-en i `lab-release.yml`
bruker også `APPLE_TEAM_ID` (sammen med `IOS_CERT_P12_BASE64`, `IOS_CERT_PASSWORD` og `IOS_PROFILE_BASE64`).

I workflowen skrives nøkkelen til `$RUNNER_TEMP`, med tilgang bare for eieren, og slettes i et eget steg som alltid kjører
(også når bygget feiler). Verdiene skrives aldri til loggen.

### Associated domains (valgfritt)

For at QR-koden for innlogging (`https://<vert>/l/<kode>`) og invitasjonslenker åpner Skjoldlab-appen direkte, trenger appen
associated domains for serverens adresser. De ligger ikke i `apps/ios/project.yml`, fordi domenene er eierens og fordi usignerte
bygg (sideloading) ikke tåler dem. Legg dem inn som en **variabel** (ikke hemmelighet): Settings → Secrets and variables →
Actions → **Variables** → `IOS_ASSOCIATED_DOMAINS`, med verdiene skilt med mellomrom eller komma, f.eks.:

```
applinks:*.skjold-lab.com webcredentials:*.skjold-lab.com
```

- TestFlight-jobben legger dem i entitlements for Skjoldlab og Kalender (iPhone/iPad). Er variabelen tom, skjer ingenting.
- Slå på **Associated Domains** for `no.kristo.finanshub` og `no.kristo.kalender` under Identifiers i Apple Developer.
- Legg inn Team ID-en (fra steg 1) i **Skjold Cloud**: Valhalla › Tjenesten › App-lenker. Da svarer `skjold-lab.com` og
  serverne som er koblet til Skjold Cloud på `/.well-known/apple-app-site-association`. En server uten Skjold Cloud kan
  bruke `APPLE_TEAM_ID` i env (Unraid-malen, `.env` eller Compose), som også overstyrer Cloud. Team-ID-en står aldri i koden.
- Med jokertegn (`*.skjold-lab.com`) henter iOS filen fra rotdomenet (`skjold-lab.com`), og den svarer Skjold Cloud for.
  Sjekk med `curl https://skjold-lab.com/.well-known/apple-app-site-association`. Apple mellomlagrer filen, så det kan ta
  en stund før en endring virker.
- Uten dette virker QR-innloggingen likevel: siden på `/l/` har knappen «Åpne i Skjoldlab-appen» (`homelab://login?c=…`).

### Sertifikat (valgfritt)

Uten et fast sertifikat lager Xcode et nytt «Apple Development»-sertifikat på hver kjøring, fordi maskinen er ny hver gang. Kontoen har et tak. Derfor trekker jobben tilbake sertifikatene som er laget via API-et («Created via API»), både før og etter hver app (`scripts/testflight/rydd-sertifikater.mjs`). Dine egne sertifikater fra Xcode på Macen røres ikke. Selve TestFlight-bygget signeres med Apples skybaserte distribusjonssertifikat.

Vil du heller bruke et fast sertifikat, gjør du slik:

1. **Rydd:** developer.apple.com → Certificates, IDs & Profiles → **Certificates**. Trekk tilbake (Revoke) gamle **Apple Development**-sertifikater du ikke bruker, særlig de som er laget av byggejobber. Behold det Mac-en din bruker.
2. **Eksporter ett sertifikat fra Mac-en:** Nøkkelring → «Mine sertifikater» → «Apple Development: …» (med nøkkelen under) → høyreklikk → **Eksporter** → `.p12` med et passord.
3. **Legg det inn i GitHub:**

   | Hemmelighet | Verdi |
   |---|---|
   | `IOS_CERT_P12_BASE64` | `base64 -i sertifikat.p12 \| pbcopy` |
   | `IOS_CERT_PASSWORD` | passordet fra steg 2 |

Jobben legger sertifikatet i en midlertidig nøkkelring, bruker det til å signere, og sletter alt til slutt. Distribusjonssignaturen til App Store lager Xcode med API-nøkkelen (skybasert), så det trengs ikke noe eget distribusjonssertifikat. Appene bygges én om gangen.

Sertifikatet er valgfritt. TestFlight virker uten det, så lenge kontoen ikke har nådd taket. I Lab – Release (`lab-release.yml`) brukes
`IOS_CERT_P12_BASE64` bare til den valgfrie signerte IPA-en. Mangler den, hoppes det steget over, og Release lager de
usignerte filene som før. TestFlight trenger det ikke.

## 4. Kjør jobben

TestFlight starter av seg selv i disse tilfellene, og laster opp alle tre appene:

- **Push til `main`** i `skjold` som endrer iPhone-, iPad- eller Mac-koden: `lab/apps/ios/` (Skjoldlab, Skjold Kalender,
  Kalender for Mac, widgetene og klokka) og `lab/shared/schemas/` (modullisten og tilkoblingene ligger i appen). Kommer flere
  push tett, avbrytes kjøringen som pågår, og bare det nyeste bygget lages.
- **For hånd:** Actions → **Lab – TestFlight** → Run workflow, og velg `alle`, `homelab`, `kalender` eller `kalender-mac`.

En endring bare i Android-koden, serveren eller web starter ikke TestFlight. **Lab – Release** starter den heller ikke:
iOS-koden i en utgivelse er allerede lastet opp da den kom på `main`. Vil du ha et nytt bygg med utgivelsens versjon, kjør
Lab – TestFlight for hånd etter at `CHANGELOG.md` er oppdatert.

Mangler en av hemmelighetene, hopper workflowen over opplastingen med «Mangler TestFlight-hemmeligheter» og er grønn.

**Versjonen** (`MARKETING_VERSION`) er den øverste `## [x.y.z]` i `CHANGELOG.md` (`lab/CHANGELOG.md`). Oppdater CHANGELOG før du kjører.
**Build-nummeret** (`CURRENT_PROJECT_VERSION`) er tidspunktet i norsk tid, `ååMMdd.TTmm` (f.eks. `261211.1432`), som når du
bygger i Xcode (`apps/ios/versjon.sh`). Det øker for hver opplasting, så Apple godtar det. Bygg lastet opp fra
`torskenes-verden` før 11.12.2026 har nummeret til kjøringen der (f.eks. `57.1`), og de nye er høyere.

### Utdeling til testerne

Etter opplastingen behandler Apple builden (vanligvis 5–30 minutter). Jobben **Del ut til testerne** (Linux,
[`scripts/asc-testflight.mjs`](../scripts/asc-testflight.mjs)) venter på det, i opptil 45 minutter. Så

- svarer den «Nei» på eksportsamsvaret hvis det mangler,
- legger builden i alle de **interne testgruppene** i appen (Skjoldlab, Skjold Kalender for iPhone og for Mac), og
- skriver status og gruppene i oppsummeringen.

Den bruker den samme API-nøkkelen og trenger ingen npm-pakker. Har appen ingen intern testgruppe, står det i oppsummeringen
(se steg 5). Er Apple ikke ferdig etter 45 minutter, kan du kjøre jobben på nytt, eller legge builden i gruppa for hånd.

### Hva du kan teste

Til slutt får hvert bygg teksten **Hva du kan teste** i TestFlight (det testerne ser over «Installer»). Den lages av
[`scripts/testflight/hva-er-nytt.mjs`](../../scripts/testflight/hva-er-nytt.mjs) i samle-repoet, slik:

1. **Forrige opplasting:** den nyeste kjøringen av arbeidsflyten på `main` der jobben for samme app lastet opp til
   TestFlight. Committen den kjørte på er startpunktet (GitHub API med `GITHUB_TOKEN`, derfor `actions: read`).
2. **Commitene** fra den committen og fram til nå som endrer appens mapper (`lab/apps/ios/` for Skjoldlab og Kalender,
   delt på app). Første linje av hver melding brukes. Merge-commits, `Co-Authored-By`/`Claude-Session`, `ci:`/`chore:`/`test:`
   og PR-nummer som «(#400)» tas bort, og linjer med private adresser, e-post eller nøkler hoppes over. Høyst 15 punkter, så
   «og N til».
3. **Endringsloggen:** de øverste punktene i `lab/CHANGELOG.md` (den nyeste `## [x.y.z]`) kommer først.
4. Teksten settes på norsk (`no`, lages hvis den mangler, ellers `en-US`) og på andre språk bygget har. Maks 4000 tegn.

Eksempel:

```
Fra endringsloggen (5.10.8 · Værvideo på Vær-siden og jevnere animasjoner):
• Vær: Vær-siden viser værvideoen for stedet du ser på …
• Sidebytte (iPhone): ingen blink når en side åpnes. …

Endringer siden forrige bygg:
• Kalender: retningslås på sveip mellom perioder (iOS og Android)
• Lab 5.10.8: værvideo på Vær-siden og jevnere animasjoner
```

Går noe galt (Apple svarer ikke, ingen historikk), blir det bare en advarsel. Bygget er i TestFlight uansett. Se teksten
uten å røre App Store Connect: `node scripts/testflight/hva-er-nytt.mjs --bare-tekst no.kristo.finanshub` (med `FRA=<commit>`
for et annet startpunkt). Appene og mappene står i `scripts/testflight/apper.json`. De samme stegene finnes i Musikk –
TestFlight, Bilder – app, Drive – app og Kontor – app.

### Når det ikke finnes en ledig Mac

Mac-jobbene blir av og til avbrutt fordi GitHub ikke finner en ledig Mac i tide (det skjedde med Release 5.10.7).
Workflowen **Prøv Mac-bygg på nytt** (`.github/workflows/mac-nytt-forsok.yml`) kjører da de avbrutte jobbene i
«Lab – TestFlight» på nytt, opptil 3 ganger, som for de andre app-byggene i `skjold`. Ekte feil prøves ikke på nytt, og
heller ikke en kjøring som en nyere har erstattet.
Appene svarer «Nei» på spørsmålet om kryptering (`ITSAppUsesNonExemptEncryption = NO` i `project.yml`), fordi de bare
bruker vanlig HTTPS. Da trengs ingen eksportdokumentasjon.

## 5. Testere

- **Interne testere** (opptil 100, må være brukere i App Store Connect-teamet): appen → TestFlight → Intern testing → **+**
  for å lage en gruppe og legge til personer. Lag én gruppe i Skjoldlab og én i Skjold Kalender (den gjelder både iPhone og
  Mac). Jobben «Del ut til testerne» legger hver ny build i alle de interne gruppene, så de blir tilgjengelige med en gang de
  er behandlet, uten gjennomgang. Slår du på «automatisk distribusjon» i gruppa, får den nye builds selv også.
- **Eksterne testere** (opptil 10 000, hvem som helst med e-postadresse eller en offentlig lenke): appen → TestFlight →
  Ekstern testing → **+**. Den første builden i hver versjon må gjennom Apples beta-gjennomgang (vanligvis under ett døgn).
  Fyll ut «Testinformasjon» (beskrivelse, kontakt-e-post og en demokonto hvis gjennomgangen trenger innlogging). Husk at
  appene trenger en Skjoldlab-server for å vise noe.
- Testerne installerer **TestFlight** fra App Store og åpner invitasjonen. En TestFlight-build virker i 90 dager.

## Feilsøking

| Melding i loggen | Årsak |
|---|---|
| `Mangler TestFlight-hemmeligheter` | En eller flere av de fire hemmelighetene er ikke satt |
| `ASC_KEY_P8 er ikke en .p8-nøkkel` | Feil innhold i hemmeligheten. Lim inn hele fila med BEGIN/END-linjene (eller base64 i `ASC_KEY_P8_BASE64`) |
| `No profiles for 'no.kristo…' were found` / `Provisioning profile … doesn't include the … entitlement` | App ID-en mangler, eller App Group/HealthKit er ikke slått på (steg 1) |
| `Cloud signing permission error` / `not authorized` | API-nøkkelen har ikke Admin-rollen (steg 2) |
| `The bundle version must be higher than the previously uploaded version` | En build med høyere nummer er lastet opp fra et annet sted. Kjør jobben på nytt (nummeret er tidspunktet og øker) |
| `Appen … har ingen intern testgruppe` (i «Del ut til testerne») | Lag en intern testgruppe i appen og legg deg selv til (steg 5) |
| `Fant ingen app med bundle-id …` | Appen er ikke opprettet i App Store Connect (steg 2) |
| `Apple godtok ikke bygget (INVALID)` | Apple avviste builden etter opplastingen. Årsaken står i e-posten fra App Store Connect |
| `No suitable application records were found` | Appen er ikke opprettet i App Store Connect (steg 2) |

Hver kjøring kan lage et nytt utviklersertifikat i teamet. Blir det mange under Certificates, kan de gamle trekkes tilbake
uten at TestFlight-builds slutter å virke.

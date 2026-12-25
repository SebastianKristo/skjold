# TestFlight: ekstern testing for Skjold-appene

Ekstern testing betyr at hvem som helst med lenken kan installere appen, uten å være med i Apple-teamet. Før det virker,
må Apple godkjenne første bygg i hver versjon (betagjennomgang, vanligvis under ett døgn). Alt det Apple trenger for
gjennomgangen, fyller arbeidsflyten **TestFlight ekstern** inn. Noe må likevel gjøres én gang for hånd.

## Appene i App Store Connect

| App i App Store Connect | Bundle-ID | Bygges av |
|---|---|---|
| Skjold Lab | `no.kristo.skjold` | `skjold/ios` (Xcode) |
| Skjold Drive | `no.kristo.skjold.drive` | `drive-app.yml` |
| Skjold Bilder | `no.kristo.skjold.bilder` | `bilder-app.yml` |
| Skjold Media (iOS + tvOS) | `no.kristo.skjold.media.app` | `media/apps/apple` (Xcode) |
| Skjold Media for Mac | samme app som iOS: `no.kristo.skjold.media.app` (plattform macOS) | `media-apple.yml` (velg «macos» eller «alle») |
| Skjold Musikk (laget på nytt; den gamle «SkjoldKlang» slettes) | `no.kristo.skjold.musikk` | `musikk/app` |
| Skjold Dokument / Regneark / Presentasjon | `no.kristo.skjold.dokument` / `.regneark` / `.presentasjon` | `kontor-app.yml` |
| Skjold Finans | `com.skjold.finans` (widgeten: `com.skjold.finans.widgets`) | `finans-testflight.yml` |
| Skjold Glimt | `no.skjold.glimt` | `glimt-testflight.yml` |
| Skjold Pakker | `com.parcelpocket.mobile` | `pakker-testflight.yml` |

**Rydd opp:** Er det to «Skjold Media», så sjekk bundle-ID-en under App Information. Den som ikke er
`no.kristo.skjold.media.app`, kan fjernes (App Information → «Remove App», bare mulig før noe er sendt til gjennomgang).
**SkjoldHub** og **Skjold Kalender** er ikke i bruk i dette repoet. Fjern dem, eller la dem stå. Kalender har en melding
fra App Review som må leses før den kan brukes. Ikonet vises først når et bygg er lastet opp.

## Én gang for hver app (for hånd)

1. **App Information:** Category (f.eks. Productivity, Photo & Video, Entertainment, Music), Content Rights
   («Does not contain third-party content» der det stemmer), og **Privacy Policy URL** (`https://skjold-lab.com/personvern`).
2. **App Privacy:** fyll ut. Skjold-appene samler ikke inn data til Skjold Lab: velg «Data Not Collected»
   (alt ligger på brukerens egen server).
3. **Age Rating:** svar på spørsmålene (alt «None» gir 4+).

Kontor-appene må lages først: **Apps → + → New App**, plattform iOS, navn «Skjold Dokument» osv., bundle-ID fra tabellen.

## Mac-appene

Hver Mac-app er **samme app** som iPhone/iPad-appen i App Store Connect, med plattformen macOS i tillegg (universelt
kjøp, samme bundle-ID). Testerne får Mac-appen i TestFlight på Macen, ved siden av iOS-appen.

| Mac-app | Bundle-ID (samme som iOS) | Bygges av |
|---|---|---|
| Skjold Notat | `no.kristo.skjold.notat` | `mac-testflight.yml` (Electron, Mac App Store-utgaven) |
| Skjold Kontor / Dokument / Regneark / Presentasjon | `no.kristo.skjold.kontor` / `.dokument` / `.regneark` / `.presentasjon` | `mac-testflight.yml` (Tauri) |
| Skjold Skriv | `no.kristo.skjold.skriv` | `mac-testflight.yml` (Tauri) |
| Skjold Drive (Finder) | `no.kristo.skjold.drive` | `drive-mac.yml` (Xcode) |
| Skjold Media | `no.kristo.skjold.media.app` | `media-apple.yml` (Xcode) |
| Skjold Kalender | `no.kristo.kalender` | `lab-testflight.yml` (Xcode) |

- **Ingen nye sertifikater.** Xcode signerer med Apples skybaserte sertifikat («Apple Distribution» og
  «Mac Installer Distribution») via API-nøkkelen, som for iOS-appene. Nøkkelen må ha rollen **Admin**.
- **Plattformen macOS** legges til appen automatisk (`scripts/testflight/mac-plattform.mjs`). Klarer den det ikke,
  gjør du det selv: åpne appen i App Store Connect, trykk **«+»** ved siden av iOS-appen øverst til venstre og velg
  **macOS**. Appen må finnes (som iOS-app) før Mac-bygget kan lastes opp.
- **App Sandbox:** Mac App Store krever sandkasse. Appene får nett ut, filer brukeren velger selv, Nedlastinger og
  utskrift (`scripts/testflight/mac-arkiv.sh`). Tauri- og Electron-appene pakkes i et Xcode-arkiv av det skriptet,
  så Xcode kan signere og laste dem opp.
- **TestFlight på Macen:** testerne installerer TestFlight fra Mac App Store og ser Mac-appen der. Internt testerne
  får den med en gang; eksterne etter Apples betagjennomgang, som for iOS.
- **Ikke med:** Skjold Bifrost (Firefox/Chromium) kan ikke kjøre i App Sandbox med egen motor og egen oppdatering, og
  Skjold Drive for skrivebordet (Tauri) trenger fri tilgang til synkmappen. For Drive på Mac er Finder-appen over
  den som går til TestFlight. Skjold Musikk, Bilder og Skjoldlab har ingen egen Mac-app ennå.
- De vanlige .dmg-ene (`notat-mac.yml`, `kontor-desktop.yml`, `skriv-mac.yml`) lages som før.

## Ingen demokonto

Skjold er selvhostet: hver bruker kjører sin egen Skjold-server, eller er invitert av noen som gjør det. Apple får
derfor ingen demokonto. Merknaden til betagjennomgangen forklarer at appen er en klient for en egen server, som
Nextcloud, Jellyfin og Immich.

Apple kan likevel avvise et bygg med «we were unable to sign in». Svar da i Resolution Center med samme forklaring,
og legg gjerne ved et kort skjermopptak av innloggingen. Første side i appen bør si tydelig at den trenger en
Skjold-server, og lenke til skjold-lab.com.

## Secrets (GitHub → skjold → Settings → Secrets and variables → Actions)

| Secret | Hva |
|---|---|
| `ASC_KEY_ID`, `ASC_ISSUER_ID`, `ASC_KEY_P8` | Finnes fra før (app-byggene) |
| `TESTFLIGHT_KONTAKT_FORNAVN`, `TESTFLIGHT_KONTAKT_ETTERNAVN` | Navnet Apple kan kontakte |
| `TESTFLIGHT_KONTAKT_TELEFON` | Med landskode, f.eks. `+47 …` |
| `TESTFLIGHT_KONTAKT_EPOST` | Får også tilbakemeldinger fra testerne |

## Kjør

**Actions → TestFlight ekstern → Run workflow.** Velg app (eller «alle»), og eventuelt hva som er nytt. Arbeidsflyten:

- fyller ut **Test Information** (norsk og engelsk beskrivelse, e-post for tilbakemelding, personvern og nettside)
- fyller ut **Beta App Review Information** (kontakt, og en merknad om at Skjold er selvhostet)
- lager gruppen **Skjold-testere** med **offentlig lenke** (inntil 100 testere) og tilbakemelding på
- legger siste ferdige bygg i gruppen og sender det til betagjennomgang

Lenkene står i oppsummeringen av kjøringen, og i App Store Connect under TestFlight → Skjold-testere.
Kjør arbeidsflyten igjen etter nye bygg. Senere bygg i samme versjon slipper som regel å vente på Apple.

## Hva du kan teste (endringsloggen i hvert bygg)

Hvert nytt bygg får **Hva du kan teste** av seg selv. Etter opplastingen venter en Linux-jobb til Apple har behandlet
bygget, og kjører `scripts/testflight/hva-er-nytt.mjs`. Teksten er første linje av commit-meldingene som endrer appens
mapper siden forrige vellykkede opplasting av samme app (funnet i Actions-historikken), som korte punkter («• …»,
høyst 15, så «og N til»). PR-nummer, merge-commits, trailere (`Co-Authored-By`, `Claude-Session`) og `ci:`/`chore:`/`test:`
tas bort, og linjer med private adresser, e-post eller nøkler hoppes over. Har appen en CHANGELOG (Lab: `lab/CHANGELOG.md`),
kommer de øverste punktene der først. Teksten settes på norsk (`no`), maks 4000 tegn.

| Arbeidsflyt | Apper |
|---|---|
| `lab-testflight.yml` | Skjoldlab, Skjold Kalender (iPhone og Mac) |
| `musikk-testflight.yml` | Skjold Musikk |
| `bilder-app.yml`, `drive-app.yml` | Skjold Bilder, Skjold Drive |
| `kontor-app.yml` | Skjold Dokument, Regneark, Presentasjon (og Kontor) |

Appene og mappene står i `scripts/testflight/apper.json`. En feil her gir bare en advarsel; bygget er i TestFlight
uansett. Feltet «Hva skal testes» i **TestFlight ekstern** overskriver teksten for siste bygg. Skjold-appen
(`no.kristo.skjold`) og Skjold Media lastes opp fra Xcode eller fra arbeidsflytene som venter i `.github/workflows-venter/`,
og Skjold Notat fra `notat-program`. De har ikke dette ennå. Se også `lab/docs/testflight.md` («Hva du kan teste»).

## Vanlige feil

- **«Missing Compliance»:** skal ikke skje. Alle appene har `ITSAppUsesNonExemptEncryption = false`.
- **Avvist fordi Apple ikke kom inn:** se «Ingen demokonto» over.
- **«Ingen ferdig behandlede bygg»:** vent 10–30 minutter etter opplasting, og kjør igjen.

# Skjold Drive i Finder (Mac)

En innfødt Mac-app som legger **Skjold Drive** inn i Finder, under **Steder** i sidestolpen, som iCloud Drive.
Du kan åpne og lagre rett i Skjold Drive fra alle programmer, også fra Lagre-dialogen. Filene ligger på din egen
Skjold Drive-server.

Bygget med SwiftUI og Apples File Provider (`NSFileProviderReplicatedExtension`). Krever macOS 14 eller nyere.
Bundle-ID `no.kristo.skjold.drive.mac` (appen) og `no.kristo.skjold.drive.mac.fileprovider` (utvidelsen). Lisens MIT.

Synkprogrammet i `drive/desktop` (Tauri) finnes fortsatt: det er for Windows, og for deg som vil ha en vanlig mappe med
alle filene lagret lokalt. Bruk det ene eller det andre på samme Mac, ikke begge mot samme konto.

## Slik bruker du det

1. **Installer** Skjold Drive fra TestFlight (eller App Store når den kommer dit), og åpne appen.
2. **Logg inn:** skriv adressen til serveren (`https://drive.eksempel.no`, eller `http://192.168.1.20:8484` hjemme),
   og så brukernavn og passord. Har serveren «Logg inn med Skjold», kan du bruke den i stedet.
3. **Finn «Skjold Drive» i Finder:** den ligger under **Steder** i sidestolpen. Appen åpner den for deg etter
   innloggingen («Vis i Finder»). Første gang kan macOS spørre om du vil slå på Skjold Drive; svar ja. Ser du den
   ikke i sidestolpen, åpne Finder › Innstillinger › Sidestolpe og huk av for Skjold Drive under Steder.
4. **Lagre fra et program:** velg «Skjold Drive» i Lagre-dialogen. Filen lastes opp med en gang.

Godt å vite:

- Filene vises med en gang, men **lastes ned når du åpner dem** (skyikonet forsvinner). Høyreklikk og velg
  **«Fjern nedlasting»** for å frigjøre plass; filen blir liggende på serveren. «Last ned nå» holder den lokalt.
- Endringer fra andre (web, telefonen, en annen Mac) kommer inn i løpet av noen sekunder mens appen kjører. Appen ligger
  i menylinjen (skjoldet) og kan starte når du logger inn på Macen.
- **Konflikter:** Er en fil endret på serveren mens du endret den her, lagres din versjon som en kopi ved siden av:
  «navn (konflikt fra <Macen> <dato>)». Ingenting blir borte.
- Sletter du noe i Finder, havner det i papirkurven i Skjold Drive på nett (der kan du hente det tilbake).
- Systemfiler og midlertidige filer (`.DS_Store`, `~$rapport.docx`, `*.tmp` og lignende) blir bare liggende på Macen.
- **Logg ut** i appen fjerner Skjold Drive fra Finder, med de lokale kopiene. Filene på serveren røres ikke.
  Har du endringer som ikke er lastet opp ennå, vent til de er ferdige før du logger ut.

## Slik er det laget

| Sti | Hva |
|---|---|
| `App/` | Appen: innlogging (brukernavn/passord eller «Logg inn med Skjold» med PKCE), status, menylinjen, «Vis i Finder», logg ut. Liquid Glass på macOS 26 (materiale som reserve), Sora og IBM Plex Mono, Skjold-gull |
| `FileProvider/` | Utvidelsen: `FileProviderExtension.swift` (oppslag, nedlasting, opplasting, flytting, sletting, miniatyrer) og `Oppramsing.swift` (mapper og arbeidssettet) |
| `Kjerne/` | Swift-pakke med det som kan testes uten Finder: `DriveKjerne` (API-klienten, typene fra kontrakten, `Katalog` og `Endringsplan`, PKCE, nøkkelringen) og `DriveElement` (`Entry` → `NSFileProviderItem`). Tester i `Kjerne/Tests` |
| `Ressurser/` | Appikonet (fra `drive/merke/skjold-drive-1024.png`) og fontene |
| `project.yml` | XcodeGen-oppsettet (to mål: appen og utvidelsen) |

Flyten:

- **Innlogging:** samme API som synkprogrammet. `POST /api/auth/login`, eller `GET /api/auth/skjold/config` +
  innlogging i nettleservinduet (`ASWebAuthenticationSession`, PKCE S256) med svaret til `skjolddrive-desktop://auth`
  og `POST /api/auth/skjold/app`. Tokenet ligger i nøkkelringen, delt med utvidelsen gjennom app-gruppen
  `<team>.no.kristo.skjold.drive`. Kontoen (server og navn) ligger i app-gruppens innstillinger.
- **Filer på forespørsel:** Finder spør utvidelsen om mappene (`GET /api/files?id=`) og laster ned når en fil åpnes
  (`GET /api/files/download?id=`). Id-ene i Finder er serverens fil-id-er (rotmappa er `root`).
- **Lagring:** nytt innhold lastes opp med `If-Match: <etag>` og `conflict=rename` (`PUT /api/files/upload`, eller i
  biter med `/api/uploads` over 50 MB). Får vi en annen id tilbake, laget serveren en konfliktkopi; Finder får da
  serverens versjon av originalen. Nye filer sendes med `If-None-Match: *`. Flytting og nytt navn: `POST /api/files/move`.
  Sletting: `DELETE /api/files?id=` (til papirkurven).
- **Endringer fra serveren:** arbeidssettet bruker `GET /api/changes` (hele treet første gang, så fra siste cursor).
  `Endringsplan` gjør linjene om til «oppdatert» og «slettet» (med `file_id`, eller stien slått opp i `Katalog`).
  Appen venter på `/api/changes/wait` (long-poll) og vekker utvidelsen med `signalEnumerator(for: .workingSet)`.
  `reset: true` fra serveren gir `syncAnchorExpired`, og Finder ramser opp alt på nytt.
- **Bolig-mapper** (`/Bolig/<navn>`, lånt fra en annen bruker): forelderen finnes med stien. Mangler `/Bolig` i eget
  tre, får den id-en `sti:/Bolig` og slås opp med stien.
- **Miniatyrer:** `GET /api/thumb?id=&size=` (webp) gjennom `NSFileProviderThumbnailing`.
- **Status i Finder** (skyikon, nedlasting, opplasting, feil) viser macOS selv for File Provider-plasseringer.

## Utvikle

```sh
cd drive/mac/Kjerne && swift test          # enhetstestene (krever en Mac med Xcode 16 eller nyere)
cd drive/mac && brew install xcodegen && xcodegen && open SkjoldDrive.xcodeproj
```

Kjør målet **SkjoldDrive** fra Xcode. File Provider krever at både appen og utvidelsen er signert med teamet ditt
(Signing & Capabilities: velg teamet; app-gruppen kommer fra `project.yml`). Logger fra utvidelsen:
`log stream --predicate 'subsystem == "no.kristo.skjold.drive.mac"'`. Domenet kan tilbakestilles med
`fileproviderctl` (`fileproviderctl dump` viser tilstanden).

## Signering og TestFlight

`.github/workflows/drive-mac.yml` kjører testene og bygger appen usignert på hver endring. På main laster den opp et
signert bygg til TestFlight (macOS) når hemmelighetene finnes. Dette må være på plass:

- **Hemmelighetene** `ASC_KEY_ID`, `ASC_ISSUER_ID`, `ASC_KEY_P8` og `APPLE_TEAM_ID` (de samme som de andre appene).
  API-nøkkelen må ha rollen **Admin**, så Xcode kan registrere bundle-ID-ene, app-gruppen og profilene selv.
- **Samme app som iPhone og iPad.** TestFlight-bygget får bundle-ID `no.kristo.skjold.drive` (og
  `no.kristo.skjold.drive.fileprovider` for utvidelsen), altså appen Skjold Drive i App Store Connect med plattformen
  macOS i tillegg (universelt kjøp). Arbeidsflyten legger til plattformen selv (`scripts/testflight/mac-plattform.mjs`).
  Lokale bygg og det usignerte bygget bruker fortsatt `no.kristo.skjold.drive.mac` (`DRIVE_BUNDLE_ID` i `project.yml`).
  Den gamle Mac-appen `no.kristo.skjold.drive.mac` i App Store Connect trengs ikke lenger.
- **Kapabiliteter** (lages automatisk av Xcode med API-nøkkelen, men kan sjekkes på developer.apple.com):
  App Groups med `23A28PYU2U.no.kristo.skjold.drive` på begge bundle-ID-ene. File Provider trenger ingen egen
  rettighet på Mac utover sandkassen og app-gruppen.

Det usignerte bygget (artefakten `SkjoldDrive-mac-usignert`) starter, men Finder-delen virker bare signert.

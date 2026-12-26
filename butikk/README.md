# Skjold Torget

App-butikken for Skjold-appene på Android. Installer Torget én gang, så installerer og oppdaterer du alle de andre
derfra. Torget oppdaterer også seg selv. Vår egen kode (MIT).

<img src="merke/skjold-torget-1024.png" width="96" alt="Skjold Torget">

| | |
|---|---|
| Appnavn | Skjold Torget |
| Pakke | `no.kristo.skjold.butikk` |
| Last ned | [SkjoldButikk.apk](https://github.com/SebastianKristo/skjold/releases/download/butikk-latest/SkjoldButikk.apk) (se [docs/android.md](../docs/android.md) for hvordan du installerer en APK) |
| Katalogen | [katalog.json](https://github.com/SebastianKristo/skjold-os-apper/releases/download/torget/katalog.json) i `skjold-os-apper` |
| Katalogen i `skjold` | [katalog.json](https://github.com/SebastianKristo/skjold/releases/download/butikk-latest/katalog.json) slås sammen med den over |

Mappen, pakkenavnet og utgivelsen heter `butikk`; navnet brukerne ser er **Skjold Torget**.

## Hva appen gjør

- Viser alle Skjold-appene med ikon og kort beskrivelse, delt i **Nye versjoner**, **Installert**, **Hent flere** og
  **Kommer**. Knappen viser **Installer**, **Oppdater** eller **Åpne** ut fra versjonskoden på telefonen.
- **Oppdater alle** tar alle nye versjoner, én om gangen.
- Laster ned med framdrift, sjekker SHA-256 mot katalogen og installerer med Androids pakkeinstallerer
  (PackageInstaller). Første gang leder den deg til **Tillat fra denne kilden**. Fra Android 12 kan oppdateringer av
  apper Torget har installert, gå rett inn uten spørsmål.
- Ser om en app på telefonen er signert med **en annen nøkkel** (sertifikatet står i katalogen), og ber deg avinstallere
  den én gang. Etter det går oppdateringene rett inn.
- På Android 12 og nyere er **Automatisk oppdatering** på som standard. WorkManager sjekker omtrent annenhver time
  på nett uten datatak. Torget oppdaterer installerte apper med kjent signatur og varsler om dem som gjenstår.
  Uten automatikk sjekker Torget én gang i døgnet og varsler om nye versjoner.
- Tilpasser seg skjermen: én kolonne på telefonen, to eller tre på nettbrett og utbrettede sammenleggbare.
- TV-appene (Skjold Media for TV) vises bare på Android TV.

## Hvor katalogen og appene ligger

Torget henter to kataloger samtidig, fra `skjold-os-apper` og fra `butikk-latest` i `skjold`, og slår dem sammen app
for app (`android/kjerne/.../Katalogkilde.kt`):

- Høyest versjonskode vinner. Er de like, brukes `skjold-os-apper`. En app som bare finnes i én av dem, tas med.
- En oppføring velges alltid hel. Har de to ulikt pakkenavn eller sertifikat for samme app, brukes den fra `skjold`.
- Svarer bare én, brukes den. Når den ene har svart, venter Torget høyst 8 sekunder på den andre. Feilen vises bare når
  begge svikter.

Slik stopper ikke oppdateringene om én katalog er nede, gammel eller ufullstendig.

APK-ene kan ligge i begge repoene og kontrolleres likt. Tidligere bygg (`torget-arkiv-ÅÅÅÅ-MM`) og skjermbildene ligger
i `skjold`. Katalogskriptet i `katalog/` lager katalogen i `skjold`.

## Appsider og tidligere bygg

Trykk på appkortet for å se bilder, endringslogg, installert versjon, størrelse, pakkenavn og sjekksum.
Trykk på **Bygghistorikk** og velg et bygg. Byggnummeret skiller utgaver med samme versjonsnavn.

Android kan kreve at du avinstallerer før du går tilbake. Ta sikkerhetskopi først, siden lokale data kan bli slettet.
Velg **Last ned og kontroller**. Torget kontrollerer sjekksum, pakke, signatur, byggnummer og minste Android-versjon
før knappen for avinstallering vises. Etterpå velger du **Installer** på samme bygg. Torget kan ikke nedgradere seg selv.

### Vedlikehold av katalogen

- Legg inn `bilder` som en liste med stier fra roten av repoet i `apper.json`. Bruk offentlige produktbilder uten persondata.
- Feltet `endringer` i `apper.json` kan overstyre teksten for ett bygg, for eksempel `{"3664830": "Ny semesteroversikt."}`.
  Ellers brukes tittelen på kodeendringen fra utgivelsen der den er tilgjengelig.
- Bare katalogjobben på main setter `TORGET_ARKIV=1`. Den lagrer hver ny APK den finner med unik adresse i
  `torget-arkiv-ÅÅÅÅ-MM`. De 30 siste eldre byggene med samme pakkenavn og sertifikat vises i katalogen.
  Eldre filer slettes ikke. Bygg som erstattes før katalogjobben kjører, kan mangle.
- Første gang forsøker jobben å hente opptil to eldre bygg per app fra de 300 nyeste artefaktene i GitHub Actions.
  Dette gjelder faste APK-navn og vellykkede push-bygg på main. Utløpte filer kan ikke hentes.
- Debug-varianten heter Skjold Torget test og bruker pakken `no.kristo.skjold.butikk.test`.

## Oppstart og Skjold-konto

Oppstarten og inngangen følger designfasiten i `Skjold-OS/Studio` (`Oppstart.html`, `Velkomst.html` og
`Innlogging.html`). Alt er tegnet i Compose, ikke som nettside i appen.

- **Oppstart:** merket bygges opp på 1350 ms (180 ms når animasjoner er slått av). Regnestykket ligger i
  `kjerne/Oppstart.kt` og er testet mot tallene fra fasiten.
- **Velkomst:** mørk og lys utgave etter systemets tema. Dra eller trykk **Logg inn med Skjold**, eller velg **Andre måter å
  komme i gang på**.
- **Innlogging:** sidene følger `Innlogging.html`: **Velg innlogging**, **Finn din Skjold Cloud** (Skjold-domene, bare
  HTTPS), **Logg inn med Skjold**, **Opprett konto**, **Glemt passordet?** og **Velkommen tilbake**. Fasiten er en
  nettdemo der e-post, passord og koder skrives på siden. I appen skrives aldri passord: Torget ber om en kode
  (`/api/pair-start`), du godkjenner den i Skjold OS i nettleseren (`/mobil/Torget#pair-<ref>`), og Torget henter en
  tilgang som bare gjelder Torget (`/api/pair-claim`). Kontoopprettelse og nytt passord åpner Skjold OS i nettleseren.
- **Lagring:** tilgangen ligger kryptert med en nøkkel i Android Keystore og er ikke med i sikkerhetskopier.
  **Logg ut av Skjold**, **Bruk en annen konto** og **Bytt domene** sletter den fra enheten.
- **Oppsett:** første gang følger to korte valg (Utforsk og Oppdateringer). Valget for oppdateringer styrer
  **Automatisk oppdatering**.
- **Innloggingslaget:** `android/kjerne/.../Innlogging.kt` følger kontrakten `Skjold-OS/Studio/INNLOGGING.md`
  (versjon 0.4). Laget gjør alle kall mot Skjold og gir skjermene en tilstand og en feil. Det har ingen
  farger eller tekster. Skjermene i `ui/studio/` kaller bare laget, og `InnloggingTest` låser funksjonene.
- **Plassholdere:** alt som venter på servertråden (adresseregelen fra domenet, rutene og tjenestenavnet) står i
  én fil, `android/kjerne/.../Plassholder.kt`, merket PLASSHOLDER. `PlassholderTest` passer på at ingen annen fil
  har adresser, porter eller Skjold-ruter. Passnøkkel, QR-kode og passord med tofaktor har tom plassholder.
- **Sertifikatlåsing på lokal adresse:** på privat IP-adresse og navn som slutter på `.local` viser Torget
  serverens kjennemerke sammen med koden og låser seg til den sertifikatutstederen (`kjerne/Kjennemerke.kt`).
  Låsen lagres kryptert sammen med tilgangen og legger bare til et krav: den vanlige sertifikatkontrollen står på.
  Stemmer ikke utstederen senere, sender Torget ingenting og sier fra. På eget domene gjelder vanlig kontroll.
  Åpent: en lokal server med egen utsteder som enheten ikke stoler på, kan Torget ikke koble til ennå.
- **Skjold-domenet:** Torget har ikke noe fast domene; brukeren oppgir det. Det deles med de andre Skjold-appene
  på enheten (`konto/DeltDomene.kt`, samme protokoll som `sdk/android-login`), så det skrives én gang. Bare
  domenet deles, aldri tilgangen.
- **Demo:** Torget har ingen demo på Android.
- Kontoen er frivillig. Katalogen, installasjon, signaturkontroll og oppdatering virker uten og bruker den aldri.
  **Fortsett uten Skjold-konto** står under **Finn din Skjold Cloud**. **Skjold-konto** nederst på forsiden åpner
  inngangen igjen.
- Studio-sidene bruker Manrope (som fasiten). Resten av Torget bruker Sora og IBM Plex Mono.
- Oppstart, velkomst og innlogging følger systemets lyse eller mørke tema. Resten av Torget har bare mørkt tema.

Skjold OS har ennå ikke Torget i tjenestelista. Da svarer serveren med feil på `/api/pair-start`, og Torget sier
fra og tilbyr å åpne Skjold OS i nettleseren eller fortsette uten konto.

## Hvordan det henger sammen

1. Android-byggene legger APK-ene i utgivelsene `*-android-latest` (se [docs/android.md](../docs/android.md)).
2. Når et bygg er ferdig på `main`, lager `.github/workflows/butikk-katalog.yml` katalogen på nytt:
   [`katalog/lag-katalog.mjs`](katalog/lag-katalog.mjs) leser [`apper.json`](apper.json), finner APK-ene, leser
   pakkenavn, versionCode, versjon og sertifikat med `aapt2` og `apksigner`, og regner ut SHA-256. APK-er som ikke er
   endret, lastes ikke ned på nytt. Den kjører også to ganger i døgnet, for Skjold-appen i `pult-forsterker`
   (den nyeste `app-v…`).
3. `katalog.json` og ikonene (`ikon-*.png`) legges i `butikk-latest`. `.github/workflows/butikk-android.yml` legger
   `SkjoldButikk.apk` i den samme utgivelsen.
4. Appen henter begge katalogene og sammenligner med det som er installert.

### Ny app i Torget

1. Legg den til i [`apper.json`](apper.json) (`utgivelse` er en tagg, eller et prefiks med `*`; `fil` kan ha `*`).
2. Legg ikonkilden i [`verktoy/lag-ikoner.sh`](verktoy/lag-ikoner.sh) og kjør `bash butikk/verktoy/lag-ikoner.sh`.
3. Legg pakkenavnet i `<queries>` i `android/app/src/main/AndroidManifest.xml` (testen sjekker det). Uten det ser
   Torget bare apper med startikon.
4. Legg arbeidsflyten som bygger appen, i `workflow_run` i `butikk-katalog.yml`.

## Utvikling

```bash
node --test butikk/katalog/test/*.test.mjs   # katalogen, apper.json, ikonene og <queries>
cd butikk/android && ./gradlew :kjerne:test  # katalogen og knappene (JVM)
./gradlew :app:assembleRelease               # trenger Android SDK; signeres med den felles nøkkelen i CI
node butikk/merke/lag-merke.mjs              # merket, appikonet og ikoner/torget.png
```

Merket er en handlepose i korall med hank i gull og Skjold-merket (fem stolper) på posen, på en mørk flis (valgt
12.12.2026, tegningen ligger i `docs/produkter/logo/flis.mjs`). Fonter Sora og IBM Plex Mono, gull `#F0C46A`, korall
`#E0705A` på `#0B0B0C`.

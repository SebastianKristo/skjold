# Skjold på Android

Alle Skjold-appene finnes for Android. De ligger som APK-filer under Releases på GitHub, og installeres rett på
telefonen («sideloading»). Du trenger ingen Play-konto. Skjold Stack og Skjold Backup er nettsider, og legges på
startskjermen som app (PWA).

## Installer Skjold Torget først, så resten derfra

**Skjold Torget** er app-butikken for Skjold-appene. Installer den én gang. Derfra installerer og oppdaterer du alle de
andre, og Torget oppdaterer seg selv.

1. Last ned [SkjoldButikk.apk](https://github.com/SebastianKristo/skjold/releases/download/butikk-latest/SkjoldButikk.apk)
   på telefonen og installer den (se [Installer en APK](#installer-en-apk)).
2. Åpne Torget. Første gang ber den deg slå på **Tillat fra denne kilden** for Skjold Torget.
3. Trykk **Installer** ved appene du vil ha. **Oppdater alle** tar alle nye versjoner på én gang.

Åpne Torget én gang etter oppdatering. **Automatisk oppdatering** er på som standard fra Android 12.
Torget ser etter nye versjoner omtrent annenhver time på nett uten datatak, vanligvis Wi-Fi.
Android bestemmer når jobben kan kjøre. Torget oppdaterer bare apper som allerede er installert, og tar seg selv sist.
Hvis en app sist ble installert fra en annen kilde eller Android krever bekreftelse, kan du oppdatere den manuelt i Torget.

Slår du av bryteren på forsiden, eller bruker du en eldre Android-versjon, sjekker Torget én gang i døgnet og varsler
om nye versjoner hvis varsler er tillatt. Er en app på telefonen signert
med en annen nøkkel, sier Torget fra og ber deg avinstallere den én gang (se [under](#appen-ble-ikke-installert)).
Mer i [butikk/README.md](../butikk/README.md).

Vil du heller hente en APK for hånd, finner du lenkene under.

## Last ned

| App | Last ned | Pakke (applicationId) | Bygges av |
|---|---|---|---|
| **Skjold Torget** (app-butikken) | [SkjoldButikk.apk](https://github.com/SebastianKristo/skjold/releases/download/butikk-latest/SkjoldButikk.apk) · [utgivelsen](https://github.com/SebastianKristo/skjold/releases/tag/butikk-latest) – oppdaterer seg selv og de andre appene | `no.kristo.skjold.butikk` | `butikk-android.yml` |
| **Skjold** (enhetene) | [Siste `app-v…` i pult-forsterker](https://github.com/SebastianKristo/pult-forsterker/releases?q=app-v&expanded=true): `skjold-android-app-v….apk` (og `skjold-wear-app-v….apk` for klokka) | `no.kristo.skjold.app` | `pult-forsterker` til overgangen |
| **Skjold Musikk** | [SkjoldMusikk.apk](https://github.com/SebastianKristo/skjold/releases/download/musikk-android-latest/SkjoldMusikk.apk) · [utgivelsen](https://github.com/SebastianKristo/skjold/releases/tag/musikk-android-latest) | `no.kristo.skjold.musikk` | `musikk-android.yml` |
| **Skjold Media** (telefon og nettbrett) | [SkjoldMedia.apk](https://github.com/SebastianKristo/skjold/releases/download/media-android-latest/SkjoldMedia.apk) · [utgivelsen](https://github.com/SebastianKristo/skjold/releases/tag/media-android-latest) | `no.kristo.skjold.media` | `media-android.yml` |
| **Skjold Media** (Android TV) | [SkjoldMediaTV.apk](https://github.com/SebastianKristo/skjold/releases/download/media-android-latest/SkjoldMediaTV.apk) – se [media/docs/ANDROID-TV.md](../media/docs/ANDROID-TV.md) | `no.kristo.skjold.media.tv` | `media-android.yml` |
| **Skjold Bilder** | [SkjoldBilder.apk](https://github.com/SebastianKristo/skjold/releases/download/bilder-android-latest/SkjoldBilder.apk) · [utgivelsen](https://github.com/SebastianKristo/skjold/releases/tag/bilder-android-latest) | `no.kristo.skjold.bilder` | `bilder-app.yml` |
| **Skjold Drive** | [SkjoldDrive.apk](https://github.com/SebastianKristo/skjold/releases/download/drive-android-latest/SkjoldDrive.apk) · [utgivelsen](https://github.com/SebastianKristo/skjold/releases/tag/drive-android-latest) | `no.kristo.skjold.drive` | `drive-app.yml` |
| **Skjold Dokument** | [SkjoldDokument.apk](https://github.com/SebastianKristo/skjold/releases/download/kontor-dokument-android-latest/SkjoldDokument.apk) | `no.kristo.skjold.dokument` | `kontor-app.yml` |
| **Skjold Regneark** | [SkjoldRegneark.apk](https://github.com/SebastianKristo/skjold/releases/download/kontor-regneark-android-latest/SkjoldRegneark.apk) | `no.kristo.skjold.regneark` | `kontor-app.yml` |
| **Skjold Presentasjon** | [SkjoldPresentasjon.apk](https://github.com/SebastianKristo/skjold/releases/download/kontor-presentasjon-android-latest/SkjoldPresentasjon.apk) | `no.kristo.skjold.presentasjon` | `kontor-app.yml` |
| **Skjold Skriv** | [SkjoldSkriv.apk](https://github.com/SebastianKristo/skjold/releases/download/skriv-android-latest/SkjoldSkriv.apk) · [utgivelsen](https://github.com/SebastianKristo/skjold/releases/tag/skriv-android-latest) | `no.kristo.skjold.skriv` | `skriv-android.yml` |
| **Skjold Notat** | [SkjoldNotat.apk](https://github.com/SebastianKristo/skjold/releases/download/notat-android-latest/SkjoldNotat.apk) · [utgivelsen](https://github.com/SebastianKristo/skjold/releases/tag/notat-android-latest) | `no.kristo.skjold.notat` | `notat-android.yml` |
| **Skjold Huske** | [SkjoldHuske.apk](https://github.com/SebastianKristo/skjold/releases/download/huske-android-latest/SkjoldHuske.apk) · [utgivelsen](https://github.com/SebastianKristo/skjold/releases/tag/huske-android-latest) | `no.kristo.skjold.huske.mobil` | `huske-android.yml` |
| **Skjoldlab**, **Skjold Kalender** og den eldre **Skjold Huske** (og klokka) | [Skjoldlab.apk](https://github.com/SebastianKristo/skjold/releases/download/lab-android-latest/Skjoldlab.apk) · [SkjoldKalender.apk](https://github.com/SebastianKristo/skjold/releases/download/lab-android-latest/SkjoldKalender.apk) · [SkjoldHuske.apk](https://github.com/SebastianKristo/skjold/releases/download/lab-android-latest/SkjoldHuske.apk) · [utgivelsen](https://github.com/SebastianKristo/skjold/releases/tag/lab-android-latest) | `no.kristo.finanshub`, `no.kristo.kalender`, `no.kristo.skjold.huske`, `no.kristo.finanshub.wear` | `lab-android.yml` |
| **Skjold Bifrost** (nettleseren) | [SkjoldBifrost.apk](https://github.com/SebastianKristo/skjold/releases/download/nettleser-android-latest/SkjoldBifrost.apk) · [utgivelsen](https://github.com/SebastianKristo/skjold/releases/tag/nettleser-android-latest) – oppdaterer seg selv, se [nettleser/android/README.md](../nettleser/android/README.md) | `no.kristo.skjold.nettleser` | `nettleser-android.yml` |
| **Skjold Ikoner** (ikonpakke for launcheren) | [SkjoldIkoner.apk](https://github.com/SebastianKristo/skjold/releases/download/ikoner-android-latest/SkjoldIkoner.apk) · [utgivelsen](https://github.com/SebastianKristo/skjold/releases/tag/ikoner-android-latest) – se [ikoner/README.md](../ikoner/README.md) | `no.kristo.skjold.ikoner` | `ikoner-android.yml` |
| **Skjold Hugin** (RSS-leser for egen server, eller uten server) | [SkjoldHugin.apk](https://github.com/SebastianKristo/skjold/releases/download/hugin-android-latest/SkjoldHugin.apk) · [utgivelsen](https://github.com/SebastianKristo/skjold/releases/tag/hugin-android-latest) – se [hugin/README.md](../hugin/README.md) | `no.skjold.hugin` | `hugin-android.yml` |
| **Skjold Torden** (været for stedene dine, data fra MET Norway) | [SkjoldTorden.apk](https://github.com/SebastianKristo/skjold/releases/download/torden-android-latest/SkjoldTorden.apk) · [utgivelsen](https://github.com/SebastianKristo/skjold/releases/tag/torden-android-latest) | `no.kristo.skjold.torden` | `torden-android.yml` |
| **Skjold Stack** | Nettsiden som app: [se under](#skjold-stack-og-skjold-backup-som-app) | – | – |
| **Skjold Backup** | Nettsiden som app: [se under](#skjold-stack-og-skjold-backup-som-app) | – | – |

Utgivelsene `*-android-latest` byttes ut ved hvert nytt bygg fra `main`, så lenkene peker alltid på siste versjon.
Byggnummeret står i tittelen («bygg 3637089») og er det samme som versjonskoden Android viser under
Innstillinger → Apper.

Appene spør etter adressen til serveren din første gang (Skjold Musikk, Media, Bilder, Drive, Kontor, Skriv og Notat).
Skjold Bifrost (nettleseren) trenger ingen server; synken går gjennom Skjold Cloud.
Hjemme kan du bruke vanlig http, for eksempel `http://192.168.1.20:8484`.

## Installer en APK

1. Åpne lenken over **på telefonen** og last ned APK-fila.
2. Trykk på fila i varselet eller i **Filer → Nedlastinger**.
3. Første gang spør Android om nettleseren (eller Filer) får installere ukjente apper. Trykk **Innstillinger**, slå på
   **Tillat fra denne kilden**, og gå tilbake.
4. Trykk **Installer**. Play Protect kan si at appen er ukjent: velg **Installer likevel** (appene er ikke i Play-butikken).

**Oppdatering:** last ned den nye APK-en og installer den på samme måte. Innlogging og innstillinger blir med, så lenge
appen er signert med samme nøkkel (se under).

Fra en datamaskin med `adb`: `adb install -r SkjoldDrive.apk`.

## «Appen ble ikke installert»

Den vanligste grunnen er at appen på telefonen er signert med **en annen nøkkel** enn den nye. Android godtar bare
oppdateringer med samme nøkkel. Det skjer når

- du har en utgave fra et gammelt repo (`skjold-klang`, `latex-editor`, `notat-program`) eller fra før den felles
  nøkkelen kom på plass,
- release-nøkkelen ble lagt inn etter at du installerte et bygg med reservenøkkelen.

**Løsning:** avinstaller appen én gang (hold på ikonet → **Avinstaller**), og installer den nye. Du må logge inn på nytt;
ingenting forsvinner fra serveren. Etter det går oppdateringene rett inn.

Andre grunner:

- **Eldre versjon:** du prøver å installere et bygg med lavere byggnummer enn det du har. Last ned den siste.
- **Fila er ødelagt:** nedlastingen ble avbrutt. Last den ned på nytt.
- **Lite plass** på telefonen.

### Nye pakkenavn (30.11.2026)

Noen apper har fått pakkenavnet `no.kristo.skjold.<app>`. Android ser dem som nye apper, så den gamle blir liggende ved
siden av. Avinstaller den gamle:

| App | Gammelt pakkenavn | Nytt |
|---|---|---|
| Skjold Media (telefon) | `no.skjold.app` | `no.kristo.skjold.media` |
| Skjold Media (TV) | `no.skjold.tv` | `no.kristo.skjold.media.tv` (`tools/tv.sh installer` fjerner den gamle selv) |
| Skjold Skriv | `app.kobling.mobile` | `no.kristo.skjold.skriv` |
| Skjold Notat | `no.kristo.marg` | `no.kristo.skjold.notat` |

Skjold Musikk har `no.kristo.skjold.musikk`, som iPhone-appen (før 30.11.2026: `no.kristo.skjoldklang`; den gamle appen må avinstalleres én gang).

**Oppdatering inne i Skjold Musikk** (Innstillinger → Appen → Oppdatering) henter APK-en via serveren fra
`musikk-android-latest` her (`musikk/server/src/androidApp.ts`). Repoet er offentlig, så serveren trenger ingen GitHub-nøkkel.
`android-latest` i `skjold-klang` brukes bare som reserve, og bare når en nøkkel er lagt inn. Byggene herfra er signert
med den felles nøkkelen, de fra `skjold-klang` med nøkkelen der. Første gang appen går fra et bygg fra `skjold-klang` til
et herfra, må den avinstalleres én gang. Serveren må ha en versjon med denne endringen (imaget
`ghcr.io/sebastiankristo/skjold/musikk`).

**Skjoldlab og Skjold Kalender** ser etter oppdateringer via serveren (`lab/server/app-update.js`), som leser utgivelsene
`lab-vX.Y.Z` her (`lab-release.yml`), med de gamle i `torskenes-verden` som reserve. Byggene herfra (`lab-v*` og
`lab-android-latest`) er signert med den felles nøkkelen, de fra `torskenes-verden` med nøkkelen der. Første gang appen går
fra en versjon fra `torskenes-verden` til en herfra, må den avinstalleres én gang (Android godtar ikke en ny nøkkel).

## Skjold Stack og Skjold Backup som app

Stack og Backup er nettsider, men kan legges på startskjermen som en egen app (PWA): eget ikon, eget vindu uten
adressefelt, og en enkel side med «Prøv igjen» når du er uten kontakt.

1. Åpne Stack eller Backup i **Chrome** på telefonen, med **https**: Skjold-adressen (for eksempel
   `https://stack.eksempel.no`) eller din egen proxy med sertifikat.
2. Trykk **Legg til på startskjermen** nederst på siden, eller **⋮ → Installer app / Legg til på startskjermen**.

På vanlig http (`http://192.168.1.20:7575`) lar ikke Chrome deg installere siden som app; da blir det bare et
bokmerke på startskjermen som åpnes i nettleseren.

Service workeren (`sw.js`) lagrer bare skallet på telefonen: skrifter, skript, ikoner og «ingen kontakt»-siden.
API-et (`/api/…`) og selve siden hentes alltid fra serveren, så ingen data eller innlogging lagres i cachen.

**Hvorfor ikke en egen APK?** Et Android-skall (Capacitor med en serveradresse du skriver inn) ville bare vist den samme
nettsiden i en WebView, og mistet det som virker i Chrome: nedlasting av filer ved gjenoppretting i Backup, passkeys,
og «Logg inn med Skjold» (som går via `hjem.skjold-lab.com`). Chrome lager dessuten en ekte app (WebAPK) med eget ikon
når du installerer siden. PWA-en er derfor enklere og mer robust.

## Signeringsnøkkelen (for eieren)

Alle Android-appene signeres med **samme nøkkel**. Arbeidsflytene bruker `.github/actions/android-signering`, som leser
fire GitHub Secrets:

| Hemmelighet | Innhold |
|---|---|
| `ANDROID_KEYSTORE_BASE64` | nøkkelfila (`.jks`) som base64 |
| `ANDROID_KEYSTORE_PASSORD` | passordet til fila |
| `ANDROID_KEY_ALIAS` | navnet på nøkkelen (`skjold`) |
| `ANDROID_KEY_PASSORD` | passordet til nøkkelen (det samme) |

Lag nøkkelen én gang på Macen:

```bash
bash scripts/lag-android-nokkel.sh
```

Skriptet spør etter et sterkt passord, lagrer nøkkelen i `~/Skjold-nokler/skjold-android.jks` (aldri i repoet),
legger base64-teksten på utklippstavla og skriver ut nøyaktig hvilke hemmeligheter du skal legge inn
(Settings → Secrets and variables → Actions). Ta vare på fila og passordet i passordbehandleren: mister du dem, må alle
avinstallere appene én gang.

**Uten hemmelighetene** bygges appene likevel. Da lages en **reservenøkkel** første gang, og den huskes i Actions-cachen
(samme nøkkel for alle appene i repoet), så nye bygg kan installeres over de gamle. Jobbsammendraget sier tydelig fra om
at release-nøkkelen mangler. Reservenøkkelen er bare for å komme i gang:

- GitHub sletter en cache som ikke er brukt på 7 dager. Da lages en ny reservenøkkel, og appene må avinstalleres én gang.
- Den er ikke hemmelig: repoet er offentlig, og cachen kan leses av arbeidsflyter i pull requests.

Hver jobb sjekker den ferdige APK-en (`.github/android/sjekk-apk.sh`): riktig nøkkel, pakkenavn og byggnummer.
Fingeravtrykket til sertifikatet (SHA-256) står i jobbsammendraget, så du kan se at alle appene har samme nøkkel.

Den gamle hemmeligheten (en `debug.keystore` i `ANDROID_KEYSTORE_BASE64` uten passord-hemmelighetene) virker fortsatt:
da brukes Androids standardpassord. Bytt den ut med en ekte nøkkel.

**Byggnummer:** `versionCode` er antall minutter siden 1.1.2020 (settes av `android-signering`). Det stiger alltid, også
på tvers av repoer, og er høyere enn de gamle byggnumrene (`github.run_number`).

**Hvordan signeringen virker:** Gradle-bygget får `--init-script .github/android/skjold-android.gradle`. Det setter
signeringen, byggnummeret og eventuelt pakkenavnet (`SKJOLD_APP_ID`) etter at appens egen `build.gradle` har kjørt.
Det virker likt for Expo (prebuild), Capacitor og vanlige Gradle-prosjekter, uten endringer i koden som hentes fra de
gamle repoene.

## Arbeidsflytene

| Arbeidsflyt | Kjører ved endring i | Utgivelse |
|---|---|---|
| `musikk-android.yml` | `musikk/app/` | `musikk-android-latest` |
| `media-android.yml` | `media/apps/android/` | `media-android-latest` |
| `bilder-app.yml` | `bilder/app/` | `bilder-android-latest` |
| `drive-app.yml` | `drive/app/` | `drive-android-latest` |
| `kontor-app.yml` | `kontor/app/`, `drive/app/src/core/` | `kontor-dokument-android-latest`, `kontor-regneark-android-latest`, `kontor-presentasjon-android-latest` |
| `skriv-android.yml` | `skriv/apps/mobile/`, `skriv/apps/web/`, `skriv/packages/` | `skriv-android-latest` |
| `notat-android.yml` | `notat/` (ikke `notat/server/`) | `notat-android-latest` |
| `lab-android.yml` | `lab/apps/android/`, `lab/shared/testvektorer/`, `lab/shared/schemas/` | `lab-android-latest` (`Skjoldlab.apk`, `SkjoldKalender.apk`, `SkjoldHuske.apk`, `SkjoldlabWear.apk`) |
| `lab-release.yml` | tagg `lab-vX.Y.Z` | `lab-vX.Y.Z` (`FinansHub-X.Y.Z.apk`, `Kalender-X.Y.Z.apk`, `HomelabWear-X.Y.Z.apk`; filnavnene leses av serveren) |
| `nettleser-android.yml` | `nettleser/android/`, `nettleser/utvidelse/lib/` | `nettleser-android-latest` (`SkjoldBifrost.apk` og `versjon.json`) |
| `butikk-android.yml` | `butikk/android/` | `butikk-latest` (`SkjoldButikk.apk`) |
| `ikoner-android.yml` | `ikoner/` | `ikoner-android-latest` (`SkjoldIkoner.apk`) |
| `torden-android.yml` | `torden/apps/android/` | `torden-android-latest` (`SkjoldTorden.apk`) |
| `butikk-katalog.yml` | Når et av byggene over er ferdig på `main`, `butikk/apper.json`, to ganger i døgnet | `butikk-latest` (`katalog.json` og ikonene) |

Alle kan også startes for hånd (Actions → arbeidsflyten → Run workflow). Utgivelsene lages bare fra `main`.
Skjold-appen for enhetene (`skjold/android`) bygges fortsatt i `pult-forsterker` og flyttes hit i trinn 2
(se [MIGRERING.md](MIGRERING.md)).

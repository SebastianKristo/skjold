# Skjold Torget

App-butikken for Skjold-appene på Android. Installer Torget én gang, så installerer og oppdaterer du alle de andre
derfra. Torget oppdaterer også seg selv. Vår egen kode (MIT).

<img src="merke/skjold-torget-1024.png" width="96" alt="Skjold Torget">

| | |
|---|---|
| Appnavn | Skjold Torget |
| Pakke | `no.kristo.skjold.butikk` |
| Last ned | [SkjoldButikk.apk](https://github.com/SebastianKristo/skjold/releases/download/butikk-latest/SkjoldButikk.apk) (se [docs/android.md](../docs/android.md) for hvordan du installerer en APK) |
| Katalogen | [katalog.json](https://github.com/SebastianKristo/skjold/releases/download/butikk-latest/katalog.json) i samme utgivelse |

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

## Hvordan det henger sammen

1. Android-byggene legger APK-ene i utgivelsene `*-android-latest` (se [docs/android.md](../docs/android.md)).
2. Når et bygg er ferdig på `main`, lager `.github/workflows/butikk-katalog.yml` katalogen på nytt:
   [`katalog/lag-katalog.mjs`](katalog/lag-katalog.mjs) leser [`apper.json`](apper.json), finner APK-ene, leser
   pakkenavn, versionCode, versjon og sertifikat med `aapt2` og `apksigner`, og regner ut SHA-256. APK-er som ikke er
   endret, lastes ikke ned på nytt. Den kjører også to ganger i døgnet, for Skjold-appen i `pult-forsterker`
   (den nyeste `app-v…`).
3. `katalog.json` og ikonene (`ikon-*.png`) legges i `butikk-latest`. `.github/workflows/butikk-android.yml` legger
   `SkjoldButikk.apk` i den samme utgivelsen.
4. Appen henter `katalog.json` og sammenligner med det som er installert.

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

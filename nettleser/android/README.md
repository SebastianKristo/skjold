# Skjold Bifrost for Android

Den private nettleseren fra Skjold Lab på Android. Faner, private faner, bokmerker, historikk og synk med Skjold Cloud,
kryptert fra ende til ende, akkurat som på Mac og PC.

**Bygger på GeckoView fra Mozilla** (Firefox-motoren). Skjold Bifrost er ikke laget eller støttet av Mozilla. GeckoView
er fri programvare under Mozilla Public License 2.0. Firefox er et varemerke for Mozilla Foundation.

| | |
|---|---|
| Appnavn | Skjold Bifrost |
| Pakke | `no.kristo.skjold.nettleser` |
| Last ned | [SkjoldBifrost.apk](https://github.com/SebastianKristo/skjold/releases/download/nettleser-android-latest/SkjoldBifrost.apk) (se [docs/android.md](../../docs/android.md) for hvordan du installerer en APK) |
| Bygges av | `.github/workflows/nettleser-android.yml` → utgivelsen `nettleser-android-latest` |

## Hva appen kan

- **Faner** og **private faner** (glemmes når de lukkes, synkes aldri), faneoversikt, tilbake/fram/last inn, del.
- **Adressefeltet nederst** (nær tommelen), eller øverst (Innstillinger → Utseende og søk).
- **Startsiden** (ny fane), i samme ånd som Googles nye fane: stort merke i midten, en bred søkepille, en rad med runde
  snarveier (bokmerkene i «Verktøylinje», ellers de mest besøkte sidene), klokka, og rutenettknappen øverst til høyre
  med **Skjold-tjenestene** (Musikk, Media, Bilder, Drive, Kontor, Skriv, Notat, Glimt, Stack, Backup, Cloud og Konto;
  samme liste og logoer som appvelgeren i `drive/server/src/appvelger.ts`). Adressene til tjenestene legger du inn i
  Innstillinger. Under: **«Faner på de andre enhetene dine»**.
- **Søk** med Google (standard) eller DuckDuckGo.
- **Bokmerker** og **historikk** (søk, slett én, tøm).
- **Synk med Skjold Cloud** etter [docs/KONTRAKT.md](../docs/KONTRAKT.md): kobling med kode, synkfrase, bokmerker
  (treveis-fletting), historikk (de siste 3000) og faner.
- **Oppdaterer seg selv** (se under).
- Nedlastinger til Nedlastinger-mappen, dialoger fra nettsidene (varsel, bekreft, valglister), fullskjerm for video,
  og lenker fra andre apper (kan velges som standard nettleser).

## Personvern

Som skrivebordsversjonen (`nettleser/firefox/skjold.cfg`), satt i GeckoView (`app/…/motor/Motor.kt`):

- Streng sporingsbeskyttelse (også kryptoutvinning, fingeravtrykk og sporing i e-post), informasjonskapsler delt opp per
  nettsted, sporingsparametre fjernet fra adresser, Global Privacy Control.
- Beskyttelse mot fingeravtrykk (Fingerprinting Protection) for alle mål, med de samme unntakene som på Mac og PC
  (`+AllTargets,-CSSPrefersColorScheme,-JSDateTimeUTC,-JSLocale,-CanvasImageExtractionPrompt`), også i private faner.
- Bare HTTPS, kryptert DNS via Quad9, mørkt innhold, ingen innebygd passordlagring.

GeckoView endrer API-et litt mellom versjoner. Det som er nytt eller har skiftet navn, settes med refleksjon og hoppes
over hvis det ikke finnes. **Innstillinger → Personvern** viser hva som faktisk er slått på i motoren.
Den daglige nye nøkkelen for støyen (`privacy.resistFingerprinting.randomization.daily_reset.*`) finnes ikke i
GeckoView-API-et. Den kan ikke settes herfra.

## Synk

1. Innstillinger → **Koble til Skjold Cloud**. Appen viser en kode og åpner `https://hjem.skjold-lab.com/nettleser/koble?kode=…`.
   Logg inn og trykk **Koble til**. Appen spør etter tokenet hvert 2. sekund.
2. **Velg synkfrase** (første enhet) eller **skriv synkfrasen** (de andre). Frasen blir til en nøkkel
   (PBKDF2-SHA256, 310 000 runder) og glemmes. Nøkkelen og tokenet lagres kryptert med en nøkkel i Android Keystore
   (`data/Hvelv.kt`). Ingenting av dette tas med i sikkerhetskopier.
3. Synken går ved oppstart, hvert 5. minutt mens appen er åpen, litt etter at bokmerker eller faner endres, og når
   appen legges bort (fanene).

Kryptering, fletting og Skjold Cloud-klienten ligger i `kjerne/` (ren Kotlin, ingen Android). Den gir nøyaktig samme
nøkkel og blokker som `nettleser/utvidelse/lib/kjerne.js`:

- `kjerne/lag-testvektorer.mjs` lager `kjerne/src/test/resources/testvektorer.json` med Node-koden (nøkler, blokker og
  fletting). JUnit-testene sjekker at Kotlin gir det samme.
- `fraKotlin` i samme fil er blokker laget av Kotlin. `nettleser/utvidelse/test/android.test.js` sjekker at Node kan
  lese dem. Lag en ny med `./gradlew :kjerne:test -DlagKotlinVektor=true` (se `KryptoTest.lag_kotlin_vektor`).

Nye bokmerker fra telefonen legges i «Andre» (som «Mobil» i Firefox). Snarveier du legger til på startsiden, legges i
«Verktøylinje».

## Oppdatering inne i appen

Arbeidsflyten legger `SkjoldBifrost.apk` og `versjon.json` i utgivelsen `nettleser-android-latest`:

```json
{ "versjonskode": 3637089, "versjon": "1.0.3637089", "apk": "https://github.com/…/SkjoldBifrost.apk", "sha256": "…" }
```

`versjonskode` er byggnummeret (minutter siden 1.1.2020, fra `.github/actions/android-signering`), det samme som
`versionCode` i APK-en. Appen sjekker fila ved oppstart (høyst hver 6. time) og når du trykker
**Se etter oppdatering**. Finnes en nyere versjon, står det **Ny versjon klar** på startsiden og i Innstillinger.
**Oppdater** laster ned APK-en, sjekker SHA-256 og gir den til Androids pakkeinstallerer (PackageInstaller). Første gang
spør Android om Skjold Bifrost får installere apper. Virker ikke PackageInstaller, åpnes APK-en med installereren via
FileProvider i stedet.

## Bygge

```bash
cd nettleser/android
./gradlew :kjerne:test                 # testene (bare JVM, ingen Android SDK)
./gradlew :app:assembleDebug           # trenger Android SDK og nett til maven.mozilla.org (GeckoView)
node kjerne/lag-testvektorer.mjs       # nye testvektorer fra kjerne.js (fra nettleser/android)
python3 verktoy/lag-ikon.py            # det adaptive ikonet fra nettleser/merke/merke.svg
```

GeckoView-versjonen er `+` (nyeste utgivelse) i `gradle/libs.versions.toml`. Jobbsammendraget i arbeidsflyten viser
hvilken som ble brukt. Lås den der hvis en ny GeckoView skulle bryte bygget.

Skriftene (Sora og IBM Plex Mono, SIL Open Font License) er de samme som i utvidelsen, gjort om fra `.woff2` til `.ttf`
(Android leser ikke woff2). Logoene til Skjold-tjenestene er kopiert fra `drive/web/public/logo/`, `drive/merke/`,
`glimt/merke/` og `kontor/merke/`.

| Mappe | Hva |
|---|---|
| `kjerne/` | Kryptering (`Krypto.kt`), innholdet i blokkene (`Innhold.kt`), fletting (`Flett.kt`), Skjold Cloud-klienten (`Sky.kt`), synkrunden (`Synk.kt`), `versjon.json` (`Oppdatering.kt`) og testene |
| `app/…/motor/` | GeckoView: motoren og personvernet (`Motor.kt`), fanene og delegatene (`Faner.kt`), dialoger og nedlastinger |
| `app/…/data/` | Lagring på telefonen (`Lager.kt`) og Keystore-hvelvet (`Hvelv.kt`) |
| `app/…/synk/` | Kobling, synkfrase og når synken kjører |
| `app/…/oppdatering/` | Oppdatering inne i appen |
| `app/…/ui/` | Skjermene (Compose): hovedskjermen og adressefeltet, startsiden, fanene, bokmerker, historikk og innstillinger |

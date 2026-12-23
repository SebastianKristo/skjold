# Publiser Skjold Klang for iPhone og iPad (Xcode)

`app/ios/` er et ferdig Xcode-prosjekt laget med `expo prebuild`. Bundle-ID-en er
`no.kristo.skjold.musikk`, og prosjektet har bakgrunnslyd, låseskjermkontroller, iPad-støtte,
lokal nettverkstilgang (http til serveren hjemme) og alle ti alternative app-ikoner.

## Dette trenger du

- En Mac med nyeste Xcode (fra App Store)
- Node 22 og CocoaPods: `brew install node@22 cocoapods`
- Apple Developer Program (betalt medlemskap) for TestFlight og App Store

## 1. Gjør klar prosjektet

```bash
cd app
npm ci
cd ios && pod install && cd ..
open ios/SkjoldKlang.xcworkspace      # åpne .xcworkspace, ikke .xcodeproj
```

> Endrer du `app.config.ts` (navn, ikoner, tillatelser, bundle-ID), lag prosjektet på nytt:
> `npx expo prebuild --platform ios --clean && cd ios && pod install`

## 2. Signering

1. Velg prosjektet **SkjoldKlang** i venstremenyen, deretter target **SkjoldKlang** og fanen **Signing & Capabilities**.
2. Kryss av for **Automatically manage signing** og velg ditt **Team**. (Kjører du `bash app/scripts/sett-team.sh` etter `pod install`, settes Team på alle målene – appen, widgeten og Apple Watch – automatisk. Team ID lagres i `~/.skjold-team`.)
3. Vil du ha en annen bundle-ID enn `no.kristo.skjold.musikk`, bytt `BUNDLE_ID` i `app/app.config.ts`
   og kjør prebuild på nytt *før* første opplasting. Den kan ikke endres etterpå.

## 3. Test på egen iPhone

- Koble til iPhonen, velg den øverst i Xcode, og trykk **Run** (⌘R).
- Debug-bygg trenger Metro: kjør `npx expo start` i `app/` samtidig.
- For en frittstående test uten Metro: **Product → Scheme → Edit Scheme → Run → Build Configuration: Release**.

## 4. Last opp til App Store Connect

1. Gå til [App Store Connect](https://appstoreconnect.apple.com) → **Apper → +** → **Ny app**.
   Plattform iOS, bundle-ID `no.kristo.skjold.musikk`, og et navn (App Store-navnet må være unikt).
2. I Xcode: velg **Any iOS Device (arm64)** som mål, deretter **Product → Archive**.
3. Organizer åpner seg: **Distribute App → App Store Connect → Upload**.
4. For manuell opplasting kjører du `xcrun agvtool new-version -all "$(node ../scripts/iosBuild.cjs)"`
   fra `musikk/app/ios` **før arkivering**. Vent til neste minutt mellom bygg. TestFlight-jobben gjør dette automatisk.
   Bruk dagnummer, time og minutt i UTC. Google Cast 4.8.6 kan krasje ved enhetssøk hvis ett ledd i
   `CFBundleVersion` overstiger seks sifre. Etter `pod install` kan du kontrollere formatet med
   `bash scripts/testCastVersion.sh` fra `musikk/app` med en iPhone-simulator i gang på Apple Silicon.

## 5. TestFlight til eget bruk (anbefalt)

**Automatisk fra GitHub:** arbeidsflyten **Musikk – TestFlight** i skjold-repoet
(`.github/workflows/musikk-testflight.yml`) bygger og laster opp hver gang `musikk/app/` endres på `main`, og deler
bygget ut til de interne testgruppene. Du kan også starte den for hånd under Actions. Byggnummeret er tidspunktet
(ååMMddTTmm), som i Xcode, så det blir alltid høyere enn forrige opplasting. **Musikk – TestFlight-status** deler ut et
bygg på nytt uten å bygge.

Etter opplasting: App Store Connect → appen → **TestFlight** → legg deg selv til under
**Internal Testing**. Installer **TestFlight**-appen på iPhone/iPad og last ned Skjold Klang derfra.
Interne testere får byggene uten App Review. Hvert TestFlight-bygg utløper etter 90 dager,
så last opp et nytt ved behov.

På en Mac med Apple Silicon kan du installere iPad-versjonen av appen fra TestFlight og App Store.
Det er den enkleste «Mac-appen».

## 6. Ekte App Store-versjon

Apple avviser apper som kan laste ned musikk fra tredjeparter som YouTube (App Review-retningslinje 5.2.3).
Bygg derfor App Store-versjonen uten Yubal:

```bash
cd app
echo "EXPO_PUBLIC_STORE_BUILD=1" > .env.production   # skjuler Yubal og YouTube Music-søk
# arkiver og last opp som i steg 4, med nytt byggnummer
rm .env.production                                   # tilbake til full versjon for eget bruk
```

Før innsending:

- **Beta App Review Information** – prøv «Prøv demo» fra velkomstskjermen uten konto på et rent bygg.
  Lokale spor, podkast og innstillinger finnes i pakken. Demoen simulerer Skjold S1 og lagrer ingen endringer etter avslutning.
  Ekte serversynkronisering, nedlasting og nettverksutstyr krever separat testtilgang. Hvis disse funksjonene skal testes,
  oppgi en offentlig tilgjengelig demoserver med klarert innhold og en egen testkonto i Apples innloggingsfelt.
  Forslag til merknad på engelsk for bygg med demo:

  > Tap “Prøv demo” (Try demo) at the top left of the welcome screen. No account is needed for this mode.
  > Tap a track to play it. Use Bibliotek for favorites and playlists, Media for a podcast and listening stats,
  > Søk for search, and Skjold for simulated speaker controls and a local stereo test.
  > Tap “Avslutt demo” to reset the demo. Live server connections, server downloads and physical network devices
  > are outside the local demo.

- **App Privacy:** Appen sender ingen data til deg som utvikler. Den snakker bare med brukerens egen
  server, så «Data Not Collected» er riktig.
- **Eksportkontroll** er allerede besvart i appen (`ITSAppUsesNonExemptEncryption = false`).
- Skjermbilder: 6,9″ iPhone og 13″ iPad.

## Vanlige problemer

| Problem | Løsning |
|---|---|
| `pod install` feiler | `cd ios && pod repo update && pod install` |
| «No signing certificate» | Logg inn med Apple-ID under Xcode → Settings → Accounts |
| Appen finner ikke serveren hjemme | Bruk http://IP:4747, og godta «Lokalt nettverk»-spørsmålet første gang |
| Lyden stopper i bakgrunnen | Sjekk at Background Modes → Audio er på under Signing & Capabilities (skal være det fra før) |

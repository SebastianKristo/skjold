# skjold-tillit

Lar en app bruke Skjold-serverens eget sertifikat på hjemmenettet, uten at brukeren installerer noe på telefonen.

- Bare de adressene appen oppgir låses, og bare private IPv4-adresser og `skjold.local` tas imot.
- På en låst adresse godtas bare sertifikater fra den lagrede utstederen. Navnet og gyldigheten kontrolleres som ellers.
- Alle andre adresser går til systemets vanlige kontroll. Kontrollen kan ikke slås av.
- Stemmer ikke sertifikatet, stopper tilkoblingen før noe er sendt. `tillitAvvist()` forteller om det har skjedd.
- Uten lås endres ingenting.

## Bruk

```ts
import { settTillit, tillitAvvist } from '../modules/skjold-tillit';

// Ved oppstart, før første kall til serveren, og når adressene eller utstederen endres:
settTillit(['192.168.1.20'], { pin: 'sha256:…', der: '…base64…' });

// Når brukeren glemmer serveren:
settTillit([], null);
```

`pin` og `der` er utstederen fra Skjold OS: hent `/skjold-ca.crt` fra den offentlige adressen, og godta den bare når
kjennemerket er likt `trust.pin` i svaret på `/api/pair-claim`. `src/innlogging/index.ts` (`hentUtsteder`) viser hvordan.
Appen lagrer begge i sikkert lager. Modulen lagrer ingenting.

## Hva den dekker

| | iPhone og iPad | Android |
|---|---|---|
| API, bilder, nedlastinger | alle `NSURLSession` med delegat, og `sharedSession` | alt som bruker systemets `TrustManagerFactory` (OkHttp, `HttpsURLConnection`) |
| Avspilling | `AVURLAsset` (AVPlayer) | ExoPlayer med OkHttp |
| Når den starter | `+load` | en `ContentProvider`, før `Application.onCreate` |

## Bruk i andre apper

- **Expo (React Native):** kopier mappa til `modules/skjold-tillit`. Den kobles til av seg selv. Kjør `pod install` på Mac.
- **SwiftUI og Capacitor på iPhone:** ta med `ios/SkjoldTillit.h` og `ios/SkjoldTillit.m` i appmålet, og importer `.h` i
  brofila. Kall `SkjoldTillit.sett(verter:der:pin:)`. `SkjoldTillitModule.swift` trengs bare i Expo.
- **Kotlin og Capacitor på Android:** ta med mappa `no/kristo/skjold/tillit`, `<provider>` fra `AndroidManifest.xml` og regelen i
  `consumer-rules.pro`. Kall `Tillit.sett(verter, der, pin)`. `expo/modules/skjoldtillit` trengs bare i Expo.
- **WebView dekkes ikke.** Sider i WKWebView og Android WebView har sin egen kontroll.

Appen må selv sørge for at låsen settes før første kall, og at `der` kommer fra en vanlig sikker adresse.

## Kjente grenser

- Chromecast, AirPlay-video og andre høyttalere som henter lyden selv, kjenner ikke utstederen. De trenger den offentlige adressen.
- En server som alt er godkjent, kan gjenoppta økten sin en kort stund etter at låsen er fjernet. En annen server kan det ikke.
- Utvidelser (widget, klokke) er egne programmer og har ikke låsen.

## Tester

`android/src/test` kjøres med `./gradlew :skjold-tillit:testDebugUnitTest` i `android/` etter `expo prebuild`.

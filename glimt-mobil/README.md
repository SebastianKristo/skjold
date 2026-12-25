# Glimt for iPhone, iPad og Android

Glimt er en interaktiv Expo 55-prototype med norsk grensesnitt. Åpne Skjermtest.html i mappen over for å sammenligne skjermstørrelser. Mobil.html viser iPhone. Du kan også dra den utpakkede Glimt.app til en startet iPhone i Simulator på en Apple Silicon-Mac. Simulatorpakken er ikke signert for fysiske telefoner.

## Prøv funksjonene

- På telefonen trykker du på Glimt øverst. På nettbrett trykker du på modellnavnet i skrivefeltet for å velge en lokal modell eller en skymodell. Tilkoblinger styrer hvilke leverandører som vises.
- Åpne skyen ved skrivefeltet og velg Kalender. Skriv «Hva har jeg i kalenderen?» og lagre svaret med bokmerket. Still et nytt spørsmål og åpne det første svaret fra Bibliotek.
- Bruk menyen øverst til venstre for å søke, feste, endre navn, slette eller opprette en midlertidig samtale.
- Med plussknappen kan du velge eksempelvedlegg. Lydbølgeknappen viser et redigerbart taleeksempel.
- Åpne innstillingene via tannhjulet eller profilen i sidepanelet og velg Utseende for å endre tema, tekststørrelse, vibrasjon eller lysring. Systemvalget for redusert bevegelse respekteres.
- De fire fanene nederst eller i sidemenyen åpner Chat, Tjenester, Code og Bibliotek.

## Aktivitet

Velg «Hva skjer i dag?» på startsiden for å se et animert kalenderoppslag. Trykk på statusen for å vise eller skjule trinnene. Pilen ved skrivefeltet hopper til det ferdige eksempelsvaret. Trykk på tidsangivelsen eller «Vis aktivitet» over svaret for å se oversikten igjen.

Under Innstillinger → Samtaler velger du «Vis trinn» eller «Kompakt». Kompakt er standard for nye brukere. Tidsangivelsen gjelder demoen i denne økten. Begge bruker forhåndsdefinerte hendelser og tidsintervaller. Ingen faktiske data leses. Hvis en kilde mangler, får du en snarvei til Skjold Cloud. Velg kilden der og trykk på «Prøv igjen» under svaret.

## Lokale svar

Velg en lokal modell under Glimt. Under hvert nytt svar viser appen tiden fra sending til eksempelsvaret er klart. Hastigheten på 32,8 tokens/s er en fast eksempelverdi, merket «demo». Den er ikke et mål på serverens ytelse. Sky, Auto og meldinger om manglende tilgang viser ikke denne raden.

## Data og begrensninger

Vanlige samtaler, bokmerker og valg lagres lokalt i AsyncStorage. Midlertidige samtaler ligger i minnet til du starter eller åpner en annen samtale. Bruk fiktiv informasjon. Modellnavn, Cloud-kilder, filer, tale og svar er eksempler. Code viser tre statiske eksempler uten kodekjøring. Dette gjelder demoen. Innlogget bruk snakker med Glimt-serveren.

## Android
Glimt-Android.apk er en lokal testutgave for ARM64 og x86-64 med Android 7 eller nyere. APK-en har en utviklingssignatur. Bygg med JDK 17, Android SDK 36 og NDK 27.1.12297006 fra mobil/ med ANDROID_HOME satt til SDK-mappen.

    npm ci
    cd android
    ./gradlew :app:assembleRelease -PreactNativeArchitectures=arm64-v8a,x86_64

Prosjektet kan bruke Android-verktøyenes lokale debug-nøkkel. En ny signatur kan ikke brukes til å oppdatere en installasjon med en annen signatur. Produksjonsnøkler og signering for butikk er ikke inkludert.

## Bygg for iPad og iPhone

Kjør fra mobil/ med Node 22, npm, Xcode og CocoaPods.

    npm ci
    npx tsc --noEmit
    cd ios
    pod install
    xcodebuild -workspace Glimt.xcworkspace -scheme Glimt -configuration Release -destination 'platform=iOS Simulator,name=iPhone 17' IPHONEOS_DEPLOYMENT_TARGET=16.4 ONLY_ACTIVE_ARCH=YES build

Bruk den medfølgende ios-mappen. AppDelegate.swift og Info.plist har en egen SceneDelegate for iOS. En ren Expo prebuild vil overskrive vindusoppsettet og startskjermen. Bygget er prøvd med iPhone 17 og iPad Air 11-tommer i Simulator.

Bygg en ny selvstendig nettleservisning fra mobil/ med følgende kommandoer.

    npm run build
    cd ..
    python3 preview.py

Testen iphone-test.cjs bruker Playwright og lokalt installert Chrome. Kjør fra mappen med Mobil.html og iPhone/.

## Innlogging

Innloggingen følger `Skjold-OS/Studio/INNLOGGING.md`, versjon 0.4.

- `Innlogging.ts` er innloggingslaget. Det gjør alle kall ved innlogging og gir tilstander og feil. Det har ingen farger eller tekster.
- `InnloggingPlassholder.ts` har alt som venter på serveren: hvordan adressene regnes ut fra Skjold-domenet, Glimts port, rutene hos Skjold og tjenestenavnet. Endre bare denne filen når serveren er klar.
- `InnloggingApp.ts` kobler laget til enheten. `InnloggingTekst.ts` har meldingene. `Server.tsx` er skjermene.
- Kjør `npm test` for å kontrollere funksjonene uavhengig av utseendet. Det krever Node 22.18 eller nyere.

Tilgangen ligger bare i minnet til appen får sikkert lager. Det delte domenelageret mellom Skjold-appene er heller ikke koblet til. Begge krever `expo-secure-store`, rettigheten for delt nøkkelring og et nytt bygg i Xcode.

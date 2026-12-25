# Pakker

Norsk Expo-app for iOS, iPadOS og Android. Pakker, lese­status, delingsvalg, tema og demoimport lagres på enheten. Appen har sporing fra Posten, Bring og PostNord Norge samt lokale eksempelsendinger. På iOS 17 og nyere brukes Apple Kart via Expo Maps. Andre plattformer bruker et frakoblet kart. iOS 26 bruker UIKit-faner og en plussknapp i Liquid Glass fra modules/pakker-tabs.

## Spor med Posten, Bring eller PostNord

Trykk på pluss, skriv inn et eget sporingsnummer, velg Posten, Bring eller PostNord og trykk på sporingsknappen. Hvis flere sendinger finnes, bruk kollinummeret. Mobilappen henter den åpne sporingssiden direkte over HTTPS uten innlogging. Nummeret og den viste historikken lagres lokalt. Bruk «Oppdater» i pakken for å hente nye hendelser. Aktive pakker sjekkes ved oppstart og ved retur til appen når siste vellykkede oppslag er minst 15 minutter gammelt. Arkiverte pakker sjekkes bare manuelt.

Dette er en uoffisiell integrasjon for personlig testing. Endringer i nettsiden kan bryte tolkningen. Ved feil beholdes siste kjente historikk. Bruk transportørenes offisielle API-er før bred utrulling. Kartet viser omtrentlige norske poststeder med tilgjengelige koordinater fra [GeoNames](https://www.geonames.org/) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Leveringsadressen brukes aldri som skannepunkt.

Kjør node posten-test.cjs for lokale tester. Etter webeksport kan du kjøre node posten-preview.cjs og åpne http://localhost:8198/?device=fold for oppslag gjennom en lokal tjener på samme maskin. node posten-ui.cjs bruker simulerte nettsidesvar på denne porten.

## Automatisk sporing på mobil i beta

Helthjem, Porterbuddy, DHL Express, DHL Paket, UPS og FedEx bruker en lokal WebView i iOS- og Android-appen. Telefonen laster den valgte transportørens nettside uten egen server. Porterbuddy trenger også HTTPS-lenken fra SMS. Gamle lokalt registrerte pakker krever at du velger «Aktiver automatisk sporing». Ved treff erstattes manuell historikk. Appen sjekker aktive sendinger hvert 15. minutt i forgrunnen og ved retur hvis det er minst 15 minutter siden siste vellykkede oppslag. Nettleserutgaven støtter ikke disse automatiske oppslagene.

Appen forsøker å lese hendelser fra den synlige teksten på norsk eller engelsk. Oppslag kan mislykkes ved samtykkekrav, blokkeringer, innlogging eller endringer i format. På enkelte sider er bare statusen tilgjengelig. Kontroller alltid transportørens side ved avvik. Ved feil beholdes tidligere historikk. Data og private lenker lagres lokalt i appens AsyncStorage.

Kjør node dynamic-test.cjs for å teste teksttolking og lesing av dynamiske nettsider i Chromium. Testene bruker konstruerte eksempler. Verifisering med aktive sendinger gjenstår.

## Bakgrunnssporing og pakkevarsler

Dra ned i pakkelisten for å oppdatere synlige sendinger med automatisk sporing. Slå på «Pakkevarsler» under Profil → Innstillinger og godta systemdialogen. Appen bruker lokale systemvarsler, uten ekstern pushserver. Trykk på et varsel for å åpne pakken. Med en demopakke utenfor arkivet kan du trykke «Send testvarsel» og låse skjermen innen fem sekunder. Dette gjelder aktive sendinger med automatisk sporing. Demo, arkiverte og ferdig leverte pakker utløser ingen nye oppslag.

iOS og Android bestemmer når bakgrunnsjobben får kjøre. Minste forespurte intervall er 15 minutter. Opptil fem sendinger sjekkes om gangen. Ved tvangslukking på iOS eller tvangsstopp på Android må appen åpnes igjen. Dynamiske sporingssider må vise datert historikk uten å kjøre JavaScript for å fungere i bakgrunnen. Ellers sjekkes de igjen i forgrunnen.

Kjør node updates-test.cjs for tester med simulerte sporingssvar og varslingsmoduler. På fysisk enhet bør man i tillegg kontrollere tillatelser, låst skjerm, varseltrykk og en ny skanning. Behold index.js, Info.plist og AppDelegate.swift ved oppdatering av iOS-prosjektet.

## Lokale transportører

Den søkbare katalogen har 3 658 navn, inkludert Porterbuddy og oppføringer fra 17TRACK. Se assets/carrier-sources.txt for kilder. 32 ikoner er innebygd. Andre selskaper vises med initialer. Posten, Bring og PostNord Norge har automatiske oppslag. For transportører uten automatisk oppslag kan brukeren lagre hendelser, tidspunkt og poststed uten nett. En ekstern lenke åpner transportørens nettside eller 17TRACK som angitt i appen. Ved åpning deles nummeret med valgt tjeneste. Porterbuddy kan bruke en privat lenke fra SMS, som ikke blir med i delingsarket.

Mål og vekt vises når transportøren oppgir dem. Illustrasjonen er veiledende. Kjør node carrier-test.cjs for å teste utvalget, lokale hendelser og mål.

## Prøv reisen

1. Velg «Andre måter å komme i gang på» og «Fortsett lokalt». Da brukes den lokale profilen med eksempelsendinger, uten konto og uten kontakt med en server.
2. Trykk på pluss, velg «Lag demonummer», skriv et navn og velg transportør. Velg hjemlevering eller henting i butikk og trykk «Spor pakke».
3. Bruk «Spill av» for å gå gjennom seks simulerte registreringer med 12 sekunders mellomrom i forgrunnen. «Neste steg» går straks videre. «Pause» stopper avspillingen. Det siste steget kan startes på nytt fra første registrering.
4. Trykk på en hendelse for å se registreringen på kartet. Rutene viser rekkefølgen mellom registreringer. Strekene er ikke GPS-spor.
5. Hjemlevering viser et eksempelbilde ved døren. Under Profil og E-postimport kan du simulere en ny e-post. Varsler viser også en egen simulering av låseskjermen.

Se [delingstjenesten](sharing/README.md) for deling via lenke, app, e-post og SMS. Skjold-kontoen, innboksen, demorutene og låseskjermen er simulert. Appen leser ikke e-post. Lenker åpner transportørens eksterne sporingsside med nummeret. «Del via andre apper» åpner telefonens delingsark med navn, transportør, nummer, status og eventuell sporingslenke. Bruk fiktive data til demofunksjonene.

## Utvikling

Bruk Node 22 og npm ci. Start med npm start. For iOS, installer CocoaPods-avhengighetene med pod install i ios-mappen og åpne Pakker.xcworkspace i Xcode. Velg eget utviklingsteam og iOS 16 som minimumsmål ved bygging med Xcode 27. Release-bygget har en innebygd JavaScript-pakke og trenger ikke Metro. Android bygges med JDK 17, Android SDK og npx expo run:android --variant release. Den medfølgende APK-en er en testversjon for arm64-v8a.

Kjør npx tsc --noEmit og npx expo export --platform all. Server dist på port 8197. Bruk ?iphone=17, ?device=android, ?device=fold eller ?device=ipad i nettleseren. Android-rammene åpner oversikten direkte. Den installerte appen viser oppstart ved første åpning.

Playwright-testene kjøres med node entry-test.cjs, node demo-test.cjs, node fold-test.cjs, node preview.cjs, node adaptive-test.cjs og node frame-test.cjs. De bruker Chromium. Kartdataene genereres av node atlas.cjs fra us-atlas og world-atlas. Se assets/atlas-LICENSE.txt.

## Velkomst og innlogging

SkjoldEntry.tsx er appens egen velkomst og innlogging, bygget i React Native etter Velkomst.html og Innlogging.html i Skjold-OS/Studio. Den erstatter den tidligere nettvisningen og den simulerte kontoen. Mobil har mørk og lys variant. Fra 680 punkter i bredden brukes to kolonner. Bakgrunnen går helt ut under statusfelt og hjemindikator, og knappene holder seg innenfor trygge marger.

«Logg inn med Skjold» ber om adressen til Skjold OS og viser en sekssifret kode. Brukeren godkjenner i systemnettleseren. Passordet skrives aldri inn i appen. Innloggingslaget skjoldAuth.ts gjør alle kall for innlogging og følger Skjold-OS/Studio/INNLOGGING.md, kontrakt 0.4. Adresseregler, tjenesteport, tjenestenavn og Skjold-ruter ligger bare i skjoldPlassholder.ts, merket PLASSHOLDER, til servertråden har bestemt dem. En tom rute der betyr at funksjonen står som mangler. Det har ingen farger eller tekster, og skjermen kaller bare laget. Laget bruker /api/pair-start, /mobil/Pakker#pair-<ref> og /api/pair-claim, godtar bare tilgang for pakker og gir egne feil for avslått, utløpt, ingen kontakt, ingen tilgang og for mange forsøk. Appen har ikke noe innebygd Skjold-domene. Passnøkkel, QR-kode, passord med tofaktor, kontoopprettelse og glemt passord står som mangler i laget til Skjold OS har ruter for dem. Bare ref står i lenken. Skjold-domenet skrives én gang og lagres når det skrives. På iPhone og iPad leses og skrives det i nøkkelringen som deles mellom Skjold-appene (skjold.installasjon.v1, verdien er domenet slik det ble skrevet), og ellers i AsyncStorage under skjold.server.pakker. Mobiltilgangen lagres i appens eget sikre lager med expo-secure-store og deles aldri, så appen åpner biblioteket igjen etter omstart. Utlogging kaller DELETE /session/pakker på Skjold-domenet og sletter tilgangen på enheten uansett svar. Web har ikke sikkert lager og holder tilgangen i minnet. Delt nøkkelring og sikkert lager krever nytt native bygg og er ikke prøvd på enhet.

«Prøv demo» står nederst på velkomsten på iPhone og iPad. Demoen har egne eksempelpakker i minnet, lagrer ingenting, og «Avslutt demo» fører tilbake. Android har ingen inngang til demo. På iPhone, iPad og Android starter en ny lokal profil tom, og «Lag demonummer» vises bare i demoen. Nettforhåndsvisningen beholder eksempelpakkene. Nettforhåndsvisningen viser lenken med ?demo. Etter utlogging eller tilbakekalt tilgang vises innloggingen igjen med «Velkommen tilbake». «Fortsett lokalt» bruker den lokale profilen og sender ingenting.

Kjør node auth-test.cjs for funksjonene i laget, uten nettleser. Kjør node entry-test.cjs etter webeksport. Testen bruker en simulert Skjold OS med fiktive verdier og dekker avvist adresse, avslag, avbrudd, godkjenning, omstart, liten skjerm og bred skjerm. Paring mot en ekte Skjold OS og oppførsel på fysisk iPhone og Android er ikke prøvd.

## Oppstart i Skjold-appene

SkjoldLaunch.tsx tar imot name, accent, dark, ready og Mark. Legg appen som barn av SkjoldLaunch én gang i roten. Mark tegnes i en sentrert ramme på 116 × 116 punkter og mottar time, dark, reduced og accent. time er en delt Reanimated-verdi i millisekunder. Lag egen bevegelse i hver apps Mark-komponent. Pakker bruker de tre originale banene fra assets/mark.json i ParcelLaunchMark.tsx.

Den felles tidslinjen følger Oppstart.html i Skjold-OS/Studio og bruker en klokke på UI-tråden. Den varer 1350 ms og starter når ready er sann. Logoen starter på 65 %, når 104,5 % etter 310 ms og lander på 100 % etter 486 ms. Teksten kommer inn fra 459 til 756 ms. Fra 1053 til 1350 ms toner skjermen ut mens logoen øker til 108 %. Redusert bevegelse viser en statisk logo som tones ut på 180 ms. Komponenten monteres én gang per kaldstart.

Konfigurer expo-splash-screen med hvit bakgrunn og #0C0C0E i mørk modus. Android bruker withBlankLaunch.cjs for å unngå dobbelt logo. iOS bruker den dynamiske fargen SplashScreenBackground i det medfølgende storyboardet. Behold denne koblingen ved regenerering av iOS-prosjektet. Kjør node launch-test.cjs for å teste oppstart i Chromium.

## Xcode

Åpne det medfølgende ios/Pakker.xcworkspace etter pod install. Prosjektet bruker SceneDelegate i AppDelegate.swift og UIApplicationSceneManifest i Info.plist. Ikke regenerer ios fra en tom mal uten å beholde disse filene og oppstartsressursene. For å bygge fra terminalen kan du kjøre følgende fra ios-mappen med Xcode og et gyldig lokalt signeringsoppsett.

```sh
NODE_ENV=production xcodebuild -workspace Pakker.xcworkspace -scheme Pakker -configuration Release -destination "id=$DEVICE_ID" DEVELOPMENT_TEAM="$TEAM_ID" IPHONEOS_DEPLOYMENT_TARGET=16.0 ONLY_ACTIVE_ARCH=YES build
```

# Skjold Finans for Android

Installer fra Skjold Torget. Med Skjold-innlogging henter appen kjøp og bilagsstatus fra Finans. Eiere kan slette boliger, og inviterte kan forlate dem. Begge handlingene krever bekreftelse og oppdaterer serveren. Android lagrer sesjonen kryptert med en nøkkel i Android Keystore. Innlogging bruker systemnettleseren og returadressen `com.skjold.finans:/skjold-login`.

## Lokalt bygg

Bruk Node 22, Java 17 og Android SDK 36. Kjør fra finans-app.

```sh
npm ci
npm test
node --experimental-strip-types --test *.test.mjs
npx expo prebuild --platform android --no-install
cd android
./gradlew :finans-controls:testReleaseUnitTest :app:assembleRelease
```

Den lokale APK-en er for testing. Arbeidsflyten Finans – Android signerer med Skjolds felles nøkkel og publiserer SkjoldFinans.apk i finans-android-latest. Torget oppdaterer katalogen etter bygget.

## Hjemskjermwidgeter 1.0.2

Widgetene viser siste 7 dager, neste abonnementstrekk, kvitteringer til gjennomgang eller oversikt. Android tilbyr Google og One UI i samme velger. WidgetKit støtter iPhone og iPad fra iOS 17. Velg eiendom og konto i appen. Abonnementer gjelder profilen. Under profilen kan du skjule detaljene på hjemskjermen.

Widgetene får et avgrenset sammendrag fra Finans når appen synkroniserer eller brukeren endrer utvalget. Ingen innloggingsdata eller kvitteringsbilder kopieres. Utløpt økt, utlogging og profilbytte nullstiller sammendraget. En nettverksfeil viser frakoblet status. Når datoen skifter må appen oppdateres for å hente nye tall. Android bruker ingen periodisk nettverkstrafikk. Startskjermen kan beholde siste visning til neste oppdatering.

Åpne ios/SkjoldFinans.xcworkspace etter npm ci og pod install. Behold iOS-prosjektet og utvidelsen. Ikke regenerer iOS med Expo prebuild. Appen deler bare widgetdata via egen nøkkelringgruppe med utvidelsen. Hvis du signerer med et annet team, må team og nøkkelringprefiks stemme i begge mål og WidgetCache.swift.

Kjør npm test og node --experimental-strip-types --test *.test.mjs. For Android, kjør :finans-controls:testReleaseUnitTest fra android etter prebuild. WidgetTest starter RemoteViews med testdata i Robolectric. FINANS_WIDGET_PREVIEW kan peke til en eksisterende mappe for PNG-filer. Verifiser også størrelse, lenker, tema og kontobytte i ekte startskjermer før bred utrulling.

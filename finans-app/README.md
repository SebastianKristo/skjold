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

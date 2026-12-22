# Hjemmeskjerm i Bilder

Legg til «Album og minner» eller «Backup» i systemets widgetvelger. Android tilbyr Google og Samsung uavhengig av telefonmerke. Velg bilder fra Innstillinger → Widgeter på hjemmeskjermen. Bilder krever et aktivt valg, også for minner.

Appen henter miniatyrer fra den innloggede kontoen. Ingen widget mottar passord, autentiseringshoder eller lenker til serveren. Widgetene leser lokale øyeblikksbilder og åpner appen via skjoldbilder-skjemaet. Kontobytte og utlogging tømmer dataene. Appen oppdaterer bildene ved oppstart, endringer og når den går til forgrunnen etter minst en halv time. Rekkefølgen roterer i seks timers intervaller ved oppdatering. En frakoblet visning kan bruke sist lagrede bilder i inntil ett døgn, med forbehold om når systemet oppdaterer hjemmeskjermen. Velg «Skjul alle bilder» for å fjerne valgene.

## Bygg

- iOS-prosjektet genereres av Expo. scripts/medWidget.js bruker Ruby og xcodeproj fra CocoaPods. Utvidelsen krever iOS 17 eller nyere. Appen kan installeres på eldre systemer innenfor appens vanlige minimumskrav.
- Ved signering må både no.kristo.skjold.bilder og no.kristo.skjold.bilder.widget ha App Group group.no.kristo.skjold.bilder. Byggnummer og versjon følger app.config.ts. Ved overstyring i CI må begge mål oppdateres.
- Android mottar providerne fra AndroidManifest.xml i den lokale Expo-modulen skjold-del. widgets/android er et isolert testprosjekt som bruker de samme Java-filene og ressursene.

## Kontroll

Kjør npm test og npm run typecheck fra bilder/app. Android-testene bruker Gradle 8.14.3, JDK 17, SDK 36 og Robolectric med API 35.

    gradle -p widgets/android testDebugUnitTest assembleDebug

Prøv widgetene i systemets velger, både med og uten innlogging. Velg et album, endre størrelsen, prøv albumlenken, bytt konto, logg ut og bekreft at tidligere bilder forsvinner. Kontroller også låst skjerm, frakoblet tilstand, dynamiske farger, Apples fargetone og bytte mellom begge Fold-skjermer.

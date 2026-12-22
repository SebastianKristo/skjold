# Drive på hjemskjermen

På iPhone og iPad finnes Skjold Drive og Festet i Drive i widgetgalleriet. Den lille festede widgeten bruker den første synlige snarveien fra Hjem. Android har to separate oppføringer, Drive · Google og Drive · Samsung. Dra i størrelseshåndtakene for å bytte mellom hurtigvalg og filliste.

## Personvern og oppdatering

Ved første innlogging vises handlinger. Slå på **Innstillinger → Widgeter → Vis filnavn** i Drive for å vise filer på hjemskjermen. Når navn er synlige, kan også den som ser skjermen lese dem. Utlogging og ny innlogging nullstiller valget. Widgetene får en begrenset kopi med fil-ID, navn, type, hendelse, dato og en tilfeldig identifikator for widgetlenker. De mottar ingen passord eller innloggingstoken.

Appen bruker data fra Hjem. Den oppdaterer også når den kommer i forgrunnen etter fem minutter. Widgetene starter ingen periodisk nettverkstrafikk. Visningen kan være utdatert når appen er lukket eller operativsystemet utsetter en oppdatering. Når Hjem ikke kan hentes, filtrerer appen siste vellykkede resultat til lokale filer fra aktiv konto. Bare nylige filer som tidligere var med i widgeten blir da vist.

## Lokale tester

Kjør fra drive/app med installerte avhengigheter og Drive-serveren bygget.

    npx tsc --noEmit
    npx vitest run
    npx expo prebuild --platform android --no-install
    cd android
    ./gradlew :drive-widget:test :app:assembleRelease

Sett DRIVE_PREVIEWS til en eksisterende mappe for å lagre PNG-er fra Robolectric. Testene bruker API 35, RemoteViews, lys og mørk modus, smale og brede oppsett og PendingIntent for filer og hurtigvalg.

På Mac genererer expo prebuild for iOS en Podfile som laster widgets/extension.rb. Kjør pod install på nytt etter endringer i Swift-filen for å kopiere oppdatert kode.

    npx expo prebuild --platform ios
    cd ios
    xcodebuild -workspace SkjoldDrive.xcworkspace -scheme SkjoldDrive -configuration Debug -destination 'generic/platform=iOS Simulator' CODE_SIGNING_ALLOWED=NO build

## Før distribusjon

Bekreft at appen og utvidelsen no.kristo.skjold.drive.widgets er signert med tilgang til group.no.kristo.skjold.drive.widgets. Kontroller på iPhone og iPad at widgetgalleriet viser begge oppføringene og at fargetoning, systemmarger, VoiceOver og tekststørrelse fungerer. Prøv begge stilene med Pixel Launcher og One UI, inkludert endring av størrelse, bakgrunnsfarge og overgang mellom Fold-skjermene. Kontroller med to testkontoer, utlogging, flymodus, en låst mappe og en lagret fil. Prøv fil, mappe, søk, opplasting og skanning både ved kaldstart og med appen åpen.

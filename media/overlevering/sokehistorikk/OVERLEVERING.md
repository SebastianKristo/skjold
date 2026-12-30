# Mediesøk, bibliotek, Mine lister og lilla Vifte

30.12.2026 · runde 2 · chatgpt/media-sokehistorikk · PR #1096 · kode 1ff62ff9

## Runde 2 – filterraden i Bla

Sebastian ba om å forbedre knapper med ulike høyder og avkuttet sjangervalg. På iPhone er sortering, Usett, Favoritter og menyen samlet på én flate med minst 44 punkters trykkhøyde. Valgt sjanger vises under raden og kan fjernes med krysset. Nullstill filtre beholder sorteringen. Test også med administrator utenfor demo, der menyen inneholder bibliotekskanning. Ingen endret serverlogikk. Verifisert i iPhone 17 Pro-simulator med demo. Usett ga seks titler, deretter ga Action kombinert med Usett to titler. OS-sjekken ga samme resultat som i runde 1.

## Hva som er endret

- iPhone søker i filmer, serier og episoder uten personfane. Velg et nylig søk, fjern ett med krysset, utvid de tre siste eller tøm historikken med bekreftelse. Lagrede søk og filtervalg er beholdt.
- Filmer og Serier på iPhone har tre kolonner i Bla, én bakgrunn, én felles filterrad og gullstrek på valgt fane. Kategorier har brede rader med skrått bilde, sjangernavn og antall når det finnes.
- Favoritter på iPhone har brede rader med plakat, år og vurdering. Mine lister har samlet filter og sortering. Nullstill valg tar deg tilbake til alle titler med sist lagt til først.
- iPad deler søk, historikk og menyen i Mine lister. Plakatrutenettet og Kategorier på iPad er beholdt.
- iPhone og iPad bruker samme lilla Vifte i lys og mørk modus. Den separate fargetonede varianten er uendret. Mac får lilla standardikon. De alternative ikonene er uendret.
- Apple TV har allerede lilla Vifte. Delte filer kan påvirke avstand mellom filtre. Ingen nye TV-funksjoner. Android telefon, nettbrett, Fold, Android TV og webklient er uendret.

## Endrede filer i media

- apps/apple/Shared/Screens/PadPlex.swift (DELT iOS) – fjern valget Media/Personer og gi historikken egne rader og handlinger.
- apps/apple/Shared/Screens/PadLibrary.swift (DELT iOS) – faner, bakgrunn og kategorirader for iPhone.
- apps/apple/Shared/Screens/LibraryView.swift (DELT Apple) – innebygd visning, tre kolonner og filterstil.
- apps/apple/Shared/Activity/ActivityViews.swift (DELT iOS) – fjernet separat administratorknapp. Skann bibliotekfiler finnes nå i filtermenyen.
- apps/apple/Shared/Screens/PhoneScreens.swift (DELT uten tvOS) – faner, favoritter og én filtermeny.
- apps/apple/Resources/Assets.xcassets/AppIcon.appiconset og Appikon-Vifte.imageset – iOS standard og mørk, sju Mac-størrelser og forhåndsvisning. brand/lag-ikoner.mjs har valget --apple-standard. Kjør det etter eventuell felles generering av hvite ikoner.
- apps/apple/README.md, brand/README.md, CHANGELOG.md og docs/showcase/skjold-apper.html – bruk, ikonbygg og visningsmodell. Modellen er ikke publisert.

## Oppførsel og server

Type A/B. Samme GET /api/search som før. Resultatene movies, shows og episodes vises, people skjules. Ingen endring i persongallerier på detaljsidene. GET /api/genres gir name, count og backdropUrl. Historikken bruker samme AppStorage-nøkler og lagrer inntil ti søk. Ingen endringer i API, database, innlogging eller motorer.

## Koblingen til Skjold OS

Ingen overlapp med portfilene i del 2. python3 ~/Downloads/skjold-os-sjekk.py media med etterlignet port ga følgende resultat.

```
OK    merket i server/src/index.ts finnes nøyaktig én gang
OK    token-linjen i web/src/api/client.ts finnes nøyaktig én gang
OK    typekontroll med tilpasningen
OK    /api/health svarer uten portens headere
OK    uten portens headere: 403
OK    feil nøkkel: 403
OK    ugyldig bruker: 403
OK    administrator er logget inn
OK    vanlig bruker er en egen bruker
OK    samme bruker neste gang
OK    rolle som ikke stemmer: 403
OK    Hjem
OK    innstillinger lagres
OK    vanlig bruker får ikke serverinnstillingene
OK    administrator får serverinnstillingene
OK    bibliotek fra SKJOLD_LIBRARIES
FEIL  Innstillinger › Biblioteker (kjent feil på main før Claudes rettelse er inne)  → (403, {'error': 'Skjold OS'})

1 feil.
```

## Slik angres endringen

Reverter kodecommitene i #1096 og bygg på nytt. Ingen databaseendring. Nylige søk som brukeren selv har slettet, gjenopprettes ikke.

## Hvordan det er prøvd

- swiftc -parse, node --check på ikonskript og modellens JavaScript, git diff --check. Sammenlignet filene for lyst og mørkt standardikon og bekreftet at de er identiske.
- iOS-bygget besto med Xcode og ONLY_ACTIVE_ARCH=YES. På simulert iPhone 17 Pro i demo kontrollerte jeg Bla, Kategorier og Favoritter. Søkte etter Sintel, åpnet søket fra historikken og fjernet det med krysset. Skjermbilder ligger i bilder/.
- Lokale bygg for flere arkitekturer og Mac ble avbrutt på grunn av minnepress. På 7f61f422 besto GitHub-jobbene for tvOS og Media server/web. iOS og Mac sto i kø. Sjekk siste kjøring på PR-en. iPad, tømming av hele historikken og alle filterkombinasjoner er ikke manuelt testet.

## Ikke prøvd og kjente begrensninger

Ingen fysisk enhet, produksjonsserver, ekte Skjold OS eller publisering. Kontroll av fysisk hjemskjerm med alle fargetoner gjenstår. Biblioteker har kjent 403 på hovedgrenen.

# Android – søk, Bla, Kategorier og Mine lister

30.12.2026 · runde 1 · chatgpt/media-android-bibliotek · PR #1097 · kode dc4e3a59

Sebastian ønsket samme mobiloppsett som i Apple-utkastet #1096. Dette er en klientendring (A/B). Android bruker Material 3. Grenen kommer fra main og kan bygges uavhengig av iPhone-grenen. Samordne endringslogg og visningsmodell ved innføring av begge grenene.

## Plattformene

- Telefon og smal Fold får tre plakater per rad, en felles verktøylinje med sortering, Usett, Favoritter og sjangerfilter og en egen rad for å fjerne valgt sjanger. Nullstill filtre beholder sorteringen. En kategori som er åpnet direkte, beholder sin sjanger.
- Kategorier viser navn og antall med farge og skråstilt bilde. Mangler bildet, vises et filmikon. Mangler antall, skjules tallet.
- Favoritter på telefon har brede rader med plakat, type, tittel, år, vurdering, merker og fremdrift der dette finnes. Trykk åpner detaljene. Langt trykk åpner handlinger.
- Telefon, åpen Fold og nettbrett deler direkte mediesøk, redigering av nylige søk, understreket fane og menyen Filtrer og sorter. På store skjermer beholdes adaptive bibliotekkolonner og rutenett for kategorier og favoritter. Fold beholder korallfarget navigasjon og widgets.
- Ingen endring i Android TV, Apple-klienter, webklient eller server. Visningsmodellen er en illustrasjon og er ikke publisert.

## Filer

Under media/apps/android/app/src/main/java/no/skjold/app ligger endringene i screens/search/SearchScreen.kt, screens/library/LibraryScreen.kt, screens/home/DiscoverScreen.kt og ui/components/MediaTabs.kt. Under app/src/test ligger LibraryGridTest.kt. I media er også CHANGELOG.md og docs/showcase/skjold-apper.html oppdatert.

## Data og koblingen til Skjold OS

Samme API og innlogging. Personsvar fra søket vises ikke. Persondetaljer på titler beholdes. Historikk bruker samme lokale nøkkel per server og bruker med inntil ti søk. Vis de tre siste, utvid ved behov, fjern enkeltvis eller tøm med bekreftelse. Ingen endrede portfiler, databasemigrering, OS-, Cloud- eller innloggingsoppgaver.

## Kontroll

Lokal Gradle med Java 17 og :app:assembleDebug :app:testDebugUnitTest besto. 19 tester i 7 klasser, ingen feil eller hoppet over. Rutenettesten dekker seks skjermbredder og tre pikseltettheter. GitHub Media – Android bygget APK for mobil og TV i kjøring 52747999683. Begge Media-kontrollene for server og web besto. Visningsmodellens skript besto node --check. git diff --check besto.

Første kjøring av skjold-os-sjekk.py rakk ikke oppstarten. I en midlertidig kopi ble bare antall forsøk på å vente på testserveren økt fra 100 til 1200.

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

## Ikke prøvd og kjente begrensninger

APK-en ble installert og startet på en skrivebeskyttet Android 15-emulator. Både Media og Androids systemgrensesnitt sluttet å svare under oppsettet. Maskinen var under stort minnepress. Årsaken er ikke fastslått. Ingen av de fire visningene er verifisert visuelt, og det finnes derfor ingen nye skjermbilder av dem. Fysisk telefon, nettbrett, Fold og ekte server er ikke testet.

## Manuell kontroll før utgivelse

1. Søk etter en serie, tøm feltet, gjenta søket fra historikken, fjern ett søk og avbryt tømming av hele historikken. Kontroller profilbytte.
2. Prøv en liten skjerm med stor tekst. Kombiner Usett, favoritter og sjanger. Fjern sjangeren og nullstill. Kontroller sortering og sideinnlasting.
3. Åpne en kategori med og uten bilde. Kontroller navn og antall mot biblioteket.
4. Åpne Mine lister, bruk filtrene, nullstill og prøv langt trykk på en favoritt. Test TalkBack, rotasjon og Fold i begge størrelser.

## Angre

Reverter endringene fra #1097 og bygg på nytt. Søk som brukeren selv har slettet kommer ikke tilbake.

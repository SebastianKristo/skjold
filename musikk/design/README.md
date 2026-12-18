# Prøverom for Skjold Musikk

Her kan vi prøve romlisten, enhetsmenyene og oppsett av en ny spiller med fiktive rom. Visningen bruker React Native Web og de tre skjermene i Musikk. Navigasjon, systemmenyer og glasseffekter er forenklet. Kontroller det endelige utseendet på iOS.

Bruk Node 22 og installer avhengighetene i både `musikk/app` og `skjold/app` med npm ci. Kjør deretter fra `musikk/design`.

```sh
node --test demo.test.mjs
node bygg.cjs
```

Åpne Skjold-Musikk.html lokalt i nettleseren. Velg rom, prøv skjermbredder og skriv forslag ved siden av telefonen. Kopier forslagene før du laster inn på nytt. Bruk kun fiktive data i oppsettet.

Bygg på nytt etter endringer i skjermene. HTML-filen skal ikke sjekkes inn. Prøverom har ingen kobling til en Skjold-konto. Endringer i demoen blir borte når du laster inn på nytt.

## Musikk Studio på iOS

Denne varianten bruker appens navigasjon og skjermbilder. Start i prøvebiblioteket med lokal lyd, album, artister, spillelister, podkast og bok. De fire rommene er fiktive. For å se velkomsten kan du logge ut og velge «Åpne prøvebibliotek» for å komme tilbake. Bruk bare eksempeldata. Unngå ekte innlogging og eksterne tjenester i designbygget.

Du trenger en Mac med Apple Silicon, en installert iPhone-simulator, Node 22 og avhengighetene i musikk/app. Bygg SkjoldKlang fra Xcode med Release for iOS Simulator. Bruk samme versjon av appen til både native kode og JavaScript. Kjør deretter fra musikk/design.

```sh
node --test demo.test.mjs bibliotek.test.mjs
./Start-Musikk.command /sti/til/Release-iphonesimulator/SkjoldKlang.app
```

Startfilen bruker en kopi med egen app-ID. Den legger til prøvedata og kjører appen på en startet iPhone-simulator, eller den første tilgjengelige. For å bare lage pakken kan du sette miljøvariabelen STUDIO_UT til en ledig, absolutt sti som slutter med .app.

Etter en endring i React-komponentene kan du kjøre startfilen igjen. Etter endring i native moduler må du også bygge på nytt i Xcode. Ikke bruk pakken til TestFlight. Demoen lagrer ikke endringer på serveren. Den viser bare eksempelinnhold for noen av endepunktene. Den tester ikke fysisk utstyr, skytilkobling, widgets, klokke, kjøp eller reelle nedlastinger.

Veiviseren bruker produktlogoen fra `docs/produkter/img/cloud-ikon.png`. Bytt kun `musikk/app/assets/skjold-cloud.png` når logoen i oppsettet skal endres. Behold kvadratisk format og bygg på nytt. Den felles appvelgeren har egne genererte filer.

«Ny spiller» lar deg prøve både nettverk og lokal koblingskode. Oppdateringssiden viser fiktive versjoner med merket «Demo». Velg «Oppdater nå» for å simulere oppdatering i ett rom. Ingen fysisk enhet endres.

# Overlevering av «Egne kanaler, Mitt år og tilbakeblikk på nett», runde 1

SebastianKristo/skjold · chatgpt/media-kanaler-og-historikk · PR #1091 · kode b040bc0 · 28.12.2026. Dokumentasjonscommit er grenens HEAD. Grunnlag ffd726d.

## Hva som er endret

Nett har Egne kanaler på Direkte-TV, Mitt år og Hva har skjedd hittil? på Hjem. iPhone, iPad, Mac, Apple TV, Android telefon, nettbrett, Fold og Android TV har ikke fått egne visninger for disse tre funksjonene.

## Endrede filer

- media/CHANGELOG.md – brukersynlig endring
- media/docs/API.md – API eller visningsmodell
- media/docs/showcase/skjold-apper.html – API eller visningsmodell
- media/server/src/db.ts – ny migrering
- media/server/src/routes/library.ts – kanaler og avspilling
- media/server/src/routes/personal.ts – kanaler og historikk
- media/server/test/personal.test.ts – regresjonstester
- media/web/src/App.tsx – ny kanalrute
- media/web/src/components/Personal.tsx – kanaler, årsoversikt og tilbakeblikk
- media/web/src/pages/HomePage.tsx – tilgang fra Hjem
- media/web/src/pages/LiveTvPage.tsx – egen kanalfane
- media/web/src/player/PlayerHost.tsx – kanal i avspillingsøkt
- media/web/src/player/PlayerPage.tsx – kanaler og avspilling
- media/web/src/styles/personal.css – kanaler og historikk

## Endret oppførsel og serveren

Begge motorene benytter profilens egne kanalvalg, lagret historikk og undertekster. SQLite får personal_channels. Kanaler er et fast utvalg, ingen bakgrunnsomkoding. Serie og skuespiller bruker første søketreff med forhåndsvisning. Programlisten oppdateres hvert 30. sekund. Året teller registrerte økter og viser sjangre basert på inntil 200 titler. Tilbakeblikk viser faktiske replikker før lagret posisjon, med navnesøk og forrige episode. Ingen generert fortelling eller KI-tjeneste.

## Personlige kanaler, år og tilbakeblikk (28.12.2026)

Alle kall krever innlogging. GET /api/me/channels gir [{id,name,count,order,programs:[{id,title,start,end}]}]. Tid er millisekunder siden epoken. Første program går nå. POST samme sted med {name,ids} oppretter et fast utvalg med opptil 100 filmer eller episoder. Maks 12 kanaler per profil. DELETE /api/me/channels/:id fjerner bare egen kanal. Begge gir oppdatert liste. Tilgang til innhold kontrolleres på nytt ved lesing.

GET /api/me/year?year=2026 gir {year,seconds,movies,episodes,days,streak,marathon,longestDay,discoveries,series,devices,genres,monthly}. Tid i sekunder, UTC, siste fire felter er lister av {name,seconds}. server=1 krever administrator. Sjangre estimeres fra de 200 mest sette titlene. Historikkens lagringstid og manglende metadata påvirker resultatet.
POST /api/items/:id/recap tar {keyword?,until?}. Resultatet {until,language,lines:[{at,text}]} har sekunder og avgrenses til lagret posisjon. Uten visning eller tekstspor får klienten 400. Ingen eksterne KI-kall.

## Koblingen til Skjold OS

Ingen overlapp med filene med egne OS-rettelser i del 2. Ingen endring av innlogging, port eller OS. Hele resultatet fra skjold-os-sjekk.py med maskert lokal sti følger.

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

1 feil. Serverloggen: [lokal sti skjult]
```

## Slik angres endringen

Ta sikkerhetskopi før innføring. Rull tilbake koden og behold brukerdata. Ikke senk skjemaversjonen eller slett tabeller manuelt. Gjenopprett ved behov en konsistent sikkerhetskopi med tilhørende programversjon.

## Hvordan det er prøvd

Typekontroll og 643 av 643 servertester bestått i isolert Linux-miljø. Bygd server og nett. Automatiske tester for programgrense, repetisjon, egen historikk, årsgrense og undertekster. Chrome med innebygd motor og syntetisk film. Opprettet kanal i nettleser, kontrollert programliste, startet fra begynnelsen, spolt til slutten og observert ny runde. Testet navnesøk i lagret intervall via API og åpnet tom årsoversikt. GitHub-kontrollene var ikke ferdige ved overlevering.

Bilder i bilder/ er fra nettbygget 0.6.1, b040bc0 i Chrome på Mac, 1320 × 850, 28.12.2026. Syntetisk innhold.

## Ikke prøvd

Fysisk TV, grafikkort, en hel spillekveld, komplett årsoversikt med ekte historikk og kanalene mot ekte Jellyfin. Lokal KI krever S1. Ekte Skjold OS og Jellyfin er ikke prøvd.

## Kjente feil og åpne spørsmål

Kjent 403 fra main. **#1087 og #1091 har hver sin nye migrering etter steg 4 på main.** Ikke veksle mellom disse grenene på samme database. Ved samlet innføring må begge legges etter hverandre som separate steg, først hls_index og så personal_channels på en ren main-base. Test oppgradering fra kopi av faktisk database. Behold alle bidrag i endringslogg, API og visningsmodell. Modellen er ikke publisert.

## Det Claude bør se særlig på

Samordne PlayerPage.tsx med #1074 og #1090. Undersøk datalagringstid og aldersgrenser før utrulling. Test bortfall av mediemotoren og nye profiler.

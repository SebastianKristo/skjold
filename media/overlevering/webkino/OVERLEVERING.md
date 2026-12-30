# Kinovisning for web, runde 1

28.12.2026 · chatgpt/media-webkino · utkast #1092 · kode c5168b49. Dokumentasjon følger i egen commit.

## Hva som er endret

Web, type A og B. Sebastian ba om å se alle forslagene. Dette er et delvis implementert designutkast med en innlogget visning og separat demo. iPhone, iPad, Mac, Apple TV, Android telefon, nettbrett, Fold og Android TV er ikke endret som egne apper.

## Endrede filer og oppførsel

Under media/web ligger kino.html og src/kino/demo.tsx for utvikling med eksempeldata og eksterne bilder fra image.tmdb.org. Kjør npm run dev og åpne /kino.html. Trailer åpner søk på YouTube i demoen. Ingen demotitler er tatt inn i produksjonsbygget.

- src/App.tsx og src/components/AppShell.tsx gir filmikon og ruten /kino bak vanlig innlogging. Klassisk visning er fortsatt standard.
- src/kino/Live.tsx leser Hjem. Kino.tsx og kino.css viser kort, detaljer, Min liste, sjangre, filmvalg og temaer. Dra menyvalg eller bruk Alt + pil opp eller ned. Tema, menyrekkefølge og fast meny er enhetsvalg.
- src/kino/search.ts og test/kino.test.ts gir enkel gjenkjenning av søkeord, tiår, spilletid, sjanger, tekst og kvalitet i innlastede titler. Ekstra titteltreff fra serveren kommer i tillegg.
- src/kino/Tools.tsx og Monitor.tsx viser tekstsenter, kanaler, sesjoner, driftstall, oppgaver, profil, metadata og demospiller. Et søk i utvalget gjør ett kall per tittel. Kontroller spor før filtrering. Ved flere SRT-filer gjelder ett språk og én tittel per opplasting. Delvis opplasting er mulig ved feil.
- src/player/PlayerPage.tsx viser valgfritt ekstra WebVTT-spor på motsatt side i Mer når hovedsporet er tekstbasert. Samordne menyen med #1090. Ingen endring av avspillingsprofil.
- media/CHANGELOG.md og media/docs/showcase/skjold-apper.html er oppdatert. Sjekk mot øvrige utkast før innføring.

## Serveren

Ingen endring av server, motorer, database, innlogging eller OS. Eksisterende API brukes for home, items (inkludert mediaSources, subtitleTracks, cast, badges og userData), search, favorite, collections, subtitles/search, download, opplasting, metadata, sessions, admin/overview, tasks og livetv/channels. Bruk vanlig detaljside for full informasjon og valg av episoder. Eksisterende spiller står for ekte avspilling. Ikke bruk demospilleren som test av videostrømmen.

## Prøvd

npm ci --offline i web og server. npm run build besto med størrelsesvarsel i Vite. npm test i web ga 29 av 29. Lokal Chrome, innebygd motor, midlertidig database, generert film. Testet favoritt og opplasting av norsk SRT via grensesnittet. Ekstra engelsk spor via API. Begge tekstspor hadde én tekstlinje og status showing, linje -5 og 1.

Skjermbilder i bilder/ er fra 28.12.2026, Chrome, demobygg c5168b49. Hjem, film og tekst er 1440 × 960. Mobil, undertekster, serveroversikt og utseende er 390 × 844.

## Ikke prøvd og gjenstående arbeid

- Ingen prøve mot Sebastians server, ekte Skjold OS, Jellyfin, eksterne tekstleverandører, Safari eller fysiske mobilenheter. Ingen full test av brukerroller eller ytelse i store bibliotek.
- Filtre gjelder innlastede titler. Samlinger kan lagres som et øyeblikksbilde. Regler synkroniseres ikke. Mangler full friteksttolkning, alle anbefalingskriterier, automatisk korttrailer og full tilpasning av tema og profil.
- Avstemning, fire TV-bilder, spiller med stillbilde, statistikk for året og nye vedlikeholdstider er eksempler i demoen. Bruk eksisterende Se sammen, spiller og administrasjon i drift. Nye funksjoner for synkron avstemning, multivisning, chat og utvidet historikk er ikke koblet til.
- Ingen ny Whisper, oversettelse, automatisk valg av tekst, synkronisering, nattmodus for lyd, avansert filreparasjon, masseendring av metadata eller ny automatisering av vedlikehold. Helsevisningen sjekker kun tilgjengelig informasjon. Samordne med #1090 og #1091. Ikke publiser modellen.

## Tilbakeføring og kontroll

Reverter kode- og dokumentasjonscommit. Ingen databasesteg. Favoritter, tekstspor, samlinger og redigert metadata som er lagret på serveren blir stående. Kontroller særlig roller, innlogging, tastatur, kontrast, menystørrelse og spiller mot #1074 og #1090.

## Kobling til Skjold OS

Ingen av de særskilte filene i del 2 er endret. python3 skjold-os-sjekk.py på Media med etterlignet port. Én kjent feil på main. Midlertidig lokal loggsti utelatt.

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

1 feil. Serverloggen ligger i midlertidig mappe.

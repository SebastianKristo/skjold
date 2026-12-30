# Førstegangsoppsett for Skjold Media, runde 1

30.12.2026 · chatgpt/media-oppsett · [PR 1099](https://github.com/SebastianKristo/skjold/pull/1099) · kodecommit 42c1355d

## Hva som er endret

Web har ny veiviser med klikkbar meny, fremdrift, illustrasjoner basert på Media-logoen og egne steg for Samlingen, avspilling, undertekster, funksjoner, enheter og gjennomgang. Mobilnettlesere får sammenleggbar meny. Serveren lagrer fremdriften. iPhone, iPad, Mac, Apple TV, Android telefon, nettbrett, Fold og Android TV har ingen endringer i de native appene.

## Endrede filer under media

- server/src/routes/mediaSetup.ts og adminExtra.ts – registrerer og lagrer administratorens oppsett. server/test/mediaSetup.test.ts dekker tilgang, validering, begge oppstartsmodi og en simulert Jellyfin.
- web/src/App.tsx og pages/SetupEntry.tsx under web/src – velger Hjem eller oppsett etter innlogging. web/src/api/admin.ts knytter dette til serveren.
- web/src/pages/ServerSetupWizard.tsx, web/src/styles/setupwizard.css og web/public/oppsett/*.svg – meny, kort, steg, handlinger og ti lokale illustrasjoner.
- DELT web/src/pages/settings/FolderBrowser.tsx og web/src/styles/folderBrowser.css – samme mappevelger i administrasjon og oppsett. Sti, historikk, snarveier og søk i åpen mappe. Ingen rekursiv skanning.
- DELT web/src/pages/LinkDevicePage.tsx – kan også vises inne i oppsettet og melde tilbake ved kobling.
- CHANGELOG.md, docs/API.md og docs/showcase/skjold-apper.html – brukerendring, kontrakt og interaktiv webskisse.

## Endret oppførsel

Frittstående førstegangsbruk beholder kontoopprettelsen og starter så på Server. Eldre frittstående installasjoner med brukere får ingen automatisk veiviser. Skjold OS bruker eksisterende innlogging og går til Samlingen ved tom bibliotekliste uten lagret steg. Vanlige brukere går til Hjem. En 503 ved inngang gir tre nye forsøk. Ved vedvarende feil kan administrator prøve på nytt. En eldre server som svarer 404 på oppsettskallet får Hjem.

Ved navigasjon lagres innstillingene. Hopp over forkaster ulagrede endringer på steget. Opprettede biblioteker, koblede enheter og lagrede tester av OpenSubtitles gjelder umiddelbart. Å slå av OpenSubtitles og lagre fjerner leverandørens nøkkel og kontodetaljer. Et fullført oppsett kan åpnes igjen fra Innstillinger uten å starte om automatisk.

## Serveren og begge motorene

GET og PUT /api/admin/setup krever administrator med eksisterende requireAdmin. GET gir studio og step. PUT tar step og gir ok. Se docs/API.md for verdiene. Én tekstverdi mediaSetupStep i settings, ingen skjemamigrering. Fremdrift deles av alle administratorer. Sist lagrede steg gjelder frem til fullfort som er permanent. Begge motorer bruker GET /api/libraries til å lese samlingen. Eksisterende bibliotekskall tar name, type og paths ved opprettelse, name og paths ved redigering. GET /api/fs med path viser serverens mapper. Serverinnstillinger, POST /api/admin/providers/opensubtitles/test, GET /api/admin/local-address og enhetskobling bruker eksisterende API. Ingen nye offentlige kall.

## Koblingen til Skjold OS

Ingen endringer i server/src/index.ts, web/src/api/client.ts, auth, port, brukertabell, token, helse, SKJOLD_LIBRARIES eller monteringer. Ingen nye krav til OS eller Cloud. Mappevelgeren kan bare vise mapper som er montert og lesbare i Media. Behold skrivebeskyttede monteringer og vertens stier.

Resultat fra python3 ~/Downloads/skjold-os-sjekk.py media, uten lokal loggsti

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

Reverter kodecommiten og bygg web og server på nytt. Eldre kode overser mediaSetupStep. For å fjerne nøkkelen helt, ta sikkerhetskopi og fjern kun den raden i settings etter tilbakeføring. Biblioteker og andre innstillinger gjort av administrator beholdes.

## Hvordan det er prøvd

- web – npm test ga 27 av 27. npm run build besto med Vite-varsel om pakkestørrelse.
- server – npm run typecheck besto. npm test ga 633 bestått og 8 hoppet over før siste Jellyfin-test. I en ny kjøring under høy belastning besto 624, 10 feilet og 8 ble hoppet over. Begge oppsettstestene besto.
- Ny kjøring av de fem berørte filene og mediaSetup.test.ts med --test-concurrency=1 ga 73 bestått, 6 feil og 1 hoppet over. Feilene var i livetv-wireguard, livetv og theme-songs-autofetch. Testene som feilet varierte. Årsaken er ikke fastslått.
- Lokal Chrome med innebygd motor, midlertidige databaser og simulert OS-port. Kontrollerte konto, opprettelse av bibliotek fra mappevelger, fortsettelse etter avbrudd, lagring av funksjoner, fullføring og ny åpning. Prøvde enhetskode i frittstående modus med en lokal testklient. OS-administrator med ferdig bibliotek og vanlig OS-bruker gikk til Hjem. Bilder av web på 1440 × 915 under bilder/.

## Ikke prøvd

Fysisk Skjold OS, ekstern Jellyfin, ekte OpenSubtitles-konto, Skjold Cloud, avspilling på fysiske enheter og native apper. Jellyfin-testen dekker oppstart og lesing av bibliotek mot en testserver. Den dekker ikke hele veiviseren.

## Kjente feil og åpne spørsmål

OS-sjekkens kjente 403 på /api/admin/libraries er uendret. Oppsettet bruker /api/libraries. Hvis OS har en egen status for oppsett uten biblioteker, er denne ikke tilgjengelig her. Fravær av både bibliotek og lagret steg tolkes som behov for oppsett i OS.

## Det Claude bør se særlig på

Kontroller portinnsetting og monteringer, også ved tom samling i OS. Bevar særendringer i mobil-start/media og rettelsen for biblioteklisten. Prøv faktisk enhetskobling gjennom porten, OpenSubtitles og mediemapper uten skrivetilgang. Kontroller testfeilene på nytt før fletting.

## Tillegg 30.12.2026 – Hjem i OS

Sebastian ba om å fjerne Hjem og Aktivitet fra toppen og beholde hilsenen og tallene. web/src/pages/HomePage.tsx bruker OS-portens eksisterende studio-session til å skjule fanene og vise Hjem også ved gamle aktivitetslenker. Ingen endring i innlogging. Ta med denne filen i mobil-start/media. Webbygget og 27 tester besto. Lokal Chrome med simulert OS-port viste null faner og frittstående Media viste begge. Hilsen og felt for episodetall var til stede i begge visninger.

## Sidepanel og topplinje

DELT web/src/components/AppShell.tsx og web/src/styles/layout.css. Bibliotekvalgene og undermenyen åpnes i sidepanelet i begge webmoduser. Topplinjens tilbakepil skjules bare i OS. Chrome med simulert OS-port og to testbibliotek bekreftet plassering, Escape på begge nivåer, bytte mellom bibliotek og lukking utenfor. Webbygg og 27 tester besto.

Begge nivåene i bibliotekmenyen har nå 15 px tekst og 20 px ikoner. De åpnes og lukkes gradvis når brukeren tillater bevegelse. Profilknappen har ingen nedoverpil. Chrome-testen målte mellomliggende høyder i begge retninger og bekreftet at profilknappen åpner kontomenyen.

Søkefelt og treffliste i web/src/styles/layout.css er samlet i én form med åpning nedover. Kontrollert i Chrome ved 1440 og 390 px med lik bredde, 0 px mellomrom og lukking med Escape.

web/src/styles/miniplayer.css gir minispilleren avrundede hjørner, skygge og avstand fra skjermkanten. Kontrollert ved 320, 390, 880 og 1440 px i Chrome, inkludert minimering og stopp. Bildet bruker eksempeltittel, tid og fremdrift uten video. Webbygg og 27 tester besto.

web/src/styles/layout.css og miniplayer.css deler nå --shell-gap. Minispilleren og sidepanelet starter begge ved 8 px i Chrome ved 1440 og 880 px bredde.

Bibliotekoverskriften i web/src/pages/LibraryPage.tsx og web/src/styles/library.css viser bare Filmer eller TV-serier. Bekreftet begge i Chrome med sidemenyvalgene intakte. 27 webtester og bygg besto.

Web – MediaCard.tsx, delt Menu.tsx og browse.css. Plakatkort viser valg i selve bildet med rulling og lukking. Liggende kort beholder vanlig meny. Kontrollert i Chrome med simulerte søkeresultater ved 1440 og 390 px, samme plassering og størrelse, uendret nabokort, lukking og navigasjon til nedlasting. Ingen fysisk berøringsskjerm eller faktisk nedlasting testet. Webbygg og 27 tester besto.

Oppdatert plakatmeny – dekker hele kortet, inkludert tittel og årstall. Menyrader og skillelinjer går kant til kant. Målt i Chrome ved 1440 og 390 px med eksempeldata. Rulling, lukking, plassering og navigasjon besto.

Web – AppShell.tsx viser Favoritter, Samlinger, For deg og Se sammen under Mer, i tillegg til eventuelle løsnede biblioteker. Fjernet fire snarveier og automatisk åpning for de aktuelle sidene. Testet ved 1440 og 390 px i Chrome. Bygg og 27 tester besto.

Detaljsidene – fjernet biblioteknavn, servernavn og bibliotekmeny over plakaten samt tilhørende oppslag i DetailPage.tsx. browse.css beholder plass til sesong- og episodevalg bare når de vises. Testet alle fire innholdstyper med eksempeldata i Chrome. Webbygg og 27 tester besto.

Detaljsider – fjernet knappen for å gi eller endre vurdering. Eksisterende vurderinger beholdes. Kontrollert på fire innholdstyper med testdata i Chrome. Webbygg og 27 tester besto.

Oppdatering – fjernet også SiblingStepper og plassen over sesonger og episoder i DetailPage.tsx og browse.css. Kontrollert i Chrome med eksempeldata. Webbygg og 27 tester besto.

## Kontroll og rettelser 30.12.2026

Kjørt på Linux mot ekte Media-server med genererte filmer og episoder. Skjold OS er prøvd med den ekte porten (entry.go fra claude/beta2-ferdig) foran en server bygd med media.py. Bare Cloud-svarene og innloggingssiden var etterlignet. Jellyfin er 10.11.11, samme versjon som i Dockerfile.

Rettet:

- Windows mot Skjold OS: tilkoblingen ble avvist, og endringer fikk 403 fordi Electron fjernet Origin. Nå kommer innlogging og grensesnitt rett fra serveren når den svarer som Skjold OS. Frittstående servere bruker fortsatt den pakkede klienten.
- Windows: egen melding ved ukjent sertifikat, «Kopier» er tillatt på Medias egne sider, og Chromecast er skjult.
- Oppsettet og Hjem venter på en motor som starter (503) i stedet for å stoppe med feil.
- Enheter i Skjold OS viser ikke lenger kode og beholderens adresse. Porten slipper ikke inn enheter uten Skjold OS-innlogging.
- 403 på /api/admin/libraries bak porten, og mapper lagt til etter første oppstart, er hentet fra skjold-os.
- Demoen bruker bare eksempeldomener.

Plattformforskjeller: Mac spiller av med AVPlayer og har AirPlay. Windows følger Chromium og har ingen casting. På Windows lagres nedlastinger som vanlige filer.

Ikke prøvd: fysisk Windows-maskin, TestFlight på Mac, fysisk Chromecast eller AirPlay, og OpenSubtitles med ekte konto.

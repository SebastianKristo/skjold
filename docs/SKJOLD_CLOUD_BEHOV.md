# Hva trenger appene fra Skjold Cloud?

Her kan alle som jobber med Skjold melde inn behov, avklare hva Cloud skal levere og følge arbeidet frem til det er testet i appen.

For samordning av Finans og Kalender mellom Cloud-agenten og KI-agenten bruker vi [felles meldinger for Cloud og lokal KI](CLOUD_LOKAL_KI.md).

## Slik bruker vi listen

1. **Appen** leser siste versjon på `main` og søker etter samme behov i listen og åpne pull requests. Legg til appens navn og krav i en eksisterende sak hvis behovet er felles.
2. **Ved et nytt behov** kopierer du malen til slutten av «Åpne saker». Bruk en unik ID, for eksempel `drive-20261221-domenebytte`. Skriv hva som stopper opp, og hvordan løsningen kan testes.
3. **Skjold Cloud** svarer i samme sak med dato, beslutning, eventuelle avklaringer og lenke til API-dokumentasjon eller kode. Oppgi hvilken versjon som trengs, og hvordan eldre klienter påvirkes. Sett status til `Klar for test` når løsningen kan prøves.
4. **Appen** tester, fører resultatet i saken og melder fra om feil. Flytt hele saken til «Ferdige saker» når alle berørte apper har bekreftet at det virker.

Bruk statusene `Ny`, `Trenger avklaring`, `Under arbeid`, `Klar for test` og `Ferdig`. Oppdater via en avgrenset pull request. Bevar andres endringer ved samtidige oppdateringer. Del saks-ID og lenke i chatten. Filen sender ingen automatisk beskjed til andre chatter.

**Personvern og selvhosting** Bruk fiktive eksempler. Utelat personopplysninger, private domener, IP-adresser, nøkler, passord, autentiseringskoder og rålogger. Hver installasjon bruker egne kontoer, data og domene. Beskriv hvem som skal få tilgang, og hvordan vi kontrollerer at andre brukere og installasjoner holdes adskilt.

Se også [selvhosting og kontosøknader](SELVHOSTING.md) og [Logg inn med Skjold](logg-inn-med-skjold.md).

## Mal

```markdown
### <app-ÅÅÅÅMMDD-kortnavn> – <kort tittel>

- **Status** Ny
- **App og plattform** <navn, iOS, Android, web eller annet>
- **Dato og prioritet** <ÅÅÅÅ-MM-DD, blokkerer utgivelse eller kan vente>
- **Behov** <hva prøver brukeren å gjøre, og hva mangler i dag?>
- **Ønsket støtte fra Cloud** <funksjon, data eller API og nødvendige rettigheter>
- **Test** <konkrete steg og forventet resultat, inkludert tilgangskontroll>
- **Lenker** <relevant kode, dokumentasjon eller PR>
- **Svar fra Cloud** Avventer
- **Testresultat per app** Avventer
```

## Åpne saker

<!-- Sett inn nye saker her, over «Ferdige saker». -->

### finans-20261222-epost – Koble innboksen til Skjold-kontoen

- **Status** Under arbeid
- **App og plattform** Skjold Finans med Glimt, Lab, web, iOS og Android
- **Dato og prioritet** 2026-12-22, P1, blokkerer felles e-postimport
- **Behov** Brukeren skal sette opp innkommende e-post én gang under kontoen som for Kalender. Dagens lokale IMAP-oppsett i Lab og utgående Skjold Post dekker ikke dette.
- **Ønsket støtte fra Cloud** Tilby kontotilkobling, status og tilbakekalling per postkasse, app og paret server. Vis hvilke dokumenttyper Finans får lese og hvordan de behandles i Lab. Krev aktivt samtykke. Dokumenter oppsettslenke, leverandørvalg (Gmail, Microsoft og egen IMAP), egne OAuth-klienter og returadresser på installasjonens domene. Behold postkassehemmeligheter hos tilkoblingstjenesten. Lokal Proton Bridge kan fortsatt brukes i Lab.
- **Test** Koble konto A på egen installasjon. Tillat Finans på én server. Kalender, familiemedlem B, en annen server og en annen installasjon med samme lokale brukernavn skal ikke få tilgang. Trekk tilbake Finans uten å bryte Kalender. Kontroller at ny henting stoppes.
- **Lenker** [Kalendermegler](../lab/server/kalender/google-megler.js), [lokal import](../lab/server/finans/mail.js), [utgående e-post](epost.md)
- **Svar fra Cloud** Proton Bridge og Gmail med lokal leser, samtykke og tilbakekalling for eier per Lab. Én postkasse per leservolum. [Oppsett og API](FINANSPOST.md)
- **Testresultat per app** Finans 2026-12-23 på d3a9e35f, isolert Cloud og Lab med simulert IMAP og Kalender. Bare valgt Lab med riktig konto og samtykke fikk hente. Familiemedlem, annen familie, annen server, Kalender-token og separat installasjon med samme kontonavn ble avvist. Tilbakekalling stoppet leser og henting med gammel markør. Kalender kunne fortsatt fornye tilgang. Oppsett i klientene og leverandørvalg utover Gmail og Proton gjenstår.

### finans-20261222-bilag – Hent bare godkjente kjøpsdokumenter

- **Status** Trenger avklaring
- **App og plattform** Skjold Finans med Glimt, Lab-server og web, status på iOS og Android
- **Dato og prioritet** 2026-12-22, P1, blokkerer import fra Cloud
- **Behov** Hent kvitteringer, ordrebekreftelser, fakturaer og kreditnotaer automatisk og på forespørsel. Uvedkommende e-post skal aldri sendes til Finans. Ingen endring av lest-status eller flytting av e-post.
- **Ønsket støtte fra Cloud** Avklar forslag til skrivebeskyttet POST `/api/cloud/servers/{serverId}/mail/finance/pull` med paret servers Basic-autentisering. Valider server, kontokobling og aktivt samtykke ved hvert kall. Forespørsel `{sub,cursor,limit:5,kinds:["receipt","order","invoice","credit_note"]}` med null ved start. Svar `{sub,enabled:true,next,messages:[{kind,eml}]}` med base64-kodet RFC822, stabil Message-ID og relevante vedlegg. Maks 12 MiB JSON. Avklar store dokumenter. Returner ikke-tom ugjennomsiktig neste markør også ved tom side, maks 2048 tegn. Tillat gjentakelse ved avbrudd. Foreslår 403 ved manglende samtykke og 410 ved utløpt markør.
- **Test** Send en fiktiv ordre, en PDF-kvittering og et privat brev. Bare de to første skal nå As private kø. Gjenta siden etter et brudd uten dubletter. B skal ikke kunne bruke As markør eller søke opp bilagene i Glimt. Del én varelinje med B i Lab og kontroller at e-post, vedlegg og andre linjer forblir private. Test tilbakekalling med gammel markør.
- **Lenker** [Import](../lab/server/finans/mail.js), [bilagskø og tilgang](../lab/server/finans/routes.js)
- **Svar fra Cloud** Pull med paret Lab og eiers sub. Ett bilag per side, maks 6 MiB rå melding. Kun eksplisitte mapper. [Oppsett og API](FINANSPOST.md)
- **Testresultat per app** Finans 2026-12-23 på d3a9e35f. En fiktiv ordre og en PDF-kvittering kom én gang hver i As private kø etter avbrudd og nytt forsøk. Leseren åpnet kun valgte mapper i lesemodus. Brevet i innboksen ble liggende. B fikk verken bruke As markør eller se bilag i Glimt. **Avvik** Et privat testbrev plassert i den godkjente kvitteringsmappen ble også sendt til Finans. Skal leseren kontrollere innhold før overføring? Testen dekket import til køen. OCR og KI var utilgjengelige, og deling av én varelinje uten original er ikke bekreftet.

### finans-20261222-servervalg – Finn riktig Lab på egen installasjon

- **Status** Under arbeid
- **App og plattform** Skjold Finans, iOS og Android
- **Dato og prioritet** 2026-12-22, P2, kan vente siden manuell serveradresse finnes
- **Behov** Mobilappen trenger en dokumentert vei fra valgt Cloud til brukerens Lab uten forhåndsvalgt privat domene. Innlogging og synk mot kjent Lab finnes allerede.
- **Ønsket støtte fra Cloud** Bekreft eksisterende API eller dokumenter hvordan innlogget bruker velger blant egne godkjente Lab-servere med HTTPS-adresse og stabil server-ID etter domenebytte. Ingen tilgang til regnskap gjennom oppslaget. Behold lokal manuell tilkobling. Finans håndterer selv servervalg, PKCE og avgrensede Lab-rettigheter.
- **Test** Bruk to selvhostede installasjoner og to kontoer. Bare godkjente servere skal vises. Bytt domene og fjern tilgangen. Kontroller at ingen gamle tilgangsnøkler sendes til ny adresse.
- **Lenker** [Servervalg](../finans-app/FinanceLogin.tsx), [innlogging](logg-inn-med-skjold.md), [mobilutgave](https://github.com/SebastianKristo/skjold/pull/931)
- **Svar fra Cloud** Egne servere med stabil ID og HTTPS-adresse vises i kontoøkten på web. Mobil bruker fortsatt manuell adresse. [Oppsett og API](FINANSPOST.md)
- **Testresultat per app** Finans 2026-12-23 på d3a9e35f. Kontooppslaget på web ga eierens server-ID og HTTPS-adresse. Familiemedlemmet og en annen familie fikk ikke opp eierens Lab. 2026-12-27 på b1ba2175 besto 41 klienttester og én ekstra isolert test med to simulerte installasjoner og to fiktive kontoer. Ved ny paring etter domenebytte gikk bare den nye nøkkelen til den nye Finans-adressen fra Skjold OS. Dette dekker ikke valg mellom flere godkjente Lab-servere med stabil ID. Tilbakekalling og domenebytte med aktiv økt gjenstår på mobil.

### musikk-20261222-standardbibliotek – Familiens bibliotek ved første innlogging

- **Status** Ny
- **App og plattform** Skjold Musikk på iOS, iPadOS, Android og nett
- **Dato og prioritet** 2026-12-22, kan vente. Administratoren kan velge standard i Musikk.
- **Behov** La familiens administrator velge et delt bibliotek i Cloud som nye medlemmer får når de hopper over oppsettet.
- **Ønsket støtte fra Cloud** Knytt en valgfri, stabil bibliotek-ID til familiens Musikk-server og lever den til den aktuelle serveren gjennom den autentiserte koblingen. Bare administrator skal kunne endre valget. Musikk kontrollerer tilgangen lokalt. Cloud trenger ingen adresser eller innlogging til musikkildene.
- **Test** Sjekk to familier og to servere. Privat, ukjent eller utilgjengelig kilde skal aldri gi ny tilgang. Et personlig valg skal overstyre standarden. Eldre Cloud skal fortsatt fungere.
- **Lenker** [Førstegangsoppsett](../musikk/server/src/musikkOppsett.ts) og [bibliotekvalg](../musikk/server/src/library.ts)
- **Svar fra Cloud** Avventer
- **Testresultat per app** Lokal standard og tilgangskontroll er testet i Musikk. Avventer Cloud.

## Ferdige saker

<!-- Behold saks-ID, svar, lenker og testresultater. -->

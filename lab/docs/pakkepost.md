# Pakkepost

Pakkepost er avslått som standard. Bruk en separat leser, en egen koblingskode og et nytt volum per konto. Aldri gjenbruk Finans-køen, tilgangsnøkkelen eller volumet. Før aktivering må Skjold Cloud støtte config, inn og pull under `/api/cloud/servers/{serverId}/mail/packages/`. Sjekk at Lab har en aktiv Cloud-kobling med HTTPS og at brukeren har koblet kontoen sin.

## Leser

1. Opprett en dedikert mappe hos e-postleverandøren, for eksempel Skjold-Pakker. Legg først bare en fiktiv fraktmelding der. Sett opp eventuelle filterregler hos leverandøren.
2. Be om egen koblingskode for Pakker i Cloud. Lag en beskyttet JSON-fil utenfor repoet med feltene `origin` (Cloud sin HTTPS-opprinnelse), `provider` (gmail eller proton), `user`, `pass` (app-passord eller Bridge-passord) og `code`. For Proton kreves også `pin` med `pem` og `fingerprint` fra det verifiserte Bridge-sertifikatet. Bytt kobling ved kontobytte. Ingen passord skal sendes til Lab, Cloud eller mobilappen fra leseren.
3. Bygg fra lab-mappen med `docker build -f deploy/pakkepost/Dockerfile -t skjold/pakkepost:test .`. Kjør én gang i et isolert nett med tilgang til Cloud og valgt posttjeneste. Monter filen skrivebeskyttet på `/run/secrets/pakkepost.json` og eget skrivbart volum på `/data` for UID 1000. Ved Proton må leseren nå protonmail-bridge på port 143 med STARTTLS. Gmail bruker IMAP med TLS. Kjøringen avsluttes etter én runde. Bruk en lokal tidsplan uten overlapp etter verifisering.
4. Før samtykke sendes bare valgbare mappenavn til Cloud (inntil 200). Velg én mappe i Cloud. Leseren kontrollerer samtykket, åpner bare den valgte mappen skrivebeskyttet og leser med UID og UIDVALIDITY. Ved stor melding (over 6 MiB), feil eller full kø stopper runden før posisjonen flyttes for den meldingen. Den prøves på nytt neste gang. Flytt eventuelt den store meldingen manuelt. Ingen reserve til innboksen.
5. Lab henter når Sporing har e-post aktivert og `SKJOLD_PAKKEPOST=1` er satt i Lab-containeren. Dette er et installasjonsvalg som erstatter gammel IMAP- og AliExpress-skanning i den periodiske sporingsjobben for alle brukere. Avklar overgangen for alle kontoer først. Den eksisterende jobben går hvert kvarter. Slå av bryteren for å gjenoppta forrige oppsett. Stopp leseren og trekk tilbake samtykket i Cloud. Slett lokale hemmeligheter separat ved avvikling. Allerede importerte pakker beholdes.

## Kontroll før drift

Bekreft at annen mappe aldri åpnes, en annen bruker ikke kan se pakken, samtykke kan trekkes tilbake og samme melding etter omstart ikke gir duplikat. Sjekk at bare hendelses-ID, tid, statuskode, nummer og transportør samt eventuelt lokalt nummer og lokal transportør går gjennom køen. Nummer og tid er personopplysninger. Ingen meldingsinnhold, emner, vedlegg eller lenker skal følge med. Detektering bruker tekst, emne og ParcelDelivery-data. Et ukjent format kan kreve manuell registrering. Ved overlevering trengs samme nummer eller et uttrykkelig lokalt nummer.

Ta konsistent backup av Lab-data før oppgradering. Nye tabeller er pakker_okter og pakker_import. Kolonnen gratis i hl_shipments har standard 0 for eksisterende data. Tidligere Lab-versjoner kjenner ikke gratisflagget. Før retur til gammel versjon må eventuelle betalte reserveoppslag være deaktivert.

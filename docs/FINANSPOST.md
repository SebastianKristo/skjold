# E-post til Finans

Åpne **Konto → E-post og backup** på egen Cloud (`/konto/?side=oppsett`). Første utgave gjelder eieren av en paret Skjold Lab med Finans-klienten for Cloud. Bruk én postkasse per leservolum og én tilkobling per Lab. Kontroller at riktig server og domene er valgt.

1. Velg Proton Mail eller Gmail og hvilke mapper du vil dele. Opprett bare de valgte mappene, med navnene `Skjold-Kvitteringer`, `Skjold-Ordre`, `Skjold-Faktura` eller `Skjold-Kreditnota`. Bruk etiketter i Gmail. Hele meldingen og alle vedlegg følger med, også eldre meldinger. Legg kun ett fiktivt bilag der først.
2. For [Proton Mail Bridge](https://proton.me/support/imap-smtp-and-pop3-setup) følger du Bridge-trinnet i veiviseren i Lab-mappen. Behold en eksisterende Bridge og bruk IMAP-brukernavn og passord fra `info`. Kontroller SHA-256-fingeravtrykket fra serveren før du godtar det. Ved sertifikatendring må du kontrollere på nytt. For [Gmail](https://support.google.com/mail/answer/185833?hl=no) bruker du et eget app-passord med totrinnsbekreftelse. Begge typer passord kan gi bredere posttilgang enn mappene leseren bruker. Gi dem bare til en server du stoler på.
3. Gi samtykke og kopier engangvisningen av lesernøkkelen. Kjør i mappen med oppdatert Lab Compose-fil på serveren. Bruk egen Cloud-adresse med HTTPS og skriv hemmelighetene i de skjulte feltene i terminalen.

```sh
docker compose build finanspost
docker compose run --rm finanspost node server/cloud/finanspost.js oppsett
docker compose up -d finanspost
```

4. Oppdater status i Cloud. Aktiver henting fra Cloud i Finans med samme konto. Kontroller at testbilaget kommer inn én gang. Stopp gammel IMAP-import i Lab før du deler ordinære bilag. Behold Bridge hvis den brukes av den nye leseren.
5. Ved bytte av nøkkel, stopp leseren med `docker compose stop finanspost`. La Finans hente ventende bilag først. «Trekk tilbake tilgang» i Cloud fjerner nøkkelen og ventende bilag. Allerede importerte bilag blir i Finans. Tilbakekall også ubrukte app-passord hos leverandøren. Gjenta oppsettet for ny tilgang. Lokale leseposisjoner nullstilles ved nytt oppsett, så tidligere meldinger kan bli sendt igjen.

Leseren lagrer nøkkel og IMAP-passord i klartekst i `/data/finanspost.json` med modus 0600 i eget Docker-volum. Beskytt server, volum og sikkerhetskopier. Å stoppe containeren eller trekke tilbake tilgangen sletter ikke filen. Cloud lagrer kun en hash av lesernøkkelen. Cloud kan dekryptere meldingen for levering til Lab. Køen inneholder ett kryptert bilag per tilkobling i opptil 24 timer per forsøk. Leseren prøver igjen ved utløp. Meldinger uten Message-ID eller over 6 MiB stopper importen. Flytt dem ut av bilagsmappen og importer manuelt.

## API for Finans

- Innlogget eier kan bruke GET `/api/hjem/konto/oppsett` med kontoøkt for å se egne servere og samtykker. Velg `kind=skjold-lab` med HTTPS-adresse og bruk server-ID som identitet. Be om ny bekreftelse ved adressebytte. Dette er et nettgrensesnitt. Mobilklienter beholder manuelt servervalg.
- POST `/api/cloud/servers/{serverId}/mail/finance/pull` med paret Lab sin Basic-autentisering krever eierens OIDC-subjekt og aktivt samtykke. Send JSON med `sub`, `cursor` (null først), `limit` fra 1 til 5 og `kinds` med de aktuelle typene receipt, order, invoice og credit_note.
- Svaret har `sub`, `enabled`, `next` og `messages` med inntil én melding (kind og eml som base64-kodet RFC822). Lagre next først etter varig import. Neste kall med denne markøren kvitterer for meldingen. Gjenta med forrige markør ved avbrudd. Fjern utløpt markør ved 410. Stopp ved 403. Unngå duplikater ved hjelp av Message-ID.

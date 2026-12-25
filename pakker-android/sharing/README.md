# Skjold Pakker – deling

Bygg Studio med `npm run build:desktop` i parcel. En ferdig distribusjon inneholder allerede dist/pakker. Kjør `docker compose -f sharing/compose.yaml up -d --build` fra mappen som inneholder dist og sharing. Plasser tjenesten bak en HTTPS-proxy på samme domene som nettversjonen. Ruten / og /api/share/ skal begge gå til tjenesten på 127.0.0.1:48703. Bruk tilgangsbegrensning og fartsgrenser i proxyen. Ikke mellomlagre svar eller logg forespørselskropper.

Sett PAKKER_URL til et HTTPS-domene uten sti. Sett SKJOLD_EPOST_FRA til en godkjent avsenderadresse for Skjold og konfigurer SMTP_HOST, SMTP_PORT, SMTP_USER og SMTP_PASS på serveren. Port 465 bruker TLS, andre porter krever STARTTLS. Ingen SMTP-hemmeligheter skal være i nettbygget eller Expo. Bygg mobilappen med EXPO_PUBLIC_PAKKER_URL satt til samme HTTPS-domene. Lenken åpner nettsiden med en knapp for parcelpocket://share. Det kreves en installert app med denne konfigurasjonen.

Deling bruker en selvstendig innboks per bekreftet e-postadresse. Bekreftelse med engangskode gjelder i 14 dager. Adressen for deling er uavhengig av demoprofilen. Profil → Delte pakker viser mottatte og utgående delinger. Appdeling krever tilgang til mottakerens e-postadresse for å lese. E-post, SMS og kopierte lenker kan leses av alle som har lenken. Deling avsender kun et øyeblikksbilde av status, transportør, sporingsnummer og demomerking. Transportørlenken kan gi ytterligere opplysninger. Stopp deling sperrer fremtidig tilgang til delingen, men kan ikke trekke tilbake tidligere kopier. Utløpte delinger fjernes ved neste API-kall. SQLite-volumet inneholder personopplysninger og må skjermes. Ved utlogging fjernes økten.

For en lokal test med fiktive data, kjør `PAKKER_PREVIEW=1 PAKKER_DB=/tmp/pakker-demo.sqlite python3 sharing/server.py` og åpne http://127.0.0.1:48703/?design=studio. Demo er kun for loopback og viser engangskoder på skjermen uten å kontakte e-postserveren. Hold databasen separat fra produksjon. Ingen demolenker virker på andre maskiner.

## Skjold OS med Cloud

Bruk `cloud.compose.yaml` alene, i stedet for å slå den sammen med den frittstående filen. Registrer Pakker som konfidensiell OIDC-klient hos installasjonens egen Cloud. Begrens tilgang til godkjente Pakker-brukere med verifisert e-post. Bruk `openid profile email` og returadresse `https://pakker.example.org/oauth2/callback` med ditt eget vertsnavn.

Sett e-postvariablene ovenfor og `PAKKER_URL` (HTTPS uten avsluttende skråstrek), `SKJOLD_ISSUER`, `PAKKER_CLIENT_ID`, `PAKKER_CLIENT_SECRET` og `PAKKER_COOKIE_SECRET` (32 tilfeldige byte i base64) i serverens hemmelighetslager. Fra parcel-mappen kjører du

```sh
npm run build:desktop
docker compose -f sharing/cloud.compose.yaml config -q
docker compose -f sharing/cloud.compose.yaml up -d --build
```

La HTTPS-proxyen kun sende trafikk til 127.0.0.1:48703. Fjern innkommende identitetshoder og unngå å logge delingslenker. Python-tjenesten stoler på interne identitetshoder fra [OAuth2 Proxy](https://oauth2-proxy.github.io/oauth2-proxy/configuration/overview/) og må aldri eksponeres direkte. Hold andre containere utenfor det private nettverket. Ta konsistente SQLite-kopier av volumet `pakker_cloud` før oppdatering. Behold samme utsteder for dette volumet.

Åpne `/?design=studio#arkiv` på Pakker-domenet. Verifiser innlogging med to testkontoer, isolerte lister, e-post og stopp av deling før produksjon. Lokale tester kjøres med `python3 -m unittest discover -s sharing -p test_cloud.py` og `node sharing/web-test.cjs`.

Mobilens WebView for deling støtter foreløpig den frittstående tjenesten. Før overgang til Cloud må mobilklientene håndtere systeminnlogging med sikker retur til appen, knytte riktig konto til deling og synkronisere listen med versjonskontroll. Lokal sporing skal fortsatt virke uten innlogging.

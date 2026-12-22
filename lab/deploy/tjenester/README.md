# Skjold Kalender, Finans og Proton Mail Bridge på Unraid

Bygg fra denne mappen. Bruk samme versjon av Lab for webressursene og API-et. Sett LAB_IMAGE til et versjonert lokalt bilde ved behov.

```sh
docker build --target kalender -t skjold/kalender:1 .
docker build --target finans -t skjold/finans:1 .
docker build -t skjold/protonmail-bridge:1 ../protonmail-bridge
```

Sett LAB_ORIGIN til Lab sin faste LAN-adresse med protokoll og port, uten avsluttende skråstrek. Publiser port 3000 på to ulike LAN-porter. Bruk samme vertsnavn som Lab ved delt økt. Ikke eksponer portene på internett. Webappene har egne statiske filer og tjenere. Lab beholder dynamiske sider, API, rettigheter, AI-innstillinger og én database. Ingen av de nye tjenestene skal montere Lab sitt datavolum. Ved oppdatering av Lab må nettappene bygges på nytt for å få de siste webressursene.

Gi Finans en privat katalog på /data med eier 1000 og modus 700. Koble bare Finans og Bridge til det egne Docker-nettet skjold-post. Bridge bruker alias protonmail-bridge og permanent privat volum på /root. Ikke publiser IMAP eller SMTP. Ved første start kan Bridge vente med kommandoen under og bash som entrypoint med argumentet -c.

```sh
until test -f /root/.skjold-klar; do sleep 3; done; exec bash /protonmail/entrypoint.sh
```

## Første innlogging

Bruk en betrodd terminal med kryptert forbindelse eller lokal konsoll. Kjør følgende når Bridge venter.

```sh
docker exec -it skjold-protonmail bash /protonmail/entrypoint.sh init
```

Skriv `login`, deretter `info` i Bridge. Behold IMAP-brukernavnet og Bridge-passordet privat. Avslutt med `exit` og start normal drift etter vellykket innlogging.

```sh
docker exec skjold-protonmail touch /root/.skjold-klar
docker exec skjold-protonmail sh -c 'openssl s_client -starttls imap -connect 127.0.0.1:143 </dev/null 2>/dev/null | openssl x509 -noout -fingerprint -sha256'
```

Bruk [veiviseren for Finans](../../../docs/FINANSPOST.md). I siste trinn erstatter følgende kommando Compose-kommandoene. Sammenlign fingeravtrykket før du skriver inn IMAP-passordet.

```sh
docker exec -it skjold-finans node server/cloud/finanspost.js oppsett
```

Finans sjekker den lokale konfigurasjonen hvert andre minutt. Bruk bare én leser. Lab henter bilag fra egen Cloud hvert tiende minutt. AI-behandling bruker innstillingene i Lab etter import. Bridge sender ingen post direkte til en språkmodell.

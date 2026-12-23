# Skjold Kalender, Finans og Proton Mail Bridge på Unraid

Bygg fra lab-mappen. Bildene bruker felles kildekode, men har hver sin API-prosess, økter og data. Sett OLLAMA_URL og OLLAMA_MODEL per container.

```sh
docker build -f deploy/tjenester/Dockerfile --target kalender -t skjold/kalender:2 .
docker build -f deploy/tjenester/Dockerfile --target finans -t skjold/finans:2 .
docker build -t skjold/protonmail-bridge:1 deploy/protonmail-bridge
```

Stans skriving i Lab og ta sikkerhetskopi. Kjør eksemplet for hver tjeneste med hver sin tomme mappe eid av UID 1000. Originalene beholdes til du har kontrollert flyttingen. Aktive økter, koblingsnøkler og integrasjonshemmeligheter flyttes ikke. Brukere med tofaktor må migreres separat før flytting.

```sh
docker run --rm --network none -v "$KILDE:/kilde:ro" -v "$MAAL:/data" skjold/kalender:2 deploy/tjenester/flytt.mjs
```

Monter bare egen målmappe på /data i drift. Bruk egen HTTPS-adresse per tjeneste. Etter kontroll legger du adressene i Lab sin /data/tjenester.json og starter Lab på nytt. Eksempel med fiktive adresser

```json
{"kalender":"https://kalender.example.org","finans":"https://finans.example.org"}
```

Gamle API-er svarer 410. Oppdater mobilklientenes serveradresser. Før tilbakeføring må du ta vare på eventuelle nye data i hver tjeneste.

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

Finans sjekker den lokale konfigurasjonen hvert andre minutt. Bruk bare én leser. Velg Selvstendig Finans i Cloud. Bilag importeres lokalt hos hovedbrukeren. Bridge sender ingen post direkte til en språkmodell.

## Åpne Finans fra Skjoldlab

Lenk til `/finans/lab` på Finans-serveren i samme fane. Vanlig innlogging gjelder. Krysset øverst til høyre går tilbake til Skjoldlab. Direkte besøk på `/finans/` beholder profilknappen.

På en samlet installasjon går krysset til `/`. Ved delt drift videresender også Skjoldlab `/finans/lab` til den konfigurerte Finans-serveren. På en separat Finans-server kan du angi `SKJOLD_LAB_URL` som nettleserens adresse til Skjoldlab, for eksempel `https://lab.example.org`. Bare protokoll, vertsnavn og port brukes. Uten denne innstillingen byttes prefikset `finans.` til `lab.` eller, for adresser uten prefikset, porten til 3000. Bruk en eksplisitt adresse hvis oppsettet avviker.

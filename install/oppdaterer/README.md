# Skjold Oppdaterer

En liten container som oppdaterer de andre Skjold-containerne når du trykker **Oppdater nå** i appen. Skjold Musikk bruker
den først; de andre tjenestene kan bruke den på samme måte.

- Image: `ghcr.io/sebastiankristo/skjold/oppdaterer:latest` (bygges av `.github/workflows/docker.yml`)
- Unraid-mal: [`../unraid/skjold-oppdaterer.xml`](../unraid/skjold-oppdaterer.xml)
- Bare Node 22, ingen npm-avhengigheter. Tester: `npm test` (mot en falsk Docker).

## Slik virker det

Oppdatereren har Docker-socketen (`/var/run/docker.sock`) og lytter på port **8099** på Docker-nettverket `skjold`.
Porten publiseres ikke på Unraid, så bare containere på `skjold` når den, på `http://skjold-oppdaterer:8099`.

| Kall | Hva |
|---|---|
| `GET /status/:container` | Versjonen som kjører (digest, revisjon, dato), den nyeste i registeret, om en oppdatering finnes, når det sist ble sjekket, og siste oppdatering. Registeret sjekkes høyst hver 6. time; `?sjekk=1` sjekker nå |
| `POST /oppdater/:container` | Henter og bytter ut containeren. Svarer `202` med en gang, for containeren som spør blir stoppet underveis |
| `GET /logg/:container` | Loggen fra siste oppdatering (tekst) |
| `GET /helse` | `{ "ok": true }` |

`:container` er navnet (`skjold-musikk`), id-en, eller **`meg`**: containeren som spør, funnet ut fra IP-adressen.

### Oppdateringen, steg for steg

1. Les oppsettet til containeren (`docker inspect`).
2. Hent samme image og tagg på nytt (`docker pull`). Er det ikke noe nytt, stopper den her.
3. Lag en ny container ved siden av, `<navn>-ny`, med samme Config, HostConfig, nettverk (alle, med faste IP-er og
   aliaser) og etiketter, også Unraid sine (`net.unraid.docker.*`). Det som kom fra det gamle imaget (miljøvariabler som
   `NODE_VERSION`, kommando, helsesjekk …) tas ikke med, så det nye imaget får sine egne. Det du har satt i malen blir med.
4. Stopp den gamle, og gi den navnet `<navn>-forrige`.
5. Gi den nye det riktige navnet, start den, og vent til den kjører (eller er *healthy*, hvis imaget har helsesjekk).
6. Fjern den gamle containeren, og det gamle imaget hvis ingen andre bruker det.
7. Går noe galt i steg 4–5, rulles det tilbake: den nye fjernes, den gamle får navnet sitt igjen og startes.

Bare én oppdatering kjører om gangen. Status og logg ligger i minnet og overlever at appen starter på nytt (men ikke at
oppdatereren gjør det).

## Sikkerhet

Docker-socketen gir full kontroll over verten: den som kan snakke med den, kan starte en container med hele disken
montert. Derfor får **ikke** hver app socketen. Bare oppdatereren har den, og den gjør bare én ting, med faste regler:

- **Ingen fritt oppsett.** API-et tar ikke imot image, volumer, miljøvariabler eller noe annet oppsett. Den kan bare
  hente den nyeste versjonen av **samme** image og tagg, og lage en ny container med **samme** oppsett som før. Selv om
  noen får tak i API-et, kan de ikke bruke det til å montere disker eller starte noe annet.
- **Bare Skjold-images.** Bare containere med image som begynner på `ghcr.io/sebastiankristo/skjold/` kan røres.
  Postgres, Navidrome, Lyrion og alt annet avvises. Containere låst til én digest (`…@sha256:…`) avvises også.
- **Aldri seg selv.** Oppdatereren oppdaterer ikke sin egen container (sjekkes både på id og image). Den oppdateres fra
  Unraid sin Docker-fane.
- **Bare deg selv.** En container får bare spørre om og oppdatere **sin egen** container. Oppdatereren slår opp
  IP-adressen til den som spør blant containerne Docker kjenner. Skjold Musikk kan altså oppdatere Skjold Musikk, men
  ikke Skjold Drive. IP-adressene på et Docker-nettverk deles ut av Docker, og kan ikke forfalskes fra en vanlig container.
- **Nøkkel (valgfri).** Settes `SKJOLD_OPPDATERER_NOKKEL`, kan den som sender `Authorization: Bearer <nøkkel>` oppdatere
  alle Skjold-containerne (fortsatt bare `ghcr.io/sebastiankristo/skjold/`). Det trengs for containere som ikke er på et
  Docker-nettverk (som `skjold-backup` med `host`), eller for et felles kontrollpanel. Feil nøkkel gir `401`.
  Sammenligningen tar like lang tid uansett, så tiden avslører ikke nøkkelen.
- **Ingen port på verten.** Malen publiserer ikke 8099. Bare containere på `skjold` når oppdatereren. Ikke legg til en port
  med mindre du har en grunn og har satt nøkkelen.
- **Root i containeren.** Docker-socketen eies av root på Unraid. Det er greit fordi koden er liten, uten avhengigheter,
  og bare gjør det som står over.

Det verste en container på `skjold`-nettverket kan gjøre, er altså å be om at **den selv** blir oppdatert til nyeste
versjon av sitt eget image.

## Bruke den fra en tjeneste

```ts
const url = process.env.SKJOLD_OPPDATERER_URL || 'http://skjold-oppdaterer:8099';
const st = await fetch(`${url}/status/meg`).then((r) => r.json());   // { naa, nyeste, oppdateringTilgjengelig, jobb, … }
if (st.oppdateringTilgjengelig) await fetch(`${url}/oppdater/meg`, { method: 'POST' });   // 202, så starter vi på nytt
```

`jobb.tilstand` går `henter` → `lager` → `bytter` → `starter` → `ferdig` (eller `feilet` / `rullet-tilbake`, med `feil`).
Tjenesten blir stoppet under `bytter`, så web-appen må tåle at serveren er borte et lite øyeblikk, og spørre igjen
når den er tilbake. Skjold Musikk (`musikk/server/src/oppdaterer.ts` og siden **Oppdateringer**) viser hvordan.

## Godt å vite

- **Unraid sin Docker-fane** viser den nye containeren som før (samme navn, ikon og WebUI). «Update ready» kan stå til
  Unraid sjekker på nytt; trykk **Check for Updates**.
- **Docker Compose:** etikettene til Compose blir med, så `docker compose` kjenner igjen containeren. Kjører du
  `docker compose up` etterpå, kan Compose lage den på nytt én gang til; det er ufarlig.
- Feilsøking: loggen til `skjold-oppdaterer` i Docker-fanen viser hvert steg.

### Bekreftelse fra den enkelte app i Skjoldlab

Knappen i appmenyen bruker HTTPS-adressen til Lab fra Skjold Cloud. Administratoren logger inn i Lab, kontrollerer tjenesten og bekrefter. En lenke eller en GET starter aldri en oppdatering. Musikk kan fortsatt spørre direkte fra sin egen container.

På Unraid åpner du først /oppdater/drive i Lab som administrator. Dette oppretter data/update/skjold med tilgang for Lab-gruppen. Monter bare denne undermappen som /lab i Skjold Oppdaterer, sett SKJOLD_LAB_SOCKET=1 og sett primærgruppen til samme PGID som i Lab med `--user 0:PGID` (for eksempel `--user 0:100` når PGID er 100). En tilleggsgruppe alene kan gi feil gruppe på socketen. Bruk en lokal disk med støtte for Unix-socket og gruppe som arves fra mappen. Ikke del den med andre tjenester. Bare oppdatereren skal ha tilgang til Docker-proxyen. Tilgangen slås av ved å ta bort miljøvariabelen og monteringen.

Lab kan be om siste utgave på samme pakkekanal for de navngitte tjenestene i src/lab.js. Notat API og Bilder ML bekreftes separat. Databaser, Lab og oppdatererne er utelatt. Gamle pakker byttes aldri automatisk til ny kanal. Ta sikkerhetskopi før større versjonshopp. Tilbakerulling av en container tilbakestiller ikke databasemigreringer.

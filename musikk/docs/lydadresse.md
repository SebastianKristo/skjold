# Adressen Lyrion og Skjold-enhetene henter lyden fra

Lyrion og Skjold-enhetene henter sangene selv fra Skjold Musikk (`/api/stream/<id>?t=<lydtoken>`). Adressen må være
en de når på hjemmenettet. Den offentlige adressen (`https://musikk.eksempel.no`) virker ofte ikke: hårnålsruting,
Cloudflare, eller en reserve i klyngen som svarer «bytter server». Da hopper Lyrion gjennom hele køen.

## To felt (Innstillinger → Skjold Cast og høyttalere)

| Felt | Innstilling | Gjelder |
|---|---|---|
| Adressen Lyrion henter musikk fra | `streamBase` | Squeezebox og andre Lyrion-spillere |
| Adressen Skjold-enhetene henter musikk fra | `streamBaseEnhet` | Skjold-enhetene (S1, Node, Touch, Røst …) |

Begge kan stå tomme. Den ene overstyrer ikke den andre. Appen sender bare feltene du har endret.

- En adresse på hjemmenettet i feltet brukes alene (admins valg).
- En offentlig adresse i feltet brukes aldri blindt. Den prøves etter adressene på hjemmenettet. En gammel offentlig
  adresse fra før #600 fjernes én gang ved oppstart (`streamBaseFjernet` viser hvilken).

## Slik velger serveren (lydadresse.ts)

1. Adressen Lyrion selv har hentet testlyden fra (`lydBaseBekreftet`, `lydBaseBekreftetEnhet`).
2. `SKJOLD_LOCAL_URL`, så det andre feltet.
3. Lyrions maskin: IP-en Lyrion rapporterer (`serverstatus`) og vertsporten (`KLANG_HOST_PORT`).
4. Serverens LAN-IP.
5. Docker, bare for Lyrion: containernavnet (`skjold-musikk`) når Lyrion står i samme Docker-nett, og containerens IP
   og `127.0.0.1:<vertsport>` når Lyrion står på verten (`network_mode: host`).
6. Lærte lokale adresser og adressen appen brukte.
7. Det du skrev inn (offentlig), så den offentlige adressen.

Hver kandidat sjekkes ved at serveren spør seg selv på adressen. Selvsjekken går fra containeren, så den kan ta feil
begge veier. Derfor er testlyden beviset: Lyrion får én testlyd per adresse i kø, hopper over dem den ikke når, og den
første den henter, lagres. Det skjer når du trykker «Test avspilling på enheten», og av seg selv første gang en
avspilling feiler (da spilles køen igjen med adressen som virker).

## I Docker

- Stacken (`install/compose/docker-compose.yml`): sett `VERT_IP`, så får Musikk `SKJOLD_LOCAL_URL=http://<VERT_IP>:<KLANG_HOST_PORT>`.
- Unraid (`install/unraid/skjold-musikk.xml`): feltet «Lokal adresse», f.eks. `http://192.168.1.20:4747`.
- Tomt går også: testlyden finner adressen.

## API

- `GET /api/outputs/settings`: `streamBase`, `streamBaseEnhet`, `streamBaseAuto` og `streamBaseEnhetAuto` (`url`, `kilde`, `tekst`, `sjekket`, `prøvd`).
- `PUT /api/outputs/settings`: bare feltene som er med, endres. Svarer med `merknad` når en offentlig adresse ikke lagres.
- `GET /api/outputs/lydbase?for=enhet`: adressen Skjold-enhetene henter fra (for Skjold-appen).
- `POST /api/outputs/:id/test`: `ok`, `base`, `kilde`, `mål`, `prøvd`, `byttet`, `funnet`.
- Statusen til en spiller (`feil`) har `prøvd` (adressene og hvorfor hver feilet) og `innstilling` (appen viser «Åpne innstillingen»).

## Skjold-enhetene i datamodellen (outputs.ts)

`SkjoldInfo` har `kilde` (`innstilling`, `lyrion` eller en annen, f.eks. `cloud`). En ny kilde er en `SkjoldKilde`
(`(spillere) => Promise<SkjoldInfo[]>`) i `AppDeps.skjoldKilder`. `samleSkjold` slår kildene sammen (samme Lyrion-spiller,
id eller adresse = samme enhet).

# Sikkerhetskopi og gjenoppretting av Skjold Bilder

## Hva er med?

Standardoppsettet i Docker Compose tar en lokal kopi av data og opplastinger.
Ved import med lenker ligger originalene fortsatt i Immich eller i et eksternt bibliotek.
Ta med disse mappene selv om miniatyrene allerede vises i Bilder.

| Kilde i Bilder | Plass i kopien under `bilder/` |
| --- | --- |
| Innebygd Postgres | `data/hytte/bilder-ÅÅÅÅ-MM-DD.sql.zst` |
| `/data/upload`, også kopierte Immich-filer | `bibliotek/bilder/` |
| `/immich` | `bibliotek/immich/` med tillegget |
| `/bibliotek` | `bibliotek/eksternt/` med tillegget |
| `/external` dersom den er montert separat | Legg selv til `bibliotek/external/` |

## Ta med lenkede originaler

Kontroller først at kildene er riktig montert og at målet er på en annen disk med nok plass.
Tillegget kopierer **hele** mappene, også private filer utenfor Bilder. Begrens tilgangen.
Kopimålet må ligge utenfor kildene. Unngå å kopiere samme mappe to ganger.
Ikke bruk tillegget hvis mappene allerede har en egen fullgod kopi.

Bruk samme prosjekt, variabler og arbeidsmappe som for eksisterende Compose-oppsett.
Legg `docker-compose.bilder-kopi.yml` ved siden av hovedfila. Kontroller oppsettet først.

```sh
docker compose -f docker-compose.bilder.yml -f docker-compose.bilder-kopi.yml config -q
docker compose -f docker-compose.bilder.yml -f docker-compose.bilder-kopi.yml up -d --no-deps skjold-nattkopi
```

Sjekk tidspunktet i `bilder/sist-ok` og datoen på selve databasekopien etter nattkjøringen.
En gammel databasekopi kan være med i en fersk nattkopi.
Velg hele den lokale kopimappa som kilde for en versjonert jobb i Skjold Backup på et annet sted.
Kontroller at jobben faktisk omfatter alle mappene i tabellen og at ingen filtre utelater videoer.
Dette tillegget endrer ingen eksterne jobber. Behold Immich og eksisterende kopier.

## Prøv en ekstern kopi isolert

1. Hent én ferdig versjon fra Skjold Backup til et tomt testområde. Behold den eksterne kopien urørt.
2. Bruk en tom, isolert Postgres 16 med pgvector og rollen `bilder`. Ikke koble testen til tjenester, produksjonsdata eller Cloud. Ikke start Bilder-serveren eller jobbene mot denne databasen.
3. Kontroller arkivet med `zstd -t`. Pakk det ut i testområdet og les SQL-fila inn i den tomme testdatabasen med `psql -X -v ON_ERROR_STOP=1`. Stopp ved feil. Bruk bare egne, betrodde arkiver.
4. Kjør kontrollen nedenfor på det isolerte Docker-nettet. Eksemplet bruker en testdatabase med navnet `bilder` på verten `testdb`. Bruk samme versjon av Bilder som ved kopiering. Monter bare den gjenopprettede bibliotekmappa, skrivebeskyttet. Ikke monter originalene.

```sh
docker run --rm --network bilder-test --read-only --user node \
  --mount type=bind,src=/test/bilder/bibliotek,dst=/kopi/bibliotek,readonly \
  -e DATABASE_URL=postgresql://bilder@testdb/bilder \
  --entrypoint node ghcr.io/sebastiankristo/skjold/bilder:latest dist/sjekkKopi.js
```

Kontrollen leser alle registrerte filer, også papirkurv og videodeler, i grupper på 500.
Den sammenligner størrelse og SHA-1 med databasen. Det kan ta flere timer.
`mangler` betyr at en fil ikke kunne leses. `avvik` betyr feil innhold, størrelse, filtype eller en symbolsk lenke.
`ukjentSti` betyr at monteringen ikke finnes i tabellen. Returkode 0 krever minst én fil og full dekning,
1 betyr tomt bibliotek eller avvik, 2 betyr at kontrollen ikke kunne fullføres.
Sammenlign også antall per bruker, album, favoritter, tidspunkt, GPS og avspilling med en kjent oversikt fra samme tidspunkt.
En feilfri rapport kan ikke oppdage bilder som aldri kom inn i databasen.

## Varsler

Hver sjette time sjekker serveren om aktive originaler er registrert som utilgjengelige.
Med innebygd nattkopi varsler den også om manglende databasekopi eller en kopi eldre enn 36 timer.
Ved oppstart brukes endringstiden for siste ikke-tomme arkiv. Senere brukes tidspunktet for vellykket lagring.
Skjold Cloud sender hvert varsel høyst én gang i døgnet til kontoeieren.
Filnavn og stier sendes ikke. Ekstern database og ekstern sikkerhetskopi må overvåkes der kopiene tas.

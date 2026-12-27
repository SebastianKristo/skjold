# Navidrome i Skjold Musikk

Navidrome følger med i imaget og er låst med versjon og digest i `Dockerfile`. Nå: **0.66.0**.

## Ny versjon er enveis

Navidrome flytter databasen til et nytt format når en ny versjon starter. En eldre versjon starter ikke på den flyttede databasen.

Før en ny versjon starter, tar `docker-entrypoint.sh` derfor en kopi:

- Kopien heter `navidrome-foer-oppgradering.db` og ligger i samme mappe som databasen (`/navidrome` eller `/data/navidrome`).
- Bare kopien fra før den siste oppgraderingen beholdes. Den tar like mye plass som databasen.
- Loggen sier fra når kopien er tatt, og når den ikke kunne tas.
- Kopien gjelder bare den innebygde Navidrome.

## Gå tilbake

1. Stopp containeren.
2. Bytt navn på `navidrome.db`, og slett `navidrome.db-wal` og `navidrome.db-shm`.
3. Kopier `navidrome-foer-oppgradering.db` til `navidrome.db`. Finnes `navidrome-foer-oppgradering.db-wal`, kopier den til `navidrome.db-wal`.
4. Start det forrige imaget.

Favoritter, spillelister og avspillinger fra etter oppgraderingen blir borte. Musikkfilene røres ikke.

## Prøvd fra 0.65.0 til 0.66.0 (26. desember 2026)

Med de offisielle imagene og en liten testdatabase (12 sanger, én spilleliste, én favoritt, tre avspillinger):

- Alt innholdet og alle id-ene var like etterpå. Databasen besto integritetssjekken.
- Ti endringer i databasen ble kjørt. 0.65.0 startet ikke på den flyttede databasen.
- 0.65.0 startet på kopien fra før, med alt innholdet.
- Kommandolinjevalgene er de samme. Endringsnotatene fra Navidrome er ikke lest, fordi de ikke var tilgjengelige.

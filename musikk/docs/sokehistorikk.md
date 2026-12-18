# Søkehistorikk i Musikk

Logg inn med samme Skjold-konto på samme Musikk-server på mobil og web.
Åpne det tomme søkefeltet for å se nylige søkeord og treff du har åpnet.
Trykk på et ord for å søke på nytt. Velg et treff for å åpne det direkte.
De fire nyeste i hver liste vises først. Hele listen rommer 15 søkeord og 12 treff.

Søk lagres når du sender dem inn, åpner treff eller tar en pause på to
sekunder etter å ha skrevet minst to tegn. Trykk på krysset for å fjerne
én rad. «Tøm» fjerner begge listene. Åpne søket på den andre enheten
eller gå tilbake til appen for å hente endringene.

Historikken følger brukeren på Musikk-serveren. Uavhengige servere deler
ikke historikk. Den gamle fellesbufferen på enheten mangler eier og blir
ikke importert. Tidligere synkroniserte søk hentes fra serveren.

GET og PUT bruker /api/me/recent-searches. Nye klienter sender baseAt fra
siste GET. Ved 409 henter klienten historikken på nytt og bruker lokale
endringer på siste versjon. Eldre klienter kan fortsatt sende hele listen
uten baseAt. Oppdater både server og klienter for å få konfliktkontroll.

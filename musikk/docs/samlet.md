# Musikk, Navidrome og Yubal i samme oppsett

For en ny installasjon kan du bruke [docker-compose.samlet.yml](../docker-compose.samlet.yml).
Navidrome følger med Musikk. Yubal kjører separat på det interne Docker-nettet.
Bare Musikk har en publisert port (4747). Bruk et betrodd nett.

1. Velg en ny mappe for musikken. Sett MUSIC_DIR til den absolutte stien på verten og
   KLANG_PASSWORD til et eget administratorpassord i det lokale kjøremiljøet.
   Tilpass PUID og PGID ved behov. Yubal må kunne skrive, og Navidrome må kunne lese.
2. Kjør `docker compose -f docker-compose.samlet.yml config --quiet` fra musikk/.
3. Kjør `docker compose -f docker-compose.samlet.yml up -d`. Åpne Musikk og logg inn.
4. Lim inn en liten spilleliste under Nedlastinger. Kontroller at både spor og M3U-fil
   kommer i musikkmappen. Åpne listen fra biblioteket og kontroller rekkefølgen.
5. Synkroniser samme liste igjen og kontroller at den ikke dupliseres.

Yubal skriver til /app/data og Navidrome leser samme mappe som /music.
Bruk relative filstier i M3U. Importerte lister blir ikke offentlige som standard
i dette oppsettet. ND_DEFAULTPLAYLISTPUBLICVISIBILITY kan velges ved ny installasjon.
Tilgang i Musikk avhenger også av hvilken kildekonto Musikk bruker.

## Hvis sangene finnes, men listen mangler

- Kontroller at jobben gjelder en spilleliste og at det finnes en M3U- eller M3U8-fil
  i biblioteket, også under _Playlists. En mappe med lydfiler alene angir ingen rekkefølge.
- Kontroller at stiene i listen kan leses fra Navidrome. En absolutt sti i Yubal
  kan være ugyldig hos Navidrome. Kontroller lesetilgang og automatisk import.
- Se om listen er synlig i Navidrome med samme bruker som Musikk benytter.
  Velg «Skann biblioteket på nytt» i Musikk og vent til skanningen er ferdig.
- Hvis listen finnes i Navidrome, sammenlign navn, liste-ID og sporantall med Musikk.

## Eksisterende installasjon

Dette er en separat installasjon med nye datavolumer. Den flytter ingen brukere,
favoritter eller innstillinger. Ikke start den ved siden av en aktiv installasjon
på samme port eller med samme skrivbare bibliotek. Kontroller gjeldende oppsett
og ta sikkerhetskopi før en eventuell flytting. Behold bare én Yubal som skriver
til biblioteket, og la aldri to Navidrome-prosesser dele en database.

## Hvis køen er ferdig uten at filene vises

Yubal kan fullføre en jobb med mislykkede spor. Musikk sjekker også `download_stats`.
Når alle spor feiler, velg «Prøv igjen» etter at feilen er rettet i Yubal. En ny skanning
kan ikke hente manglende filer. Ved delvis synk vises antallet spor som feilet.

Sammenlign en konkret fil i Yubals `/app/data` med samme relative sti i Navidromes
`/music`. På ulike maskiner må begge bruke den samme delte mappen. Kontroller
store og små bokstaver og at delingen er montert før Yubal starter. Sikre lokale
filer før du monterer noe over en eksisterende mappe. Adressen i Musikk-innstillingene
har forrang foran `YUBAL_URL` i Docker.

## Separat musikkdisk på Proxmox og Unraid

For en eksisterende installasjon med Yubal i en LXC kan verten bruke
[skjold-yubal-sync](../scripts/skjold-yubal-sync). Skriptet forutsetter en lokal
kilde i `/srv/musikk`, en CIFS-deling kalt SUBWAVE i `/mnt/unraid-subwave` og
en eksisterende lokal monteringskommando `/usr/local/bin/subwave-mount.sh`.
Oppbevar påloggingen utenfor Git. Begge mapper skal inneholde `_Playlists`.
Bruk bare en dedikert deling som administreres av samme eier.

Installer skriptet som root i `/usr/local/sbin/skjold-yubal-sync` med modus 0755.
Prøvekjør det etter at du har kontrollert kilde og mål. Kjør deretter hvert femte
minutt fra cron med `timeout 15m`. Skriptet hopper over samtidige kjøringer og
filer som nylig er skrevet. Det kopierer manglende spor, tekster og omslag uten
å slette eller erstatte dem. La Yubal forvalte M3U-listene i `_Playlists`.
Endrede lister sikkerhetskopieres i `.skjold-historikk` før en nyere versjon
legges inn. Stopp synken ved å ta den ut av cron. Ingen lydfiler må fjernes.

Etter prøvekjøringen kan du aktivere tidsplanen fra roten av repoet med
`install -m 0644 musikk/scripts/skjold-yubal-sync.cron /etc/cron.d/skjold-yubal-sync`.
Kontroller resultatet med `journalctl -t skjold-yubal-sync`.

# Ekstra kopi av Bilder i skyen

Du kan velge én skykonto om gangen. Serveren kopierer originalfiler til kontoen mens mobilen er avslått. Vanlig backup fra mobilen til Skjold fortsetter som før. Skybackup er avslått til en administrator velger innhold og bekrefter oppstart.

## Koble til Proton Drive

1. Oppdater Bilder-serveren og appen til utgaven med Skybackup (app 0.2.35 eller nyere). Logg inn i Proton Drive i en nettleser minst én gang slik at kontoen er klar.
2. Kjør kommandoene under på Docker-verten. Bytt ut `skjold-bilder` hvis containeren har et annet navn. Den samlede Bilder-containeren har rclone innebygd. Mappen under /data må være varig lagret.

```sh
docker exec -u root skjold-bilder install -d -m 700 -o node -g node /data/skykopi
docker exec -it -u node skjold-bilder rclone --config /data/skykopi/rclone.conf config
```

3. Velg **n** for ny tilkobling. Bruk **protondrive** som både navn og type. Følg spørsmålene om innlogging og eventuell tofaktorkode i terminalen. Lagre, og avslutt med **q**. [Proton Drive i rclone](https://rclone.org/protondrive/) er i beta. Noen kontoer kan kreve ny innlogging.
4. Åpne **Administrasjon → Skybackup → Sett opp skybackup** i Bilder. Trykk **Test tilkobling**. Testen sjekker lesetilgang. Velg en bruker og et lite album først. Trykk **Lagre og start skybackup** og bekreft kontoen og utvalget. Kontroller at du kan laste ned og åpne en fil fra Proton Drive før du legger til resten.
5. Serveren sjekker etter nye filer hvert 30. minutt og ved oppstart. Se siste kjøring og feil i Administrasjon. **Kjør nå** ser etter gjenstående filer. **Slå av** stanser videre kopiering. Kopier som allerede er lastet opp, blir liggende.

Andre alternativer er [Google Drive](https://rclone.org/drive/) med navn og type `drive`, og [OneDrive](https://rclone.org/onedrive/) med navn og type `onedrive`. Følg [rclones veiledning for server uten nettleser](https://rclone.org/remote_setup/) ved behov. Ved bytte av konto skal du først slå av skybackup og så lagre utvalget på nytt.

## Personvern og gjenoppretting

- Bruk bare kontoer og bilder du har tillatelse til å kopiere. Den som disponerer skykontoen, får tilgang til alle valgte originaler med metadata som sted og tidspunkt. Beskytt `rclone.conf` som et passord. Den inneholder innloggingsdata og må være skrivbar for brukeren node ved tokenfornyelse. Hold den utenfor bildebiblioteket. Ikke legg den i Git eller send den på chat.
- Hver fil lagres under `Skjold Bilder/<bruker-ID>/<bilde-ID>-<filnavn>`. Album er filtre. Samme fil kopieres én gang selv om den er i flere valgte album. Bare filer eid av albumets eier tas med. «Hele biblioteket» inkluderer arkiverte bilder. Filer i mapper, papirkurv og frakoblede filer utelates. «Bare bilder» utelater også videodelen av levende bilder.
- Endret utvalg sletter ingenting i skyen. Filer med samme målnavn skrives ikke over. Last ned originalene fra skytjenesten for å gjenopprette filer. Hvis du har slettet kopier i skyen, lagrer du utvalget på nytt for å kontrollere alle valgte filer igjen.
- Behold serverens vanlige databasebackup for albumstruktur, brukere, delinger og innstillinger.

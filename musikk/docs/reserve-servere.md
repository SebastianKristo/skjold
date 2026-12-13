# Reserve-servere: Skjold Musikk som aldri går ned

> **Raskest:** bruk skriptet `deploy/skjold-oppsett.sh` – se [oppsett.md](oppsett.md). Det gjør alle stegene under for deg.

Skjold Musikk kjører på tre steder samtidig: **hjem**, **toten** og **stromstad**. Ett sted er *leder* og gjør
jobben. De to andre er *reserver*. De holder en kopi som oppdateres hvert tiende sekund når noe endres, og sender
all trafikk videre til lederen.

Går strømmen eller nettet hjemme, blir de to hyttene enige om at hjem er borte. Etter omtrent ett minutt
tar toten over, og strömstad følger toten. Kommer hjem tilbake, henter den alt som skjedde i mellomtiden og tar
over igjen av seg selv.

## Dette er likt på alle stedene

| Hva | Hvordan |
|---|---|
| Brukere, passord, tofaktor, passkeys, innlogginger (tokens) | Databasen til Skjold kopieres (hele, konsistent) |
| Spillelister og favoritter i Skjold, «Fortsett der du slapp», Recap, avspillinger | Databasen |
| Podme, Yubal-kø, smart nedlasting, innstillinger, avatarer, YouTube-informasjonskapsler | Databasen og datamappa |
| Spillelister og favoritter i Navidrome | Skjold kopierer dem til Navidrome på reservene (sanger kjennes igjen på id, ellers artist + tittel) |
| Musikkfilene | **Hytte** speiler musikkmappa hjemme til hver hytte (vanlige filer) |
| Nettadressen musikk.skjold-lab.com | Én Cloudflare-tunnel med en kobling på hvert sted. Cloudflare bruker de som er oppe |

**Ikke likt:** hvert sted har sine egne kilder. Hjem bruker Navidrome, Jellyfin og Plex hjemme, mens hyttene bruker
sin egen Navidrome. Hvert sted har også sin egen Yubal.

## Slik fungerer overtakelsen

- Alle stedene spør hverandre hvert 3. sekund over Tailscale (port 4748). Forespørslene signeres med `KLANG_CLUSTER_KEY`.
- **Ingen leder i 45 sekunder og flertallet (2 av 3) er enige:** reserven med høyest prioritet tar over. Den bruker den siste kopien.
- **Ingen andre steder svarer:** stedet tar over alene etter 3 minutter, eller etter 1 minutt når klyngen bare har to steder (da finnes det ikke noe tredje sted som kan bekrefte at lederen er borte). `KLANG_CLUSTER_ALENE_SEK` endrer ventetiden (minst 20 s). Taper stedet senere mot en leder som hadde flertall, går det over til reserve igjen.
- **Den foretrukne (hjem) kommer tilbake:**
  1. Hjem henter den siste kopien.
  2. Hjem ber lederen gi fra seg ledelsen. Lederen stopper, lager en siste kopi og starter på nytt som reserve.
  3. Hjem tar over med den kopien.

  Avspilling kan stoppe noen sekunder.
- **Et sted uten data blir aldri leder.** Unntaket er helt første gang: da starter hjem, som står først i lista.
- **Musikk som ble lastet ned på hytta** mens den ledet, sendes hjem av Hytte («Send tilbake») når hjem tar over.
- **Velg et annet foretrukket sted** i appen under *Innstillinger → Reserve-servere*, f.eks. hvis du flytter serveren.

Eldre kopier av databasen ligger i `data/cluster/klang-before-*.db`. De siste fem beholdes.

## Oppsett

### 1. Tailscale

Skjold-containeren på hvert sted må nå de andre stedene på port 4747 og 4748.

- **Hjem (CT 104):** installer Tailscale i containeren (samme metode som CT 103 på hytta), og noter 100.x-IP-en.
- **Hyttene:** lag en Docker-LXC for Skjold (community-scriptet «docker»), legg Tailscale i den, og noter IP-ene.

### 2. Felles nøkkel

```bash
openssl rand -hex 32
```

Den samme nøkkelen skal inn i `KLANG_CLUSTER_KEY` på alle stedene, og i Hytte (Innstillinger → Skjold Musikk).

### 3. Cloudflare-tunnel

1. Gå til Cloudflare Zero Trust → **Networks → Tunnels → Create a tunnel** (Cloudflared), og kall den `skjold-musikk`.
2. Velg **Docker** og kopier tokenet. Tokenet skal bare inn i `.env` på hvert sted, som `CLOUDFLARE_TUNNEL_TOKEN`.
3. Legg til **Public hostname**: `musikk.skjold-lab.com` → `http://klang:4747`.
4. Fjern den gamle ruten for `musikk.skjold-lab.com` fra tunnelen i CT 112 (den som pekte rett på serveren, f.eks. `http://192.168.1.20:4747`).

Den samme tunnelen kjører på alle tre stedene. Faller ett sted ut, bruker Cloudflare de andre.

### 4. Hjem (CT 104)

Legg til i `/opt/skjold/musikk/.env` (eldre installasjoner: `/opt/skjold-klang/.env`):

```env
COMPOSE_PROFILES=klynge
KLANG_CLUSTER_NODE=hjem
KLANG_CLUSTER_PEERS=hjem=http://100.a.a.a:4748,toten=http://100.b.b.b:4748,stromstad=http://100.c.c.c:4748
KLANG_CLUSTER_KEY=<nøkkelen>
CLOUDFLARE_TUNNEL_TOKEN=<tokenet>
```

Start på nytt med den vanlige kommandoen. Hjem starter som reserve, finner ingen leder og blir leder etter 45 sekunder,
eller etter 3 minutter hvis ingen hytte svarer ennå:

```bash
cd /opt/skjold/musikk && git pull && docker compose -f docker-compose.proxmox.yml up -d --build
```

### 5. Hytte på hvert sted (musikkfilene)

1. Oppdater Hytte (`update-backup-gui` i CT 103 på Toten). På Strömstad installerer du Hytte i en egen CT med installeren.
2. Gå til **Synk → Ny speiling**. Velg noden der musikken ligger hjemme (Unraid eller Proxmox), og velg musikkmappa.
3. Slå på **Musikk til Skjold Musikk** og velg «Hvert 15. min». La «Speil slettinger» være av.
4. **Med Skjold Cloud trengs ikke dette steget:** når Skjold Musikk og Skjold Backup er koblet til samme Skjold-konto,
   finner Backup Musikk selv (naboer i Skjold Cloud) og spør med et tjenestetoken (`GET /api/skjold/klynge` på port 4747,
   eller kontrollporten 4748). Klyngenøkkelen trengs bare mellom Musikk-stedene. Uten Skjold Cloud: gå til
   **Innstillinger → Avansert → Skjold Musikk**, skriv inn adressen på dette stedet (`http://<skjold-ct-ip>:4748`) og
   klyngenøkkelen, og trykk «Lagre og test».
5. Kopier **Hytte-nøkkelen** derfra. Den skal inn i `KLANG_HYTTE_KEY` på Skjold på samme sted.
6. Gi Skjold-containeren tilgang til mappa. Kjør dette på Proxmox-verten (bytt ut CT-nummeret):

   ```bash
   pct set <skjold-ct> -mp1 /backup/unraid/speil/musikk,mp=/mnt/musikk
   ```

### 6. Skjold på hyttene

I Skjold-containeren på hver hytte:

```bash
git clone --filter=blob:none --sparse https://github.com/SebastianKristo/skjold /opt/skjold
cd /opt/skjold && git sparse-checkout set musikk && cd musikk
cp deploy/reserve.env.example .env   # fyll inn (KLANG_CLUSTER_NODE=toten eller stromstad, MUSIC_DIR=/mnt/musikk)
docker compose -f docker-compose.reserve.yml up -d --build
```

Åpne `http://<ip>:4533` første gang, og lag Navidrome-brukeren med **samme brukernavn og passord** som hjemme
(det som står i `NAVIDROME_USER` og `NAVIDROME_PASSWORD`).

Oppdatere senere:

```bash
cd /opt/skjold/musikk && git pull && docker compose -f docker-compose.reserve.yml up -d --build
```

### 7. Test

- **Appen:** gå til Innstillinger → Reserve-servere. Hjem skal vise «Leder», og hyttene «Kopi oppdatert nå nettopp».
- **Overtakelse:** stopp hjem med `docker stop skjold-klang` i CT 104. Etter omtrent ett minutt viser appen at Toten
  leder, og musikk.skjold-lab.com virker fortsatt.
- **Tilbake:** start hjem igjen med `docker start skjold-klang`. Etter omtrent to minutter er hjem leder igjen, med alt
  som ble endret mens den var nede.

## Samme sanger, forskjellige id-er

Navidrome på hvert sted leser de samme filene, men gir dem ikke alltid samme id (og omslags-id-ene har et
tidsstempel). Lederen sender derfor med en liste over alle sangene sine, og hvert sted lager en oversettelse
«id der → id her» ut fra filstien (ellers artist + tittel). Spillelister, favoritter, «Hør på nytt» og omslag
virker da uansett hvilket sted som ledet da de ble lagret. Loggen viser `id-er fra hjem: N oversatt …`.

## Oppdatering: alle stedene følger GitHub

Hvert sted sjekker GitHub (repoet `skjold`, mappa `musikk/`) hvert 5. minutt og bygger og starter ny versjon av seg selv
([`deploy/auto-oppdatering.sh`](../deploy/auto-oppdatering.sh), en systemd-timer i containeren).
Pusher du en endring, eller oppdaterer ett sted for hånd, er de andre like innen 5 minutter.
Hjem sjekker på minutt 0, 5, 10 …, reservene to minutter senere, så de aldri starter på nytt samtidig.
Feiler byggingen, kjører den gamle versjonen videre.

Oppsettskriptet slår dette på. For et sted som er satt opp for hånd, kjør i containeren:

```bash
cd /opt/skjold/musikk
bash deploy/auto-oppdatering.sh installer docker-compose.proxmox.yml 0   # hjem
bash deploy/auto-oppdatering.sh installer docker-compose.reserve.yml 2   # reserve
```

| | |
|---|---|
| Hva har skjedd | `journalctl -u skjold-oppdatering -n 30` |
| Oppdater nå | `systemctl start skjold-oppdatering` |
| Når sjekkes det neste gang | `systemctl list-timers skjold-oppdatering.timer` |
| Slå av | `systemctl disable --now skjold-oppdatering.timer` |

Har du endret filer i `/opt/skjold/musikk` for hånd, hoppes oppdateringen over (det står i loggen) til du
rydder med `git status` / `git checkout -- .`.

## Feilsøking

- **«Skjold Musikk bytter server akkurat nå»**: reserven vet ikke hvem som leder. Sjekk at stedene når hverandre:
  `curl http://<ip>:4748/cluster/ping` fra de andre containerne.
- **«ugyldig klyngenøkkel»**: nøkkelen er ikke lik overalt, eller klokkene er mer enn 2 minutter feil (sjekk NTP).
- **Sanger mangler på hytta**: Hytte har ikke speilet ferdig, eller Navidrome har ikke skannet ennå. Skanningen skjer hvert 15. minutt.
  Under *Reserve-servere* i appen ser du hvor mange sanger som ikke ble funnet.
- **Sangene spoler bare videre til neste på Skjold-enhetene og Lyrion-spillerne**: Lyrion får ikke hentet lyden.
  Lyrion skal hente den fra serverens adresse på hjemmenettet, ikke fra musikk.skjold-lab.com (der kan den havne hos
  en reserve som svarer «bytter server», eller bli stoppet av Cloudflare). Serveren velger nå den lokale adressen selv
  (den som svarer), og stopper enheten med en feilmelding hvis to sanger på rad ikke spiller. Gå til
  Innstillinger → Skjold Cast og høyttalere og trykk «Test avspilling på enheten». Kommer Lyrion ikke fram, prøver
  testen de andre adressene etter tur og lagrer den første Lyrion henter lyden fra. Det samme skjer av seg selv første
  gang en avspilling feiler. Feilmeldingen viser hvilke adresser som ble prøvd og hvorfor hver feilet. I Docker:
  sett `VERT_IP` (stacken) eller «Lokal adresse» (Unraid-malen). Se [lydadresse.md](lydadresse.md).
  Loggen viser `lyd avvist (…)` med grunnen når serveren avviser en forespørsel fra Lyrion, og `Lyrion henter lyden fra …`
  når adressen velges.

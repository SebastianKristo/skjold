# Flytt Skjoldlab fra Proxmox til Unraid

[← Til README](../README.md)

Skjoldlab og Skjold Kalender er én server. Her flyttes den fra LXC-en på Proxmox (CT 105) til Docker på Unraid, med dataene
fra backupen, og får Skjold-adressen fra Skjold Cloud (`lab.skjold-lab.com` og `kalender.skjold-lab.com`).

## 1. Ta vare på det du trenger fra Proxmox

På Proxmox-verten:

```bash
pct exec 105 -- bash -c 'cd /opt/homelab-os && grep -E "^(SESSION_SECRET|APP_PASSWORD_HASH|SECRET_KEY|TOTP_ENC_KEY)=" .env; ls data/session-secret 2>/dev/null'
```

- **`SESSION_SECRET`** (eller fila `data/session-secret`): uten den kan lagrede nøkler og 2FA i backupen ikke leses.
- **Backupen:** den nyeste systembackupen (Innstillinger → Backup → *Ta backup nå*), eller restic-repoet i `BACKUP_DIR`
  (standard `/srv/backup`, på verten `/mnt/nvme2/homelab-os-backup`). Er backupen kryptert: ta med gjenopprettingsnøkkelen.

Kopier backupen til Unraid, f.eks. til `/mnt/user/backup/skjoldlab/`:

```bash
rsync -a /mnt/nvme2/homelab-os-backup/ root@192.168.1.20:/mnt/user/backup/skjoldlab/
```

## 2. Installer på Unraid

1. Kopier [`deploy/unraid/homelab-os.xml`](../deploy/unraid/homelab-os.xml) til `/boot/config/plugins/dockerMan/templates-user/`.
2. **Docker → Add Container** → malen `skjoldlab`. Fyll inn:
   - `SESSION_SECRET`: den samme som på Proxmox.
   - `APP_PASSWORD_HASH`: den samme som på Proxmox (eller en ny, se [installasjon](installasjon.md#unraid)).
   - `Backup`: mappen fra steg 1 (`/mnt/user/backup/skjoldlab`).
   - `SKJOLD_CLOUD_KEY`: en koblingsnøkkel fra Skjold Cloud («Koble servere automatisk»), så kobles begge av seg selv.
   - `SKJOLD_ADRESSE` = `1` og `LOCAL_URL` = `http://<Unraid-IP>:3000`.
   - `INSTALL_MODE` = `unraid` (står i malen). Da viser appen hjelpen for Unraid når «Oppdater nå» ikke er satt opp.
   - De andre nøklene (Home Assistant, Trading 212 …) kan stå tomme: de følger med backupen.
3. Start containeren og åpne `http://<Unraid-IP>:3000`.

## 3. Gjenopprett fra backupen

- **Systembackup (fil):** opprett admin i førstegangsoppsettet, og velg *Har du en backup? Gjenopprett fra fil*. Velg fila, og
  gjenopprett hele backupen. Se [backup](backup.md).
- **Restic-repoet:** Innstillinger → System → Backup ser repoet i `/srv/backup`. Eller for hånd (med repo-passordet), mens
  containeren er stoppet:

  ```bash
  docker run --rm -it -v /mnt/user/backup/skjoldlab:/srv/backup -v /mnt/user/appdata/homelab-os:/data \
    --entrypoint sh ghcr.io/sebastiankristo/torskenes-verden -c \
    'restic -r /srv/backup/restic51 restore latest --target /tmp/g && cp /tmp/g/*/data/.ops51-stage/db/* /data/'
  ```

## 4. Skjold-adressen

Med `SKJOLD_ADRESSE=1` ber Skjoldlab Skjold Cloud om en adresse for Skjoldlab og en for Skjold Kalender, og kjører tunnelen selv
(cloudflared i containeren). Statusen står under Innstillinger → Konto og sikkerhet → Skjold Cloud → **Skjold-adresse**.

- Eieren av Skjold Cloud får de korte navnene: `lab.skjold-lab.com` og `kalender.skjold-lab.com`. «/» på Kalender-adressen
  åpner `/kalender/`.
- Fra internett kreves fortsatt passord (og 2FA). Tunneltrafikken regnes aldri som lokal.
- Var serveren koblet til Skjold Cloud på Proxmox, følger koblingen med backupen. Da får den samme serveren i Skjold Cloud
  adressen, og den gamle LXC-en må stoppes (to servere med samme kobling melder adresser om hverandre).

## 5. Slå på «Oppdater nå»

På Proxmox gjorde updater-containeren oppdateringen fra appen. På Unraid finnes den ikke før du legger den til, og appen viser
da «Oppdatering fra appen er ikke satt opp på Unraid».

**Uten oppdaterer:** Docker-fanen → **Check for updates** → **apply update** på `skjoldlab`.

**Med «Oppdater nå» i appen:** legg til Skjold Oppdaterer én gang. I terminalen på Unraid:

```bash
docker run -d --name skjoldlab-oppdaterer --restart unless-stopped \
  -v /var/run/docker.sock:/var/run/docker.sock \
  -v "$(docker inspect -f '{{range .Mounts}}{{if eq .Destination "/data"}}{{.Source}}{{end}}{{end}}' skjoldlab)":/data \
  -e UPDATE_MODE=image -e TARGET_CONTAINER=skjoldlab \
  -e IMAGE=ghcr.io/sebastiankristo/torskenes-verden:latest -e TZ=Europe/Oslo \
  ghcr.io/sebastiankristo/torskenes-verden-oppdaterer:latest
docker logs skjoldlab-oppdaterer   # skal vise «Klar (image-modus)»
```

Eller bruk malen [`deploy/unraid/skjoldlab-oppdaterer.xml`](../deploy/unraid/skjoldlab-oppdaterer.xml) (kopier den til
`/boot/config/plugins/dockerMan/templates-user/`, **Add Container** → `skjoldlab-oppdaterer`). `Data` må være samme mappe som
`Data` i `skjoldlab`.

Etter noen sekunder viser Innstillinger → System at oppdatering fra appen er klar. «Oppdater nå» gjør da dette:

1. Henter `ghcr.io/sebastiankristo/torskenes-verden:latest`. Er det samme image som kjører, stopper den der («prøv igjen litt
   senere»: GitHub bygger imaget noen minutter etter hver endring).
2. Stopper `skjoldlab`, gir den navnet `skjoldlab-forrige`, og lager `skjoldlab` på nytt med nøyaktig samme oppsett (variabler,
   mapper, porter, nett og fast IP, restart, Unraid-etiketter), bare med det nye imaget.
3. Sjekker at den nye svarer (`/healthz`). Svarer den ikke innen 90 sekunder, slettes den, og den gamle får navnet tilbake og
   startes igjen.
4. Imaget som kjørte før, beholdes som `:forrige`, så **Gå tilbake** virker med ett trykk. Eldre versjoner hentes med
   versjonstaggen (f.eks. `:5.10.0`).

Godt å vite:

- Etter en tilbakerulling peker `:latest` på versjonen som kjører. Unraid viser da «update ready», og **apply update** der
  henter den nyeste igjen.
- Endrer du malen for `skjoldlab` i Unraid (**Edit** → **Apply**), lager Unraid containeren på nytt fra malen. Det er greit:
  oppdatereren leser oppsettet på nytt ved hver oppdatering.
- Selve oppdatereren oppdateres med **Check for updates** på `skjoldlab-oppdaterer`.
- Logg: Innstillinger → System → **Vis logg**, eller `docker logs skjoldlab-oppdaterer`.

## 6. Rydd opp på Proxmox

Når alt virker på Unraid:

```bash
pct stop 105 && pct set 105 --onboot 0
```

Slett CT 105 først når du har sjekket at backupene går på Unraid (Innstillinger → Backup).

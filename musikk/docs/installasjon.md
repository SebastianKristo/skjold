# Installere Skjold Musikk-serveren

Serveren (med web-appen) finnes som et ferdig Docker-image som bygges automatisk av GitHub hver gang koden
endres (arbeidsflyten `docker.yml` i [skjold-repoet](https://github.com/SebastianKristo/skjold), mappa `musikk/`):

```
ghcr.io/sebastiankristo/skjold/musikk:latest
```

> Før 11.12.2026 lå Skjold Musikk i repoet `skjold-klang`, og imaget het `ghcr.io/sebastiankristo/skjold-musikk`.
> Det får ingen nye versjoner. Bytt til imaget over (se [Bytte image](#bytte-image)).

Det virker på vanlig Docker, Portainer, Unraid og TrueNAS SCALE, på både Intel/AMD og ARM.
Etter installasjonen åpner du `http://<server-ip>:4747` i nettleseren (eller legger inn adressen i appen),
logger inn med admin-brukeren og legger til Navidrome, Jellyfin eller Plex under **Innstillinger → Mediekilder**.

> Proxmox-oppsettet (`docs/proxmox.md`) kan bygge fra kildekoden, men Docker-imaget er enklere å holde oppdatert.

## Tilgang

Repoet `skjold` og imaget er offentlige. Du trenger ikke logge inn på GitHub eller `ghcr.io`, og skriptene og
malene kan hentes med `curl` uten token.

## Vanlig Docker

```bash
mkdir skjold-musikk && cd skjold-musikk
curl -O https://raw.githubusercontent.com/SebastianKristo/skjold/main/musikk/deploy/docker-compose.yml   # eller kopier fila
echo "KLANG_PASSWORD=$(openssl rand -base64 24)" > .env
docker compose up -d
```

## Portainer

1. **Stacks → Add stack**, kall den `skjold-musikk`.
2. Velg **Web editor** og lim inn innholdet i [`deploy/docker-compose.yml`](../deploy/docker-compose.yml).
3. Under **Environment variables**: legg til `KLANG_PASSWORD` (og gjerne `KLANG_DATA`, f.eks.
   `/opt/appdata/skjold-musikk`, så dataene ligger et fast sted).
4. **Deploy the stack.**

**Oppdatere:** Stacks → skjold-musikk → **Update the stack** med «Re-pull image» på.

## Unraid

1. Kopier malen til flash-disken (i Unraid-terminalen):
   ```bash
   mkdir -p /boot/config/plugins/dockerMan/templates-user
   curl -o /boot/config/plugins/dockerMan/templates-user/my-skjold-musikk.xml \
     https://raw.githubusercontent.com/SebastianKristo/skjold/main/musikk/deploy/unraid/skjold-musikk.xml
   ```
2. **Docker → Add Container → Template:** velg **skjold-musikk** under «User templates».
3. Fyll inn **Admin-passord** (og eventuelt Yubal-adressen), og trykk **Apply**.

**Oppdatere:** Docker-fanen → **Check for updates** → **apply update**.

## TrueNAS SCALE (24.10 «Electric Eel» eller nyere)

1. **Apps → Discover Apps → ⋮ → Install via YAML.**
2. Navn: `skjold-musikk`. Lim inn innholdet i [`deploy/docker-compose.yml`](../deploy/docker-compose.yml), og
   bytt ut disse linjene med faste verdier (TrueNAS leser ikke `.env`):
   ```yaml
         KLANG_PASSWORD: noe-langt-og-tilfeldig
       volumes:
         - /mnt/<pool>/apps/skjold-musikk:/data
   ```
3. **Save.**

**Oppdatere:** Apps → skjold-musikk → **Update** (eller ⋮ → Pull Image og start på nytt).

## Godt å vite

- **Data:** alt (brukere, innstillinger, avspillinger, Recap) ligger i `/data`. Ta backup av den mappa.
- **Port:** 4747. Skal appene nå serveren utenfor hjemmet, pek en Cloudflare Tunnel (eller en reverse proxy)
  mot `http://<server-ip>:4747`.
- **Skjold Cloud:** sett `SKJOLD_CLOUD_KEY`, så kobler serveren seg til av seg selv og får en Skjold-adresse
  med tunnel. Se [skjold-cloud.md](skjold-cloud.md).
- **Yubal** (henting fra YouTube Music) kjører som en egen container; se `docker-compose.yml` i rotmappa.
- **Oppdater-knappen** i appen (Innstillinger → Server) virker med det ferdige imaget når containeren
  **Skjold Oppdaterer** (`ghcr.io/sebastiankristo/skjold/oppdaterer`) kjører på samme Docker-nettverk. Ellers oppdaterer
  du som beskrevet over.
- **Android-appen** oppdaterer seg selv via serveren. Den henter APK-en fra utgivelsen `musikk-android-latest` i
  skjold-repoet. Det trengs ingen GitHub-nøkkel.

## Bytte image

Kjører du det gamle imaget `ghcr.io/sebastiankristo/skjold-musikk:latest`, bytt til `ghcr.io/sebastiankristo/skjold/musikk:latest`.
Dataene i `/data` blir med, fordi bare imaget byttes.

- **Unraid:** Docker → `skjold-musikk` → **Edit** → **Repository**: `ghcr.io/sebastiankristo/skjold/musikk:latest` → **Apply**.
- **Docker Compose og Portainer:** endre `image:` i compose-fila, og kjør `docker compose pull && docker compose up -d`
  (Portainer: **Update the stack** med «Re-pull image» på).
- **TrueNAS:** endre `image:` i YAML-en under **Edit**, og lagre.


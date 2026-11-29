# Installere Skjold Musikk-serveren

Serveren (med web-appen) finnes som et ferdig Docker-image som bygges automatisk av GitHub hver gang koden
endres:

```
ghcr.io/sebastiankristo/skjold-musikk:latest
```

Det virker på vanlig Docker, Portainer, Unraid og TrueNAS SCALE, på både Intel/AMD og ARM.
Etter installasjonen åpner du `http://<server-ip>:4747` i nettleseren (eller legger inn adressen i appen),
logger inn med admin-brukeren og legger til Navidrome, Jellyfin eller Plex under **Innstillinger → Mediekilder**.

> Proxmox-oppsettet i CT 104 (`docs/proxmox.md`) bygger fra kildekoden og fungerer som før.

## Før du starter: tilgang til imaget

Repoet er privat, og da blir imaget også privat. Velg ett av disse:

- **Enklest:** gjør imaget offentlig. github.com → profilbildet → **Your profile → Packages → skjold-musikk →
  Package settings → Change visibility → Public**. Koden forblir privat; bare det ferdige imaget kan lastes ned.
- **Privat:** lag et token på github.com (Settings → Developer settings → Personal access tokens →
  **Tokens (classic)** med bare `read:packages`), og logg inn med det i registry-innstillingene under.

## Vanlig Docker

```bash
mkdir skjold-musikk && cd skjold-musikk
curl -O https://raw.githubusercontent.com/SebastianKristo/skjold-klang/main/deploy/docker-compose.yml   # eller kopier fila
echo "KLANG_PASSWORD=$(openssl rand -base64 24)" > .env
docker compose up -d
```

Privat image: kjør `docker login ghcr.io -u SebastianKristo` først og lim inn tokenet som passord.

## Portainer

1. **Stacks → Add stack**, kall den `skjold-musikk`.
2. Velg **Web editor** og lim inn innholdet i [`deploy/docker-compose.yml`](../deploy/docker-compose.yml).
3. Under **Environment variables**: legg til `KLANG_PASSWORD` (og gjerne `KLANG_DATA`, f.eks.
   `/opt/appdata/skjold-musikk`, så dataene ligger et fast sted).
4. **Deploy the stack.**

Privat image: **Registries → Add registry → Custom registry**, adresse `ghcr.io`, brukernavn `SebastianKristo`
og tokenet som passord.

**Oppdatere:** Stacks → skjold-musikk → **Update the stack** med «Re-pull image» på.

## Unraid

1. Kopier malen til flash-disken (i Unraid-terminalen):
   ```bash
   mkdir -p /boot/config/plugins/dockerMan/templates-user
   curl -o /boot/config/plugins/dockerMan/templates-user/my-skjold-musikk.xml \
     https://raw.githubusercontent.com/SebastianKristo/skjold-klang/main/deploy/unraid/skjold-musikk.xml
   ```
   (Er repoet privat, kopier fila [`deploy/unraid/skjold-musikk.xml`](../deploy/unraid/skjold-musikk.xml) dit selv.)
2. **Docker → Add Container → Template:** velg **skjold-musikk** under «User templates».
3. Fyll inn **Admin-passord** (og eventuelt Yubal-adressen), og trykk **Apply**.

Privat image: kjør `docker login ghcr.io -u SebastianKristo` i Unraid-terminalen. Innloggingen forsvinner ved
omstart av Unraid, så et offentlig image er enklest her.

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

Privat image: **Apps → Configuration → Manage Container Image Registries → Add**, `ghcr.io`, brukernavn og token.

**Oppdatere:** Apps → skjold-musikk → **Update** (eller ⋮ → Pull Image og start på nytt).

## Godt å vite

- **Data:** alt (brukere, innstillinger, avspillinger, Recap) ligger i `/data`. Ta backup av den mappa.
- **Port:** 4747. Skal appene nå serveren utenfor hjemmet, pek en Cloudflare Tunnel (eller en reverse proxy)
  mot `http://<server-ip>:4747`.
- **Skjold Cloud:** sett `SKJOLD_CLOUD_KEY`, så kobler serveren seg til av seg selv og får en Skjold-adresse
  med tunnel. Se [skjold-cloud.md](skjold-cloud.md).
- **Yubal** (henting fra YouTube Music) kjører som en egen container; se `docker-compose.yml` i rotmappa.
- **Oppdater-knappen** i appen (Innstillinger → Server) gjelder bare Proxmox-oppsettet. Med det ferdige imaget
  oppdaterer du som beskrevet over, eller automatisk med Watchtower.

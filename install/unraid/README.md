# Skjold på Unraid

To måter. **Docker Compose Manager** (anbefalt) gir deg de samme to stackene som på Proxmox, Portainer og Docker, med
alt koblet sammen. **Maler** gir deg hver tjeneste som en vanlig Unraid-container i Docker-fanen.

| Stack | Tjenester | Porter |
|---|---|---|
| `skjold` | Skjold Musikk, Skjold Media, Navidrome, Lyrion | 4747, 7979, 4533, 9000 (Lyrion på vertens nettverk) |
| `skjold-dokumenter` | Skjold Skriv, Skjold Notat (med Postgres), nattlige kopier til Hytte Backup | 8080, 8081 |

Skjold-enhetene (S1, Node, Touch, Core på Pi) finner Lyrion selv når de er på samme nett. Skjold Core med lyd ut fra
selve serveren kjører ikke i Docker – bruk en Pi, eller Proxmox (`install/proxmox.sh`).

## 1. Med Docker Compose Manager (anbefalt)

1. **Apps** → søk etter **Docker Compose Manager** → installer.
2. **Docker**-fanen → nederst **Compose** → **Add New Stack** → navn `skjold`.
3. Trykk tannhjulet ved stacken → **Edit Stack** → lim inn
   [`../compose/docker-compose.yml`](../compose/docker-compose.yml) → **Save Changes**.
4. Samme sted → **Edit ENV** → lim inn [`skjold.env`](skjold.env) og fyll inn passordet og mappene → **Save**.
5. **Compose Up**.
6. Gjenta for dokumentene: ny stack `skjold-dokumenter` med
   [`../compose/docker-compose.dokumenter.yml`](../compose/docker-compose.dokumenter.yml) og [`dokumenter.env`](dokumenter.env).

Lag passordene i Unraid-terminalen med `openssl rand -base64 32`.

**Oppdatere:** tannhjulet ved stacken → **Update Stack** (henter nye image og starter på nytt).

## 2. Med maler (én container per tjeneste)

Kopier malene til flash-disken (Unraid-terminalen), så dukker de opp under **Docker → Add Container → Template**:

```bash
mkdir -p /boot/config/plugins/dockerMan/templates-user
for m in skjold-musikk skjold-media skjold-skriv; do
  curl -fsSL -o /boot/config/plugins/dockerMan/templates-user/my-$m.xml \
    https://raw.githubusercontent.com/SebastianKristo/skjold/main/install/unraid/$m.xml
done
```

(Mens repoet er privat: kopier `.xml`-filene i denne mappa til `/boot/config/plugins/dockerMan/templates-user/` selv.)

- **Skjold Musikk** (`skjold-musikk.xml`): sett admin-passord. Navidrome legges til i appen etterpå.
- **Skjold Media** (`skjold-media.xml`): sett mappa med filmer og serier og Unraid-adressen. Har serveren Intel- eller
  AMD-grafikk, sett «Maskinvarekoding» til `vaapi` og «GPU» til `/dev/dri`.
- **Skjold Skriv** (`skjold-skriv.xml`): ingen påkrevde felt. Administratoren lages første gang du åpner den.
- **Navidrome** og **Lyrion**: installer fra **Apps** (Community Applications). Lyrion skal ha nettverkstype `host`.
- **Skjold Notat** trenger egen database, så den installeres med Compose (`skjold-dokumenter`), ikke som mal.

## Etter installasjonen

1. **Skjold Musikk** (`http://<unraid>:4747`): logg inn som `admin`. Under **Innstillinger → Avspillingsenheter**
   settes Lyrion til `http://<unraid>:9000`.
2. **Skjold Media** (`http://<unraid>:7979`): velg **Sett opp med Skjold**, skriv koden på
   hjem.skjold-lab.com/koble – da fylles innlogging med Skjold (og fjerntilgang) inn selv.
3. **Skjold Skriv** (`:8080`) og **Skjold Notat** (`:8081`): første konto blir administrator.
4. I **Skjold Cloud** (hjem.skjold-lab.com/cloud) ser du alt samlet.

## Backup til hytta

Dokumentene ligger i `/mnt/user/appdata/skjold-dokumenter` (stacken `skjold-dokumenter`), og hver natt kl. 03:15 lages
konsistente databasekopier i `hytte/` der. Installer **Tailscale** fra Apps på Unraid, og legg mappa inn som jobb i
Hytte Backup på hytta. Se [install/README.md](../README.md#backup-til-hytta-hytte-backup).

Tips: legg `appdata` på cache (SSD), og la **Appdata Backup** fra Apps ta med `skjold` og `skjold-dokumenter` også lokalt.

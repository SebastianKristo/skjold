# Skjold Skriv-server – distribusjon

Skjold Skriv het tidligere Kobling. Filnavn, image, container, tjeneste, stier og miljøvariabler (`KOBLING_*`) heter fortsatt «kobling», slik at installasjoner som finnes fra før, kan oppdateres uten endringer.

Filene her er generert fra `generators.js` med standardverdier. Appen (Innstillinger › Installer server) lager tilpassede versjoner med dine DuckDNS- og SMB-innstillinger.

## Proxmox VE 8/9 – helper-skript (anbefalt)
Oppretter en Debian 13-LXC og installerer Skjold Skriv direkte (TeX Live, Node.js 22, systemd-tjeneste), uten Docker. Kjør i Shell på Proxmox-noden:

    bash -c "$(curl -fsSL https://raw.githubusercontent.com/SebastianKristo/latex-editor/main/deploy/proxmox/kobling.sh)"

Velg *Standard* eller *Avansert* (CT-ID, ressurser, lagring, bro/VLAN, statisk IP, port og administrator). Uten spørsmål: `KOBLING_DEFAULTS=1 CTID=130 RAM=4096 bash -c "…"`.

- Innstillinger: `/etc/kobling/kobling.env` i containeren (samme variabler som under), deretter `systemctl restart kobling`.
- **Oppdatering:** kjør samme kommando igjen og velg «Oppdater Skjold Skriv i CT …». Uten spørsmål: `KOBLING_UPDATE=<CTID> bash -c "…"`, og legg til `KOBLING_BRANCH=v0.3.0` for en bestemt versjon. Direkte i containeren: `pct exec <CTID> -- kobling-update`. Innstillinger og data beholdes. Er appen installert før 27. oktober 2026, kjør `pct exec <CTID> -- /usr/local/sbin/kobling-update` den første gangen.
- Hele veiledningen står i README i roten, under «Installer på Proxmox VE».
- Data: `/var/lib/kobling`. Logg: `journalctl -u kobling -f`.

## Proxmox VE 8 (LXC med Docker)
Kjør i Shell på Proxmox-noden:

    bash -c "$(curl -fsSL https://raw.githubusercontent.com/SebastianKristo/latex-editor/main/deploy/proxmox/install.sh)"

Overstyr verdier med miljøvariabler, f.eks. `CTID=130 RAM=4096 DUCKDNS_SUBDOMAIN=mitt-navn DUCKDNS_TOKEN=… bash -c "…"`.

## Unraid
Kopier `unraid/my-kobling-server.xml` til `/boot/config/plugins/dockerMan/templates-user/`, og velg *kobling-server* under Docker › Add Container.

Lim inn koblingsnøkkelen fra Skjold Cloud i feltet «Skjold Cloud-nøkkel» (`SKJOLD_CLOUD_KEY`, maskert). Da kobler Skriv seg til Skjold Cloud av seg selv når containeren starter. Feltet kan stå tomt; da kobler du til i appen.

HTTPS-porten er valgfri og står som 8443, fordi Unraid bruker 443 selv. Den trengs bare med Let's Encrypt via DuckDNS. Med Skjold Cloud kan den stå tom.

## Docker Compose
Kopier `docker-compose.yml` og `.env.example` (som `.env`) til samme mappe og kjør `docker compose up -d`.

## Skjold Cloud (anbefalt)
Åpne Innstillinger › Skjold Cloud og trykk «Koble til Skjold Cloud». Godkjenn koden på `hjem.skjold-lab.com/koble` og slå på fjerntilgang. Da får serveren adressen `https://skriv-<navn>.skjold-lab.com` gjennom en Cloudflare-tunnel. Du trenger ikke DuckDNS, portvideresending eller HTTPS-porten. `cloudflared` følger med i Docker-imaget.

**Automatisk, uten kode:** lag en koblingsnøkkel (`skk_…`) i Skjold Cloud og sett den som `SKJOLD_CLOUD_KEY` i `.env`, i `/etc/kobling/kobling.env` eller i Unraid-malen. Du kan også lime den inn under «Automatisk kobling» i fanen. Miljøvariabelen går foran. Ved oppstart kobler Skriv seg til, lagrer koblingen og starter tunnelen. Fanen viser «Koblet automatisk». Er nøkkelen ugyldig, står det i fanen, og Skriv prøver ikke igjen før du har byttet den.

## DuckDNS (alternativ)
Brukes bare når Skriv ikke er koblet til Skjold Cloud. Krever portvideresending i ruteren. Serveren kaller `https://www.duckdns.org/update?domains=<subdomene>&token=<token>&ip=` hvert `DUCKDNS_INTERVAL_MIN` minutt. Med `TLS_LETSENCRYPT=true` hentes sertifikat via DNS-01 mot DuckDNS.

## E-post (SMTP)
Invitasjoner, varsler om kommentarer og «Send PDF på e-post» går via `SMTP_HOST`. Uten SMTP legges e-poster i utboksen, og delingslenker virker fortsatt.

### Proton Mail
SMTP-token krever betalt abonnement og en adresse på eget domene (ikke @proton.me).
1. proton.me › Innstillinger › Alle innstillinger › IMAP/SMTP › SMTP-tokens › Generer token.
2. Velg avsenderadressen, kopier brukernavn og token (vises bare én gang).
3. `SMTP_HOST=smtp.protonmail.ch`, `SMTP_PORT=587`, `SMTP_SECURITY=starttls`, `SMTP_USER=<adressen>`, `SMTP_PASS=<token>`, `SMTP_FROM=Navn <adressen>`.
4. Sjekk SPF, DKIM og DMARC under Domenenavn i Proton.

## Backup til SMB
Serveren pakker `/data` (dokumenter, figurer, historikk, brukere) som `.tar.zst` etter `BACKUP_CRON` og laster opp med smbclient til `//BACKUP_SMB_HOST/BACKUP_SMB_SHARE/BACKUP_SMB_PATH`. De `BACKUP_KEEP` nyeste beholdes. Ingen mount trengs, så det fungerer også i uprivilegerte LXC-er.

> Container-imaget `ghcr.io/sebastiankristo/kobling-server` bygges og publiseres av CI fra `main` (se `Dockerfile` i roten). Uten `KOBLING_ADMIN_EMAIL` oppretter du administratoren i nettleseren første gang.

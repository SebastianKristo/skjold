# Hytte 3

> **Opphav:** flyttet hit fra grenen `backup-gui` i `glass-dash` (mappa `extras/backup-gui`, Hytte 3.5.0).
> Under overgangen oppdaterer LXC-en på hytta seg fortsatt fra `glass-dash`. Docker-imaget bygges herfra.

Selvhostet backup over Tailscale. Hytte henter filer fra nodene dine over SSH, lagrer dem som
zstd-komprimerte og deduplisert 4 MiB-blokker, og lar deg bla i og gjenopprette fra hvert snapshot
uten å pakke ut arkivet.

- **Oversikt & Noder:** tailnet-topologi fra `tailscale status` med ping og direkte/DERP, jobber med plan, nivå, original/lagret/spart og status
- **Backupsteder & Synk:** dette backupstedet, kapasitet og koordineringslogg (live via SSE)
- **Komprimert Filutforsker:** arkiver per jobb, snapshots, filtre, forhåndsvisning, nedlasting og gjenoppretting til valgfri node
- Endrede filer hentes som én tar-strøm over SSH. Uendrede filer gjenbrukes fra forrige snapshot
- Oppbevaring 7/30/90/365 dager, opprydding frigjør blokker ingen snapshot bruker
- Verifisering med sjekksummer, varsler via Unraid
- Ingen avhengigheter: Node 22.15+ (zstd i zlib), ssh, tar, tailscale (valgfritt)
- **Speil:** vanlige filkopier (rsync over SSH) av en mappe til dette stedet, f.eks. musikkbiblioteket, så filene kan brukes direkte (Navidrome). Hvert 5. min til daglig, med eller uten speiling av slettinger, og «Send tilbake» for filer som er nye her
- **Skjold Musikk:** viser hvem som leder reserve-serverne, og sender musikk lastet ned her tilbake hjem når hjemmeserveren tar over igjen (se `docs/reserve-servere.md` i skjold-klang)

## Innlogging og sikkerhet

- **Tofaktor (TOTP):** Innstillinger → Sikkerhet → Sett opp. Skann QR-koden i en autentiseringsapp.
- **Passkeys:** krever https. Kjør `tailscale serve --bg 8090` i Hytte-containeren og åpne https-adressen den viser
  (f.eks. `https://hytte-backup.<tailnet>.ts.net`). Legg til under Innstillinger → Sikkerhet.
- **QR-kode fra Skjold Musikk-appen:** når Hytte er koblet til Skjold Musikk (Innstillinger → Skjold Musikk), kan du
  skanne koden på innloggingssiden med telefonen og godkjenne i appen. Bare admin i Skjold Musikk slipper inn.
- **Låst ute?** Slå av tofaktor fra Proxmox-verten:
  `pct exec 103 -- node -e 'const f="/opt/backup-gui/data/config.json",c=require(f);delete c.auth.totp;require("fs").writeFileSync(f,JSON.stringify(c,null,2))' && pct exec 103 -- systemctl restart backup-gui`

## Installere

På Proxmox-verten (CT 103 = backup-containeren med `/mnt/unraid` montert):

```bash
CTID=103 bash -c "$(curl -fsSL https://raw.githubusercontent.com/SebastianKristo/glass-dash/backup-gui/extras/backup-gui/install.sh)"
```

Åpne `http://<CT-IP>:8090`, velg passord, kopier SSH-nøkkelen fra Innstillinger (tannhjulet nede til venstre)
og legg den inn på nodene du vil ta backup av.

## Lagring

`DEST_ROOT/.hytte-store/blocks/xx/<sha256>`: komprimerte blokker. `snaps/<jobb>/<id>.json.zst`: manifester.

## Neste versjon

Flere backupsteder med leder, kvorum og replikering mellom seg (Backupsteder & Synk).

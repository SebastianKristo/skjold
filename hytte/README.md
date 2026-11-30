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
- Ingen avhengigheter: Node 22.15+ (zstd i zlib), ssh, tar, rsync, tailscale (valgfritt)
- **Lokal kilde** («Denne serveren»): i Docker kan jobber og speil lese en montert mappe direkte, uten SSH
- **Speil:** vanlige filkopier (rsync over SSH) av en mappe til dette stedet, f.eks. musikkbiblioteket, så filene kan brukes direkte (Navidrome). Hvert 5. min til daglig, med eller uten speiling av slettinger, og «Send tilbake» for filer som er nye her
- **Skjold Musikk:** viser hvem som leder reserve-serverne, og sender musikk lastet ned her tilbake hjem når hjemmeserveren tar over igjen (se `docs/reserve-servere.md` i skjold-klang)

## Innlogging og sikkerhet

- **Tofaktor (TOTP):** Innstillinger → Sikkerhet → Sett opp. Skann QR-koden i en autentiseringsapp.
- **Passkeys:** krever https. Kjør `tailscale serve --bg 8090` i Hytte-containeren og åpne https-adressen den viser
  (f.eks. `https://hytte-backup.<tailnet>.ts.net`). Legg til under Innstillinger → Sikkerhet.
- **QR-kode fra Skjold Musikk-appen:** når Hytte er koblet til Skjold Musikk (Innstillinger → Skjold Musikk), kan du
  skanne koden på innloggingssiden med telefonen og godkjenne i appen. Bare admin i Skjold Musikk slipper inn.
- **Låst ute i Docker?** `docker exec hytte-backup node -e 'const f="/data/config.json",c=require(f);delete c.auth.totp;require("fs").writeFileSync(f,JSON.stringify(c,null,2))' && docker restart hytte-backup`
- **Låst ute?** Slå av tofaktor fra Proxmox-verten:
  `pct exec 103 -- node -e 'const f="/opt/backup-gui/data/config.json",c=require(f);delete c.auth.totp;require("fs").writeFileSync(f,JSON.stringify(c,null,2))' && pct exec 103 -- systemctl restart backup-gui`

## Installere

### Docker (hjemme på Unraid)

Imaget `ghcr.io/sebastiankristo/skjold/hytte:latest` bygges fra denne mappa (`Dockerfile`). Unraid-malen er
[`install/unraid/hytte-backup.xml`](../install/unraid/hytte-backup.xml), og oppsettet står i
[Hytte Backup hjemme](../install/unraid/README.md#hytte-backup-hjemme).

| Miljøvariabel | Standard i Docker | |
|---|---|---|
| `PORT` | `8090` | Porten web-grensesnittet lytter på |
| `DATA_DIR` | `/data` | Innstillingene, SSH-nøkkelen (`id_ed25519`), `known_hosts` og loggen |
| `DEST_ROOT` | `/arkiv` | Arkivet (`.hytte-store`), speilene (`speil/`) og gjenopprettede filer |
| `SOURCE_ROOT` | `/kilde` | Lokal kilde. Finnes mappa, vises noden «Denne serveren», og jobber og speil leser rett fra disken uten SSH |
| `HYTTE_DOCKER` | `1` | Slår av selvoppdateringen (oppdater imaget i stedet) |
| `HYTTE_NAME` | `hytte` | Navnet på backupstedet når Tailscale ikke svarer |

- **Nettverk:** host. Tailscale kjører på verten (Unraid-pluginen), og containeren når tailnetet gjennom den. Imaget har
  bare `tailscale`-klienten; monter inn `/var/run/tailscale` for tailnet-oversikt og ping.
- **Root:** containeren kjører som root for å kunne lese alle filene. Monter kilden skrivebeskyttet (`:ro`).
- **Gjenoppretting til «Denne serveren»** går til en mappe under `DEST_ROOT` eller `SOURCE_ROOT` (standard
  `DEST_ROOT/gjenopprettet/<jobb>/…`).
- **Unraid-varsler** sendes med `notify`-skriptet over SSH til valgt node. Finnes det ikke, skrives varselet i loggen.

### Proxmox-LXC (på hytta)

På Proxmox-verten (CT 103 = backup-containeren med `/mnt/unraid` montert):

```bash
CTID=103 bash -c "$(curl -fsSL https://raw.githubusercontent.com/SebastianKristo/glass-dash/backup-gui/extras/backup-gui/install.sh)"
```

Åpne `http://<CT-IP>:8090`, velg passord, kopier SSH-nøkkelen fra Innstillinger (tannhjulet nede til venstre)
og legg den inn på nodene du vil ta backup av.

## Lagring

`DEST_ROOT/.hytte-store/blocks/xx/<sha256>`: komprimerte blokker. `snaps/<jobb>/<id>.json.zst`: manifester.

## Tester

```bash
node --test tests/*.test.js   # starter serveren med en lokal kilde: backup, inkrementell kjøring, gjenoppretting og speil
python3 tests/layout.py        # skjermbilder på flere bredder (krever Playwright og en kjørende Hytte)
```

## Neste versjon

Flere backupsteder med leder, kvorum og replikering mellom seg (Backupsteder & Synk).

# Tailscale: hvem får snakke med hvem

Uten egne regler kan alle maskinene i tailnetet nå alle porter på hverandre. Da kan ransomware på Unraid gå rett
til Skjold Backup på hytta og slette backupene. [`acl.hujson`](acl.hujson) snur det:

| Fra | Til | Porter | Hvorfor |
|---|---|---|---|
| Dine enheter (`group:eier`) | alt | alle | Administrasjon |
| Skjold Backup på hytta (`tag:hytte-backup`) | Unraid (`tag:hjem`) | 22, 4747, 4748 | Backup **henter** over SSH; Skjold Musikk-klyngen |
| Unraid (`tag:hjem`) | Skjold Backup på hytta | 8090, 4747, 4748 | Bare reserven: vakten og Musikk-klyngen |
| Skjold Backup på andre backupsteder (`tag:backup-sted`) | Unraid | 22 | Henter med sin egen lesenøkkel |
| Proxmox hjemme (`tag:hjem-pve`) | PBS som tar imot (`tag:pbs`) | 8007 | Backup av VM-er og LXC-er, med et token som ikke kan slette |
| PBS-kopien (`tag:pbs-kopi`) | PBS som tar imot (`tag:pbs`) | 8007 | Kopien **henter** (pull) med et lese-token |
| Alt annet | | | Stengt |

## Slik legger du det inn

1. [login.tailscale.com/admin/acls](https://login.tailscale.com/admin/acls) → **Access controls**.
2. Ta vare på det som står der (kopier det til en fil). Det er rullbakken.
3. Lim inn `acl.hujson`, bytt `eier@eksempel.no` med din innlogging, og trykk **Save**. Testene nederst kjøres
   da. Feiler de, lagres ingenting.
4. **Machines** → Unraid → **⋯ → Edit ACL tags** → `tag:hjem`. Skjold Backup-LXC-en på hytta → `tag:hytte-backup`.
   Proxmox-verten på hytta (hvis den er med) → `tag:hytte`.
   Med flere backupsteder ([docs/backup.md](../../docs/backup.md)): Skjold Backup på den nye PC-en → `tag:backup-sted`,
   PBS-verten som tar imot → `tag:pbs`, PBS-verten som henter en kopi → `tag:pbs-kopi`, Proxmox hjemme → `tag:hjem-pve`.
5. Sjekk fra hytta (i Backup-LXC-en): `tailscale ping <unraid>` og en jobb i Skjold Backup (**Kjør nå**).
   Sjekk fra Unraid: `nc -zv <hytta-ts-ip> 22` skal **feile**, `nc -zv <hytta-ts-ip> 8090` skal virke.

**Rulle tilbake:** lim inn det du tok vare på i steg 2 og trykk Save. Taggene kan stå.

## Godt å vite

- **Bruker du ikke reserven**, slett regelen `tag:hjem → tag:hytte-backup`. Da kan Unraid ikke nå hytta i det hele tatt.
- **Port 8090 er også nettsiden til Skjold Backup.** Den krever innlogging, men det er den samme porten. Se
  «Resterende risiko» i [docs/SIKKERHET.md](../../docs/SIKKERHET.md).
- **SSH-nøkkelen fra hytta** gir root på Unraid. Begrens den i `authorized_keys` (se docs/SIKKERHET.md), så en
  innbruddstyv på hytta ikke får mer enn backupen trenger.
- Har du flere maskiner (laptop med Skjold Backup-jobber, TrueNAS), gi dem egne tagger og legg til en linje per behov.

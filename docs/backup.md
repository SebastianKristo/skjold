# Backup til flere steder: hytta og en ny backup-PC

Denne veiledningen setter opp backup fra hjemme til **to backupsteder**: hytta (Strømstad), som finnes, og en ny
Proxmox-PC (her kalt `backup2`). Den nye kan stå i huset eller et annet sted. Begge deler er beskrevet.

Kort fortalt:

- **Tjenestene** (VM-er og LXC-er på Proxmox hjemme) tas backup av med **Proxmox Backup Server (PBS)**. Hjemme sender til
  PBS på `backup2`. Hytta **henter** en kopi derfra hver natt.
- **Filene og databasene** (Unraid, data-mappene, musikk, bilder, Drive) tas med av **Skjold Backup**. Skjold Backup på
  hytta og på `backup2` **henter** hver for seg fra hjemme, med hver sin nøkkel som bare kan lese.
- **Ingenting hjemme kan slette backupene.** Hjemme har ingen nøkkel til backupstedene, og tokenet Proxmox hjemme bruker,
  kan bare legge til nye backuper.

Det gir **3-2-1**: originalen hjemme, to kopier på to andre maskiner, minst én utenfor huset. Pluss ZFS-snapshots på hvert
backupsted og en kald USB-kopi som bare er tilkoblet mens den kopieres.

> **Bygger på:** [Proxmox Backup Server](https://www.proxmox.com/en/proxmox-backup-server) fra Proxmox Server Solutions
> (AGPL-3.0), installert fra Proxmox' egen pakkebrønn. Skjold lager ikke PBS og gir ikke støtte for den. Tailscale for
> nettet mellom stedene. Skjold Backup og skriptene er vår egen kode (MIT).

## Oversikt

```mermaid
flowchart LR
  subgraph Hjem["🏠 Hjemme (kilden)"]
    PVE["Proxmox VE<br/>VM-er og LXC-er"]
    Unraid["Unraid / data-mappene<br/>Nattkopi 03:15"]
  end
  subgraph B2["🖥️ backup2 (ny Proxmox-PC)"]
    PBS2["PBS «skjold»<br/>tar imot"]
    SB2["Skjold Backup<br/>filer og databaser"]
  end
  subgraph Hytta["🏔️ Hytta (Strømstad)"]
    PBSH["PBS «skjold»<br/>kopi"]
    SBH["Skjold Backup<br/>filer og databaser"]
  end
  PVE -- "01:00 · kryptert · token som ikke kan slette" --> PBS2
  PBSH -- "03:00 · henter (pull) · lese-token" --> PBS2
  SB2 -- "05:00 · henter over SSH · bare lesing" --> Unraid
  SBH -- "04:00 · henter over SSH · bare lesing" --> Unraid
```

Pilene viser **hvem som starter**. Alt går over Tailscale. Ingen pil går fra hjemme til et backupsted, bortsett fra
backupen av VM-ene, og den kan bare legge til.

| Hva | Programmet | Fra | Til |
|---|---|---|---|
| VM-er og LXC-er (hele maskinene) | Proxmox VE → PBS | Proxmox hjemme | `backup2` |
| Kopi av VM-ene og LXC-ene | PBS synk-jobb (pull) | `backup2` | hytta |
| Databasekopier, innstillinger, dokumenter | Skjold Nattkopi → Skjold Backup | `<data>/hytte/` og data-mappene hjemme | hytta og `backup2`, hver for seg |
| Musikk, bilder, Drive-filer | Skjold Backup | sharene hjemme | hytta og `backup2`, hver for seg |
| Filmer og serier | – | – | Ikke med (store, kan hentes på nytt) |

**Hvorfor to uavhengige kopier av filene, og ikke hytta → backup2?** Hver Skjold Backup henter selv fra kilden. En feil
eller et innbrudd på ett backupsted smitter ikke til det andre, og ett sted kan være nede uten at det andre stopper.

**Står `backup2` i huset?** Da er den den raske kopien (gjenoppretting på minutter over hjemmenettet), og hytta er kopien
utenfor huset. Slik er det fortsatt 3-2-1. Den tåler ikke brann i huset alene, men hytta gjør. **Står den et annet sted?**
Da har du to kopier utenfor huset. Oppsettet er det samme, men den første backupen tar lengre tid over nettet. Ta gjerne
den første backupen mens PC-en står hjemme, og flytt den etterpå.

**Bare Unraid hjemme, ingen Proxmox?** Hopp over steg 4 og 5. PBS trengs da ikke, og `backup2` kjører bare Skjold Backup
(sett `SKJOLD_SKJOLD_BACKUP=1` og bruk bare steg 1, 2, 6–10).

## Tidsplan

Tidene er spredt så jobbene ikke kjemper om disk og nett.

| Kl. | Hvor | Hva |
|---|---|---|
| 01:00 | Proxmox hjemme | Backup av VM-er og LXC-er til PBS på `backup2` |
| 01:30 | hytta og `backup2` | Disker fra Skjold Drive (hvis noen er slått på) |
| 03:00 | hytta (PBS) | Henter nye backuper fra `backup2` |
| 03:15 | hjemme | Skjold Nattkopi lager databasekopiene |
| 04:00 / 04:30 | hytta (Skjold Backup) | Data-mappene / bibliotekene |
| 04:00 | `backup2` (PBS) | Opprydding (prune) |
| 05:00 / 05:30 | `backup2` (Skjold Backup) | Data-mappene / bibliotekene |
| søn 05:00 | `backup2` (PBS) | Søppeltømming (GC) |
| lør 06:00 | `backup2` (PBS) | Verifisering |
| 07:00 | hytta (PBS) | Opprydding |
| søn 08:00 / 10:00 | hytta (PBS) | Søppeltømming / verifisering |
| 08:10 og 20:10 | begge PBS | Friskhetssjekken (`skjold-pbs-sjekk`) |
| søn 03:30 | begge Skjold Backup | Gjenopprettingstest (tilfeldige filer) |
| søn 05:40 | begge verter | Kald kopi til USB, hvis disken står i |

## Hva som tas med, hvor ofte og hvor lenge

| Hva | Hvor | Hvor ofte | Hvor lenge |
|---|---|---|---|
| VM-er og LXC-er | PBS på `backup2` | hver natt | 14 daglige, 8 ukentlige, 12 månedlige |
| VM-er og LXC-er | PBS på hytta | hver natt (henter) | 14 daglige, 8 ukentlige, 12 månedlige, 2 årlige |
| Databasekopiene (`<data>/hytte/`) | hjemme | hver natt | 14 dager (`BACKUP_DAGER`) |
| Data-mappene (`appdata/skjold*`) | Skjold Backup, begge steder | hver natt | 90 dager |
| Musikken | Skjold Backup, begge steder | hver natt | 30 dager (endres sjelden) |
| Bildene | Skjold Backup, begge steder | hver natt | 365 dager |
| Drive-filene (med `.skjold/`) | Skjold Backup, begge steder | hver natt | 90 dager |
| Arkivet til Skjold Backup | ZFS-snapshots på verten | hver time | 48 timer, 30 dager, 8 uker, 6 måneder |
| PBS-datastoren | ZFS-snapshots på verten | hver dag | 14 dager, 4 uker |
| Arkivet til Skjold Backup | USB-disk `SKJOLD-KALD` | hver uke | til disken er full (ingenting slettes) |

Skjold Backup sletter aldri en versjon som er yngre enn **versjonslåsen** (standard 7 dager), uansett hva jobben sier.

---

## 1. Klargjør den nye Proxmox-PC-en

1. Installer **Proxmox VE** (siste versjon) fra en USB-pinne. Velg **ZFS** for disken(e) under installasjonen: speil
   (RAID1) hvis du har to like disker. Gi den et fast navn, f.eks. `backup2`, og en fast adresse på nettet der den står
   (f.eks. `192.168.1.30`).
2. Logg inn på `https://192.168.1.30:8006` som `root`. Bruk et sterkt, unikt passord (passordbehandleren). Slå på
   **tofaktor** for root: Datacenter → Permissions → Two Factor.
3. Oppdater: verten → Updates → Refresh, så Upgrade. Uten abonnement: Datacenter → verten → Repositories → slå på
   `no-subscription`, slå av `enterprise`.
4. Disken for backupene: en egen ZFS-pool er best (f.eks. to store disker i speil: verten → Disks → ZFS → Create).
   Skriptet bruker den første poolen hvis du ikke sier noe annet (`SKJOLD_PBS_DATASETT=<pool>/pbs-skjold`).

Resten gjør ett skript. Åpne **Shell** på verten (Datacenter → verten → Shell) og kjør menyen:

```bash
bash -c "$(curl -fsSL https://raw.githubusercontent.com/SebastianKristo/skjold/main/install/proxmox.sh)"
```

Velg **Backup-mål** (bare den). Eller kjør skriptet direkte, uten spørsmål:

```bash
SKJOLD_STED=backup2 SKJOLD_PBS_ROLLE=primær SKJOLD_PBS_SYNK_TIL=hytta SKJOLD_YES=1 \
  TS_AUTHKEY=tskey-auth-… SKJOLD_CLOUD_KEY=skk_… \
  bash -c "$(curl -fsSL https://raw.githubusercontent.com/SebastianKristo/skjold/main/install/backup-maal.sh)"
```

Skriptet ([`install/backup-maal.sh`](../install/backup-maal.sh)) gjør steg 2, 3, 6 og 7 under for deg, og skriver ✓
eller ✗ per steg. Det kan kjøres igjen når som helst: det som finnes, røres ikke.

## 2. Tailscale

Stedene snakker sammen over Tailscale. Ingen porter åpnes i ruteren.

1. Lag en auth-nøkkel: [login.tailscale.com/admin/settings/keys](https://login.tailscale.com/admin/settings/keys) →
   **Generate auth key**. Velg **Pre-approved** og **Tags**: `tag:pbs` for PBS-verten. Bruk den som `TS_AUTHKEY`.
   Uten nøkkel: kjør `tailscale up --hostname=pbs-backup2 --ssh=false` på verten og åpne lenken.
2. Navnene: verten blir `pbs-backup2`, Skjold Backup-LXC-en blir `backup2`. På hytta: `pbs-hytta` og (som før)
   `skjold-backup`.
3. Taggene (Machines → ⋯ → Edit ACL tags):

   | Maskin | Tag |
   |---|---|
   | PBS-verten som tar imot (`pbs-backup2`) | `tag:pbs` |
   | PBS-verten på hytta (`pbs-hytta`) | `tag:pbs-kopi` (og `tag:hytte` som før) |
   | Skjold Backup på `backup2` | `tag:backup-sted` |
   | Skjold Backup på hytta | `tag:hytte-backup` (som før) |
   | Proxmox hjemme | `tag:hjem-pve` |
   | Unraid hjemme | `tag:hjem` (som før) |

4. Lim inn [`install/tailscale/acl.hujson`](../install/tailscale/acl.hujson) under **Access controls** (ta vare på
   det gamle først). Den slipper bare gjennom det som trengs: Proxmox hjemme og PBS på hytta når `pbs-backup2` på port
   8007. Ingenting når port 8006 (Proxmox) eller 22 (SSH) på backupstedene over Tailscale. Testene nederst i fila
   kjøres når du lagrer.

Står `backup2` på samme hjemmenett som Proxmox hjemme, kan backupen gå over hjemmenettet i stedet (raskere). Bruk da
adressen på hjemmenettet i steg 4. Hytta henter uansett over Tailscale.

## 3. PBS, datastore og kryptering

Skriptet installerer **Proxmox Backup Server** fra Proxmox' egen pakkebrønn (`pbs-no-subscription`), ved siden av
Proxmox VE på samme maskin. Så:

- **Datastoren `skjold`** i et eget ZFS-datasett (`<pool>/pbs-skjold`, med `atime` på: søppeltømmingen trenger det).
- **ZFS-snapshots** av datasettet på verten (sanoid, 14 daglige og 4 ukentlige). Den som får admin i PBS, kan ikke slette dem.
- **Brukeren `skjold-hjem@pbs`** uten passord, med tokenet `skjold-hjem@pbs!pve`. Rollen er **DatastoreBackup**: lage nye
  backuper og lese sine egne. Ikke slette, ikke rydde, ikke se andres.
- **Brukeren `skjold-synk@pbs`** med ett token per sted som skal hente herfra (`skjold-synk@pbs!hytta`). Rollen er
  **DatastoreReader**: bare lese.
- **Fingeravtrykket** til sertifikatet (skrives ut). Det trengs for å koble til uten å stole på et falskt sertifikat.

Hemmelighetene til tokenene vises **bare én gang**, på slutten. Legg dem i passordbehandleren med en gang. Mister du en:
`proxmox-backup-manager user delete-token skjold-hjem@pbs pve` og kjør skriptet igjen.

**Krypteringen skjer hjemme, ikke på backupstedet.** Proxmox hjemme krypterer hver bit (AES-256-GCM) før den sendes. PBS
på `backup2` og hytta ser bare krypterte biter, og nøkkelen finnes ikke der. Det betyr:

> ⚠️ **Uten krypteringsnøkkelen kan ingen hente backupene tilbake, heller ikke du.** Nøkkelen ligger på Proxmox hjemme.
> Brenner huset, brenner nøkkelen. Ta vare på den **to steder utenfor serveren** med en gang (steg 4).

## 4. Koble Proxmox hjemme til PBS

På **Proxmox hjemme** (Shell), med verdiene skriptet skrev ut:

```bash
pvesm add pbs backup2 --server pbs-backup2.<tailnet>.ts.net --datastore skjold \
  --username 'skjold-hjem@pbs!pve' --password 'HEMMELIGHET' \
  --fingerprint 'aa:bb:…' --encryption-key autogen --prune-backups keep-all=1
```

(Står `backup2` på hjemmenettet: `--server 192.168.1.30`.) `keep-all=1` betyr at Proxmox hjemme aldri prøver å rydde.
Det gjør PBS selv (steg 7), og tokenet har ikke lov uansett.

**Ta vare på krypteringsnøkkelen nå:**

```bash
cat /etc/pve/priv/storage/backup2.enc                       # lim inn i passordbehandleren (som et sikkert notat)
proxmox-backup-client key paperkey /etc/pve/priv/storage/backup2.enc --output-format text   # skriv ut og legg i en skuff
```

Papirkopien har en QR-kode og teksten. Legg den et annet sted enn huset hvis du kan (f.eks. på hytta, i en konvolutt).

**Backupjobben:** Datacenter → Backup → Add:

| Felt | Verdi |
|---|---|
| Storage | `backup2` |
| Schedule | `01:00` |
| Selection | All (eller velg maskinene). Filmer og serier: sett **Backup** av på de diskene (Hardware → disken → Advanced → Backup: av) |
| Mode | Snapshot |
| Notification | ved feil (e-post, se steg 8) |
| Retention | Keep all (PBS rydder) |

Trykk **Run now** én gang og se at den blir grønn. Den første tar tid. Deretter sendes bare endrede biter (dedup).

## 5. Synk mellom PBS-ene (hytta henter)

Hytta har allerede Proxmox. Kjør det samme skriptet **på hytta**, med rollen `kopi` og det `backup2` skrev ut:

```bash
SKJOLD_STED=hytta SKJOLD_PBS_ROLLE=kopi SKJOLD_PBS_KILDE=pbs-backup2.<tailnet>.ts.net \
  SKJOLD_PBS_KILDE_FINGERAVTRYKK='aa:bb:…' \
  bash -c "$(curl -fsSL https://raw.githubusercontent.com/SebastianKristo/skjold/main/install/backup-maal.sh)"
```

Hemmeligheten til `skjold-synk@pbs!hytta` spørres om (den vises ikke på skjermen), eller gis som
`SKJOLD_PBS_KILDE_HEMMELIGHET=…`. Skriptet lager PBS og datastoren på hytta, kilden (`remote`) og synk-jobben
`skjold-fra-backup2` kl. 03:00. Skjold Backup-LXC-en som finnes på hytta, finnes igjen og oppdateres (ingenting går tapt).

Slik er synken satt opp, og hvorfor:

- **Pull, ikke push.** Hytta henter med et token som bare kan lese. `backup2` har ingen nøkkel til hytta. Tar noen over
  `backup2` eller hjemme, når de ikke kopiene på hytta.
- **Slettinger følger ikke med** (`remove-vanished` av). Sletter noen backuper på `backup2`, blir de liggende på hytta til
  hyttas egen opprydding tar dem, etter hyttas egne regler.
- **Bitene er fortsatt krypterte.** Hytta kan ikke lese innholdet, og trenger ikke nøkkelen.
- **Begrens farten** hvis hytta-nettet er tregt: PBS på hytta → Datastore → skjold → Sync Jobs → Edit → Rate In (f.eks.
  20 MiB/s).

Vil du i tillegg ha en kopi på en USB-disk, støtter PBS **avtakbare datastorer** (Datastore → Add → Removable). Lag en
synk-jobb dit fra `skjold`, og ta disken ut mellom gangene.

## 6. Skjold Backup på den nye PC-en (filer og databaser)

Skriptet installerte Skjold Backup i en egen LXC (`backup/install.sh`, Tailscale-navnet `backup2`), med arkivet i et eget
ZFS-datasett, snapshots på verten og kald kopi. Adressen står på slutten. Åpne den og gå gjennom veiviseren:

1. **Skjold Cloud:** koble til (eller sett `SKJOLD_CLOUD_KEY` før skriptet). Da finner den tjenestene hjemme selv.
2. **Tailscale:** logget inn, med taggen `tag:backup-sted`.
3. **Hva tas backup av:** trykk **Kopier til Unraid**. Du får en linje til `authorized_keys` hjemme som **bare kan lese**,
   og bare fra `backup2` sin Tailscale-adresse. Unraid: Users → root → SSH authorized keys → lim inn linjen **som en ny
   linje**. Hyttas linje skal stå. Hvert backupsted har sin egen nøkkel, så du kan stenge ett uten å røre det andre.
   Trykk **Test**: den skal si «lesetilgang».
4. **Lagring:** jobbene som på hytta, men **en halvtime senere** (05:00 og 05:30), så de to stedene ikke henter samtidig.
   Mappene og lagringstidene står i [Backup → Anbefalt oppsett](produkter/backup.md#anbefalt-oppsett).
5. **Ferdig:** varsler (steg 8).

Hjemme er Proxmox i stedet for Unraid? Linjen virker på vanlig Linux også, men den slipper bare til `/mnt/user` som
standard. Sett røttene til mappene på verten hjemme (på `backup2`-verten, med LXC-ens nummer), og kopier linjen på nytt:

```bash
pct exec <CTID> -- node -e 'const f="/opt/backup-gui/data/config.json",c=require(f);c.settings.leseRøtter=["/mnt/skjold-data","/mnt/skjold-dokumenter","/mnt/musikk"];require("fs").writeFileSync(f,JSON.stringify(c,null,2))'
pct exec <CTID> -- systemctl restart backup-gui
```

Skjold Backup trenger ikke reserven på `backup2`. Reserven («Ta over nå») er bare på hytta.

## 7. Opprydding, verifisering og søppeltømming

Skriptet lager jobbene i PBS. Du kan se og endre dem under Datastore → skjold.

| Jobb | `backup2` | hytta | Hva |
|---|---|---|---|
| Opprydding (`skjold-rydd`) | hver dag 04:00 | hver dag 07:00 | Sletter backuper utenfor reglene i tabellen over |
| Søppeltømming (GC) | søndag 05:00 | søndag 08:00 | Frigjør biter ingen backup bruker lenger. Må gå etter oppryddingen |
| Verifisering (`skjold-sjekk`) | lørdag 06:00 | søndag 10:00 | Leser alle nye biter og sjekker sjekksummen. Alt på nytt etter 30 dager |
| Friskhetssjekk (`skjold-pbs-sjekk`) | 08:10 og 20:10 | 08:10 og 20:10 | Varsler når nyeste backup av en VM/LXC er eldre enn 36 timer |

Skjold Backup rydder selv etter hver jobb (lagringstiden per jobb, aldri før versjonslåsen), verifiserer sjekksummer
etter hver kjøring, og tar en **gjenopprettingstest** av tilfeldige filer hver søndag.

## 8. Varsler

Målet: du får vite det når noe **feiler**, og når noe **har sluttet å skje**.

| Hva | Hvor varselet kommer fra | Slik slår du det på |
|---|---|---|
| Backup av VM/LXC feilet | Proxmox hjemme | Backupjobben → Notification: ved feil. Datacenter → Notifications → e-post (SMTP) |
| Synk, verifisering eller GC feilet | PBS (begge) | Configuration → Notifications → Add → SMTP. Sett e-post på `root@pam` (eller `SKJOLD_PBS_EPOST=…` i skriptet) |
| Ingen ny VM-backup på 36 timer | `skjold-pbs-sjekk` på hver PBS | Av seg selv. E-post til `root@pam`, og til ntfy med `SKJOLD_PBS_VARSEL_URL=…` |
| Filjobb feilet, vakten stoppet en jobb, gjenopprettingstest feilet, disken nesten full | Skjold Backup | Innstillinger → Sikkerhet → Varsel til mobilen (ntfy), og Skjold Cloud (varslingssenteret) |
| Ingen ny versjon av en filjobb på 36 timer | Skjold Backup (friskhetsvakten) | Av seg selv. Grensen: Innstillinger → Sikkerhet → «Varsle når nyeste versjon er eldre enn» |
| Et backupsted er nede (strøm, nett) | Skjold Cloud-statussiden | Av seg selv når Skjold Backup er koblet til Skjold Cloud (hjerteslag hvert 3. minutt) |
| Alt over, sjekket utenfra | Uptime Kuma / Healthchecks (helse-ping) | Lag en «push»-sjekk med intervall 60 min. Lim adressen inn i Skjold Backup (Helse-ping) og som `SKJOLD_PBS_PING_URL=…` |

Helse-pingen sendes bare når alt er ferskt. Stopper den, varsler overvåkeren, også når selve backupstedet er borte.
Bruk ett ntfy-emne med et langt, tilfeldig navn for alle backupvarslene.

## 9. Test gjenoppretting

En backup du ikke har hentet tilbake, vet du ikke om virker. Gjør dette **når alt er satt opp**, og så **hvert halvår**.

**En VM eller LXC fra PBS (på `backup2`):**

1. Proxmox hjemme → Storage `backup2` → Backups → velg den nyeste av en liten LXC → **Restore**.
2. Gi den et **nytt ID** (f.eks. 9100), **Unique** på, og **Start** av. Ikke overskriv den som kjører.
3. Start den med nettet koblet fra (Hardware → Network → Disconnect), logg inn i konsollen og se at dataene er der.
4. Slett test-maskinen.

**Det samme fra hytta, som om huset og `backup2` er borte:** på hytta-verten (Shell), legg til PBS på samme maskin
som storage med **nøkkelen fra passordbehandleren**. Alt skjer lokalt på hytta, så root-passordet går ikke over nettet:

```bash
# Nøkkelen fra passordbehandleren lagres som fil først, f.eks. /root/skjold.enc (chmod 600)
pvesm add pbs hytta-test --server 127.0.0.1 --datastore skjold --username 'root@pam' \
  --password '…' --fingerprint "$(proxmox-backup-manager cert info | grep -oiE '([0-9a-f]{2}:){31}[0-9a-f]{2}')" \
  --encryption-key /root/skjold.enc
```

Gjenopprett en liten LXC som over. Virker det, har du bevist at nøkkelen du har tatt vare på, er riktig. Fjern
`hytta-test` og nøkkelfila etterpå (`pvesm remove hytta-test`, `shred -u /root/skjold.enc`).

**En fil fra Skjold Backup:**

1. Skjold Backup på `backup2` → **Filer** → velg jobben og en versjon fra i går.
2. Finn en fil du kjenner (et dokument eller et bilde), og trykk **Last ned**. Åpne den.
3. Gjenopprett en mappe til en mappe på backupstedet (**Gjenopprett** → Denne serveren), og sammenlign.
4. Se **Synk → Gjenopprettingstest**: «Sist testet» skal være grønn for alle jobbene. Trykk **Test nå** én gang.

**En database fra databasekopiene:** se [Backup → Gjenopprette](produkter/backup.md#gjenopprette).

## 10. Feilsøking

| Problem | Sjekk |
|---|---|
| `pvesm add` sier «fingerprint mismatch» | Fingeravtrykket på PBS-en: `proxmox-backup-manager cert info`. Kopier det på nytt |
| Backup feiler med «permission check failed» | Tokenet mangler rollen: `proxmox-backup-manager acl list`. Kjør skriptet igjen |
| Backup feiler med «prune failed» | Storage hjemme må ha `--prune-backups keep-all=1` (tokenet får ikke rydde) |
| Hytta henter ikke (`skjold-fra-backup2` feiler) | `tailscale ping pbs-backup2` på hytta-verten. ACL: `tag:pbs-kopi` → `tag:pbs:8007`. Fingeravtrykket i Remotes |
| «Connection refused» på 8007 | `systemctl status proxmox-backup-proxy` på PBS-verten |
| GC frigjør ingenting | Datasettet må ha `atime=on`: `zfs get atime,relatime <pool>/pbs-skjold`. GC sletter først biter som er over et døgn gamle |
| Verifisering feiler | Disken kan være dårlig: `zpool status -v`. Ta en ny backup av maskinen, og la hytta-kopien være urørt til det er funnet ut av |
| `skjold-pbs-sjekk` varsler om en VM som er slettet | Grupper uten backup på 30 dager hoppes over av seg selv. Eller slett gruppen i PBS |
| Skjold Backup: «Test» sier ikke «lesetilgang» | Linjen i `authorized_keys` mangler eller er gammel. Kopier den på nytt fra **Kopier til Unraid** |
| Skjold Backup: «Permission denied (publickey)» | `from=` stemmer ikke: Tailscale-adressen er byttet. Kopier linjen på nytt |
| Mistet tokenet | `proxmox-backup-manager user delete-token <bruker> <navn>`, kjør skriptet igjen, legg inn det nye |
| Loggene | `/var/log/skjold-backup-maal.log`, `journalctl -u skjold-pbs-sjekk`, PBS → Tasks, Skjold Backup → Logg |

## Sikkerhetsreglene

1. **Pull, ikke push.** Backupstedene henter. Hjemme har ingen nøkkel til dem. Det eneste hjemme sender, er VM-backupen,
   med et token som bare kan legge til.
2. **Minste rettighet.** Ett token per oppgave og per sted: `DatastoreBackup` for Proxmox hjemme, `DatastoreReader` for
   synk. Skjold Backup sin SSH-nøkkel kan bare lese (tvungen kommando, `from=` med stedets Tailscale-adresse).
3. **Ingen delte nøkler, ingen root over nettet.** Hvert sted har sin egen SSH-nøkkel og sine egne tokens. Ingen
   root-passord brukes mellom maskinene. Tailscale SSH er av, og ACL-en stenger 22 og 8006 mellom stedene.
4. **Kryptering hjemme.** VM-backupene krypteres før de forlater huset. Nøkkelen ligger i passordbehandleren og på papir,
   aldri på backupstedene. Kryss-kopi i Skjold Backup krypterer filene på samme måte (se [SIKKERHET.md § 10](../backup/SIKKERHET.md)).
5. **Uforanderlig og offline.** Versjonene i Skjold Backup kan ikke endres og slettes ikke før låsen. ZFS-snapshots på
   hver vert kan ikke slettes fra LXC-en eller fra PBS. USB-kopien er bare tilkoblet mens den kopieres.
6. **Slettinger sprer seg ikke.** Synken tar ikke med slettinger. Hvert sted rydder etter sine egne regler.
7. **Test gjenoppretting.** Skjold Backup tester tilfeldige filer hver uke. VM-ene testes for hånd hvert halvår (steg 9).
8. **Bare eksempeladresser i koden.** Adressene og tokenene dine står i passordbehandleren, ikke i repoet.

Den som får **root på en backup-vert**, kan slette det som er der. Derfor to steder, og USB-kopien. Hold Proxmox-vertene
oppdaterte, bruk tofaktor, og ikke gi dem flere tagger enn tabellen i steg 2.

## Se også

- [Backup: hva som tas med, Nattkopi og gjenoppretting](produkter/backup.md)
- [Skjold Backup](produkter/skjold-backup.md) og [koden med README](../backup/README.md)
- [Skjold Backup: sikkerhet og løsepengevirus](../backup/SIKKERHET.md)
- [Reserve på hytta](reserve.md)
- [Tailscale-ACL](../install/tailscale/README.md)

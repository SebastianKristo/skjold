# Skjold på Unraid – i Docker-fanen

Hver tjeneste blir en vanlig container i **Docker**-fanen, med eget ikon, WebUI-lenke, logg og oppdatering. Malene i denne
mappa fyller inn alt; du setter bare passord og mapper.

| Container | Hva | Port | Mal |
|---|---|---|---|
| `lyrion` | Multirom for Skjold-enhetene og Squeezebox | 9000 (host) | `lyrion.xml` |
| `skjold-musikk` | Skjold Musikk – musikk og podkaster i appene, med Navidrome (musikkbiblioteket) inni | 4747, 4533 | `skjold-musikk.xml` |
| `skjold-finner` | Finner DLNA-spillere og Lyrion-servere på hjemmenettet for Skjold Musikk (søket når ikke ut fra nettverket `skjold`) | 4849 (host) | `skjold-finner.xml` |
| `skjold-media` | Skjold Media – filmer og serier | 7979 | `skjold-media.xml` |
| `skjold-vpn` | Alternativ VPN-utgang for Direkte-TV i Skjold Media: Proton VPN i Gluetun. Trengs ikke: Proton-filen kan limes inn i Skjold Media (valgfri) | – | `skjold-vpn.xml` |
| `skjold-skriv` | Skjold Skriv – LaTeX-rapporter | 8080 | `skjold-skriv.xml` |
| `skjold-notat` | Skjold Notat – notater, sider og databaser. Én container med databasen, API-et og backupen | 8081 | `skjold-notat.xml` |
| `skjold-stack` | Skjold Stack – dashbordet for homelabben (bygger på Glance) | 7575 | `skjold-stack.xml` |
| `skjold-bilder` | Skjold Bilder – bilder og video (basert på Immich). Én container med databasen og maskinlæringen inni | 2283 | `skjold-bilder.xml` |
| `skjold-drive` | Skjold Drive – filene dine, deling, synk og WebDAV (vår egen kode) | 8484 | `skjold-drive.xml` |
| `skjold-kontor` | Skjold Kontor – Dokument, Regneark og Presentasjon i Drive (bygger på Collabora Online og LibreOffice) | 9980 | `skjold-kontor.xml` |
| `skjold-glimt` | Skjold Glimt – KI-chat med dine egne modeller, på din egen Ollama (vår egen kode) | 8686 | `skjold-glimt.xml` |
| `skjold-torden` | Skjold Torden – været for stedene dine, med data fra MET Norway (vår egen kode) | 8282 | `skjold-torden.xml` |
| `skjold-huske` | Skjold Huske – påminnelser og huskelister for deg og familien (vår egen kode) | 8383 | `skjold-huske.xml` |
| `skjold-backup` | Skjold Backup (tidligere Hytte Backup) – versjonerte backuper til en annen disk (vår egen kode) | 8090 (host) | `skjold-backup.xml` |
| `skjold-oppdaterer` | Skjold Oppdaterer – «Oppdater nå» inne i appene (først Skjold Musikk) | – | `skjold-oppdaterer.xml` |
| `skjold-docker-proxy` | Docker-proxy for oppdatereren: bare kallene den trenger, ingen exec | – | `skjold-docker-proxy.xml` |
| `skjold-docker-les` | Docker-proxy for Skjold Stack: bare «list containerne» | – | `skjold-docker-les.xml` |

Malene er herdet (se [docs/SIKKERHET.md](../../docs/SIKKERHET.md)): `no-new-privileges`, færre rettigheter
(`--cap-drop`), grenser på prosesser og minne, databasene på det interne nettverket `skjold-db`, og ingen tjeneste med
den rå Docker-socketen. Har du installert før, se [Herde det du har](#herde-det-du-har-fra-før).

Du trenger ikke alle. Velg det du vil ha; avhengighetene står i tabellen under «Rekkefølge».

## 1. Forbered Unraid (én gang)

1. **Settings → Docker** → slå Docker av (**Enable Docker: No**) → **Advanced View** → sett
   **Preserve user defined networks: Yes** → **Apply** → slå Docker på igjen. (Ellers forsvinner nettverket under når
   Docker startes på nytt.)
2. Åpne **Terminal** (`>_` øverst til høyre) og lag nettverket containerne snakker med hverandre på:
   ```bash
   docker network create skjold
   docker network create --internal skjold-db
   ```
   `skjold-db` er for databasene. Det er internt: ingenting der kommer ut på internett eller hjemmenettet, og bare
   containerne som kobles til det, når databasene.
3. Lag passord og nøkler du trenger (kjør én gang per passord, og lagre dem i passordbehandleren):
   ```bash
   openssl rand -hex 32
   ```

## 2. Hent malene

**I Unraid-terminalen:**

```bash
D=/boot/config/plugins/dockerMan/templates-user; mkdir -p $D
for m in lyrion skjold-musikk skjold-finner skjold-media skjold-vpn skjold-docker-les skjold-stack skjold-skriv skjold-notat skjold-bilder skjold-drive skjold-kontor skjold-glimt skjold-torden skjold-huske skjold-backup skjold-docker-proxy skjold-oppdaterer; do
  curl -fsSL -o $D/my-$m.xml \
    https://raw.githubusercontent.com/SebastianKristo/skjold/main/install/unraid/$m.xml && echo "✓ $m"
done
```

**Har du malene fra før,** overskriver løkka over verdiene du har fylt inn (passord, mapper). Containerne virker
videre, men neste gang du trykker **Edit** må du fylle inn på nytt. Hent heller bare de nye malene, og herd resten for
hånd: [Herde det du har](#herde-det-du-har-fra-før).

**Eller fra PC-en:** last ned repoet (Code → Download ZIP), og kopier filene i `install/unraid/*.xml` til
`\\TOWER\flash\config\plugins\dockerMan\templates-user\` (navngi dem `my-<navn>.xml`). Flash-delingen slås på under
**Main → Flash → SMB Security Settings → Export: Yes**.

## 3. Legg til containerne

**Docker → Add Container → Template** → velg malen under **User templates** → fyll inn → **Apply**.

### Rekkefølge og det du må fylle inn

| # | Mal | Fyll inn |
|---|---|---|
| 2 | `lyrion` | **Musikk**-mappa. Nettverket er `host` – ikke endre |
| 3 | `skjold-musikk` | **Admin-passord** og **Musikk**-mappa. Navidrome er innebygd og lager brukeren `admin` med samme passord første gang. Malen `navidrome` trengs ikke lenger |
| 3b | `skjold-finner` | Ingenting. Nettverket er `host` – ikke endre. Da finner Skjold Musikk DLNA-spillere og alle Lyrion-serverne selv, og kobler seg til finneren med en nøkkel den lager. Se [musikk/docs/finner.md](../../musikk/docs/finner.md) |
| 4 | `skjold-media` | **Filmer og serier**-mappa (med `movies/` og `tv/`) og **Unraid-adressen** (`http://<unraid-ip>:7979`). Intel/AMD-grafikk: sett *Maskinvarekoding* = `vaapi` og *GPU* = `/dev/dri` |
| 4b | `skjold-vpn` | Valgfri, og bare som alternativ: Proton VPN legges helst inn i Skjold Media. **WireGuard-nøkkel** fra Proton (maskert felt). Se [VPN-utgang for Direkte-TV](#vpn-utgang-for-direkte-tv-skjold-vpn) |
| 5 | `skjold-skriv` | Ingenting påkrevd. Administratoren lages første gang du åpner den |
| 6 | `skjold-notat` | **Hemmelig nøkkel**: ny, lang – ta vare på den. Første konto blir administrator. Databasen, API-et og backupen er i samme container. Hadde du de fire gamle Notat-containerne: følg [overgangen](../../docs/produkter/notat.md#overgang-til-én-container) |
| 10a | `skjold-docker-les` | Ingenting. Nettverket er `none` – ikke endre |
| 10 | `skjold-stack` | Ingenting påkrevd. Åpne den og trykk **Rediger**; den finner containerne selv (gjennom `skjold-docker-les`) |
| 13 | `skjold-bilder` | **Bilder**-mappa og **Data** (`/mnt/user/appdata/skjold-bilder`). Databasen og maskinlæringen er inni, så ingen passord. Modellene (ca. 1,7 GB) lastes ned første gang. Svak maskin: **Maskinlæring** = `av`. Har du `skjold-bilder-db` og `skjold-bilder-ml` fra før: se [Gå over til én container](../../docs/produkter/bilder.md#gå-over-til-én-container). Har du Immich: velg mappen Immich lagrer bildene i (den Immich har som `/data`, «UPLOAD_LOCATION»), og importer under Administrasjon → Immich-import |
| 14 | `skjold-drive` | **Filer** (en share, f.eks. `/mnt/user/drive`) og **Data** (`/mnt/user/appdata/skjold-drive`). Første konto blir administrator. Mappene får riktig eier av seg selv (PUID 99, PGID 100), så filene kan åpnes over SMB |
| 14b | `skjold-kontor` | Valgfri, etter `skjold-drive`. Bare **Skjold Cloud-nøkkel** (`SKJOLD_CLOUD_KEY`, samme som i de andre containerne) → **Apply**. Kontor kobler seg selv til Skjold Cloud, får `https://kontor.skjold-lab.com`, og Drive finner den uten oppsett. Uten Skjold Cloud: se [kontor/README.md](../../kontor/README.md#uten-skjold-cloud) |
| 14d | `skjold-torden` | Ingenting påkrevd, heller ikke nøkkel. Åpne WebUI (`http://192.168.1.20:8282`) og trykk **Sett opp med Skjold**: godkjenn koden på hjem.skjold-lab.com/koble, og du er administrator med «Logg inn med Skjold». **Skjold Cloud-nøkkel** er valgfri (kobler til av seg selv). Uten Skjold: **Lag konto med passord** |
| 14e | `skjold-huske` | Ingenting påkrevd, heller ikke nøkkel. Åpne WebUI (`http://192.168.1.20:8383`) og trykk **Sett opp med Skjold**: godkjenn koden på hjem.skjold-lab.com/koble, og du er administrator med «Logg inn med Skjold». Har du oppgaver i Skjoldlab: Innstillinger → **Flytt fra Skjoldlab**. Valgfritt: **Home Assistant-adresse** og **-token**. Uten Skjold: **Lag konto med passord** |
| 14c | `skjold-glimt` | **Ollama-adresse** (`OLLAMA_URL`) og **Skjold Cloud-nøkkel**. Anbefalt når Skjoldlab eier Ollama: `http://192.168.1.20:3000/api/ai/ollama` og **Nøkkel til Ollama** (`OLLAMA_NOKKEL`, tjenestenøkkel fra Skjoldlab), så Skjoldlab får modellen først. Rett mot Ollama: `http://192.168.1.20:11434` (flere skilles med komma), og Ollama må lytte på nettet: `OLLAMA_HOST=0.0.0.0`. Første konto blir administrator |
| 15a | `skjold-docker-proxy` | Ingenting. Nettverket er `none` – ikke endre |
| 15 | `skjold-oppdaterer` | Ingenting påkrevd. Se [Oppdatere fra appen](#oppdatere-fra-appen-skjold-oppdaterer) |
| 16 | `skjold-backup` | **Arkiv** (en share på en annen disk, f.eks. `/mnt/user/backup/arkiv`). Se [Skjold Backup hjemme](#skjold-backup-hjemme). Nettverket er `host` – ikke endre |

Alle unntatt `lyrion`, `skjold-finner` og `skjold-backup` (vertens nettverk), databasene (`skjold-db`) og Docker-proxyene (`none`) ligger på
nettverket `skjold`, så de finner hverandre på navn (`skjold-musikk`, `skjold-oppdaterer` …). Skjold Notat og
Skjold Bilder har databasen inne i containeren og trenger ikke `skjold-db`.

## 4. Koble alt til Skjold Cloud (automatisk)

Lag **én** nøkkel på [hjem.skjold-lab.com/cloud](https://hjem.skjold-lab.com/cloud) → **Koble servere automatisk** →
**Lag nøkkel**. Lim den inn i feltet **Skjold Cloud-nøkkel** i `skjold-musikk`, `skjold-media`, `skjold-stack`,
`skjold-skriv`, `skjold-notat`, `skjold-bilder`, `skjold-drive` og `skjold-glimt`, og trykk **Apply**. Da kobler de seg til selv, med innlogging med
Skjold og egen Skjold-adresse. Mer på [Skjold Cloud-siden](../../docs/produkter/cloud.md#koble-alt-automatisk).

## 5. Koble det sammen

1. **Skjold Musikk** (`http://<unraid>:4747`): logg inn som `admin`. **Innstillinger → Avspillingsenheter** → Lyrion:
   `http://<unraid>:9000`. Navidrome er lagt til av seg selv.
2. **Skjold Media** (`:7979`): velg **Sett opp med Skjold** og skriv koden på hjem.skjold-lab.com/koble – innlogging med
   Skjold og fjerntilgang fylles inn av seg selv.
3. **Skjold Skriv** (`:8080`), **Skjold Notat** (`:8081`) og **Skjold Drive** (`:8484`): lag administratoren. I Drive:
   **Innstillinger → App-passord** for WebDAV (Finder, Utforsker, Filer-appen) på `http://<unraid>:8484/dav/`.
4. **Skjold Glimt** (`:8686`): lag administratoren. **Innstillinger → Ollama** viser om Glimt når Ollama, og der
   velger du standardmodellen.
5. **Skjold Cloud** (hjem.skjold-lab.com/cloud): legg inn tjenestene (eller koble dem med kode), så ser du alt samlet.
6. Skjold-enhetene i huset finner Lyrion selv.

## 6. Backup: lokalt og til hytta

Alt unntatt filmene og seriene tas backup av: databasene, innstillingene, dokumentene, musikken, bildene og Drive-filene.

1. Installer **User Scripts** fra **Apps**.
2. **Settings → User Scripts → Add New Script** → navn `skjold-nattkopi` → lim inn innholdet i
   [`skjold-nattkopi.sh`](skjold-nattkopi.sh) (Skjold Nattkopi, het `skjold-backup` før). Sett `LOKAL` øverst til en mappe på en annen disk (eller `""` for ingen lokal
   kopi), `MUSIKK` til musikk-sharen og `DRIVE` til Drive-sharen → **Schedule: Custom** `15 3 * * *` (hver natt 03:15).
   Skriptet lager konsistente databasekopier i `appdata/skjold/hytte/`, `appdata/skjold-drive/hytte/`, `appdata/skjold-glimt/hytte/` og
   `appdata/skjold-dokumenter/hytte/`, og speiler appdata, musikken og Drive-filene til `LOKAL`.
   Har du allerede et User Script som heter `skjold-backup`, virker det fortsatt (det kjører `skjold-nattkopi.sh`),
   men bytt det gjerne ut.
3. Installer **Tailscale** fra Apps. I Skjold Backup på hytta: én jobb hver for `/mnt/user/appdata/skjold`,
   `/mnt/user/appdata/skjold-dokumenter`, `/mnt/user/appdata/skjold-bilder`, `/mnt/user/appdata/skjold-drive`, `/mnt/user/appdata/skjold-glimt`,
   musikk-sharen, bilde-sharen og Drive-sharen (daglig, etter 03:15). Drive-filene er vanlige filer, så de kan
   gjenopprettes uten Drive. `.skjold/` i Drive-sharen holder eldre versjoner og papirkurven.

Mer om hva som tas med og hvordan du gjenoppretter: [Backup](../../docs/produkter/backup.md).

## Skjold Backup hjemme

Skjold Backup (tidligere Hytte Backup) kan også kjøre her hjemme, som en container, og ta versjonerte backuper av mappene på Unraid til en annen
disk. Den leser rett fra disken (ingen SSH), lagrer dedupliserte og zstd-komprimerte blokker, og lar deg bla i hvert
snapshot og hente ut filer i nettleseren. Skjold Backup på hytta henter fortsatt over Tailscale i tillegg.

1. **Lag en share for arkivet** på en annen disk enn det du tar backup av: **Shares → Add Share** → navn `backup` →
   *Included disk(s)*: én disk (f.eks. `disk3`) → *Primary storage*: `Array` (ikke cache).
2. **Docker → Add Container → Template → `skjold-backup`** og fyll inn:

   | Felt | Verdi | |
   |---|---|---|
   | **Port** | `8090` | Nettverket er `host`, så porten må være ledig på Unraid |
   | **Data** | `/mnt/user/appdata/skjold-backup` | Innstillingene, jobbene og SSH-nøkkelen |
   | **Arkiv** | `/mnt/user/backup/arkiv` | Hvor backupene lagres |
   | **Kilde** | `/mnt/user` → `/kilde`, skrivebeskyttet | Det Skjold Backup kan ta backup av. Vises som **Denne serveren** |
   | **Tailscale** (*Show more settings*) | `/var/run/tailscale` | Valgfri: tailnet-oversikt og ping fra Tailscale-pluginen |
   | **Skjold Cloud-nøkkel** | `skk_…` | Valgfri: Skjold-adressen `https://backup.skjold-lab.com` og «Logg inn med Skjold». Samme nøkkel som i de andre Skjold-containerne |

3. **Apply**, og åpne WebUI (`http://192.168.1.20:8090`). Med Skjold Cloud-nøkkel: **Logg inn med Skjold** (passord er
   valgfritt). Uten: velg et passord.
4. **Oppsettsveiviseren** tar deg gjennom navn, Skjold Cloud, Tailscale, maskiner og de første jobbene (forslag ut fra
   `/kilde`: `appdata/skjold*`, musikk, bilder og Drive). Du kan også lage jobber selv: **Ny jobb** → **Denne serveren** →
   bla til mappa → **Velg**.
   Anbefalte jobber står i [Backup → Anbefalt oppsett](../../docs/produkter/backup.md#anbefalt-oppsett).

**Godt å vite:**

- **Hvorfor host-nettverk?** Tailscale kjører som plugin på verten. Med host-nettverk når Skjold Backup de andre maskinene på
  tailnetet gjennom den, uten egen Tailscale i containeren.
- **Hvorfor root?** Skjold Backup må kunne lese alle filene, uansett eier. Kilden er montert skrivebeskyttet, så originalene
  kan ikke endres.
- **Gjenopprette:** kilden er skrivebeskyttet, så Skjold Backup legger filene i `Arkiv/gjenopprettet/<jobb>/`. Flytt dem på
  plass over SMB eller i terminalen. Gjenopprettede filer eies av root: `chown -R nobody:users <mappe>` gjør dem
  vanlige igjen.
- **Andre maskiner:** kopier SSH-nøkkelen fra **Innstillinger → SSH-nøkkel** til `~/.ssh/authorized_keys` på maskinen.
- **Varsler:** containeren har ikke Unraid sitt varslingsskript. Vil du ha varsler i Unraid: legg SSH-nøkkelen i
  `/root/.ssh/authorized_keys` på Unraid (gjør det varig via `/boot/config/ssh/root/authorized_keys`), legg til Unraid
  som **Annen vert** (`192.168.1.20`), og velg den under **Send varsler via Unraid på**. Ellers havner varslene i loggen.
- **Oppdatere:** Docker-fanen → **Check for Updates**. Knappen inne i Skjold Backup er av i Docker.
- **Installerte du `hytte-backup`?** Den malen og imaget `skjold/hytte` oppdateres ikke lenger. Bytt *Repository* til
  `ghcr.io/sebastiankristo/skjold/backup:latest` i containeren (eller legg den inn på nytt fra `skjold-backup`-malen
  med de samme mappene for Data og Arkiv). Innstillingene og arkivet blir med.

## Reserve på hytta

Proxmox-serveren på hytta kan ta over Drive, Skriv, Notat, Bilder, Stack og Skjold Musikk hvis Unraid går ned. Hjemme trengs:

1. **SSH fra Skjold Backup på hytta til Unraid, bare lesing:** Skjold Backup på hytta → Innstillinger → Sikkerhet →
   **Kopier til Unraid**, og lim linjen inn under **Users → root → SSH authorized keys** (i stedet for den gamle
   nøkkelen). Linjen er låst til hyttas Tailscale-adresse, og hytta kan bare lese: mappene, og databasekopier fra
   `skjold-*`-containerne. Den kan ikke stoppe containere, skrive eller slette. Se [backup/SIKKERHET.md](../../backup/SIKKERHET.md).
2. **Vakten i Drive, Bilder og Stack** (anbefalt): i hver container, *Show more settings* → **Reserve: vakt**
   `http://<hytta-ts-ip>:8091` og **Reserve: nøkkel** (Skjold Backup på hytta → Reserve → Kopier nøkkel). Da venter
   tjenesten ved oppstart mens hytta leder, i stedet for å starte tunnelen sin. Svarer ikke hytta, starter den etter 2 min.
3. **Skjold Musikk i klyngen:** `skjold-musikk` → **Klynge-port** `4748`, **Klynge: dette stedet** `hjem`,
   **Klynge: alle stedene** og **Klynge: nøkkel** (se [Skjold Musikk i docs/reserve.md](../../docs/reserve.md#skjold-musikk)).
   Uten dette har Musikk ingen reserve, og hytta kan ikke ta over.
4. **Autostart kan stå på.** Leder hytta når Unraid starter igjen, venter Drive, Bilder og Stack på vakten. Hytta
   stopper ingenting hjemme (den har bare lesetilgang).
5. **Gi tilbake:** trykk **Gi tilbake** på hytta. Den viser en kommando med en engangskode
   (`install/backup/skjold-hent-tilbake.sh`). Kjør den i terminalen på Unraid: den tar vare på det gamle først
   (ZFS-snapshot og `/mnt/user/appdata/skjold-reserve-sikring/<tid>`), henter endringene fra hytta og starter
   tjenestene.

Malene har standardmappene (`appdata/skjold-drive`, `drive`, `bilder/skjold` …). Har du andre mapper, endre dem under
Reserve → tjenesten → **Endre** på hytta. Mer: [Reserve på hytta](../../docs/reserve.md).

## VPN-utgang for Direkte-TV (skjold-vpn)

**Anbefalt: ingen ekstra container.** Skjold Media kjører Proton VPN selv. Last ned WireGuard-filen hos Proton
(account.proton.me › **Nedlastinger** › **WireGuard-konfigurasjon** › en server i **Danmark**), og lim den inn i
Skjold Media: **Innstillinger › Server › Direkte-TV › Utganger: Skjold-noder og VPN › Legg til utgang › Proton VPN /
WireGuard (innebygd)**. Trykk **Test forbindelse**. Nøkkelen lagres i Skjold Medias database (i appdata), aldri i malen
eller i repoet, og `skjold-media` trenger ingen ekstra rettigheter.

**Alternativ: malen `skjold-vpn`** gir Skjold Media en VPN-utgang med Proton VPN i en egen container (Gluetun med
WireGuard og en HTTP-proxy på port 8888). Bare kanalene du velger i Skjold Media, går gjennom den (f.eks. DR og de
regionale danske kanalene). Resten av serveren, også NRK, går rett ut.

1. Hent nøkkelen hos Proton: account.proton.me › **Nedlastinger** › **WireGuard-konfigurasjon** › velg en server i
   **Danmark** › kopier `PrivateKey`. Danmark krever trolig et betalt Proton-abonnement.
2. **Docker → Add Container → Template → `skjold-vpn`**. Lim nøkkelen inn i **WireGuard-nøkkel**. Feltet er maskert, og
   nøkkelen lagres bare i malen på flash-disken (aldri i repoet).
3. **Network Type** er `skjold` (samme som `skjold-media`). Ikke legg til en port: bare containerne på `skjold` skal nå
   proxyen. **Apply**, og sjekk loggen.
4. I Skjold Media: **Innstillinger › Server › Direkte-TV › Utganger: Skjold-noder og VPN › Legg til utgang › VPN via egen
   proxy (Gluetun o.l.)** med adressen `http://skjold-vpn:8888`, og trykk **Test forbindelse**.

Uansett vei: DR tilbyr kanalene til seere i Danmark, og bruk via VPN bryter DRs vilkår. DR kan sperre kjente
VPN-adresser, også Protons. Danmark krever trolig et betalt Proton-abonnement. Mer i
[Direkte-TV › VPN-utgang med Proton VPN](../../media/docs/DIREKTE-TV.md#vpn-utgang-med-proton-vpn).

## Oppdatere fra appen (Skjold Oppdaterer)

Med **Skjold Oppdaterer** kan du oppdatere Skjold Musikk inne i web-appen: **Innstillinger → Oppdateringer og
endringslogg → Oppdater nå**. Appen viser versjonen, om en ny finnes, fremdriften og loggen, og kobler til igjen av seg
selv når serveren har startet på nytt.

1. **Docker → Add Container → Template → `skjold-docker-proxy`** → **Apply**. Den har ikke nettverk, og lager en
   socket i `/var/run/skjold-docker-proxy` som bare slipper gjennom kallene oppdatereren trenger.
2. **Docker → Add Container → Template → `skjold-oppdaterer`** (hent malene i steg 2 hvis de mangler).
3. Sjekk at **Network Type** er `skjold`, og at **Docker-proxy** er `/var/run/skjold-docker-proxy`. Ikke legg til en port.
4. **Apply**. Loggen skal vise `Skjold Oppdaterer lytter på port 8099`. I Docker-fanen: dra `skjold-docker-proxy` over
   `skjold-oppdaterer`, så den starter først.
4. Åpne Skjold Musikk → **Innstillinger → Oppdateringer og endringslogg**. Der står nå versjonen og
   **Se etter oppdateringer** / **Oppdater nå**.

Slik er den trygg: ingen app har Docker-socketen. Oppdatereren snakker med en proxy som avviser alt annet enn det den
trenger (ingen `exec`, ingen volumer, og nye containere kan bare få mapper under `/mnt`). Den rører bare images fra
`ghcr.io/sebastiankristo/skjold/`, aldri seg selv, og hver container får bare oppdatere **seg selv** (den kjennes igjen
på IP-adressen på `skjold`). Mer i [`../oppdaterer/README.md`](../oppdaterer/README.md#sikkerhet).

- **Musikk sier «Installer Skjold Oppdaterer i Unraid»:** oppdatereren kjører ikke, eller ligger ikke på nettverket
  `skjold`. Begge containerne må være på `skjold`.
- **«Vet ikke hvilken container du er»:** Skjold Musikk er ikke på nettverket `skjold` (f.eks. `bridge`). Bytt
  **Network Type** til `skjold`.
- **Oppdateringen feilet og ble rullet tilbake:** den gamle versjonen kjører igjen. Se loggen i appen eller loggen til
  `skjold-oppdaterer`.
- Oppdatereren selv oppdateres fra Docker-fanen (den oppdaterer aldri seg selv).

## Oppdatere og feilsøke

- **Oppdatere:** Docker-fanen → **Check for Updates** → **apply update** per container. Skjold Musikk kan også
  oppdateres inne i appen med [Skjold Oppdaterer](#oppdatere-fra-appen-skjold-oppdaterer).
- **Logg:** trykk ikonet → **Logs**.
- **«network skjold not found»:** kjør `docker network create skjold` igjen, og sjekk *Preserve user defined networks* (steg 1).
- **Skjold Musikk-imaget lastes ikke ned (`unauthorized` eller `denied`):** du har en gammel mal med
  `ghcr.io/sebastiankristo/skjold-musikk`. Hent malen på nytt (steg 2), eller bytt **Repository** til
  `ghcr.io/sebastiankristo/skjold/musikk:latest`.
- **`ENOTFOUND` eller rare vertsnavn i loggen til Skjold Bilder:** passordet i database-adressen har
  `/`, `+` eller `=` (fra `openssl rand -base64`). Kod dem i adressen (`/` → `%2F`, `+` → `%2B`, `=` → `%3D`), eller lag
  passordene med `openssl rand -hex 32`, som bare gir bokstaver og tall.
- **`EACCES` i loggen til Skjold Bilder:** containeren kjører som uid 1000 og må kunne skrive i bildemappa:
  `chown -R 1000:100 /mnt/user/bilder/skjold`.
- **Skjold Notat starter ikke:** se loggen til `skjold-notat`. Linjene med `[notat]` sier hva som feilet (databasen,
  skjemaet eller en av tjenestene). «databasen … er fra Postgres 17» betyr at datamappa ikke er fra `pgvector:pg16`.

## Fra navidrome til Navidrome inni Skjold Musikk

Navidrome er nå bygget inn i `skjold-musikk`, så den egne `navidrome`-containeren trengs ikke. Dataene (brukere,
spillelister, favoritter, avspillinger) blir med. Ingenting slettes.

1. **Docker**-fanen: stopp `navidrome`, og noter stiene den har (**Edit**): *Appdata* (f.eks.
   `/mnt/user/appdata/skjold/navidrome`) og *Musikk*. Slett så containeren (**Remove**; huk **av** «also remove
   image» om du vil). Mappene på disken blir liggende.
2. `skjold-musikk` → **Edit**: legg til to stier og én port (eller hent malen på nytt og fyll inn passordene igjen):
   - **Musikk**: container-sti `/music`, vertssti = *Musikk* fra steg 1, **Access Mode: Read Only**
   - **Navidrome-data**: container-sti `/navidrome`, vertssti = *Appdata* fra steg 1
   - **Navidrome-port** 4533 → 4533 (trengs bare hvis Skjold-enhetene eller Subsonic-apper bruker Navidrome direkte)
   - **Extra Parameters**: `--pids-limit 1536 --memory 3g` i stedet for `--pids-limit 1024 --memory 2g`
3. **Apply**. Loggen viser `starter Navidrome`. Adressen `http://navidrome:4533` som Skjold Musikk har lagret, virker
   fortsatt (den peker nå inn i containeren), så du trenger ikke endre noe i appen.

Finnes `navidrome`-containeren fortsatt, bruker Skjold Musikk den som før og starter ikke sin egen (aldri to på
de samme dataene). Vil du heller beholde en egen Navidrome, sett **Navidrome-adresse** til den.


Malene i repoet er herdet. Containere du har lagt inn før, endrer du i Docker-fanen (**Edit** → endre → **Apply**),
så du beholder passord og mapper. Ta én container om gangen, og sjekk at den starter og virker før du tar neste.

1. **Lag databasenettverket:** `docker network create --internal skjold-db` i terminalen.
2. **Databasene:** Skjold Notat og Skjold Bilder har databasen inne i containeren. Har du `skjold-bilder-db` fra før, se
   [Gå over til én container](../../docs/produkter/bilder.md#gå-over-til-én-container).
3. **Nattkopien:** hent den nye versjonen av [`skjold-nattkopi.sh`](skjold-nattkopi.sh) inn i User Scripts.
4. **Extra Parameters** (Advanced View): kopier linja fra malen i repoet for hver container
   (`install/unraid/<navn>.xml`, `<ExtraParams>`). Typisk:
   `--restart unless-stopped --security-opt no-new-privileges=true --cap-drop ALL --cap-add CHOWN --cap-add DAC_OVERRIDE --cap-add FOWNER --cap-add SETGID --cap-add SETUID --pids-limit 1024 --memory 2g`
5. **Skjold Stack:** legg inn `skjold-docker-les` (ny mal). I `skjold-stack`: fjern stien `/var/run/docker.sock`,
   legg til stien `/var/run/skjold-docker-les` → `/proxy` og variabelen `DOCKER_SOCK` = `/proxy/docker.sock`.
6. **Skjold Oppdaterer:** legg inn `skjold-docker-proxy` (ny mal). I `skjold-oppdaterer`: fjern `/var/run/docker.sock`,
   legg til stien `/var/run/skjold-docker-proxy` → `/proxy` og variabelen `DOCKER_SOCKET` = `/proxy/docker.sock`.
7. **Filmer, musikk og bilder** som bare leses: sjekk at stien står med **Access Mode: Read Only** (Skjold Media,
   Musikk-mappa i Skjold Musikk, Lyrion, Immich-mappene i Skjold Bilder).
8. Kjør sjekken: `bash /mnt/user/appdata/skjold/sjekk-sikkerhet.sh` (hent den med
   `curl -fsSLo /mnt/user/appdata/skjold/sjekk-sikkerhet.sh https://raw.githubusercontent.com/SebastianKristo/skjold/main/install/sjekk-sikkerhet.sh`).
   Den leser bare, og viser hva som gjenstår.

**Starter ikke en container etter endringen?** Se loggen. Typisk er en grense for lav (`--memory`, `--pids-limit`):
øk den. Står det `operation not permitted`, fjern `--cap-drop …`-delen for den containeren. Det du endret, rulles
tilbake ved å sette feltet tilbake og trykke **Apply**.

## Med Docker Compose i stedet

Foretrekker du stacker: installer **Docker Compose Manager** fra Apps, og bruk
[`../compose/docker-compose.yml`](../compose/docker-compose.yml) med [`skjold.env`](skjold.env) og
[`../compose/docker-compose.dokumenter.yml`](../compose/docker-compose.dokumenter.yml) med [`dokumenter.env`](dokumenter.env).

## Riktige ikoner i Unraid

Unraid husker ikonet fra da en container ble lagt inn. Har en container feil eller gammel logo, kjør dette i Unraid-terminalen og ta så «Force update» på containerne som ble endret:

```bash
bash <(curl -fsSL https://raw.githubusercontent.com/SebastianKristo/skjold/main/install/unraid/riktige-ikoner.sh)
```

Skriptet skriver riktig ikonadresse i malene under `/boot/config/plugins/dockerMan/templates-user/` (med en kopi av den gamle malen) og tømmer ikonmellomlageret for Skjold-containerne.

**Om malene:** Unraid gjør `Default="a|b|c"` om til en nedtrekksliste og velger første bit. Regler med `|` (f.eks.
`SP_ALLOW_GET` i `skjold-docker-les` og `skjold-docker-proxy`) skal derfor ha `Default=""` og stå bare som verdi.

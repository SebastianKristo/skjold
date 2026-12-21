<p align="center">
  <img src="docs/images/banner.svg" alt="Skjold Musikk" width="100%">
</p>

<p align="center">
  <b>Én app for hele musikksamlingen din: Navidrome, Jellyfin, Plex, YouTube Music, podkaster, lydbøker og e-bøker.</b><br>
  Selvhostet, privat og med reserve-servere på hytta. Del av <b>Skjold Lab</b>.
</p>

<p align="center">
  <img alt="iOS" src="https://img.shields.io/badge/iPhone%20·%20iPad-000?logo=apple&logoColor=white">
  <img alt="watchOS" src="https://img.shields.io/badge/Apple%20Watch-000?logo=apple&logoColor=white">
  <img alt="Web" src="https://img.shields.io/badge/Mac%20·%20web-1f1a2b?logo=googlechrome&logoColor=white">
  <img alt="Android" src="https://img.shields.io/badge/Android-1f1a2b?logo=android&logoColor=white">
  <img alt="Docker" src="https://img.shields.io/badge/server-Docker-2496ED?logo=docker&logoColor=white">
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white">
  <img alt="Expo" src="https://img.shields.io/badge/Expo%20SDK%2058-000020?logo=expo&logoColor=white">
</p>

<p align="center">
  <a href="#-skjermbilder">Skjermbilder</a> ·
  <a href="#-funksjoner">Funksjoner</a> ·
  <a href="#-slik-henger-det-sammen">Arkitektur</a> ·
  <a href="#-kom-i-gang">Kom i gang</a> ·
  <a href="#-reserve-servere">Reserve-servere</a> ·
  <a href="#-dokumentasjon">Dokumentasjon</a>
</p>

---

## 📱 Skjermbilder

### iPhone

<p align="center">
  <img src="docs/images/iphone-hjem.png" width="19%" alt="Hjem">
  <img src="docs/images/iphone-spiller.png" width="19%" alt="Spilles nå">
  <img src="docs/images/iphone-artist.png" width="19%" alt="Artist">
  <img src="docs/images/iphone-spilleliste.png" width="19%" alt="Spilleliste">
  <img src="docs/images/iphone-podkaster.png" width="19%" alt="Podkaster">
</p>
<p align="center"><sub>Hjem · Spilles nå · Artist · Spilleliste · Podkaster</sub></p>

### iPad

<table>
  <tr>
    <td width="50%"><img src="docs/images/ipad-hjem.png" alt="iPad hjem"></td>
    <td width="50%"><img src="docs/images/ipad-album.png" alt="iPad album"></td>
  </tr>
  <tr>
    <td align="center"><sub><b>Hjem</b> – fanene ligger øverst, som i Apples egne apper</sub></td>
    <td align="center"><sub><b>Album</b> – fargene hentes fra omslaget</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/images/ipad-artist.png" alt="iPad artist"></td>
    <td width="50%"><img src="docs/images/ipad-podkaster.png" alt="iPad podkaster"></td>
  </tr>
  <tr>
    <td align="center"><sub><b>Artist</b> – stort bilde, populære sanger og alle utgivelser</sub></td>
    <td align="center"><sub><b>Podkaster</b> – NRK, Podme og vanlige RSS-podkaster</sub></td>
  </tr>
</table>

### Mac og nettleser

<p align="center">
  <img src="docs/images/mac-hjem.png" width="100%" alt="Mac hjem">
</p>

<table>
  <tr>
    <td width="50%"><img src="docs/images/mac-album.png" alt="Mac album"></td>
    <td width="50%"><img src="docs/images/mac-recap.png" alt="Recap"></td>
  </tr>
  <tr>
    <td align="center"><sub><b>Bibliotek og album</b> med sidemeny og spillerlinje</sub></td>
    <td align="center"><sub><b>Recap</b> – året ditt i musikk</sub></td>
  </tr>
</table>

---

## ✨ Funksjoner

### Innstillinger på web

På brede skjermer tar innstillingsmenyen plassen til biblioteket mens du er på siden.
Søk etter en kategori, en funksjon eller navnet på en mediekilde. Trykk Enter når
du har ett treff. Under **Mediekilder** kan administratorer velge **Beste kvalitet**
eller **Kildeprioritet** når en låt finnes flere steder. Valget lagres med én gang.

<table>
  <tr>
    <td width="50%" valign="top">

### 🎧 Én samlet samling
Søk, album, artister, spillelister og favoritter fra **Navidrome**, **Jellyfin** og **Plex** på ett sted. Like sanger slås sammen, og den beste versjonen spilles (FLAC foran MP3), ellers den fra kilden med høyest prioritet.

### ▶️ YouTube Music uten venting
Sanger du ikke har, spilles rett fra YouTube Music. Serveren varmer opp de neste sangene i køen, så avspillingen starter med en gang. Velg enkeltsanger eller hele album og hent dem til biblioteket med **Yubal**. Spillelister kan synkes hver natt.

### 🔀 Sangradio og autospill
«Start radio» fra en sang, og autospill når køen er tom, fungerer som radio i Spotify og YouTube Music: mest sanger du ikke har hørt, i samme stemning som sangen. Kandidatene kommer fra lignende sanger i kilden, samme artist og sjanger, og lignende artister (fra Navidrome og YouTube Music) som finnes i biblioteket ditt. Av det du har hørt før, er bare det som passer sangen med. Sanger du har hørt mye den siste måneden, trekkes ned og venter lenger før de kommer igjen, og samme artist går ikke igjen for ofte. Under **Innstillinger → Appen** velger du **Radio: Kjent / Balansert / Utforsk** (Balansert er standard).

Med YouTube Music slått på kommer det også nye sanger du ikke har selv: populære sanger fra artisten og fra lignende artister, spilt rett fra YouTube Music (yt-dlp). Har du sangen selv, brukes din versjon. **Kjent** gir ingen, **Balansert** noen (omtrent hver sjette), **Utforsk** flere (omtrent hver tredje). Har du lite som passer i biblioteket, eller startet du radioen fra en YouTube-sang, fyller YouTube Music på. Appen gjør klar strømmen til de neste sangene, så de starter raskt, og hopper over en sang som ikke kan spilles. I rommene (Lyrion) spilles YouTube-sangene som mp3 fra Musikk-serveren (ffmpeg gjør om lyden underveis).

### 🎙️ Podkaster
NRK-podkaster, **Podme** (med innlogging) og vanlige RSS-feeder, også videopodkaster. Under **Innstillinger → Podme → Del Podme-tilgang** kan administratorer gi og trekke tilbake lyttetilgang per bruker. De som får tilgang, søker selv etter podkaster og har egne følgerlister og egen fremdrift i Musikk. Delingen nullstilles ved kontobytte eller frakobling. Filer som allerede er lastet ned, blir liggende på enheten. For administratorer synkes lyttehistorikken begge veier med Podme. Plassen og «hørt» sendes til Podme, og det du har hørt i Podme-appen vises her (det nyeste vinner). **Hopp over reklame**: serveren finner lydbiter som går igjen i flere episoder (innlagt reklame, jingler), og du kan markere resten selv – hele familien får det med seg.

**Lagre i mediemappen:** med `KLANG_PODKAST_DIR` (f.eks. `/media/podkaster`) kan admin lagre episoder på serveren i originalformatet (MP3, M4A eller MP4, ingen omkoding) som `<Podkast>/<åååå-mm-dd> - <Tittel>.<ext>`, med `cover.jpg` per podkast. Da finner Plex, Jellyfin og Lyrion dem også. Per podkast kan du velge «lagre de N nyeste» og rydde bort eldre (etter antall eller dager). Uten variabelen er lagring på serveren av, og appen sier fra.

### 📻 Radio
Under Podkaster-fanen (**Podkaster | Radio**): søk i den åpne katalogen [Radio Browser](https://www.radio-browser.info), norske kanaler, sjangre og egne strømmer. Fire favoritter ligger også på knapp 1–4 på Skjold Røst. Spilleren viser hva som spilles nå (fra strømmen), og du kan spille kanalen i et hvilket som helst rom via Lyrion.

**Opptak (bare til privat bruk):** med `KLANG_OPPTAK_DIR` (f.eks. `/media/musikk/Radioopptak`) kan admin ta opp sanger fra en kanal, nå eller hver dag til faste tider. Strømmen deles opp når kanalen bytter tittel (ICY-metadata), og hver sang lagres i formatet kanalen sender (MP3 eller AAC, ingen omkoding) som `<Kategori>/<Artist>/<Artist> - <Tittel>.<ext>`. Kategori er «Artist» (bare artistmappe), kanalens sjanger eller en egen. Reklame, nyheter, jingler og biter under ett minutt hoppes over, og sanger du har fra før lagres ikke på nytt. MP3 får ID3-tagger; AAC lagres uten. Etterpå ber serveren Navidrome skanne biblioteket.

### 🌦️ Akkurat nå og lyttekartet
**Akkurat nå** på Hjem: lister etter vær og tid på døgnet, som «Regnværsmorgen», «Solskinn ettermiddag», «Rolig kveld» og «Fredagskveld», med forklaring («Regn og 6° – rolige sanger»). Sangene velges fra det du liker, etter sjanger og tempo (BPM når kilden har det), og listene lages på nytt hver time. De spilles som andre lister, også i rommene. Været kommer fra [MET Norway](https://api.met.no) for posisjonen admin setter under Innstillinger → Lyttekart og vær (eller `KLANG_VAER_POSISJON`). Bare posisjonen sendes, avrundet til ~1 km. Uten posisjon følger listene bare klokka.

**Hva du hørte hvor** (lyttekartet): av til du slår det på. Da lagres rommet sangen spilte i (Skjold-enheten/Lyrion-spilleren) og en kode for wifi-nettverket telefonen var på – aldri GPS, adressen eller wifi-navnet. Du lager stedene selv («Hytta», «Hjemme») og velger rom og nettverk; det du hørte der før, kommer med. Viser timer, toppartister og toppsanger per sted, og de største stedene i Recap. Bare du ser det, og alt kan slettes.

### 📚 Lydbøker og e-bøker
Lydbøker og e-bøker fra mapper på serveren, og valgfritt fra **Audiobookshelf**. Kapitler, hastighet 0,75–3×, sovetimer til slutten av kapitlet, nedlasting og avspilling på Skjold-høyttalerne. EPUB-leser med sider, skriftstørrelse og lys, sepia eller mørkt tema. Plassen følger deg mellom enhetene. Se [docs/boker.md](docs/boker.md).

### 📊 Recap
Et år med lytting, i samme stil som Spotify Wrapped: minutter per kilde, toppartister og -sanger, årets sang og et delekort. Avspillinger scrobbles også tilbake til Navidrome, Jellyfin og Plex.

</td>
    <td width="50%" valign="top">

### 📲 Laget for hver skjerm
Fanelinje på iPhone, fanene øverst på iPad, sidemeny og pill-navigasjon på Mac og web. Spilleren glir ned i mini-spilleren med en myk animasjon. **Widgets** for hjem- og låseskjerm, og en egen **Apple Watch**-app.

### Lyttermerker

Velg Bibliotek → Lyttermerker og bla mellom måneder. Merkene beregnes fra din egen månedlige Recap. De følger historikken på kontoen. Artistmerket går til artisten med lengst lyttetid ved minst fem avspillinger. Sangmerket krever tre avspillinger. Lyttetid har trinn ved 1, 10 og 100 timer.

### 🔊 Skjold Cast og AirPlay

Bruk plussknappen i Skjold-fanen for å sette opp en enhet. Test venstre og høyre høyttaler hver for seg med lavt volum. På enhetssiden kan du justere de fem frekvensbåndene under Lyd og kilder.

Under **Andre høyttalere** vises Lyrion og UPnP/DLNA. Velg en spiller for å sende musikken dit. Mobilappen søker også på lokalnettet. Nettleseren viser spillere fra serveren. I Cast kan du lukke med krysset, trykke utenfor eller dra ned fra sangen. Avspillingen fortsetter. Bruk **Koble fra** for å avslutte castingen.
Spill av på høyttalere i huset, på AirPlay-enheter eller på telefonen. Kø, tilfeldig rekkefølge, gjenta, sangtekster, sortering av spillelister og nedlasting for bruk uten nett.

**Utgangene finnes selv.** Skjold-enhetene og Squeezebox-spillerne spiller via Lyrion (LMS).
- **Serveren** finner Lyrion når adressen ikke er satt (Innstillinger → Skjold-enheter og Lyrion). Den prøver samtidig, med kort
  tidsavbrudd: containernavnene i stacken (`lyrion`, `skjold-lyrion`, `lms`), `host.docker.internal`, standard-gatewayen og
  `127.0.0.1`, alle på port 9000, og Lyrions egen UDP-oppdagelse (port 3483). Svaret bekreftes med `serverstatus`, og det som
  blir funnet, huskes i 10 minutter og vises som «Funnet automatisk: http://…». Adressen du skriver inn, overstyrer.
- **UDP-kringkasting virker ikke i Docker med bridge-nettverk.** Lyrion i samme stack (`network_mode: host`) nås likevel via
  gatewayen. Ellers: kjør Skjold Musikk med `network_mode: host`, eller skriv inn adressen (f.eks. `http://192.168.1.20:9000`).
- **Skjold-enhetene** blant Lyrion-spillerne finnes ved å spørre `http://<ip>:8765/api/status` på hver spiller (ingen skanning av
  nettet). De får navn, produkt og rom, i tillegg til de du har skrevet inn under «En Skjold-enhet».
- **Appen for iPhone, iPad og Android** leter også på nettet *telefonen* er på, som Cast og Spotify Connect (`modules/klang-lan`):
  Bonjour/mDNS etter Skjold-enhetene (`_kipultamp._tcp`) og Lyrion (`_slimhttp._tcp`), og på Android også Lyrions UDP-oppdagelse.
  Det den finner, står under «På dette nettet». Serverens liste står under «Hjemme». Appen styrer Lyrion der direkte og henter
  lyden fra Musikk-serveren med et lydtoken (`POST /api/outputs/lydadresser`). Nettleseren kan ikke lete lokalt og viser det
  serveren finner.
- **Mac-appen** (`musikk/desktop`) leter på nettet *Mac-en* er på for web-appen: mDNS, Lyrions UDP-oppdagelse og SSDP etter
  DLNA-spillere (`src-tauri/src/lan.rs`, `window.__skjoldMac.lan`). DLNA-spillerne den finner, styrer appen selv
  (`app/src/cast/dlnaLan.ts`, id `landlna:<adresse>`); serveren velger formatet (`lydadresser` med `dlna: {sink}`).
  Ser serveren den samme spilleren hjemme (samme UDN), står den bare under «Hjemme».
- **DLNA-spillere** (TV-er, forsterkere, høyttalere med DLNA/UPnP) er utganger som de andre, med eget ikon og navnet fra
  spilleren. Serveren holder køen, sender sangene med DIDL-Lite (tittel, artist, album, omslag) i et format spilleren tar
  (originalen, ellers WAV med kjent lengde så spoling virker), og går videre til neste sang (uten pause når spilleren kan
  `SetNextAVTransportURI`). Spill, pause, spol og volum (hjulet og to fingre) virker som for de andre.
- **Flere Lyrion-servere** legges til av seg selv. Spillerne grupperes per server i velgeren.
- **I Docker med vanlig nettverk** når ikke SSDP og Lyrions UDP-søk ut. Installer den lille hjelpecontaineren
  **Skjold-finner** (malen `skjold-finner`, host-nettverk, ingen rettigheter), så finnes spillerne av seg selv. Musikk kobler
  seg til den med en nøkkel den lager selv. I tillegg spør Musikk Skjold-enhetene, og gjør et forsiktig TCP-søk i
  hjemmenettet ved oppstart og på «Søk på nytt». Du kan også legge til en DLNA-spiller for hånd (adressen til
  description-XML). Velgeren viser hvor hver spiller ble funnet. Alt i [docs/finner.md](docs/finner.md).

### 🔐 Trygg innlogging
Flere brukere med egne favoritter og egen Recap. **Passkeys**, **tofaktor** (TOTP) og **QR-innlogging**: skann koden med appen for å logge inn på en ny enhet, også i Hytte Backup.

### 🛡️ Reserve-servere
Hele tjenesten kjører på flere steder samtidig. Går hjemmeserveren ned, tar hytta over etter 45 sekunder, med samme brukere, spillelister og innstillinger. Se [Reserve-servere](#-reserve-servere).

</td>
  </tr>
</table>

---

## 🧭 Slik henger det sammen

```mermaid
flowchart LR
    subgraph Klienter
        A["iPhone · iPad · Watch"]
        B["Mac · nettleser"]
    end
    CF(["Cloudflare Tunnel<br/>musikk.skjold-lab.com"])
    subgraph Hjem["🏠 Hjem (leder)"]
        K1["Skjold Musikk Server<br/>Fastify · SQLite"]
        N1[(Navidrome)]
        J[(Jellyfin)]
        P[(Plex)]
        Y[Yubal]
    end
    subgraph Hytta["🏔️ Hytta i Strömstad (reserve)"]
        K2["Skjold Musikk Server<br/>(kopi)"]
        N2[(Navidrome)]
        H["Hytte Backup"]
    end
    A & B --> CF
    CF --> K1
    CF -.-> K2
    K1 --> N1 & J & P & Y
    K2 --> N2
    K1 == "database og innstillinger<br/>hvert 10. sekund" ==> K2
    H -- "speiler musikkfilene (rsync)" --> N2
```

Appene snakker bare med **Skjold Musikk Server**. Passordene til Navidrome, Jellyfin, Plex og Podme ligger på serveren og sendes aldri til telefonen.

| Mappe | Innhold |
|---|---|
| [`server/`](server) | Skjold Musikk Server (TypeScript, Fastify, `node:sqlite`). Samler kildene, strømmer lyd, logger Recap, styrer Yubal og kjører klyngen med reserve-servere. |
| [`app/`](app) | Appen (Expo / React Native). Samme kode for iOS, iPadOS, Android og web. `app/ios/` åpnes i Xcode, med widget og Watch-app. |
| [`deploy/`](deploy) | Oppsettskriptet `skjold-oppsett.sh`, Compose-filer for reserve-servere og Unraid-mal. |
| [`docs/`](docs) | Veiledninger, se [Dokumentasjon](#-dokumentasjon). |

---

## 🚀 Kom i gang

> Skjold Musikk ligger i samle-repoet [skjold](https://github.com/SebastianKristo/skjold), i mappa `musikk/`.
> Repoet er offentlig, så skript og kode hentes uten GitHub-token. Før 11.12.2026 lå det i `skjold-klang`, som ikke
> får flere oppdateringer.

### Med det ferdige Docker-imaget (Unraid, Portainer, TrueNAS, Compose)

```
ghcr.io/sebastiankristo/skjold/musikk:latest
```

Steg for steg: **[docs/installasjon.md](docs/installasjon.md)**. Kjører du det gamle imaget
`ghcr.io/sebastiankristo/skjold-musikk`, bytt til det nye (se [Bytte image](docs/installasjon.md#bytte-image)).

### Enklest: oppsettskriptet (Proxmox)

Kjør skriptet på Proxmox-verten. Det lager containerne, installerer Docker og Tailscale, og kobler til Cloudflare og Hytte Backup.

```bash
curl -fsSL https://raw.githubusercontent.com/SebastianKristo/skjold/main/musikk/deploy/skjold-oppsett.sh \
  -o /root/skjold-oppsett.sh
bash /root/skjold-oppsett.sh
```

```
1) Hjemmeserver   2) Reserve-server   3) Koble Hytte Backup   4) Oppdater alt   5) Status
```

Steg for steg med forklaring: **[docs/oppsett.md](docs/oppsett.md)**.

### Fra kildekoden med Docker Compose

```bash
cd musikk
cp .env.example .env          # fyll inn KLANG_PASSWORD, MUSIC_DIR og kildene
docker compose up -d --build  # server + web-app + Yubal
docker compose --profile cloudflare up -d --build   # med Cloudflare Tunnel
```

Åpne `http://<server-ip>:4747` i nettleseren, eller logg inn fra appen med samme adresse, brukernavnet `admin` og `KLANG_PASSWORD`. Kilder legges til under **Innstillinger → Mediekilder**.

### Oppdatere

Alle stedene følger GitHub og oppdaterer seg selv innen 5 minutter (se [Reserve-servere](docs/reserve-servere.md#oppdatering-alle-stedene-følger-github)). Vil du ha det med en gang:

```bash
# Proxmox (CT 104)
cd /opt/skjold/musikk && git pull && docker compose -f docker-compose.proxmox.yml up -d --build
```

Eldre installasjoner i `/opt/skjold-klang` (klonet fra `skjold-klang`) får ikke flere oppdateringer. Flytt dem, eller bytt
til Docker-imaget: se [Flytte en eldre installasjon](docs/proxmox.md#flytte-en-eldre-installasjon).

**I Docker (Unraid, Portainer, Compose)** oppdaterer du fra web-appen: **Innstillinger → Oppdateringer og endringslogg →
Oppdater nå**. Det krever containeren **Skjold Oppdaterer** (`ghcr.io/sebastiankristo/skjold/oppdaterer`, malen
`skjold-oppdaterer`, `install/oppdaterer/` i skjold-repoet) på samme Docker-nettverk. Serveren finner den på
`SKJOLD_OPPDATERER_URL` (standard `http://skjold-oppdaterer:8099`). Uten den brukes filene til `scripts/klang-update.sh`
(Proxmox), og finnes ingen av dem, sier appen hvordan Skjold Oppdaterer installeres.

### Appen

```bash
cd musikk/app && npm ci
npm run web       # i nettleseren
npm run ios       # simulator eller iPhone (Mac + Xcode)
npm run icons     # lag app-ikonene på nytt fra src/logos.ts
```

Publisering til iPhone og iPad: **[docs/ios-publisering.md](docs/ios-publisering.md)**.

---

## 🛡️ Reserve-servere

<table>
  <tr>
    <td width="50%"><img src="docs/images/reserve-servere.png" alt="Reserve-servere i appen"></td>
    <td width="50%"><img src="docs/images/hytte-synk.png" alt="Hytte Backup med Skjold Musikk"></td>
  </tr>
  <tr>
    <td align="center"><sub><b>Innstillinger → Reserve-servere</b>: hvem som leder, og hendelsesloggen</sub></td>
    <td align="center"><sub><b>Hytte Backup</b> speiler musikkfilene og viser status for klyngen</sub></td>
  </tr>
</table>

- **Én leder, flere reserver.** Lederen sender en kopi av databasen (brukere, tofaktor, Podme, spillelister, Yubal) til reservene hvert 10. sekund. Alt er signert med en felles nøkkel.
- **Automatisk overtakelse.** Svarer ikke lederen på 45 sekunder, velger reservene en ny leder. Cloudflare-tunnelen har en replika på hvert sted, så adressen blir den samme.
- **Automatisk tilbakeføring.** Når hjemmeserveren er tilbake og har fått med seg endringene, tar den over igjen. Det du endret mens hytta ledet, blir med hjem.
- **Musikkfilene** speiles av Hytte Backup med rsync. Spillelister og stjerner i Navidrome speiles over Subsonic-API-et.

Detaljer og feilsøking: **[docs/reserve-servere.md](docs/reserve-servere.md)**.

### Hytte Backup

<p align="center">
  <img src="docs/images/hytte-qr.png" width="80%" alt="Hytte Backup innlogging med passkey og QR-kode">
</p>
<p align="center"><sub>Logg inn i Hytte Backup med passkey, tofaktor eller ved å skanne QR-koden med Skjold Musikk-appen.</sub></p>

---

## 📚 Dokumentasjon

- [Lokal styring og overgang fra Skjold-appen](docs/enhetsstyring.md)

| Veiledning | Hva den dekker |
|---|---|
| [Oppsett med skriptet](docs/oppsett.md) | Hjemmeserver, reserve-servere og Hytte Backup fra Proxmox-verten |
| [Skjold Cloud](docs/skjold-cloud.md) | Automatisk kobling med `SKJOLD_CLOUD_KEY`, Skjold-adresse og «Logg inn med Skjold» |
| [Reserve-servere](docs/reserve-servere.md) | Klyngen, failover, tilbakeføring og feilsøking |
| [Proxmox](docs/proxmox.md) | Manuelt oppsett i media-containeren (CT 104) |
| [Installasjon](docs/installasjon.md) | Ferdig Docker-image for Docker, Portainer, Unraid og TrueNAS |
| [iOS-publisering](docs/ios-publisering.md) | Xcode, signering, TestFlight og App Store |
| [Widgets](docs/widgets.md) | Widgets på hjem- og låseskjerm, Mac og Apple Watch |
| [Lydbøker og e-bøker](docs/boker.md) | Mappene, Audiobookshelf, leseren og API-et for bøker |
| [DLNA og Søk etter spillere](docs/finner.md) | DLNA-spillerne, flere Lyrion-servere, Skjold-finner, Skjold-enhetene som speidere og nettsøket |

<details>
<summary><b>Fjerntilgang med Cloudflare Tunnel</b></summary>

1. Cloudflare Zero Trust → **Networks → Tunnels → Create a tunnel** (Cloudflared).
2. Kopier tokenet til `CLOUDFLARE_TUNNEL_TOKEN` i `.env`.
3. Under **Public Hostname**: f.eks. `musikk.skjold-lab.com` → Service `http://klang:4747`.
4. `docker compose --profile cloudflare up -d`.

Serveren har egen innlogging med sperre mot gjetting av passord. Ikke legg Cloudflare Access foran `/api`, for appen kan ikke logge inn gjennom Access sin nettleserside. Yubal har ingen innlogging, så den skal bare være tilgjengelig på hjemmenettet.
</details>

<details>
<summary><b>Brukere og sikkerhet</b></summary>

Admin lager brukere under **Innstillinger**, i kortet med kontoen din (**Brukere**). Alle deler de samme kildene, mens favoritter, «Mest spilt» og Recap er personlige. Bare admin kan endre kilder, innstillinger og brukere.

Hver bruker kan legge til passkeys og tofaktor. Har du glemt admin-passordet, endre `KLANG_PASSWORD` i `.env` og start serveren på nytt.
</details>

<details>
<summary><b>API (kort)</b></summary>

Alle kall unntatt `/api/health` og `/api/auth/login` krever `Authorization: Bearer <token>`. Adresser til lyd og bilder kan bruke `?t=<token>` i stedet.

| Metode | Sti | |
|---|---|---|
| POST | `/api/auth/login` | `{ password }` → `{ token }` |
| GET | `/api/home` | nylig lagt til, mest spilt, tilfeldig, spillelister |
| GET | `/api/search?q=` | sanger, album, artister + treff fra YouTube Music |
| GET | `/api/albums/:id` · `/api/artists/:id` · `/api/playlists/:id` | id-er er `<kilde>:<id>` |
| GET | `/api/stream/:id` · `/api/cover/:id` | proxy med Range-støtte |
| POST | `/api/yt/warm` | varm opp opptil 6 YouTube-sanger |
| POST | `/api/plays` | avspilling → logg + scrobble |
| GET | `/api/recap/:år` | Recap |
| GET/PUT/DELETE | `/api/lyttekart` · `/api/lyttekart/steder[/:id]` | lyttekartet: samtykke, steder, oppsummering per sted, sletting |
| GET | `/api/naa` · `/api/naa/liste/:id` | «Akkurat nå»: lister etter vær og tid |
| GET/PUT | `/api/naa/innstillinger` | posisjon og stedsnavn for været (PUT: admin) |
| GET/PUT | `/api/cluster` · `/api/cluster/preferred` | status for reserve-servere, velg foretrukket sted |
| GET | `/api/books` · `/api/books/audio/:id` · `/api/books/ebook/:id` | lydbøker og e-bøker med fremdrift ([alt om bøker](docs/boker.md#api)) |
| GET | `/api/books/audio/:id/part/:n` · `/api/books/ebook/:id/file` | lyd og filer med Range-støtte |
| PUT | `/api/books/:id/progress` | fremdrift per bruker (sekunder eller EPUB-CFI) |
| GET/POST/PATCH/DELETE | `/api/sources` | administrer kilder |
</details>

<details>
<summary><b>Utvikling og tester</b></summary>

```bash
cd server
npm test                                  # 80+ tester, også klynge med tre noder og falsk Navidrome
npx tsx test/dev-harness.ts ../app/dist   # alt lokalt med testdata på :4747 (passord: klang)
```
</details>

---

<p align="center">
  <sub>Skjold Musikk · laget av Sebastian Kristo Jemtland · Skjold Lab</sub>
</p>

### Rom og soner i Skjold-fanen

Bruk plussknappen for å sette opp en ny enhet. Velg Wi-Fi, Ethernet eller behold dagens nett. På Ethernet beholder enheten lagrede Wi-Fi-nett. Enkelte enheter kan bare bekrefte at de svarer på hjemmenettet. Velg rom og koble eventuelt til Skjold Cloud med en sekstegns engangskode fra Skjold-hjem under **Innstillinger → Steder → Legg til enhet**. Du kan fortsette lokalt. Enheten flyttes aldri automatisk fra et eksisterende hjem.

Velg **Fullfør oppsett** etter lydtesten og programvaresjekken. Velg deretter **Vis rom og soner**. Trykk på romnavnet for å åpne enhetsinnstillingene.

Velg **Sone** på rommet som skal styre musikken. Velg så flere rom på samme Lyrion-server. **Endre** lar deg flytte rom mellom soner. Du ser hvilke rom som flyttes før du bekrefter. **Del opp sonen** lar rommene spille hver for seg. Dette endrer synkroniseringen i Lyrion. Høyttaleroppsettet på hver enhet beholdes.

Dra vannrett for å justere volumet i ett rom. I en sone justerer du alle rom med −2 og +2. Trykk på **Volum** for å vise hvert rom. Felles volum krever at alle spillerne er kjente Skjold-enheter som er på og har lyd.

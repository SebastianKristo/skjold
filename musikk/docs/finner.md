# DLNA-spillere, flere Lyrion-servere og «Søk etter spillere»

Skjold Musikk kan spille på DLNA/UPnP-spillere (TV-er, forsterkere, høyttalere) og på Lyrion-spillerne fra **alle**
Lyrion-serverne på hjemmenettet. Alt vises i utgangsvelgeren (Skjold Cast) med hvor det ble funnet.

## På telefonen og i nettleseren

Åpne Skjold eller utgangsvelgeren. Android spør etter Lyrion på UDP 3483 og etter MediaRenderer og AVTransport i versjon 1 og 2 på SSDP. Bare radioer som tilbyr styring med AVTransport kan brukes som DLNA-spillere. Et treff i Home Assistant kan også komme fra en annen protokoll.

Telefonen bruker også Bonjour og spør lagrede Skjold-rom om Lyrion. En lokal adresse lagt inn under **Finner du ikke spilleren?** huskes på enheten til du fjerner den under **Lokal Lyrion-adresse**. Spillerne hentes på nytt. iOS bruker Bonjour og Skjold-rom for lokal oppdagelse, og får DLNA fra Musikk-serveren.

Nettleseren oppdaterer listen fra Musikk-serveren. For å vise spillere på samme nett som nettleseren må serveren eller en tilkoblet Skjold-finner ha tilgang til det nettet.

## Hvordan DLNA virker

| Del | Hva | Kode |
|---|---|---|
| Oppdagelse | SSDP: `M-SEARCH` mot `239.255.255.250:1900` etter `urn:schemas-upnp-org:device:MediaRenderer:1` (og AVTransport), og lytting på `NOTIFY` (alive/byebye) | `server/src/ssdp.ts` |
| Beskrivelsen | Henter description-XML, finner AVTransport, RenderingControl og ConnectionManager (også inne i en annen enhet), navn, produsent og ikon | `lesBeskrivelse` i `server/src/dlna.ts` |
| Avspilling | `SetAVTransportURI` med DIDL-Lite (tittel, artist, album, omslag, `protocolInfo`), `Play`, `Pause`, `Stop`, `Seek` (`REL_TIME`, ellers `ABS_TIME`) | `DlnaSpiller` |
| Køen | Serveren holder køen. `GetTransportInfo` og `GetPositionInfo` leses hvert sekund. Går spilleren fra `PLAYING` til `STOPPED` av seg selv, sendes neste sang | `DlnaSpiller.tikk` |
| Uten pause | Tar spilleren `SetNextAVTransportURI`, ligger neste sang klar hos den, og den bytter selv. Svarer den med feil, merkes det og serveren bytter selv | `settNeste` |
| Volum | `SetVolume`, `GetVolume` (hvert 5. sekund) og `SetMute` på kanalen `Master` (0–100) | |
| Formatet | `GetProtocolInfo` (Sink). Originalen når spilleren tar den og lengden er kjent (FLAC, MP3, M4A, WAV). Ellers WAV med kjent lengde og Range (samme som for Lyrion, `lyrionSpoling.ts`), så spoling virker. Tar den verken originalen eller WAV: MP3 (Navidrome koder om). Ogg/Opus/WebM sendes aldri som de er | `velgFormat` |
| Lydadressen | Som Skjold-enhetene: «Adressen Skjold-enhetene henter musikk fra» (`streamBaseEnhet`, ellers valgt selv på hjemmenettet, aldri den offentlige). Adressen har et lydtoken (bare lyd og omslag) | `lydBase(req, 'enhet')` |
| Strømmen | `GET /api/stream/<id>?t=…&dlna=wav|mp3|orig&ct=<MIME>`: samme MIME-type som i `protocolInfo`, og hodene `transferMode.dlna.org` og `contentFeatures.dlna.org` | `app.ts` |

Utgangene heter `dlna:<UDN>` og bruker de samme rutene som de andre: `POST /api/outputs/:id/play`, `/add`, `/control`
(`play`, `pause`, `toggle`, `next`, `previous`, `index`, `seek`, `volume`, `mute`, `stop`, `release`), `GET /status` og
`POST /test` (testlyden). Radio fra appen spilles også på dem.

### Innstillingene (admin)

| Rute | Hva |
|---|---|
| `GET /api/outputs/dlna` | Spillerne (navn, adresse, hvor de ble funnet, om de svarer, om de spiller uten pause), de manuelle adressene, Skjold-finner og Lyrion-serverne |
| `POST /api/outputs/dlna {url}` | «Legg til DLNA-spiller»: adressen til beskrivelsen, f.eks. `http://192.168.1.40:49152/description.xml`. Lagres i `dlnaManuelle` |
| `DELETE /api/outputs/dlna?url=…` | Fjern en manuell |
| `POST /api/outputs/sok` | «Søk etter spillere» / «Søk på nytt» (alle innloggede). Nettsøket høyst én gang i minuttet |

## Flere Lyrion-servere

`GET /api/outputs` gir spillerne fra hoved-Lyrion (innstillingen, ellers den første som ble funnet) **og** fra de andre
Lyrion-serverne serveren kjenner. Da får svaret `servere: [{id, navn, url, funnet}]`, og hver spiller `server: {id, navn}`,
så appen grupperer dem. Samme server via flere adresser står én gang (UUID fra `serverstatus`). Styringen går til serveren
spilleren hører til. Lyrion-feltet i innstillingene tar også flere adresser (komma).

Kildene: innstillingen, Lyrions UDP-oppdagelse (port 3483), stacken/verten/gatewayen (som før), Skjold-finner,
Skjold-enhetene og nettsøket (port 9000).

## Uten host-nettverk: tre veier

Multicast (SSDP) og kringkasting (Lyrion) når ikke ut av en container med vanlig (bridge) nettverk. Da finner serveren
spillerne slik, i denne rekkefølgen:

### 1. Skjold-enhetene som speidere (kontrakten)

Skjold-enhetene står på hjemmenettet uten Docker. Serveren spør dem når den søker (hvert 5. minutt, og ved «Søk på nytt»):

```
GET http://<enhet>:8765/api/finn?typer=dlna,lyrion
→ 200 { "dlna":   [{ "location": "http://192.168.1.40:49152/description.xml", "usn": "uuid:…", "server": "…" }],
        "lyrion": [{ "url": "http://192.168.1.21:9000", "name": "Kjeller" }],
        "tid": "2026-12-14T10:00:00.000Z" }
```

- Enheten svarer med det den har funnet (SSDP `M-SEARCH` + `NOTIFY`, og Lyrions UDP 3483), ikke et nytt søk hver gang.
  Den kan søke i bakgrunnen hvert 5. minutt og huske funnene i en time.
- Bare private adresser (10/8, 172.16/12, 192.168/16). Musikk ser bort fra alt annet (`rensFunn`).
- Enheter uten endepunktet svarer 404 og hoppes over. Ingen nøkkel trengs (bare adresser på hjemmenettet, ingen styring).
- **Endepunktet finnes ikke ennå i `pi/ki_amp_daemon.py`.** `pi/` endres fortsatt i `pult-forsterker`. Det trengs der:
  en rute `/api/finn` som bruker `LyrionClient.discover` (finnes) og et lite SSDP-søk (`socket` med `IP_ADD_MEMBERSHIP`
  på `239.255.255.250:1900`, som `finner.mjs`), og svarer med formatet over.

### 2. Skjold-finner (hjelpecontainer)

`musikk/finner/` (imaget `ghcr.io/sebastiankristo/skjold/finner`, malen `skjold-finner`): Node uten avhengigheter,
`--network host`. Den gjør bare SSDP- og Lyrion-søket, og gir funnene til Musikk. Musikk blir på vanlig nettverk.

| Rute | Hva |
|---|---|
| `GET /api/finner` | `{tjeneste: "skjold-finner", versjon, koblet}` (åpen) |
| `POST /api/koble {nokkel}` | Første gang: Musikk gir nøkkelen sin. Etterpå 409. Bare de første 30 minuttene etter oppstart |
| `GET /api/funn` | Funnene (som over). `Authorization: Bearer <nøkkel>` |
| `POST /api/sok` | Søk nå, svar som `/api/funn` |
| `GET /helse` | `ok` |

- **Nøkkelen** lages av Musikk første gang (`finnerNokkel` i databasen, 32 tilfeldige byte). Finneren lagrer bare en
  SHA-256 av den i `/data/nokkel`. Ingen hemmeligheter i koden eller i malene. Koble til en annen server: slett
  `/data/nokkel` og start finneren på nytt.
- **Musikk finner den selv:** `SKJOLD_FINNER_URL`, ellers gatewayen (verten sett fra containeren), `host.docker.internal`,
  `skjold-finner` og `127.0.0.1`, alle på port 4849.
- **Herdet:** `--cap-drop ALL`, `no-new-privileges`, skrivebeskyttet filsystem (`--read-only`), bare `/data` skrives, lite
  minne og få prosesser. Den styrer ingen spillere. Den lytter på TCP 4849 (`FINNER_LYTT` kan låse den til én adresse)
  og UDP 1900 (delt).
- Miljø: `FINNER_PORT` (4849), `FINNER_LYTT` (0.0.0.0), `FINNER_GRENSESNITT` (IPv4-adressen multicast skal bruke, når
  verten har flere nettverk), `FINNER_INTERVALL_MIN` (5).

### 3. Nettsøk fra bridge-nettverket (reserve)

TCP mot vanlige porter i hjemmenettets /24, og en GET av beskrivelsen når porten er åpen:

| Port | Sti | Typisk |
|---|---|---|
| 1400 | `/xml/device_description.xml` | Sonos |
| 49152–49154 | `/description.xml`, `/rootDesc.xml`, `/MediaRenderer/desc.xml` | WiiM/Linkplay, gmrender, Yamaha MusicCast |
| 49494 | `/description.xml` | gmrender-resurrect |
| 9197 | `/dmr` | Samsung TV |
| 52323 | `/dmr.xml` | Sony |
| 55000 | `/dmr.xml`, `/nrc/ddd.xml` | Panasonic |
| 60006 | `/upnp/desc/aios_device/aios_device.xml` | Denon/Marantz (HEOS) |
| 8200 | `/rootDesc.xml` | |
| 9000 | `serverstatus` | Lyrion |

- Nettet kommer fra `SKJOLD_LOCAL_URL`, `VERT_IP`, serverens adresser, Lyrion og Skjold-enhetene. Høyst fire /24-nett,
  bare private, aldri Docker-nettene (172.17–172.31).
- 24 forsøk om gangen, 350 ms tidsavbrudd per port. Kjører 20 sekunder etter oppstart og når du trykker «Søk etter
  spillere» (høyst én gang i minuttet). `KLANG_NETTSOK=false` slår det av.

## Med host-nettverk

Kjører Skjold Musikk med `--network host` (eller macvlan/ipvlan med egen IP på hjemmenettet), virker SSDP og UDP fra
serveren selv, og Skjold-finner trengs ikke. `KLANG_DLNA_GRENSESNITT` velger nettverkskortet når verten har flere.

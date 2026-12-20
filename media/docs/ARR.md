# Sonarr / Radarr i Skjold – kalender, søk og nedlasting

Mål (eieren, 29.11.2026): kalenderen viser kommende utgivelser fra Sonarr og Radarr, og man kan søke etter
filmer/serier, laste ned hele serier, sesonger eller enkeltepisoder, og se nedlastingskøen – som nedlastingsmenyen
i Homelab OS. Skjold snakker med Sonarr/Radarr på serversiden; klientene ser bare Skjolds API.

## Katalog i vanlig søk og qBittorrent

På iPhone henter Nedlastinger samlingen for voksenprofiler via `GET /api/arr/collection?type=movie` (Radarr) eller `?type=show` (Sonarr). Endepunktet gjør ingen eksterne tittelsøk og returnerer ikke filstier eller nøkler.

Oppdater serveren sammen med appen. Bruk eksisterende Sonarr- og Radarr-oppsett,
eller sett `SKJOLD_SONARR_URL`, `SKJOLD_SONARR_API_KEY`, `SKJOLD_RADARR_URL` og
`SKJOLD_RADARR_API_KEY` på serveren. Velg kvalitetsprofil, rotmappe og indeksere i nedlasterne.
Legg inn qBittorrent som nedlastingsklient i både Sonarr og Radarr med egne kategorier.
Det er disse tjenestene som velger klient, søker og importerer filene.

Aktiver WebUI med innlogging. Fyll inn adresse, brukernavn og passord i **Innstillinger → Server → Sonarr og Radarr → qBittorrent**. Alternativt kan du sette `SKJOLD_QBITTORRENT_URL` (basisadresse uten
`/api/v2`), `SKJOLD_QBITTORRENT_USERNAME` og `SKJOLD_QBITTORRENT_PASSWORD` i serverens
private miljø. Bruk en adresse som er tilgjengelig fra containeren. Opprett containeren på nytt
etter endringer i miljøvariablene. Unngå å eksponere WebUI offentlig.

Alle voksenprofiler kan se alle torrenter, filnavn, peer-klienter og land under
**Nedlastinger → På serveren**. Bare administratorer kan pause og fortsette.
Når forespørsler er aktivert kan voksne sende en godkjent utgivelse fra interaktivt søk
direkte til Sonarr eller Radarr. Automatisk søk følger `requestsAutoApprove`.
Barneprofiler får ingen tilgang. Interaktivt søk og eksplisitt innhenting av episoder
kan legge til tittelen uten å starte nedlasting. Med TMDb-nøkkel kan sesonger hentes
før serien legges til. Et manuelt valg gjelder i fem minutter for den innloggede profilen.

## 1. Oppsett (Innstillinger › Server › Tillegg › Sonarr og Radarr)
`settings`: `sonarrUrl`, `sonarrApiKey` (aldri returnert, bare `sonarrHasKey`), `sonarrQualityProfileId`,
`sonarrRootFolder`, `sonarrLanguageProfileId?`, tilsvarende `radarr*` (+ `radarrMinimumAvailability`
`announced|inCinemas|released`, standard `released`), `requestsEnabled` (brukere kan be om innhold),
`requestsAutoApprove` (`admins` | `everyone`, standard `admins`).
* `POST /api/admin/arr/test {kind:'sonarr'|'radarr', url, apiKey}` → `{ok, version, qualityProfiles:[{id,name}],
  rootFolders:[{path,freeSpace}], languageProfiles?}` (fyller nedtrekkslistene i skjemaet).
* Sonarr/Radarr v3 API (`X-Api-Key`-header). Tidsavbrudd 10 s, tydelige norske feil («Sonarr svarte ikke på …»).

## 2. Kalender – `GET /api/calendar?from&to&scope=mine|all` (utvidet)
Svar som før `{ days: [{ date, items }] }`, men hvert element kan nå også komme fra Sonarr/Radarr:
```json
{ "id": "sonarr:ep:1234", "source": "sonarr", "type": "episode", "title": "Under isen",
  "showTitle": "Vinterhavn", "seasonNumber": 2, "episodeNumber": 3, "airDateUtc": "2026-12-01T21:00:00Z",
  "posterUrl": "/api/arr/image/sonarr/12/poster.jpg", "hasFile": false, "monitored": true,
  "libraryItemId": null, "premiere": false, "downloadState": "queued|downloading|missing|available|upcoming",
  "progress": 0.42 }
```
* Episoder: Sonarr `/api/v3/calendar?start&end&includeSeries=true&includeEpisodeFile=true` – `airDateUtc` gir
  klokkeslett (vises som «21:00» i kortet). `premiere` = episode 1.
* Filmer: Radarr `/api/v3/calendar?start&end` – én oppføring per relevant dato (kino / digital / fysisk) med
  `releaseKind: "cinema"|"digital"|"physical"`.
* Elementer som allerede finnes i Skjold-biblioteket kobles via tvdb/tmdb-id og episodenummer (`libraryItemId`),
  og dupliseres ikke med bibliotekets egne episoder.
* `scope=mine`: serier brukeren har sett noe fra / favoritter / har bedt om.
* Bilder fra Sonarr/Radarr proxies via `GET /api/arr/image/:kind/:id/:type.jpg` (offentlig som /api/images,
  bufret i dataDir/arr-images).

## 3. Søk – `GET /api/arr/search?q=&type=movie|show|all`
```json
{ "movies": [{ "tmdbId": 603, "title": "The Matrix", "year": 1999, "overview": "…", "posterUrl": "…",
               "status": "available|requested|downloading|missing|notRequested", "libraryItemId": "…",
               "radarrId": 12, "requestId": null }],
  "shows":  [{ "tvdbId": 81189, "tmdbId": 1396, "title": "Breaking Bad", "year": 2008, "network": "AMC",
               "seasonCount": 5, "status": "…", "libraryItemId": "…", "sonarrId": 7 }] }
```
Radarr `/api/v3/movie/lookup?term=`, Sonarr `/api/v3/series/lookup?term=` (godtar også `tmdb:603` / `tvdb:81189`).

`GET /api/arr/show/:tvdbId` → sesonger og episoder med status per episode (`available|downloading|queued|missing|
upcoming|unmonitored`), sendedato og om den finnes i Skjold.

## 4. Be om / last ned
* `POST /api/arr/requests {kind:'movie', tmdbId}`
* `POST /api/arr/requests {kind:'show', tvdbId, seasons:[1,2] | 'all' | 'future', }`
* `POST /api/arr/requests {kind:'episodes', tvdbId, episodes:[{season, episode}]}`

Godkjent forespørsel (admin, eller auto-godkjenning) utføres med en gang:
* film → Radarr `POST /api/v3/movie` (`addOptions.searchForMovie=true`) eller, hvis den finnes, `MoviesSearch`.
* serie/sesonger → Sonarr `POST /api/v3/series` (valgte sesonger `monitored`, `addOptions.searchForMissingEpisodes`)
  eller oppdater eksisterende serie + `SeasonSearch`.
* episoder → sett `monitored` og `EpisodeSearch {episodeIds}`.

Tabell `arr_requests` (id, user_id, kind, payload, status `pending|approved|declined|done|failed`, created,
decided_by, message). Ikke-admins får `pending` når auto-godkjenning ikke gjelder dem.
* `GET /api/arr/requests?mine=1` · admin: `GET /api/arr/requests`, `POST /api/arr/requests/:id/approve|decline`.
* `DELETE /api/arr/requests/:id` (egen ventende forespørsel).

## 5. Nedlastingskø – `GET /api/arr/queue`
Sonarr + Radarr `/api/v3/queue?includeSeries=true&includeEpisode=true&includeMovie=true` →
`[{ id, kind, title, subtitle ("S2 · E3"), posterUrl, progress 0–1, sizeLeft, timeLeft, status, quality,
     requestedBy }]`. Admin: `DELETE /api/arr/queue/:kind/:id` (fjern fra kø, valgfritt blokker utgivelse).
Når en nedlasting er ferdig, ber Skjold om ny skanning av biblioteket (innebygd motor) / Jellyfin-refresh. Med Jellyfin og
«Skann bare mappen som endret seg» (`partialScan`) skannes bare serie- eller filmmappen (Skjold slår den opp i Sonarr/Radarr).

`/api/system/info` får `arr: { sonarr: boolean, radarr: boolean, requests: boolean }` slik at klientene viser
«Søk og last ned», kalender-utgivelser og serverkøen bare når det er satt opp.

## 6. Klienter
* **Web:** sidepanel «Kalender» og «Søk og last ned» (under hovedpunktene); Nedlastinger får fanene «På denne
  enheten» / «På serveren»; detaljsider for serier viser manglende episoder med «Last ned»; søk viser «Ikke i
  biblioteket – Last ned»-treff. Admin: «Forespørsler» under Innstillinger › Status, og «Sonarr og Radarr» under Innstillinger › Server › Tillegg.
* **iPhone/iPad:** Kalender-fanen bruker de nye feltene (klokkeslett-pille, PREMIERE, status-prikk); søkearket får
  «Last ned»-treff; serie-detalj viser manglende episoder; Nedlastinger-arket får «På serveren».
* **Android:** samme.

## 7. Varsle Skjold – webhook fra Sonarr/Radarr (automatisk)
Skjold legger selv inn en tilkobling «Skjold Media» (type Webhook, POST) i Sonarr/Radarr under Settings › Connect, med
hendelsene *Import/On Download*, *On Upgrade*, *On Rename*, *On Delete* (serie/film og fil). Hver slik hendelse oppdaterer
biblioteket (Jellyfin: bibliotekskanning, innebygd: skanning av bibliotekene av riktig type), samlet i én skanning per 20 s –
Jellyfin merker ikke at filer får nytt navn gjennom Docker/Unraid-mappene, og en gammel sti gir svart bilde ved avspilling.

**Delvis skanning (Jellyfin):** med «Skann bare mappen som endret seg» på sender Skjold bare filene i hendelsene til
Jellyfin (`POST /Library/Media/Updated`), så nye filmer og episoder kommer inn med en gang uten å skanne alt. Ser
Sonarr/Radarr mappene under en annen sti enn Jellyfin (`/tv` mot `/media/tv`), oversetter Skjold stien: først
`SKJOLD_PATH_MAP` (`/tv=/media/tv;/movies=/media/movies`), ellers en mappe med samme navn som bibliotekmappen. Finnes
ingen treff, skannes hele biblioteket som før.

* `POST /api/arr/webhook/:kind/:secret` – offentlig; `secret` er et tilfeldig token som lagres på serveren. Feil token → 404.
* Registrering skjer 20 s etter start, når adresse/nøkkel endres og hver 6. time. Sonarr/Radarr sender en «Test» før de lagrer,
  så Skjold prøver adressene i rekkefølge og bruker den første de når: den lokale adressen (`SKJOLD_LOCAL_URLS`, satt manuelt eller funnet automatisk –
  se «Lokal adresse» i API.md), Sonarr/Radarr-vertens IP med Skjolds port, nettverkskortenes LAN-adresser, fjernadressen (Skjold Cloud).
* `GET /api/admin/arr/webhooks` (admin) → `{ sonarr, radarr }` med `{ ok, url (uten token), error, checkedAt, lastEvent }`.
  `POST /api/admin/arr/webhooks { kind }` kobler til på nytt. Vises som «Varsle Skjold» under Innstillinger › Server › Sonarr og Radarr.

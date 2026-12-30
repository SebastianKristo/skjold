# Skjold API (v1)

Base URL: `http(s)://<server>:7979` (or the Cloudflare hostname). All endpoints are under `/api`.
JSON everywhere, camelCase keys. Times in **seconds** (floats) unless the name ends in `Ms`.
Dates are ISO-8601 strings.

## Auth

Send `Authorization: Bearer <token>` on every request. For URLs consumed by players / `<img>` /
`<video>` / AVPlayer / ExoPlayer, append `?token=<token>` (or `&token=`) instead – the server accepts both.
All URLs returned by the server (`posterUrl`, `url`, ...) are **relative** paths (`/api/...`) that do
NOT contain the token – the client prefixes the base URL and appends `token` (with `&` if the URL already has a `?`).
Public (no token needed): `/api/system/info`, `/api/setup`, `/api/auth/login`, `/api/images/*`, `/api/hls/*`, `/api/livetv/images/*`, `/api/livetv/feed/*` (secret key, for Jellyfin), `/api/livetv/stream/*` (signed, expiring URLs, for Jellyfin), `/api/livetv/play/*` (signed per user and channel, expiring – direct live TV), plus the passwordless
sign-in endpoints listed under «Innlogging uten passord (v2)»
(the HLS session id is an unguessable capability, so AVPlayer/ExoPlayer need no headers).

| Method | Path | Body | Response |
|---|---|---|---|
| GET | `/api/system/info` (no auth) | – | `{ name, version, serverId: string /* fast UUID, se «Lokal forbindelse i appene» */, setupRequired: bool, remoteUrl: string\|null, isRemote: bool /* request came via Cloudflare/internet */, localUrl?: string\|null /* bare under førstegangsoppsettet, se «Lokal adresse» */ }` |
| GET | `/api/system/endpoints` | – | `{ serverId: string, localUrls: string[], remoteUrl: string\|null }` – adressene appene kan bruke for serveren, se «Lokal forbindelse i appene» |
| POST | `/api/setup` (no auth, only when `setupRequired`) | `{ username, password, serverName?, tmdbApiKey? }` | `AuthResponse` |
| POST | `/api/auth/login` (no auth) | `{ username, password, deviceName?, deviceType? }` | `AuthResponse` |
| POST | `/api/auth/logout` | – | `{ ok: true }` |
| GET | `/api/me` | – | `User` |
| PATCH | `/api/me/preferences` | partial `Preferences` | `User` |
| POST | `/api/me/password` | `{ currentPassword, newPassword }` | `{ ok: true }` |
| GET | `/api/devices` | – | `{ id, name, type, createdAt, lastSeenAt, current }[]` |

```ts
AuthResponse = { token: string, user: User }
User = { id: string, username: string, isAdmin: boolean, preferences: Preferences }
Preferences = {
  subtitleLanguage: string | null   // ISO 639-2/B e.g. "nor", "eng"; null = none
  subtitleMode: "off" | "auto" | "always" | "forcedOnly" // auto = only if audio not in preferred audio language
  audioLanguage: string | null      // e.g. "eng"
  qualityWifi: QualityId            // default "original"
  qualityCellular: QualityId        // default "720p-3"
  autoSkipIntro: boolean            // deprecated: = skipIntro === "auto" (still accepted in PATCH, see below)
  autoPlayNext: boolean             // default true
  metadataLanguage: string          // e.g. "nb-NO"
  // «Hopp over» – SkipMode = "ask" | "auto" | "off"
  skipIntro: SkipMode               // default "ask"
  skipRecap: SkipMode               // default "ask" (recap = «tidligere i serien»)
  skipCredits: SkipMode             // default "ask"
  skipCommercials: SkipMode         // default "ask" (segments of type "commercial")
  // «Fortsett»
  stillWatchingAfter: 0 | 2 | 3 | 4 | 5   // no longer read by the clients (see «Neste episode» below); kept for older clients; default 3
  resumeRewind: 0 | 5 | 10 | 15 | 30      // seconds; 0 = off; default 5
  accentTheme: AccentTheme          // default "gull" – see «Fargetema» below
  sidebarHidden: string[]           // library ids taken out of the web sidebar (shown under «Mer»); default []
  sidebarOrder: string[]            // order of the libraries in the web sidebar; missing ids follow in server order; default []
}
```

### Playback preferences («Hopp over» / «Fortsett»)

Stored per user so every client behaves the same. `PATCH` validates these keys (400 with a Norwegian message for any
other value; unknown keys are ignored as before). Server side: `server/src/preferences.ts`; web: `web/src/player/comfort.ts`.

| Key | Value | What the player does |
|---|---|---|
| `skipIntro` / `skipRecap` / `skipCommercials` | `ask` | Shows «Hopp over intro» / «Hopp over sammendrag» / «Hopp over reklame» while the segment plays |
| | `auto` | Skips at once and shows «Hoppet over intro · Angre» for ~5 s (Angre seeks back; the segment is then not skipped again and the button shows) |
| | `off` | No button; the segment plays (zones still show on the timeline) |
| `skipCredits` | `ask` | Episodes: the next-episode card appears when the credits start (countdown if `autoPlayNext`). Films / last episode: «Hopp over rulletekst» – jumps to the end and shows «Ferdig» («Se igjen», «Lukk», «Mer som dette»); the same card shows when a film ends by itself |
| | `auto` | Episodes: straight to the next episode (or, with `autoPlayNext` off, to the end with the card, no countdown). Films / last episode: playback ends and the player closes. A scene after the credits (credits end > 2 s before the file ends) is never skipped – only the credits, with «Angre» |
| | `off` | Credits play; the next-episode card only shows in the last 30 s; the player closes at the end |
| `stillWatchingAfter` | – | Not used any more. The clients stop after three episodes in a row on their own instead (see «Neste episode» below). Kept so older clients and stored values still validate |
| `resumeRewind` | S > 0 | Resuming from a saved position starts S s earlier (never before 0); after a pause longer than 10 min, playing again rewinds S s |
| `downloadsDeleteWatched` | `true` / `false` | «Slett etter sett»: the default for new downloads (see Offline downloads). Default `false` |

The skip modes are shown the same way in every client: «Hopp automatisk» (`auto`), «Vis knapp» (`ask`), «Av» (`off`) – web
(Innstillinger › Avspilling), Mac, iPhone/iPad (Innstillinger › Avspilling: «Intro og sammendrag», «Rulletekst») and Android.
Segments come from Jellyfin's Media Segments API (intro-skipper plugins and other segment providers) merged with Skjold's own
detection and chapter names.

#### «Neste episode» (same in every client)

When the credits start (or the episode ends when there is no credits segment; web: the last 30 s) the card «Neste
episode» shows the image, «S1 · E4 · Tittel», «Spill av om 10» with a fill that runs (pressing it plays now) and «Lukk»
(stops the countdown). At 0 the next episode starts by itself. After **3** episodes in a row started this way
(`AUTO_NEXT_LIMIT` in web `player/autoNext.ts`, `AutoNextChain.limit` in Apple, `AutoNextChain.LIMIT` in Android) the card shows only «Spill av
neste» and «Spill av neste når du er klar», and the video stops at the end. Any key, click, touch, remote button, pause,
seek, «Spill av nå» / «Spill av neste» or starting something from the app resets the count. The count lives for the
session (not stored between app starts). With `autoPlayNext` off there is never a countdown. «Se sammen»: members who
follow the host never start the next episode; the host follows these rules. On TV the button gets focus, but a press in
the first second does nothing, so a press meant for the player does not start the next episode by accident.

Migration: a stored `autoSkipIntro: true` without the new keys reads as `skipIntro = skipRecap = "auto"`. Older clients
that `PATCH { autoSkipIntro }` set both: `true` → `auto`, `false` → `ask` (an `off` stays `off`); the new key wins when
both are sent. «Se sammen»: members who follow the host never skip on their own and get no buttons (in a room where
everyone can control, they get the buttons); the host's skip moves the room. Rewind after a long pause is off in a room.

### Sidepanelet (`sidebarHidden`, `sidebarOrder`)

Per user, so the web sidebar looks the same in every browser («⋮» on a library: «Fjern fra sidepanelet» /
«Fest til sidepanelet», «Endre rekkefølge»). Lists of library ids (1–200 characters, at most 200, no duplicates);
anything else answers `400 { error: "Ugyldig verdi for sidebarHidden – …" }`. Ids of deleted libraries are ignored.

### Fargetema (`accentTheme`)

Each user picks the accent colour of the clients (web: Innstillinger › Denne nettleseren › Utseende). Stored on the account so
the apps can follow later. `PATCH /api/me/preferences` with any other value answers `400 { error: "Ukjent fargetema – …" }`
and saves nothing from that request.

| id | name | base (dark-safe) | light variant | text on accent |
|---|---|---|---|---|
| `gull` (default) | Skjold-gull | `#D9A441` | `#F0C46A` | `#1A1204` |
| `havbla` | Havblå | `#3D9FE6` | `#9CD2FF` | `#04121F` |
| `nordlys` | Nordlys | `#2FB47A` | `#7EE8B5` | `#04160D` |
| `solnedgang` | Solnedgang | `#EE6F48` | `#FFA486` | `#1F0904` |
| `fiolett` | Fiolett | `#A084F7` | `#CFBDFF` | `#120A24` |
| `rose` | Rosé | `#E5709F` | `#FFB6D0` | `#24080F` |
| `grafitt` | Grafitt | `#A9ADB4` | `#E6E8EB` | `#111214` |

Base colours have ≥ 4.5:1 contrast against the dark surfaces (`#1F1F1F`, `#2A2A2A`), the light variant ≥ 7:1, text on the
accent ≥ 6:1. Brand elements (the Skjold logo, the Skjold Cloud ring, sign-in) always stay gold. The web client keeps the
last choice in `localStorage['skjold.accent']` and sets it before the first paint (no gold flash).

## Quality profiles (`QualityId`)

| id | label | maxHeight | video kbps | audio kbps |
|---|---|---|---|---|
| `original` | Original | – | – | – |
| `1080p-20` | 1080p (20 Mbps) | 1080 | 20000 | 256 |
| `1080p-8` | 1080p (8 Mbps) | 1080 | 8000 | 192 |
| `1080p-4` | 1080p (4 Mbps) | 1080 | 4000 | 160 |
| `1080p-2` | 1080p (2 Mbps) | 1080 | 2000 | 128 |
| `720p-3` | 720p (3 Mbps) | 720 | 3000 | 128 |
| `720p-2` | 720p (2 Mbps) | 720 | 2000 | 128 |
| `720p-1.5` | 720p (1,5 Mbps) | 720 | 1500 | 128 |
| `480p-1` | 480p (1 Mbps) | 480 | 1000 | 96 |
| `360p-0.5` | 360p (0,5 Mbps) | 360 | 500 | 64 |

`GET /api/qualities` returns `[{ id, label, maxHeight, videoBitrate, audioBitrate }]`.

## Items

```ts
ItemType = "movie" | "show" | "season" | "episode"
ItemSummary = {
  id: string, type: ItemType, title: string, year: number | null,
  posterUrl: string | null, backdropUrl: string | null, thumbUrl: string | null, // thumb = 16:9 still for episodes
  logoUrl: string | null,
  rating: number | null,            // 0-10 (TMDB vote average)
  criticRating?: number | null,     // 0-100 (critics, Jellyfin engine only)
  officialRating: string | null,    // "15", "PG-13" ...
  runtime: number | null,           // seconds
  genres: string[],
  // episodes / seasons:
  showId: string | null, showTitle: string | null, seasonId: string | null,
  seasonNumber: number | null, episodeNumber: number | null,
  titleIsGeneric?: boolean,           // episodes only: true when `title` is just «Episode 3» (no real name found) – see below
  // shows / seasons:
  episodeEnd: number | null,          // multi-episode files (S01E01E02)
  childCount: number | null, unplayedCount: number | null, // show: seasons / unplayed episodes; season: episodes / unplayed
  premiereDate: string | null, addedAt: string,
  overview?: string | null,           // episodes only (for episode lists)
  badges: string[],                   // movies/episodes: quality labels for cards, e.g. ["4K","HDR","ATMOS"] (max ~3)
  unmatched?: true,                   // movies/shows without TMDB/IMDb/TVDB ids (no match) – the web shows «UTEN TREFF». Left out when matched
  userData: UserData
}
// Episodenavn: er tittelen generisk («Episode 3», «Ep. 3», «Del 3», «Part 3» eller tom), henter serveren det ekte navnet
// fra TMDB-sesongen (`/tv/{id}/season/{n}`) på serverens språk, så norsk (no-NO) for nb/nn, så en-US – én henting per
// sesong, bufret i en uke (server/src/metadata/tmdbEpisodeNames.ts). Jellyfin-motoren gjør det i alle svar med episoder
// (sesongens episoder, episodedetaljen, Hjem-radene, «Neste episode», spillekøen, kalenderen; engine/jellyfin/episodeNames.ts)
// og venter høyst 0,8 s – det som ikke rakk fram, hentes i bakgrunnen og kommer neste gang. Den innebygde motoren gjør
// det når metadata hentes. Uten TMDB-nøkkel er alt som før. Finnes ingen navn, står «Episode N» igjen og `titleIsGeneric`
// er true. Klientene viser episodelister som «3. Ekte navn», og bare «Episode 3» når tittelen er generisk.
UserData = { played: boolean, position: number, /* seconds */ progress: number /* 0..1 */,
             lastPlayedAt: string | null, favorite: boolean, playCount: number }

ItemDetail = ItemSummary & {
  originalTitle: string | null, overview: string | null, tagline: string | null,
  premiereDate: string | null, studios: string[], status: string | null, // shows: "Ended", "Returning Series"
  externalIds: { tmdb: number | null, imdb: string | null, tvdb: number | null },
  cast: Credit[], crew: Credit[],    // crew = directors / writers / creators
  mediaSources: MediaSource[],       // movies / episodes only
  seasons: ItemSummary[] | null,     // shows only
  nextUp: ItemSummary | null,        // shows: episode to play when pressing Play
  segments: MediaSegment[],          // movies / episodes
  lockedFields: string[],            // fields the user edited manually; not overwritten by refresh
  trailerUrl: string | null          // YouTube URL if known
}
Credit = { personId: string, name: string, role: string /* character or job */, profileUrl: string | null,
  guest?: true /* episodes: guest star of this episode */ }
// Crew roles are Norwegian in both engines: "Regi", "Manus", "Roman", "Skaper" (show creator), "Produsent".
// Episodes/seasons: cast = the show's regulars, then the episode's guest stars; crew = own Regi/Manus + the show's creators.
// `rating` (one decimal, null without votes) is set for episodes too – in list summaries as well (TMDB season details /
// Jellyfin CommunityRating).
MediaSource = { id: string, path: string, container: string, size: number, duration: number, bitrate: number,
  name: string,             // «Flere utgaver»: the edition, else resolution (+ HDR), e.g. "Director's Cut", "4K HDR"
  edition: string | null,   // edition parsed from the file name, null when the file names none
  video: { codec: string, width: number, height: number, profile: string | null, hdr: "SDR"|"HDR10"|"HLG"|"DV", bitDepth: number } | null,
  audioTracks: AudioTrack[], subtitleTracks: SubtitleTrack[] }
AudioTrack = { index: number, language: string | null, title: string | null, codec: string, channels: number, default: boolean }
SubtitleTrack = { id: string, language: string | null, title: string | null, format: string /* srt, ass, pgs, vtt ... */,
  source: "embedded" | "external" | "downloaded" | "uploaded", forced: boolean, default: boolean,
  textBased: boolean, offsetMs: number, edited: boolean, hearingImpaired: boolean, streamIndex: number | null,
  url: string | null /* WebVTT url for text subs, null for image subs */ }
MediaSegment = { id: string, type: "intro" | "recap" | "credits" | "preview" | "commercial", start: number, end: number,
  source: "detected" | "manual" | "chapter" }
```

| Method | Path | Notes |
|---|---|---|
| GET | `/api/home` | `{ continueWatching: ItemSummary[], nextUp: ItemSummary[], recentMovies: ItemSummary[], recentShows: ItemSummary[], recentlyReleasedEpisodes: ItemSummary[], recentlyReleasedMovies: ItemSummary[], featured: ItemDetail[] /* hero carousel, max 5 */, rows: { title: string, reason: "because"\|"genre"\|"favorites"\|"toprated"\|"unwatched", items: ItemSummary[] }[] }`. **`recentlyReleasedEpisodes`** «Nylig utgitte episoder» and **`recentlyReleasedMovies`** «Nylig utgitte filmer» (additive, max 20 each): episodes/movies by `premiereDate`, newest first, released in the last 60 days up to and including today (UTC; upcoming and undated items are left out). Watched and unwatched are both included (clients show ✓ for `userData.played`); several episodes of one show on the same day are listed one by one. Episodes without a file (Jellyfin `IsMissing`) are left out. Jellyfin: `minPremiereDate`/`maxPremiereDate`, `sortBy=PremiereDate,SortName`, `enableTotalRecordCount=false`. Clients place them right after «Fortsett å se», before «Nylig lagt til i …», and hide an empty row. |
| GET | `/api/libraries` | `Library[]` – `{ id, name, type: "movies"\|"shows", paths: string[], itemCount, lastScanAt }` |
| GET | `/api/items` | query: `libraryId, type (comma list), genre, studio (exact studio name, «Mer fra <studio>»), search, letter (# or A–Z), sort (title\|year\|added\|rating\|played\|random\|premiere\|runtime), order (asc\|desc), unplayed=1, favorite=1, limit (default 100), offset` → `{ items: ItemSummary[], total: number }` |
| GET | `/api/items/letters` | A–Å jump rail. Same filters as `/api/items` (`libraryId, type, genre, unplayed, favorite, order`), always sorted by title → `{ total, letters: { letter: "#"\|"A"…"Z"\|"Æ"\|"Ø"\|"Å", offset: number /* index of the first title in the list sorted by title */, count: number }[] }` (only letters that have titles, in list order) |
| GET | `/api/recommended?type=movie\|show&libraryId=&layout=standard\|extended` | «Anbefalt» tab of a library page (`libraryId` left out = all libraries of the type) → `{ rows: { key, title, seeAll?: string /* query for the Bibliotek tab, e.g. "?tab=library&sort=added&order=desc" */, items: ItemSummary[] /* max 20 */ }[] }`. Rows in order, empty rows left out: `continue` «Fortsett å se», `episodes` «Nye episoder» (shows), `released` «Nylig utgitte filmer/serier», `added` «Nylig lagt til i <bibliotek>», `genre-<navn>` «Topp filmer i <sjanger>» (the two genres the user watches most, else the largest), `director-<id>` «Topp filmer av <regissør>» (movies, ≥ 3 titles), `unwatched` «Topp usette filmer/serier», a seasonal row (`juletid` 20.11–6.1, `halloween` 15.10–1.11; ≥ 4 hits) and `watched` «Nylig sett». Cached per user: fresh for 90 s, after that the cached rows are returned at once and rebuilt in the background (kept up to 30 min). The first build waits at most ~2.5 s per Jellyfin query; slower rows are left out of that answer and filled in by a background build for the next visit. Watching, «sett»/«usett» and «Fjern fra Fortsett å se» rebuild the user's rows in the background. `GET /api/home` warms the rows for Filmer and Serier (both layouts). **`layout=extended`** (iPad and iPhone; additive – leaving it out gives the rows above unchanged): `continue` «Fortsett å se», `episodes` «Nylig utgitte episoder» (shows) or `released` «Nylig utgitte filmer» (movies), `added` «Nylig lagt til i <bibliotek>», `start` «Begynn å se» (shows with nothing watched or started, newest first), `rediscover` «Gjenoppdag» (titles last watched more than 30 days ago; started-and-forgotten first, then by rating), `genre-<navn>` «Mer i <sjanger>» (three genres), `director-<id>` (movies), the seasonal row, `top-rated` «Topprangerte filmer/serier» (community rating) and last `watched-episodes` «Nylig sette episoder» (shows: the latest watched episode per show, with its own `S1 • E9`) or `watched` «Nylig sett» (movies). `unwatched` is not part of the extended layout. Cached separately from the standard layout. |
| GET | `/api/items/:id` | `ItemDetail` |
| GET | `/api/items/:id/children` | show → seasons, season → episodes: `ItemSummary[]` |
| GET | `/api/items/:id/mediainfo` | «Medieinfo»: files, video/audio/subtitle tracks (movies, episodes, extras) or the episode list (shows, seasons) → `MediaInfo` – see «Medieinfo» below |
| GET | `/api/items/:id/similar` | `ItemSummary[]` (in library) |
| GET | `/api/items/:id/theme` | Temamusikk → `{ available: boolean, url?: string, title?: string, ownerId?: string }` – see «Temamusikk» below (admins: `?admin=1`, and PUT/POST/DELETE to add, replace or remove the song) |
| GET | `/api/items/:id/theme/audio` | the theme song itself (Range, `?token=` works like `/api/stream`) |
| GET | `/api/genres?type=movie` | `{ name: string, count: number, backdropUrl: string\|null, color: string /* "#386270": a muted colour for the «Kategorier» tile, fixed for known genres (English and Norwegian names), else picked from the same palette by name */ }[]` (largest first) |
| GET | `/api/search?q=` | `{ movies: ItemSummary[], shows: ItemSummary[], episodes: ItemSummary[], people: Person[] }` |
| GET | `/api/people/:id` | `PersonDetail` – see «Personsiden» below |
| POST | `/api/items/:id/played` | mark played (show/season → all episodes) → `UserData` |
| DELETE | `/api/items/:id/played` | mark unplayed → `UserData` |
| POST | `/api/items/:id/favorite` / DELETE | → `UserData` |
| POST | `/api/items/:id/hide-watched` | «Fjern fra Nylig sett» → `{ ok: true }`. Takes the title out of the `watched` and `watched-episodes` rows of `GET /api/recommended` for this user from now on (an episode also takes its show with it). The played state and history stay as they are. The title comes back by itself when it (or an episode of the show) is watched again. Applies at once, also to cached rows |
| GET | `/api/items/:id/rating` | the signed-in user's own rating → `{ rating: number \| null }` (1–10; clients show 1–5 stars, 2 points per star) |
| PUT | `/api/items/:id/rating` | `{ rating: 1–10 \| null }` (null/0 removes it) → `{ rating }` |
| GET | `/api/calendar?from=ÅÅÅÅ-MM-DD&to=ÅÅÅÅ-MM-DD&scope=mine&tz=Europe/Oslo` | episodes by air date. `tz` (IANA, default the server's `TZ`, else Europe/Oslo): items with a real air time (Sonarr `airDateUtc`, Jellyfin dates with a time) land on the day in that time zone, so a US Thursday-evening episode is on Friday in Norway; plain dates stay put → `{ days: { date, items: (ItemSummary & { premiere: boolean })[] }[] }`. With Sonarr/Radarr set up the days also hold their episodes / releases (`source: "sonarr"\|"radarr"`) – see «Sonarr / Radarr» below. Library items get `source: "library"` |

`Person = { id: string, name: string, profileUrl: string | null, knownFor: string | null }`

### Personsiden

`GET /api/people/:id` (both engines; new fields are additive, older clients ignore them):

```ts
PersonDetail = Person & {
  biography, birthday, deathday, placeOfBirth: string | null,   // ÅÅÅÅ-MM-DD for the dates
  jobs?: string[],                 // «Skuespiller», «Regissør» … (Jellyfin engine)
  alsoKnownAs?: string[], links?: { kind: "imdb"|"tmdb"|"instagram"|"x"|"facebook"|"tiktok"|"youtube"|"web", url }[],
  tmdbId: number | null,
  serverName: string,              // «På <serverName>» in the filmography, the library cards
  items: (ItemSummary & { role: string, libraryId: string | null })[],   // titles on this server, newest first
  libraries: { id, name, type: "movies" | "shows", count: number }[],    // libraries the person is in
  knownForTitles: {                // «Kjent for»: best known titles from TMDB (also titles not on the server), max 10
    tmdbId, mediaType: "movie" | "show", title, year: number | null,
    posterUrl: string | null,      // TMDB poster through /api/images/remote/<sig>?u= (no key reaches the client)
    episodeCount: number | null, seasonCount: number | null,   // seasonCount for shows («3 sesonger»)
    itemId: string | null, item: ItemSummary | null            // set when the title is on this server
  }[],
  watched: ItemSummary[],          // «Du har sett dem i»: played or started, last played first (max 30)
  extras: (Extra & { premiereDate: string | null, parentId, parentTitle })[],   // «Utvalgte videoer» (max 12)
  filmography: {
    tmdbId: number | null, mediaType: "movie" | "show", title, year: number | null, date: string | null,
    kind: "acting" | "self" | "crew",   // self = appearances as themselves (character «Self»/«Himself», talk shows, news)
    role: string | null,           // character (acting/self) or job in Norwegian (crew); several joined with « / »
    department: string | null,     // crew only: «Regi», «Manus», «Produksjon», «Musikk» … (one tab per department)
    episodeCount: number | null,
    itemId: string | null          // the title on this server (matched on the TMDB id)
  }[]                              // newest first, titles without a date last
}
```

The filmography and «Kjent for» come from TMDB `combined_credits`, fetched together with the person (cached a week; season
counts from `/tv/:id`, cached a week). Without a TMDB key the filmography is built from the titles on the server and
`knownForTitles` is empty. Extras come from the 8 newest titles' `LocalTrailers`/`SpecialFeatures` (cached 10 minutes per
user and title; the builtin engine returns `[]`). Pure helpers and tests: `server/src/personPage.ts`, `test/person-page.test.ts`.

### Flere utgaver (versions / editions)

A movie (or episode) can have several files – Director's Cut, Extended, 4K and 1080p. `ItemDetail.mediaSources` lists all
of them (Jellyfin groups versions in one item: each source id is the version's own item id). Every source has `name` and
`edition` (`server/src/util/edition.ts`, tested in `test/utgaver.test.ts`):

* `{edition-…}` in the file name (`Film (2010) {edition-Director's Cut}.mkv`) → that text.
* Known words anywhere after the title: Director's Cut, Final Cut, Extended, Theatrical, Unrated, Uncut, Remastered, IMAX,
  Special Edition, Collector's Edition, Ultimate, Anniversary, Criterion, Open Matte → a fixed spelling (`Extended Cut` → `Extended`).
* Otherwise the text after the last « - » (`Film (2010) - Sjefens versjon.mkv`) unless it is only quality words or a year.
* No edition → `name` is the resolution («4K», «1080p») plus HDR; Jellyfin's own source name is the last fallback.
  Equal names get the resolution and then a number appended.

Clients show a «Versjon» picker when there is more than one source and send the choice as `mediaSourceId` to
`POST /api/items/:id/playback` (both engines). An id that no longer exists falls back to the first source. The web client
remembers the choice per title in the browser (`localStorage['skjold.versions']`) and shows `edition` as a pill in the meta line.

### Medieinfo

`GET /api/items/:id/mediainfo` (both engines, all signed-in users) backs the «Medieinfo» page in the «…» menu of the detail
pages. It is separate from `ItemDetail` so the detail page stays light. Every field the server does not know is `null`.
Server code: `server/src/mediaInfo.ts` (types, helpers, builtin engine) and `server/src/engine/jellyfin/mediaInfo.ts`;
tests in `server/test/mediainfo.test.ts`.

```ts
MediaInfo = {
  id, type: "movie"|"show"|"season"|"episode"|"other", title, showTitle: string|null, seasonNumber, episodeNumber,
  files: MediaInfoFile[],            // one per file / version (movies, episodes, extras); [] for shows and seasons
  episodes: MediaInfoEpisode[]|null, // shows and seasons: the episodes (open each one's medieinfo); else null
  canDelete: boolean,                // admin AND «Tillat sletting av media» (allowMediaDeletion) → «Slett filer»
}
MediaInfoEpisode = { id, title, seasonNumber, episodeNumber, fileCount, size /* bytes */, videoResolution /* "1080p" */ }
MediaInfoFile = {
  id /* = MediaSource.id */, name /* version name, as MediaSource.name */, edition, path, fileName, size /* bytes */,
  container /* "mkv" */, duration /* s */, bitrate /* bit/s */,
  // «Media» summary from the first video track and the default audio track:
  width, height, aspectRatio /* 1.78 */, videoResolution /* "4K"|"1080p"… */, videoFrameRate /* "24p"|"50i" */,
  videoCodec /* "h264" */, videoProfile /* "High" */, audioCodec /* "eac3" */, audioChannels /* "5.1"|"stereo" */, audioProfile /* "LC" */,
  video: MediaInfoVideo[], audio: MediaInfoAudio[], subtitles: MediaInfoSubtitle[],
}
MediaInfoVideo = {
  index /* stream index in the file */, displayTitle /* "1080p (H.264)" */, codec, title, bitrate, bitDepth,
  chromaLocation /* "left" – builtin only */, chromaSubsampling /* "4:2:0", from the pixel format */,
  codedWidth, codedHeight /* builtin only */, colorPrimaries, colorRange, colorSpace, colorTransfer /* "bt709", "tv", "smpte2084" */,
  frameRate /* 23.976 */, width, height, level /* "4.1" (H.264 41, HEVC 153 → "5.1") */, profile, refFrames,
  scanType: "progressive"|"interlaced"|null, hdr /* "SDR"|"HDR10"|"HDR10+"|"HLG"|"Dolby Vision"|"Dolby Vision / HDR10"… */,
  pixelFormat, aspectRatio /* as the file says: "16:9" */, default,
}
MediaInfoAudio = {
  index, displayTitle /* "Engelsk (EAC3 5.1)" */, codec, title, channels, channelLayout /* "5.1(side)" */, bitrate, bitDepth,
  language /* Norwegian name: "Engelsk" */, languageCode /* "eng" */, profile, sampleRate /* 48000 */, default, forced,
}
MediaInfoSubtitle = {
  index, displayTitle /* "Norsk (SRT · SDH)" */, codec /* as stored: "subrip", "PGSSUB" */, format /* "srt"|"ass"|"pgs"|"vobsub"… */,
  title, language, languageCode, hearingImpaired /* SDH */, forced, default, external, textBased,
  source: "embedded"|"external"|"downloaded"|"uploaded", provider /* "opensubtitles" – builtin only */, path /* external file */,
}
```

* **Jellyfin:** `MediaSources[].MediaStreams[]` (10.10/10.11 names: `Codec`, `Profile`, `Level`, `BitDepth`, `BitRate`,
  `PixelFormat`, `ColorPrimaries`, `ColorSpace`, `ColorTransfer`, `ColorRange`, `RefFrames`, `IsInterlaced`, `AspectRatio`,
  `ReferenceFrameRate`/`RealFrameRate`/`AverageFrameRate`, `VideoRangeType`, `ChannelLayout`, `Channels`, `SampleRate`,
  `Language`, `Title`, `IsDefault`, `IsForced`, `IsHearingImpaired`, `IsExternal`, `IsTextSubtitleStream`, `Path`, `Index`).
  Jellyfin has no chroma location or coded size (`null`). Skjold's own subtitle state (downloaded/uploaded, corrected
  language/title) is applied as in the player. Shows/seasons: `/Shows/{id}/Episodes` with `MediaSources`.
* **Builtin:** `media_sources` + `subtitles`. Files scanned before the extra ffprobe fields (colour, chroma, coded size,
  ref frames, scan type, aspect ratio, audio profile/layout/sample rate) existed give `null` until they are scanned again.
* **«Slett filer»** uses the existing `DELETE /api/admin/items/:id/media` (admin, requires `allowMediaDeletion`; Jellyfin:
  `DELETE /Items/{id}`, i.e. all files of the item). Clients show it only when `canDelete` is true and always ask first.

### Trailere og ekstramateriale

| Method | Path | Notes |
|---|---|---|
| GET | `/api/items/:id/extras` | `Extra[]` – local trailers and special features, trailers first. Unknown / hidden item → 404 |

```ts
Extra = { id: string, title: string,
  kind: "trailer" | "behindTheScenes" | "deletedScene" | "featurette" | "interview" | "short" | "other",
  runtime: number | null,     // seconds
  thumbUrl: string | null }   // 16:9 still, null when there is none
```
* **Jellyfin engine:** `GET /Items/{id}/LocalTrailers` + `/Items/{id}/SpecialFeatures` for the user (`ExtraType` → `kind`;
  theme songs/videos and samples are left out). Extras are Jellyfin items: `GET /api/items/:extraId` and
  `POST /api/items/:extraId/playback` work like for a movie (the web plays them on `/play/:id`).
* **Builtin engine:** files next to the movie/show in `trailers/`, `extras/`, `behind the scenes/`, `deleted scenes/`,
  `featurettes/`, `interviews/`, `shorts/` (… `scenes/`, `other/`), and files with a suffix such as `Film (2010)-trailer.mkv`
  (Jellyfin/Plex naming). A movie directly in the library root only gets suffix files that start with its own file name.
  Ids are `bx` + a hash of the path (table `builtin_extras`, runtime from ffprobe, `thumbUrl` always null). They play
  through the normal `/playback` (direct or HLS, no subtitles, no next episode), `/api/items/:id` returns a minimal
  `ItemDetail` with `extraOf` (the movie/show id) and `extraKind`; progress is not stored. Seasons/episodes → `[]`.
* Labels in the clients: «Trailer», «Bak kulissene», «Slettet scene», «Featurette», «Intervju», «Kortfilm», «Ekstra».
* Web: the round film-reel button «Spill av trailer» plays the first local trailer (seasons/episodes: the show's); without
  one it opens `trailerUrl` (YouTube in an in-app `youtube-nocookie.com` player, other addresses in a new tab). It sends
  the window event `skjold:theme-pause` so theme music can fade out.

### Samlinger (collections)

Two kinds, listed together. **Personal** collections belong to one Skjold user (stored by Skjold in the tables
`user_collections` / `user_collection_items`, created at startup by `server/src/collections.ts`; item ids are the ids the
client sees, so they work with both engines). Only the owner sees and edits them – other users get 404.
**Server** collections are Jellyfin collections (BoxSet) and exist only with Jellyfin as the engine: everyone sees them,
only administrators create, rename, delete and change them (403 otherwise). Items are always returned as the user's normal
`ItemSummary` (titles the user can't see – other libraries, the kids filter – are left out).

```ts
CollectionSummary = { id: string, kind: "personal" | "server", name: string, description: string | null,
  count: number,                 // titles in the collection
  posterUrl: string | null,      // the collection's own poster (server) or the first title's
  posters: string[],             // up to 4 poster URLs for the mosaic tile
  canEdit: boolean, updatedAt: string | null,
  contains?: boolean }           // only with ?itemId=: whether that title is in the collection («Legg til i samling …»)
CollectionDetail = CollectionSummary & { items: ItemSummary[] }
```

| Method | Path | Notes |
|---|---|---|
| GET | `/api/collections?itemId=` | `{ collections: CollectionSummary[] /* mine (by name), then the server's */, server: { supported: boolean, canEdit: boolean, reason?: string } }` |
| POST | `/api/collections` | `{ name, description?, kind?: "personal" (default) \| "server" /* admin + Jellyfin */, itemIds?: string[] }` → 201 `CollectionDetail`. Empty name / name over 120 characters → 400; `server` without admin → 403, with the builtin engine → 409 |
| GET | `/api/collections/:id` | `CollectionDetail` (personal: the user's order; server: by year) |
| PATCH | `/api/collections/:id` | `{ name?, description? }` → `CollectionDetail` |
| DELETE | `/api/collections/:id` | deletes the collection (not the titles) → `{ ok: true }` |
| POST | `/api/collections/:id/items` | `{ itemIds: string[] }` – appended at the end, titles already in it are skipped, unknown ids ignored (none found → 404) → `CollectionDetail` |
| DELETE | `/api/collections/:id/items` | body `{ itemIds }` or `?ids=a,b` → `CollectionDetail` |
| PUT | `/api/collections/:id/items` | reorder (personal only, server → 409): `{ itemIds }` first in that order, the rest keep their order after them → `CollectionDetail` |

### Fixing wrong matches / editing metadata (admin)

| Method | Path | Notes |
|---|---|---|
| GET | `/api/items/:id/identify?q=&year=` | search TMDB: `{ tmdbId, title, year, overview, posterUrl /* absolute TMDB url */, type }[]` |
| POST | `/api/items/:id/identify` | `{ tmdbId }` → re-match and refresh, returns `ItemDetail` |
| POST | `/api/items/:id/refresh` | refetch metadata → `ItemDetail` |
| GET | `/api/items/:id/metadata` | the editor («Rediger …»): `MetadataEditor` (see below) |
| PATCH | `/api/items/:id` | `MetadataPatch` – edited fields become locked → `ItemDetail`. 400 with a Norwegian message for invalid values |
| POST | `/api/items/:id/unlock` | `{ fields: string[] }` (same as `PATCH { unlock }`) |
| GET | `/api/items/:id/images/:kind/candidates` | images from the metadata providers: `{ providers: string[], candidates: ImageCandidate[] }` (Jellyfin engine) |
| POST | `/api/items/:id/images/:kind` | `{ url }` → `{ kind, url }`: a candidate `url` is downloaded by the engine; any other address is fetched and checked by Skjold, then uploaded |
| PUT | `/api/items/:id/images/:kind` | raw image body (`Content-Type: image/jpeg\|png\|webp\|gif`, max 20 MB) → `{ kind, url }` |
| GET | `/api/images/remote/:sig?u=` | public preview of a candidate (`thumbUrl`); only signed addresses the server handed out |

```ts
MetadataField = "title" | "sortTitle" | "originalTitle" | "premiereDate" | "year" | "officialRating" | "rating"
  | "studios" | "tagline" | "overview" | "genres" | "tags"
MetadataPatch = {
  title?: string, sortTitle?: string | null, originalTitle?: string | null, year?: number | null,
  premiereDate?: "ÅÅÅÅ-MM-DD" | null,      // «Først tilgjengelig» / «Sendt dato» for episodes
  overview?: string | null, tagline?: string | null, officialRating?: string | null,
  rating?: number | null,                  // 0–10, the community rating the item shows (`rating` in ItemSummary) –
                                           //   not the user's own rating (`/rating`); clients show 0–5 stars (half steps)
  genres?: string[], studios?: string[], tags?: string[],   // tags: Jellyfin engine only
  lock?: MetadataField[],                  // lock without changing (keeps the current value)
  unlock?: MetadataField[],                // wins over the automatic lock of an edited field
  lockAll?: boolean                        // Jellyfin LockData: the engine changes no field of the item on refresh
}
MetadataEditor = {
  fields: MetadataField[],                 // what this item can edit on this engine (movie/show: all; season: title,
                                           //   sortTitle, overview; episode: title, premiereDate, year, overview)
  values: Partial<Record<MetadataField, string | number | string[] | null>>, // current values (premiereDate as ÅÅÅÅ-MM-DD)
  lockedFields: MetadataField[],
  lockAll: boolean | null,                 // null = the engine has no «lås alle» (builtin)
  imageKinds: ("poster" | "backdrop" | "logo" | "thumb")[], // movie/show: poster, backdrop, logo; season: poster;
                                           //   episode: thumb (the still). [] = images can't be changed (builtin)
  ratingOptions: string[]                  // suggestions for officialRating (Jellyfin's parental ratings)
}
ImageCandidate = { url: string /* the provider's address – send it back to POST to choose it */,
  thumbUrl: string /* /api/images/remote/… */, provider: string | null, width: number | null, height: number | null,
  language: string | null /* null = textless */, rating: number | null, votes: number | null }
```

Locks: Skjold keeps every locked field (`jf_locks`) and writes it back after «Oppdater metadata» and «Fiks treff»; fields
Jellyfin can lock itself (`Name`, `Overview`, `Genres`, `Tags`, `Studios`, `OfficialRating`) are also set in
`LockedFields`. Images (Jellyfin engine, admin): choosing a candidate calls Jellyfin's `RemoteImages/Download`; uploads and
typed addresses are sent to `POST /Items/{id}/Images/{type}` (base64). A new backdrop is moved first so it becomes the main
one. Typed addresses must be `http(s)`, may not point to local/private networks (checked on every DNS lookup and redirect),
must be an image and at most 20 MB. The response `url` carries `?v=<tag>` so clients don't show the cached old image.
The builtin engine edits the same fields except `tags`, has no `lockAll` and answers 501 on the image routes.

## Playback

`POST /api/items/:id/playback` body:
```ts
{ mediaSourceId?: string, quality?: QualityId /* default original */, startPosition?: number,
  audioIndex?: number, subtitleId?: string | null, burnSubtitles?: boolean,
  device: DeviceProfile,
  noDirectPlay?: boolean,   // the client could not play the direct file → HLS (remux / transcode)
  forceTranscode?: boolean,  // the client could not play the HLS stream either → full transcode, H.264 + AAC in MPEG-TS
  resume?: { rewind?: number /* s, 0–60 */, party?: boolean } | true } // valgfritt, se «Startposisjon på serveren» under
DeviceProfile = { name: string, /* "web" | "ios" | "tvos" | "macos" | "android" | "androidtv" */
  containers: string[],   // direct-play containers e.g. ["mp4","mov","m4v"] (+"mkv","webm" on android)
  videoCodecs: string[],  // "h264","hevc","av1","vp9"
  audioCodecs: string[],  // "aac","mp3","ac3","eac3","opus","flac"
  maxHeight?: number, supportsHdr?: boolean,
  // Optional, more exact (the web client sends them, from canPlayType / MediaSource.isTypeSupported):
  directPlay?: { container: string /* "mp4,m4v,mov" */, videoCodecs: string[], audioCodecs: string[] }[],
                          // direct play only when container + video + audio codec are in ONE entry
  hlsVideoCodecs?: string[], hlsAudioCodecs?: string[], // what the HLS player decodes (default videoCodecs / audioCodecs)
  videoRangeTypes?: string[] } // HDR formats the display shows, Jellyfin names: "SDR","HDR10","HDR10Plus","HLG","DOVI",
                          // "DOVIWithHDR10","DOVIWithHLG","DOVIWithSDR",… (Apple: from AVPlayer.availableHDRModes)
```
* `videoRangeTypes` (Jellyfin mode, only with `supportsHdr: true`): becomes a `VideoRangeType` condition per codec (hevc, av1),
  so a remux keeps Dolby Vision (`dvh1`) when the list has `DOVI`, and a DV profile the client lacks (e.g. profile 7 →
  `DOVIWithEL`) is remuxed as HDR10 («Dolby Vision → HDR10», method `remux`). Without the field all HDR is accepted (old behaviour).
* `direct` is only answered when the server agrees the client can open the file (container + codecs). An empty
  `containers` list means no direct play (Jellyfin reads an empty container as «any»).
* A client that asks for the same file again and again without ever reporting `start` (`/api/playback/progress`) gets
  HLS from the third attempt within 30 s. The web client falls back by itself: direct fails → `noDirectPlay`, the HLS
  stream fails (or shows no picture / plays no sound) → `forceTranscode`; then the error is shown.
* **Startposisjon på serveren (`resume`, valgfritt):** med `resume` finner serveren startposisjonen selv fra den lagrede
  posisjonen, så klienten kan be om avspilling med en gang i stedet for å hente elementet (`GET /api/items/:id`) først.
  Reglene er de samme som «Spol tilbake når du fortsetter» i web-spilleren (`resumeStart` i `web/src/player/comfort.ts`):
  en lagret posisjon teller når tittelen ikke er sett ferdig og posisjonen er over 30 s; uten `startPosition` startes det
  `rewind` sekunder før den; en `startPosition` innen 2 s fra den lagrede («Fortsett fra …») får også `rewind`; en annen
  `startPosition` (og alltid med `party: true`, «Se sammen») brukes som den er. `resume: true` = `{ rewind: 0 }`. Svaret
  har startposisjonen i `startPosition` som før – klienten starter der. Uten `resume` er alt som før (`startPosition`
  eller 0). En eldre server overser feltet og starter ved `startPosition` (eller 0).
* `mediaSourceId` som ikke finnes (lenger) gir den første kilden – en klient kan sende den huskede «Versjon» uten å slå
  den opp først.
* Jellyfin mode, raskere start: PlaybackInfo, mediesegmentene og neste episode hentes samtidig. Kan klienten ikke åpne
  filen direkte (container + kodeker, samme sjekk som under), spørres Jellyfin uten direkteavspilling med en gang i
  stedet for to ganger. Loggen («playback (jellyfin)») har `ms` (hele forespørselen) og `playbackInfoMs`.
* Jellyfin mode, spoling i HLS: segmentforespørslene til en økt går til Jellyfin én om gangen. Avbryter spilleren
  forespørselen etter det sist leverte segmentet (vanlig når den spoler mens neste segment lastes), slippes neste
  forespørsel til med en gang; et avbrutt hopp får inntil 2 s til å fullføre en ffmpeg-omstart i Jellyfin.
* Jellyfin mode: when ffmpeg fails in Jellyfin (HLS request answered 5xx), Skjold writes ffmpeg's error from Jellyfin's
  transcode log to its own log and classifies it: `hardware` (the error lines name VAAPI/QSV/NVENC, `hwupload`/`hwmap`,
  `Device creation failed`, `No VA display` …), `source` (HTTP 403/404, network – e.g. an IPTV source), `stopped`
  (only the statistics line / «Exiting normally» / signal 15) or `other`. Only `hardware` counts: the first one retries
  with hardware coding, a second within 10 minutes switches Jellyfin to software coding (warning + alert with
  `data.action = "hw-fallback"`, `GET /api/engine/status` and `GET /api/admin/system` → `hwFallback`) and retries.
  The alert's «Årsak» is the first relevant error line, never the statistics line. VAAPI/QSV without `/dev/dri` falls
  back at start. The fallback ends with `POST /api/engine/hw-fallback/reset` («Slå på maskinvarekoding igjen»), when
  `hwAccel` / `vaapiDevice` / `hwEncoding` are changed, or when the server restarts. Otherwise the segment gets
  `502 { error: "Omkodingen feilet på serveren (ffmpeg: …)" }` (`"Kilden svarte ikke (ffmpeg: …)"` for a source error).
Response:
```ts
PlaybackInfo = { sessionId: string, method: "direct" | "remux" | "transcode",
  url: string,          // direct: /api/stream/:sourceId ; else HLS master /api/hls/:sessionId/master.m3u8
  isHls: boolean, duration: number, startPosition: number,
  mediaSourceId: string, quality: QualityId,
  audioTracks: AudioTrack[], subtitleTracks: SubtitleTrack[],
  selectedAudioIndex: number | null, selectedSubtitleId: string | null,
  subtitleBurnedIn: boolean,      // image subtitle burned into the video – don't render it client side
  segments: MediaSegment[],
  nextEpisode: ItemSummary | null,
  transcodeReasons: string[],     // human readable (Norwegian), e.g. "lydkodek dts støttes ikke"
  trickplayUrl: string | null,   // deprecated, always null – use `trickplay`
  trickplay: Trickplay | null }
Trickplay = { interval: number /* seconds between thumbnails */, width: number, height: number /* one thumbnail */,
  columns: number, rows: number /* thumbnails per sheet */, count: number /* total thumbnails */,
  sheetUrl: string /* template with {index}: "/api/trickplay/<itemId>/<width>/{index}.jpg" – sheet n holds thumbnails n*columns*rows … */ }
```
* HLS playlists are VOD with full duration, seeking works anywhere (server restarts the encoder at the requested segment).
* Changing audio track / quality / burned-in subtitles = call `/playback` again with `startPosition` = current time.
* Text subtitles are always delivered as side-loaded WebVTT (`SubtitleTrack.url`) – never burned unless image-based.
* `DELETE /api/hls/:sessionId` when the player closes (server also reaps idle sessions after 60 s).

### Casting (AirPlay / Chromecast)

The phone is the remote, the TV fetches the stream by itself. Extra request fields on `POST /api/items/:id/playback`:
```ts
{ castTarget?: "chromecast" | "airplay",   // or device.name = "cast" (Chromecast / Google TV)
  subtitleDelivery?: "sidecar" | "hls",     // "hls": text subtitles as WebVTT renditions inside the master playlist
  sameNetwork?: boolean,                    // phone is on the server's LAN → castUrl uses the LAN address
  castQueued?: boolean }                    // a queued episode (not playing yet) – not counted as an active transcode
```
* `castTarget` never gives `method: "direct"` (the receiver can't send auth headers – HLS URLs are capabilities); a direct
  file is remuxed to HLS instead (AVPlayer on Apple TV handles HLS best). Cast sessions live 12 h without requests (queued
  episodes are fetched by the TV later).
* `cast` profile (default when `castTarget: "chromecast"`): H.264 High ≤ 4.1, ≤ 1080p, SDR, HEVC only if the client lists
  it in `device.videoCodecs`, AAC/MP3 + AC-3/E-AC-3 passthrough (then fMP4 segments). `device.maxH264Level` (41 = 4.1)
  is a general DeviceProfile field.
* Image subtitles (PGS/VobSub) are burned in (`subtitleBurnedIn`, forces a transcode) – also when casting.
* `subtitleDelivery: "hls"`: master playlist gets `#EXT-X-MEDIA:TYPE=SUBTITLES,GROUP-ID="subs",…,URI="sub-<id>.m3u8"`
  for every text subtitle (selected one `DEFAULT=YES`) and `SUBTITLES="subs"` on the variant. Each rendition is a WebVTT
  playlist with one segment for the whole duration (`sub-<id>.hls.vtt`, offset and edits applied, `X-TIMESTAMP-MAP`).
  Engine mode: Jellyfin's `SubtitleMethod=Hls` (selected text subtitle + the other text tracks; Skjold cue edits are not
  applied there), image subtitles `SubtitleMethod=Encode`.

Extra response fields (absolute URLs – the receiver fetches them itself):
```ts
{ castTarget: "chromecast" | "airplay" | null, subtitleDelivery: "sidecar" | "hls",
  castBaseUrl: string,          // e.g. "http://192.168.1.10:7979" – make posterUrl etc. absolute with this
  castUrl: string | null,       // absolute HLS master URL (null for direct play)
  hlsSegmentFormat: "ts" | "fmp4" | null, // Cast: hlsSegmentFormat / hlsVideoSegmentFormat
  castSubtitles: { id, language, title, forced, url /* absolute sidecar WebVTT, no auth, CORS */ }[] }
```
Base URL (`chooseCastBase`): the request's origin, except – the TV is always on the local network –
the LAN address (see «Lokal adresse» below) when the phone says `sameNetwork` and uses a non-LAN address, or when the
origin is a VPN/CGNAT address (100.64.0.0/10, Tailscale `fd7a:115c:a1e0::/48`, `*.ts.net`; no LAN address known → the
remote address, else the origin), or localhost. A public origin without `sameNetwork` is kept (casting away from home). Capability files: `/api/hls/:sid/sub-<id>.m3u8 | .hls.vtt | .vtt`
(engine mode: `/api/engine/s/:key/skjold-subs/<id>.vtt`). `/api/hls/*`, `/api/engine/s/*`, `/api/images/*`, `/api/trickplay/*`
answer CORS preflights (`OPTIONS` 204, `Access-Control-Allow-Origin: *`, `Range` allowed) for the Default Media Receiver.
Progress: the phone reports `/api/playback/progress` with the receiver's position and the cast session id (segments come
from the TV's IP – sessions are matched by id only). If the phone goes silent for > 45 s, the builtin engine keeps
«Fortsett å se» moving from the TV's segment requests.

| Method | Path | Notes |
|---|---|---|
| GET | `/api/stream/:sourceId` | raw file, supports HTTP Range. `?download=1` sets Content-Disposition |
| GET | `/api/hls/:sessionId/master.m3u8` / `index.m3u8` / `seg-:n.ts` | |
| POST | `/api/playback/progress` | `{ itemId, sessionId?, position: number, paused: boolean, event?: "start"\|"progress"\|"stop" }` – every ~10 s and on pause/stop. Position ≥ 90 % (or inside credits segment) marks played. |

## Media segments (intro / credits)

`commercial` = a commercial break (several per item are allowed): from Jellyfin's media segments (type Commercial, e.g.
a segment provider plugin or recorded TV) or set by hand with `PUT /segments`. Skjold's own detection finds only
intro / recap / credits / preview.

| Method | Path | Notes |
|---|---|---|
| GET | `/api/items/:id/segments` | `MediaSegment[]` |
| PUT | `/api/items/:id/segments` | `{ segments: { type, start, end }[] }` replaces manual segments (admin) |
| POST | `/api/items/:id/detect-segments` | show / season / episode; queues detection → `{ taskId }` |

Detection: audio fingerprints (Chromaprint) of the first 25 % (max 10 min) and last 6 min of every
episode in a season are compared pairwise; the longest shared region is the intro / credits.
Chapter names ("Intro", "Opening", "Credits", "End Credits") are also used.

## Subtitles

| Method | Path | Notes |
|---|---|---|
| GET | `/api/subtitles/:id.vtt` | WebVTT with offset applied. `?offsetMs=` overrides stored offset |
| GET | `/api/subtitles/:id.srt` | SRT export (for offline use) |
| GET | `/api/subtitles/:id/cues` | `{ cues: { index, start, end, text }[] }` |
| PUT | `/api/subtitles/:id/cues` | `{ cues: [...] }` saves an edited copy (original kept) |
| PATCH | `/api/subtitles/:id` | `{ offsetMs?, language?, title?, forced? }` |
| DELETE | `/api/subtitles/:id` | only downloaded/uploaded; or `?revert=1` removes edits |
| GET | `/api/items/:id/subtitles/search?language=nor,eng` | online providers: `{ provider, id, language, release, downloads, rating, hearingImpaired, fileName }[]` |
| POST | `/api/items/:id/subtitles/download` | `{ provider, id }` → `SubtitleTrack` |
| POST | `/api/items/:id/subtitles` | upload: `{ fileName, language, content /* srt/vtt/ass text */ }` → `SubtitleTrack` |

## Offline downloads

| Method | Path | Notes |
|---|---|---|
| GET | `/api/downloads/presets` | the travel choices: `[{ id: "original"\|"high"\|"medium"\|"small", label, hint, quality }]` – Original / Høy (1080p, `1080p-8`) / Middels (720p, `720p-3`) / Liten (480p, `480p-1`) |
| GET | `/api/downloads/estimate?itemId=&quality=` | `{ itemId, quality, count, bytes \| null }` – space needed for a film, episode, season or show (Original = the file; else bitrate × length, never more than the file) |
| POST | `/api/downloads` | `{ itemId, quality: preset id \| QualityId, audioIndex?, deleteWatched? }` → `DownloadJob`. `original` = no conversion. Unknown quality → `400`. Item may be season/show → one job per episode (`DownloadJob[]`). `deleteWatched` defaults to the user's `downloadsDeleteWatched` |
| GET | `/api/downloads` | jobs of current user (the queue: `queued` → `processing` with `progress` → `ready`) |
| GET | `/api/downloads/:id` | `DownloadJob = { id, itemId, quality, preset: "original"\|"high"\|"medium"\|"small"\|null, deleteWatched, status: "queued"\|"processing"\|"ready"\|"failed", progress: 0..1, size: number\|null, error, fileUrl: string\|null, item: ItemSummary, subtitles: SubtitleTrack[] }` |
| PATCH | `/api/downloads/:id` | `{ deleteWatched: boolean }` → `DownloadJob` |
| GET | `/api/downloads/:id/file` | MP4 (H.264/AAC, faststart), Range supported |
| DELETE | `/api/downloads/:id` | |

**Nedlasting for reise («fly eller hytte»):** the clients show the four travel choices first (with the estimate) and the other
qualities under «Velg nøyaktig kvalitet». In Jellyfin mode **Jellyfin transcodes** the smaller qualities (progressive H.264/AAC
stream at the chosen height and bitrate); Skjold only copies it into an MP4 with faststart. If Jellyfin's transcode fails, Skjold
converts the file itself. Original files that already play everywhere are served as they are.

**«Slett etter sett»** (`deleteWatched`, default from the preference `downloadsDeleteWatched`): when the user has watched the title
(progress marks it played, «Merk som sett» on the film or episode, or a stop after it was played) the server deletes the job and its converted file. The
apps delete their local copy when playback of a downloaded title stops at ≥ 90 % or inside the credits. Web: the Downloads page
shows space used, the queue and a switch per file.

Apple and Android store file + `.srt`/`.vtt` subtitles + item JSON + images locally (web saves the file with «Lagre fil»), and reports progress
with `/api/playback/progress` when back online (queue offline progress events).

## Images

`GET /api/images/items/:id/:kind?w=` with kind `poster | backdrop | logo | thumb` and
`GET /api/images/people/:id?w=`. Cached on the server. `w` is a width hint (e.g. 300, 780, 1280).
The URLs the server hands out carry the image version: `…/poster?v=<tag>`. When `v` matches the current image the
response is `Cache-Control: public, max-age=31536000, immutable` (a new image gets a new URL); without `v`, or with an
old one, it is `private, max-age=300, stale-while-revalidate=86400`. Clients add `w=` to the URL as it is (it may
already contain `?`).

JSON responses are compressed (`br`/`gzip`, `Accept-Encoding`) from 1 KB. `GET /api/home` is cached per user for 30 s
and served from the cache while it is rebuilt (up to 10 min); any POST/PUT/PATCH/DELETE from the user makes it stale
(an admin's for everyone, except `/api/playback/*`), so the next request waits for fresh data.

## Admin

| Method | Path | |
|---|---|---|
| POST | `/api/libraries` | `{ name, type, paths }` |
| PATCH/DELETE | `/api/libraries/:id` | |
| POST | `/api/libraries/:id/scan` | `?full=1` re-probes everything → `{ taskId, label? }`. Jellyfin: the scan row («Skanner Serier») is in `/api/tasks` before the response is sent |
| GET | `/api/libraries/changes` | all users → `{ version, changedAt, summary }`. `version` changes when the library got something new (or lost something) – compare for equality only; it never goes backwards after a restart. Bumped by a finished scan that found something (`scanTracker.ts`, builtin `library/scanner.ts`) **and** by the Jellyfin watch (`server/src/engine/jellyfin/newItemsWatch.ts`): every 30 s one cheap query per movie/TV library (newest Movie/Series/Episode by `DateCreated`, `Limit=1`, plus `TotalRecordCount`), so items Jellyfin adds on its own (real-time monitoring, Sonarr/Radarr asking Jellyfin to refresh, Jellyfin's scheduled scans) are announced too. Before the bump, genres and «Anbefalt» are rebuilt. `summary`: «Serier: 1 ny (Severance)», «Filmer: 2 nye (Dune (2021), Arrival (2016))», «Filmer: 1 fjernet». The watch is silent while Jellyfin is not ready and only starts from `admin/index.ts`. Clients reload quietly (what is shown stays until the new data is in, scroll position kept): web every 15 s while the tab is visible, right away when it becomes visible again, never while hidden (new cards in a row fade/rise in once); iPhone, iPad, Apple TV (`ActivityModel`), Mac (`MacShell`) and Android (phone Hjem, TV rows) every 30 s while in the foreground (`server/src/libraryChanges.ts`) |
| GET | `/api/fs?path=` | browse server folders `{ path, parent, dirs: string[] }` |
| GET/PATCH | `/api/settings` | `{ serverName, tmdbApiKey, openSubtitlesApiKey, openSubtitlesUsername, openSubtitlesPassword, metadataLanguage, remoteUrl, hwAccel: "none"\|"vaapi"\|"qsv"\|"nvenc"\|"videotoolbox", transcodeThreads, segmentDetection: bool }` (secrets returned masked). Admin options: see «Administrasjon» below – PATCH is validated (400 with a Norwegian message) |
| GET/POST/DELETE | `/api/users`, `/api/users/:id` | `{ username, password, isAdmin }` |
| GET | `/api/tasks` | `{ id, type, kind, label, item, title, progress, status, startedAt, finishedAt, error, result?, newItems?, source? }[]` running/recent background tasks – see «Aktivitet» below |
| GET | `/api/sessions` | active playback sessions |

#### Aktivitet (`GET /api/tasks`)

The activity button in the web top bar (ring around the icon while something runs). Running first, then queued, then
finished (last 50 of Skjold's own, Jellyfin's from the last 24 h).

| Field | |
|---|---|
| `kind` | stable type: `scan`, `metadata`, `segments`, `trickplay`, `chapters`, `keyframes`, `subtitles`, `theme`, `livetv`, `download`, `free-download`, `arr-download`, `maintenance`, `cleanup`, `plugins`, `jellyfin` (unknown Jellyfin task) … |
| `label` | Norwegian text: «Skanner Serier», «Finner intro og rulletekst», «Lager forhåndsbilder», «Laster ned (Radarr)» … Unknown Jellyfin tasks keep Jellyfin's name |
| `item` | what is being processed now, e.g. «Suits – Sesong 6», «Dune (2024)»; `null` when not known (Jellyfin's scheduled tasks don't say) |
| `progress` | 0–1 (0 = unknown, show a spinner). Jellyfin: `CurrentProgressPercentage`; scans: see below |
| `result` | finished scans only: «Serier: 3 nye (The Blacklist S11 E3 …)», «Filmer: 1 ny (Dune (2021))» or «Ingen nye filer» |
| `newItems` | scans: new movies + episodes so far (running) / in total (finished) |
| `source` | scans: who started it – `manual` (button), `auto` (Skjold's folder check), `periodic` (safety full scan), `arr` (Sonarr/Radarr/Gratis filmer), `jellyfin` (Jellyfin's own schedule) |

**Skanninger (Jellyfin, `server/src/engine/jellyfin/scanTracker.ts`).** Jellyfin only reports a full scan as a scheduled
task; a single-library scan (`/Items/{id}/Refresh`) and a partial scan (`/Library/Media/Updated`) are invisible, and
nothing says which folder is being scanned. Skjold therefore tracks every scan it starts (and adopts Jellyfin's own
«Scan Media Library»): every 3 s it reads `VirtualFolders.RefreshStatus/RefreshProgress`, the task's progress and
recently added items (`/Items?ParentId=<lib>&SortBy=DateCreated&SortOrder=Descending&MinDateCreated=<start>`).
Running: one row per library, `id: "jf:scan:<n>:<libraryId>"`, `kind: "scan"`, `label: "Skanner Serier"`, `item`:
the latest find («Fant: The Blacklist · S11 E3»), else the folder name when only one folder changed («The Blacklist»).
Done when Jellyfin has been idle for two rounds and nothing new arrived for a while; then one row `id: "jf:scan:<n>"`,
`status: "done"`, `label: "Skanning ferdig"`, `item` = `title` = `result`, kept for 15 min. New items are counted from
the finds and from the number of movies + episodes before/after (in case «date added» is older than the scan). When
something new was added, «Anbefalt» is rebuilt and `/api/libraries/changes` bumps. The Mac app reads `title`,
`progress`, `status` only – those stay meaningful.

Sonarr/Radarr downloads (`id: "arr:<kind>:<id>"`) come from the last poll of the queue watcher (every 60 s while the
queue is not empty) – the endpoint never calls Sonarr/Radarr itself.

---

## Innlogging uten passord (v2)

`GET /api/system/info` gets `auth: { passkeys: boolean, deviceLogin: boolean, skjoldId: { enabled: boolean, label: string } }`
and `engine: { mode: "builtin" | "jellyfin", version: string | null }`. `skjoldId.enabled` is true only when the admin has set
client ID and secret (the issuer defaults to Skjold-hjem) – clients hide «Logg inn med Skjold» otherwise.
Public (no token): `device/start`, `device/poll`, `device/qr.svg`, `passkey/login/*`, `skjold/start`, `skjold/callback`, `exchange`,
`skjold/token-exchange` (see «Skjold Cloud»).
Abuse limits (in memory, per IP unless noted): 20 code starts / 10 min and max 5 pending codes per IP; 20 wrong codes / 10 min per
approving user; 10 failed passkey verifications / 5 min; 20 failed exchanges / 5 min. Over the limit → `429 { error }`.

### Logg inn med kode / QR (TV, ny telefon, nettleser)
Like Jellyfin Quick Connect / Netflix TV sign-in. The *new* device shows a code + QR, an already signed-in device approves.

| Method | Path | Auth | Body / response |
|---|---|---|---|
| POST | `/api/auth/device/start` | public | `{ deviceName, deviceType }` → `{ code: "K7Q4MX", displayCode: "K7Q-4MX", qrUrl: "<base>/link?code=K7Q4MX", pollToken, interval: 2, expiresAt }` (code: 6 chars from `ABCDEFGHJKMNPQRSTUVWXYZ23456789`, valid 10 min) |
| GET | `/api/auth/device/poll?pollToken=` | public | `{ status: "pending" \| "approved" \| "denied" \| "expired", token?, user? }` – `approved` carries `token` + `user` **once**; later polls (and unknown tokens) say `expired` |
| GET | `/api/auth/device/qr.svg?code=` | public | SVG QR code of `qrUrl` for clients that can't draw QR codes themselves |
| GET | `/api/auth/device/:code` | user | `{ code, displayCode, deviceName, deviceType, createdAt, expiresAt, ip, status }` – shown on the approving device (`:code` accepts `K7Q-4MX`, any case) |
| POST | `/api/auth/device/:code/approve` · `/deny` | user | `{ ok: true }` – the new device signs in as the approving user. 404 = unknown/expired, 409 = already handled |

Web route `/link` (optionally `/link?code=…`): enter/confirm a code (also in the avatar menu and under Konto). Apps: «Koble til en enhet» (scan QR or type code).
`qrUrl` uses `remoteUrl` when set, else the request origin (`X-Forwarded-Proto`/`X-Forwarded-Host`/`CF-Visitor` respected).

### Passkeys (WebAuthn)
RP ID = hostname the web client is served from (needs HTTPS, or `localhost`); expected origin `https://<host>` (plus any
`http://localhost:<port>` when the RP ID is `localhost`, for dev servers). Discoverable credentials (resident keys), so no username
is needed. Challenges are stored server-side for 5 min and are single use. Native apps use passkeys through the browser flow below
(ASWebAuthenticationSession / Custom Tabs), so no associated-domains entitlement is needed per server.

| Method | Path | Auth | |
|---|---|---|---|
| POST | `/api/auth/passkey/register/options` | user | → `PublicKeyCredentialCreationOptionsJSON` |
| POST | `/api/auth/passkey/register/verify` | user | `{ response, name }` → `Passkey` (empty `name` → provider name from the AAGUID, else «Passkey») |
| GET | `/api/auth/passkeys` | user | → `Passkey[]` |
| PATCH | `/api/auth/passkeys/:id` | user | `{ name }` → `Passkey` (rename) |
| DELETE | `/api/auth/passkeys/:id` | user | |
| POST | `/api/auth/passkey/login/options` | public | `{ username? }` → `{ challengeId, options: PublicKeyCredentialRequestOptionsJSON }` |
| POST | `/api/auth/passkey/login/verify` | public | `{ challengeId, response, deviceName, deviceType }` → `AuthResponse` |

`Passkey = { id, name, createdAt, lastUsedAt, backedUp: boolean /* synced passkey */, provider: string | null /* e.g. "iCloud-nøkkelring" */ }`

### Logg inn med Skjold (Skjold-ID, OIDC mot Skjold-hjem)
Server-side OIDC client (authorization code + PKCE S256 + `state` + `nonce`, `openid-client` v6) against Skjold-hjem
(`https://hjem.skjold-lab.com`, the default issuer) – or any OIDC issuer the admin configures. Settings (admin, `GET/PATCH /api/settings`):
`skjoldIdIssuer` (default `https://hjem.skjold-lab.com`), `skjoldIdClientId` (`skjold_…`), `skjoldIdClientSecret` (`skh_…`, **write-only**:
GET never returns it, only `skjoldIdHasSecret: boolean`), `skjoldIdAutoCreateUsers` (default false), `skjoldIdLabel`
(default «Logg inn med Skjold»), `skjoldIdScopes` (default `openid profile email`). Env defaults: `SKJOLD_ID_ISSUER`, `SKJOLD_ID_CLIENT_ID`,
`SKJOLD_ID_CLIENT_SECRET`. `auth.skjoldId.enabled` is true only when client ID **and** secret are set.
Users link their Skjold account under Konto; a link is `(issuer, sub) → user` (`sub` is stable; one Skjold account per user per issuer).

| Method | Path | Auth | |
|---|---|---|---|
| GET | `/api/auth/skjold/start?redirect=<target>&link=0\|1&format=json&passkey=1` | public (link=1 needs `token`) | 302 → `<issuer>/oauth/authorize`; `format=json` returns `{ url }` instead (so errors can be shown inline); `passkey=1` adds `login_hint=passkey` (universal Skjold passkey, see below) |
| GET | `/api/auth/skjold/callback` | public | 302 → `<target>?code=<one-time>` (or `?error=<Norwegian message>`); link mode → `<target>?linked=1` |
| GET | `/api/auth/skjold/link` | user | `{ linked: false }` or `{ linked: true, issuer, sub, email, name, picture, createdAt, lastLoginAt }` |
| DELETE | `/api/auth/skjold/link` | user | unlink |
| GET | `/api/auth/skjold/config` | admin | `{ redirectUri, redirectUriAllowed, defaultIssuer, enabled, label }` – the redirect URI to register |
| POST | `/api/auth/skjold/test` | admin | discovery + JWKS → `{ ok, issuer, authorizationEndpoint, tokenEndpoint, keys }` or `502 { error }` (Norwegian) |

Sign-in: an existing link → that user; no link and `skjoldIdAutoCreateUsers` → a new non-admin user (username from
`preferred_username` / e-mail / `name`, made unique) is created and linked; otherwise the error is
«Kontoen er ikke koblet til en bruker – logg inn og koble den under Konto». Default targets: `/` (sign-in), `/settings?tab=account` (link).
Same-origin path targets return to the origin the flow *started* on, even when the callback runs on `remoteUrl`.

**Universell Skjold-passkey** (`docs/UNIVERSELL_PASSKEY.md` i skjold-repoet). Når serveren er koblet til Skjold Cloud
(OIDC-klienten kom fra koblingen, eller utstederen har scopet `skjold.godkjenn`), gir `GET /api/system/info`
`auth.skjoldId.passkey: true` og `auth.skjoldId.passkeyAccountUrl: "<cloud>/konto/?side=sikkerhet"`. «Logg inn med passkey»
går da til `/api/auth/skjold/start?passkey=1`, og authorize-adressen får `login_hint=passkey`: Cloud starter Face ID / Touch ID
med en gang. Apple og Android åpner `/api/auth/skjold/start?redirect=skjold://auth&passkey=1` direkte i
`ASWebAuthenticationSession` / Custom Tabs. Andre utstedere får aldri hintet. De lokale passkeyene (`/api/auth/passkey/*`)
virker fortsatt, som reserve for servere uten Cloud.

**Contract with Skjold-hjem (what the server does)**
* Discovery `<issuer>/.well-known/openid-configuration` (cached 1 h); JWKS `<issuer>/.well-known/jwks.json`.
* `/oauth/authorize`: `response_type=code`, `scope=openid profile email`, `state`, `nonce`, `code_challenge` + `code_challenge_method=S256`.
  The redirect back carries `code`, `state`, `iss`; `iss` must equal the issuer (RFC 9207), `state` must match a stored, unexpired (10 min) flow.
* `/oauth/token`: `grant_type=authorization_code`, `code`, `redirect_uri` (same as in authorize), `code_verifier`; client auth
  `client_secret_post` (Skjold-hjem also accepts basic). Codes are single use and valid 2 min (`invalid_grant` → «prøv igjen»).
  Response `{ access_token, id_token, token_type, expires_in, scope }` – no refresh token is used or stored.
* `id_token`: signature verified against the JWKS with **ES256** (the algorithm is taken from
  `id_token_signing_alg_values_supported`, ES256 preferred); `iss`, `aud` = client ID, `exp`, `iat`, `nonce` validated.
  Claims used: `sub` (link key), `email`, `name`, `picture` (https only). `/oauth/userinfo` is called only if `email`/`name` are missing.
* No `end_session_endpoint`: signing out of Skjold Media doesn't sign out of Skjold-hjem.
* Every server-to-server response (discovery, JWKS, token, userinfo) must be JSON. Cloudflare Access may answer with an HTML login page
  until the owner adds a bypass; that fails with «Skjold-hjem svarte ikke med JSON på <path> … – Cloudflare Access må slippe gjennom
  /oauth/token og /.well-known/».
* **Redirect URI to register** at hjem.skjold-lab.com/konto → «Tilkoblede apper» → «Dine apper»:
  **`<server>/api/auth/skjold/callback`**, e.g. `https://media.example.no/api/auth/skjold/callback`, where `<server>` is the
  «Ekstern adresse» (`remoteUrl`) when set, else the address the browser used. Skjold-hjem only accepts https, or http to a local
  address (private IP, `*.local`, `*.lan`, `localhost`, dot-less host), and no fragment – the admin page shows the exact value with a
  copy button and warns when it wouldn't be accepted.
* `?error=access_denied` from the issuer is shown as «Innloggingen ble avbrutt».

### One-time exchange codes
| Method | Path | Auth | |
|---|---|---|---|
| POST | `/api/auth/exchange` | public | `{ code, deviceName, deviceType }` → `AuthResponse` (codes live 60 s and are single use; trying an expired code also deletes it) |
| POST | `/api/auth/exchange/new` | user | → `{ code, expiresAt }` – mints a code for the signed-in user (used by the web for the app flow) |

### App sign-in through the browser (passkey or Skjold-ID)
Apps open `<server>/auth/app?redirect=skjold://auth&deviceName=…` in ASWebAuthenticationSession (Apple) or a Custom Tab
(Android). The web page offers passkey / Skjold-ID / password (or «Fortsett som <bruker>» when the browser is already signed in),
then redirects to `skjold://auth?code=<one-time>`; the app calls `POST /api/auth/exchange`. The temporary browser session is
revoked again. Cancel (back button) → `skjold://auth?error=cancelled`. Allowed redirect targets: `skjold://…` and same-origin
paths (or absolute URLs on the request origin / `remoteUrl`). The web's own Skjold-ID return page is `/auth/callback?code=…&next=/`.

### Tables (created at startup by `server/src/passwordless/core.ts`)
`device_logins`, `exchange_codes` (sha256 of the code, `via`), `passkeys`, `webauthn_challenges`, `oidc_states`, `skjold_id_links`.

## Skjold Cloud (kobling, fjerntilgang, brukere)

Pairs the server with Skjold-hjem (`https://hjem.skjold-lab.com`) without copying client IDs, secrets or addresses – contract
with hjem in `docs/SKJOLD-CLOUD.md` (A, B3, D, F). Code: `server/src/cloud/` (`pairing.ts`, `tunnel.ts`, `members.ts`,
`tokenExchange.ts`), routes in `server/src/routes/cloud.ts` and `server/src/routes/avatars.ts`.
Env: `SKJOLD_CLOUD_URL` (default `https://hjem.skjold-lab.com`), `SKJOLD_LOCAL_URLS` (comma list of LAN addresses sent to hjem,
overrides everything – see «Lokal adresse» under Administrasjon; optional, Skjold learns the address itself), `CLOUDFLARED_PATH`.
`GET /api/system/info` → `auth.skjoldId.appClientId: "skjold-media-app"` and `auth.cloud: { paired: boolean }`.

### Pairing (QR + code)
`PairStart = { pairingId, userCode: "WDJB-MJHT", verificationUri, verificationUriComplete, qrSvg: "<svg…>" /* QR of verificationUriComplete */, expiresAt, interval }`
`PairStatus = { status: "pending" | "approved" | "denied" | "expired" | "error", message?, account?: { sub, email, name, picture }, expiresAt, token?, user? }`

| Method | Path | Auth | |
|---|---|---|---|
| POST | `/api/cloud/pair/start` | admin | → `PairStart`. The server calls hjem A1 (name, version, port, `urls.remote` = remoteUrl, `urls.local` = LAN addresses + the address the admin used, `redirect_uris` = `<url>/api/auth/skjold/callback` for each allowed URL) and polls A3 in the background (interval, `slow_down` +5 s, `expired_token`, `access_denied`) |
| GET | `/api/cloud/pair/:pairingId` | admin | → `PairStatus` |
| DELETE | `/api/cloud/pair/:pairingId` | admin | stop polling |
| POST | `/api/setup/cloud/start` | public, only while no users exist (409 after) | `{ serverName? }` → `PairStart` (10 / 10 min per IP) |
| GET | `/api/setup/cloud/:pairingId` | public (the pairing id is 256 random bits) | → `PairStatus`; `approved` carries `token` + `user` (the new admin) **once** |
| DELETE | `/api/setup/cloud/:pairingId` | public | stop polling |

On approval the server stores `cloudServerId`, `cloudServerSecret` (**never returned** by any GET, not settable through
`PATCH /api/settings`), `cloudAccount`, `cloudPairedAt`, fills `skjoldIdIssuer` / `skjoldIdClientId` / `skjoldIdClientSecret`
(unless hjem sent `oidc: null`) and links the admin who paired to the Skjold account (`skjold_id_links`, issuer + sub).
Setup mode creates the first admin from the Skjold account (username from e-mail/name, unique; no password – `hasPassword: false`,
password sign-in off until one is chosen under Konto, where no current password is needed), sets `serverName` if given.
Re-pairing always creates a new server at hjem: everything is replaced and the old entry is deleted (best effort).
Several codes may be open at once (max 5 per mode); when one is approved the others expire.

### Status, sync, unpair
`CloudStatus = { paired, account, serverId, pairedAt, lastSyncAt, lastError, cloudUrl, remote: CloudRemote }`

| Method | Path | Auth | |
|---|---|---|---|
| GET | `/api/cloud/status` | admin | → `CloudStatus` |
| POST | `/api/cloud/sync` | admin | heartbeat now (A4 PUT) + member sync → `CloudStatus`; hjem 401 → `lastError` «Koblingen er ugyldig – koble til på nytt» |
| DELETE | `/api/cloud` | admin | A4 DELETE, then clears `cloud*`, the auto-filled `skjoldId*`, the Skjold-domain `remoteUrl`, stops cloudflared → `{ ok, warning? }` (warning when hjem couldn't be reached) |

Heartbeat: ~10 s after start, when `remoteUrl` or `serverName` changes, and every 6 h.

### Fjerntilgang via Skjold-domene (D)
`CloudRemote = { available: boolean /* hjem has sent a remote object */, enabled, url, hostname, status: "disabled" | "connecting" | "connected" | "error", lastError }`

| Method | Path | Auth | |
|---|---|---|---|
| PUT | `/api/cloud/remote` | admin | `{ enabled: boolean, name?: string }` → hjem `PUT /api/cloud/servers/{id}/remote` → `CloudStatus`. `name`: 3–30 of a–z 0–9 -, not first/last, no `--` (else 400). hjem 403 → 403 «Bare administratorer kan slå på fjerntilgang», 503 → 503 «Fjerntilgang er ikke satt opp i Skjold Cloud ennå», 400 `remote_failed` → 400 with hjem's message, 404 → 501 «Fjerntilgang er ikke tilgjengelig ennå i Skjold Cloud» |

While remote access is on, the server runs `cloudflared tunnel --no-autoupdate run` with `TUNNEL_TOKEN` in the environment
(never in argv; `cloudTunnelToken` is never returned), restarts it with backoff (2 s → 5 min) and reports `connected` after
«Registered tunnel connection». `remoteUrl` follows `remote.url` unless the admin typed another address (`remoteUrlManual`);
clearing «Ekstern adresse» hands it back to the Skjold domain. `{ enabled: false, error }` from hjem →
`lastError: "Fjerntilgang ble ikke slått på: <error>"`.

### Brukere fra Skjold Cloud (F)
`CloudMember = { sub, name, email, role: "owner" | "admin" | "member", addedAt, userId, username, avatarUrl, isAdmin, active }`

| Method | Path | Auth | |
|---|---|---|---|
| GET | `/api/cloud/members` | admin | → `{ syncedAt, error, members: CloudMember[] }` (last list from hjem + disabled Skjold users) |
| POST | `/api/cloud/members/sync` | admin | sync now → same + `result: { created, updated, disabled, reactivated, avatarErrors, skipped? }` (`skipped: "unsupported"` when hjem answers 404) |

Each member gets a local user linked to its `sub` (`source: "skjold"`, no password); owner/admin → administrator, member →
normal user (only for Skjold users; the admin who paired is never demoted). Removed members are disabled (`active: false`,
tokens revoked, history kept) and re-enabled when added again. Runs after pairing, with every heartbeat, on «Synkroniser nå»
and on Skjold sign-ins.

### Users: profile fields and avatars
`User` (`/api/me`, `AuthResponse.user`, `/api/users`) also has `hasPassword`, `displayName` (from Skjold, else null),
`avatarUrl` (`/api/users/:id/avatar?v=<etag>` or null), `source` (`"skjold"` or null) and `active`. `GET /api/users` (admin) adds
`skjoldLinked: boolean` («Skjold» badge). Disabled users can't sign in (`403`) and their tokens stop working.

### Skjold session (the Skjold ring)
The signed-in user (`/api/me`, `PATCH /api/me/preferences`, `AuthResponse.user`) also has `skjoldSession: boolean` –
`true` only when this token was issued through the Skjold account: «Logg inn med Skjold» (OIDC callback → exchange code →
`/api/auth/exchange`), `/api/auth/skjold/token-exchange` (B3) or setup with Skjold Cloud. Password, passkey, code/QR and
profile switching give `false`. Stored as `tokens.via` (`'skjold'` or null); one-time exchange codes keep it in
`exchange_codes.via`, and `POST /api/auth/exchange/new` hands the current session's value on to the app. Clients show the
Skjold ring around the profile picture when it is `true`. In user lists (`/api/users`) the ring is shown for users with
`source: "skjold"` or `skjoldLinked: true`.

Ring: five arcs `#f0c46a`, `#e0705a`, `#b04a9a`, `#7a8cff`, `#5fb3a1`, 72° each with 7° gaps, the first centred at the top.
Thickness `max(2, round(px/18))`, then a gap of `max(1.5, round(px/28))` in the background colour before the picture
(web: `web/src/components/SkjoldRing.tsx`, a `conic-gradient` on a wrapper with padding = thickness + gap).

| Method | Path | Auth | |
|---|---|---|---|
| GET | `/api/users/:id/avatar` | public (like `/api/images`) | 256×256 JPEG, `ETag` + `If-None-Match` → 304, `Cache-Control: public, max-age=86400` |
| PUT | `/api/me/avatar` | user | raw `image/*` body or `multipart/form-data` (first file) → `{ avatarUrl }`; max 2 MB (413), not an image → 415. An uploaded avatar is not overwritten by Skjold |
| DELETE | `/api/me/avatar` | user | remove |

Pictures from Skjold (member list, id_token/userinfo on every Skjold sign-in, pairing `account`) are fetched only over https,
only `image/*`, max 2 MB, resized with ffmpeg and cached in `<dataDir>/avatars/<userId>.jpg`; re-fetched when the URL changes
(hjem's `?v=` changes with the picture) or after 24 h; `picture: null` removes the cached avatar.

### App sign-in without a server address (B3)
| Method | Path | Auth | |
|---|---|---|---|
| POST | `/api/auth/skjold/token-exchange` | public | `{ id_token, deviceName, deviceType }` → `AuthResponse` |

The id_token (from Skjold-hjem for the public app client `skjold-media-app`) is verified against the issuer's JWKS: `alg` ES256
only, signature, `iss` = discovered issuer, `aud` ∋ `skjold-media-app` or the server's own `skjoldIdClientId`, `exp` (60 s skew),
`iat` not older than 10 min. The user is found by the linked `sub`; unknown `sub` → (after one member sync when paired)
`403 { error: "not_linked", message }`, or a new user when `skjoldIdAutoCreateUsers` is on. Invalid token → `401 { error }`;
neither Skjold-ID nor Skjold Cloud set up → `400`. 20 failures / 5 min per IP.

## Medie-motor og plugins (admin)

Skjold can run **Jellyfin as its engine** (bundled in the Docker image, listening on 127.0.0.1 only, or an existing external
Jellyfin). Jellyfin then does library scanning, metadata (TMDB/OMDb/TVDB…), artwork, matching, transcoding and plugins;
Skjold keeps its own API, users, login, design and extras (subtitle editor, downloads, recommendations).
Item ids are Jellyfin ids in engine mode. Clients don't change.

| Method | Path | |
|---|---|---|
| GET | `/api/engine/status` | `{ mode, running, version, url, managed: boolean }` + `ready, starting, error, restartRequired, managedAvailable, externalUrl, hasExternalApiKey, serverName, startedAt, migratedAt` |
| POST | `/api/engine/hw-fallback/reset` | admin: «Slå på maskinvarekoding igjen» – forgets the software fallback and pushes the settings to Jellyfin → status + `{ reset, jellyfinSync }` |
| POST | `/api/engine/restart` | managed: restarts the child process; external: `/System/Restart` → status |
| POST | `/api/engine/configure` | `{ mode?: "builtin"\|"jellyfin", managed?: boolean, url?, apiKey? }` – saves the engine settings and applies them → status |
| POST | `/api/engine/test` | `{ url, apiKey? }` → `{ ok, version?, serverName?, error? }` (external Jellyfin) |
| POST | `/api/engine/migrate` | `{ libraries?: bool, watchState?: bool }` – builtin libraries (same paths) and watch state / favourites → Jellyfin, as a task → `{ taskId }` |
| GET | `/api/engine/log` | `{ lines: string[] }` – last lines from the managed Jellyfin process |
| GET | `/api/engine/debug/item/:id` | Diagnostics (engine mode): raw Jellyfin JSON for the item plus its children / seasons / episodes / next up, each with the API key alone and with the user's Jellyfin user, the library-wide seasons/episodes with that `SeriesId`, the user's policy and the library options. No keys or tokens |
| GET | `/api/plugins/repositories/suggested` | `{ name, url, description }[]` – official repository + Intro Skipper (`https://intro-skipper.org/manifest.json`) + Theme Songs (`https://raw.githubusercontent.com/danieladov/JellyfinPluginManifest/master/manifest.json`) |
| GET | `/api/plugins` | installed: `{ id, name, version, description, status, canUninstall, hasConfiguration, imageUrl }[]` |
| GET | `/api/plugins/catalog` | `{ guid, name, category, description, overview, imageUrl, installed, versions: { version, targetAbi, repositoryUrl }[] }[]` |
| POST | `/api/plugins/install` | `{ guid, name, version?, repositoryUrl? }` |
| POST | `/api/plugins/:id/:version/enable` · `/disable` | |
| DELETE | `/api/plugins/:id/:version` | uninstall |
| GET / PUT | `/api/plugins/:id/configuration` | the plugin's configuration as JSON (Jellyfin `GET/POST /Plugins/{id}/Configuration`). `:id` must be a GUID (else `400`). Secret fields (names ending in `Password`, `ApiKey`, `Token`, `Secret`, `Pin`) come back as `••••••••`. PUT takes an object and merges it onto the stored configuration (fields not sent are kept); a masked secret means «unchanged», `""` clears it. Returns the saved configuration (masked). Used by the Skjold sheets in Metadata og plugins (web `pages/settings/PluginSettings.tsx`) |
| GET / PUT | `/api/plugins/repositories` | `{ name, url, enabled }[]` |

Settings (`/api/settings`): `engineMode: "builtin"|"jellyfin"`, `jellyfinManaged: bool`, `jellyfinUrl`, `jellyfinApiKey` (secret, masked).
Env defaults: `SKJOLD_ENGINE=jellyfin`, `SKJOLD_JELLYFIN_BIN` (default `/jellyfin/jellyfin`), `SKJOLD_JELLYFIN_URL`,
`SKJOLD_JELLYFIN_API_KEY`, `SKJOLD_JELLYFIN_PORT` (managed, default 8096), `SKJOLD_JELLYFIN_FFMPEG`; values saved from the admin UI win.

Engine-mode notes: every Skjold user gets a hidden Jellyfin user (watch state / favourites live in Jellyfin). HLS from Jellyfin is
proxied under the capability path `/api/engine/s/<sessionId>/videos/…` (public like `/api/hls/*`; the Jellyfin API key never reaches
clients). Media segment requests of one session go to Jellyfin one at a time, and a request the player has already
cancelled (AVPlayer does on every seek) is dropped before it reaches Jellyfin – Jellyfin restarts ffmpeg for a far segment
under a lock, so abandoned seeks would otherwise queue up restarts. A paused session (last progress report `paused`) is
kept 4 h instead of 10 min. `SubtitleTrack.id` is `js_<mediaSourceId>_<key>`; cue edits and offsets are stored in Skjold.
Segments: Jellyfin's media segments (Intro→intro, Outro→credits, Recap, Preview, Commercial→commercial – needs a provider plugin such as Intro
Skipper) + Skjold's own detection for episodes (same detector as builtin, run per season by the server; builtin results for
the same files are reused) for the kinds Jellyfin has none of; manual segments (`PUT /segments`) are Skjold overrides on top.
Identify accepts pasted TMDB/IMDb links or ids in `q`; results also carry `providerIds`, `imdbId`, `tvdbId`, `provider`.

## Trickplay (forhåndsvisning i tidslinjen)
Thumbnail sheets (JPEG grids) for scrubbing previews. Thumbnail `i` is in sheet `floor(i / (columns*rows))`, at column
`i % columns` and row `floor(i / columns) % rows`; it covers `[i * interval, (i + 1) * interval)` (Jellyfin takes the frame in the
middle), so a client shows thumbnail `floor(t / interval)` for time `t`. Scale a sheet from its real pixel size (`width` px per
thumbnail) – a last sheet may hold fewer rows. Generated in the background after a scan
(builtin engine: ffmpeg, 320 px wide every 10 s, 10×10 per sheet) or taken from Jellyfin's trickplay (engine mode).
`GET /api/trickplay/:itemId/:width/:index.jpg` – no token needed (like images). `null` in PlaybackInfo until generated.

## Temamusikk (theme songs)
The theme song of a show or film, played quietly in the background on its detail page (like Plex). Shows, seasons and
episodes all use the **show's** song; films their own. Needs a signed-in user; the kids filter applies (403 above the
profile's age limit, like `/api/items/:id`).

| Method | Path | |
|---|---|---|
| GET | `/api/items/:id/theme` | `{ available: false }` or `{ available: true, url, title, ownerId }`. `url` = `/api/items/<ownerId>/theme/audio?v=<tag>` (the tag changes with the file), `title` = the show's / film's title, `ownerId` = the show or film the song belongs to – a client moving between pages with the same `ownerId` keeps the song playing. `Cache-Control: private, max-age=60`. Unknown item → 404 |
| GET | `/api/items/:id/theme/audio` | the audio (`audio/mpeg`, `audio/mp4`, `audio/ogg`, `audio/flac` or `audio/wav` – use `Content-Type`, not the URL). Range → 206, `ETag` + `Cache-Control: private, max-age=86400`. Browsers use `?token=` (an `<audio>` element cannot send headers). No song → 404 |
| GET | `/api/items/:id/theme?admin=1` | **admin:** the same answer plus `admin: { ownerId, ownerType: 'show'\|'movie', ownerTitle, folder /* the show's/film's folder as the library (Jellyfin) sees it, or null */, file /* the theme.* lying directly in that folder, or null */, canEdit /* Skjold can write there */, problem /* why not (Norwegian), or null */, reason /* why there is no song (Norwegian), or null */, enabled /* themeMusicEnabled */ }`. `Cache-Control: private, no-cache`. Ignored (plain answer) for non-admins; clients that don't send `admin=1` see no change |
| PUT | `/api/items/:id/theme` | **admin.** «Legg til temasang …» from a file: the raw audio as the body (`Content-Type: audio/*` or `application/octet-stream`), max 30 MB. The format is read from the first bytes (mp3, m4a, ogg, opus, flac, wav) → saved as `theme.<ext>` in the show's (seasons and episodes use the show) or film's folder. Answer below |
| POST | `/api/items/:id/theme` | **admin.** `{ url }`: a direct link to an audio file that Skjold fetches itself – same guard as images in the metadata editor (http/https only, no private/local addresses, also after redirects, 20 s without data / 90 s in all, max 30 MB). `Content-Type` must be `audio/*` / `application/ogg`, or `application/octet-stream` (and the like) when the path ends in an audio extension; the bytes are checked as for PUT. A web page (e.g. a video site) → 400. Skjold never downloads from YouTube or other services – only files the admin uploads or links to directly |
| DELETE | `/api/items/:id/theme` | **admin.** Deletes the `theme.*` lying directly in the folder → `{ …ThemeInfo with admin, removed: string[], pending }`. 404 when there is none; 409 when the song lives elsewhere (e.g. `theme-music/`) – Skjold only removes `theme.*` directly in the folder |

Answer to PUT/POST: `{ …ThemeInfo with admin, saved: 'theme.mp3', backup: 'theme.mp3.bak' | null, pending: boolean }`. An existing
`theme.*` in the folder is moved to `theme.<ext>.bak` first (the previous backup is replaced), so only the new song is found.
The file gets the folder's owner (Unraid: nobody:users). Errors are Norwegian `{ error }`: 400 (not audio, bad link), 403 (not
admin), 404, 413 (too big), 415 (wrong body type), **409** when the folder cannot be used:
- read-only: «Skjold får ikke skrive i mappen til serien (/media/tv/12 12 12). Mediemappen er montert skrivebeskyttet – legg
  theme.mp3 der selv, eller gi Skjold skrivetilgang.» (EROFS; EACCES/EPERM: «Skjold har ikke skrivetilgang til mappen»),
- folder not visible to Skjold: «Skjold finner ikke mappen til serien (…). Mediemappen er ikke montert i Skjold – …»,
- a film lying loose in the library folder (or, builtin, sharing a folder with other films): the song would belong to all of them.

Finding the folder (Jellyfin engine): `Path` of the Series (a folder) or the Movie (the file's folder; a DVD/Blu-ray folder is
itself the folder), asked with the admin's Jellyfin user. When Skjold does not see that path (Jellyfin in another container), it is
translated from the library folder it lies under, like partial scanning does (`localRootFor`: `SKJOLD_PATH_MAP`, Skjold's own
library folders, or a folder with the same name). After saving or removing: `POST /Items/{show or film}/Refresh?metadataRefreshMode=Default&imageRefreshMode=Default&replaceAllMetadata=false&replaceAllImages=false`
(«Søk etter nye og oppdaterte filer»), the theme caches are cleared, and Skjold asks `ThemeSongs` again a few times (~7 s)
until Jellyfin lists the new file / no longer lists the removed one; `pending: true` = not yet – ask `GET …/theme` again a bit
later. When Skjold sees the theme file on disk, the `?v=` tag also follows the file (mtime + size), so a replaced `theme.mp3`
gets a new URL at once and is sent from disk. Builtin engine: the same folder rules on `items.path`, cache cleared, never pending.

Where the songs come from:
- **Jellyfin engine:** `GET /Items/{show or film}/ThemeSongs?userId=<the user's Jellyfin user>&inheritFromParent=true`, first
  song. Jellyfin finds `theme.mp3` and `theme-music/` next to the media and songs fetched by the «Theme Songs» plugin. A user
  whose Jellyfin user cannot see the library gets 404. The audio is sent from disk when Skjold sees the same path (bundled
  Jellyfin / same mounts), else proxied from `/Audio/{id}/stream?static=true` with the client's `Range` (the API key never
  leaves the server).
- **Builtin engine:** `theme.mp3`, `theme.m4a`, `theme.ogg`, `theme.flac`, `theme.opus` or `theme.wav` in the show's or film's folder (any letter case),
  else the first audio file (alphabetical) in a `theme-music/` folder there. Films lying loose in a shared folder get none.

Lookups are cached for 1 min (builtin) / 2 min (Jellyfin, per user). The server setting `themeMusicEnabled` (false) turns it
off for everyone: `available: false` and 404 on the audio.

Theme Songs plugin (Jellyfin engine, admin, same `409`/`503` rules as the other plugin routes):

| Method | Path | |
|---|---|---|
| GET | `/api/plugins/theme-songs` | `{ installed, installedVersion, status /* as /api/plugins */, inCatalog /* in one of the configured repositories */, version, repositoryName, repository: { name, url } /* where the plugin comes from */ }` |
| POST | `/api/plugins/theme-songs/install` | installs the newest version from the catalogue → `{ ok, restartRequired: true }`; `409` when no configured repository has it. Skjold never adds the plugin's repository by itself – it is listed in `/api/plugins/repositories/suggested` for the admin to add |
| POST | `/api/plugins/theme-songs/run` | «Hent temasanger nå»: starts the plugin's scheduled task in Jellyfin («Download Theme Songs») → `{ ok, task, alreadyRunning }`; `409` when the task is not found. Skjold also starts it by itself ~2 min after something new is added (`/api/libraries/changes`), at most once per 30 min, so a new series gets its theme song the same day |

Web: `Innstillinger › Denne nettleseren › Avspilling` has «Spill av temamusikk på detaljsider» (on) and «Volum» (Lav / Middels / Høy,
share of the player volume) per browser; a speaker button on the detail page mutes it for the session. Admins get «Legg til
temasang …» / «Bytt temasang …» in the «…» menu on show, season, episode and film pages (and «Temasang …» in the card menu,
`?action=theme`): upload (drag and drop) or paste a direct link, preview, save, «Fjern temasang». The new song plays on the page at
once. Without a song, admins see a quiet pill «Ingen temasang · Legg til» where the speaker button would be; other users see nothing.

## Administrasjon (web `/admin`, innstillinger `/settings`)

The web client has two areas: `/settings/<seksjon>/<side>` for the user (Konto, Enheter, «Skjold Web» per browser) and
`/admin/...` for admins (Silo layout: OVERVÅK / ADMINISTRER / KONFIGURER). Old `/settings?tab=<x>` links redirect
(`tab=account` → `/settings/konto/konto`, keeping other query parameters such as `linked=1`).

### Server settings (`GET/PATCH /api/settings`, admin)
PATCH is validated before saving (types, ranges, enums, writable absolute folders, CIDRs); errors are `400 { error }` in Norwegian.
Unknown keys are ignored. In Jellyfin mode the marked (J) settings are also written to Jellyfin after saving
(`server/src/engine/jellyfin/settingsSync.ts`).

| key | type (default) | effect |
|---|---|---|
| `libraryAutoScan` | bool (`SKJOLD_WATCH_FS`, true) | builtin: fs.watch per library folder (network file systems are reported as unsupported); J: `EnableRealtimeMonitor` per library |
| `libraryMonitorDelaySec` | 5–3600 (30) | delay after the last change before scanning; J: `LibraryMonitorDelay` |
| `partialScan` | bool (true) | «Skann bare mappen som endret seg» (vises når `libraryAutoScan` er på). Bare Jellyfin: når Skjold vet hvilke stier som endret seg, sendes `POST /Library/Media/Updated { Updates: [{ Path, UpdateType: Created\|Modified\|Deleted }] }` i stedet for `POST /Library/Refresh` – fra Sonarr/Radarr-webhooken (filene i hendelsen), nedlastingskøen (serie-/filmmappen) og Skjolds egen mappesjekk. Av: en endring gir full skanning. **Mappesjekken** (Jellyfin, når `libraryAutoScan` er på – standard): bibliotekmapper der inotify ikke kan stoles på – FUSE (Unraid `fuse.shfs`, mergerfs, rclone), overlay, nettverk (NFS/SMB …), ukjent filsystem, og alltid en egen montering (bind-mount) når Skjold kjører i en container (`/.dockerenv`) – sjekkes hvert minutt (`SKJOLD_PARTIAL_POLL_MS`, 60000): øverste nivå + sesongmappene med endringstid, og antall filer i hver sesong- og filmmappe (på shfs endres ikke alltid mappens endringstid). Nye/endrede/borte mapper meldes etter `libraryMonitorDelaySec`, og én logglinje skrives («[automatisk skanning] Nytt i Serier: The Blacklist – skanner mappen nå»). Filsystemet leses fra `/proc/self/mountinfo`. I tillegg skannes alt som sikring når forrige fulle skanning (også Jellyfins egen) er eldre enn `SKJOLD_FULL_SCAN_HOURS` timer (0 = av; standard = `libraryScanIntervalHours`, 6). Sonarr/Radarr-stier oversettes til Jellyfins mapper med `SKJOLD_PATH_MAP` (`/tv=/media/tv;/movies=/media/movies`) eller en mappe med samme navn; ukjent sti, mer enn 500 endringer eller av = full skanning som før (`server/src/engine/jellyfin/partialScan.ts`). Jellyfins «dato lagt til» settes til når filen ble skannet (`UseFileCreationTimeForDateAdded = false`), som i Plex |
| `libraryScanIntervalHours` | 0–168 (`SKJOLD_SCAN_INTERVAL_HOURS`, 6) | periodic scan, 0 = off; J: `RefreshLibrary` IntervalTrigger |
| `libraryEmptyTrash` | bool (true) | builtin: missing files are deleted after a scan; off = kept in the trash. Files under an offline/empty library folder are never deleted. Not available in Jellyfin mode |
| `allowMediaDeletion` | bool (false) | enables `DELETE /api/admin/items/:id/media` |
| `cwWeeks` / `cwMaxItems` / `cwSeasonPremieres` | 1–520 (16) / 1–100 (20) / bool (true) | «Fortsett å se» window, max (continue + next up together), next-up season premieres (episode 1 of season ≥ 2). Both engines (`/api/home`) |
| `playedThresholdPct` | 50–100 (90) | played threshold; J: `MaxResumePct` |
| `playCompletion` | `threshold` \| `credits` \| `earliest` (earliest) | when progress marks an item played (builtin); credits = first credits marker in the second half, threshold without marker |
| `trickplayMode` / `introMarkersMode` / `creditsMarkersMode` | `never` \| `scheduled` \| `scheduledAndAdded` | builtin: generated in the maintenance window and/or after scans/playback; J: trickplay = `EnableTrickplayImageExtraction` / `ExtractTrickplayImagesDuringLibraryScan` + task triggers («Generate Trickplay Images» is also started once for existing libraries); markers = Skjold's own detection (chapter names + audio fingerprints, per season, new/changed seasons found every minute; `scheduled` = «Analyser media») stored as Skjold segments – Jellyfin media segments (e.g. Intro Skipper) win per kind, manual Skjold markers win over both |
| `dbCacheSizeMB` | 2–2048 (16) | `PRAGMA cache_size` of the Skjold database |
| `libraryOrder` | string[] | order of `GET /api/libraries` (both engines) |
| `autoCollections` | bool (false) | J only: `AutomaticallyAddToCollection` |
| `themeMusicEnabled` | bool (true) | Temamusikk on detail pages (`GET /api/items/:id/theme`); off = `available: false` for everyone |
| `homeSections` | `{ id, enabled }[]` | ids `continueWatching, nextUp, recentMovies, recentShows, because, genre, toprated, favorites, unwatched`; `/api/home` empties disabled lists, drops/reorders `rows` and adds `sectionOrder: string[]` |
| `maintenanceStartHour` / `maintenanceEndHour` | 0–23 (2 / 5), not equal | maintenance window (may wrap midnight); J: daily/weekly triggers of trickplay, chapter images, media segments, cache/transcode cleanup, database optimisation |
| `backupEnabled` / `backupDir` / `backupKeep` | bool (true) / path (`<data>/backups`) / 1–100 (5) | every 3 days `VACUUM INTO <dir>/skjold-YYYYMMDD-HHMMSS.db`, newest N kept |
| `optimizeDbWeekly` | bool (true) | weekly `ANALYZE` + `VACUUM` + `PRAGMA optimize` |
| `cleanCacheWeekly` / `imageCacheMaxAgeDays` | bool (true) / 1–3650 (60) | weekly: orphan HLS session dirs, image cache older than N days, orphan trickplay (builtin), ffmpeg logs beyond the last 200 |
| `refreshMetadataEnabled` | bool (true) | every 3 days: builtin TMDB refresh of items not refreshed for 3 days (stops at window end); J: `POST /Library/Refresh` |
| `analyzeMediaEnabled` | bool (true) | daily: builtin probes files with missing info, detects markers for unanalysed seasons, creates missing trickplay; J: starts trickplay/segment/keyframe tasks |
| `transcodeQuality` | `auto` \| `speed` \| `quality` | libx264 preset/CRF for HLS: veryfast/21, superfast/23, medium/19; J: `EncoderPreset`, `H264Crf`/`H265Crf` |
| `transcodeTempDir` | path (`<data>/transcode`) | HLS session folders; J (bundled Jellyfin only): `TranscodingTempPath` = `<dir>/jellyfin` |
| `downloadsDir` | path (`<data>/downloads`) | converted offline files (both engines); existing files are moved when changed |
| `throttleBufferSec` | 0–3600 (60) | builtin: the ffmpeg HLS encoder gets SIGSTOP when it is more than N s ahead of the last requested segment and SIGCONT when within N/2 or a missing segment is requested; 0 = off; J: not used – Jellyfin's `EnableThrottling` is always off (a paused transcoder stalls seeking) |
| `backgroundPreset` | x264 preset (veryfast) | download conversions (both engines) |
| `hdrToneMapping` / `toneMapAlgorithm` | bool (true) / `hable` \| `reinhard` \| `mobius` \| `bt2390` | builtin: zscale+tonemap (bt2390 needs jellyfin-ffmpeg `tonemapx`, else hable); J: `EnableTonemapping` / `TonemappingAlgorithm` |
| `hdrToneMappingHw` / `hdrToneMappingSw` | bool (true) / bool (true) | «Maskinvare-» og «Programvare-tonemapping». Skjolds egen omkoding: grafikkortet (Silo FFmpeg `silo_tonemap_cuda` med NVENC, `silo_tonemap_opencl` med VAAPI/QSV) når maskinvarekoding er på og ingen bildeundertekst brennes inn; ellers prosessoren (`silo_tonemap`, eller de gamle filtrene uten Silo FFmpeg). Feiler grafikkortet, brukes prosessoren til serveren starter på nytt. J: `EnableTonemapping` (hw med grafikkort, sw uten), `EnableVideoToolboxTonemapping` |
| `disableVideoTranscoding` | bool (false) | builtin: playback that needs video transcoding fails with 409; J: user policy `EnableVideoPlaybackTranscoding=false` |
| `hwAccel` / `vaapiDevice` / `hwEncoding` / `transcodeThreads` | existing + bool (true) | `hwEncoding=false` = hardware decoding with libx264 encoding; J: `HardwareAccelerationType`, `VaapiDevice`/`QsvDevice`, `EnableHardwareEncoding`, `EncodingThreadCount` |
| `maxTranscodes` | 0–8 (0 = unlimited) | builtin: new transcodes beyond the limit get 503 (not available in Jellyfin mode) |
| `maxBackgroundTranscodes` | 1–8 (1) | concurrent download conversions (task queue `downloads`, both engines) |
| `localNetworks` | CIDR list | addresses always treated as home (`isRemote=false`), also for `CF-Connecting-IP` |
| `remoteStreamLimitMbps` | 0–200 (0) | remote playback requests get the best quality under the limit (both engines) |
| `localUrlManual` | string (`''`) | «Lokal adresse» satt manuelt: kommaliste med `http(s)://vert[:port]` (normalisert, ugyldig → 400). Tom = automatisk. Se «Lokal adresse» |

`segmentDetection` is kept in sync (true when intro or credits markers are not `never`).
Quality ids `1080p-20`, `1080p-2` and `720p-2` were added.

### Endpoints
| Method | Path | Auth | |
|---|---|---|---|
| GET | `/api/me/devices?all=1` | user (`all=1` admin) | `{ id, userId, username, name, type, createdAt, lastSeenAt, ip, userAgent, current }[]` – `id` is a hash of the token; IP/user agent of the last request |
| DELETE | `/api/me/devices/:id` | user (admins: any) | revokes the token → `{ ok, current }` |
| GET | `/api/admin/overview` | admin | dashboard: `{ updatedAt, attention: { id, level, title, text, href, action }[], stats: { activeStreams, transcodes, outMbps, profiles24h, users, movies, movieFiles, shows, episodes, files, storage: { totalBytes, freeBytes, mediaBytes, volumes[] } }, system: { version, sha, uptimeSec, db: { ok, pingMs }, engine, hardware, hwEncoding, errors24h, warnings24h, load }, sessions: LiveSession[] }` |
| GET | `/api/admin/metrics?range=1h\|24h\|7d\|30d` | admin | `{ range, bucketSeconds, points: { t, sessions, transcodes, hls, direct, download /* bytes */ }[] }` (per-minute samples kept 31 days) |
| GET | `/api/admin/sessions` | admin | `LiveSession[] = { id, userId, user, device, itemId, title, method, quality, position, duration, progress, paused, bitrate, hw: "hw"\|"hw-decode"\|"sw"\|null, encoder, throttled, remote, ip, reasons, startedAt, lastSeenAt, engine }` – tracked from the playback API in both engines |
| DELETE | `/api/admin/sessions/:id` | admin | stops a session (HLS encoder killed / Jellyfin session ended; direct streams of that user+file get 410 for 2 min). The player's next `POST /api/playback/progress` answer carries `stopped: true, message` |
| GET | `/api/admin/logs?level=&q=&after=` | admin | `{ lines: { seq, time, level, source, msg }[], lastSeq }` – ring buffer (2000 lines) of the server log and console |
| GET / DELETE | `/api/admin/alerts?level=&source=` | admin | `{ alerts: { id, at, lastAt, level, source: scan\|task\|ffmpeg\|cloud\|jellyfin\|maintenance\|metadata, message, count }[], errors, warnings /* 24 h */ }` (last 500 kept) |
| GET / DELETE | `/api/admin/history?userId=&device=&status=&method=&limit=&offset=` | admin | `{ total, completed, partial, rows: HistoryRow[], devices, users, limit, offset }`; table `playback_history` |
| GET | `/api/admin/history/:id` | admin | `HistoryRow & { ffmpegLog: string \| null }` (builtin HLS sessions log to `<data>/logs/ffmpeg/<session>.log`) |
| GET | `/api/admin/stats?from=&to=&userId=` | admin | Statistikk (Status › Statistikk): summert avspillingshistorikk for perioden – se «Statistikk» under |
| GET | `/api/admin/maintenance` | admin | `{ tasks: { id, title, intervalDays, enabled, lastRunAt, lastStatus, lastError, durationMs, detail, running, nextWindow }[], backups: { name, size, createdAt }[], windowOpen }` |
| POST | `/api/admin/maintenance/:task/run` | admin | `backup \| optimize \| cleanCache \| refreshMetadata \| analyze` now (ignores the window) → `{ taskId }` |
| GET | `/api/admin/system` | admin | version, git sha, node, ffmpeg capabilities (`toneMap: { zscale, bt2390, gpu, cuda, opencl, cpu }`, `transcodeFfmpeg: { path, version, silo } | null` for Skjolds egen omkodings-ffmpeg (`SKJOLD_TRANSCODE_FFMPEG`, Silo FFmpeg i Docker-imaget), encoders, render devices), engine, `jellyfinSync: { at, ok, error, applied }`, db size |
| POST | `/api/admin/system/check-update` | admin | GitHub releases check (only when the admin presses the button) |
| POST | `/api/admin/jellyfin/sync` | admin | write the settings to Jellyfin now |
| GET | `/api/admin/local-address` | admin | «Lokal adresse (casting og Skjold Cloud)» → `LocalAddressInfo` (se under) |
| PUT | `/api/admin/local-address` | admin | `{ url: string \| null }` – overstyr (lagres i `localUrlManual`); `null` / `""` = «Bruk automatisk» → `LocalAddressInfo` |
| GET | `/api/admin/libraries` | admin | libraries + `monitors: { path, status: active\|unsupported\|error\|off, fsType, message, mode: events\|poll, pollSec?, reason? }[]` (`poll` = mappe Skjold sjekker selv, se `partialScan`; `reason`: «Unraid-share (FUSE)», «Nettverksdisk», «Montert inn i containeren» …; web: «Overvåkes (sjekkes hvert minutt)»), `files`, `sizeBytes`, `trash`. Jellyfin: `autoScanStatus: { enabled, partial, watching, pollSec, lastFound: { name, library, at } \| null, lastCheckAt, fullScanHours, lastFullScanAt, nextFullScanAt, lastScan: { summary, at, added } \| null }` (web: «Overvåker 2 mapper – sjekker hvert minutt», «Sist funnet: The Blacklist (for 3 min siden)», «Neste fulle skanning») |
| GET | `/api/admin/library-health` | admin | `{ unmatched: { count, items }, pending: { count, tmdb }, troubleshooting: { count, items } }` |
| POST | `/api/admin/libraries/:id/refresh-metadata` · `/analyze` | admin | full metadata refresh / markers + trickplay for one library |
| POST | `/api/admin/libraries/maintenance` | admin | «Katalogvedlikehold»: empty trash, clean cache, optimise database → `{ taskId }` |
| GET · POST | `/api/admin/trash` · `/api/admin/trash/empty?libraryId=` | admin | trash list / delete missing files now |
| GET | `/api/admin/collections` | admin | Jellyfin BoxSets (`supported: false` with the builtin engine) |
| GET | `/api/admin/subtitle-files` | admin | downloaded / uploaded / edited / offset subtitles |
| GET | `/api/admin/markers` | admin | marker coverage per show (builtin; Jellyfin mode: Skjold's detection + manual markers) |
| GET | `/api/admin/analysis` | admin | Jellyfin: «Intro og forhåndsbilder» → `{ supported, modes, shows: { id, title, episodes, intro, credits, manual, analysed, trickplay, error }[], movies, coverage, tasks, queue, failures }` (`supported: false, reason` with builtin / engine not ready) |
| POST | `/api/admin/analysis/run` | admin | `{ what: "markers" \| "trickplay", itemId?, force? }`. `trickplay` → `{ started: "task" \| "item" }`. `markers` with `itemId` (show/season/episode): always analysed again from the files (cached fingerprints dropped, builtin results not reused) → `{ queued, episodes, disabled? }`. `markers` without `itemId` («Finn intro og rulletekst») → `MarkerRun = { queued, episodes, fresh, retry, retryEpisodes, inQueue, exhausted, exhaustedEpisodes, failedRecently, disabled? }`: new/changed/not analysed seasons (`fresh`) plus, **once per signature**, seasons analysed before where episodes still lack an enabled marker kind (`retry`; manual markers don't count). Seasons already retried without luck are counted in `exhausted` and only queued with `force: true` (web: «Prøv alle på nytt»), which also takes seasons that failed in the last six hours (`failedRecently`). The automatic check (new files) and the maintenance window never retry. `disabled` = both marker modes are `never` |
| GET / DELETE | `/api/admin/downloads` · `/:id` | admin | all users' prepared downloads |
| GET | `/api/admin/providers` | admin | subtitle / marker / metadata providers with `status: connected\|needsSetup\|disconnected` |
| POST | `/api/admin/providers/opensubtitles/test` | admin | `{ ok, detail?, error? }` |
| DELETE | `/api/admin/items/:id/media` | admin | deletes the files from disk (requires `allowMediaDeletion`) → `{ ok, deleted }` |

### Lokal adresse (casting og Skjold Cloud)

Adressen TV-er og andre maskiner på hjemmenettet når serveren på (f.eks. `http://192.168.1.20:7979`). Brukes som base
for casting (`castBaseUrl`), i `urls.local` / `redirect_uris` til Skjold-hjem og for Sonarr/Radarr-webhooken. Kode:
`server/src/localAddress.ts` (`localUrls()`, `localAddressInfo()`).

Prioritet:
1. `SKJOLD_LOCAL_URLS` (miljøvariabel, kommaliste) – «Fra miljøvariabel»
2. `localUrlManual` (innstilling) – «Satt manuelt»
3. lært adresse (`localUrlLearned`, bare serveren skriver den) – «Funnet automatisk»
4. nettverkskortenes private IPv4-er (i en container uten Docker-broene 172.16/12) – «Funnet automatisk»

**Læring:** en `onRequest`-krok ser på Host-headeren (`X-Forwarded-Host` bak en proxy). En privat LAN-IPv4 (10/8,
172.16/12, 192.168/16) **med port**, som ikke er loopback, 100.64/10 (Tailscale), en av serverens egne IP-er eller i et
Docker-nett containeren står i, er adressen klientene bruker hjemme – i bridge-modus Unraid-IP-en med porten. Vertsnavn
på `.local`/`.lan`/`.home.arpa` (med port) læres som reserve; IP-en går foran (Chromecast slår ofte ikke opp mDNS-navn).
Bare forespørsler fra private klientadresser teller. Den mest brukte (tellerne halveres hver time, likt antall beholder
den lagrede) lagres i innstillingene når den endres (høyst hvert minutt) eller én gang i timen – ingen skriving per
forespørsel – og overlever en omstart. Ny lært adresse eller endret `localUrlManual` sender en heartbeat til Skjold-hjem.

```ts
LocalAddressInfo = {
  url: string | null,            // den beste (urls[0])
  urls: string[],
  source: "env" | "manual" | "learned" | "interfaces" | null,
  learned: { urls: string[], at: string | null },   // lært: IP først, så .local-navn; at = sist lagret
  manual: string,                // localUrlManual
  env: boolean,                  // SKJOLD_LOCAL_URLS er satt (går foran)
  interfaces: string[]
}
```
`GET /api/system/info` har `localUrl: string | null` bare mens `setupRequired` er sann (førstegangsoppsettet viser den).
Web: Innstillinger › Server › Fjerntilgang › «Lokal adresse (casting og Skjold Cloud)» med kilden, et felt for å
overstyre og «Bruk automatisk». Uten adresse: «Åpne Skjold én gang på den lokale adressen (for eksempel
http://192.168.1.20:7979), så finner serveren den selv.»

### Lokal forbindelse i appene – `serverId` og `GET /api/system/endpoints`

Kode: `server/src/serverId.ts`, ruten i `server/src/routes/auth.ts`. Appene: `apps/apple/Shared/Networking/ServerRoutes.swift`
og `apps/android/core/src/main/java/no/skjold/core/net/ServerRoutes.kt`.

- **`serverId`**: en tilfeldig UUID som serveren lager første gang og lagrer i innstillingene (intern nøkkel, kan ikke
  endres med `PATCH /api/settings`). Den er lik etter en omstart og står i `GET /api/system/info` (uten innlogging).
  Den er ikke hemmelig. Den er ikke den samme som `cloudServerId` (Skjold Cloud).
- **`GET /api/system/endpoints`** (krever innlogging, så LAN-IP-ene ikke deles med hvem som helst):

```ts
ServerEndpoints = {
  serverId: string,
  localUrls: string[],      // samme liste som «Lokal adresse» (localUrls()), f.eks. ["http://192.168.1.20:7979"]
  remoteUrl: string | null  // «Ekstern adresse» (remoteUrl), uten / til slutt
}
```

Appene lagrer et adressesett per server: adressen brukeren skrev inn, `remoteUrl`, `localUrls` og `serverId`. Settet
oppdateres ved hver oppstart og innlogging. Ved oppstart, når nettet endres og når appen kommer i forgrunnen, prøver de
de lokale adressene først (`GET /api/system/info`, ca. 1,5 s tidsavbrudd) og godtar en bare når `serverId` stemmer. Da
sendes tokenet aldri til en annen maskin med samme IP på et annet nett. Svarer ingen lokal, brukes den som ble skrevet
inn eller `remoteUrl`. På mobilnett uten Wi-Fi hoppes de lokale over. Tokenet gjelder alle adressene (samme server).
En forespørsel som feiler med nettverksfeil (ikke HTTP-feil), får rutene sjekket på nytt og prøves én gang til.

### Statistikk – `GET /api/admin/stats` (admin)

Kode: `server/src/admin/stats.ts`, side `web/src/pages/settings/StatsPage.tsx` (Innstillinger › Status › Statistikk).
Summerer `playback_history` i SQL. «Ser nå» hentes fra `GET /api/admin/sessions`, ikke herfra.

- `from` / `to`: `YYYY-MM-DD` (lokal dag på serveren; `to`-dagen er med) eller ISO-tidspunkt. Uten `to`: nå. Uten `from`: fra første
  avspilling (for brukeren hvis `userId` er satt). `from` etter `to` → 400.
- `userId`: bare denne brukeren (gjelder alle tallene). `allUsers` er alltid alle.
- **Tidssone:** dager, uker (mandag–søndag), måneder, ukedag og time regnes i serverens lokale sone (`TZ`); `range.timeZone` sier hvilken.
  En økt teller på dagen og timen den startet.
- **Avspilling:** en historikkrad som ikke er en omstart (bytte av kvalitet/lyd, `endReason: "restart"`). Sett tid tar med alle rader.
- Alle tider er sekunder; klienten formaterer («2 t 5 min»).
- Første kall fyller `item_type`/`show_*` på eldre rader (bolker på 500, Jellyfin via `/Items?ids=` med 100 id-er per kall; slettede
  elementer leses ut av tittelen «Serie – S1E3 Navn»). Nye økter får faktaene når de starter.

```ts
{
  range: { from, to /* ISO */, fromDay, toDay /* YYYY-MM-DD lokal */, days, bucket: 'day' | 'week' | 'month', timeZone },
  userId: string | null,
  totals: { watchSec, plays, completed, remotePlays, users, titles /* filmer + serier */, items, movies, episodes, avgPerDaySec },
  series: { start /* YYYY-MM-DD, første dag i perioden */, watchSec, plays, users: Record<userId, sekunder> }[], // tomme perioder er med
  users: { id, username, displayName, avatarUrl, avatar, deleted, watchSec, plays, completed, lastAt,
           last: { itemId, title, at, device, type, showId } | null, topShow: { title, showId, watchSec } | null,
           devices: { device, plays, watchSec }[] }[],                                    // mest sett tid først
  topMovies: { itemId, title, watchSec, plays, users, lastAt }[],                         // 10
  topShows: { showId, title, watchSec, plays, users, episodes, lastAt }[],                // 10, episoder summert per serie
  heatmap: number[7][24], heatPlays: number[7][24],                                       // [ukedag 0 = mandag][time] → sekunder / avspillinger
  devices: { device, watchSec, plays, users }[],                                          // 10
  methods: { direct | remux | transcode: { plays, watchSec } },
  recent: { id, userId, username, itemId, title, type, showId, showTitle, season, episode, watchSec, duration, position,
            status, method, device, remote, startedAt, endedAt }[],                       // siste 30
  allUsers: { id, username, displayName, avatarUrl, avatar, deleted, watchSec /* totalt */ }[] // mest sett først – fargene i grafen følger denne
}
```
Dag-søyler for perioder opptil 92 dager, uker opptil 731 dager, ellers måneder. Web-siden Historikk leser `?bruker=<id>`
(og `?item=`) som filter, så statistikken kan lenke dit.

## Sonarr / Radarr – kalender, søk og nedlasting (docs/ARR.md)

Code: `server/src/arr/` (`client.ts` v3 client, `catalog.ts`, `calendar.ts` merge, `search.ts`, `requests.ts`, `queue.ts` + watcher,
`images.ts` proxy, `library.ts` linking for both engines), routes `server/src/routes/arr.ts`. Same handlers in both engine modes; the
calendar handlers of both engines (`routes/calendar.ts`, `engine/jellyfin/browse.ts`) call the shared `mergeArrCalendar()`.
`GET /api/system/info` → `arr: { sonarr: boolean, radarr: boolean, requests: boolean }` (requests = set up and `requestsEnabled`).

Settings (`GET/PATCH /api/settings`, admin; validated, Norwegian 400s): `sonarrUrl`, `sonarrApiKey` (**write-only** – GET returns only
`sonarrHasKey`), `sonarrQualityProfileId` (0 = first), `sonarrRootFolder` ('' = first), `sonarrLanguageProfileId` (Sonarr v3 only, 0 = first),
`radarrUrl`, `radarrApiKey` (write-only, `radarrHasKey`), `radarrQualityProfileId`, `radarrRootFolder`,
`radarrMinimumAvailability: "announced" | "inCinemas" | "released"` (default `released`), `requestsEnabled` (default true),
`requestsAutoApprove: "admins" | "everyone"` (default `admins`). A trailing `/api` or `/api/v3` on the URL is stripped. Env defaults:
`SKJOLD_SONARR_URL`, `SKJOLD_SONARR_API_KEY`, `SKJOLD_RADARR_URL`, `SKJOLD_RADARR_API_KEY`.

| Method | Path | Auth | |
|---|---|---|---|
| POST | `/api/admin/arr/test` | admin | `{ kind: "sonarr"\|"radarr", url, apiKey }` (empty/masked key = the stored one) → `{ ok, version, appName, qualityProfiles: {id,name}[], rootFolders: {path,freeSpace}[], languageProfiles?: {id,name}[] }` or `{ ok: false, error }` |
| GET | `/api/admin/arr/webhooks` | admin | «Varsle Skjold»: `{ sonarr, radarr }` → `{ ok, url, error, checkedAt, lastEvent: { type, at, title } \| null }` (docs/ARR.md §7) |
| POST | `/api/admin/arr/webhooks` | admin | `{ kind }` → sett opp / koble til webhooken i Sonarr/Radarr på nytt (samme svar som over for den ene) |
| POST | `/api/arr/webhook/:kind/:secret` | offentlig (token) | Hendelser fra Sonarr/Radarr (Download, Rename, …Delete) → bibliotekskanning, samlet per 20 s |
| GET | `/api/arr/search?q=&type=movie\|show\|all` | user (not kids) | `{ movies: ArrMovie[], shows: ArrShow[], errors?: {kind,error}[] }` – 409 when neither is set up |
| GET | `/api/arr/show/:tvdbId` (or `tmdb:<id>`) | user (not kids) | `ArrShowDetail` – seasons with episodes and per-episode status |
| GET | `/api/arr/requests?mine=1&status=pending,approved` | user | `ArrRequest[]`; non-admins always get their own |
| POST | `/api/arr/requests` | user (not kids) | `{ kind: "movie", tmdbId }` · `{ kind: "show", tvdbId, seasons: number[] \| "all" \| "future" }` · `{ kind: "episodes", tvdbId, episodes: {season, episode}[] }` → `ArrRequest`. Admins (or everyone with `requestsAutoApprove: "everyone"`) are approved and sent at once; others get `pending`. `requestsEnabled: false` → 403 for non-admins |
| POST | `/api/arr/requests/:id/approve` · `/decline` | admin | decline takes `{ message? }` → `ArrRequest` (approve also retries `failed`) |
| DELETE | `/api/arr/requests/:id` | owner (pending only) / admin | |
| GET | `/api/arr/queue` | user (not kids) | `{ items: QueueItem[], errors: {kind,error}[] }` |
| DELETE | `/api/arr/queue/:kind/:id?blocklist=1` | admin | removes from the download client (+ blocklists the release) |
| GET | `/api/arr/image/:kind/:id/:type.jpg` | public | Sonarr/Radarr artwork (`poster`, `fanart`, `banner`), cached 7 days in `<data>/arr-images` |
| GET | `/api/arr/image/remote/:b64url.jpg` | public | posters of lookup results not in Sonarr/Radarr yet; only `image.tmdb.org`, `artworks.thetvdb.com`, `thetvdb.com`, `assets.fanart.tv`, `m.media-amazon.com` |

```ts
SearchStatus = "available" | "requested" | "downloading" | "missing" | "notRequested"
ArrMovie = { tmdbId, imdbId, title, year, overview, runtime /* s */, officialRating, posterUrl, fanartUrl, inCinemas, digitalRelease,
  status: SearchStatus, libraryItemId: string | null, radarrId: number | null, requestId: string | null }
ArrShow = { tvdbId, tmdbId, imdbId, title, year, overview, network, officialRating, seasonCount, showStatus, posterUrl, fanartUrl,
  status: SearchStatus, libraryItemId, sonarrId, requestId, episodeFileCount, episodeCount }
ArrShowDetail = { tvdbId, tmdbId, title, year, overview, network, officialRating, showStatus, posterUrl, fanartUrl, sonarrId, monitored,
  libraryItemId, requestId, episodesSource: "sonarr" | "tmdb" | "none", missingCount,
  seasons: { seasonNumber, title, monitored, episodeCount, availableCount, missingCount, episodes: ArrEpisode[] }[] }
ArrEpisode = { season, episode, title, overview, airDateUtc, libraryItemId, inLibrary, episodeId /* Sonarr */, monitored, hasFile,
  progress: number | null, status: "available" | "downloading" | "queued" | "missing" | "upcoming" | "unmonitored" }
ArrRequest = { id, kind: "movie" | "show" | "episodes", userId, username, tmdbId, tvdbId, seasons, episodes, title, year, posterUrl,
  status: "pending" | "approved" | "declined" | "done" | "failed", createdAt, decidedBy, decidedAt, message, summary /* "Sesong 1", "2 episoder" … */ }
QueueItem = { id, kind: "sonarr" | "radarr", title, subtitle /* "S2 · E3 – Tittel" */, posterUrl, progress /* 0–1 */, size, sizeLeft,
  timeLeft /* s */, eta, status: "downloading" | "queued" | "paused" | "importing" | "completed" | "warning" | "failed", statusText,
  quality /* "WEBDL-1080p" */, requestedBy, releaseTitle, downloadClient }
```

**Calendar items from Sonarr/Radarr** (same `days` as before; ItemSummary-shaped defaults such as `userData` are filled in so older clients
keep working): `{ id: "sonarr:ep:<id>" | "radarr:movie:<id>:<releaseKind>", source, type: "episode" | "movie", title, showTitle, showId
/* library show */, seasonNumber, episodeNumber, airDateUtc, premiereDate, posterUrl, officialRating /* certification */, hasFile, monitored,
libraryItemId, premiere /* episode 1 / cinema release */, downloadState: "queued" | "downloading" | "missing" | "available" | "upcoming",
progress, tvdbId | tmdbId, releaseKind?: "cinema" | "digital" | "physical" }`. Items already in the library are linked by tvdb/tmdb/imdb id
+ season/episode number and are **not duplicated**: the library item gets `airDateUtc`, `downloadState`, `sonarrId`, `libraryItemId`
instead. Episodes are grouped by Sonarr's `airDate`, Radarr releases by the date of each release. `scope=mine` keeps shows the user has
watched / marked as favourite / requested, and movies the user requested. Sonarr/Radarr calendars are cached 60 s; errors are ignored
(the library days are returned).

Queue watcher: while the queue is non-empty it is polled every 60 s; an entry that leaves the queue (or turns `completed`) starts a library
scan of the matching builtin libraries (shows for Sonarr, movies for Radarr) or `POST /Library/Refresh` in Jellyfin mode, and marks
approved requests for that title `done`. Removing an item with `DELETE /api/arr/queue/…` does not count as finished.

Sonarr/Radarr v3 endpoints used (`X-Api-Key` header, 10 s timeout): `GET /api/v3/system/status`, `/qualityprofile`, `/rootfolder`,
`/languageprofile` (Sonarr v3; skipped when 404), `GET /api/v3/calendar?start&end&unmonitored=true[&includeSeries=true&includeEpisodeFile=true]`,
`GET /api/v3/series`, `GET /api/v3/series/{id}`, `PUT /api/v3/series/{id}`, `POST /api/v3/series`, `GET /api/v3/series/lookup?term=`
(`tvdb:<id>` / `tmdb:<id>`), `GET /api/v3/episode?seriesId=`, `PUT /api/v3/episode/monitor`, `GET /api/v3/movie`, `PUT /api/v3/movie/{id}`,
`POST /api/v3/movie`, `GET /api/v3/movie/lookup?term=` (`tmdb:<id>`), `POST /api/v3/command` (`MoviesSearch {movieIds}`, `SeriesSearch
{seriesId}`, `SeasonSearch {seriesId, seasonNumber}`, `EpisodeSearch {episodeIds}`), `GET /api/v3/queue?page=1&pageSize=250&includeSeries=true&includeEpisode=true`
/ `&includeMovie=true`, `DELETE /api/v3/queue/{id}?removeFromClient=true&blocklist=`, `GET /api/v3/mediacover/{id}/{file}`.
Table `arr_requests (id, user_id, kind, payload JSON, status, created, decided_by, decided_at, message)`.

## Profiler – «Hvem ser på?» (docs/PROFILES.md)

`users` gets `profile_avatar` (JSON), `is_kid`, `max_rating`, `pin_hash` (scrypt), `in_household` (default 1); `tokens` gets
`household_device` (NULL = default: on for `tvos`/`androidtv`/`tv`/`googletv`/`firetv` tokens of an administrator). Columns are added at
start (`server/src/profiles/schema.ts`). `User` (`/api/me`, `/api/users`, `AuthResponse.user`) also has
`avatar: { kind: "emoji", value, bg } | null`, `isKid`, `maxRating` (kids default `"7"`), `hasPin`, `inHousehold`.
`GET /api/system/info` → `profiles: { enabled: true }`.

| Method | Path | Auth | |
|---|---|---|---|
| GET | `/api/profiles` | token on a household device (else 403) | `{ id, name, avatarUrl, avatar, isKid, hasPin, isAdmin, active }[]` (active household users) |
| POST | `/api/profiles/:id/switch` | household device | `{ pin? }` → `AuthResponse` – a new token for the same device (name/type, `household_device=1`), the old token stops working. Wrong PIN → `401 { error: "pin", message, attemptsLeft }`; the 5th failure also carries `retryAfter: 60`; while locked (60 s, per profile and device) → `429 { error: "locked", message, retryAfter }`. Switching to the current profile needs no PIN |
| POST | `/api/profiles` | admin | `{ name, avatar?, isKid?, maxRating?, pin? }` → `User` (household profile without password) |
| PATCH | `/api/profiles/:id` | admin; the user self for `avatar` / `pin` | `{ name?, avatar?, isKid?, maxRating?, pin? /* null removes */, inHousehold? }` → `User` |
| DELETE | `/api/profiles/:id` | admin (not self) | |
| GET | `/api/me/device` | user | `{ householdDevice, canChange /* admin */, explicit, deviceName, deviceType }` |
| PATCH | `/api/me/device` | admin | `{ householdDevice: boolean }` («Del enheten med husstanden») |

**Kids filter** (`server/src/profiles/hooks.ts`, both engines): every JSON response to a kid profile drops items rated above `maxRating`
(lists, home, search, calendar incl. Sonarr/Radarr items, people, similar, children, nested `nextUp` …; `total` of `/api/items` is
adjusted); unknown ratings are hidden; episodes/seasons without their own rating use the show's. `GET /api/items/:id` (+ `/children`,
`/similar`), `POST /api/items/:id/playback`, `/played`, `/favorite` and `POST /api/downloads` for such an item → `403 { error: "Ikke
tilgjengelig for denne profilen" }`. Rating ages: A/G/TV-Y/TV-G = 0, TV-Y7 = 7, 9/PG/TV-PG = 9, 12/PG-13/TV-14 = 12, 15, 16/R = 16,
18/NC-17/TV-MA = 18 (country prefixes like `NO-12`, `US:PG-13`, `FSK 12` are understood). Kids get 403 on `/api/arr/*` (except images)
and can't create requests. Jellyfin mode: the profile's hidden Jellyfin user gets `Policy.MaxParentalRating = <age>` and
`BlockUnratedItems` (Movie, Trailer, Series, Other, ChannelContent, LiveTvProgram) on create/edit/switch and the kid's first request.


## Se sammen (watch party)

Rooms where everybody plays the same film or episode at the same time (`server/src/party/`, `server/src/routes/party.ts`). Signed-in
users only. Rooms live in memory – they disappear when the server restarts. Every member streams with their own normal
`POST /api/items/:id/playback` session and quality; only the **timeline** is shared. Codes are 8 characters from
`ABCDEFGHJKMNPQRSTUVWXYZ23456789` (no 0/O, 1/I/L); the server accepts lower case, spaces and `-`. The invitation link is
`<web>/se-sammen/<code>`.

```ts
PartyRoom = { code, mode: "host" | "vote", hostId, you /* my user id */, isHost, canControl /* may play/pause/seek */,
  everyoneControls /* «Gi kontroll til alle» */, createdAt,
  members: { id, name, avatarUrl, avatar, isHost, online }[],      // sorted by join time
  item: PartyItem | null, started: boolean,
  playback: { playing, position /* s */, at /* server ms */, rate, seq /* grows on every change */, by /* user id */,
              action: "start" | "play" | "pause" | "seek" | "sync" | "item" | null },
  suggestions: { item: PartyItem, by, votes: string[] /* user ids */, mine }[],   // most votes first
  majority /* votes that start a suggestion */,
  chat: { id, by, name, text, at /* server ms */, mine }[],          // newest 50, oldest first (the room keeps 100)
  reactions: { id, by, name, emoji, at }[],                          // the last 8 s (for clients without the event stream)
  serverTime /* ms */ }
PartyItem = { id, type: "movie" | "episode", title, year, showId, showTitle, seasonNumber, episodeNumber, runtime, posterUrl, backdropUrl, thumbUrl }
```
Expected position now = `playing ? position + (serverNow − at) / 1000 × rate : position`, where `serverNow` = local time + (the
largest recent `serverTime − Date.now()`). Every client (web, Apple, Android) seeks when it is more than **2 s** off and nudges
the speed to 0.95 / 1.05 for smaller drift. The host re-anchors the timeline with `sync` when their own video drifts more than 1 s
(buffering, slow start) or their play state differs.

| Method | Path | Who | Body → response |
|---|---|---|---|
| GET | `/api/party` | user | `PartyRoom[]` – rooms I am in |
| POST | `/api/party` | user | `{ mode?: "host" \| "vote", itemId? }` → `PartyRoom` (I am host). Max 3 rooms per host, 200 in all (`429`/`503`) |
| GET | `/api/party/:code` | member | `PartyRoom` (`403` when not a member, `404` unknown code) |
| POST | `/api/party/:code/join` | user | `PartyRoom`. `403` when I may not see the current item |
| POST | `/api/party/:code/leave` | member | `{ ok }`. The host leaving hands the room to the member who joined first |
| POST | `/api/party/:code/heartbeat` | member | `{ serverTime }` – keeps a client without the event stream in the room |
| GET | `/api/party/:code/events?token=` | member | Server-Sent Events: `state` (PartyRoom) at once and on every change, `ping` `{ serverTime }` every 15 s, `chat` (message) and `reaction` as they happen, `closed` `{ reason }`, `removed` `{ reason }` |
| POST | `/api/party/:code/item` | host | `{ itemId }` → `PartyRoom`: new title, not started, paused at 0 |
| POST | `/api/party/:code/start` | host | `{ position? }` → playing from `position` (default the current one) |
| POST | `/api/party/:code/playback` | host; anyone in a vote room (`sync`: host only) | `{ action: "play" \| "pause" \| "seek" \| "sync", position, playing? }` → `PartyRoom` |
| POST | `/api/party/:code/host` | host | `{ userId }` → hand over the host role |
| POST | `/api/party/:code/control` | host | `{ everyone: boolean }` → `PartyRoom`. «Gi kontroll til alle»: every member may play, pause and seek (`canControl`); `sync` stays with the host |
| POST | `/api/party/:code/chat` | member | `{ text }` (1–500 characters, max 5 per 5 s → `429`) → `PartyRoom`; everybody gets `chat` and `state` |
| GET | `/api/party/reactions` | user | `{ reactions: ["❤️","😂","😮","😢","👏","🔥","🍿","👀"] }` |
| POST | `/api/party/:code/react` | member | `{ emoji }` (one of the list; one per 0.4 s → `429`) → the reaction; everybody gets `reaction` |
| POST | `/api/party/:code/suggest` | member, vote room | `{ itemId }` → adds the suggestion and my vote |
| POST | `/api/party/:code/vote` | member, vote room | `{ itemId \| null }` – one vote each (moves my vote / takes it back). A strict majority (and at least two people) picks and starts it |
| DELETE | `/api/party/:code/suggestions/:itemId` | host or the suggester | → `PartyRoom` |
| POST | `/api/party/:code/winner` | host | starts the suggestion with most votes |
| POST | `/api/party/:code/end` | host | `{ ok }` – everybody gets `closed` |

* **Access:** the item must be a film or an episode that **every member** may see (Jellyfin mode: fetched as each member's own
  Jellyfin user, i.e. library access and parental rating; builtin: the database; kids profiles: `maxRating`). Otherwise `item` /
  `suggest` / `winner` answer `409 { error: "<navn> har ikke tilgang til «…». Velg noe alle i rommet kan se." }`, `POST /api/party` with
  `itemId` answers `404`, and joining a room that shows such an item answers `403`. Shows and seasons: the client picks the next episode.
* **Cleanup** (every 15 s): a member without an open event stream and without requests for 45 s is removed; an empty room is closed
  after 2 min; a room with no activity for 12 h (and nobody connected) is closed.
* **Web:** `/se-sammen` (start a room or join with a code), `/se-sammen/:code` (the room; invitation links join directly), «Se sammen …»
  in the card menu and «Start «Se sammen» med denne» in the detail page menu. The player follows the room (`/play/:id?party=<code>`) and
  shows a «Se sammen» chip with the room, members, sync state, reactions and chat («Hvem ser» / «Chat»); reactions float up over
  the video. The room page has the chat, the reaction row and, for the host of a «Verten velger» room, «Gi kontroll til alle». In a «Verten velger» room members can't pause or seek (the player
  says so); in a «Alle stemmer» room anyone may. The tab stays in the room after the player is closed, until «Forlat rommet».

## Direkte-TV (docs/DIREKTE-TV.md)

Live TV with a programme guide. Jellyfin is the engine (M3U tuner + XMLTV listings, channel mapping, opening the live
stream, remux/transcode to HLS); Skjold builds the sources, owns the API and the settings. Requires the Jellyfin engine –
in builtin mode the user endpoints return empty lists and playback answers `409`.
`GET /api/system/info` has `liveTv: { channels: number }` (enabled channels) – clients show «Direkte-TV» only when > 0.
Kids profiles (`isKid`) only see kids channels (NRK Super, SVT Barn, DR Ramasjang).

```ts
LiveProgram = {
  id, channelId, title, episodeTitle: string | null, overview: string | null,
  start: string, end: string,              // ISO-8601
  genres: string[], isNews, isKids, isSports, isMovie, isSeries, isLive, isRepeat, isPremiere: boolean,
  placeholder: boolean,                    // the channel publishes no guide: «<kanal> – direkte» blocks
  seasonNumber: number | null, episodeNumber: number | null, officialRating: string | null,
  imageUrl: string | null                  // /api/livetv/images/<id>?tag=… (public)
}
LiveChannel = {
  id,                                      // Jellyfin channel id (32 hex) – used for playback and the guide
  number: number | null, name,
  logoUrl: string | null,                  // the channel's own logo: /api/images/livetv/<skjoldId>?v=… (fetched and cached by the
                                           // server – M3U tvg-logo, Pluto, iptv-org), else Jellyfin's channel image, else null
  logoBackground: string | null,           // #RRGGBB to draw behind the logo (light chip, the channel colour for light logos,
                                           // or the logo's own background); null for Jellyfin's image
  color: string | null,                    // tile colour for built-in channels (no logo: draw the name on it)
  skjoldId, presetId: string | null, geo: "NO" | "SE" | "DK" | null, geoLabel: string | null /* "bare i Norge" */, kids: boolean,
  now?: LiveProgram | null, next?: LiveProgram | null    // GET /api/livetv/channels only
}
```

| Method | Path | Body / query | Response |
|---|---|---|---|
| GET | `/api/livetv/channels` | – | `LiveChannel[]` with `now` / `next`, sorted by number |
| GET | `/api/livetv/guide` | `?from=&to=` (ISO or ms, default −1 h … +6 h, max 50 h) `&channelIds=a,b` | `{ from, to, channels: LiveChannel[], programs: LiveProgram[] }` |
| GET | `/api/livetv/programs/:id` | – | `LiveProgram & { channel: LiveChannel }` |
| GET | `/api/images/livetv/:skjoldId` | `?v=` (cache buster) | the cached channel logo (PNG/JPEG/WebP, public like `/api/images`, `Cache-Control: public, max-age=86400`, ETag); 404 when Skjold has none |
| GET | `/api/livetv/recommended` | `?limit=` (1–50) | `LiveProgram[]` airing now (Jellyfin's recommendations) |
| POST | `/api/livetv/channels/:id/playback` | `{ quality?: QualityId, device?: DeviceProfile, direct?: boolean, fallbackReason?: string }` | `{ sessionId: string \| null, channelId, live: true, method: "direct" \| "remux" \| "transcode", url, isHls: true, quality, transcodeReasons, directPlay: { url, codecs: string[], variants, resolution, encryption: "AES-128" \| null } \| null }` |
| DELETE | `/api/hls/:sessionId` | – | stops the session and closes the live stream in Jellyfin |

Playback has two paths; the server log says which one each playback uses («direkte-TV: NRK2 spilles direkte via Skjold
(avc1.64001f, mp4a.40.2)» or «direkte-TV: NRK2 spilles via Jellyfin (omkoding|remux)»):

- **Direct via Skjold** (`direct: true`, new clients): when the channel's master lists H.264 (`avc1`/`avc3`) + AAC
  (`mp4a.40.x`) variants with the audio in the variant, and the start variant's media playlist answers without DRM, the
  response is `method: "direct"`, `sessionId: null`, `url` = `directPlay.url` (relative, `/api/livetv/play/<skjoldChannelId>/master.m3u8?a=&q=&x=&s=`)
  and Jellyfin does not open the stream. Otherwise the Jellyfin path below (the log says why).
- **Jellyfin** (no `direct`, or `direct: false` when the client falls back – send `fallbackReason`, it is logged):
  HLS from Jellyfin (`AutoOpenLiveStream`), served under the same capability path as films (`/api/engine/s/<key>/…`, no
  token needed); `directPlay: null`.

Clients try the direct URL first and fall back (new POST with `direct: false`) on a fatal player error or when there is no
picture within ~8 s. There is no seekable timeline: play from the live edge, pause and «Til direkte». Progress reports
are not needed for live TV.

Direct routes (public, signed per user and channel with an HMAC key derived from the feed secret; master/media 8 h, key and
segments 10–20 min and re-signed in every media playlist; a deactivated user, a disabled channel or any changed value → 404):

| Method | Path | Notes |
|---|---|---|
| GET | `/api/livetv/play/:channel/master.m3u8?a=&q=&x=&s=` | the H.264 + AAC variants up to the user's quality (`q`), Skjold's pick first; media URLs point to Skjold; subtitles and I-frame lists dropped |
| GET | `/api/livetv/play/:channel/media.m3u8?a=&x=&u=&s=` | fetched fresh from the broadcaster (re-resolved on 401/403/404/410, same variant), last 15 segments, `#EXT-X-START:TIME-OFFSET=-3×target`, EVENT dropped; key, segments and `EXT-X-MAP` rewritten to Skjold; DRM (SAMPLE-AES, FairPlay, Widevine) → 502 |
| GET | `/api/livetv/play/:channel/key?a=&x=&u=&s=` | the AES-128 key fetched like a browser player (as for Jellyfin), `application/octet-stream`, `Cache-Control: private, max-age=120` |
| GET | `/api/livetv/play/:channel/seg/:name?a=&x=&u=&s=` | segment proxy: streamed (piped, not buffered), `Range` forwarded (206 + `Content-Range`), `Content-Type` from the source or the extension (`video/mp2t` for `.ts`), `Cache-Control: private, max-age=300`, aborted when the client disconnects |

All direct routes send `Access-Control-Allow-Origin: *`. The proxy only fetches URLs Skjold itself wrote into the playlists
(signed) and only from the hosts of the channel's stream (master, media playlists, key, segments) – it is not an open proxy.
Segments, the key and the geo-block all go through the server's IP.

`u` (here and in `/api/livetv/stream/…`) is the upstream URL, or `ref:<24 chars>` when the upstream URL is longer than 1000
characters (Pluto TV puts its multi-kB session token in every playlist URL; ffmpeg cuts playlist lines at 4096). The server
keeps the referenced URL in memory (up to 26 h, renewed on use); an unknown or expired reference → 404.

Pluto TV: when `direct: true` fails because the stream could not be fetched (no Pluto session, the node rejects Pluto's
hosts, the stitcher answers 4xx), `POST /api/livetv/channels/:id/playback` answers 502 with the reason in Norwegian
(«Top Gear kan ikke spilles: Pluto TV ga 404 på hovedlisten – …») instead of falling back to Jellyfin, which would fetch
the same stream. The reason also shows as `streamError` on the channel.

Admin (all `isAdmin`; every write returns the new `LiveAdminOverview` and syncs Jellyfin a couple of seconds later):

| Method | Path | Body | Notes |
|---|---|---|---|
| GET | `/api/admin/livetv` | – | `LiveAdminOverview = { engine: { mode, ready }, settings: { internalUrl, internalUrlDefault, svtApiKeySet }, relays: Relay[], routes: { groups: {groupId: relayId}, sources: {sourceId: relayId}, channels: {channelId: relayId \| "direkte"} }, groups: [{ id, label }], sources: Source[], channels: AdminChannel[], status: { channels, jellyfinChannels, logos: { withLogo, channels, missing: [{ id, name, error }] }, guide: { updatedAt, programmes, withGuide, errors[] }, guideTask: { state, progress, lastRunAt, lastStatus, lastError } \| null } }` – `Relay = { id, kind: "wireguard"\|"proxy"\|"node", name, url, tokenSet, username, passwordSet, wireguard, country, countryName, checkedAt }` (an exit: built-in WireGuard from a Proton VPN `.conf` file (recommended), a VPN proxy with its own address such as Gluetun, or another Skjold node; stored exits without `kind` are nodes; the token, the proxy password and the WireGuard `PrivateKey`/`PresharedKey` are never returned). `wireguard` (only for `kind: "wireguard"`, else null) = `{ server, endpoint, endpointHost, addresses[], dns[], publicKey, privateKeySet, presharedKeySet, tunnel: { state: "starter"\|"kjører"\|"feil"\|"mangler"\|"stoppet", message, handshakeAt, startedAt, restarts, log[] } }` (`server` = Proton's server name from the `[Peer]` comment, e.g. `DK#145`; `mangler` = the wireproxy program is missing; `handshakeAt` = last WireGuard handshake, null = never; `log` = the last lines from wireproxy with anything key-like masked); `url` is empty for WireGuard; `AdminChannel` also has `logoUrl`, `logoBackground` (as `LiveChannel`), `pluto: boolean` and `via: { relayId, name, kind, own }` (the exit the channel is fetched through, `own` = set on the channel itself) |
| GET | `/api/admin/livetv/presets` | – | `{ groups: [{ id: "no"\|"se"\|"dk"\|"int"\|"pluto", label, note, channels: [{ id, name, number, geo, geoLabel, language, kids, color, hasGuide, guideNote, sourceUrl, termsUrl, termsNote, added }] }], notAvailable: [{ name, reason, alternative }] }` – `pluto`: Pluto TV channels (ids `pluto-*`), looked up by name in Pluto's channel list for the server's (or node's) country |
| POST | `/api/admin/livetv/presets` | `{ presetIds: string[] }` | adds built-in channels (suggested number or the next free one); unknown ids → 400 |
| POST | `/api/admin/livetv/sources` | `{ name, m3uUrl, xmltvUrl?, userAgent? }` | own source: http(s) only, user agent ≤ 300 chars without control characters, the M3U is fetched and parsed (≤ 3000 channels; all on when ≤ 100), the XMLTV is checked → 400 / 502 with a Norwegian message |
| PATCH | `/api/admin/livetv/sources/:id` | `{ name?, enabled?, xmltvUrl?, userAgent? }` | `xmltvUrl` / `userAgent` only for own sources |
| POST | `/api/admin/livetv/sources/:id/reload` | – | reads the playlist again; numbers and on/off are kept, channels that left it are removed |
| DELETE | `/api/admin/livetv/sources/:id` | – | removes the source, its channels and its tuner/listing in Jellyfin |
| PATCH | `/api/admin/livetv/channels/:id` | `{ enabled?, number? (1–9999, unique → 409), name? }` | |
| DELETE | `/api/admin/livetv/channels/:id` | – | built-in channels only (own sources: turn off) |
| PUT | `/api/admin/livetv/channels/order` | `{ ids: string[] }` | numbers 1, 2, 3 … in that order, the rest follow |
| POST | `/api/admin/livetv/channels/:id/test` | – | `{ ok, ms, error, diagnosis, transcoding, direct, jellyfin }` – `direct = { ok, codecs[], reason }` (can the channel play directly via Skjold); `jellyfin = { tuner{ok, expected, actual, detail} \| null, ffmpeg{name, at, command (URLs masked), input (masked), inputKind: "skjold"\|"annen-skjold"\|"kilden"\|"ukjent", kind: "hardware"\|"source"\|"stopped"\|"other", reason, errorLines[]} \| null, hits{feed, media, key} (ISO of Jellyfin's last fetch from Skjold since start, or null), needsRefresh, verdict, error } \| { error } \| null` – the newest Jellyfin ffmpeg log for the channel (`/System/Logs`, matched by the media source of the last Jellyfin playback or the channel's Skjold/upstream URL) and whether the tuner and ffmpeg use Skjold's current address; `needsRefresh` → run `POST /api/admin/livetv/refresh` («Oppdater kanaler i Jellyfin», also done automatically a couple of seconds after channels are saved). Then fetches the stream from the server the way ffmpeg in Jellyfin does: master → the variant Skjold picks → media playlist → first segment / fMP4 init. `diagnosis = { ok, source, address (no query), steps[{label, ok, detail}], variants[{bandwidth, resolution, codecs, audioOnly, separateAudio, chosen}], audioTracks[], segment{format, video, audio[], encrypted}, hasVideo, playlist{type: "EVENT"\|"VOD"\|null, mediaSequence, segments, targetDuration, live, event, discontinuities} \| null, discontinuity{count, parts[{index, segments, seconds, format, video, audio[]}] (the last ≤ 3 parts between `#EXT-X-DISCONTINUITY`, first segment of each read), differentCodecs} \| null, key{method, host, address (masked), iv: "fra taggen"\|"sekvensnummeret", attempts[{label, status, bytes, ok, error?}], works, error} \| null, verdict }` – AES-128: the key is fetched without headers and with Origin/Referer from the channel's own site, and the live-edge segment is decrypted (AES-128-CBC) before its tracks are read. The key itself and tokens are never returned; `transcoding = { hwAccel, hwFallback }`; `relay = { id, name, country, countryName } \| null` (the node the test went through; `diagnosis.source` ends with «· via <node>»). For Pluto channels `direct.ok` does not need `CODECS` (Pluto is always H.264 + AAC) |
| POST | `/api/admin/livetv/relays` | `{ kind?: "node"\|"proxy"\|"wireguard", name, url?, token?, username?, password?, conf? }` | adds an exit. `wireguard` (recommended, docs/DIREKTE-TV.md § VPN-utgang med Proton VPN): `conf` = the whole WireGuard `.conf` file from Proton (≤ 16 kB; one `[Interface]` with `PrivateKey`, `Address`, optional `DNS`/`MTU`, one `[Peer]` with `PublicKey`, `Endpoint` host:port (IPv6 in brackets), optional `PresharedKey`/`AllowedIPs`/`PersistentKeepalive`; comments allowed; 400 with a Norwegian reason such as «[Interface] mangler PrivateKey» or «Endpoint mangler port»); the server runs wireproxy for it with an HTTP proxy on `127.0.0.1:<free port>` (config in `<data>/livetv/wireguard/<id>.conf`, mode 0600), restarts it with backoff if it crashes, and uses it like a proxy; the first VPN exit (`wireguard` or `proxy`) is routed for group `dk` (DR) unless the group already has an exit. `node` (default): Skjold Backup «Videresending for Skjold Media», `url` http(s) without credentials/query, `token` 16–200 printable ASCII; the first node is routed for group `se` (SVT). `proxy`: an HTTP proxy used with HTTPS CONNECT (e.g. `http://skjold-vpn:8888`), `url` http(s) with host and port only (no credentials, path or query), optional `username`/`password` (Basic, max 200 characters); the first proxy is routed for group `dk` (DR) → overview |
| PATCH | `/api/admin/livetv/relays/:id` | `{ name?, url?, token?, username?, password?, conf? }` | (`token` or `password` of only «•» is ignored; an empty `password` removes it; `token` only for nodes, `username`/`password` only for proxies; `conf` only for `wireguard` – «Bytt fil»: replaces the whole setup, resets `country` and restarts the tunnel; `url`/`token`/`username`/`password` on a WireGuard exit → 400; a new `name` alone does not restart it) → overview |
| DELETE | `/api/admin/livetv/relays/:id` | – | removes the exit and every route to it; for `wireguard` also stops wireproxy and deletes its config file → overview |
| POST | `/api/admin/livetv/relays/:id/test` | – | «Test forbindelse» → `{ ok, node, version, country, countryName, home, homeName, hosts[], svt: "ok"\|"sperret"\|"ikke tillatt"\|"svarte <n>"\|null, error, ms }` (`GET <node>/api/videresend/status` with the token; `home` = this server's country from Cloudflare's trace; `svt` = `api.svt.se/video/ch-svt1` fetched through the node). Also `kind`, `warning` and, for a proxy, `dr: "ok"\|"sperret"\|"svarte <n>"\|null` (DR1 fetched through the proxy), `expected`/`expectedName` (the country the proxy should exit in: from the groups routed to it, else DK); for a proxy `country` is Cloudflare's trace fetched through the proxy, and `warning` says when the country is wrong or DR answers 403. For `wireguard` the same as for a proxy, through the local wireproxy, plus `tunnel` (as in `Relay.wireguard.tunnel`); `error` is e.g. «Tunnelen kom ikke opp – sjekk at filen er fra Proton og at abonnementet har Danmark» (no WireGuard handshake) or «wireproxy finnes ikke på serveren», and `warning` «DR svarer 403 – DR sperrer trolig Protons adresser …» |
| PUT | `/api/admin/livetv/routes` | `{ kind: "group"\|"source"\|"channel", key, relayId: string \| "direkte" \| null }` | where a group / own source / channel is fetched from; `null` = inherit (group/source: directly), `"direkte"` (channels only) = directly even if the group goes via a node → overview |
| PATCH | `/api/admin/livetv/settings` | `{ internalUrl?, svtApiKey? }` | `internalUrl`: the Skjold address Jellyfin uses (empty = `http://127.0.0.1:<port>`, right for the bundled Jellyfin); `svtApiKey`: SVT Tablåtjänsten key |
| POST | `/api/admin/livetv/logos/refresh` | – | fetches every channel logo again (otherwise: missing logos on start and after changes, all of them every 7 days, misses retried after 12 h); when a logo changed Jellyfin re-reads the playlist → overview |
| POST | `/api/admin/livetv/refresh` | – | builds the guide, syncs Jellyfin and starts «Refresh Guide» → `{ ok, tuners, listings, errors, guideRefreshStarted, overview }` |

### Opptak (DVR, docs/DIREKTE-TV.md § Opptak)

Scheduled recordings of live TV, done by Skjold itself (ffmpeg `-c copy` from `feed/ch/<channel>.m3u8`, restarted and
joined when the stream stops early) into the recordings folder, which Jellyfin scans as the library «Opptak» (tvshows:
`<Title>/<Title> S<year>E<nr> - <date time> - <episode>.ts` + locked `.nfo` + `-thumb.jpg`). After each recording the
server finds the commercial breaks (Comskip with `server/comskip.ini`, else ffmpeg `blackdetect` + `silencedetect`) and
stores them as segments of type `commercial` (`jf_segments`, source `comskip`; a manual override in the segment editor
wins). Players show «Hopp over reklame» (`skipCommercials` in `Preferences`: `ask` | `auto` | `off`).
`LiveProgram.recording` (`/api/livetv/channels`, `/guide`, `/guide/search`, `/programs/:id`): `"program"` | `"series"` | `null`,
and `LiveProgram.recordingNow: boolean` (that broadcast is being recorded right now – the pulsing dot).
`RecQuality` = `"best"` | `"1080p"` | `"720p"` | `"540p"` | `"low"`: the variant in the channel's master playlist with the
highest resolution not above the choice (`best` = highest, `low` = lowest bitrate; without `RESOLUTION` the bitrate decides),
copied with `-c copy`. `null` / omitted = the default quality from the settings.
`GET /api/system/info` → `liveTv.failedRecordings` (failed in the last 24 h). Kids profiles get 403.

```ts
Recording = {
  id, ruleId: string | null, kind: "program" | "series" | "manual",
  channelId /* Skjold channel */, channelName, logoUrl, logoBackground, color: null,
  programId: string | null, title, episodeTitle, overview, imageUrl, isRepeat: boolean,
  start, end,                               // the broadcast (ISO)
  prePad, postPad,                          // minutes
  recordFrom, recordTo,                     // with padding
  status: "scheduled" | "recording" | "done" | "failed" | "cancelled", error: string | null,
  fileName: string | null, size: number | null, restarts: number,
  commercials: { status: "pending" | "running" | "done" | "failed" | "off" | null, tool: "comskip" | "ffmpeg" | null, count, breaks: [{ start, end }] },
  itemId: string | null,                    // the episode in the library «Opptak» (play it like any title)
  createdBy, startedAt, finishedAt,
  // additive (opptaksmaskinen):
  durationSeconds,                          // the window with padding
  quality: RecQuality, qualityLabel, qualityOverride: RecQuality | null,   // null = the default quality
  resolution: string | null, resolutionLabel: string | null, bandwidth: number | null,   // the variant recorded ("1280x720", "720p")
  estimatedBytesPerHour, estimatedBytes,    // done: measured; otherwise from the variant's BANDWIDTH (or typical values)
  keepForever: boolean,                     // retention never deletes it
  repeat: "once" | "daily" | "weekdays" | "weekly",   // from its manual rule
  waiting: boolean,                         // waiting for a free slot (the concurrency limit)
  conflict: { withIds, withTitles, from, to, limit } | null,
  // additive (komprimering):
  compress: CompressMode, compressLabel, compressOverride: CompressMode | null,   // null = the default
  compressMbPerHour: number | null, compressBytesPerHour: number | null,         // the target (null for "off")
  compression: { status: "pending" | "running" | "done" | "failed" | "skipped" | null,
    progress: number | null /* 0–1 while running */, running: boolean, error: string | null,
    originalSize: number | null, size: number | null /* done: before → after */, encoder: string | null /* "libx264", "hevc_vaapi" … */,
    codec: "hevc" | "h264" | null, hardware: boolean | null, height: number | null, targetBytes: number | null, at: string | null }
}
CompressMode = "off" | "small" | "medium" | "custom"   // Av, Liten (840 MB/h), Middels (1500 MB/h), Egendefinert (200–6000 MB/h); MB = 10^6 bytes
RecordingRule = { id, kind: "series" | "manual", channelId /* or "*" = all channels */, allChannels, channelName, logoUrl,
  logoBackground, title, newOnly, prePad, postPad, keepCount: number | null, keepDays: number | null, enabled, paused,
  quality, qualityLabel, qualityOverride, timeFrom: "HH:MM" | null, timeTo: "HH:MM" | null,      // series: time window (local time)
  repeat: "daily" | "weekdays" | "weekly" | null, startTime: "HH:MM" | null, durationMinutes, weekday (0 = Sunday), firstDate,  // manual
  compress, compressLabel, compressOverride, compressMbPerHour, compressBytesPerHour,   // as on Recording
  estimatedBytesPerHour /* after compression */, upcoming, recorded, nextStart: string | null, createdBy }
RecordingsOverview = { status: { folder, disk: { free, total, used } | null, comskip: boolean, commercials: "auto" | "ffmpeg" | "off",
  prePad, postPad, recordingNow, scheduled, failedRecently,
  quality: RecQuality, maxConcurrent,      // 0 = no limit
  estimate: { quality, bytesPerHour, hours: number | null,     // «Plass til ca. 42 timer i 720p» (after compression)
    compress: CompressMode, uncompressedBytesPerHour, uncompressedHours: number | null },
  scheduledBytes /* after compression */, enoughSpace: boolean | null, conflicts: number,
  compression: { mode: CompressMode, label, mbPerHour, bytesPerHour, customMbPerHour, customMin, customMax,
    codec: "auto" | "hevc" | "h264", codecUsed: "hevc" | "h264", encoder /* first one tried */, hardware: boolean,
    hardwareProblem: string | null /* the last hardware failure; skipped for 6 h */, queued: number,
    running: { id, title, progress } | null } },
  recordings: Recording[], rules: RecordingRule[],
  conflicts: [{ recordingId, title, withIds, withTitles, from, to, limit }] }
```

| Method | Path | Body | Response |
|---|---|---|---|
| GET | `/api/livetv/recordings` | – | `RecordingsOverview` (cancelled recordings without a file are left out) |
| POST | `/api/livetv/recordings` | `{ programId, prePad?, postPad?, quality?, compress?: CompressMode \| null, compressMbPerHour? (200–6000, for "custom") }` | records the programme → `{ recording, overview }`; 409 if it is already recorded, 400 for a placeholder or a finished programme |
| POST | `/api/livetv/recordings` | `{ programId, series: true, newOnly?, keepCount? (1–999), keepDays? (1–3650), prePad?, postPad? }` | a series rule: every broadcast with the same title on the channel (8 days ahead, re-planned every 10 min); `newOnly` skips repeats and episode titles already recorded → `{ rule, overview }`; 409 if the title is already a rule on the channel |
| POST | `/api/livetv/recordings` | `{ series: true, title, channelId?: id \| "*", newOnly?, keepCount?, keepDays?, timeFrom?, timeTo?, quality?, prePad?, postPad? }` | a series rule from the guide search (no programme needed); `"*"` or no channel = all channels; `timeFrom`/`timeTo` (`"18:00"`–`"23:59"`, both or neither, may wrap midnight) = only broadcasts starting in the window → `{ rule, overview }`; 409 if the title is already a rule on that channel |
| POST | `/api/livetv/recordings` | `{ channelId (Jellyfin or Skjold id), start, end, title?, repeat?: "once" \| "daily" \| "weekdays" \| "weekly", quality?, prePad? (0), postPad? (0) }` | manual recording (≤ 12 h) → `{ recording, overview }`; with `repeat` ≠ `once` a rule (`kind: "manual"`, local start time and duration) → `{ rule, overview }`, scheduled 8 days ahead at the same local time |
| All POST forms | | `quality?: RecQuality \| null` | 400 for an unknown quality |
| GET | `/api/livetv/recordings/qualities?channelId=` | – | `{ channelId, default, qualities: [{ id, label, resolution, resolutionLabel, bandwidth, estimatedBytesPerHour, measured }], compress: { default: CompressMode, codec, codecLabel, options: [{ id, label, bytesPerHour, mbPerHour }], customMin, customMax } }` – the variant each quality gives for the channel (typical values without a channel, `measured: false`) |
| GET | `/api/livetv/guide/search?q=&days=` | – | search the guide across channels (≥ 2 characters, 1–8 days, default 8) → `{ query, programs: LiveProgram[] (≤ 80, not finished, by start), titles: [{ title, count, channelIds, nextStart, imageUrl, isSeries, exact }] }` |
| PATCH | `/api/livetv/recordings/:id` | `{ quality?, prePad?, postPad?, keepForever?, compress?: CompressMode \| null, compressMbPerHour? }` | creator or admin; quality and padding only before it starts, compression only while scheduled or recording (400 otherwise: use `…/compress`) → overview |
| POST | `/api/livetv/recordings/:id/compress` | `{ compress?: "small" \| "medium" \| "custom", compressMbPerHour? }` | «Komprimer nå»: creator or admin, a done (or cancelled) recording with a file. No `compress` = the recording's own mode, or `small` when it is off; `"off"` → 400. Queued (one at a time, after commercial detection) → overview; 409 if already queued or running |
| DELETE | `/api/livetv/recordings/:id/compress` | – | stops the compression or takes it out of the queue (the original is kept) → overview |
| GET | `/api/livetv/recordings/:id/watch` | – | «Se fra start»: `{ url, live: true }` for a running recording (a signed EVENT playlist `/api/livetv/rec/<id>/index.m3u8?x=&s=`, valid 12 h; public like `feed/`), `{ itemId, live: false }` when it is done and in the library; 409 otherwise |
| PATCH | `/api/livetv/recordings/rules/:id` | `{ newOnly?, prePad?, postPad?, keepCount?, keepDays?, enabled?, quality?, timeFrom?, timeTo?, compress?: CompressMode \| null, compressMbPerHour? }` | creator or admin; new padding, quality and compression also apply to scheduled ones; pausing (`enabled: false`) or a new time window removes the scheduled ones (re-planned from the rule) → overview |
| DELETE | `/api/livetv/recordings/rules/:id` | – | stops the series (scheduled ones removed, finished ones kept) → overview |
| POST | `/api/livetv/recordings/:id/cancel` | – | cancels a scheduled one, or stops a running one (what was recorded is kept as `cancelled`) → overview |
| DELETE | `/api/livetv/recordings/:id` | – | creator or admin; deletes the file, `.nfo` and image (and the empty show folder) → overview |
| POST | `/api/livetv/recordings/:id/commercials` | – | admin: find the commercials again → overview |
| GET | `/api/admin/livetv/dvr` | – | `{ folder, prePad, postPad, commercials, quality, maxConcurrent, compress, compressMbPerHour, compressCodec, status }` |
| PATCH | `/api/admin/livetv/dvr` | `{ folder?, prePad? (0–120), postPad? (0–120), commercials?: "auto" \| "ffmpeg" \| "off", quality?: RecQuality, maxConcurrent? (0–8, 0 = no limit), compress?: CompressMode, compressMbPerHour? (200–6000), compressCodec?: "auto" \| "hevc" \| "h264" }` | `folder` must be absolute and writable (created if missing; the library «Opptak» is created for it) → 400 with a Norwegian message otherwise |

Padding defaults: 1 min before, 5 min after (`SKJOLD_RECORDINGS_DIR` sets the default folder, `/media/opptak` in Docker).
Default quality `best`, at most 2 recordings at once: one that does not fit waits (`waiting`) and starts when a slot is
free, or fails with «Ikke tatt opp: grensen er N opptak samtidig». While recording, each part is HLS in
`<folder>/.skjold-opptak/<id>.<n>/` (`index.m3u8` + `s00000.ts` …); the finished file is the segments joined.
A recording the server was down for fails («Serveren var ikke i gang da opptaket skulle gå»); every failure is also an
alert (`Logger › Varsler`, source `dvr`).

Compression (default `off`, codec `auto`) runs after the parts are joined and after commercial detection, one at a time
with `nice` 19. Target bytes per hour → video bitrate = total × 0.95 − 128 kbit/s per audio track (`maxrate` 1.5×,
`bufsize` 2×), AAC 128 kbit/s stereo, DVB subtitles/teletext copied, MPEG-TS out. Scaled down (1080p → 720p → 540p)
below 2.0/0.9 Mbit/s (H.264) or 1.2/0.55 Mbit/s (HEVC). Encoders: HEVC then H.264 in hardware (`hwAccel` from the
transcoding settings: VAAPI, QSV, NVENC), then libx264/libx265 (`-preset fast`). The output goes to
`.<name>.komprimerer` in the same folder, is checked with ffprobe (video, duration within 2 % or 10 s, smaller) and is
renamed over the original (same path; Jellyfin gets `/Library/Media/Updated` with `Modified`). On failure the original is
kept, `compression.status` is `failed` with a Norwegian `error`, and an alert is raised; not smaller → `skipped`.

For Jellyfin (public, `?k=<secret>`; the secret lives in `livetv_meta`): `GET /api/livetv/feed/<sourceId>.m3u` (enabled
channels, `tvg-id` + `tvg-chno`), `GET /api/livetv/feed/presets.xml` (XMLTV from the official schedule APIs, cached 30 min,
−1 … +7 days) and `GET /api/livetv/feed/ch/<channelId>.m3u8` (looks up the NRK/SVT/Pluto stream at play time and returns
a one-variant master whose media playlist URL points back to Skjold, or redirects). `feed/ch` is also used for own-source
channels with a Pluto URL (Skjold's own Pluto session, new `sid` each time Jellyfin opens it) and for channels routed via a
node (then never a redirect: 502 if the node fails). `GET /api/livetv/feed/<sourceId>.xml` also exists for own sources with
Pluto channels and no XMLTV URL (Pluto's guide, 24 h). Via a node, segments go through
`GET /api/livetv/stream/<channelId>/seg/<name>?u=&x=&s=` (signed like the key, streamed, `Range` forwarded).
`GET /api/admin/livetv/freetv` also lists `pluto-<cc>` entries (`pluto: true`): iptv-org's `streams/<cc>_pluto.m3u`. The media playlist and the AES-128 key go
through signed URLs (HMAC from the feed secret, bound to the channel and the upstream URL, expiring; any other value → 404):
`GET /api/livetv/stream/<channelId>/media.m3u8?r=v|a&u=&x=&s=` fetches the broadcaster's media playlist fresh (re-resolves the
channel on 401/403/404/410), trims a live list to the last 10 segments (MEDIA-SEQUENCE / DISCONTINUITY-SEQUENCE adjusted,
EVENT dropped), rewrites `#EXT-X-KEY` AES-128 URIs to `GET /api/livetv/stream/<channelId>/key?u=&x=&s=` and leaves segments
pointing at the CDN. The key route fetches the key like a browser player (no headers, then Origin/Referer from the channel's
own site), requires 16 bytes, caches it for 2 min and returns `application/octet-stream`; on failure 502 with a Norwegian
message («NRK ga 403 på nøkkelen – strømmen kan bare ses fra Norge …»), which also shows as `streamError` on the channel in
`GET /api/admin/livetv` (`AdminChannel.streamError: string | null`). Each enabled source is one Jellyfin M3U tuner (`FriendlyName` «Skjold: …»)
with one XMLTV listing provider bound to it. Tables: `livetv_sources`, `livetv_channels`, `livetv_meta` (`server/src/livetv/store.ts`).


## Gratis filmer (docs/GRATIS-FILMER.md)

Lovlig gratis innhold: spillefilmer i offentlig eiendom fra Internet Archive, hele filmer som rettighetshaverne selv legger
ut på YouTube, Blender Studio sine åpne filmer og kortfilmer/dokumentarer med fri lisens fra Wikimedia Commons. Skjold
strømmer rett fra kilden; administratorer kan laste ned til biblioteket (aldri fra YouTube). Kode: `server/src/free/`, ruter
`server/src/routes/free.ts`, web `web/src/pages/FreeFilmsPages.tsx` og Innstillinger › Gratis filmer.

Av som standard. Innstillinger (`GET/PATCH /api/settings`, admin):

| key | type (default) | effect |
|---|---|---|
| `freeFilmsEnabled` | bool (false) | av: alle `/api/free/*` svarer `404`, `freeFilms.enabled` er false |
| `freeFilmsVisibility` | `admins` \| `all` (`admins`) | hvem som ser modulen; barneprofiler (`isKid`) ser den aldri (`403`) |
| `freeFilmsSources` | `("archive"\|"youtube"\|"blender"\|"commons")[]` (alle) | kildene som brukes; ukjente gir `400` |
| `youtubeApiKey` | string (`SKJOLD_YOUTUBE_API_KEY`, tom) | valgfri YouTube Data API-nøkkel; skrives bare – GET gir `youtubeHasKey` |
| `freeMoviesFolder` | string (tom) | bibliotekmappen nedlastede filmer legges i (motorens sti, `enginePath` fra `/api/admin/free/folders`); tom = den første Skjold kan skrive til |
| `freeShowsFolder` | string (tom) | det samme for serier |
| `freeDownloadConcurrency` | `1` \| `2` (1) | samtidige nedlastinger; annet gir `400` |
| `freeDownloadMaxGb` | number (20) | største fil som lastes ned, 1–500 GB (rundes av) |

`GET /api/system/info` har `freeFilms: { enabled: false }` eller `{ enabled: true, visibility: "admins" | "all" }`. Klientene viser
«Gratis filmer» (web: under «Mer») bare når `enabled` er true, brukeren ikke er en barneprofil, og `visibility` er `all` eller
brukeren er administrator.

```ts
FreeLicence = { code: "pd" | "cc0" | "cc-by" | "cc-by-sa" | "cc-by-nd" | "cc-by-nc" | "cc-by-nc-sa" | "cc-by-nc-nd" | "youtube",
                label: string /* «Offentlig eiendom», «CC BY 3.0», «Lagt ut gratis av rettighetshaveren» */, url: string | null }
FreeItem = {
  id: string,                          // "<source>:<sourceId>"
  source: "archive" | "youtube" | "blender" | "commons",
  sourceId: string,                    // Archive-identifikator, YouTube-video-id, Blender-slug, Commons-filnavn uten «File:»
  title, year: number | null, overview: string | null, runtime: number | null /* sekunder */,
  posterUrl: string | null,            // 2:3 / kvadratisk (Archive), absolutt https-adresse hos kilden
  thumbUrl: string | null,             // 16:9 (YouTube, Commons, Blender)
  licence: FreeLicence, attribution: string | null, sourceUrl: string, sourceLabel: string,
  kind: "film" | "series",             // serie: sourceId «serie:<nøkkel>» (flere poster) eller en Archive-id med mange episodefiler
  download: FreeDownloadState | null   // nedlasting til biblioteket (alle brukere ser tilstanden)
}
FreeDownloadState = { status: "queued" | "running" | "done" | "failed" | "cancelled", progress: number /* 0–1 */,
                      done?: number, total?: number /* serier: episoder ferdig / totalt */ }
FreePlay = { kind: "file", url, mime: string | null, width: number | null, height: number | null, sizeBytes: number | null }
         | { kind: "youtube", videoId, embedUrl /* youtube-nocookie.com */, watchUrl }
FreeEpisode = {
  id: string,                          // «<Archive-id>» (én post = én episode) eller «<Archive-id>/<filnavn>»
  season: number, episode: number, title: string, year: number | null, runtime: number | null,
  itemId: string,                      // Archive-posten
  file: string | null,                 // null: spill/åpne via GET /api/free/items/archive/<itemId>
  play: FreePlay | null,               // satt når file er satt
  thumbUrl: string | null, licence: FreeLicence, sourceUrl: string, download: FreeDownloadState | null
}
FreeDetail = FreeItem & {
  play: FreePlay | null,               // null for serier
  tags: string[],
  episodes?: FreeEpisode[],            // bare serier
  seriesId?: string,                   // filmen er en episode av denne serien («archive:serie:<nøkkel>»)
  downloadable: boolean                // false for YouTube («Kan bare strømmes») og uten fil
}
FreeRow = { id, title, source, layout: "poster" | "thumb", items: FreeItem[] }
FreeDownload = {
  id, itemId /* film: FreeItem.id; episode: «<serie-id>#<episode-id>» */, seriesId: string | null, kind: "film" | "episode",
  title, status: FreeDownloadState["status"], progress: number, bytesDone: number, bytesTotal: number | null,
  speed: number | null /* byte/s */, error: string | null,
  folder: string /* bibliotekmappen, motorens sti */, path: string /* «Tittel (År)/Tittel (År).mp4» */,
  createdAt, finishedAt: string | null, missing: boolean /* ferdig, men filen er borte */
}
FreeFolder = { path: string | null /* Skjolds sti; null = Skjold ser ikke mappen */, enginePath: string, library: string,
               libraryId: string | null, type: "movies" | "shows", writable: boolean, error: string | null, freeBytes: number | null }
```

| Method | Path | Auth | Response |
|---|---|---|---|
| GET | `/api/free/rows` | bruker med tilgang | `{ rows: FreeRow[], errors: { source, message }[] }` – rader (Archive, `poster`): `populaert` «Populært å laste ned» (vanlige brukere: «Populært»), `kjente-klassikere` «Kjente klassikere», `ikke-i-biblioteket` «Ikke i biblioteket ennå» (bare admin), `serier` «Serier og tegnefilmer», `klassikere`, `film-noir`, `skrekk`, `stumfilm`, `komedie`; så `youtube` «Fra YouTube» (`thumb`) og `kortfilmer` «Kortfilmer og dokumentarer» (Blender + Commons, `thumb`). Tomme rader utelates; en kilde som feiler gir en norsk melding i `errors`. `Cache-Control: private, no-cache` (tilstanden for nedlastingene endrer seg) |
| GET | `/api/free/search?q=` | bruker med tilgang | `{ query, sections: { source, title, items: FreeItem[] }[], errors }`; `q` minst 2 tegn (ellers `400`) |
| GET | `/api/free/items/:source/:id` | bruker med tilgang | `FreeDetail`; `404` når filmen ikke består lisensregelen, YouTube-videoen ikke er fra en godkjent kanal, eller kilden er slått av. Serier: `/api/free/items/archive/serie%3A<nøkkel>` |
| POST | `/api/admin/free/test` | admin | tømmer bufferen og henter litt fra hver kilde → `{ sources: { source, label, ok, ms, count, error }[] }` |
| POST | `/api/admin/free/clear-cache` | admin | `{ ok: true }` |
| GET | `/api/admin/free/folders` | admin | `{ movies: FreeFolder[], shows: FreeFolder[] }` – bibliotekmappene (Jellyfin: VirtualFolders med `movies`/`tvshows`; innebygd: `libraries`) og om Skjold kan skrive dit |
| GET | `/api/admin/free/downloads` | admin | `{ downloads: FreeDownload[] }`, nyeste først |
| POST | `/api/admin/free/downloads` | admin | body `{ source, id, episodes?: string[] }` → `{ downloads: FreeDownload[] }`. Film: én; serie: alle episodene, eller bare `episodes` (`FreeEpisode.id`). En enkelt Archive-post som er en episode lastes ned som episode av serien. Allerede i kø eller ferdig (og filen finnes): samme nedlasting igjen. `400` «Kan bare strømmes» for YouTube, `400` uten fil eller for stor fil, `409` uten bibliotek eller uten skrivetilgang (norsk forklaring) |
| POST | `/api/admin/free/downloads/:id/cancel` | admin | `FreeDownload` (`cancelled`); `.part`-filen slettes |
| POST | `/api/admin/free/downloads/:id/retry` | admin | `FreeDownload` (`queued`); fortsetter der den slapp (Range) |
| DELETE | `/api/admin/free/downloads/:id` | admin | `{ ok: true }` – fjerner fra listen (avbryter først), filen i biblioteket blir liggende |

Avspilling: `kind: "file"` spilles direkte fra kilden i en `<video>` (archive.org, upload.wikimedia.org og download.blender.org
støtter Range; CORS trengs ikke). `kind: "youtube"` spilles i YouTube sin innebygde spiller (`embedUrl`); last aldri ned fra YouTube.
Ingen fremdrift eller «sett»-status lagres for Gratis filmer. En episode med `file` spilles i web fra
`/gratis/:source/:id/spill?ep=<episode-id>`; uten `file` fra posten sin egen side.

Nedlasting (docs/GRATIS-FILMER.md «Last ned til biblioteket»): bare filer fra `archive.org`, `upload.wikimedia.org` og
`download.blender.org`. Navn: `Tittel (År)/Tittel (År).ext` og `Serie/Season 01/Serie - S01E01 - Episodenavn.ext`, med
`<filnavn>.nfo` (lisens og kilde i `<plot>`), `kilde.txt` (og `tvshow.nfo` for serier). Midlertidig fil i
`<bibliotek>/.skjold-nedlasting/`, flyttes på plass med `rename`. Køen `free-download` (tasks.ts), tabellen `free_downloads`;
det som var i kø eller i gang, startes igjen ved oppstart. Ferdig → delvis skanning av den nye mappen
(`jellyfinScanChanges`) eller skanning av biblioteket (innebygd motor).

Buffer: svarene fra kildene ligger i minnet og i tabellen `free_cache` (rader 6 t, detaljer 24 t, søk og RSS 1 t, kanal-id-er 7 døgn).
Feiler en kilde, brukes et utløpt svar hvis det finnes. Tidsavbrudd 12 s per kall.

## Plex-synk (docs/PLEX-SYNK.md)

Med innebygd motor sjekker `GET /api/home` også Plex og separat Jellyfin for tilknyttet profil. `POST /api/playback/progress` melder pause og stopp etter lokal lagring. Endret settstatus meldes for hver berørt film eller episode.

Alle rutene nedenfor krever administrator. Nøkkelen sendes bare inn, aldri i svar. Ekstern Jellyfin brukes bare med innebygd motor.

| Kall | Innhold og svar |
|---|---|
| GET /api/admin/plex | Oversikten har også `builtin` og `externalJellyfin[]` med userId, url, name, lastSync, error og matched. engineReady er sann også for innebygd motor. |
| POST /api/admin/jellyfin-sync/users | Send url og key. Returnerer liste med id og name for tilgjengelige brukere. |
| PUT /api/admin/jellyfin-sync | Send url, key, userId og remoteId. Kobler profil og starter første synk i bakgrunnen. Returnerer oversikten. |
| POST /api/admin/jellyfin-sync/:id | Synkroniser Skjold-profilen og returner oversikten. Se error for siste feil. |
| DELETE /api/admin/jellyfin-sync/:id | Fjern koblingen for Skjold-profilen og returner oversikten. |

Med Jellyfin og aktiv Plex-import sjekker `GET /api/home` nylige stoppunkter for den koblede profilen før Hjem hentes fra hurtigbufferen. Etter 900 ms fortsetter sjekken i bakgrunnen. Ved eksport utløser overgang til pause i `POST /api/playback/progress` synk etter at Jellyfin har tatt imot fremdriften. Ingen nye felt.

Toveis synk av visningsstatus (sett / ikke sett, fremdrift, sist sett, antall visninger) mellom Plex og Skjold med begge motorene. Kode: `server/src/plex/`, ruter `server/src/routes/plex.ts`, web
`web/src/pages/settings/PlexSyncPage.tsx` (Innstillinger › Server › Tillegg › Plex- og Jellyfin-synk med egen motor). Alt under `/api/admin/plex` krever administrator.

Innstillingene (`plexUrl`, `plexToken`, `plexDirection`, `plexSyncEnabled`, `plexAccount`, `plexServer`, `plexClientId`,
`plexWebhookSecret`) skrives bare av endepunktene under – `PATCH /api/settings` ignorerer dem. `GET /api/settings` gir
`plexHasToken`, aldri tokenet eller webhook-nøkkelen.

| Method | Path | Notes |
|---|---|---|
| GET | `/api/admin/plex` | `PlexOverview` (under) |
| PUT | `/api/admin/plex` | `{ url?, token?, direction?: "both"\|"from-plex"\|"to-plex", enabled?: bool }` → `PlexOverview & { serverError }`. `url` uten `http://` får det (og port 32400). Nytt `token` henter kontoen, leser serveren og kobler den første administratoren til hovedkontoen hvis ingen er koblet; maskert verdi (`••••`) = uendret |
| POST | `/api/admin/plex/test` | `{ url?, token? }` (tomt = det lagrede) → `{ ok, url, name, version, machineId }` eller `{ ok: false, error }` med norsk forklaring (feil token, ingen svarer på porten, fant ikke adressen, sertifikat) |
| POST | `/api/admin/plex/pin` | «Logg inn med Plex»: `POST https://plex.tv/api/v2/pins?strong=true` → `{ id, code, authUrl, expiresAt }`. `authUrl` = `https://app.plex.tv/auth#?clientID=…&code=…&context[device][product]=Skjold Media` |
| GET | `/api/admin/plex/pin/:id` | `{ done: false }` til brukeren har godkjent; så `{ done: true, account, serverError, overview }` (tokenet lagres på serveren) |
| GET | `/api/admin/plex/servers` | serverne på kontoen (`/api/v2/resources?includeHttps=1`): `{ name, owned, machineId, connections: { uri, local }[] }[]`, lokale først |
| GET | `/api/admin/plex/accounts` | Plex-brukerne som kan kobles: `{ id, title, isMain, protected }[]` (hovedkontoen + Plex Home) |
| PUT | `/api/admin/plex/users/:userId` | `{ plexUserId: number \| null, pin? }` → `PlexOverview`. `null` kobler fra. Plex Home-bruker: `POST /api/v2/home/users/{uuid}/switch` (med `pin` når brukeren er beskyttet; feil PIN → `400`), og serverens token for brukeren fra ressurslisten hans |
| POST | `/api/admin/plex/sync` | `{ full?: bool, userId?: string, reset?: bool }` → starter en synk i bakgrunnen («Synk nå»), gir `PlexOverview`. `userId` = bare den profilen (ukjent eller ikke koblet → `404`). `reset` (krever `userId`, ellers `400`) = «Synk alt på nytt (full)»: glemmer det som er husket for profilen (`plex_state`) og sammenligner hele biblioteket som første gang. Pågår en synk, kjøres den nye etterpå |
| GET | `/api/admin/plex/compare?userId=…&limit=30` | «Sammenlign med Plex»: Plex' egen «Fortsett å se» for Plex-brukeren til profilen (`/hubs/continueWatching/items`, eldre Plex: `/library/onDeck`), de `limit` (≤ 60) nyeste, sammenlignet med Skjold → `PlexCompare` (under). Ikke koblet → `404`; Plex ikke koblet / valgt Jellyfin-motor utilgjengelig → `409`. Bare lesing |
| POST | `/api/admin/plex/compare/sync` | «Synk dette»: `{ userId, ratingKey }` → `{ ok, matched, toSkjold, toPlex, error }`. Synker elementet nå (matcher det først hvis det mangler kobling; `matched: false` = finnes ikke i Skjold). Sitter det fast – ulike sider uten at noen er endret siden forrige synk – glemmes det som er husket for elementet, så det sammenlignes som første gang |
| DELETE | `/api/admin/plex` | kobler fra: glemmer token, konto, brukerkoblinger, matching og synket tilstand. Ingenting endres i Plex eller Skjold |
| POST | `/api/plex/webhook?key=<hemmelig>` | offentlig. Plex' webhook (Plex Pass): multipart med feltet `payload` (JSON). `media.scrobble`, `media.stop` og `media.pause` for filmer og episoder synker elementet med en gang fra Plex. Feil nøkkel → `404`. Andre hendelser, en annen server (`Server.uuid`) eller en Plex-bruker som ikke er koblet → `{ ok: true, ignored: true }`. Eieren av serveren kommer som `Account.id: 1` og regnes som hovedkontoen |

```ts
PlexRunStats = { kind: "full" | "incremental" | "item", matched: number, total: number, toPlex: number, toSkjold: number, errors: number, done: number }
PlexOverview = {
  engineReady: boolean,                  // Innebygd motor eller Jellyfin-motoren er klar
  url: string, hasToken: boolean,
  account: { id, uuid, username, title } | null,
  server: { name, machineId, version } | null,
  direction: "both" | "from-plex" | "to-plex", enabled: boolean,
  webhookUrl: string | null,             // med nøkkelen – bare for administratorer
  linkedItems: number,                   // matchede filmer og episoder
  users: { id, username, isAdmin, isKid, plex: { id, title, isMain, lastSyncAt } | null }[],
  status: { running, kind, phase, progress: PlexRunStats | null, startedAt, nextRunAt,
            lastRun: (PlexRunStats & { at, finishedAt, error: string | null }) | null },
  log: { at, user, title, change, direction: "from-plex" | "to-plex" }[],   // de siste 20: «Breaking Bad S01E03 – sett (fra Plex)»
  errors: { at, user, title, change, direction: "error" }[],                // de siste 5
}
PlexCompare = {
  userId, username, plexUser: string, isMain: boolean,
  source: "continueWatching" | "onDeck", direction, cwWeeks: number, fetchedAt: string,
  items: {
    ratingKey, kind: "movie" | "episode", title,          // «Breaking Bad S01E02» / «Alien (1979)»
    name: string | null, showTitle: string | null, season: number | null, episode: number | null,
    posterUrl: string | null,                             // fra Skjold (bare matchet) – Plex' bilder krever tokenet
    plex: { played, posMs, durationMs: number | null, count, lastViewedAt: string | null },
    match: { jfId, by: "imdb" | "tmdb" | "tvdb" | "episode" | "path", byLabel, saved: boolean } | null,  // saved=false: funnet nå, ikke koblet ennå
    reason: string | null,                                // hvorfor ikke matchet («Finnes ikke i Skjold-biblioteket: ingen film med IMDb tt…, fil-stien «…/mappe/fil.mkv» er ukjent.»)
    skjold: { played, posMs, count, lastPlayedAt: string | null, inHome: boolean } | null,   // inHome: i «Fortsett å se» / «Neste episode» i Skjold
    status: "same" | "pending" | "unmatched" | "blocked",
    statusText: string,                                   // «Likt», «Venter på synk», «Ikke matchet», «Plex vinner ikke fordi …»
    note: string | null,                                  // hva synken gjør, og hvorfor elementet ikke står i «Fortsett å se» i Skjold
  }[],
}
```

Plex-kallene Skjold gjør (tokenet alltid i `X-Plex-Token`-overskriften, `X-Plex-Product: Skjold Media` og en fast
`X-Plex-Client-Identifier`): `GET /library/sections`, `GET /library/sections/{id}/all?type=1|2|4&includeGuids=1` (sider på 1000,
inkrementelt med `lastViewedAt>>=<sekunder>` for filmer og `episode.lastViewedAt>>=<sekunder>` for episoder – i et
seriebibliotek gjelder et filter uten prefiks serien), `GET /hubs/continueWatching/items` (eldre Plex: `/library/onDeck`),
`GET /library/metadata/{id,id,…}?includeGuids=1`, `GET /:/scrobble`, `/:/unscrobble` og
`/:/progress?key=…&time=<ms>&state=stopped` (alle med `identifier=com.plexapp.plugins.library`). Mot Jellyfin:
`GET /Items?userId=…&sortBy=DatePlayed&sortOrder=Descending` (inkrementelt; ikke `minDateLastSavedForUser`, som i
Jellyfin 10.10 og 10.11 gjelder elementets metadata, ikke brukerdataene), `POST /UserItems/{id}/UserData?userId=…`
(svaret lest tilbake før tilstanden lagres), og for «Sammenlign med Plex» `GET /UserItems/Resume` og `GET /Shows/NextUp`.

Tabeller (`server/src/plex/store.ts`): `plex_users`, `plex_links`, `plex_state`, `plex_log`.

## Førstegangsoppsett på web

Begge kall krever administrator. Fremdriften er felles for serveren.

- `GET /api/admin/setup` gir `{ studio: boolean, step: string }`. Nye frittstående servere starter på `server`. Eldre frittstående servere med brukere og uten lagret steg gir `fullfort`. Med `STUDIO_PRIVATE=1` og uten lagret steg gir serveren `sjekk`. Klienten går da til Samlingen bare ved en vellykket, tom liste fra `GET /api/libraries` i aktiv motor.
- `PUT /api/admin/setup` tar `{ step }` og gir `{ ok: true }`. Gyldige verdier er `server`, `biblioteker`, `avspilling`, `metadata`, `funksjoner`, `tilgang`, `ferdig` (gjennomgang) og `fullfort`. Ugyldig steg gir 400. Etter `fullfort` ignoreres senere steg. Kallet endrer bare `settings.mediaSetupStep`, ikke innlogging, bibliotek eller avspillingsvalg.


## Personlige kanaler, år og tilbakeblikk (28.12.2026)

Alle kall krever innlogging. GET /api/me/channels gir [{id,name,count,order,programs:[{id,title,start,end}]}]. Tid er millisekunder siden epoken. Første program går nå. POST samme sted med {name,ids} oppretter et fast utvalg med opptil 100 filmer eller episoder. Maks 12 kanaler per profil. DELETE /api/me/channels/:id fjerner bare egen kanal. Begge gir oppdatert liste. Tilgang til innhold kontrolleres på nytt ved lesing.

GET /api/me/year?year=2026 gir {year,seconds,movies,episodes,days,streak,marathon,longestDay,discoveries,series,devices,genres,monthly}. Tid i sekunder, UTC, siste fire felter er lister av {name,seconds}. server=1 krever administrator. Sjangre estimeres fra de 200 mest sette titlene. Historikkens lagringstid og manglende metadata påvirker resultatet.
POST /api/items/:id/recap tar {keyword?,until?}. Resultatet {until,language,lines:[{at,text}]} har sekunder og avgrenses til lagret posisjon. Uten visning eller tekstspor får klienten 400. Ingen eksterne KI-kall.



## Undertekster og kontroll av medier (28.12.2026)

GET /api/items støtter missingText=nor|eng|swe|dan for type=movie eller episode. Tvungne spor teller ikke. Jellyfin leser spor sidevis. Ved flere treff er total et nedre anslag fram til siste side.
GET /api/items/:id/subtitles/search?language=nor,eng tar 1–10 språk. Ved tomt treff prøves tittelen hos OpenSubtitles. Mislykkede leverandørkall kan gi 502. Søket er åpent for innloggede. POST /api/items/:id/subtitles med {fileName,content,language} (tekst) og POST /api/items/:id/subtitles/download krever administrator siden spor deles. Eldre klienter får 403 uten denne rollen.

GET /api/admin/media-check viser siste kontroll i minnet. POST samme sted med {} starter eller viser pågående kontroll. {stop:true} stanser etter gjeldende fil. Begge krever administrator og gir {running,checked,healthy,stopped,error,issues:[{id,title,reason}]}. De første 500 avvikene vises. Kontrollen endrer ingen filer og krever lokal lesetilgang også med Jellyfin.
## Bibliotekverktøy og avspilling (28.12.2026)

- PATCH /api/me/preferences tar smartLists (inntil 32 søk à 180 tegn) og favoriteChannels (inntil 256 kanal-ID-er à 256 tegn), begge string[], standard tomme.
- GET /api/me/calendar-history?month=2026-12 gir høyst 500 egne synlige rader med id, at (UTC), title, seconds og userData.lastPlayedAt. Ugyldig måned gir 400.
- GET /api/admin/subtitle-night og PUT samme sted med {enabled:boolean,language:string} gir {enabled,language,last,checked,added,errors,busy}. Sist kjørt i millisekunder. Administrator. Standard av. nor, eng, dan, swe eller fin. Inntil 50 titler per runde, bare helt treff på fil og språk.
- GET /api/admin/transcription gir {available:boolean,models:string[]}. POST /api/items/:id/transcribe med {model:string,language:string} gir {taskId:string}. Samme språkvalg. Administrator. Ukjent modell, språk eller utilgjengelig fil gir 400. Begge motorer krever lokal filtilgang.
- Romvisningen har queue (inntil 20 elementer) og members[].buffering. POST /api/party/:code/queue med {action:"add"|"remove"|"play",itemId:string} krever vert og gir romvisningen. 409 ved full kø eller samtidig endring. POST /api/party/:code/buffer med {itemId:string,buffering:boolean} krever medlemskap og gjeldende element og gir {ok:true}.

## Enheter, vedlikehold og tekst (28.12.2026)

- Innlogget POST /api/me/remote med {id,name,title,itemId,position,paused}. De første fire er tekst, posisjon i sekunder, paused er boolsk. En tilfeldig klient-ID (16–80 tegn) gjelder for en spiller. Send tom itemId ved tomgang. Gir {devices:[samme felter],command:null|{action,itemId,position}}. Klienten spør hvert andre sekund ved aktivert fjernstyring. Maks 32 enheter per bruker, fjernes etter 20 sekunders fravær ved neste oppslag. Ingen OS-token kreves utover normal godkjent økt.
- POST /api/me/remote/control med {target,action,source?,position?} gir {ok:true}. pause, play, seek (absolutte sekunder) og move (fra source til target). Move krever tilgang til tittelen, sender open til målet og pauser kilden først når målet melder avspilling av samme tittel innen 30 sekunder. Enhetslisten gjelder bare samme bruker. 400 ved ugyldige valg, 404 ved frakoblet mål eller manglende tilgang.
- GET /api/items/:id/preview.mp4 gir et lydløst klipp på opptil 12 s (H.264, 854 piksler bredt). Krever tilgang til film eller episode og en lokalt lesbar fil for begge motorer. Ingen endring av historikk. 404 ved manglende klipp, 429 ved opptatt kapasitet.
- PUT /api/me/series-subtitles med {series:string,language:string,forced:boolean,hearingImpaired:boolean} gir {ok:true}. Tomt språk nullstiller, ellers tre små bokstaver. Opptil 200 serier i brukerens preferences.seriesSubtitles. Ved avspilling går eksplisitt valg foran seriepreferanse, deretter globalt valg. Spor-ID-er gjenbrukes ikke mellom episoder.
- POST /api/subtitles/:id/analyze (administrator) med {sync?:boolean,clean?:boolean} gir {score,errors,fast,ads,language,mismatch,count,offsetMs,removed}. Score 0–100 beskriver lesbarhet og tidskoder. ads er nullbaserte linjeindekser. language og offsetMs kan være null ved usikkerhet. sync bruker opptil ti minutter fra første lokale lydspor og søker ±15 s. Klienten lagrer valgt korreksjon med eksisterende PATCH. clean fjerner bare hele reklamelinjer fra en redigert kopi. Originalen beholdes. Jellyfin og OpenSubtitles søkes parallelt med konfigurert nøkkel. Innebygd motor bruker OpenSubtitles.
- GET /api/admin/automation gir {plan,status,inspection,gpu:[{name,load,temp}],sessions:[{device,method,title,reasons,quality}]}. GPU-verdi i prosent og grader Celsius eller null. PUT samme sted tar og returnerer plan med inspect, prepare, posters og onImport (boolske, av som standard) og language (nor, dan, swe, eng eller fin). 403 uten administrator. Serveren bruker settings, eksisterende vedlikeholdsvindu og nedlastingskøer. Ingen nye porter eller migreringer.

## Nøkkelbilder (28.12.2026)

Ingen endring i kallene. Den innebygde motoren lagrer segmentplanen per kilde etter skanning og sjekker filsti, størrelse, endringstid og varighet ved avspilling. Etter fire sekunder uten svar starter en voksende EVENT-liste mens analysen fortsetter.

Profilfeltet subtitleFallbacks er en valgfri ordnet liste med opptil tre språk på tre bokstaver. Standard er tom liste.

GET /api/admin/media-check viser siste kontroll i minnet. POST samme sted med {} starter eller viser pågående kontroll. {stop:true} stanser etter gjeldende fil. Begge krever administrator og gir {running,checked,healthy,stopped,error,issues:[{id,title,reason}]}. De første 500 avvikene vises. Kontrollen endrer ingen filer og krever lokal lesetilgang også med Jellyfin.

Profilvalget `preferSDH` prioriterer tekst for hørselshemmede innen samme språk og sportype. Se [Media-tjenester](MEDIA-TJENESTER.md).

## DVD og bakgrunnsjobber

- POST `/api/items/:id/dvd` med `{session,sourceId}` starter avspilling for en voksenprofil. Bruk en tilfeldig UUID som session. Binærstrømmen har ett typeoktett og fire byte usignert lengde i nettverksrekkefølge per pakke. Type 0 er livstegn, 1 er JPEG og 2 er PCM S16LE, 48 kHz stereo.
- POST `/api/dvd/:session/control` med `{action}` fra samme bruker. Handlinger er menu, root, title, audio, subtitles, up, down, left, right, enter, pause, play, stop og click. For click sendes også x og y fra 0 til 1 i selve bildet.
- POST `/api/items/:id/subtitle-job` med `{sourceId,trackId,target,translate}` returnerer taskId for administrator. Bruk tre bokstaver for språk og boolean for translate. Ved false leses bildesporet med OCR.
- Strømmingsnoder mottar POST `/transcode` fra Media med egen jobbautorisasjon og kortvarig filbillett. Klienter følger HLS-adressen fra avspillingssvaret.

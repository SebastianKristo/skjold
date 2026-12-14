# Skjold Huske – API-kontrakten

Skjold Huske er påminnelsesappen i Skjold-familien. Den bygger på Gjøremål i Skjoldlab: samme lister, oppgaver, deling,
Glimt og synk med Home Assistant. Huske legger til egen rekkefølge, grupper av lister, Utsett, steder og påminnelser.

Denne siden er kontrakten for nettversjonen (`/huske/`) og for Android- og Apple-appene som kommer. Alt står på serveren.
Klientene viser tekstene serveren gir (for eksempel `dueText` «fre 18. des 10:00») og regner ikke selv.

**Egen tjeneste:** Skjold Huske finnes også som egen server med eget Docker-image (`huske/` i samle-repoet, port 8383,
`huske.skjold-lab.com`). Den bruker den samme koden og det samme API-et, så appene trenger bare en ny adresse.
Innlogging der: `hk_`-token i stedet for `fh_`. Se `huske/docs/KONTRAKT.md` i samle-repoet.

- Server: `server/gjoremal/huske.js` (API, påminnelser) og `server/gjoremal/tolker.js` («Skriv som du snakker»).
- Oppgavene og listene: `server/gjoremal/routes.js` (`/api/tasks`). Huske endrer ikke reglene der.
- Nettsiden: `public/huske.html`, `public/js/huske/`, `public/css/pages/huske.css`.
- Tester: `test/huske-api.test.js`, `test/huske-tolker.test.js` og testvektorene `shared/testvektorer/huske-tolker.json`.

## Innlogging

Som resten av Skjoldlab: sesjonscookie (web) eller `Authorization: Bearer <app-token>` (appene, `POST /finans/api/login`
eller «Logg inn med Skjold»). Endringer krever skrivetilgang. Alt er per bruker: hver bruker ser sine egne lister og listene
som er delt med dem. Grupper, innstillinger og steder er alltid bare dine.

Unntak: `POST /api/huske/action` og `GET /huske/handling` bruker en signert lenke (se «Handlinger i varselet»).

## Datoer og tider

- «I dag» er alltid datoen i Oslo.
- `due` er `YYYY-MM-DD`, `time` er `HH:MM` (Oslo-tid) eller `null` (hele dagen).
- Tidspunkter (`remindAt`, `snoozeUntil`, `at`) er ISO 8601 i UTC.

## Oppgaven

Oppgavene er de samme som i `GET /api/tasks`. Huske legger til disse feltene (alle klienter får dem, også Gjøremål):

| Felt | Type | Betyr |
|---|---|---|
| `pos` | tall eller `null` | Egen rekkefølge i lista (lavest først). `null` = ikke sortert ennå (havner sist, eldste først) |
| `remindAt` | ISO eller `null` | Når påminnelsen kommer. Utsatt vinner. Uten dato: `null` |
| `snoozeUntil` | ISO eller `null` | Satt når oppgaven er utsatt og utsettelsen fortsatt gjelder |
| `dueText` | tekst | «I dag 18:00», «I morgen», «fre 18. des 10:00» |
| `dueState` | `'over'`, `'today'` eller `null` | Forfalt, i dag, ellers ingenting |
| `repText` | tekst | «Hver dag», «Hver fredag», «Hver måned den 15.» |
| `earlyText` | tekst | «1 time før» |
| `placeText` | tekst | «Når du kommer til Hytta», «Når du drar hjemmefra» |
| `geoRadius`, `geoOn` | tall, `'arrive'`/`'leave'` | Stedsvarselet (fra `geo`) |
| `sourceText` | tekst eller `null` | Teksten oppgaven ble laget av i «Skriv som du snakker» |

Fra før (Gjøremål): `id`, `title`, `list`, `due`, `time`, `rep` (`none`, `daily`, `weekdays`, `weekly`, `biweekly`, `monthly`,
`yearly`), `early` (`none`, `5m`, `15m`, `30m`, `1h`, `1d`, `2d`, `1w`), `flag` (hengemerket), `assignee`, `note`, `subs`
(`[{id, n, done}]`), `place` (`store`, `home`, `leave`, `work`, `cabin`), `geo` (`{lat, lon, label, radius, on}`), `done`,
`doneAt`, `createdBy`, `createdAtIso` og resten. Endre en oppgave med `PATCH /api/tasks/:id` som før. `geo.radius` er
50–5000 meter (standard 150), `geo.on` er `arrive` (standard) eller `leave`.

## Oversikten

### `GET /api/huske`

Alt en klient trenger for å tegne appen. Hent på nytt når sanntid sier at noe er endret.

```json
{
  "today": "2026-12-13",
  "now": "2026-12-13T18:00:00.000Z",
  "me": { "id": "u-seb", "name": "Sebastian", "avatarUrl": null, "initials": "S" },
  "hello": "I dag, søn 13. des · 4 nå · 0 forfalt",
  "smart": [{ "id": "na", "name": "Nå", "description": "Forfalt og i dag", "icon": "na", "count": 4 }],
  "views": {
    "na": [{ "key": "over", "title": "Forfalt", "tone": "over", "ids": [12] }, { "key": "idag", "title": "I dag · søn 13. des", "tone": null, "ids": [3, 7] }],
    "fremover": [{ "key": "2026-12-18", "title": "fre 18. des", "ids": [4] }],
    "merket": [], "meg": [], "alt": [], "gjort": []
  },
  "lists": [{ "id": "hjemme", "name": "Hjemme", "color": "#d9a441", "members": [], "open": 6, "done": 1, "total": 7,
    "meter": 1, "meterText": "1 av 7 gjort", "sub": "6 åpne · 1 gjort", "sharedText": "Delt med Ingrid · sanntid",
    "order": [3, 7, 4], "doneIds": [9] }],
  "groups": [{ "id": "g1a2b3c4d5", "name": "Familien", "collapsed": false, "lists": ["hjemme", "handleliste"] }],
  "ungrouped": ["jobb"],
  "items": [],
  "members": [{ "id": "u-ingrid", "name": "Ingrid Hansen", "avatarUrl": null }],
  "defaultList": "mine",
  "settings": { "channels": { "web": true, "app": true, "ha": false } },
  "ha": { "enabled": true, "linked": 2, "text": "Synket med Home Assistant · 18:02", "lists": [] }
}
```

- **De faste listene** (`smart`, i denne rekkefølgen): `na` Nå (forfalt og i dag), `fremover` (alt med dato etter i dag,
  én seksjon per dag), `merket` (hengemerket), `meg` Til meg (gitt til deg), `alt` (alle åpne, én seksjon per liste),
  `gjort` (fullført de siste 30 dagene). `views[id]` er seksjonene med oppgave-id-er i riktig rekkefølge.
- **Listene** står i brukerens rekkefølge (gruppene først, så de uten gruppe). `order` er de åpne oppgavene i egen
  rekkefølge, `doneIds` de fullførte (nyeste først).
- **Stolpemåleren** ved listenavnet: `meter` er 0–5 (andelen gjort, avrundet til femtedeler).
- **Delt:** `members` (eier og medlemmer med farge), `sharedText` («Delt med Ingrid og Ola · sanntid») eller `null`.
- `items` er alle oppgavene klienten trenger: åpne, og fullførte de siste 30 dagene.
- Første gang en bruker åpner Huske, lages gruppene «Delte» og «Bare meg». Brukeren kan gi dem nytt navn, flytte og slette.

## Skriv som du snakker

### `POST /api/huske/parse {text, list?}`

Hva tolkeren forsto, uten å lagre. Kall det mens brukeren skriver (vent 100–150 ms etter siste tast). `list` er lista som
er åpen (nye oppgaver havner der når teksten ikke sier noe annet). Maks 400 tegn.

```json
{ "title": "Tannlege", "due": "2026-12-18", "time": "10:00", "rep": "none", "early": "1h", "flag": false,
  "list": { "id": "hjemme", "name": "Hjemme", "via": "aktiv" }, "assignee": null, "place": null, "geo": null, "placeText": null,
  "items": [], "edit": null, "understood": true, "errors": [],
  "chips": [{ "kind": "due", "text": "fre 18. des" }, { "kind": "time", "text": "kl 10:00" }, { "kind": "early", "text": "Varsel 1 time før" }, { "kind": "list", "text": "→ Hjemme" }] }
```

Vis `chips` under feltet («Glimt forstår: fre 18. des · kl 10:00 · Varsel 1 time før»). `kind` er `title`, `items`,
`due`, `time`, `rep`, `early`, `place`, `assignee`, `flag`, `list` eller `edit`. `errors` er `[{field, message}]`.

### `POST /api/huske/add {text, list?, view?, lastId?}`

Lager oppgaven (eller flere) fra teksten. → `201 {items, parsed, toast:{text, detail}}`.

- `view`: den faste lista som er åpen. `merket` gir hengemerket, `meg` gir oppgaven til deg, `na` setter dato i dag.
- Flere ting på én linje i en handleliste («melk, egg og brød») blir én oppgave per ting.
- Nye oppgaver legges øverst i lista og husker teksten (`sourceText`).
- **Endre forrige:** «flytt den til 11», «gjør den viktig» endrer oppgaven `lastId` (den forrige du la til) i stedet for
  å lage en ny. → `200 {items:[endret], edited:true}`.

### Tolkeren

`tolker.js` er en ren funksjon uten nett, database eller KI. Den er rask nok til å kjøres for hvert tastetrykk.
Testvektorene i `shared/testvektorer/huske-tolker.json` er fasiten. **Appene som vil tolke uten nett, skal kjøre de samme
vektorene.**

Rekkefølgen den leser teksten i:

1. Endringer av forrige oppgave: «flytt den til 11», «flytt den til fredag», «gjør den viktig».
2. Sted: «når jeg kommer til hytta», «når jeg drar hjemmefra», «ved butikken». Lagrede steder (`/places`) går foran de
   innebygde. Et ukjent sted blir stående i tittelen.
3. Varsel: «varsle meg 30 min før», «varsle meg dagen før», «uten varsel».
4. Gjentakelse: «hver dag», «hverdager», «hver mandag» (dato blir neste mandag), «annenhver uke», «hver måned»,
   «hvert år», «hver morgen» (08:00), «hver kveld» (20:00). «den 15.» setter dag i måneden.
5. Merket: «viktig», «haster», «!».
6. Liste: `#handle` foran, eller «i/på/til <liste>» til slutt (eksakt navn eller ordstamme: «på handlelista»).
7. Person: `@Ingrid` (fornavn eller fullt navn).
8. Faste uttrykk: «i kveld» (20:00), «i morgen tidlig» (07:00), «i morgen kveld», «i ettermiddag» (15:00),
   «i formiddag» (10:00), «i helga» og «neste helg» (lørdag), julaften, 1. juledag, nyttårsaften, nyttårsdag, sankthans.
9. Dato og klokkeslett fra den felles tolkeren (`server/dates/parse.js`): «fredag», «på fredag», «neste fredag», «18.12»,
   «18. desember», «om 3 dager», «om 2 timer», «kl 10», «10:30», «halv tre», «kvart over 7». En ukedag er førstkommende,
   og i dag teller med mindre klokkeslettet har passert.
10. Standardvalg: klokkeslett uten dato er i dag (eller i morgen hvis tiden har passert), gjentakelse uten dato starter i
    dag, «hverdager» flyttes forbi helga. Varsel før (standard 1 time, Innstillinger) legges bare på når du skrev et
    klokkeslett, ikke på «om 2 timer» og ikke på myke tider som «i kveld».
11. Oppdeling: «melk, egg og brød» blir tre oppgaver når teksten ikke har dato, tid, gjentakelse eller sted, hver del er
    tre ord eller færre, og lista heter noe med «handle», teksten har komma, eller begynner med «kjøp».

**Dette klarer den ikke** (Glimt i Gjøremål, `/api/tasks/glimt`, tar de lange og uklare beskjedene):

- Flere oppgaver med hver sin dato i én setning («tannlege fredag og frisør lørdag»).
- Relative uttrykk som «neste gang jeg er hos mamma», «etter jobb», «før ferien», «i slutten av måneden».
- Gjentakelser utenom de sju (for eksempel «hver tredje dag», «første mandag i måneden», «hver mandag og torsdag»).
- Stavefeil i ukedager og måneder, og dialektord («måndag», «i mårå»).
- Steder som ikke er lagret eller innebygd (de blir stående i tittelen).
- Tid uten «kl» rett etter et tall som kan være noe annet («kjøp 2 melk» blir ikke kl 02).
- Engelsk.

## Egen rekkefølge (dra og slipp)

### `PUT /api/huske/lists/:id/order {ids}`

Hele rekkefølgen for de åpne oppgavene i lista. Ukjente id-er hoppes over. → `{ok, list, ids}`. Sanntid: `order`.

### `POST /api/huske/tasks/:id/move {list?, before?, after?}`

Flytter én oppgave. `before`: id-en den skal stå foran. `after`: id-en den skal stå etter. Ingen av dem: øverst.
`list`: flytt til en annen liste (samme regler som `PATCH /api/tasks/:id {list}`). → `{item}`.

## Grupper av lister

Gruppene og rekkefølgen på listene er per bruker. Den samme rekkefølgen brukes på fanene i Gjøremål i Skjoldlab
(`/api/tasks/lists/order`).

| Kall | Gjør |
|---|---|
| `GET /api/huske/layout` | `{groups:[{id, name, collapsed, lists}], ungrouped}` |
| `PUT /api/huske/layout {groups:[{id, lists}], ungrouped}` | Rekkefølgen på gruppene og listene. Lister som ikke er med, havner uten gruppe |
| `POST /api/huske/groups {name, lists?}` | Ny gruppe (sist). `lists` flyttes inn. → `201 {group, groups, ungrouped}` |
| `PATCH /api/huske/groups/:id {name?, collapsed?}` | Nytt navn, lukket eller åpen |
| `DELETE /api/huske/groups/:id` | Sletter gruppen. Listene blir uten gruppe |

Maks 30 grupper. Nye lister og lister som blir delt med deg, havner sist uten gruppe.

## Utsett og Ferdig

### `GET /api/huske/snooze-options`

```json
{ "options": [{ "id": "10m", "label": "10 min", "at": "…" }, { "id": "1h", "label": "1 time", "at": "…" },
  { "id": "kveld", "label": "I kveld 20:00", "at": "…" }, { "id": "morgen", "label": "I morgen 08:00", "at": "…" }],
  "default": "10m", "short": ["10m", "1h", "kveld", "morgen"] }
```

Valgene: `10m`, `15m`, `30m`, `1h`, `3h`, `kveld` (bare før kveldstiden), `morgen`, `neste-uke` (mandag morgen).
`short` er de fire som vises i varselet og først i appene. Tidene for kveld og morgen står i innstillingene.

### `POST /api/huske/tasks/:id/snooze {preset} | {until}`

Utsetter påminnelsen. Uten kropp: brukerens standardvalg. `until` er et ISO-tidspunkt fram i tid (maks ett år).
→ `{item, until, label, toast:"Utsatt til 1 time"}`. Flyttes oppgaven til en senere tid etterpå, gjelder den nye tiden.

`DELETE /api/huske/tasks/:id/snooze` fjerner utsettelsen.

### `POST /api/huske/tasks/:id/complete`

«Ferdig». Samme som `PATCH /api/tasks/:id {done:true}`: underoppgavene krysses av, en gjentakelse får neste forekomst
(med samme sted og plass i lista), og Home Assistant oppdateres. → `{item, next?, toast}`.

## Påminnelsene

Jobben `huske.paminnelser` går hvert minutt (ikke i tester). Den sender en påminnelse når `remindAt` har kommet:

- `remindAt` = utsatt tid, ellers dato + klokkeslett (eller «hele dagen»-tiden, standard 08:00) minus varsel før.
  Varsel i minutter og timer gjelder bare oppgaver med klokkeslett. Dager og uker gjelder alle med dato.
- Hver påminnelse sendes én gang. Er den eldre enn 6 timer (serveren var nede), sendes den ikke.
- Mottaker: den som har fått oppgaven, ellers den som lagde den. Delte lister varsler bare om det som gjelder deg.

### Kanalene (`settings.channels`)

| Kanal | Hvordan | Hvem |
|---|---|---|
| `web` | Web Push til nettleserne brukeren har slått på varsler i (`/api/push/subscribe`). Holdes tilbake når en fane er synlig (sanntid i stedet) | Nettversjonen og PWA-en |
| `app` | Køen `GET /api/notify/pending?since=<id>`, og sanntid `notify` på `/api/ws` | Appene |
| `ha` | Home Assistant `notify.<tjeneste>` (`settings.haService`) | Home Assistant-appen |

Alle følger «Varsler»-bryteren og stille timer i Skjoldlab. Kategorien heter `huske`, så brukeren kan slå Huske av for seg.

### Varselet

Samme form i Web Push, køen og sanntid:

```json
{ "title": "Tannlege", "body": "Om 60 min · Hjemme · 1 av 2 underoppgaver", "url": "/huske/#/oppgave/42",
  "tag": "huske-42", "category": "huske",
  "data": { "kind": "huske.paminnelse", "taskId": 42, "listId": "hjemme", "at": "2026-12-18T08:00:00.000Z",
    "actions": [{ "action": "snooze", "title": "Utsett 10 min" }, { "action": "done", "title": "Ferdig" }],
    "snooze": { "default": "10m", "options": [{ "id": "10m", "label": "10 min", "at": "…" }] },
    "actionToken": "…" } }
```

- Klientene viser handlingene «Utsett» og «Ferdig». Utsett kaller `/snooze {preset: data.snooze.default}` (eller lar
  brukeren velge blant `options`), Ferdig kaller `/complete`. Med innlogging: vanlige kall. Uten: `/action` med
  `actionToken`.
- Bruk `tag` som varsel-id, så et nytt varsel for samme oppgave erstatter det gamle.
- `public/sw.js` gjør dette for Web Push.

### Handlinger i varselet uten innlogging

`actionToken` gjelder én oppgave for én bruker i tre døgn, og bare «Utsett» og «Ferdig» (HMAC, nøkkelen ligger på serveren).

- `POST /api/huske/action {token, action:'snooze'|'done', preset?}` → som `/snooze` og `/complete`. 401 når lenken er utløpt.
- `GET /huske/handling?t=<token>&a=snooze|done&p=<preset>` viser en liten side med «Ferdig» eller «Utsatt». Home Assistant
  får disse som `URI`-handlinger når serveren har en offentlig adresse (`PUBLIC_URL`).

### `GET /api/huske/plan?days=7`

Påminnelsene de neste dagene (1–14, maks 64), for lokale varsler i appene når nettet er borte.
→ `{items:[{taskId, at, title, body, tag, url, listId, actions, snooze}], generatedAt, days}`.
Appen planlegger dem på nytt hver gang den henter planen, og fjerner sine egne lokale varsler når serveren sender samme
`tag` (eller oppgaven er gjort).

### `POST /api/huske/test-reminder`

Et prøvevarsel til kanalene som er på. → `{ok, web, queued, skipped, ha}`.

## Steder og stedsvarsler

Selve geofencen lages av appene. Serveren lagrer stedene og sier hvilke oppgaver som har stedsvarsel.

| Kall | Gjør |
|---|---|
| `GET /api/huske/places` | `{places:[{id, name, lat, lon, radius, place}]}` |
| `POST /api/huske/places {name, lat, lon, radius?, place?}` | Nytt sted. `radius` 50–5000 m (standard 150). `place` kobler stedet til en type: `home`, `work`, `cabin`, `store` |
| `PATCH /api/huske/places/:id` | Endre navn, punkt, radius eller type |
| `DELETE /api/huske/places/:id` | Slett |
| `GET /api/huske/geofences` | `{items:[{id, taskId, title, listId, listName, lat, lon, radius, on, label, placeId?, firedAt}], max:20}` |
| `POST /api/huske/geofences/hit {taskId, on?, notify?}` | Appen sier fra at brukeren kom fram eller dro. → `{ok, notification}` |

- En oppgave med `geo` gir én geofence. En oppgave med `place` (for eksempel `home`) gir én per lagret sted av den typen.
  `leave` betyr «når jeg drar hjemmefra» (geofence rundt `home`, `on: 'leave'`).
- Lista inneholder bare oppgaver som gjelder deg, og er kortet til 20 (grensen i iOS).
- På treff viser appen varselet selv (teksten står i `notification`, med Utsett og Ferdig). `notify: true` sender det også
  til nettleseren og Home Assistant.
- Hent `/geofences` på nytt når sanntid sier at oppgavene er endret.

## Innstillinger

### `GET /api/huske/settings` · `PUT /api/huske/settings`

```json
{ "channels": { "web": true, "app": true, "ha": false }, "haService": null, "allDayTime": "08:00", "defaultEarly": "1h",
  "snoozeDefault": "10m", "eveningTime": "20:00", "morningTime": "08:00", "defaultList": "mine",
  "haAvailable": true, "snoozeIds": ["10m", "…"], "earlyIds": ["none", "…"] }
```

`PUT` tar ett eller flere felt. `channels` slås sammen (`{channels:{ha:true}}` endrer bare Home Assistant). `haService` er
`notify.<tjeneste>` eller `null`. `defaultList` er den samme som standardlisten i Gjøremål.

`GET /api/huske/settings/ha-services` → `{available, services:["notify.mobile_app_iphone"]}` (fra Home Assistant).

## Sanntid

`/api/ws` sender `tasks` og `todo:changed` (`created`, `updated`, `deleted`, `order`, `lists`, `listOrder`) når noe endres,
og `notify` når en påminnelse kommer. Klientene henter `GET /api/huske` på nytt (vent 150 ms for å samle flere hendelser).

## Feil

Feil er `{error: "Norsk tekst"}` med 400 (ugyldig), 401 (ikke innlogget eller utløpt lenke), 403 (bare lesetilgang) eller
404 (finnes ikke, eller ikke din). Vis teksten som den er.

## Det som gjenstår i appene

**Android** (Kotlin og Compose) og **Apple** (SwiftUI: iPhone, iPad og Mac, med Liquid Glass) bygger på denne kontrakten:

- Innlogging med app-token, og «Logg inn med Skjold».
- Oversikten fra `GET /api/huske`, én, to eller tre kolonner (telefon, fold og nettbrett, Mac), lyst og mørkt.
- «Skriv som du snakker» med `/parse` mens du skriver og `/add`. Uten nett: kjør `tolker.js`-reglene lokalt mot de samme
  testvektorene, og send teksten når nettet er tilbake.
- Varsler fra køen og sanntid, med handlingene Utsett og Ferdig. Lokale varsler fra `/plan` når nettet er borte.
- Geofencer fra `/geofences` (iOS: Core Location, maks 20; Android: Geofencing API) og `/geofences/hit` på treff.
- Dra og slipp med `/move` og `/lists/:id/order`, grupper med `/layout`.
- Widgets, Siri og Snarveier, Wear OS og Apple Watch står i designforslaget, men har ikke eget API ennå. De kan bruke
  `GET /api/huske` og `/plan`.

**Android: ferdig** (`lab/apps/android/huske`, `no.kristo.skjold.huske`, `SkjoldHuske.apk` i `lab-android-latest` og i
Skjold Torget). Tolkeren er portert til Kotlin (`tolker/Tolker.kt`) og kjører `shared/testvektorer/huske-tolker.json` i
`:huske:testDebugUnitTest`. Lokale varsler fra `/plan` ligger i AlarmManager, køen og synken i WorkManager hvert 15. minutt,
geofencene i Geofencing API (maks 20). Widgeten «Nå» leser hurtiglageret. Gjenstår: «Logg inn med Skjold» (venter på OIDC),
dra en oppgave over i en annen liste (i dag: feltet Liste i detaljene), og Wear OS.

**Apple (13.12.2026):** appen ligger i `apps/ios/Huske/` (målene `Huske`, `HuskeWidgets` og `HuskeMac` i `project.yml`), og
lastes opp av «Lab – TestFlight» (`huske`, `huske-mac`). Den har alt i lista over, pluss en widget (Nå) på iPhone og iPad, og
Siri og Snarveier («Legg til i Huske», «Hva har jeg i Huske»).

- «Logg inn med Skjold» bruker klienten `huske` med retur til `huske://auth`, og får et eget `fh_`-token («… (Huske)»).
- Uten nett kjører appen den samme `tolker.js` i JavaScriptCore. Pakken lages av `scripts/huske-tolker-bundle.mjs`
  (`apps/ios/Huske/Resources/huske-tolker.js`), og testene sjekker at den er oppdatert og gir samme svar som serveren.
- Lenker: `huske://oppgave/<id>`, `huske://liste/<id>` og `huske://ny?tekst=…`.
- Gjenstår på Apple: widgets på Mac, Apple Watch og Huske i Lab – Release (IPA og DMG).

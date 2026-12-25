# Skjold Huske – API-kontrakten for den egne tjenesten

Huske-serveren (`huske/`, port 8383) har **det samme API-et som Huske i Skjoldlab**. Alt om oppgavene, listene, gruppene,
Utsett og Ferdig, stedene, varslene og sanntid står i [lab/docs/huske-kontrakt.md](../../lab/docs/huske-kontrakt.md), og
gjelder uendret her. Koden er den samme (kopiert fra `lab/server/gjoremal/`, sjekket av `test/kopier.test.js`).
Appene trenger bare en ny adresse.

Denne siden beskriver det som er annerledes: innloggingen, oppsettet og flyttingen.

## Innlogging

| Hva | Rute | Svar |
|---|---|---|
| Finn serveren | `GET /api/discovery` | `{app:'huske', name, version, api:41, oppsett, skjoldInnlogging, skjoldOppsett, external, local:[]}` |
| Passord i appene | `POST /finans/api/login` eller `/finans/api/auth/token` `{username, password, deviceName?}` | `{token, scopes, expires, expiresAt, sliding:true, user:{id, username, role, name}}` |
| Logg ut i appene | `POST /finans/api/auth/logout` (Bearer) | `{ok:true}` |
| «Logg inn med Skjold» i appene | `GET /api/auth/skjold/start?client=huske&redirect=huske://auth&state=…&cc=…&cc_method=S256` | 302 til Skjold Cloud, så `huske://auth?code=…&state=…` (eller `?error=…&error_description=…&state=…`) |
| Bytt koden | `POST /api/auth/token {code, code_verifier, client:'huske', redirect:'huske://auth', device?}` | `{token, user, app:'huske', device}`. Koden gjelder i 60 s, én gang |
| Nettleseren | `POST /api/logg-inn` (eller `/api/login`) `{brukernavn, passord}` · `POST /api/logg-ut` (eller `/api/logout`) | informasjonskapselen `huske_okt` |

- App-tokenet begynner med `hk_` (i Skjoldlab `fh_`). Klientene skal behandle det som en tekst uten form. Det gjelder i
  180 dager og forlenges når det brukes. Send det som `Authorization: Bearer <token>`, også til `/api/ws`
  (eller `?token=`).
- `skjoldInnlogging` er `true` når serveren er koblet til Skjold Cloud. Vis da «Logg inn med Skjold».
- Feil har formen `{error}` som i Skjoldlab.

## Førstegangsoppsettet

| Rute | Hva |
|---|---|
| `GET /api/oppstart` | `{oppsett, skjold, skjoldOppsett, versjon, bruker}` |
| `POST /api/oppsett {brukernavn, passord, navn?}` | Den første kontoen (administrator) med passord |
| `GET/POST/DELETE /api/oppsett/skjold` | «Sett opp med Skjold»: `{tilstand:'ingen'|'pending'|'koblet'|'expired'|'denied'|'error', kode, lenke, lenkeMedKode, utloper, klar}`. Bare før første bruker finnes, og ikke over Skjold-adressen |

Når koden er godkjent på hjem.skjold-lab.com/koble, logger eieren inn med Skjold, og den første blir administrator.
Serveren melder seg i Skjold Cloud som `kind: "skjold-huske"` og ber om adressen `huske` (`https://huske.skjold-lab.com`).

## Konto og administrasjon

- `GET/PATCH /api/meg`, `POST /api/meg/passord {gammelt?, nytt}`, `GET /api/meg/enheter`, `DELETE /api/meg/enheter/:id`
- `GET/POST /api/admin/brukere`, `PATCH/DELETE /api/admin/brukere/:id` (administrator)
- `GET/PUT /api/admin/ha {url, token}`: Home Assistant (tokenet sendes aldri tilbake). Synken slås på med `PUT /api/tasks/ha`
- `/api/cloud…`: Skjold Cloud (som i Torden)
- `GET /api/apps?her=huske`: appvelgeren

## Søk fra Skjold OS

`GET /api/skjold/search?q=&limit=` → `{items:[{title, sub, why, url}]}`. Samme innlogging som `GET /api/tasks`, og bare
oppgaver brukeren kan se der. Arkiverte oppgaver er ikke med.

- Alle ordene i `q` må finnes. `why` er `navn` når de står i tittelen, og `tekst` når notatet måtte til. Tom `q` gir tom liste.
- `sub` er frist eller «Ferdig», og navnet på lista. `url` er en sti på Huske-adressen: `/huske/#/oppgave/<id>`.
- `limit` er 6 som standard og høyst 20. En ugyldig verdi gir 6. `at` er aldri med, siden Huske ikke har opptak.

## Flytting

| Rute | Hva |
|---|---|
| `GET /api/huske/eksport` | Øyeblikksbildet for deg: `{format:'skjold-huske', versjon:1, kilde, bruker, lists, items, layout, places, settings}` |
| `POST /api/huske/import` | Leser inn et øyeblikksbilde. → `{ok, lister:{nye, slattSammen}, oppgaver:{nye, hoppetOver, feil}, grupper, steder, innstillinger, feil:[]}` |
| `POST /api/huske/hent-fra-lab {adresse, token}` eller `{adresse, brukernavn, passord, kode?}` | Henter øyeblikksbildet fra Skjoldlab og leser det inn. Med passord lages et midlertidig token som trekkes tilbake etterpå |

Lister med samme navn slås sammen. Oppgavene som er hentet før, huskes, så en ny henting lager ikke dubletter.
Skjoldlab endres ikke.

## Google Tasks

Oppsett og hva som synkes: [google-tasks.md](google-tasks.md). Alle svar er per bruker. Tokens og secret sendes aldri ut.

| Rute | Hva |
|---|---|
| `GET /api/google` | `{klientKlar, redirectUri, koblet, synker, sistSynket, feil, feilAt, pauseTil, koblinger:[{google, googleNavn, liste, listeNavn}]}` |
| `GET /api/google/start` | Nettleseren: 302 til Google (OAuth 2.0, Authorization Code med PKCE S256, `access_type=offline`, scope `https://www.googleapis.com/auth/tasks`) |
| `POST /api/google/start {retur?:'app'\|'web'}` | Appene: `{url}` som åpnes i nettleseren. Svaret fra Google viser en side med «gå tilbake til appen» |
| `GET /api/google/callback?code&state` | Svaret fra Google (uten innlogging; `state` binder det til brukeren i ti minutter) |
| `GET /api/google/lister` | `{google:[{id, navn}], huske:[{id, navn}], koblinger}` |
| `PUT /api/google/koblinger {koblinger:[{google: id\|'ny', liste: id\|'ny'}]}` | Hvilke lister som synkes. `'ny'` lager lista på den andre siden. → `{koblinger}` |
| `POST /api/google/synk` | «Synk nå» (også når synken har pause). → status + `resultat:{ok, endringer?, feil?}` |
| `DELETE /api/google` | «Koble fra»: tilgangen trekkes tilbake hos Google, koblingene fjernes. Oppgavene blir liggende |
| `GET/PUT /api/admin/google {clientId, clientSecret?}` | Google-klienten (administrator). → `{clientId, harSecret, fraMiljo, klar, redirectUri}` |

## Koblinger til andre apper (Påminnelser)

Apple-appen lagrer koblingen mellom en påminnelse og en oppgave her, så flere enheter med samme iCloud-konto ikke lager
duplikater. `kilde` er `apple-paminnelser`, `eksternId` er `calendarItemExternalIdentifier`.

| Rute | Hva |
|---|---|
| `GET /api/huske/eksterne?kilde=…` | `{items:[{eksternId, taskId, oppdatert, slettet}]}`. `slettet: true`: oppgaven finnes ikke lenger (slett påminnelsen og koblingen) |
| `PUT /api/huske/eksterne {kilde, items:[{eksternId, taskId}]}` | Lagrer koblinger (bare oppgaver du ser). → `{ok, lagret}` |
| `POST /api/huske/eksterne/fjern {kilde, eksternIds:[…]}` | → `{ok, fjernet}` |

# Google Tasks og Påminnelser

Skjold Huske kan synke listene med **Google Tasks** (på serveren, for alle klientene) og med **Påminnelser** på
iPhone, iPad og Mac (i Apple-appen, på enheten). Begge veier: det du endrer på den ene siden, kommer på den andre.

## Google Tasks

### 1. Google Cloud Console (én gang, administratoren)

1. Gå til <https://console.cloud.google.com/> og lag et nytt prosjekt, for eksempel «Skjold Huske».
2. **APIs & Services → Library**: søk etter **Google Tasks API** og trykk **Enable**.
3. **APIs & Services → OAuth consent screen** (Google Auth Platform):
   - Brukertype **External** (eller Internal hvis du har Google Workspace).
   - Appnavn «Skjold Huske» og e-postadressen din.
   - **Data access / Scopes**: legg til `https://www.googleapis.com/auth/tasks`.
   - **Audience / Test users**: legg til Google-kontoene i familien så lenge appen står i «Testing».
     Testmodus gir refresh-tokens som utløper etter sju dager. Trykk **Publish app** for at koblingen skal vare.
4. **APIs & Services → Credentials → Create credentials → OAuth client ID**:
   - Type **Web application**, navn «Skjold Huske».
   - **Authorized redirect URIs**: adressen Huske viser under *Innstillinger → Google Tasks på serveren*, for eksempel
     `https://huske.eksempel.no/api/google/callback`. Den må være helt lik, og Google godtar bare `https://` (eller `localhost`).
   - Kopier **Client ID** og **Client secret**.

Adressen er `PUBLIC_URL` + `/api/google/callback`. Uten `PUBLIC_URL` brukes Skjold-adressen fra Skjold Cloud
(`https://huske.skjold-lab.com/api/google/callback`), ellers adressen nettleseren brukte.

### 2. I Huske

1. Administratoren: *Innstillinger → Google Tasks på serveren*. Lim inn client ID og client secret og trykk **Lagre**.
   Secret lagres kryptert i databasen og vises aldri igjen. Alternativt: miljøvariablene `HUSKE_GOOGLE_CLIENT_ID` og
   `HUSKE_GOOGLE_CLIENT_SECRET` i containeren (de går foran).
2. Hver bruker: *Innstillinger → Google Tasks → Koble til Google Tasks*. Logg inn hos Google og godta tilgangen.
   I Android-appen: *Innstillinger → Google Tasks*.
3. Standard er at alle listene synkes: lister med samme navn kobles, Googles standardliste («Mine oppgaver») kobles til
   «Mine», og lister som bare finnes på den ene siden, lages på den andre. Endre koblingene under listene og trykk
   **Lagre koblingene**.

### Hva som synkes

| Huske | Google Tasks |
|---|---|
| Tittel | Tittel |
| Notat | Notater |
| Dato | Dato (Google har ikke klokkeslett; klokkeslettet blir i Huske) |
| Ferdig / ikke ferdig | Fullført / ikke fullført |
| Rekkefølgen på åpne oppgaver | Rekkefølgen |
| Deloppgaver (tittel og ferdig) | Underoppgaver |
| Sletting | Sletting |

Blir bare i Huske (Google har dem ikke, og de overskrives aldri): klokkeslett, varsel før, gjentakelse, prioritet, flagg,
tagger, sted, ansvarlig, frist og utsatt. Underoppgaver i Google med egen dato eller notat får bare tittel og ferdig i Huske.
En gjentakende oppgave som gjøres ferdig, får neste forekomst i Huske, og den kommer til Google som en ny oppgave.

- **Når:** hvert 5. minutt, et par sekunder etter hver endring i Huske, og med **Synk nå**.
- **Konflikter:** er samme oppgave endret begge steder, vinner den som ble endret sist.
- **Kvoter:** svarer Google 429 eller 5xx, prøver Huske igjen med økende pause. Er kvoten brukt opp, venter synken 15 minutter.
- **Koble fra** trekker tilbake tilgangen hos Google og fjerner koblingene. Oppgavene blir liggende begge steder.
- Refresh-tokenet lagres kryptert (AES-256-GCM) med nøkkelen `hemmelig-nokkel` i datamappen. Ta den med i backupen
  sammen med `huske.db`, ellers må alle koble til Google på nytt.

## Påminnelser (Apple)

I Huske-appen for iPhone, iPad og Mac: *Innstillinger → Synk med Påminnelser*. Appen spør om tilgang til Påminnelser.
Velg hvilke lister i Påminnelser som kobles til hvilke lister i Huske.

- Synkes: tittel, notater, dato med klokkeslett, ferdig, prioritet og lenke (den første lenken i notatet blir URL-feltet).
- Flagg synkes ikke: Apple gir ikke andre apper tilgang til flagget i Påminnelser. Flagg, etiketter, deloppgaver,
  gjentakelse og stedsvarsler blir i Huske.
- Standardkoblingen: lister med samme navn, og standardlista i Påminnelser til standardlista i Huske. «Ikke synk» slår av en liste.
- Synken skjer på enheten: når appen åpnes, når Påminnelser endres, når noe endres i Huske mens appen er åpen,
  og i bakgrunnen når iOS tillater det. Konflikt: den nyeste endringen vinner.
- Ferdige påminnelser som ikke er koblet, tas ikke med. Sletter du på den ene siden, slettes den på den andre.
- Koblingene lagres både på enheten og på serveren (`/api/huske/eksterne`, kilde `apple-paminnelser`), så to enheter
  med samme iCloud-konto ikke lager to av samme oppgave.
- Android har ikke Påminnelser. Der kobles Google Tasks via serveren.

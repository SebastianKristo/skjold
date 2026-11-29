# Skjold Cloud

Skjold Musikk kan kobles til Skjold Cloud. Da får serveren:

- en **Skjold-adresse** utenfor hjemmet, med tunnel (cloudflared ligger i Docker-imaget),
- **«Logg inn med Skjold»** for eieren og medlemmene du har invitert i Skjold Cloud.

Du trenger ingen egen Cloudflare-konto eller tunnel.

## Koble til

1. Lag en **koblingsnøkkel** (`skk_…`) i Skjold Cloud.
2. Sett den i `.env` og start serveren på nytt:
   ```
   SKJOLD_CLOUD_KEY=skk_…
   ```
   Eller lim den inn i appen under **Innstillinger → Skjold Cloud** (bare admin).
3. Serveren kobler seg til av seg selv. Under **Innstillinger → Skjold Cloud** ser du kontoen, adressen og om
   koblingen skjedde automatisk.

| Variabel | Standard | |
|---|---|---|
| `SKJOLD_CLOUD_KEY` | | Koblingsnøkkelen. |
| `SKJOLD_CLOUD_URL` | `https://hjem.skjold-lab.com` | Adressen til Skjold Cloud. |
| `SKJOLD_CLOUD_REMOTE` | | Navnet på Skjold-adressen, eller `false` for ingen ekstern adresse. |
| `KLANG_PUBLIC_URL` | | Er den satt, brukes den i lenker foran Skjold-adressen. |

## Slik virker det

- **Ved oppstart:** er nøkkelen satt og serveren ikke koblet, kaller den `POST /api/cloud/pair/auto` med
  `kind: "skjold-musikk"`, port 4747 og upstream `127.0.0.1` (cloudflared kjører i samme container).
- **`instance_id`** lages én gang og lagres i databasen. Samme id kobler samme server på nytt.
- **Svaret** lagres i databasen. Hemmelighetene (`server_secret`, `client_secret`, `tunnel_token`) går aldri
  til appen og skrives aldri til loggen.
- **Tunnel:** er det et tunnel-token i svaret, starter serveren `cloudflared tunnel --no-autoupdate run` med
  tokenet i `TUNNEL_TOKEN`. Stopper den, startes den igjen etter 1, 2, 4 … maks 60 sekunder.
- **Adressen:** Skjold-adressen blir den offentlige adressen (`KLANG_PUBLIC_URL`) når den ikke er satt selv.
- **Hver oppstart:** navn, versjon og adresser oppdateres (`PUT /api/cloud/servers/<id>`), og medlemmene hentes
  (`GET /api/cloud/servers/<id>/members`).
- **Feil:**
  - Ugyldig nøkkel (401) vises i admin og logges. Serveren prøver ikke igjen før nøkkelen er byttet.
  - Er Skjold Cloud opptatt eller nede (429 eller 5xx), prøver serveren igjen etter 30 s, 1 min, 2 min … maks 30 min.
- **Allerede koblet:** serveren kobler aldri til på nytt. Den bruker koblingen den har.
- **Reserve-servere:** koblingen ligger i databasen og følger med til hyttene. Bare lederen kjører tunnelen.

## Logg inn med Skjold

Når svaret har OIDC, viser innloggingssiden i nettleseren **«Logg inn med Skjold»**.

- **Eieren** (kontoen som laget nøkkelen) logges inn som den første admin-brukeren.
- **Medlemmer** fra Skjold Cloud får en egen bruker første gang de logger inn. Eier og admin i Skjold Cloud blir
  admin her, de andre vanlige brukere.
- **Andre** Skjold-kontoer slipper ikke inn.
- Brukernavn og passord virker som før.

## Koble fra

**Innstillinger → Skjold Cloud → Koble fra** stopper tunnelen og glemmer koblingen og nøkkelen. Er nøkkelen satt
med `SKJOLD_CLOUD_KEY`, brukes den ikke igjen før du bytter den eller limer den inn i appen.

## API

| Metode | Sti | |
|---|---|---|
| GET | `/api/cloud` | status (admin) |
| PUT | `/api/cloud` | `{ key }`: lagre nøkkelen og koble til (admin) |
| DELETE | `/api/cloud` | koble fra (admin) |
| GET | `/api/auth/public/skjold` | `{ enabled }`: om «Logg inn med Skjold» er på |
| GET | `/api/auth/skjold/start?return=/login` | send brukeren til Skjold Cloud |
| GET | `/api/auth/skjold/callback` | tilbake fra Skjold Cloud, gir en engangskode |
| POST | `/api/auth/public/skjold/exchange` | `{ code }` → `{ token, user }` |

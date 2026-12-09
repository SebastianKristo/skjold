# Universell passkey: én passkey for hele Skjold

Brukeren lager **én** passkey én gang, på Skjold Cloud. Den virker for Skjold Cloud-kontoen og for alt som har
«Logg inn med Skjold»: Drive, Bilder, Media, Musikk, Skriv, Notat, Stack, Backup, Kontor og appene. Ett trykk på
Face ID eller Touch ID, ingen andre steg.

Koden for Cloud ligger i `pult-forsterker` (`skjold/sky/src/index.js`, kontosiden i `skjold/app/src/konto/`). API-et
står i `skjold/sky/README.md`, «Universell passkey».

## Slik virker det

1. **rpId er hoveddomenet.** Nye passkeys lages for `skjold-lab.com` (`PASSKEY_RP_ID` i `wrangler.toml`), ikke for
   `hjem.skjold-lab.com`. Da kan Cloud bruke dem, og passkeyen er den samme uansett hvilken Skjold-tjeneste som spør.
2. **Hver nøkkel husker sin rpId.** Eldre passkeys (laget for `hjem.skjold-lab.com`) virker som før, men bare på
   Cloud og bare som bekreftelse etter e-postkoden. `/konto` → Sikkerhet viser «Universell (alle Skjold-tjenestene)»
   eller «Bare Skjold Cloud», og knappen **Lag universell passkey** til brukeren har en.
3. **Passkeyen er bare noe Cloud sjekker.** Tjenestene ser den aldri. De bruker «Logg inn med Skjold» (OIDC) som før,
   og ber om passkeyen med `login_hint=passkey`. Cloud viser da passkey-siden og starter Face ID/Touch ID med en gang.
   Etter passkeyen sendes brukeren rett tilbake med koden (samtykket gis bare første gang).
4. **Passkey først, uten e-postkode.** Passkeyen er to faktorer (enheten og biometri eller PIN). Cloud gir derfor en
   bekreftet økt rett etter passkeyen, uten Cloudflare Access sin e-postkode: `/inn` og `/api/inn/passkey`.

## Sikkerhetsvurdering

| Risiko | Hva vi gjør |
|---|---|
| **Andre underdomener.** Skjold Cloud gir ut underdomener av `skjold-lab.com` til andres servere (fjerntilgang). De kan be nettleseren om en signatur for rpId `skjold-lab.com`. | Cloud godtar bare signaturer laget på Cloud selv (`https://hjem.skjold-lab.com`), eller en adresse eieren har lagt i `PASSKEY_ORIGINS` (https, under rpId). Et vilkårlig `*.skjold-lab.com` godtas **aldri**. Signaturer fra rammer (`crossOrigin`) avvises. Tjenestene verifiserer aldri passkeyen selv. |
| **Cookie fra et underdomene** (et underdomene setter `Domain=skjold-lab.com`). | Identitetscookien heter `__Host-skjold_id`: nettleseren lar bare `hjem.` sette den. Den er signert (HMAC), HttpOnly, Secure, SameSite=Lax. |
| **Innlogging lurt inn av et annet nettsted** (login-CSRF). | `/api/inn/*` krever `Origin` = Cloud. |
| **Gjenbruk av en signatur.** | Utfordringen er tilfeldig (32 byte), lagres i registeret i 5 minutter og kan brukes én gang. Telleren sjekkes når nøkkelen har en. |
| **Bare «trykk», uten biometri/PIN.** | Passkey først krever brukerverifisering (`uv`). Nye passkeys lages med `userVerification: required` og oppdagbar nøkkel. |
| **Stjålet cookie / mistet telefon.** | `__Host-skjold_id` gjelder bare så lenge økten finnes. «Logg ut» eller «Logg ut overalt» på `/konto` stopper den innen ett minutt. Den varer høyst 30 dager. Fjernes passkeyen, virker den ikke lenger. |
| **Sperring.** I dag stopper Access-policyen også folk som er fjernet fra listen. Passkey først går utenom Access. | Workeren sjekker sperring (Valhalla) ved hver passkey-innlogging og hver forespørsel. **Bruk «Sperr» i Valhalla**, ikke bare Access-listen, for å stenge ute noen. Bare den som har logget inn med e-postkoden én gang, kan lage en passkey. |
| **`/oauth/authorize` uten Access foran.** | Workeren sjekker selv Access-JWT-en (`CF_Authorization`, signatur, AUD, utløp) eller `__Host-skjold_id`. Den har gjort det hele tiden; Access foran var bare et ekstra lag. Uten noen av dem vises innloggingssiden. |
| **Brute force / misbruk.** | Høyst 60 passkey-forsøk per IP i timen. Feil logges i Valhalla (`passkey_inn_feil`, `bekreft_feil`). |
| **Phishing.** | Passkeys signerer bare for riktig rpId, og nettleseren setter opphavet. En falsk side på et annet domene får ingenting brukbart. |

`DEV_INSECURE=1` må aldri være satt i produksjon (det har alltid gjeldt, men nå er flere stier åpne for Workeren).

**Konklusjon:** passkey først er trygt med Access foran, så lenge Access slipper gjennom akkurat stiene under, og
Workeren gjør sjekkene over. E-postkoden finnes fortsatt for førstegangsinnlogging og som reserve.

## Det eieren må gjøre

### 1. Access: slipp gjennom tre stier til (påkrevd for passkey først)

Zero Trust → Access → Applications → **«Skjold-hjem OIDC»** (Bypass, Everyone) → legg til stiene:

```
inn
api/inn/
oauth/authorize
```

Ikke legg til `epost-inn`, `konto` eller `api/hjem/`. Uten endringen virker alt som før: Access spør om e-postkoden
først, og passkeyen brukes som bekreftelse etterpå.

Etter dette:
- **Alle tjenestene** («Logg inn med Skjold»): bare passkeyen, ett trykk. Er du alt logget inn hos Skjold Cloud, kommer du rett inn.
- **Skjold Cloud selv** (`/konto`, dashbordet): fortsatt e-postkoden fra Access, så passkeyen (eller kode) som
  bekreftelse. Access-økten varer så lenge «Session Duration» i Access sier (sett gjerne 1 måned).

### 2. Lag en universell passkey

`https://hjem.skjold-lab.com/konto/?side=sikkerhet` → **Lag universell passkey**. Eldre passkeys kan stå, eller
fjernes når den nye virker.

### 3. (Valgfritt, senere) Hele Skjold Cloud med passkey først

Koden er klar for det. I Access:
- Endre applikasjonen **«Skjold-hjem»** (Allow, e-postkode) til å gjelde bare stien `epost-inn`.
- Lag en ny applikasjon «Skjold-hjem åpen» for hele domenet (sti tom) med **Bypass** for *Everyone*.
- Behold «Skjold-hjem enheter» og «Skjold-hjem OIDC» som de er.

Da ligger all innlogging i Workeren: `/inn` tilbyr passkey eller «Logg inn med e-postkode» (`/epost-inn`, Access).
Alle `/api/hjem/*`-kall krever fortsatt Access-JWT eller `__Host-skjold_id`. Ulempe: selve web-appen (JavaScript og
bilder, ingen data) kan lastes uten innlogging. Gjør dette først når trinn 1 har virket en stund.

## Appene på telefon og Mac

- **iOS, iPadOS, macOS:** «Logg inn med Skjold» går gjennom `ASWebAuthenticationSession` (Expo `openAuthSessionAsync`).
  Passkey-seremonien skjer på Cloud sin side (`hjem.skjold-lab.com`) i Safari-konteksten, med rpId `skjold-lab.com`.
  Det virker **uten** associated domains. `webcredentials:skjold-lab.com` og
  `https://skjold-lab.com/.well-known/apple-app-site-association` trengs først hvis en app skal vise passkeyen
  **innebygd** (`ASAuthorizationPlatformPublicKeyCredentialProvider`). Merk: filen må ligge på `skjold-lab.com`
  (nettsiden), ikke `hjem.`, og opphavet blir da `https://skjold-lab.com`, som må stå i `PASSKEY_ORIGINS`. Ikke lagt
  til nå.
- **Android:** Custom Tabs gir det samme, uten `assetlinks.json`. For innebygd Credential Manager trengs
  `https://skjold-lab.com/.well-known/assetlinks.json`, og opphavet blir `android:apk-key-hash:…`, som Cloud i dag
  ikke godtar (krever en egen liste over app-signaturer). Ikke lagt til nå.

## Slik tar en tjeneste det i bruk

Kontrakten er den samme overalt:

1. **Serveren** vet om den er koblet til Skjold Cloud (OIDC-klienten kommer fra koblingen, eller utstederen har
   scopet `skjold.godkjenn`). Bare da sendes `login_hint=passkey` – andre OIDC-utstedere ville lest det som et
   brukernavn.
2. **Web:** `GET /api/auth/skjold/login?passkey=1&return_to=/sti` (Drive, Bilder) eller `/api/auth/skjold/start?passkey=1`
   (de andre) gjør det samme som før, med hintet i authorize-adressen.
3. **Apper** (PKCE i appen): `GET /api/auth/skjold/config` gir `passkey: true` når serveren er koblet. Appen legger
   da `login_hint=passkey` i authorize-adressen.
4. **Lokale passkeys** (Media, Musikk, Drive, Backup) er for servere som ikke er koblet til Cloud. Er serveren koblet,
   er den lokale passkeyen bare en liten lenke: «Passkey bare for denne serveren».

### Samme innlogging i alle tjenestene

Når serveren er koblet til Skjold Cloud, ser innloggingen lik ut overalt:

1. **Én gull hovedknapp øverst: «Logg inn med Skjold».** Den ber alltid om passkeyen (`passkey=1` / `login_hint=passkey`).
   Er du alt logget inn hos Skjold Cloud, kommer du rett inn. Ellers åpner Skjold Cloud siden sin og spør om passkeyen
   med en gang, med passord og e-postkode som alternativer der. Det finnes ingen egen «Logg inn med passkey»-knapp.
2. **Skillelinje:** «eller med brukernavn og passord» (Bilder, Notat og Skriv: «eller med e-post og passord»; Backup:
   «eller med passord»).
3. **Den lokale innloggingen**, dempet: feltene og en «Logg inn»-knapp uten fyll.
4. **Små lenker under:** «Passkey bare for denne serveren» der tjenesten har lokale passkeys, og «Logg inn med kode»
   (Media) eller «Logg inn med QR-kode» (Backup).

Er serveren ikke koblet til Skjold Cloud, er innloggingen som før.

| Tjeneste | Status | Hva som gjenstår |
|---|---|---|
| **Drive** (web og app) | Ferdig: `passkey=1`, `system/info.skjold.passkey`, `config.passkey`, «Logg inn med Skjold» med hintet i web og i `drive/app` | Skrivebordsappen (`drive/desktop`): samme oppsett og hintet |
| **Kontor** | Ferdig i `kontor/app`: logger inn via Drive og legger til hintet når Drive sier `config.passkey` | `kontor/desktop`: samme oppsett og hintet |
| **Bilder** (app og web) | Ferdig: `passkey=1`, `config.passkey`, «Logg inn med Skjold» med hintet (iOS, Android, web) | – |
| **Media** | Ferdig i web: `/api/auth/skjold/start?passkey=1`, `system/info.auth.skjoldId.passkey`, «Logg inn med Skjold» med hintet, kortet «Skjold-passkey (universell)». Lokale passkeys er reserve | Apple og Android har fortsatt «Logg inn med passkey» og «Logg inn med Skjold» hver for seg |
| **Musikk** | Ferdig: `passkey=1` i `musikk/server/src/skjoldCloud.ts`, «Logg inn med Skjold» med hintet i `musikk/app` og kortet i Innstillinger | – |
| **Skriv** | Ferdig i web: `passkey=1` i `skriv/apps/server/src/skjold-auth.js` | Tauri og Capacitor viser ikke Skjold-knappen ennå |
| **Notat** | Ferdig: `passkey=1` i `notat/server/collab.js`, knappen i `src/` (også Electron og appene) | – |
| **Stack** | Ferdig: `passkey=1` i `stack/skjold-login.js`; videresendingen til innloggingen og «Logg inn med Skjold» i `public/` ber om passkeyen | – |
| **Backup** | Ferdig: `passkey=1` i `backup/skjold-login.js`, knappen i `public/` | – |
| **Glimt** | Ferdig: `passkey=1` i `glimt/src/skjold-login.js`, knappen i `public/` | – |

Tester per tjeneste: hintet kommer med `passkey=1` og bare når serveren er koblet til Skjold Cloud; uten `passkey=1`
er authorize-adressen som før.

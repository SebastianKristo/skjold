# Skjold Post – e-post fra skjold-lab.com

Skjold Post sender e-post fra domenet `skjold-lab.com` gjennom Proton Mail (eget domene, SMTP-innsending med token).
Sendingen skjer i Skjold Cloud (pult-forsterker `skjold/sky`, `src/post.js`). Oppsett i Proton, DNS og hemmeligheter står i
`skjold/sky/README.md` under «Skjold Post».

## Hva den brukes til

- **Deling** med folk som ikke har Skjold-konto: «Du har fått tilgang til …» med lenke. Drive er først
  (`drive/server/src/epost.ts`, `POST /api/shares/email`, se `drive/docs/KONTRAKT.md`).
- **Glemt passordet?** i tjenestene: «Tilbakestill passordet» og kvitteringen «Passordet ditt er endret» for brukernes
  egne passord. Drive og Bilder er først (se under).
- **Kontoen:** «Ny innlogging på kontoen» når en ny nettleser eller telefon logger inn. Innloggingskoder sender Cloudflare
  Access selv, og Skjold-kontoen har ikke passord, så malene «Kode for innlogging» og «Bekreft e-postadressen» er klare,
  men ikke i bruk.
- **Send e-post:** tjenesteeieren kan sende fra adressene på domenet på `hjem.skjold-lab.com/konto/?side=post`.

## Slik kobler en tjeneste seg på (spesifikasjon for Notat, Skriv og Bilder)

Gjør det som Drive. Tjenesten må være koblet til Skjold Cloud (har `server_id` og `server_secret`).

1. Ny rute `POST /api/…/share-email {objekt, email, role?, message?}` (navnet følger tjenestens API).
2. Er `email` en bruker på serveren: del med brukeren som vanlig, og bruk lenken til objektet i web-appen.
3. Ellers: lag en offentlig lenke for akkurat denne mottakeren (samme rettigheter, valgfritt passord og utløp).
   - **Notat:** lenke til siden eller databasen (les eller rediger).
   - **Skriv:** lenke til dokumentet (les eller kommenter), eventuelt PDF-en.
   - **Bilder:** delt album eller utvalg (Immich «shared link»).
4. Kall Skjold Cloud:
   `POST <cloud>/api/cloud/epost/del` med `Authorization: Basic base64(server_id:server_secret)` og
   `{"til", "fra_navn", "tittel", "lenke", "melding"?, "har_passord"?, "utloper"?}`.
   Lenken må starte med en adresse serveren har meldt inn (`urls.remote`, `urls.local` eller fjerntilgangen).
5. Svar til klienten: `{share, url, email: {sent} | {sent: false, reason}}`. Vis lenken når `sent` er `false`.
6. Passord sendes aldri på e-post.

Grenser i Skjold Cloud: 30 per server og 5 per mottaker per time. Mottakeren kan melde seg av (ett klikk).

## Glemt passordet? (spesifikasjon for alle tjenestene)

Gjelder **tjenestenes egne brukerpassord**. Skjold-kontoen (Skjold Cloud) har ikke passord: den bruker passkey og
e-postkode via Cloudflare Access. Drive (`drive/server/src/glemt.ts`) og Bilder (`bilder/server/src/glemt.ts`) har det
nå. Media, Musikk, Skriv, Notat, Stack og Backup gjør det på samme måte (se «Slik tar de andre det inn» under).

### Skjold Cloud: `POST <cloud>/api/cloud/epost/tilbakestill`

`Authorization: Basic base64(server_id:server_secret)`, som `/epost/del`.

```json
{ "til": "kari@eksempel.no", "navn": "Kari", "lenke": "https://drive.eksempel.no/tilbakestill?t=…", "utloper_min": 30 }
{ "til": "kari@eksempel.no", "navn": "Kari", "hva": "endret", "lenke": "https://drive.eksempel.no/" }
```

- Skyen bygger e-posten fra malen «Tilbakestill passordet» (Skjold-design, norsk) eller «Passordet ditt er endret»
  (`hva: "endret"`). Tjenestenavnet kommer fra serverens type (`skjold-bilder` → «Skjold Bilder»), og serverens navn står
  i teksten. Avsender er standardadressen (`noreply@`/`ikke-svar@skjold-lab.com`) med tjenestenavnet.
- `lenke` må peke på en adresse serveren har meldt inn (`urls.remote`, `urls.local` eller fjerntilgangen). For `endret`
  er lenken valgfri.
- Grenser: 5 per mottaker og 30 per server i timen. Over det: `429`.
- Uten `SMTP_TOKEN`: `{"sendt": false, "grunn": "ikke_satt_opp"}`.

### Serveren

| Rute | Hva |
|---|---|
| `GET /api/auth/glemt` | `{tilgjengelig}`: koblet til Skjold Cloud, så den kan sende e-post |
| `POST /api/auth/glemt {bruker_eller_epost}` | Ber om lenke. Svarer **alltid** `200 {ok, melding: «Hvis kontoen finnes, har vi sendt en e-post …»}` |
| `POST /api/auth/tilbakestill/sjekk {t}` | Om lenken virker: `{ok, brukernavn/epost, navn, har_passord, utloper}` eller `400` |
| `POST /api/auth/tilbakestill {t, passord}` | Nytt passord → `{ok}` eller `400` |
| `POST /api/admin/users/:id/tilbakestill` | Admin: «Send lenke for nytt passord» → `{email: {sent, reason?}}` |

Regler:

1. **Ingen lekkasje.** `/glemt` svarer det samme, etter like lang tid (fast ventetid, ≈ 0,4 s), enten brukeren finnes eller
   ikke, har e-post eller ikke, og om serveren er koblet eller ikke. Oppslaget og e-posten skjer i bakgrunnen.
2. **Grenser** på det som ble skrevet inn (ikke på brukeren, så de røper ingenting): 10 per IP og 5 per konto i timen,
   3 per IP + konto per kvarter → `429`. Feil nøkler: 20 per IP i timen.
3. **Nøkkelen:** 32 tilfeldige byte (base64url). Bare sha256 lagres (`password_resets`: `token_hash`, `user_id`,
   `expires_at`, `used_at`). Virker i 30 minutter, én gang. En ny nøkkel sletter de eldre for brukeren. Sjekkes i
   konstant tid.
4. **Lenken:** `<offentlig adresse eller Skjold-adressen, ellers adressen brukeren brukte>/tilbakestill?t=<nøkkel>`.
5. **Sendes ikke** til brukere uten e-post (eller med plassholder som `<sub>@skjold`), sperrede brukere eller fra en
   server uten Skjold Cloud. Svaret er det samme; det står i loggen så administratoren ser det.
6. **Nytt passord:** samme krav som ellers (minst 8 tegn). I én transaksjon: merk nøkkelen brukt (bare én kan vinne),
   slett de andre nøklene, sett passordet, **slett alle øktene og alle langlivede nøkler for kontoen** (app-passord for
   WebDAV/synk, API-nøkler, app-tokens) – ofte tilbakestilles passordet fordi noen andre kom inn. Kvitteringen sier at
   apper og enheter som synker, må settes opp på nytt. Nullstill innloggingssperren for brukeren (alle IP-er:
   `Innloggingssperre.nullstill`). Send kvitteringen (`hva: "endret"`) hvis det går.
7. Brukere fra **«Logg inn med Skjold»** uten passord kan lage et passord med den samme lenken (`har_passord: false`
   gir overskriften «Lag et passord»).

Klientene:

- **Innloggingen:** «Glemt passordet?» der teksten «Glemt passordet? Spør administratoren av serveren.» står i dag. Når
  `tilgjengelig` er `false`, vis den gamle teksten. Skjemaet: brukernavn eller e-post → «Vi har sendt en e-post hvis
  kontoen finnes».
- **Siden `/tilbakestill?t=…`** (web): fjern nøkkelen fra adressefeltet, sjekk den, nytt passord to ganger → «Passordet
  er endret» → til innloggingen. Appene trenger ikke egen side: lenken åpner web-siden. (Bilder har også ruten i appen,
  `skjoldbilder://tilbakestill?t=…`.)
- **Admin:** i brukerlisten, «Send lenke for nytt passord» for brukere med e-post.

### Slik tar de andre det inn

| Tjeneste | Brukere og passord | Hva som må til |
|---|---|---|
| **Media** (`media/server`) | Egne brukere med passord og passkey; innlogging i web, Apple og Android | Rutene over i serveren. «Glemt passordet?»-teksten finnes alt i `web/src/pages/AuthPages.tsx`, `LoginView.swift`, `TVOnboardingViews.swift` og `strings.xml`: gjør den til en knapp når `tilgjengelig`. Apple/Android/TV: send skjemaet fra appen, lenken åpner web-siden `/tilbakestill`. Oppdater `docs/showcase/skjold-apper.html`. |
| **Musikk** (`musikk/server`, Klang) | Egne brukere med passord | Rutene i serveren (`KLANG_*`-oppsett endres ikke). Expo-appen: samme skjema som Bilder (`bilder/app/src/components/GlemtPassord.tsx`). Web-siden `/tilbakestill` i web-utgaven av appen. |
| **Skriv** (`skriv/apps/server`) | Egne brukere med passord | Rutene i serveren, skjemaet i `apps/web`. Desktop og mobil (Tauri/Capacitor) bruker web-siden. |
| **Notat** (`notat/server`, Postgres) | Egne brukere med passord | Rutene i serveren (tabellen `password_resets` i en ny migrering), skjemaet i `src/` (React). Electron bruker web-siden. |
| **Stack** (`stack/server.js`) | Én administrator (og eventuelt få brukere) | Bare når Stack får flere brukere med e-post. Til da: «Spør administratoren av serveren». |
| **Backup** (`backup/server.js`) | Én administrator | Som Stack. Kan sende lenken til administratorens e-post hvis den er satt. |

Alle må være koblet til Skjold Cloud (`server_id`, `server_secret`) og ha typen sin i `SERVERTYPER` i
`skjold/sky/src/index.js` (pult-forsterker), så e-posten får riktig tjenestenavn.

## Innboksen

Proton slipper bare egne apper og Proton Mail Bridge til innboksen. Les og svar i Proton-appen. En egen innboks i Skjold
krever Proton Mail Bridge på en maskin som alltid står på (IMAP på `127.0.0.1:1143`), og kan komme senere.

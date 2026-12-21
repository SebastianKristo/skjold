# Skjold-hjem – sky-relé (Cloudflare Worker)

**Hovedregel for selvhosting** Hver installasjon skal bruke egne kontoer, egne data og eget domene. Ingen standardkobling til utviklerens sky. Se [selvhosting og kontosøknader](../../docs/SELVHOSTING.md).


Worker `skjold-hjem` som samler Skjold-enheter i **steder** og videreformidler (relé) app/web-UI-kall til enheter som
ikke nås direkte. Kontrakten (API og meldingsformat) står i [`docs/SKJOLD_HJEM.md`](../../docs/SKJOLD_HJEM.md).

- `src/index.js` – Worker + Durable Objects (ingen byggesteg):
  - `Sted` (én per sted): data, enhetsnøkler (bare SHA-256 lagres), koblingskoder, WebSocket til enhetene
    (Hibernation API), valg av aktiv hovedenhet, relé (`req`/`res`, 25 s tidsavbrudd ⇒ 504) og SSE-relé (`sub`/`ev`/`unsub`).
  - `Konto` (én per e-post): brukerens liste over steder.
  - `Koder` (én, navn «koder»): indeks koblingskode → sted, slik at `/enhet/kobl` finner stedet.
- Web-UI-et (`skjold/app`) legges ut som statiske filer fra `../app/dist` (bygges før deploy). Alt utenom `/api/*` og
  `/enhet/*` serveres derfra.
- Durable Objects er SQLite-baserte (`new_sqlite_classes`) og virker på gratisplanen.
- **Sikkerhet:** trusselmodell, vern mot gjetting (låsing per IP og konto), CSRF, sikkerhetshoder og det eieren må
  sette opp i Cloudflare står i [`SIKKERHET.md`](SIKKERHET.md).

## Deling av hjem og Skjold Lab Valhalla

- **Deling:** eieren av et hjem inviterer andre med e-postadressen (`POST /api/hjem/steder/{id}/medlemmer {epost}`).
  Den inviterte ser hjemmet neste gang hen logger inn via Access. Eieren fjerner medlemmer
  (`DELETE …/medlemmer/{epost}`), et medlem kan forlate hjemmet selv, og eierskapet kan overføres (`POST …/eier`).
  I appen: Innstillinger → Skjold-hjem → hjemmet → **Delt med**.
- **Valhalla** er Administrasjon i Skjold Cloud (`/konto/?side=admin`, koden i `skjold/app/src/konto/admin/`). Den er
  styringen av hele tjenesten: oversikt, brukere, hjem, enheter, tjenester og servere, sikkerhet, hendelseslogg,
  vedlikehold og roller. `/admin` og de gamle adressene under `/valhalla/` (også `/valhalla/klassisk/`) sender videre dit. Det gamle Valhalla-panelet er fjernet; alt det kunne, ligger i Administrasjon. API-et har beholdt navnet: `/api/valhalla/*`.
  - **Roller:** tjenesteeier (`OWNER_EMAILS`), administrator (`admin`) og support (`support`, bare lese). Rollen sjekkes i
    Workeren: support får 403 på alt annet enn `GET`, og bare tjenesteeieren kan gi og ta roller og «logge inn som».
  - **Tjenesteeieren** står i variabelen `OWNER_EMAILS` (kommaseparert). Bare tjenesteeieren kan gjøre andre til
    Valhalla-administratorer. Tjenesteeieren kan ikke sperres.
  - En sperret konto får 403 på alle `/api/hjem`-kall (innen ett minutt). Hjemmene og enhetene beholdes.
  - `Register` (Durable Object, én instans) holder oversikten over kontoer og hjem. Hjem som ble laget før registeret
    fantes, kommer med første gang eieren åpner Skjold-hjem.
  - `/api/hjem/meg` → `{epost, valhalla, eier, adminRolle}`. `valhalla` er sann for tjenesteeieren og administratorer
    (som før). `adminRolle` er `eier`, `admin`, `support` eller `null`, og appene viser lenken til Administrasjon når den er satt.

## Valhalla-kontrollsenteret

- **Hendelseslogg** i registeret: de siste 20 000 hendelsene. Den tar med innlogginger (med by, land og IP), bekreftelser og feil koder, sperrede forsøk, profil, totrinn og passkeys, utlogging, hjem og deling, enheter (koblet, på og av nett, fjernet), vedlikehold og alle Valhalla-handlinger (`admin_*`, med `av`).
- **Endepunkter:**
  - `GET /api/valhalla/logg` (`?epost&type&sted&enhet&q&for&limit`)
  - `GET /api/valhalla/statistikk` (siste døgn per type og per time)
  - `GET /api/valhalla/enheter` (alle enheter i alle hjem)
  - `GET /api/valhalla/kontoer/<epost>` (profil, totrinn, økter, hjem med enheter, Skjold Cloud, logg)
  - `GET /api/valhalla/steder/<id>`
  - `GET /api/valhalla/serverliste` (de selvhostede tjenestene som er koblet til Skjold Cloud: navn, type, versjon, eier, siste
    kontakt, status `oppe`/`stille` etter 10 minutter, disk og siste backup fra hjerteslaget; aldri hemmeligheter eller lokale adresser)
  - `GET /api/valhalla/servere` (alle koblede servere og koblingsnøklene), `DELETE /api/valhalla/servere/<id>` (koble fra), `DELETE /api/valhalla/autonokler/<id>`
  - `GET /api/valhalla/helse`, `GET /api/valhalla/vern`, `POST /api/valhalla/vern/opphev`, `GET /api/valhalla/apper`, `DELETE /api/valhalla/apper/<id>`, `POST /api/valhalla/kunngjoring`, `POST /api/valhalla/post/test`
  - `GET /api/valhalla/sikkerhet` (totrinn-dekning, roller uten totrinn, sperrede kontoer, mislykkede innlogginger siste 7 dager,
    aktive «logg inn som»-økter)
  - `GET /api/valhalla/roller` (tjenesteeiere, administratorer og support, med `kanEndre`)
  - `GET /api/valhalla/innlogginger?periode=24t|7d|30d` (innlogginger i verden: vellykkede og mislykkede innlogginger per land og
    per by, med antall, unike kontoer, siste tidspunkt og koordinater. Koordinatene kommer fra `req.cf.latitude`/`longitude`,
    avrundet til én desimal. Eldre hendelser uten koordinater får midtpunktet i landet fra en innebygd tabell (Natural Earth).
    Første innlogging fra et land kontoen ikke har brukt de siste 90 dagene gir hendelsen `nytt_land`. Siden i Administrasjon
    heter «Innlogginger i verden». `GET …/logg` kan filtreres med `land` og `by`.)
- **Handlinger:**
  - `POST …/kontoer/<epost>` med `{loggUt}`, `{slettOkt}`, `{navn}`, `{slett}`, `{sperret}`, `{admin}`, `{support}`,
    `{rolle: "admin" | "support" | "ingen"}` eller `{tofaAv}`. Rolleendringer loggføres som `admin_gitt`, `admin_fjernet`,
    `admin_support_gitt` og `admin_support_fjernet`, med `av`.
  - `POST …/steder/<id>` med `{navn}` og medlemsendringer
  - `DELETE …/steder/<id>/enheter/<enhet>`
- **Logg inn som** (bare tjenesteeieren): `POST /api/valhalla/som {epost}` gir en signert cookie (`skjold_som`, én time). Med den gjelder `/api/hjem` den andre kontoen. Totrinn, passkeys, økter og sletting er sperret. `som_start`, `som_handling` og `som_slutt` loggføres hos brukeren, og brukeren ser dem under Konto → Sikkerhet → Nylig aktivitet (`GET /api/hjem/konto/aktivitet`). `DELETE /api/valhalla/som` avslutter.

## Skjold-konto og totrinnsbekreftelse

- **Kontosiden** (`/konto`, egen Vite-side `skjold/app/konto.html` → `src/konto/`): oversikt, personlig info (navn),
  sikkerhet, hjem og deling, data og personvern (Skjold Cloud, slett konto). `?velkommen=1` viser velkomststegene
  (navn → lag hjem → koble enhet → totrinnsbekreftelse), som appen og web-UI-et åpner fra oppsettet og Hjem-kortet.
- **Økter:** hver nettleser/telefon får cookien `skjold_okt` (`sid.utløp.HMAC`, HttpOnly, Secure) som fornyes så lenge enheten brukes, så totrinn kreves bare ved ny innlogging. En økt som ikke er brukt på 90 dager, slettes (glidende utløp). Øktene
  ligger i Konto-DO-en (navn som «Chrome på Mac», sted, sist aktiv, bekreftet/metode, sist bekreftet, høyst 30).
  `GET /api/hjem/konto/okter`, `DELETE …/okter/<sid>` (logg ut én enhet), `POST …/logg-ut-overalt`.
- **Ny bekreftelse for viktige endringer:** endringene under krever at økten er laget eller bekreftet de siste 10 minuttene:
  - passord og brukernavn (`POST`/`DELETE /passord`),
  - kodeapp på (`2fa/start`, `2fa/aktiver`),
  - passkeys (`passkey/start`, `passkey/registrer`, `DELETE passkey/<id>`),
  - nye koblingsnøkler (`POST /autokobling`),
  - egne apper (`POST /apper`, `PATCH /apper/<id>`, `POST /apper/<id>/ny-hemmelighet`),
  - servertilgang (`PUT /servere/<id>/tilgang`),
  - sletting av kontoen.

  Ellers svarer de 403 `{error: "bekreft_igjen", metoder}`. Med totrinn bekrefter brukeren med passkey eller kode
  (`passkey/login-start` + `passkey/login`, eller `2fa/bekreft`). Uten totrinn bekrefter brukeren med passord
  (`POST /api/hjem/konto/bekreft/passord {passord}`) eller passkey. En konto uten noe av dette slipper.
  `2fa/av` og `2fa/nye-koder` krever en gyldig kode i seg selv. Konto-siden viser «Bekreft at det er deg» og prøver
  igjen.
- **Totrinnsbekreftelse** er på når kontoen har en kodeapp eller minst én passkey/sikkerhetsnøkkel. Da må nye økter
  bekreftes, ellers svarer `/api/hjem` og `/api/valhalla` 401 `{"error":"2fa"}`. Tre måter:
  - **Kode (TOTP):** `…/2fa/start` → nøkkel og `otpauth://` (QR), `…/2fa/aktiver {kode}` → 10 reservekoder (SHA-256),
    `…/2fa/bekreft {kode}`. `…/2fa/av` og `…/2fa/nye-koder` krever en kode. 8 feil låser i 15 minutter.
  - **Passkey / sikkerhetsnøkkel (WebAuthn):** `…/passkey/start {type: passkey|nokkel}` → `…/passkey/registrer`
    (attestasjon `none`, ES256 og RS256), `…/passkey/login-start` → `…/passkey/login` (signatur og teller sjekkes),
    `DELETE …/passkey/<id>`. rpId er hoveddomenet (`PASSKEY_RP_ID`, se «Universell passkey» under); hver nøkkel
    husker sin rpId. `login-start` gir de universelle først og eventuelt `andre: {rpId, allowCredentials}` for eldre nøkler.
  - **Godkjenn fra en innlogget enhet:** den nye økten kaller `…/godkjenn/start` og viser et tall; bekreftede enheter
    (appen, konto-siden) ser `GET …/godkjenn/ventende` med tre tall og svarer `POST …/godkjenn/<rid> {svar}`.
    Feil tall eller «avvis» avviser. Forespørselen varer 3 minutter.
- **Profilbilde:** `PATCH /api/hjem/konto {bilde}` (JPEG/PNG/WebP-data-URL, maks ca. 60 kB). Konto-siden lar deg
  velge utsnitt med en sirkel (dra og zoom) og lagrer 256 px JPEG. Vises også i Administrasjon.
- **Vedlikehold:** `POST /api/valhalla/vedlikehold {aktiv, melding, til}` (eiere og admins). Mens det er på, svarer
  `/api/hjem` 503 `{"error":"vedlikehold", vedlikehold}` for vanlige brukere (unntatt `/api/hjem/meg`), og offentlig
  `GET /api/vedlikehold` (CORS `*`) gir status. Appen, web-UI-et og konto-siden viser en nedtelling og sier at Skjold
  fortsatt virker lokalt. Enhetenes WebSocket-kobling påvirkes ikke.
- Økt-nøkkelen er `SESSION_SECRET` hvis den er satt, ellers en tilfeldig nøkkel som registeret lager én gang.
- Valhalla kan tilbakestille totrinnsbekreftelsen for en konto som har mistet telefonen og reservekodene.

## Brukernavn og passord

Under **Sikkerhet** kan brukeren lage et brukernavn og et passord (minst 10 tegn). Innloggingssiden (`/inn`, også
fra «Logg inn med Skjold») har «Logg inn med brukernavn og passord»: `POST /api/inn/passord {bruker, passord}`, der
`bruker` er brukernavnet eller e-posten.
- Passordet lagres som PBKDF2-SHA256 (100 000 runder, eget salt) i Konto-objektet. Brukernavnet er unikt (registeret).
- Feil teller i vernet (per IP og per konto), og kontoen låses i 15 minutter etter 10 feil.
- Med totrinnsbekreftelse er økten ikke bekreftet etter passordet: passkey, kode eller godkjenning trengs først.
- `GET|POST|DELETE /api/hjem/konto/passord`. Nytt passord krever det gamle.

## Universell passkey (én passkey for hele Skjold)

Brukeren lager **én** passkey på `/konto` → Sikkerhet (**Lag universell passkey**). Den virker for Skjold Cloud og,
via «Logg inn med Skjold», i Drive, Bilder, Media, Musikk, Skriv, Notat, Stack, Backup, Kontor og appene.

- **rpId = hoveddomenet** (`PASSKEY_RP_ID = "skjold-lab.com"` i `wrangler.toml`). Ligger Cloud ikke under det (f.eks.
  det gamle domenet), brukes vertsnavnet som før. Nøkkelen lagres med sin rpId. Eldre nøkler uten lagret rpId ble laget
  med vertsnavnet (`hjem.skjold-lab.com`) og sjekkes mot det, så de virker som før – men bare på hjem. og bare som
  bekreftelse. `/konto` viser «Universell (alle Skjold-tjenestene)» eller «Bare Skjold Cloud» per nøkkel.
- **Nye passkeys** krever oppdagbar nøkkel (`residentKey: required`) og brukerverifisering (Face ID, Touch ID, PIN).
- **Opphav:** signaturen må være laget på Cloud selv (`url.origin`) eller en adresse i `PASSKEY_ORIGINS` (https, under
  rpId). Andre underdomener godtas aldri: Skjold Cloud gir ut underdomener (fjerntilgang) til andres servere, og de kan
  be nettleseren om en signatur for samme rpId. Signaturer fra rammer på andre nettsteder (`crossOrigin`) avvises.
- **Innlogging med passkey, uten e-postkode** (passkeyen er to faktorer: enheten og biometri/PIN):
  - `GET /inn?neste=/sti` – innloggingssiden (passkey, eller «Logg inn med e-postkode» → `/epost-inn`). `&passkey=1`
    starter passkeyen med en gang.
  - `POST /api/inn/passkey/start` → `{challenge, rpId, userVerification: "required", allowCredentials: []}`.
    `POST /api/inn/passkey {id, clientDataJSON, authenticatorData, signature, userHandle?}`. Nøkkelen finnes fra
    credential-id (registeret `pk:<id>` → konto). Krever `Origin` = Cloud, brukerverifisering, en engangsutfordring
    (5 min) og at kontoen ikke er sperret. Høyst 60 forsøk per IP i timen.
  - Svaret setter `skjold_okt` (økten, bekreftet med «universell passkey») og `__Host-skjold_id`
    (`epost.sid.utløp.HMAC`, HttpOnly, Secure, SameSite=Lax, uten Domain, 30 dager). Workeren godtar den som
    identitet når Access mangler. Den gjelder bare så lenge økten finnes: **Logg ut** og **Logg ut overalt** stopper den.
  - `GET /epost-inn?neste=/sti` – skal alltid ligge bak Access (e-postkoden) og sender så videre.
- **Logg inn med Skjold:** uten innlogging viser `/oauth/authorize` passkey-siden i stedet for en feil. Appen ber om
  passkey med `login_hint=passkey` (eller `prompt=passkey`): da starter Face ID/Touch ID med en gang, og appen får koden
  rett etterpå (samtykket gis bare første gang). En ubekreftet økt kan bekreftes med passkeyen på samme side.

**Access (eieren gjør dette én gang):** legg disse stiene til i Bypass-applikasjonen «Skjold-hjem OIDC»:
`inn`, `api/inn/` og `oauth/authorize`. Workeren sjekker selv Access-JWT-en (cookien `CF_Authorization`) eller
`__Host-skjold_id` på `/oauth/authorize`, så den er like godt beskyttet. `/epost-inn` skal **ikke** være med.
Uten endringen virker alt som før (Access spør om e-postkoden først). Se `docs/UNIVERSELL_PASSKEY.md` i skjold-repoet
for vurderingen og trinn 2 (hele Cloud med passkey først).

### Inviter person

Kontosiden har **Personer → Inviter person** (`/konto/?side=inviter`). Eieren skriver e-posten, krysser av tjenester
(koblede servere, som medlem eller administrator) og hjem, og trykker «Send invitasjon». Skyen deler alt og sender
malen «invitasjon» fra standardavsenderen (noreply@). Uten Skjold Post får eieren lenken og sender den selv.

- `GET|POST /api/hjem/konto/personer`, `POST /api/hjem/konto/personer/<epost>/invitasjon`, `DELETE /api/hjem/konto/personer/<epost>`.
- Lenken er `/inviter/<token>`: engangs, 7 dager, bare hashen lagres, ny lenke erstatter den gamle. `GET` bare viser
  siden (e-postskannere åpner lenker); knappen kaller `POST /api/inn/invitasjon`.
- Lenken logger bare inn en **ny** konto (aldri brukt, uten passkey og totrinn), og personen bes lage en passkey.
  En konto som er i bruk, sendes til `/inn`. Lenken er aldri en vei forbi passkey eller totrinn.
- Access: `/inviter/` må slippe forbi Access, som `inn` og `api/inn/` (gjelder bare når Access dekker hele domenet).

## Familiekonto

Bygger på familien (`/api/hjem/familie`, hjemmene deles av seg selv) og delingen av koblede servere. Eieren av familien
inviterer en person **én gang** (e-post med Skjold Post, malen «invitasjon»), velger rolle og hvilke tjenester hen får.

| Rolle | Hva |
|---|---|
| `voksen` | Standard. Kan være medlem eller administrator i tjenestene eieren velger |
| `barn` | Barneprofil: aldri administrator, kommer bare inn i tjenestene som er valgt (Cloud svarer `access_denied` på «Logg inn med Skjold» for andre koblede tjenester), og tjenestene får `barn: true` og grensene |

- `POST /api/hjem/familie/medlemmer {epost, rolle: "voksen"|"barn", tjenester: [server-id | {id, admin}], grenser: {alder}, melding?}`
  legger til, deler tjenestene og sender invitasjonen. Uten `rolle` og `tjenester` er det som før (voksen, bare hjemmene).
- `PATCH /api/hjem/familie/medlemmer/<epost> {rolle?, tjenester?, grenser?}` endrer (bare eieren av familien). Felt som
  mangler, beholdes. `grenser.alder` er 0–18 (`null` fjerner) og gjelder bare barn.
- `tjenester` må være servere eieren av familien har koblet. Delingene merkes `familie: true`, og bare de fjernes når
  tjenesten velges bort, personen går ut eller familien oppløses. Det eieren har delt for hånd, blir stående.
- `GET /api/hjem/familie` gir `type`, `tjenester`, `admin` og `grenser` per medlem, og for eieren `tjenesteValg`.

### Kontrakten for tjenestene (OIDC-claims)

I `id_token` og fra `/oauth/userinfo` (alltid, uansett scope):

| Claim | Verdi |
|---|---|
| `skjold_rolle` | `"voksen"` eller `"barn"` |
| `barn` | `true` for barneprofiler (ellers mangler feltet) |
| `skjold_grenser` | `{alder: 12}` når eieren har satt en aldersgrense for barnet |
| `skjold_tilgang` | Rollen hos serveren appen hører til: `"owner"`, `"admin"`, `"member"` eller `null` (ikke delt) |
| `skjold_tjenester` | Typene personen har tilgang til hos samme eier, f.eks. `["skjold-media", "skjold-musikk"]` |

`skjold_tilgang` og `skjold_tjenester` er bare med når appen er en koblet server. Medlemslisten
(`GET /api/cloud/servers/<id>/members`) har `skjold_rolle`, `barn` og `grenser` per medlem, så serveren kan sette grensene
før personen logger inn. Forslag til tjenestene: Skjold Media skjuler innhold over `skjold_grenser.alder` (og alt uten
aldersmerking for barn); Musikk kan skjule eksplisitt innhold; Drive og Bilder gir aldri barn administratorrolle.
Cloud stoler ikke på at tjenesten gjør det: en barneprofil slipper ikke inn i tjenester den ikke har fått.

## Legge ut

```sh
cd skjold/app && npm ci && npm run build      # web-UI → skjold/app/dist
cd ../sky && npm ci && npx wrangler deploy
```

GitHub Actions (`.github/workflows/sky.yml`) gjør det samme ved push til `main` som endrer `skjold/sky/**` eller
`skjold/app/**`. Krever secrets `CLOUDFLARE_API_TOKEN` (rettighet «Workers Scripts: Edit», og «Workers Routes: Edit» hvis
ruten ligger i wrangler.toml) og `CLOUDFLARE_ACCOUNT_ID`; uten dem hoppes jobben over med en advarsel.

## Logg inn med Skjold (OpenID Connect)

Skjold-kontoen kan brukes som innlogging i andre tjenester (Skjold Media, Skjold Musikk, egne apper). Standard OIDC:
authorization code med PKCE (S256), klienthemmelighet (`client_secret_basic` eller `client_secret_post`), `id_token`
signert med ES256. Utsteder: `https://hjem.skjold-lab.com` (kan overstyres med variabelen `OIDC_ISSUER`).

| Endepunkt | |
|---|---|
| `GET /.well-known/openid-configuration` | Discovery |
| `GET /.well-known/jwks.json` (også `/oauth/jwks`) | Den offentlige nøkkelen (ES256, lages første gang og lagres i registeret) |
| `GET /oauth/authorize` | Innlogging (Access + Skjold-økt med totrinn), samtykke første gang per app, så `?code=…&state=…&iss=…` |
| `POST /oauth/token` | `grant_type=authorization_code`, `code`, `redirect_uri`, `code_verifier` → `id_token`, `access_token` (1 time). Med `skjold.godkjenn` også `refresh_token`, og `access_token` varer 5 minutter |
| `POST /oauth/token` | `grant_type=refresh_token`, `refresh_token` → nytt `access_token` og nytt `refresh_token` (rotasjon) |
| `POST /oauth/revoke` | `token=<refresh_token>` (RFC 7009): appserveren trekker tilbake innloggingen når brukeren logger ut |
| `GET /oauth/app/godkjenn` | `Bearer` med `skjold.godkjenn` → `{ventende: [{rid, navn, sted, t, valg}]}` |
| `POST /oauth/app/godkjenn/<rid>` | `{svar: <tall> \| "avvis"}` → `{status: "godkjent" \| "avvist"}` |
| `GET /oauth/app/koble?kode=XXXX-XXXX` | Hva koden fra en server gjelder (`navn`, `type`, `versjon`, `fra`, `adresser`, `innlogging`, `fjerntilgang`). Med flere servere i koden er `navn` alle navnene, og `servere` har én oppføring per server |
| `POST /oauth/app/koble` | `{kode, svar: "ja" \| "nei", fjern?}` → `{status: "koblet" \| "avvist", navn, adresse}` (som `/koble`; gjelder alle serverne i koden) |
| `GET /oauth/userinfo` | `Authorization: Bearer <access_token>` → `sub`, `email`, `email_verified`, `name`, `picture` |
| `GET /oauth/bilde/<sub>` | Profilbildet (`picture`) |

- `sub` er stabil per konto og røper ikke e-postadressen (HMAC med tjenestens nøkkel).
- Scopes: `openid` (påkrevd), `profile` (navn, bilde), `email`. Koden varer i 2 minutter og kan brukes én gang.
- Redirect-URI-er må være https, eller http til en lokal adresse (192.168.x, *.local, localhost …) for selvhostede tjenester.
- **Klienter** lages på kontosiden: `/konto` → **Tilkoblede apper** → *Dine apper* (navn og redirect-URI-er). Klient-ID og
  hemmelighet vises én gang. Der ser brukeren også appene hen har godkjent, og kan fjerne tilgangen.
  API: `GET/POST /api/hjem/konto/apper`, `PATCH/DELETE …/apper/<id>`, `POST …/apper/<id>/ny-hemmelighet`,
  `DELETE …/apper/samtykke/<id>`.
- Hendelsesloggen får `oidc_innlogging`, `oidc_avvist`, `oidc_app_ny`, `oidc_app_slettet`, `oidc_tilgang_fjernet` og
  `oidc_token_gjenbrukt`.

### «Godkjenn innlogging» i appene (scopet `skjold.godkjenn`)

Appene (Skjold Drive, Skjold Bilder, senere Media og Musikk) kan svare på «Er det deg?» og koble til servere med kode,
som `/konto` og `/koble`. Appserveren ber om `skjold.godkjenn` ved «Logg inn med Skjold». Samtykkesiden sier «å godkjenne
innlogginger på dine andre enheter». Et eldre samtykke uten scopet gir samtykkesiden én gang til.

- **Bare apper kontoen kan stole på** får scopet: apper kontoen har registrert selv, apper tjenesteeieren (`OWNER_EMAILS`)
  har registrert (Skjold Lab sine), og innloggingsappen til en koblet server kontoen eier eller er medlem av. Ber en app
  en annen bruker har laget om `skjold.godkjenn`, fjernes scopet stille: innloggingen virker, men uten `refresh_token`, og
  samtykkesiden sier at appen er laget av en annen Skjold-bruker. `/oauth/app/*` sjekker det samme for innlogginger fra før.
- Bare innlogginger fra en **bekreftet** Skjold-økt (totrinn eller godkjent) får koder, så bare de får `refresh_token`.
- Hver innlogging er en *familie* (`fid`) knyttet til Skjold-økten den kom fra. Den økten kan ikke godkjennes av
  appen (`av` = økten), og den vises ikke i listen.
- `refresh_token` (`skr_…`) roteres ved hver bruk. Forrige token godtas i 60 sekunder (hvis svaret ble borte). Brukes et
  eldre token, trekkes hele innloggingen tilbake (`oidc_token_gjenbrukt` i loggen). Går ut etter 90 dager uten bruk.
  Høyst 20 innlogginger per konto og app.
- `access_token` med scopet varer 5 minutter og har `fid`. `/oauth/app/*` sjekker hver gang at innloggingen finnes og at
  appen fortsatt har samtykke. **Fjern tilgang** (Tilkoblede apper), sletting av appen og **Logg ut overalt** stopper den
  med en gang.
- Grenser per innlogging: 2400 oppslag og 30 svar (godkjenninger og koder) i timen. Ellers `429`.
- Svarene logges som `godkjenning` («godkjent i Skjold Drive») og `cloud_server_koblet` / `cloud_kobling_avvist`.

**Access-unntak (én gang):** Medieserveren og andre klienter kaller token-, userinfo- og nøkkeladressene direkte, uten
nettleser. De må derfor slippe forbi Access. Lag en tredje Access-applikasjon, «Skjold-hjem OIDC», på samme domene med
handling **Bypass** for *Everyone*, og disse stiene: `.well-known/`, `oauth/token`, `oauth/userinfo`, `oauth/jwks`,
`oauth/bilde/`, `oauth/revoke` og `oauth/app/` (de to siste trengs for «Godkjenn innlogging» i appene). For universell
passkey kommer `inn`, `api/inn/` og `oauth/authorize` i tillegg (se «Universell passkey»); før det skal
`/oauth/authorize` ligge bak Access som resten.

## Én innlogging for alt (SSO)

Er du logget inn på Skjold Cloud, logger alle koblede tjenester (Musikk, Media, Bilder, Drive, Notat, Stack, Backup,
Skjoldlab …) deg inn uten nytt passord. Passkey virker som før: den er innloggingen i Cloud.

- **Stille innlogging:** `/oauth/authorize?…&prompt=none` viser aldri en side. Svaret er en kode når du har en økt, ellers
  `error=login_required` (ingen økt), `interaction_required` (økten må bekreftes med totrinn), `consent_required` eller
  `access_denied`. Tjenesten kan prøve stille først og vise «Logg inn med Skjold» når svaret er en feil.
- **Samtykke av seg selv:** for en koblet server du **eier eller er medlem av**, trengs ikke samtykkesiden for `openid`,
  `profile` og `email` (du har gitt tilgangen i Cloud). Det står i aktivitetsloggen (`oidc_samtykke_auto`). Har du selv
  trykket «Fjern tilgang», gis den ikke av seg selv igjen før du sier ja på samtykkesiden. `skjold.godkjenn` krever alltid samtykke.
- **`sid` i `id_token`:** fast for én Skjold-økt og én app (ulik for hver app, røper ikke økten). Brukes i utloggingen.
- **«Mine tjenester»** (`/konto/?side=tjenester`): `GET /api/hjem/konto/mine-tjenester` → `{tjenester: [{id, navn, kind,
  produkt, url, apne, lokal, rolle, eier, sso, stille, utlogging, pa_nett, sist}], utlogging}`. `apne` er
  `initiate_login_uri?iss=<Cloud>&target_link_uri=<adressen>` når tjenesten har meldt den (OIDC Core 4, tredjeparts-startet
  innlogging); tjenesten starter da `prompt=none` og du er inne med ett klikk. Ellers er `apne` adressen til tjenesten.

### Finn serveren (appene slipper å skrive adressen)

Appene (Drive, Kontor, Bilder, Media …) spør Cloud om adressen til serveren kontoen har:

`GET /finn-tjeneste?tjeneste=<kind>&redirect_uri=<uri>&state=<s>`

- `tjeneste`: serverens `kind`, med eller uten `skjold-` foran (`drive` = `skjold-drive`). Kjente: `media`, `musikk`,
  `skriv`, `notat`, `bilder`, `stack`, `drive`, `backup`, `kontor`, `lab`, `kalender`, `glimt`, `torden`, `huske`. Kontor-appene bruker
  `drive`, fordi Kontor ligger i Drive.
- `redirect_uri`: bare app-skjemaer som starter med `skjold` og ender på `://finn`, f.eks. `skjolddokument://finn` eller
  `skjolddrive://finn`. Alt annet (http, https, `javascript:`, andre skjemaer, sti, spørring) avvises med en feilside, så
  stien kan ikke brukes til åpen viderekobling.
- Uten økt i nettleseren: innloggingssiden (passkeyen starter med en gang; `login_hint=` noe annet enn `passkey` slår det
  av), og så tilbake hit. Totrinn som ikke er bekreftet, må bekreftes først.
- Serverne er de kontoen **eier eller har tilgang til** (delt for hånd eller fra familien). Adressen er den offentlige
  (`urls.remote`, eller tunnelen når fjerntilgang er på), og bare `https`. En server uten https-adresse teller ikke.
  - **Én:** `302` til `<redirect_uri>?server=<https-adresse>&navn=<navn>&state=<s>`.
  - **Flere:** en velger med navn og adresse. Valget sender tilbake som over.
  - **Ingen:** en side som forklarer det, med «Tilbake til appen» → `<redirect_uri>?error=ingen&state=<s>`.
  - **Avbryt** (i velgeren): `<redirect_uri>?error=avbrutt&state=<s>`.
- Aktivitetsloggen får `finn_tjeneste` med produktet og servernavnet (aldri adressen).
- Liste for konto-appen og andre (innlogget): `GET /api/hjem/konto/tjenesteadresser` →
  `{tjenester: [{kind, produkt, navn, adresse, eier}]}`. `adresse` er `""` når serveren ikke har en https-adresse.

**Access:** legg `finn-tjeneste` til i Bypass-applikasjonen «Skjold-hjem OIDC» (sammen med `oauth/authorize`). Workeren
leser identiteten selv (Access-JWT eller passkey-økten). Uten regelen virker det fortsatt, men Access spør om e-postkoden først.

**Workeren først:** `/finn-tjeneste` står i `run_worker_first` i `wrangler.toml`. Uten det svarte Cloudflare med web-appen
(SPA-fallback), og Android-appene havnet på høyttaler-appen med «Får ikke kontakt med hjem.skjold-lab.com».
`test/ruter.test.mjs` sjekker at alle stiene Workeren svarer på, står der.

**Android:** etter passkeyen går innloggingssiden videre med `location.replace`. Ender det i appens skjema, kan Chrome
Custom Tabs stoppe overgangen, fordi den ikke kommer rett fra et trykk. Står siden fortsatt etter 2,5 sekunder, vises
«Fortsett» (en vanlig lenke til samme adresse). Et trykk på den slipper gjennom til appen.

### Felles utlogging

| Hvordan | Hva skjer |
|---|---|
| `GET/POST /oauth/logout` (`end_session_endpoint`) | RP-initiert utlogging: `id_token_hint`, `post_logout_redirect_uri`, `state`, `client_id`. Med gyldig `id_token_hint` for den innloggede kontoen skjer det med en gang (også et utløpt token godtas som hint); ellers spør siden «Logg ut av Skjold?» (skjema med CSRF-nøkkel og opphavssjekk). Skjold-økten i nettleseren slettes, cookiene fjernes, og tjenestene som ble logget inn fra økten, får beskjed. Til slutt sendes nettleseren til `post_logout_redirect_uri` (med `state`) |
| «Logg ut» på en enhet (`DELETE /api/hjem/konto/okter/<sid>`) | Back-channel til tjenestene som ble logget inn fra den økten |
| «Logg ut overalt» | Back-channel til alle tjenestene kontoen har logget inn i, og alle `skjold.godkjenn`-innlogginger |

- **Back-channel** (OpenID Connect Back-Channel Logout 1.0): Cloud POSTer `logout_token=<JWT>`
  (`application/x-www-form-urlencoded`) til `backchannel_logout_uri`. JWT-en er signert med OIDC-nøkkelen (ES256, JWKS),
  hodet har `typ: "logout+jwt"`, og innholdet er `iss`, `aud` (client_id), `iat`, `exp` (2 min), `jti`, `sub`, `sid` og
  `events: {"http://schemas.openid.net/event/backchannel-logout": {}}` (aldri `nonce`). Tjenesten sjekker signaturen, `iss`,
  `aud` og hendelsen, og sletter øktene sine med samme `sid` (eller alle for `sub`). Svar 200. Tidsgrense 4 sekunder; feiler
  det, prøves det ikke igjen (aktivitetsloggen får `oidc_utlogging` med antallet som ikke svarte).
- **Front-channel:** utloggingssiden viser `frontchannel_logout_uri?iss=<Cloud>&sid=<sid>` i usynlige rammer
  (CSP `frame-src` bare for de adressene). Siden hos tjenesten sletter sin egen økt-cookie og må tillate å bli vist i en
  ramme fra Cloud (`frame-ancestors https://hjem.skjold-lab.com`). Brukes for tjenester som ikke nås fra internett.
- **Tjenester uten noen av dem** logges ikke ut automatisk. Innloggingen der varer til tjenestens egen økt går ut. Bruk
  «Logg ut» i tjenesten. «Mine tjenester» viser hvilke som har felles utlogging.

**Hvor tjenestene melder adressene:** en koblet server sender `oidc: {backchannel_logout_uri, frontchannel_logout_uri,
post_logout_redirect_uris: [], initiate_login_uri}` i `pair/start`, `pair/auto` og hjerteslaget (`PUT /api/cloud/servers/<id>`).
Alle er valgfrie; tom streng fjerner. Adressene må være https, eller http til en lokal adresse. Egne apper legger de samme
feltene i `POST/PATCH /api/hjem/konto/apper`. `post_logout_redirect_uri` godtas også når den har samme adresse (origin)
som en av redirect-URI-ene.

**Access:** legg `oauth/logout` til i Bypass-applikasjonen «Skjold-hjem OIDC» (sammen med `oauth/authorize`). Workeren
leser identiteten selv. `CF_Authorization` fjernes på Cloud-verten; Access-økten kan også avsluttes med `/cdn-cgi/access/logout`.

## Skjold Cloud

**Adressene:**

| Adresse | Hva |
|---|---|
| `/` | Skjold Cloud-dashbordet (`konto.html` servert direkte, viser dashbordet når stien er `/`) |
| `/lyd/` | Fjernstyringen av høyttalerne (enhets-appen, `index.html`). `/lyd/?sted=<id>` åpner et bestemt hjem |
| `/konto`, `/konto/?side=…` | Kontosidene (personlig info, sikkerhet, hjem og deling, tilkoblede apper, data) |
| `/konto/?side=admin`, `/admin` | Administrasjon (Valhalla) |
| `/koble` | Koble en server med kode |
| `/cloud` | Gammel adresse, sender til `/` |
| `/?snarvei=…`, `/?host=…`, `/?kiosk=1`, `/index.html`, `/app/` | Gamle lenker til enhets-appen, sender til `/lyd/` |

Filene enhets-appen lenker til relativt (`./manifest.webmanifest`, `./icons/…`) hentes fra roten av `dist`, så
`/lyd/<fil>` = `/<fil>`. PWA-en som installeres fra `/lyd/` får `/lyd/` som startside. Ukjente sider sendes til `/`
(ingen SPA-fallback lenger; `run_worker_first` i `wrangler.toml`). Access ligger foran hele domenet, så uten innlogging
kommer du til innloggingen og så tilbake til dashbordet.

**Dashbordet** (`skjold/app/src/konto/dashbord.tsx`): sidestolpe med Oversikt, Skjold-hjem, Apper, Tjenester,
Koblede servere, Administrasjon (bare med rolle) og snarveier til Musikk, Media, Skriv og Notat når de finnes.
I midten: hilsen og tall, søk (⌘K), Skjold-hjem (ett kort per hjem, fremdriftslinje for enheter på nett, «Åpne» går
til `/lyd/`), tjenester (fanene Alle, Kjører, Nede og Skjold-ID) og koblede servere (logo, offentlig adresse eller
«Bare på hjemmenettet», hvem den er delt med, «Del med …»). Til høyre: kontoen, fire tall, Apper og Administrasjon.
På iPad og mobil flyttes kontopanelet under innholdet, og sidestolpen blir en meny. Lys og mørk modus følger systemet
og kan byttes (huskes i nettleseren). «Alle apper» viser Skjold-appene dine, andre tjenester, kontosidene, «Hent
flere» (produktene du ikke har) og lenker til Torget og produktsidene.

**Logoene** er de samme som i README og Torget (`docs/produkter/img/*-ikon.png`), skalert til 128 × 128 i
`skjold/app/public/produkter/`. Tjenesten kjennes igjen på `kind` (lagres på flisen for koblede servere), ellers på
navnet eller notatet (`src/konto/produkter.ts`). Ukjente tjenester får typeikonet. En koblet Skjold Media som bare
heter «Skjold», vises som «Skjold Media».

**Status:** en koblet server er «Kjører» så lenge den sender hjerteslag (10 minutter), ellers «Nede». Andre tjenester
sjekkes fra nettleseren. Private adresser (hjemmenettet, Docker, Tailscale) vises ikke i radene, bare i detaljene.
Finnes samme produkt to ganger og den ene er stille, merkes den «Trolig en gammel registrering». Ingenting slettes
automatisk.
Lagres i kontoen (`GET/PUT /api/hjem/konto/tjenester`, høyst 80), så det er likt på alle enheter.

### Koble en server med kode (Skjold Media, Skjold Musikk …)

Uten kopiering: serveren ber om en kode, viser den med QR, og brukeren godkjenner på `/koble`. Som innlogging på TV
(RFC 8628-stil, JSON):

1. `POST /api/cloud/pair/start` `{kind, name, version, urls: {remote, local: []}, redirect_uris: []}` →
   `{device_code, user_code: "XXXX-XXXX", verification_uri, verification_uri_complete, expires_in: 600, interval: 3}`.
   Høyst 20 per time per IP. `kind`: `skjold-media`, `skjold-musikk` eller annet.
2. Brukeren åpner `verification_uri_complete` (QR) eller `/koble` og skriver koden. Siden viser navn, type, versjon,
   adresser og hvor forespørselen kom fra, og spør «Koble til» / «Avvis».
   Godkjent: serverens nøkkel, innloggingsappen (OIDC-klient med `redirect_uris`, allerede godkjent) og flisen i
   Skjold Cloud lages automatisk.
3. `POST /api/cloud/pair/poll` `{device_code}` → 428 `authorization_pending`, 429 `slow_down`, 400 `expired_token` /
   `access_denied`, eller én gang 200 `{server_id, server_secret, oidc: {issuer, client_id, client_secret} | null,
   account: {sub, email, name, picture}}`.
4. Med `Authorization: Basic server_id:server_secret`: `PUT /api/cloud/servers/<id>` (samme felt som start: navn,
   versjon, adresser, redirect-URI-er – oppdaterer klienten og flisen) og `DELETE …` (fjerner server, klient og flis).

`remote` i `pair/start` (valgfritt):
- `{enabled: false}`: serveren vil ikke ha Skjold-adresse. `/koble` viser da ikke «Slå på fjerntilgang», og Cloud lager
  verken tunnel eller token, selv om skjemaet sender `fjern=1`. Uten feltet er det som før.
- `name`: ønsket navn på adressen (forslaget på `/koble`).
- `path` (eller `sti`): stien tjenesten ligger under hos serveren, f.eks. `/kalender/`. Se «Sti i tunneladressen» under.

**Flere servere med én kode.** En server som er flere tjenester (Skjoldlab er både Skjold Lab og Skjold Kalender)
sender `servers: [{kind, name, version, urls, redirect_uris, port, upstream, instance_id, remote}, …]` (1–5). Hver
oppføring har de samme feltene som en enkelt server. Svaret har `servers: [{kind, name, instance_id}]` i tillegg, og det
er slik serveren ser at lista ble forstått. `/koble` viser alle serverne, med valget om fjerntilgang per server
(`fjern0`/`navn0`, `fjern1`/`navn1` …), og «Koble til alle» godkjenner alle med én gang. `pair/poll` gir da
`{servers: [{kind, instance_id, server_id, server_secret, oidc, account, remote}, …]}` i samme rekkefølge.
Avvis gjelder alle. Uten `servers` er alt som før (feltene øverst, ett svar).

Bakoverkompatibelt: send gjerne feltene til den første serveren øverst i tillegg til `servers`. En eldre Skjold Cloud
ignorerer `servers`, gir koden bare til feltene øverst og svarer uten `servers`. Da ber serveren om en egen kode for resten.

**Access:** legg `api/cloud/` til i Bypass-applikasjonen «Skjold-hjem OIDC». `/koble` skal ligge bak Access.

### Koble servere automatisk (SKJOLD_CLOUD_KEY)

Eieren lager en **koblingsnøkkel** i Skjold Cloud (kortet «Koble servere automatisk», `POST /api/hjem/konto/autokobling
{navn}` → `{nokkel: "skk_…"}` én gang; `GET` lister, `DELETE …/autokobling/<id>` trekker tilbake). Nøkkelen settes som
`SKJOLD_CLOUD_KEY` på serveren, og alle Skjold-tjenestene kobler seg til ved oppstart når de ikke er koblet fra før:

`POST /api/cloud/pair/auto` med `Authorization: Bearer skk_…` og samme felt som `pair/start`, pluss:
- `instance_id`: tilfeldig id (8–64 tegn) som serveren lager én gang og lagrer. Samme id igjen kobler den samme serveren
  på nytt (ny `server_secret`, samme navn på fjerntilgangen), f.eks. etter at containeren er laget på nytt.
- `port` og `upstream`: hvor tunnelen skal sende trafikken, sett fra containeren som kjører cloudflared (standard
  `127.0.0.1`; en annen container på samme Docker-nettverk, f.eks. `skjold-notat`, går også).
- `remote`: `{name}` for et bestemt navn, eller `{enabled: false}` for å la være, og `path` som i `pair/start`. Uten
  `name` brukes et forslag fra servernavnet (`skriv-hjemme`), og `-2`, `-3` … hvis det er opptatt.
- `servers: [...]`: flere servere med ett kall, som i `pair/start`. Svaret blir `{servers: [...]}`, én oppføring per
  server, og hver har sin egen `instance_id`.

**Korte adresser:** eieren av Skjold Cloud (`OWNER_EMAILS`) får `musikk.skjold-lab.com`, `skriv.skjold-lab.com` osv.
(navnet `@`, eller navnet lik prefikset) – det er standard for eieren ved automatisk kobling. Andre får `<prefiks>-<navn>`.
**Bytte adresse** uten ny tunnel (samme token, ny vert og DNS): `PUT /api/hjem/konto/servere/<id>/adresse {navn}`
(knappen «Endre adresse» under Koblede servere), eller serverens `PUT /api/cloud/servers/<id>/remote {enabled, name}`.

Svar 200 som `pair/poll`: `{server_id, server_secret, oidc, account, remote}`. Fjerntilgang slås på av seg selv når eieren
er administrator og Cloudflare er satt opp. 401 `invalid_client`: ukjent eller tilbaketrukket nøkkel (ikke prøv igjen før
nøkkelen er byttet). 429: prøv igjen senere (høyst 60 per time per IP).

### Brukere og profilbilder til serveren (deling)

Eieren deler en koblet server i Skjold Cloud (**Koblede servere → Del med …**) med e-postadressen til andres
Skjold-kontoer, eventuelt som administrator. Medlemmene ser serveren i sin Skjold Cloud («Delt av …»).
API for eieren: `GET /api/hjem/konto/servere`, `POST …/servere/<id>/medlemmer {epost, admin}`,
`DELETE …/servere/<id>/medlemmer/<epost>`.

Serveren synker brukerne med `GET /api/cloud/servers/<id>/members` (Basic `server_id:server_secret`) →
`[{sub, name, email, picture, role: "owner"|"admin"|"member", added_at}]`. Eieren er alltid med; fjernede medlemmer
er utelatt. `sub` er den samme som i `id_token`, så brukeren kobles når hen logger inn med Skjold.
`picture` er `/oauth/bilde/<sub>?v=<versjon>`: offentlig (sub er en HMAC og kan ikke gjettes), og versjonen endres når
bildet byttes.

### Serverne finner og stoler på hverandre (auto-kobling)

Serverne på samme Skjold-konto trenger ingen nøkler eller adresser seg imellom. Begge kallene bruker serverens egen
nøkkel (Basic `server_id:server_secret`):

- `GET /api/cloud/servers/<id>/naboer[?kind=skjold-musikk,skjold-drive]` → `{servers: [{server_id, kind, navn, produkt,
  version, urls: {remote, local[], tailscale[]}, sist_sett}]}`. Bare de andre serverne til eieren, aldri hemmeligheter.
  `tailscale` er adressene i `100.64.0.0/10` eller `*.ts.net`. `sist_sett` er siste gang serveren snakket med Skjold Cloud.
  For Skjold Backup har hver server også `scopes`: de valgte scopene (`backup.les`) Backup kan få til den serveren nå.
- `POST /api/cloud/servers/<id>/tjenestetoken {til, scope}` → `{token, expires_in: 300, scope, aud, til}`. Tokenet er en
  JWT (ES256) signert med OIDC-nøkkelen (JWKS på `/.well-known/jwks.json`): `iss` = Skjold Cloud, `aud` =
  `skjold-server:<til>`, `sub` = `skjold-server:<fra>`, `typ` = `skjold-tjeneste`, `kind_fra`, `kind_til`, `konto`
  (samme `sub` som i `id_token`, ikke e-post), `scope`, `iat`, `exp` (5 min) og `jti`.
  - Faste scopes, og bare mellom bestemte typer: `backup.les` (Backup → alle), `musikk.klynge` (Musikk → Musikk),
    `drive.snarvei` (Notat/Skriv → Drive). Annet gir 400/403.
  - En server på en annen konto (eller som ikke finnes) gir 404. Høyst 240 tokens per server i timen (429).
  - `backup.les` gis bare til servere eieren har valgt. Typen er det serveren sier om seg selv, så en server som kaller seg
    Skjold Backup, får ikke lese noe før eieren velger. Eieren velger på `/koble` (avhaking per server, og «Også servere
    jeg kobler til senere») eller under Skjold Cloud → «Tilgang mellom serverne»
    (`PUT /api/hjem/konto/servere/<id>/tilgang {scope: "backup.les", til: [server-id-er] | "*"}`). Ellers gir det
    403 `access_denied`. En Backup som kobles automatisk (koblingsnøkkel), starter uten tilgang. Kobles en server til
    på nytt (ny id), følger valget med. En Backup koblet før dette (uten valg) beholder tilgangen til alle serverne til
    eieren velger. `BACKUP_ARV=av` fjerner den arvede tilgangen.
  - Aktivitetsloggen til kontoen får én linje per par og scope i timen (`cloud_tjenestetoken`).
  - `typ` og `aud` gjør at tokenet aldri kan brukes som et OIDC-token, og omvendt.

Mottakeren sjekker tokenet med modulen `skjold-tjenestetoken` (beskrevet i `docs/tjenestetoken.md` i skjold-repoet).

**Skjold-enhetene og Skjold Musikk.** `GET /enhet/musikk` (enhetens nøkkel, `Bearer <id>.<sted>.<hex>`, som
`/enhet/sync`) → `{servers: [{…som naboer, token, token_type, expires_in: 300, scope: "musikk.enhet"}]}`: Musikk-serverne
til eieren av stedet, høyst 5, hver med et tjenestetoken der `sub` = `skjold-enhet:<enhet-id>` og `kind_fra` =
`skjold-enhet`. Da finner enheten Musikk og bruker Podme-innloggingen der uten adresse eller token å skrive inn.
Scopet `musikk.enhet` kan ingen server be om, og ingen server kan registrere seg med typen `skjold-enhet`.
Høyst 240 tokens per enhet i timen.

**Skjold-enhetene som utganger i Skjold Musikk.** Musikk viser Skjold-enhetene på kontoen som utganger, uten oppsett.
Bare en server av typen `skjold-musikk` får svar (andre får 403), med serverens egen nøkkel (Basic):

- `GET /api/cloud/servers/<id>/enheter` → `{enheter: [{id, navn, produkt, rom, versjon, online, sist, hjem: {id, navn},
  lan: {ip, port} | null, rele | null}]}`. Enhetene i hjemmene kontoen er med i, og i «Uten hjem». `lan` er adressen
  enheten har på hjemmenettet (bare private IPv4-adresser). `rele` er adressen til Cloud-veien, og er `null` når ingen
  enhet i hjemmet er tilkoblet.
- `GET <rele>/status` og `POST <rele>/lms/rpc {player, cmd}` går gjennom reléet til enheten (samme som
  `/api/hjem/steder/<sted>/enheter/<id>/api/...`). Andre stier gir 403. `lms/rpc` slipper bare gjennom Lyrion-kommandoene
  for avspilling (`status`, `playlist`, `pause`, `play`, `stop`, `time`, `mixer`, `power`, `serverstatus`), høyst 16 KB.
  Enheten avviser selv det som bare skal gjøres lokalt (`SKY_BARE_LOKALT` og `LMS_SPERRET` i `pi/ki_amp_daemon.py`).
- Aktivitetsloggen får én linje per hjem i timen (`cloud_enhet_musikk`).

Musikk spiller direkte på hjemmenettet når enheten svarer på `lan`. Ellers bruker den Cloud-veien, og da henter enheten
lyden fra Musikk sin offentlige adresse.

### Én Skjold Stack per bolig

Hver bolig (leiligheten, hytta, foreldrene …) har sin egen Skjold Stack, koblet til samme konto. Flere Stack-er lever side
om side: hver er en egen server (egen `instance_id`), og den første får `stack.skjold-lab.com`, de neste `stack-<navn>`.

- **Hjerteslaget** (`PUT /api/cloud/servers/<id>`, Basic) kan ha `bolig: {navn: "Hytta", nett: ["192.168.50.0/24"]}`.
  De lokale adressene står i `urls.local` som før. Cloud lagrer boligens offentlige IP fra `CF-Connecting-IP` hver gang,
  med tidspunkt (bare en hash, aldri selve adressen). Svaret har `bolig: {id, navn}`. Boligen (id, navnet fra Cloud og
  standardvalget) følger med når samme Stack kobles på nytt.
- **`/stack`** (innlogget) er mellomsiden: den sammenligner den besøkendes IP med boligene. Treff: den boligens Stack. Nettleseren
  prøver den lokale adressen først (`GET <lokal>/api/bolig/ping`, 1,5 s, svaret må ha riktig `bolig`), ellers tunnelen.
  Uten treff (mobilnett, jobb): sist brukte bolig (cookien `skjold_stack_bolig`), så standardboligen, så den sist sette.
  Deler flere boliger IP, eller har en bolig aldri meldt IP-en sin, prøves de lokale adressene. `?velg=1` viser velgeren
  «Bytt bolig» med «Her nå» / «sett for 5 min siden», og `?bolig=<id>` åpner én bolig.
- **JSON for appene** (innlogget; under `/api/stack/` med CORS for `https://*.skjold-lab.com`, under `/api/hjem/stack/` uten):
  - `GET …/stack/boliger` → `{boliger: [{id, server_id, navn, url, lokal, nett, standard, sist_brukt, her, ip_kjent, sett, pa_nett}], her}`
  - `GET …/stack/her[?sist=<id>]` → `{bolig, grunn: ip|delt-ip|sist|standard|nyest|ingen, prov: [boliger å prøve lokalt], boliger, valgt}`.
    `valgt` er boligen du valgte for hånd de siste 12 timene (cookien `skjold_stack_valgt`), så Stack ikke sender deg tilbake.
  - `PUT /api/hjem/stack/boliger/<id>` `{navn?, standard?}`: nytt navn (tomt = navnet fra Stack) og standardbolig.
    Navnet fra Cloud gjelder til navnet byttes i Stack igjen.
  - `DELETE /api/hjem/stack/boliger/<id>`: fjerner Stack-en fra kontoen (som «Fjern fra kontoen» under Koblede servere).
- **Fra Stack** (Basic, servernøkkelen): `GET /api/cloud/servers/<id>/boliger` → `{boliger, denne, velger}` til «Bytt bolig»
  øverst i Stack.

Konto-appen viser boligene under Skjold Cloud › Boliger: nytt navn, standardbolig og fjern, og knappen «Åpne Stack her».

### Statusside for alle boligene

Konto-appen (`/konto/?side=status`) viser alle serverne du eier eller er med på, gruppert per bolig: oppe eller nede, om
tunnelen (den offentlige adressen) svarer, diskplass og siste backup.

**Hjerteslaget** er `PUT /api/cloud/servers/<id>` (Basic, samme felt som før). Send det jevnlig, helst hvert 1.–5. minutt.
Valgfrie felt i tillegg:

```json
{ "name": "Backup", "version": "2.3.0", "urls": { "remote": "", "local": ["http://192.168.1.30:8090"] },
  "bolig": { "navn": "Foreldrene" },
  "helse": { "disk": [{ "navn": "data", "brukt": 950000000000, "total": 1000000000000 }], "backup_sist": "2026-12-10T03:00:00Z" } }
```

- `helse.disk`: høyst 10 disker, `brukt` og `total` i byte. Over 90 % vises som nesten full.
- `helse.backup_sist`: siste vellykkede backup, ISO 8601 eller sekunder/millisekunder siden 1970 (`null` = ingen ennå).
- `bolig.navn` (valgfritt for andre enn Stack): boligen serveren står i. Uten det plasseres serveren i boligen til Skjold
  Stack med samme offentlige IP (Cloud lagrer bare en hash av IP-en ved hvert hjerteslag), ellers under «Uten bolig».
- Ugyldig `helse` gir 400. Uten `helse` er alt som før.

**Oppe eller nede:** en server som har meldt seg minst hvert 10. minutt (to hjerteslag med høyst 10 minutters mellomrom),
er *overvåket*, og den er **nede** når det har gått over 10 minutter siden forrige. Servere som bare melder seg ved oppstart,
vises som **stille** og varsles aldri som nede.

**Tunnelsjekk (cron hvert 5. minutt, `[triggers]` i `wrangler.toml`):** Cloud henter fjerntilgangsadressen (eller
`urls.remote` når den er en offentlig https-adresse) med 5 sekunders tidsgrense, høyst 120 per runde, de eldste sjekkene først.
Lokale og private adresser sjekkes aldri. 502 og 520–530 (Cloudflare: tunnelen er nede, 1033 …) eller ingen svar er feil.
To feil på rad regnes som «tunnelen er nede». Resultatet lagres i registeret (`ts:<server-id>`).

`GET /api/hjem/konto/status` (innlogget) → `{boliger: [{id, navn, servere: [{id, navn, kind, produkt, versjon, rolle, deltAv,
sist, alder, tilstand: "oppe"|"nede"|"stille", overvaket, intervall, tunnel: {vert, ok, status, t, feil, ms}|null,
disk: [{navn, brukt, total, andel}], backup_sist, backup_alder}]}], oppsummering: {servere, oppe, nede, stille, tunnelFeil,
diskFull}, t}`. Varsel når en server har vært borte i over 10 minutter eller tunnelen feiler: se «Varslingssenter».

### Varslingssenter

Tjenestene sender varsler til Skjold Cloud, og Cloud leverer dem til brukerne: i konto-appen (`/konto/?side=varsler`), som
**Web Push** til enhetene (konto-appen er en PWA med `public/konto-sw.js`), som **e-postsammendrag** via Skjold Post og
valgfritt til en **Homey- eller webhook-adresse**. Statussjekken (cron) bruker det samme: en server som har vært borte i over
10 minutter gir et kritisk varsel, en tunnel som feiler to ganger på rad gir en advarsel, og begge gir et info-varsel når de er
tilbake. Statusvarslene går bare til eieren av serveren.

**API for servere:** `POST /api/cloud/servers/<id>/varsel` med Basic `server_id:server_secret` (id-en i stien må høre til
nøkkelen):

```json
{ "nivå": "advarsel", "tittel": "Disken er nesten full", "tekst": "Bilder: 92 % brukt.",
  "lenke": "https://bilder.eksempel.no/innstillinger", "til": "konto" }
```

- `nivå` (eller `nivaa`): `info` (standard), `advarsel` eller `kritisk`.
- `tittel`: påkrevd, høyst 120 tegn. `tekst`: valgfri, høyst 500 tegn.
- `lenke`: valgfri, må peke på en av adressene serveren har meldt inn (som for e-post fra servere).
- `til`: `"konto"` (standard, bare eieren), `"medlemmer"` (eieren og alle som er med på serveren) eller en liste med
  e-postadresser (bare de som er med på serveren får varselet; ingen treff gir 400).
- Svar `202 {ok: true, levert: {mottakere, push, webhook, epost}}`. Feil: 400 (ugyldig), 401 (feil nøkkel), 403 (sperret
  konto), **429** over 30 varsler i timen eller 200 i døgnet per server.

**Levering per mottaker** (innstillingene i konto-appen):

| Innstilling | Standard | Virkning |
|---|---|---|
| `nivaa` | `info` | Varsler under dette nivået lagres ikke og leveres ikke. |
| `tjenester` | alle på | `{<server-id eller kind>: false}` demper en tjeneste helt (også statusvarslene for den serveren). |
| `push` | på | Web Push til alle enhetene som har slått det på (høyst 10 per konto). Push-tjenesten svarer 404/410: enheten fjernes. |
| `stille` | av | `{fra: "22:00", til: "07:00"}` i tidssonen `tz` (standard Europe/Oslo): ingen push eller webhook, bortsett fra kritiske. Varslet lagres likevel. |
| `epost` | `sammendrag` | Advarsler og kritiske varsler som fortsatt er uleste, samles i én e-post: høyst hver 6. time, kritiske etter en time, og tidligst et kvarter etter det første varselet. `av` slår det av. |
| `webhook` | ingen | `{url, type: "homey"|"json"}`, offentlig https-adresse. `homey`: tittelen legges til som `?tag=` (Homey-flyt med Webhook-utløser). Begge får JSON `{nivå, tittel, tekst, lenke, tjeneste, server, t}`. Tidsgrense 4 sekunder. |

Hver konto har de siste 100 varslene. Konto-appen (innlogget, samme CSRF-vern som resten av `/api/hjem`):

- `GET /api/hjem/konto/varsler` → `{varsler: [{id, nivå, tittel, tekst, lenke, tjeneste, kind, server, serverNavn, t, lest}],
  ulest, innstillinger, abonnementer: [{id, navn, laget, vert}], push: {mulig, offentligNokkel}}`
- `POST /api/hjem/konto/varsler/les` `{ider: […]}` eller `{alle: true}`; `DELETE /api/hjem/konto/varsler[/<id>]`
- `PUT /api/hjem/konto/varsler/innstillinger` (felt som i tabellen; bare de som sendes, endres)
- `POST /api/hjem/konto/varsler/push` `{endpoint, keys: {p256dh, auth}, navn?}` (fra `PushSubscription.toJSON()`) og
  `DELETE /api/hjem/konto/varsler/push` `{id}` eller `{endpoint}`
- `POST /api/hjem/konto/varsler/test` – testvarsel til deg selv (høyst 10 i timen)

**Web Push (VAPID).** Lag nøklene én gang og legg dem inn som hemmeligheter. Uten dem virker alt annet, men push er av:

```bash
npx web-push generate-vapid-keys --json          # publicKey og privateKey (base64url)
npx wrangler secret put VAPID_PUBLIC_KEY          # publicKey (65 byte, base64url)
npx wrangler secret put VAPID_PRIVATE_KEY         # privateKey (32 byte, base64url)
npx wrangler secret put VAPID_SUBJECT             # valgfri: mailto:… eller https://…, standard https://skjold-lab.com
```

Bytter du nøklene, må alle slå på push på nytt. På iPhone og iPad virker push bare når konto-siden er lagt til på
Hjem-skjermen (`public/konto.webmanifest`). E-postsammendraget krever Skjold Post (se under).

### Oppdateringer med ett trykk

Statussiden i konto-appen viser når en server har en ny versjon, med knappen **Oppdater** (og **Rull tilbake** når
serveren kan det). Cloud oppdaterer ingenting selv: den legger en kommando i kø, og serveren henter den i svaret på neste
hjerteslag. Selve oppdateringen (docker pull, git pull, apt …) gjør tjenesten. Referanseklient: `klient/kommandoer.mjs`.

**1. Hjerteslaget** (`PUT /api/cloud/servers/<id>`, Basic) får et valgfritt felt i tillegg til `version`:

```json
{ "name": "Skjold Drive", "version": "1.4.0", "urls": { "remote": "", "local": ["http://192.168.1.20:8484"] },
  "oppdatering": { "siste_versjon": "1.5.0", "kan_oppdatere": true, "kan_rulle_tilbake": true, "forrige_versjon": "1.3.2" } }
```

- `siste_versjon`: nyeste versjon tjenesten vet om (fra GitHub-utgivelsen, registeret e.l.). Tall-deler sammenlignes som tall
  (1.10 er nyere enn 1.9), en ledende `v` ignoreres. `latest_version` på toppnivå godtas også (bare visning).
- `kan_oppdatere: true` viser knappen «Oppdater». Uten det vises bare «ny versjon», og eieren må oppdatere på serveren.
- `kan_rulle_tilbake: true` og `forrige_versjon` viser «Rull tilbake».
- Versjoner: høyst 40 tegn, `[0-9A-Za-z.+_-]`. Ugyldig `oppdatering` gir 400.

**2. Svaret på hjerteslaget** har alltid `kommandoer` (tom liste når ingenting venter):

```json
{ "ok": true, "server_id": "srv_…", "kommandoer": [{ "id": "kmd_…", "type": "oppdater", "versjon": "1.5.0" }] }
```

- `type`: `oppdater` (til `versjon`) eller `rull-tilbake` (til `versjon`, den forrige).
- En kommando sendes i hvert hjerteslag til serveren har svart `startet`, `ok` eller `feil`. **Serveren må huske id-ene den
  har sett, og kjøre hver kommando bare én gang.** Uten svar på en time blir kommandoen «tidsavbrudd».
- Høyst én kommando venter per server. Eieren og administratorer av serveren kan sende (10 i timen per server).

**3. Resultatet:** `POST /api/cloud/servers/<id>/kommando/<kommando-id>` (Basic):

```json
{ "status": "ok", "versjon": "1.5.0", "melding": "Ferdig på 40 sekunder" }
```

- `status`: `startet` (valgfritt, når arbeidet begynner), så `ok` eller `feil`. `melding` høyst 300 tegn.
- `ok` med `versjon` setter versjonen i Cloud med en gang (neste hjerteslag bekrefter den).
- `ok` og `feil` gir et varsel (info eller advarsel) til eieren og til den som trykket. Svar etter at kommandoen er
  ferdig, endrer ingenting. Ukjent id gir 404.
- Starter tjenesten på nytt under oppdateringen, lagrer den id-en først og melder `ok` etter oppstart.

**Konto-appen:** `GET /api/hjem/konto/status` har per server `siste_versjon`, `ny_versjon`, `kan_oppdatere`,
`kan_rulle_tilbake`, `forrige_versjon` og `kommando: {id, type, status, t, ferdig, melding, versjon}|null`
(status `venter`, `sendt`, `startet`, `ok`, `feil` eller `tidsavbrudd`), og `oppsummering.nyVersjon`.
`GET /api/hjem/konto/oppdateringer` gir bare serverne med ny versjon eller en kommando som pågår.
`POST /api/hjem/konto/servere/<id>/kommando` `{type: "oppdater"|"rull-tilbake"}` → `202 {kommando}`; 403 for medlemmer
som ikke er administratorer, 409 når serveren ikke støtter det, allerede er oppdatert eller har en kommando som venter, 429 over grensen.

```js
import { lagKommandoKlient } from "./kommandoer.mjs";   // kopi av skjold/sky/klient/kommandoer.mjs
const k = lagKommandoKlient({ cloud: "https://hjem.skjold-lab.com", serverId, hemmelighet,
  versjon: () => pakke.version,
  oppdatering: async () => ({ siste_versjon: await sisteUtgivelse(), kan_oppdatere: true }),
  utfor: async ({ type, versjon }) => { await oppdaterTil(versjon); return { versjon }; } });
setInterval(() => k.puls({ name: "Skjold Drive", urls }), 60_000);
```

### Google Kalender med ett klikk (Google-megler)

En koblet server (Skjoldlab og Skjold Kalender) kan koble brukerne sine til Google Kalender uten at eieren av serveren
lager sin egen OAuth-klient i Google Cloud. Skjold Cloud har **én** Google-klient og står for innloggingen hos Google.
Klienthemmeligheten og refresh-tokenene forlater aldri Skjold Cloud. Serveren får et håndtak (`gr_…`) per Google-konto og
henter korte tilgangstokens med det. Alle kallene bruker serverens nøkkel (Basic `server_id:server_secret`):

- `POST /api/cloud/servers/<id>/google/start {return_url, scopes:[…], login_hint?, mellomside?}` → `{url, mellomside, expires_in: 600}`.
  Med `mellomside: true` er `url` **mellomsiden på Cloud** (`/google/fortsett?state=…`): den viser tjenesten, eieren (navn og
  skjult e-post, eller «Skjold Lab») og adressen brukeren sendes tilbake til, med «Fortsett til Google» og «Avbryt»
  (`return_url?google_error=access_denied`). Så kan ingen bruke Skjolds Google-klient til å be fremmede om kalenderen uten at
  det står hvem som spør. Eldre servere uten `mellomside` får Google-adressen direkte (og `mellomside_url`), til eieren setter
  `GOOGLE_MELLOMSIDE = "alltid"`. Google-adressen er
  samtykkesiden hos Google (PKCE S256, `access_type=offline`, `prompt=consent`, `include_granted_scopes=true`) med
  omdirigering til `<Cloud>/google/callback`. `return_url` må ligge på en av adressene serveren har meldt (`urls.remote`,
  `urls.local` eller Skjold-adressen), så Cloud kan ikke brukes til å sende noen videre til en annen side. `scopes` må
  være Google Kalender-tilganger (`calendar`, `calendar.events`, `calendar.readonly`, `calendar.events.readonly`), pluss
  eventuelt `openid`, `email` og `profile` (`openid` legges alltid til). Høyst 60 per server i timen.
- `GET /google/callback` (Google sender nettleseren hit): koden byttes, refresh-tokenet krypteres, og nettleseren sendes til
  `return_url` med `google_code=<engangskode>` (gyldig i 5 minutter). Ved avslag eller feil: `google_error=<kode>`
  (`access_denied`, `token_exchange`, `no_refresh_token`, `unavailable` …). Tilstanden kan brukes én gang (10 minutter).
- `POST /api/cloud/servers/<id>/google/claim {code}` → `{refresh_handle, email, sub, scopes}`. Én gang, og bare for serveren
  som startet. Uten serverens nøkkel er en lekket `google_code` verdiløs.
- `POST /api/cloud/servers/<id>/google/token {refresh_handle}` → `{access_token, expires_in, scope, token_type}`. Sier Google
  `invalid_grant` (tilgangen er trukket tilbake i Google-kontoen), glemmes håndtaket og svaret er 400 `invalid_grant`, så
  serveren kan be brukeren koble til på nytt. Høyst 600 per server i timen.
- `DELETE /api/cloud/servers/<id>/google/<gr_id> [{refresh_handle}]` trekker tilbake tokenet hos Google (når hele
  håndtaket følger med) og glemmer det.

Lagring: refresh-tokenet krypteres med AES-GCM. Nøkkelen avledes (HKDF) av Cloud-hemmeligheten (`GOOGLE_TOKEN_KEY`, ellers
`SESSION_SECRET`, ellers registerets egen) **og** den hemmelige delen av håndtaket, som bare serveren har. En kopi av
registeret alene kan derfor ikke åpne tokenene. Kobles samme server på nytt med nøkkel (samme `instance_id`), følger
Google-koblingene med. Kobles serveren fra (`DELETE /api/cloud/servers/<id>`), glemmes de. Aktivitetsloggen får
`cloud_google_koblet`, `cloud_google_fjernet` og `cloud_google_utlopt` (uten e-postadresse og tokens).

Uten Google-klient svarer `start` og `token` 503 med en norsk melding, og serverne bruker sin egen Google-klient som før.

**Hvor klienten ligger:** eieren legger inn Client ID og Client Secret i **Administrasjon › Drift og helse › Google Kalender**
(`PUT /api/valhalla/google-klient {id, secret}`, `DELETE` fjerner, bare tjenesteeieren). Client ID må slutte på
`.apps.googleusercontent.com`. Den lagres i klartekst i registeret (`google:klient`); Client Secret krypteres med
AES-GCM, med en nøkkel avledet (HKDF) av `GOOGLE_TOKEN_KEY`, ellers `SESSION_SECRET`, ellers registerets egen.
Hemmeligheten sendes aldri tilbake: helse viser bare `klar`, `kilde`, `id` og om secret er satt. Aktivitetsloggen får
`admin_google_klient` uten verdiene. Er `GOOGLE_CLIENT_ID` og `GOOGLE_CLIENT_SECRET` satt i Cloudflare, vinner de, og
skjemaet i Administrasjon er låst («Fra Cloudflare»). Klienten huskes i 30 sekunder per isolat.

Én klient dekker alle brukerne. Hver bruker kobler sin egen Google-konto i Skjoldlab eller Kalender med «Koble til Google
Kalender». Mens appen er i «Testing» hos Google, må brukerne legges inn som testbrukere
(<https://console.cloud.google.com/auth/audience>). Publiser appen, så slipper du det.

**Oppsett (én gang, av eieren av Skjold Cloud):**

1. Google Cloud Console → velg eller lag et prosjekt → **API-er og tjenester → Bibliotek** → slå på **Google Calendar API**.
2. **OAuth-samtykkeskjerm**: type «Ekstern», appnavn «Skjold», støtte-e-post, og scopes `openid`, `email`,
   `…/auth/calendar.events` og `…/auth/calendar.readonly`. Publiser appen (ellers utløper tokenene etter 7 dager, og
   bare testbrukere kan logge inn). Kalender-scopene er «sensitive», så Google kan be om verifisering før appen er
   åpen for alle; inntil da ser brukerne en advarsel og kan gå videre.
3. **Legitimasjon → Opprett legitimasjon → OAuth-klient-ID**, type «Nettapplikasjon». Autorisert omdirigerings-URI:
   `https://hjem.skjold-lab.com/google/callback` (adressen til Skjold Cloud + `/google/callback`).
4. Lim inn Client ID og Client Secret i **Administrasjon › Drift og helse › Google Kalender** og trykk «Lagre». Det trengs ingen
   deploy. Vil du heller styre det fra Cloudflare, går det fortsatt:

```bash
npx wrangler secret put GOOGLE_CLIENT_ID       # …apps.googleusercontent.com (vinner over Valhalla)
npx wrangler secret put GOOGLE_CLIENT_SECRET
# valgfri, egen nøkkel for krypteringen av refresh-tokenene og Client Secret (ellers SESSION_SECRET):
npx wrangler secret put GOOGLE_TOKEN_KEY
```

`GOOGLE_TOKEN_KEY` (eller `SESSION_SECRET`) må ikke byttes etterpå: da kan ikke de lagrede tokenene åpnes, og brukerne må
koble til Google på nytt. Client Secret fra Valhalla må da også legges inn på nytt (Valhalla sier fra).

### Google Kalender på Skjold-kontoen (koble én gang, bruk overalt)

Brukeren kobler Google Kalender til **Skjold-kontoen** én gang (`/konto/?side=google`, «Koble til Google Kalender»), og
velger hvilke tjenester (Skjoldlab, Skjold Kalender, senere Skjold Notat …) som får bruke koblingen. Da slipper hver tjeneste
å koble Google på nytt. Samme Google-klient, PKCE og `/google/callback` som megleren over; scopes `openid email
calendar.events calendar.readonly`. Én Google-konto per Skjold-konto («Bytt Google-konto» erstatter den).

**Hvem kan få tilgang:** tjenester (koblede servere) brukeren eier, er medlem av, eller har logget inn på med «Logg inn med
Skjold» (samtykke for serverens OIDC-klient). Tilgangen gis med ett klikk i tjenesten («Bruk Google Kalender fra
Skjold-kontoen», som sender til samtykkesiden) eller med «Gi tilgang» på kontosiden. «Fjern tilgang» stopper den med en gang.

**Av seg selv:** bare tjenester brukeren selv **eier**, får tilgang automatisk første gang de ber om token
(`konto-token`), uten samtykkesiden. Tilgangen lagres med `auto: true` og står i aktivitetsloggen. Tjenester andre eier
(også dem du har logget inn på med «Logg inn med Skjold», og dem du er medlem av) må alltid få et ja på samtykkesiden:
innloggingen gir navn og e-post, ikke kalenderen. Eldre versjoner ga tilgang av seg selv også etter innlogging; slike
tilganger (`auto: true` på en tjeneste kontoen ikke eier) gjelder ikke lenger, og tjenesten får `consent_required`.
Har brukeren trykket «Fjern tilgang» for en tjeneste, huskes det (`avslatt`), og tjenesten får ikke tilgang av seg selv
igjen før brukeren gir den selv (kontosiden eller samtykkesiden).

- Kontosiden (innlogget): `GET /api/hjem/konto/google` → `{klar, koblet:{email, scopes, laget, sist}|null, tjenester, forslag}`,
  `POST …/google/start {neste?}` → `{url}`, `DELETE …/google` (trekker tilbake hos Google), `POST …/google/tjenester {server}`,
  `DELETE …/google/tjenester/<srv_id>`.
- Samtykkesiden: `GET /google/konto?server=<srv_id>&retur=<url>` (innlogget, totrinn som ellers). Uten kobling viser den
  «Koble til Google Kalender» først og kommer tilbake til seg selv. Svaret går til `retur?google_konto=ok|avvist`; `retur` må
  ligge på en adresse serveren har meldt (samme regel som `return_url` over).
- Tjenesten: `POST /api/cloud/servers/<id>/google/konto-token {sub, return_url?}` med serverens Basic-nøkkel →
  `{access_token, expires_in, scope, token_type, email}`. `sub` er Skjold-kontoens OIDC-`sub` (den tjenesten fikk ved «Logg inn
  med Skjold»). Uten kobling, eller uten tilgang som ikke kan gis av seg selv: 403 `consent_required` med `{connected, url}` (samtykkesiden, med `return_url`
  som `retur`). Trukket tilbake hos Google: 400 `invalid_grant`, og koblingen glemmes. Refresh-tokenet forlater aldri
  Skjold Cloud. Rate limit som `token` (600 i timen per server).

Lagring: `ga:<sub>` i registeret med Google-e-posten, tjenestene og refresh-tokenet kryptert med AES-GCM. Nøkkelen avledes
(HKDF) av Cloud-hemmeligheten og kontoens `sub`; e-posten og Google-kontoen er tilleggsdata. Tilgangene følger med når en
server kobles på nytt, og forsvinner når serveren kobles fra. Slettes Skjold-kontoen, trekkes koblingen tilbake.
Google trekker tilbake hele tilgangen for klienten og Google-kontoen, så «Koble fra» (og `DELETE` i megleren) trekker ikke
tilbake hos Google når samme Google-konto fortsatt er koblet et annet sted; da glemmes tokenet bare. Aktivitetsloggen får
`google_konto_koblet`, `google_konto_fjernet`, `google_konto_tilgang`, `google_konto_tilgang_fjernet`, `google_konto_brukt`
og `google_konto_utlopt` (uten tokens).

### Automatisk fjerntilgang (bare administratorer)

Er eieren av kontoen tjenesteeier eller Valhalla-administrator, viser `/koble` for Skjold-tjenestene valget **Slå på
fjerntilgang** (på som standard) med navnet `<prefiks>-<navn>.<sone>`. Prefikset følger tjenesten (`kind`):
`media-` (skjold-media), `skriv-` (skjold-skriv), `notat-`, `bilder-`, `musikk-`, `stack-`, `drive-`, `backup-`, `kontor-`, `lab-`,
`kalender-`, `glimt-`, `torden-` og `huske-` (`TUNNEL_PREFIKS`). En ny Skjold-tjeneste som ikke står i lista ennå
(`skjold-<ord>`), får `<ord>-` som prefiks og «Skjold <Ord>» som navn, så lenge ordet ikke er reservert. Navnet er unikt per prefiks,
så `media-hytta` og `skriv-hytta` kan begge finnes. Serveren sender `port` i `pair/start` (porten tunnelen skal nå inne i
containeren, f.eks. 8080 for Skriv) (forslag fra servernavnet, 3–30 tegn a–z, 0–9 og
bindestrek, unikt, reserverte navn avvises). Ved godkjenning lager Skjold Cloud i Cloudflare-kontoen:

1. en tunnel `skjold-media-<server_id>` (`config_src: cloudflare`) med ingress `media-<navn>.<sone>` →
   `http://127.0.0.1:<port>` (`port` fra start, standard 7979),
2. en proxied CNAME `media-<navn>` → `<tunnel_id>.cfargotunnel.com`,
3. tunnel-tokenet, som serveren får i poll-svaret: `remote: {enabled, hostname, url, path, tunnel_id, tunnel_token}`.

Adressen blir `urls.remote` i Skjold Cloud og legges til innloggingsappens redirect-URI-er. Serveren kjører
`cloudflared` med tokenet. `PUT /api/cloud/servers/<id>/remote {enabled, name?}` (Basic) slår av og på eller bytter navn
og svarer med remote-objektet; `DELETE /api/cloud/servers/<id>` sletter også tunnelen og DNS-posten. Feiler
Cloudflare, kobles serveren likevel, uten tunnel (`remote.error`).

**Adressen kommer med hjerteslaget.** Mangler serveren tunnel (koblet før Skjold Cloud kjente tjenesten, eller
tunnelen feilet), kan den sende `remote: {name?}` i hjerteslaget (`PUT /api/cloud/servers/<id>`). Er eieren administrator,
lager Skjold Cloud tunnelen da (samme navnevalg som ved automatisk kobling) og svarer med `remote` (med `tunnel_token`)
ved siden av `ok` og `kommandoer`. Høyst ett forsøk i timen per server. Servere som ikke sender `remote`, får ingen tunnel.

**Sti i tunneladressen.** Noen tjenester ligger under en sti hos serveren, f.eks. Skjold Kalender på `/kalender/` hos
Skjoldlab. Serveren oppgir den med `remote.path` ved kobling. Valget og hvorfor:

- Ingress i Cloudflare Tunnel kan matche på sti, men ikke skrive den om. Tunnelen sender derfor alt for
  `kalender-<navn>.<sone>` til roten av serveren (`http://127.0.0.1:<port>`), som før.
- Cloud lagrer stien og lager adressen med den: `remote.url` = `https://kalender-<navn>.<sone>/kalender/`, og `path` står i
  svaret. Flisen i Skjold Cloud, `urls.remote` og redirect-URI-en til innloggingsappen bruker den adressen, så de åpner
  riktig side uansett hva serveren gjør med roten.
- Serveren sender selv `/` videre til stien når `Host` er tunnelvertsnavnet for den tjenesten (`remote.hostname`).
  Det er bare en omdirigering til en side brukeren uansett kan åpne, så det gjør ikke noe at `Host` kan settes av klienten.
  Cloud sender ingen egen header: ingress kan ikke legge til headere, og en header ville uansett vært lett å forfalske
  for den som når serveren direkte.

Stien settes ved kobling. Et nytt navn (`PUT …/remote {name}`) beholder den.

**Oppsett:** lag et API-token i Cloudflare (My Profile → API Tokens → Create Token → Custom) med
**Account › Cloudflare Tunnel › Edit** og **Zone › DNS › Edit** for sonen, og legg det inn som hemmelighet:
`npx wrangler secret put CF_API_TOKEN` (eller Workers & Pages → skjold-hjem → Settings → Variables and Secrets).
Sett også `CF_ACCOUNT_ID` (kontoens ID) og eventuelt `MEDIA_TUNNEL_ZONE` (standard `skjold-lab.com`; bytt til et eget
domene for medietunnelene om ønskelig). Uten `CF_API_TOKEN` og `CF_ACCOUNT_ID` vises ikke valget.
`media-*`-adressene skal ikke ligge bak Access. Merk at mye video gjennom Cloudflares proxy på gratisplanen er en
gråsone i vilkårene.

### App-lenker (universal links og App Links for `*.skjold-lab.com`)

QR-koden for innlogging (`/l/<kode>`) og invitasjoner (`/join/<kode>`) på Cloud-adressene (f.eks. `lab-hjemme.skjold-lab.com`)
skal åpne Skjoldlab-appen direkte. Appene bruker jokertegn: `applinks:*.skjold-lab.com` på iPhone og et `autoVerify`-filter
for `*.skjold-lab.com` på Android. Med jokertegn henter **begge** filene fra **rotdomenet**:

- iOS (Apples CDN): `https://skjold-lab.com/.well-known/apple-app-site-association`. Jokertegnet dekker undervertene, men
  filen hentes ikke fra hver av dem.
- Android: `https://skjold-lab.com/.well-known/assetlinks.json` (står i Androids dokumentasjon for jokertegn).

Rotdomenet er nettsiden (Pages-prosjektet `skjold`). Workeren har derfor to egne ruter i `wrangler.toml` for akkurat disse
to stiene på `skjold-lab.com` (en Worker-rute går foran Pages), og svarer på de samme stiene på hjem-verten. Ingen rute på
`*.skjold-lab.com`: tunnelvertene går rett til eierens servere, og en slik rute ville overstyrt det de selv svarer i
`/.well-known/` (Skjoldlab har f.eks. også `/app-auth` og egne verdier der). Med jokertegn trengs den ikke.

**Verdiene** legges inn i **Administrasjon › Drift og helse › App-lenker** (`PUT /api/valhalla/app-lenker`, `DELETE` tilbakestiller,
bare tjenesteeieren). De er ikke hemmelige (filene er offentlige), men bestemmer hvilke apper som får åpne lenkene, og
lagres i registeret (`app:lenker`), ikke i Cloudflare:

| Felt | Standard | Brukes til |
|---|---|---|
| `teamId` | – | Apple Team ID (10 tegn A–Z/0–9). Uten den svarer AASA 404 |
| `iosApper` | `no.kristo.finanshub` | `applinks` for `/l/*` og `/join/*` (bare de stiene) |
| `iosPassord` | `no.kristo.finanshub`, `no.kristo.kalender`, `no.kristo.kalender.mac` | `webcredentials` (delt passordutfylling) |
| `androidPakker` | `no.kristo.finanshub` | pakkene i `assetlinks.json` |
| `androidSha256` | – | SHA-256 for signeringssertifikatet, `AA:BB:…` (64 hex uten kolon godtas). Uten den er `assetlinks.json` `[]` |

Høyst ti av hver. Aktivitetsloggen får `admin_app_lenker`. Verdiene huskes i 30 sekunder per isolat, og filene caches i
fem minutter.

**For koblede servere:** `GET /api/cloud/servers/<id>/app-lenker` (Basic `server_id:server_secret`) gir
`{apple_team_id, ios_apps, ios_webcredentials, android_packages, android_sha256_cert_fingerprints, paths}`. Skjoldlab
bruker det for sine egne `/.well-known/`-filer på tunnelverten når `APPLE_TEAM_ID`/`ANDROID_CERT_SHA256` ikke står i env.

**Det Cloud ikke kan gjøre:** Associated Domains må slås på for app-ID-en i Apple Developer, og appen må bygges med
`applinks:*.skjold-lab.com` (i Skjoldlab: `IOS_ASSOCIATED_DOMAINS` i TestFlight).

## Skjold Nettleser (synk av bokmerker, faner og historikk)

Kontrakten ligger i `nettleser/docs/KONTRAKT.md` i `skjold`-repoet. Alt krypteres i nettleseren. Cloud lagrer bare
krypterte blokker og kan ikke lese dem.

Kobling med kode, uten hemmelighet i appen:

1. `POST /api/nettleser/koble/start {navn}` → `{kode: "ABCD-EFGH", hemmelig, utloper, url}`. Koden varer i 10 minutter.
   Høyst 30 per time per IP.
2. Brukeren åpner `/nettleser/koble?kode=…`, logger inn og trykker «Koble til» (eller «Avbryt»). Siden kaller
   `POST /api/hjem/nettleser/godkjenn {kode, avvis?}` med økten (CSRF, totrinn og sperring som resten av `/api/hjem`).
3. `POST /api/nettleser/koble/token {kode, hemmelig}` → 202 `{venter: true}`, én gang 200 `{token: "skn_…", epost,
   enhet}`, ellers 410 (avvist, utløpt eller ukjent). Feil kode eller hemmelighet telles i vernet.

Med `Authorization: Bearer skn_…` (CORS `*`, ingen cookies):

- `GET /api/nettleser/meg` → `{epost, enhet, navn, enheter: [{id, navn, sist}]}`
- `GET /api/nettleser/tjenester` – serverne på kontoen med adresser (til Skjold-tjenestene i ny fane).
- `GET /api/nettleser/data[?bare=meta]` → `{blokker: {<navn>: {data, t, enhet}}}`
- `PUT /api/nettleser/data/<navn> {data, forrige?}` → `{ok, t}`, eller 409 `{t}` når `forrige` er eldre enn det
  som er lagret. Navn: `bokmerker`, `historikk` eller `faner-<enhet>` (bare enhetens egen). `data` høyst 400 000 tegn.
- `DELETE /api/nettleser/token` kobler fra denne enheten. Fanene dens slettes.

Kontosiden: `GET /api/hjem/nettleser/enheter` og `DELETE /api/hjem/nettleser/enheter/<id>`.

Lagring: tokenet lagres bare som SHA-256, i registeret (hash → konto og enhet) og hos enheten i kontoens Durable
Object. Blokkene ligger i kontoens Durable Object, delt i biter på høyst 32 000 tegn (under 100 kB). Høyst 50
nettlesere per konto.

**Access:** `api/nettleser/` må slippe forbi Access (som `api/cloud/`). `/nettleser/koble` kan ligge bak Access.

## Skjold Post: e-post via Proton

Skjold Cloud sender e-post fra `skjold-lab.com` gjennom Proton Mail med eget domene. Workeren snakker SMTP direkte med
Proton (`connect()` fra `cloudflare:sockets`, port 587 med STARTTLS – port 25 er stengt i Workers). Koden ligger i
`src/post.js` (SMTP-klient, MIME og maler) og nederst i `src/index.js` (rutene).

Hva som sendes:

| E-post | Når | Til |
|---|---|---|
| «Du har fått tilgang til …» | En server (Drive nå; Notat, Skriv og Bilder senere) deler med en e-postadresse | Mottakeren, også uten Skjold-konto |
| «Ny innlogging på kontoen» | En ny nettleser eller telefon logger inn (ikke den aller første gangen) | Kontoens e-post. Kan slås av under Sikkerhet |
| Sikkerhetsvarsel (f.eks. «Ny passkey på Skjold-kontoen») | Passkey lagt til eller fjernet, passord eller brukernavn endret, passord fjernet, kodeapp slått på eller av, nye reservekoder, en administrator slo av totrinn, ny server koblet til | Kontoens e-post (høyst 20 i timen), og alltid et varsel under Varsler i kontoen. Kan ikke slås av |
| Brev fra «Send e-post» | Tjenesteeieren sender fra `/konto/?side=post` | Hvem som helst (høyst 10 per e-post) |
| «Tilbakestill passordet» og «Passordet ditt er endret» | En bruker på en koblet server (Drive og Bilder nå) trykker «Glemt passordet?», eller administratoren sender lenken | Brukerens e-post på serveren |
| «Kode for innlogging», «Bekreft e-postadressen» | Malene finnes, men brukes ikke ennå: innloggingen er Cloudflare Access, og Access sender kodene selv. Skjold-kontoen har ikke passord | – |

Alt er valgfritt: **uten `SMTP_TOKEN` virker alt som før**, og e-postene hoppes over (det står i loggen).
Innhold og token logges aldri; loggen har mal, maskert mottaker (`k***@eksempel.no`) og om det gikk.

### 1. Proton: domene, adresse og SMTP-token

SMTP-innsending med token finnes for Proton-planer med eget domene (Proton for Business, Visionary og Family, ifølge
Protons hjelpesider; sjekk at «SMTP-tokens» står i innstillingene for planen din).

1. Proton Mail → Innstillinger → **Domenenavn** → *Legg til domene* → `skjold-lab.com`. Proton viser DNS-postene under (steg 2).
2. Når domenet er bekreftet: **Adresser** → lag `ikke-svar@skjold-lab.com` (avsender for automatiske e-poster). Lag gjerne
   `hei@skjold-lab.com` også, for «Send e-post».
3. Innstillinger → **IMAP/SMTP** → **SMTP-tokens** → *Generer token*. Velg `ikke-svar@skjold-lab.com`, gi tokenet et navn
   («Skjold Cloud»), og kopier tokenet. Det vises bare én gang. Ett token gjelder én adresse; lag ett per adresse.
   Innloggingspassordet til Proton virker **ikke** her.

Serveren er `smtp.protonmail.ch`, port 587, STARTTLS, brukernavn = adressen, passord = tokenet.

### 2. DNS i Cloudflare (sonen skjold-lab.com)

Legg inn postene Proton viser (verdiene i `<>` kommer fra Proton):

| Type | Navn | Innhold | Merk |
|---|---|---|---|
| TXT | `@` | `protonmail-verification=<kode>` | Bekrefter at domenet er ditt |
| MX | `@` | `mail.protonmail.ch` (prioritet 10) og `mailsec.protonmail.ch` (prioritet 20) | For å ta imot svar |
| TXT | `@` | `v=spf1 include:_spf.protonmail.ch ~all` | SPF. Bare én SPF-post: slå sammen hvis det finnes en |
| CNAME | `protonmail._domainkey` | `<verdien fra Proton>` | DKIM. **DNS only** (grå sky), ikke proxy |
| CNAME | `protonmail2._domainkey` | `<verdien fra Proton>` | DKIM, DNS only |
| CNAME | `protonmail3._domainkey` | `<verdien fra Proton>` | DKIM, DNS only |
| TXT | `_dmarc` | `v=DMARC1; p=quarantine` | DMARC. Start gjerne med `p=none` en uke og se at alt går gjennom |

Er Cloudflare Email Routing slått på for domenet, må det slås av (det eier MX-postene). Vent til Proton viser grønt
for alle postene før du sender.

#### Skjold-logoen som profilbilde i innboksen (BIMI)

E-postprogrammer som støtter BIMI viser Skjold-logoen ved siden av e-posten fra skjold-lab.com, i stedet for en
bokstav. Logoen ligger i riktig format (SVG Tiny PS, firkantet med bakgrunn) på
`https://hjem.skjold-lab.com/bimi/skjold.svg` (fila er `skjold/app/public/bimi/skjold.svg`).

1. DMARC må være `p=quarantine` eller `p=reject` (ikke `p=none`), for alle e-postene. Posten over er riktig.
2. Legg inn BIMI-posten:

| Type | Navn | Innhold |
|---|---|---|
| TXT | `default._bimi` | `v=BIMI1; l=https://hjem.skjold-lab.com/bimi/skjold.svg;` |

Hvor logoen vises:
- **Yahoo, AOL og flere mindre** viser den med bare postene over (når domenet har god sendehistorikk).
- **Gmail og Apple Mail** viser den bare med et betalt merkesertifikat (VMC eller CMC fra DigiCert eller Entrust, et par
  tusen kroner i året eller mer). Med sertifikatet legges `a=https://…/sertifikat.pem` til i posten.
- **Gravatar** (gratis): lag en konto på gravatar.com med `ikke-svar@skjold-lab.com` og last opp
  `skjold/app/public/icons/icon-512.png`. Noen e-postprogrammer bruker Gravatar for avsenderbilder.

Sjekk oppsettet på bimigroup.org («BIMI Inspector») etter at DNS-endringen er ute.

### 3. Hemmelighetene i Workeren

Tokenet skrives inn av deg, aldri i koden eller i GitHub:

```sh
cd skjold/sky
npx wrangler secret put SMTP_BRUKER     # ikke-svar@skjold-lab.com
npx wrangler secret put SMTP_TOKEN      # tokenet fra Proton
# valgfritt, flere avsendere for «Send e-post» (ett token per adresse):
npx wrangler secret put SMTP_TOKENS     # {"hei@skjold-lab.com":"<token>"}
```

Eller i dashbordet: Workers & Pages → skjold-hjem → Settings → Variables and Secrets → *Add* → type **Secret**.
Hemmeligheter beholdes ved deploy, også når arbeidsflyten `Sky` (`.github/workflows/sky.yml`) legger ut Workeren, så de
trenger **ikke** være GitHub Secrets. Arbeidsflyten bruker bare `CLOUDFLARE_API_TOKEN` og `CLOUDFLARE_ACCOUNT_ID`.

Ikke-hemmelige innstillinger står i `wrangler.toml` under `[vars]`: `SMTP_VERT` (`smtp.protonmail.ch`), `SMTP_PORT` (`587`)
og `POST_NAVN` (avsendernavnet, `Skjold`).

Prøv: logg inn på `/konto/?side=post` som tjenesteeier (OWNER_EMAILS) og send en e-post til deg selv. Under «Malene» ser
du alle malene med eksempeltekst.

### API for servere: `POST /api/cloud/epost/del`

Basic-autentisering med serverens Cloud-nøkkel (`server_id:server_secret`, samme som `/api/cloud/servers/…`).

```json
{ "til": "ola@eksempel.no", "fra_navn": "Kari Nordmann", "tittel": "Ferieplaner 2027",
  "lenke": "https://drive.eksempel.no/s/abc123", "melding": "Her er planene.", "har_passord": false, "utloper": 1798761600000 }
```

Svar: `{"sendt": true}`, eller `{"sendt": false, "grunn": "ikke_satt_opp" | "avmeldt" | "avvist"}` (200),
`429` ved for mange, `502` med `"grunn": "midlertidig_feil"` når Proton ikke svarte etter to forsøk.

- Skyen bygger e-posten selv fra delingsmalen. Serveren bestemmer bare navn, tittel, lenke og en kort melding (høyst 500
  tegn, vist som tekst). Tjenestenavnet kommer fra serverens type (`skjold-drive` → «Skjold Drive»).
- `lenke` må peke på en adresse serveren har meldt inn (`urls.remote`, `urls.local` eller fjerntilgangen).
- Grenser: 30 per server per time og 5 per mottaker per time (fra alle servere til sammen).
- Hver e-post har `List-Unsubscribe` (også ett-klikk, RFC 8058). Den som melder seg av, får ikke flere delings-e-poster
  (bare SHA-256 av adressen lagres).
- Sendingen prøves én gang til ved midlertidige feil (nett, 4xx). Det er ingen kø: serveren får vite om det gikk, og
  viser lenken så brukeren kan sende den selv.

Spesifikasjon for Notat, Skriv og Bilder (gjøres senere, samme mønster som Drive i `drive/server/src/epost.ts`): når
brukeren deler med en e-postadresse, lag (eller gjenbruk) en offentlig lenke med samme rettigheter og kall
`/api/cloud/epost/del` med `tittel` = dokumentets, albumets eller notatets navn. Er mottakeren en bruker på serveren, del
med brukeren og send lenken til objektet i web-appen. Vis lenken til brukeren når `sendt` er `false`.

### API for servere: `POST /api/cloud/epost/tilbakestill`

«Glemt passordet?» for brukerne på en koblet server (tjenestenes egne passord; Skjold-kontoen har ingen). Samme
Basic-autentisering som `/epost/del`.

```json
{ "til": "kari@eksempel.no", "navn": "Kari", "lenke": "https://drive.eksempel.no/tilbakestill?t=…", "utloper_min": 30 }
{ "til": "kari@eksempel.no", "navn": "Kari", "hva": "endret", "lenke": "https://drive.eksempel.no/" }
```

- `hva` er `"tilbakestill"` (standard: malen «Tilbakestill passordet» med knappen «Lag nytt passord») eller `"endret"`
  (kvitteringen «Passordet ditt er endret»; `lenke` til innloggingen er valgfri).
- Tjenestenavnet kommer fra serverens type, og serverens navn står i teksten. Avsender er standardadressen
  (`SMTP_BRUKER`, `ikke-svar@`/`noreply@skjold-lab.com`) med navnet på tjenesten.
- `lenke` må peke på en adresse serveren har meldt inn. `utloper_min` (5–1440, ellers 30) står bare i teksten; serveren
  eier tokenet og utløpet.
- Grenser: 5 per mottaker og 30 per server i timen (begge slagene til sammen, egne tellere fra delingene).
- Ingen avmelding: e-posten er en sikkerhets-e-post brukeren selv ba om.
- Svar som `/epost/del`: `{"sendt": true}` eller `{"sendt": false, "grunn": "ikke_satt_opp" | "avvist" | …}`, `429` og `502`.
- Serveren lager tokenet (32 tilfeldige byte, bare sha256 lagret, 30 minutter, én gang). Se `docs/SKJOLD_POST.md` i
  skjold-repoet for hele flyten på serveren.

### API for servere: `POST /api/cloud/epost/kalender`

Kalenderinvitasjoner fra Skjoldlab og Skjold Kalender (servertypene `skjold-lab` og `skjold-kalender`; andre får `403`).
Samme Basic-autentisering som `/epost/del`.

```json
{ "type": "invitasjon", "til": ["ola@eksempel.no"], "fra_navn": "Kari Nordmann", "svar_til": "kari@eksempel.no",
  "hendelse": { "tittel": "Julebord", "naar": "torsdag 17. desember 2026 kl. 18.00–22.00", "dato": "2026-12-17",
    "sted": "Storgata 1, Oslo", "beskrivelse": "…", "arrangor": "Kari Nordmann", "gjester": [{ "navn": "Ola", "status": "accepted" }] },
  "melding": "Velkommen!", "ics": "BEGIN:VCALENDAR\r\n…METHOD:REQUEST…\r\nEND:VCALENDAR\r\n",
  "lenker": { "ja": "https://lab.eksempel.no/kalender/svar/…?s=ja", "kanskje": "…", "nei": "…",
    "legg_til": "https://lab.eksempel.no/kalender/svar/…/invite.ics", "apne": "https://lab.eksempel.no/kalender/" } }
```

- `type`: `invitasjon` og `endring` (krever `ics` med `METHOD:REQUEST`), `avlysning` (`METHOD:CANCEL`) og `paminnelse`
  (vanlig e-post uten `ics`, f.eks. «om 1 time»: `hendelse.om`).
- Serveren lager iCalendar-fila (UID, SEQUENCE, gjester, gjentakelse, varsel). Skyen sjekker at den er én enkel VCALENDAR
  med riktig `METHOD` og minst én VEVENT, uten kontrolltegn, høyst 64 KiB.
- Skyen bygger HTML og tekst fra kalendermalen (Skjold-stil, tabeller og innebygd CSS, ingen bilder eller sporing). Med
  `ics` blir e-posten `multipart/mixed` med `multipart/alternative` (tekst, HTML og `text/calendar; method=…`) og
  `invite.ics` som vedlegg. Da viser Gmail, Outlook og Apple Mail «Ja / Kanskje / Nei».
- Alle lenker må peke på en adresse serveren har meldt inn. `svar_til` blir `Reply-To` (arrangørens adresse).
- Grenser: 10 mottakere per melding, 60 mottakere per server i timen og 300 i døgnet, 10 per mottaker i timen.
- Ingen avmelding (en personlig invitasjon), og ingen kø i skyen: serveren har sin egen utboks med nye forsøk.
- Svar som `/epost/del`: `{"sendt": true}` eller `{"sendt": false, "grunn": "ikke_satt_opp" | "avvist" | …}`, `429` og `502`.

### Lese e-post (innboksen)

Proton slipper ikke andre enn egne apper og **Proton Mail Bridge** til innboksen (IMAP). Bridge kjører på en Mac eller PC
og dekrypterer lokalt, så en innboks i Skjold Cloud er ikke mulig uten å flytte nøklene ut av Proton. Valgene:

- **Proton-appen eller mail.proton.me** (anbefalt): svar på e-post til `hei@skjold-lab.com` der.
- **Proton Mail Bridge på en Mac** som alltid står på: da kan Apple Mail, Thunderbird eller en egen Skjold-tjeneste på
  hjemmenettet lese innboksen over IMAP (`127.0.0.1:1143`). Det kan bli en «Skjold Post»-innboks i en senere runde.

## Oppsett i Cloudflare (én gang)

**Bytte fra det gamle domenet.** Skyen lå før på `skjold-styring.smarthjemexperten.no`. Enheter og apper med eldre
programvare bruker fortsatt den adressen, så la den stå til alt er oppdatert. Legg `hjem.skjold-lab.com` til som et
ekstra domene på Workeren, og som et ekstra domene i de **samme** to Access-applikasjonene (ikke lag nye). Da er
AUD-taggen den samme, og `ACCESS_AUD` trenger ikke endres.

1. **Adresse**: `hjem.skjold-lab.com` står som `routes` i `wrangler.toml` og lages automatisk ved utlegging.
2. **Cloudflare Access** (Zero Trust → Access → Applications → *Add an application* → *Self-hosted*):
   - Applikasjon «Skjold-hjem»: domene `hjem.skjold-lab.com`, sti tom (hele nettstedet), policy
     *Allow* for e-postene/gruppa som skal ha tilgang (f.eks. «Emails ending in» eller en liste). Innlogging med
     engangskode på e-post eller Google.
   - Applikasjon «Skjold-hjem enheter»: samme domene, sti `enhet/` (dekker `/enhet/*`), policy med handling **Bypass**
     for *Everyone*. Enhetene autentiseres med egen nøkkel, ikke Access.
   - Kopier **Application Audience (AUD) Tag** fra «Skjold-hjem» (Overview-fanen).
3. **Variabler** (Workers & Pages → `skjold-hjem` → Settings → Variables and Secrets, eller `npx wrangler secret put`):
   - `ACCESS_TEAM_DOMAIN` = teamnavnet ditt (`<team>` eller `<team>.cloudflareaccess.com`, står under Zero Trust → Settings)
   - `ACCESS_AUD` = AUD-taggen fra punkt 2
   - `OWNER_EMAILS` = e-posten(e) til tjenesteeieren av Skjold Lab Valhalla (`npx wrangler secret put OWNER_EMAILS`)
   Workeren stoler bare på innloggingen når begge er satt: JWT-en i `Cf-Access-Jwt-Assertion` (eller cookien
   `CF_Authorization`) verifiseres mot `https://<team>.cloudflareaccess.com/cdn-cgi/access/certs`. Uten dem svarer
   `/api/hjem/*` 401. `keep_vars = true` gjør at deploy ikke nullstiller dem.

## Lokalt og tester

```sh
npm ci
npm test                                   # node:test + Miniflare (workerd): steder, kobling, WS, relé, failover, SSE, Access
npx wrangler dev --var DEV_INSECURE:1      # http://localhost:8787, bruker settes med headeren X-Skjold-User
```

`DEV_INSECURE=1` godtar `X-Skjold-User` uten Access – **aldri** i produksjon. Enhetsmodulen (`pi/ki_amp_daemon.py`)
testes mot den ekte Workeren med `python3 -m unittest discover -s pi/tests` (starter `test/server.mjs`).

Eksempel lokalt:

```sh
U='-H X-Skjold-User:meg@example.no'
curl -s $U -XPOST localhost:8787/api/hjem/steder -d '{"navn":"Hytta"}'          # → {"id":"st_…"}
curl -s $U -XPOST localhost:8787/api/hjem/steder/st_…/kobling                   # → {"kode":"K7Q2XM", …}
# på enheten:  curl -XPOST localhost:8765/api/sky -d '{"kode":"K7Q2XM","url":"http://<pc>:8787"}'
curl -s $U localhost:8787/api/hjem/steder/st_…/enheter/<id>/api/status
```

## Begrensninger

- Én WebSocket-melding er maks 1 MiB hos Cloudflare: relé-svar over ca. 700 kB avvises av enheten (413).
- Gratisplanen: 100 000 forespørsler/dag og begrenset Durable Object-tid; WebSocket Hibernation og automatisk
  `ping`→`pong`-svar gjør at stedet sover mellom forespørslene. Hver 30. s vekkes stedet av en alarm (sjekker at
  enhetene lever, > 45 s uten livstegn ⇒ frakoblet) så lenge noen enhet er tilkoblet.

### Enhetsoppsett i Skjold Musikk

Det valgfrie OIDC-tilgangsområdet `skjold.oppsett` krever eget samtykke. En innlogget bruker ber Musikk om hjem eller en kortvarig koblingskode via `POST /api/me/skjold/enhetsoppsett`. Musikk henter identitet og økt fra innloggingen og bruker serverautentisering mot `POST /api/cloud/servers/<id>/enhetsoppsett`. Cloud kontrollerer medlemskap, aktiv økt, samtykke og valgt hjem ved hvert kall. Barneprofiler får ikke denne tilgangen.

Uten `sted` returneres tilgjengelige hjem. Med `sted` returneres en vanlig koblingskode som appen sender til enhetens lokale `/api/sky` med `auto: true`. Ved manglende samtykke, eldre versjoner eller avslag kan brukeren fortsette lokalt eller skrive inn kode selv.

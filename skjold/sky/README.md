# Skjold-hjem – sky-relé (Cloudflare Worker)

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

## Deling av hjem og Skjold Lab Valhalla

- **Deling:** eieren av et hjem inviterer andre med e-postadressen (`POST /api/hjem/steder/{id}/medlemmer {epost}`).
  Den inviterte ser hjemmet neste gang hen logger inn via Access. Eieren fjerner medlemmer
  (`DELETE …/medlemmer/{epost}`), et medlem kan forlate hjemmet selv, og eierskapet kan overføres (`POST …/eier`).
  I appen: Innstillinger → Skjold-hjem → hjemmet → **Delt med**.
- **Valhalla** er Administrasjon i Skjold Cloud (`/konto/?side=admin`, koden i `skjold/app/src/konto/admin/`). Den er
  styringen av hele tjenesten: oversikt, brukere, hjem, enheter, tjenester og servere, sikkerhet, hendelseslogg,
  vedlikehold og roller. `/admin` og den gamle `/valhalla/` sender videre dit. API: `/api/valhalla/*`.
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
  - `GET /api/valhalla/servere` (de selvhostede tjenestene som er koblet til Skjold Cloud: navn, type, versjon, eier, siste
    kontakt, status `oppe`/`stille` etter 10 minutter, disk og siste backup fra hjerteslaget; aldri hemmeligheter eller lokale adresser)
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
- **Økter:** hver nettleser/telefon får cookien `skjold_okt` (`sid.utløp.HMAC`, HttpOnly, Secure) som fornyes så lenge enheten brukes – den går ikke ut av seg selv, så totrinn kreves bare ved ny innlogging. Øktene
  ligger i Konto-DO-en (navn som «Chrome på Mac», sted, sist aktiv, bekreftet/metode, høyst 30).
  `GET /api/hjem/konto/okter`, `DELETE …/okter/<sid>` (logg ut én enhet), `POST …/logg-ut-overalt`.
- **Totrinnsbekreftelse** er på når kontoen har en kodeapp eller minst én passkey/sikkerhetsnøkkel. Da må nye økter
  bekreftes, ellers svarer `/api/hjem` og `/api/valhalla` 401 `{"error":"2fa"}`. Tre måter:
  - **Kode (TOTP):** `…/2fa/start` → nøkkel og `otpauth://` (QR), `…/2fa/aktiver {kode}` → 10 reservekoder (SHA-256),
    `…/2fa/bekreft {kode}`. `…/2fa/av` og `…/2fa/nye-koder` krever en kode. 8 feil låser i 15 minutter.
  - **Passkey / sikkerhetsnøkkel (WebAuthn):** `…/passkey/start {type: passkey|nokkel}` → `…/passkey/registrer`
    (attestasjon `none`, ES256 og RS256), `…/passkey/login-start` → `…/passkey/login` (signatur og teller sjekkes),
    `DELETE …/passkey/<id>`. rpId er vertsnavnet (hjem.skjold-lab.com).
  - **Godkjenn fra en innlogget enhet:** den nye økten kaller `…/godkjenn/start` og viser et tall; bekreftede enheter
    (appen, konto-siden) ser `GET …/godkjenn/ventende` med tre tall og svarer `POST …/godkjenn/<rid> {svar}`.
    Feil tall eller «avvis» avviser. Forespørselen varer 3 minutter.
- **Profilbilde:** `PATCH /api/hjem/konto {bilde}` (JPEG/PNG/WebP-data-URL, maks ca. 60 kB). Konto-siden lar deg
  velge utsnitt med en sirkel (dra og zoom) og lagrer 256 px JPEG. Vises også i Valhalla.
- **Vedlikehold:** `POST /api/valhalla/vedlikehold {aktiv, melding, til}` (eiere og admins). Mens det er på, svarer
  `/api/hjem` 503 `{"error":"vedlikehold", vedlikehold}` for vanlige brukere (unntatt `/api/hjem/meg`), og offentlig
  `GET /api/vedlikehold` (CORS `*`) gir status. Appen, web-UI-et og konto-siden viser en nedtelling og sier at Skjold
  fortsatt virker lokalt. Enhetenes WebSocket-kobling påvirkes ikke.
- Økt-nøkkelen er `SESSION_SECRET` hvis den er satt, ellers en tilfeldig nøkkel som registeret lager én gang.
- Valhalla kan tilbakestille totrinnsbekreftelsen for en konto som har mistet telefonen og reservekodene.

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
| `POST /oauth/token` | `grant_type=authorization_code`, `code`, `redirect_uri`, `code_verifier` → `id_token`, `access_token` (1 time) |
| `GET /oauth/userinfo` | `Authorization: Bearer <access_token>` → `sub`, `email`, `email_verified`, `name`, `picture` |
| `GET /oauth/bilde/<sub>` | Profilbildet (`picture`) |

- `sub` er stabil per konto og røper ikke e-postadressen (HMAC med tjenestens nøkkel).
- Scopes: `openid` (påkrevd), `profile` (navn, bilde), `email`. Koden varer i 2 minutter og kan brukes én gang.
- Redirect-URI-er må være https, eller http til en lokal adresse (192.168.x, *.local, localhost …) for selvhostede tjenester.
- **Klienter** lages på kontosiden: `/konto` → **Tilkoblede apper** → *Dine apper* (navn og redirect-URI-er). Klient-ID og
  hemmelighet vises én gang. Der ser brukeren også appene hen har godkjent, og kan fjerne tilgangen.
  API: `GET/POST /api/hjem/konto/apper`, `PATCH/DELETE …/apper/<id>`, `POST …/apper/<id>/ny-hemmelighet`,
  `DELETE …/apper/samtykke/<id>`.
- Hendelsesloggen får `oidc_innlogging`, `oidc_avvist`, `oidc_app_ny`, `oidc_app_slettet` og `oidc_tilgang_fjernet`.

**Access-unntak (én gang):** Medieserveren og andre klienter kaller token-, userinfo- og nøkkeladressene direkte, uten
nettleser. De må derfor slippe forbi Access. Lag en tredje Access-applikasjon, «Skjold-hjem OIDC», på samme domene med
handling **Bypass** for *Everyone*, og disse stiene: `.well-known/`, `oauth/token`, `oauth/userinfo`, `oauth/jwks` og
`oauth/bilde/`. `/oauth/authorize` skal **ikke** være med: den skal ligge bak Access som resten, så brukeren logger inn.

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

**Access:** legg `api/cloud/` til i Bypass-applikasjonen «Skjold-hjem OIDC». `/koble` skal ligge bak Access.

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

### Automatisk fjerntilgang (bare administratorer)

Er eieren av kontoen tjenesteeier eller Valhalla-administrator, viser `/koble` for Skjold Media valget **Slå på
fjerntilgang** (på som standard) med navnet `media-<navn>.<sone>` (forslag fra servernavnet, 3–30 tegn a–z, 0–9 og
bindestrek, unikt, reserverte navn avvises). Ved godkjenning lager Skjold Cloud i Cloudflare-kontoen:

1. en tunnel `skjold-media-<server_id>` (`config_src: cloudflare`) med ingress `media-<navn>.<sone>` →
   `http://127.0.0.1:<port>` (`port` fra start, standard 7979),
2. en proxied CNAME `media-<navn>` → `<tunnel_id>.cfargotunnel.com`,
3. tunnel-tokenet, som serveren får i poll-svaret: `remote: {enabled, hostname, url, tunnel_id, tunnel_token}`.

Adressen blir `urls.remote` i Skjold Cloud og legges til innloggingsappens redirect-URI-er. Serveren kjører
`cloudflared` med tokenet. `PUT /api/cloud/servers/<id>/remote {enabled, name?}` (Basic) slår av og på eller bytter navn
og svarer med remote-objektet; `DELETE /api/cloud/servers/<id>` sletter også tunnelen og DNS-posten. Feiler
Cloudflare, kobles serveren likevel, uten tunnel (`remote.error`).

**Oppsett:** lag et API-token i Cloudflare (My Profile → API Tokens → Create Token → Custom) med
**Account › Cloudflare Tunnel › Edit** og **Zone › DNS › Edit** for sonen, og legg det inn som hemmelighet:
`npx wrangler secret put CF_API_TOKEN` (eller Workers & Pages → skjold-hjem → Settings → Variables and Secrets).
Sett også `CF_ACCOUNT_ID` (kontoens ID) og eventuelt `MEDIA_TUNNEL_ZONE` (standard `skjold-lab.com`; bytt til et eget
domene for medietunnelene om ønskelig). Uten `CF_API_TOKEN` og `CF_ACCOUNT_ID` vises ikke valget.
`media-*`-adressene skal ikke ligge bak Access. Merk at mye video gjennom Cloudflares proxy på gratisplanen er en
gråsone i vilkårene.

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

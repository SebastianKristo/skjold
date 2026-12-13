# Skjold Cloud – trusselmodell og sikkerhet

Gjelder Workeren `skjold-hjem` (`src/index.js`, `src/post.js`) og web-appen den serverer (`skjold/app`, også `/konto`
og `/valhalla`). Sist gjennomgått 30.11.2026. Testene for vernet ligger i `test/sikkerhet.test.mjs`.

## Hvem når hva

Cloudflare Access står foran hele `hjem.skjold-lab.com`, unntatt stiene i Bypass-applikasjonen.

| Sti | Uten Access (Bypass) | Hvem kan kalle | Hva beskytter den |
|---|---|---|---|
| `/inn`, `/api/inn/*` | ja | alle | passkey (utfordring på 5 min, brukerverifisering), Origin = Cloud, 60 forsøk per IP i timen, vern |
| `/oauth/authorize` | ja | alle | Access-JWT eller `__Host-skjold_id`, bekreftet økt, samtykke med CSRF-token, PKCE |
| `/oauth/token`, `/oauth/revoke` | ja | appservere | klienthemmelighet (SHA-256), PKCE, kode én gang (2 min), refresh-rotasjon, vern |
| `/oauth/app/*`, `/oauth/userinfo` | ja | appservere | access_token (ES256, `typ: at`, `aud` = utsteder), `fid` og samtykke, vern |
| `/.well-known/*`, `/oauth/jwks`, `/oauth/bilde/*` | ja | alle | offentlig (nøkkel, profilbilde fra `sub`) |
| `/api/cloud/*` | ja | servere | servernøkkel (Basic), koblingsnøkkel (`skk_`), `device_code`, vern |
| `/api/nettleser/*` | ja | Skjold Nettleser | token `skn_` (SHA-256 lagret), koblingskode (8 tegn, 10 min) + hemmelighet (48 tegn), vern; CORS `*` uten cookies |
| `/enhet/*` | ja | Skjold-enheter | enhetsnøkkel (64 hex, SHA-256 lagret), koblingskode (6 tegn, 10 min), vern |
| `/hoyttaler/*`, `/del/*`, `/api/vedlikehold`, `/api/post/avmeld` | ja | alle | anonyme, grenser per IP; avmelding med HMAC |
| `/api/hjem/*`, `/api/valhalla/*`, `/koble`, `/nettleser/koble`, `/epost-inn` | nei | innloggede | Access-JWT (eller `__Host-skjold_id`), økt med totrinn, roller, CSRF (Origin) |
| statiske filer (`/`, `/konto/`, `/valhalla/`) | nei | innloggede | Access; sikkerhetshoder fra `skjold/app/public/_headers` |

Workeren har ingen `*.workers.dev`-adresse (`workers_dev = false`), så ingen kan gå utenom Access og WAF-reglene den veien.
Uten Access (bypass-stiene, eller om Access er feilsatt) er Workeren selv siste forsvarslinje: alt over sjekkes i
Workeren, ikke bare i Access.

## Tillitsgrenser

1. **Nettleseren ↔ Cloud.** Identitet fra Access (`CF_Authorization`) eller `__Host-skjold_id`. Økten (`skjold_okt`,
   `SameSite=None`) bærer totrinnsbekreftelsen. Kall som endrer noe må ha Origin = Cloud, en lokal adresse eller
   `TILLATTE_OPPHAV` (CSRF).
2. **Underdomener av skjold-lab.com.** Fjerntilgangen deler ut `media-…`, `musikk-…` osv. til andres servere. De er
   *ikke* klarert: passkey-signaturer derfra godtas ikke (`opphavTillatt`), CSRF-sjekken godtar dem ikke, og
   identitets-cookien har `__Host-`-prefiks. (`skjold_okt` har ikke prefikset; en cookie derfra kan bare forstyrre, ikke
   overta en økt, fordi signaturen er knyttet til e-posten.) CORS med cookies for `/api/stack/*` gis bare til
   `https://stack.<sone>` og `https://stack-<navn>.<sone>` (`stackOpphav`), ikke til andre underdomener.
3. **Skjold-enheter ↔ Cloud.** En enhet er bare klarert for sitt eget hjem. Svar fra en enhet gjennom reléet vises på
   Cloud sin adresse, så de får `Content-Security-Policy: sandbox` og `nosniff` (ingen skript fra enheter).
   Medlemmer kan koble enheter, og enheter på samme LAN kan meldes inn automatisk (`autoLegg`).
   En enhet får tjenestetoken (`musikk.enhet`, 5 min) bare til Skjold Musikk-serverne til eieren av hjemmet
   (`/enhet/musikk`). Det tokenet gjelder bare Musikk-endepunktene for enheter, ikke resten av Musikk.
4. **Servere ↔ Cloud.** En koblet server er klarert for sin egen OIDC-klient (redirect-URI-ene), sin flis, sine
   delings-e-poster (lenker bare til egne adresser) og tjenestetoken til de andre serverne på kontoen. Typen (`kind`)
   melder serveren selv: derfor sier `/koble` tydelig fra når typen gir tilgang til andre servere (Backup).
5. **Apper (OIDC-klienter).** Alle innloggede kan registrere en klient. Samtykkesiden viser navn, vert og hva appen får;
   `skjold.godkjenn` lar appen svare på «Er det deg?» og koble servere, og gis bare til apper kontoen selv har laget,
   Skjold Lab sine apper (`OWNER_EMAILS`) og innloggingen til servere kontoen eier eller er medlem av (`klientTillit`).
   Apper andre brukere har laget, merkes på samtykkesiden.
6. **Valhalla.** Tjenesteeieren (`OWNER_EMAILS`) > administratorer > brukere. Administratorer kan ikke endre
   tjenesteeieren eller andre administratorer. «Logg inn som» er bare for tjenesteeieren og sperrer sikkerhetsinnstillingene (totrinn, passkeys, passord og brukernavn, økter, koblingsnøkler, Google Kalender, apper og sletting).

## Hemmeligheter

| Hemmelighet | Hvor | Lagres som |
|---|---|---|
| `SESSION_SECRET` (eller nøkkelen i registeret) | Worker-secret / Register-DO | signerer `skjold_okt`, `__Host-skjold_id`, `skjold_som`, CSRF-token, avmeldingslenker, `sub` |
| OIDC-nøkkelen (ES256) | Register-DO (`oidc-noekkel`) | privat JWK; signerer id_token, access_token og tjenestetoken |
| `CF_API_TOKEN`, `CF_ACCOUNT_ID` | Worker-secret | tunneler og DNS (bør bare ha Tunnel Edit + DNS Edit for sonen) |
| `SMTP_TOKEN`, `SMTP_TOKENS` | Worker-secret | Proton SMTP; logges aldri |
| `ACCESS_AUD`, `ACCESS_TEAM_DOMAIN`, `MOD_TOKEN` | Worker-variabler | – |
| klient-, server-, koblingsnøkler, refresh_token, reservekoder | Register/Konto | bare SHA-256 |
| Google-klienten (Client ID og Client Secret) | `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET` som Worker-secret (vinner), ellers Register-DO (`google:klient`) fra Valhalla | Client ID i klartekst (ikke hemmelig); Client Secret med AES-GCM, nøkkel avledet (HKDF) av `GOOGLE_TOKEN_KEY`, `SESSION_SECRET` eller registerets egen. Bare tjenesteeieren kan lagre eller fjerne den (`PUT`/`DELETE /api/valhalla/google-klient`); hemmeligheten sendes aldri tilbake, og loggen (`admin_google_klient`) har ingen av verdiene |
| App-lenkene (Apple Team ID, bundle-ID-er, Android-pakker og fingeravtrykk) | Register-DO (`app:lenker`) fra Valhalla | Klartekst: ikke hemmelige, de står i de offentlige `/.well-known/apple-app-site-association` og `assetlinks.json` på `skjold-lab.com`. Bare tjenesteeieren kan endre dem (`PUT`/`DELETE /api/valhalla/app-lenker`), fordi de bestemmer hvilke apper som får åpne lenkene på alle adressene under domenet. Bare `/l/*` og `/join/*`. Koblede servere leser dem med Basic-auth |
| Googles refresh-tokens | Register-DO (`gg:`) | AES-GCM, nøkkel avledet av Cloud-hemmeligheten og den hemmelige delen av håndtaket (bare serveren har den) |
| Google Kalender på Skjold-kontoen | Register-DO (`ga:<sub>`) | AES-GCM, nøkkel avledet (HKDF) av Cloud-hemmeligheten og kontoens `sub`, med e-posten og Google-kontoen som tilleggsdata. Tjenester får bare korte tilgangstokens (`konto-token`), og bare når kontoen har gitt akkurat den serveren tilgang. Av seg selv bare for servere kontoen selv eier; aldri bare fordi brukeren har logget inn med Skjold |
| enhetsnøkler | Sted-DO | bare SHA-256 |
| TOTP-hemmeligheten | Konto-DO | klartekst (må for å regne ut koden) |

Ingen hemmeligheter logges. Hendelsesloggen (Valhalla) har e-post, IP, by og land, men aldri koder, tokens eller nøkler.

## Vern mot gjetting og skannere

- Mislykkede forsøk telles per IP (SHA-256) og per konto i registeret: `/api/inn/passkey`, `…/2fa/bekreft`,
  `…/passkey/login`, `/koble` (ukjent kode), `/enhet/kobl`, `/oauth/token`, `/oauth/revoke`, `/oauth/app/*`,
  `/api/cloud/*` (feil nøkkel, ukjent `device_code`), `/api/nettleser/koble/token` og `/api/hjem/nettleser/godkjenn` (ukjent kode) og `/api/post/avmeld`.
- IP: 20 feil på 15 minutter låser i 1 minutt, så 2, 4, 8 … (høyst et døgn). Konto: 10 feil på 15 minutter, høyst en
  time (så ingen kan stenge andre ute lenge). Etter et døgn i ro begynner det på nytt. Svaret er 429 med `Retry-After`,
  og låsingen logges som `vern_sperret`.
- I tillegg: 8 feil koder låser kodeappen i 15 minutter, 60 passkey-forsøk per IP i timen, 10 «Er det deg?» per konto
  i timen, 20 koblinger per IP i timen og grensene for e-post og tjenestetoken.
- `/oauth/token` låses ikke per klient (klient-ID-en er offentlig, så det ville latt hvem som helst stenge en app).

- Passord: minst 10 tegn, ikke likt brukernavnet eller e-posten, og ikke et passord fra kjente datalekkasjer
  (Pwned Passwords med k-anonymitet: bare de fem første tegnene av SHA-1 sendes, med `Add-Padding`). Det er de
  passordene som prøves først ved spraying. Svarer tjenesten ikke innen tre sekunder, godtas passordet.

## Sikkerhetshoder

- HTML fra Workeren: CSP med nonce (`script-src 'nonce-…'`, `default-src 'none'`, `frame-ancestors 'none'`),
  HSTS, `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer` og en streng `Permissions-Policy`.
  `form-action` er med vilje ikke satt: samtykket sender videre til appens redirect-URI (også egne skjemaer som
  `skjoldbilder:`).
- Web-appen (statiske filer): `skjold/app/public/_headers`, samme som `CSP_APP`/`PERM_APP` i Workeren (testen sjekker
  det). Appen har innebygde skript (index.html, Valhalla), så `script-src` har `'unsafe-inline'`.
- Reléet: `sandbox`, `nosniff`; `Set-Cookie`, CSP, `Refresh` og HSTS fra enheten fjernes.
- JSON: `nosniff` og `no-store`.

## Gjenstående risiko (med vilje)

- En koblet server kan sende delings-e-poster med lenker til adressene den selv har meldt inn (grenser per time).
- En server du kobler til med kode, får e-posten og navnet ditt og en flis; typen bestemmer tjenestetoken. Koble bare
  servere du kjenner (siden viser hvor koden ble bedt om fra).
- Hvem som helst med en konto kan registrere en OIDC-klient; samtykket er grensen. En slik app kan få navn, e-post og
  bilde (med et ja), men aldri `skjold.godkjenn`, og samtykkesiden sier at den er laget av en annen bruker.
- `skjold_okt` har ikke `__Host-`-prefiks (å bytte navn ville logget ut alle og krevd totrinn på nytt).
- TOTP-hemmeligheten ligger i klartekst i Konto-objektet.

## Eieren må gjøre (Cloudflare)

1. **Access-applikasjonen for `hjem.skjold-lab.com`:** under *Settings → Cookies* settes *SameSite* til **Lax** (eller
   Strict), og *HTTP Only* og *Binding Cookie* slås på. CSRF-sjekken i Workeren dekker det uansett, men det er ett lag til.
2. **Bypass:** bare `/inn`, `/api/inn/`, `/oauth/`, `/.well-known/`, `/api/cloud/`, `/enhet/`, `/hoyttaler/`, `/del`,
   `/api/vedlikehold` og `/api/post/avmeld`. `/epost-inn`, `/koble`, `/konto`, `/valhalla`, `/api/hjem` og `/api/valhalla`
   skal **ikke** være med.
3. **`SESSION_SECRET`:** `npx wrangler secret put SESSION_SECRET` med 32 tilfeldige byte (hex). Merk: å bytte den
   logger ut alle økter.
4. **`DEV_INSECURE`** skal ikke finnes i produksjon (Settings → Variables). Den virker nå bare over http, men bør bort.
5. **`CF_API_TOKEN`:** bare *Account › Cloudflare Tunnel: Edit* og *Zone › DNS: Edit* for `skjold-lab.com`.
6. **Valgfritt:** en WAF-regel for fartsgrense (gratisplanen har én) på `/api/inn/`, `/oauth/token`, `/enhet/kobl` og
   `/api/cloud/pair/` som et ekstra lag foran Workeren.
7. **Etter deploy:** sjekk at `curl -sI https://hjem.skjold-lab.com/konto/` gir `content-security-policy` (fra `_headers`).

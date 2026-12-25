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
| `SKJOLD_CLOUD_URL` | | Adressen til Skjold Cloud, f.eks. `https://hjem.example.org`. |
| `SKJOLD_CLOUD_REMOTE` | | Navnet på Skjold-adressen, eller `false` for ingen ekstern adresse. |
| `KLANG_PUBLIC_URL` | | Er den satt, brukes den i lenker foran Skjold-adressen, og den meldes til Skjold Cloud som ekstern adresse. |
| `SKJOLD_LOCAL_URL` | | Adressen hjemme, f.eks. `http://192.168.1.20:4747` (flere med komma). Trengs i Docker, der serveren bare ser sin interne 172.x-adresse. |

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
- **Allerede koblet:** serveren kobler aldri til på nytt. Den bruker koblingen den har. Unntak: mangler koblingen
  OIDC (eldre koblinger fra Docker uten adresse), kobler serveren på nytt én gang med nøkkelen, med samme
  `instance_id`. Uten nøkkel står det i statusen at admin må koble fra og til igjen.
- **Redirect-URI-er:** `<adresse>/api/auth/skjold/callback` for KLANG_PUBLIC_URL, Skjold-adressen og adressene hjemme,
  og alltid `skjoldklang://skjold-login` (appen). Derfor lager Skjold Cloud alltid innloggingsklienten. Avviser en eldre
  Skjold Cloud den dype lenken (400), prøver serveren igjen uten.
- **Reserve-servere:** koblingen ligger i databasen og følger med til hyttene. Bare lederen kjører tunnelen.

## Logg inn med Skjold

Når svaret har OIDC, er **«Logg inn med Skjold»** førstevalget på innloggingssiden: på web, i iPhone- og iPad-appen
og i Android-appen.

- **Brukeren finnes** først på Skjold-kontoen (`skjold_sub`), så på e-post. Finnes ingen, lages en ny bruker.
- **Eieren** (kontoen som laget nøkkelen) blir administrator. Den kobles på e-post, ellers til den første admin-brukeren.
- **Medlemmer** fra Skjold Cloud får bruker ved medlemssynken (ved oppstart og hver time), eller får sin bruker koblet
  på e-post. Eier og admin i Skjold Cloud blir admin her når brukeren lages, de andre vanlige brukere.
- **Andre** Skjold-kontoer slipper ikke inn.
- Brukernavn og passord virker som før.

### Navn og profilbilde

Navn, e-post og profilbilde (`picture`) hentes fra Skjold ved hver Skjold-innlogging og ved medlemssynken.
Profilbildet vises øverst, i Innstillinger, under Konto og i Brukere. Regelen er enkel: laster brukeren opp et eget
bilde etter at Skjold-bildet sist ble endret, vises det egne bildet. Når Skjold-bildet byttes (ny `?v=`), vises det igjen.

### Skjold-ringen

Ringen rundt profilbildet vises bare når brukeren har en Skjold-konto **og** økten ble startet med «Logg inn med
Skjold». I lister (Brukere) har alle Skjold-brukere ring. Lokale kontoer får aldri ring. API-et gir `skjold`,
`skjold_session` og `ring` for brukeren.

### Appen på Android: rett til Skjold Cloud

Chrome på Android åpner ikke http-sider på hjemmenettet uten tillatelse (`ERR_LOCAL_NETWORK_PERMISSION_MISSING`).
Derfor går nettleseren aldri innom serveren:

1. Appen sender `POST /api/auth/public/skjold/begin` `{ app_challenge, passkey?, link? }` over API-et og får
   `{ url }` hos Skjold Cloud, med `redirect_uri=skjoldklang://skjold-login`.
2. Skjold Cloud sender `code` og `state` til den dype lenken.
3. Appen sender `POST /api/auth/public/skjold/finish` `{ code, state, app_verifier }`. Serveren bytter koden og gir
   `{ token, user }`.

`GET /api/auth/public/skjold` sier `app: true` når dette virker (Skjold Cloud har godtatt den dype lenken). Ellers
åpner appen `/api/auth/skjold/start` på serverens adresse utenfra (`base`, https), og gir en klar feil når den mangler.

### Appen (iOS)

Appen åpner `/api/auth/skjold/start?app=skjoldklang://skjold-login&app_challenge=<S256>` i en nettleser-økt
(`expo-web-browser`). Skjold Cloud sender som før tilbake til web-tilbakekallet på serveren, så det trengs ingen ny
`redirect_uri`. Serveren sender videre til `skjoldklang://skjold-login?skjold=<engangskode>`. Appen bytter koden med
`app_verifier`, så en annen app som fanger lenken, kan ikke bruke den.

### Koble til Skjold-konto

En lokal bruker kan trykke **Innstillinger → Konto → Koble til Skjold-konto**. Appen henter en billett
(`POST /api/me/skjold/link`) og starter innloggingen med `link=<billett>`. Skjold-kontoen lagres på brukeren.

## Statusside, varsler og oppdateringer

Koden ligger i `server/src/cloudTjeneste.ts` (felles modul) og `server/src/skjoldCloud.ts`. Uten kobling skjer ingenting.

- **Hjerteslag hvert 5. minutt** (`PUT /api/cloud/servers/<id>`). Statussiden i Skjold Cloud ser da at serveren er nede
  etter 10 minutter uten. Hjerteslaget har `helse.disk` (diskplass for datamappen, lydbøkene og e-bøkene, mapper på
  samme disk telles én gang), `oppdatering` og `oidc` (adressene under). Avviser en eldre Skjold Cloud de nye feltene,
  sendes hjerteslaget uten dem til neste omstart.
- **Oppdater med ett trykk:** med Skjold Oppdaterer (Docker) eller `scripts/klang-update.sh` (Proxmox) er
  `kan_oppdatere` sann. En ny utgave meldes som `<versjon>+<bilde eller commit>`, så Cloud ser den som nyere.
  Kommandoen `oppdater` i svaret på hjerteslaget kjøres én gang (id-ene lagres), med `startet` og så `ok` eller `feil`.
  Den som pågår, lagres først, så resultatet meldes også når containeren er byttet. `rull-tilbake` støttes ikke
  (Skjold Oppdaterer ruller tilbake av seg selv når den nye versjonen ikke starter).
- **Varsler** til eieren (`POST /api/cloud/servers/<id>/varsel`): disken over 90 % (høyst ett i døgnet per disk),
  en musikkilde som ikke har svart på 10 minutter (og når den svarer igjen), mange feil passord (innloggingssperren slo
  inn) og ny innlogging som administrator fra en ny enhet. Samme hendelse sendes høyst én gang per 6 timer (det som
  ble holdt tilbake, nevnes neste gang), høyst 6 i timen, og ingenting på en time etter 429.
- **Felles utlogging:** `POST /api/auth/skjold/backchannel-logout` tar `logout_token` (JWT fra Skjold Cloud, ES256 fra
  JWKS; sjekker `iss`, `aud`, `iat`/`exp`, hendelsen, at `nonce` mangler og at `jti` ikke er brukt før). Skjold-økten med
  samme `sid` avsluttes, eller alle Skjold-øktene til kontoen når bare `sub` er med. Innlogging med passord berøres
  ikke. `GET /api/auth/skjold/frontchannel-logout?iss=…&sid=…` gjør det samme fra utloggingssiden i Cloud (kan vises i
  en ramme fra Cloud). Back-channel meldes bare når serveren har en offentlig adresse.
- **Åpne fra «Mine tjenester»:** `GET /api/auth/skjold/initiate` starter «Logg inn med Skjold» med `prompt=none`.
  Svarer Cloud `login_required`, `interaction_required` eller `consent_required`, går det videre til vanlig innlogging.
- **Familiekontoen:** `skjold_*`-claims lagres per konto. En barneprofil blir aldri administrator her.

## Koble fra

**Innstillinger → Skjold Cloud → Koble fra** stopper tunnelen og glemmer koblingen og nøkkelen. Er nøkkelen satt
med `SKJOLD_CLOUD_KEY`, brukes den ikke igjen før du bytter den eller limer den inn i appen.

## API

| Metode | Sti | |
|---|---|---|
| GET | `/api/cloud` | status (admin) |
| PUT | `/api/cloud` | `{ key }`: lagre nøkkelen og koble til (admin) |
| DELETE | `/api/cloud` | koble fra (admin) |
| GET | `/api/auth/public/skjold` | `{ enabled, passkey, app, base }`, eller `{ enabled: false, reason }` |
| POST | `/api/auth/public/skjold/begin` | appen: `{ app_challenge, passkey?, link? }` → `{ url }` hos Skjold Cloud |
| POST | `/api/auth/public/skjold/finish` | appen: `{ code, state, app_verifier }` → `{ token, user }` |
| GET | `/api/auth/skjold/start?return=/login` | send brukeren til Skjold Cloud (web) |
| GET | `/api/auth/skjold/start?app=skjoldklang://skjold-login&app_challenge=…` | samme, fra appen |
| GET | `/api/auth/skjold/start?link=…` | koble Skjold-kontoen til brukeren som er logget inn |
| GET | `/api/auth/skjold/callback` | tilbake fra Skjold Cloud, gir en engangskode |
| POST | `/api/auth/public/skjold/exchange` | `{ code, app_verifier? }` → `{ token, user }` |
| POST | `/api/me/skjold/link` | `{ ticket }` til «Koble til Skjold-konto» (gjelder i 5 min) |

## Skjold-enhetene: delt oppsett

Skjold-enhetene (S1, Node, Touch, Core) og Skjold-appen bruker Musikk uten at du skriver inn adresse, token,
Podme-innlogging eller Lyrion-adresse to ganger. En enhet i et hjem på samme Skjold-konto henter adressen og et
tjenestetoken fra Skjold Cloud (`GET /enhet/musikk` i workeren, scope `musikk.enhet`, gjelder i 5 minutter,
`sub = skjold-enhet:<id>`). Uten Skjold Cloud bruker enheten en vanlig Musikk-innlogging, som Skjold-appen gir den.

| Metode | Sti | |
|---|---|---|
| POST | `/api/skjold/enhet` | `{ navn, base, lyrion }` → status. Fyller inn Lyrion-adressen og enheten under Avspilling når de mangler (bare admin, overskriver aldri det du har skrevet inn) |
| POST | `/api/skjold/enhet/innlogging` | bare med tjenestetoken: `{ token, user }` for eieren av kontoen, så Skjold-appen slipper å logge inn |
| GET | `/api/skjold/enhet/podme` | `{ configured, access_token, expiration_time }`: enheten låner Podme-innloggingen. Fornyelsesnøkkelen og passordet blir her |

Et tjenestetoken fra en enhet virker bare på disse endepunktene. Serverens egne scopes (`musikk.klynge`,
`backup.les`) godtas ikke fra en enhet, og `musikk.enhet` godtas ikke fra en server.

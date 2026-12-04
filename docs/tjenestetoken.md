# Tjenestetoken: Skjold-tjenestene stoler på hverandre uten nøkler

Når tjenestene er koblet til samme Skjold-konto i Skjold Cloud, finner de hverandre og snakker sammen av seg selv.
Ingen adresser, klyngenøkler eller backup-nøkler å skrive inn eller kopiere.

Første bruker er **Skjold Backup → Skjold Musikk** (klyngestatusen). Modulen er laget så Drive, Bilder, Notat og Skriv
kan ta den inn senere.

## Slik virker det

```
 Skjold Backup                      Skjold Cloud                         Skjold Musikk
 (srv_backup)                       (hjem.skjold-lab.com)                (srv_musikk)
      │ GET  /api/cloud/servers/srv_backup/naboer        (Basic: egen nøkkel)
      │ ◄── [{server_id: srv_musikk, kind, navn, urls}]
      │ POST /api/cloud/servers/srv_backup/tjenestetoken {til: srv_musikk, scope: backup.les}
      │ ◄── {token (JWT, 5 min)}
      │ GET  <musikk>/api/skjold/klynge   Authorization: Bearer <token>  ─────────────►│
      │                                    JWKS (/.well-known/jwks.json, mellomlagret) ◄┤ sjekker signatur,
      │ ◄───────────────────────────────────────────────────────────────── klyngestatus │ iss, aud, typ, exp, scope
```

1. **Naboer.** `GET /api/cloud/servers/<id>/naboer[?kind=a,b]` med serverens egen nøkkel (Basic
   `server_id:server_secret`) gir de andre serverne til eieren: `{servers: [{server_id, kind, navn, produkt, version,
   urls: {remote, local[], tailscale[]}, sist_sett}]}`. Aldri hemmeligheter, aldri andre kontoer.
2. **Tjenestetoken.** `POST /api/cloud/servers/<id>/tjenestetoken {til, scope}` gir `{token, expires_in: 300, scope,
   aud, til}`. Bare når begge serverne er på samme konto (ellers 404), og bare faste scopes mellom bestemte typer:

   | Scope | Fra | Til | Brukes til |
   |---|---|---|---|
   | `backup.les` | Skjold Backup | alle | lese status og databasekopier |
   | `musikk.klynge` | Skjold Musikk | Skjold Musikk | klyngen (kontrollporten 4748) |
   | `drive.snarvei` | Skjold Notat, Skjold Skriv | Skjold Drive | snarveier i Drive (fase 2, se under) |
   | `glimt.chat` | Skjold Notat, Skjold Skriv, Skjold Drive | Skjold Glimt | KI-svar fra Ollama via Glimt (`/api/v1/chat`, `/v1/chat/completions`; se `glimt/docs/KONTRAKT.md`) |

   Høyst 240 tokens per server i timen. Kontoens aktivitetslogg får én linje per par og scope i timen.
3. **Mottakeren sjekker tokenet** med modulen under, og godtar bare det scopet ruten trenger.

### Innholdet i tokenet

JWT, ES256, signert med den samme nøkkelen som «Logg inn med Skjold» (JWKS på `<Skjold Cloud>/.well-known/jwks.json`).

| Felt | Verdi |
|---|---|
| `iss` | Skjold Cloud, f.eks. `https://hjem.skjold-lab.com` |
| `aud` | `skjold-server:<server_id til mottakeren>` |
| `sub` | `skjold-server:<server_id til avsenderen>` |
| `typ` | `skjold-tjeneste` |
| `kind_fra`, `kind_til` | typene, f.eks. `skjold-backup` og `skjold-musikk` |
| `konto` | kontoen (samme `sub` som i `id_token`), ikke e-postadressen |
| `scope` | ett scope fra lista over |
| `iat`, `nbf`, `exp`, `jti` | utstedt, gyldig fra (30 s før), utløper (5 min), unik id |

## Sikkerhet

- **Bare samme konto.** Skjold Cloud lager tokenet bare når begge serverne har samme eier. En server på en annen konto
  ser ut som en som ikke finnes (404).
- **Bundet til mottakeren.** `aud` er mottakerens `server_id`. Et token til Drive virker ikke hos Musikk.
- **Kort levetid.** 5 minutter. Mottakeren godtar aldri mer enn 15 minutter mellom `iat` og `exp`, og 60 sekunder skjev
  klokke.
- **Kan ikke forveksles med OIDC.** `typ` = `skjold-tjeneste` og `aud` = `skjold-server:…`. `/oauth/userinfo` og
  `/oauth/app/*` krever `typ` = `at`, og et `id_token` har `aud` = `client_id`. Et OIDC-token godtas aldri som
  tjenestetoken, og omvendt.
- **Faste scopes per type.** En Drive kan ikke be om `backup.les`, og Backup kan ikke be om `drive.snarvei`.
- **Konto i tillegg.** Mottakeren kan sjekke at `konto` er den samme som i sin egen kobling (Musikk gjør det).
- **Ingen nye hemmeligheter.** Avsenderen bruker nøkkelen den allerede har (`server_secret`). Mottakeren trenger bare
  den offentlige JWKS-en. Mellomlagres i en time; ukjent `kid` gir ny henting, høyst hvert 30. sekund.
- **Ingenting slutter å virke.** `KLANG_CLUSTER_KEY` og `KLANG_HYTTE_KEY` virker som før. Tokenet er et alternativ.

## Modulen

Uten avhengigheter (bare `node:crypto` og `fetch`):

- JavaScript (CommonJS): [`backup/skjold-tjenestetoken.js`](../backup/skjold-tjenestetoken.js) – `lagSjekker`,
  `lagHenter` og `fraHeader`.
- TypeScript (ESM): `musikk/server/src/tjenestetoken.ts` – `lagSjekker` og `fraHeader` (kildene er i `skjold-klang`).

**Mottakeren:**

```js
const { lagSjekker, fraHeader } = require('./skjold-tjenestetoken');
const sjekker = lagSjekker({
  issuer: () => kobling.oidc?.issuer || 'https://hjem.skjold-lab.com',   // utstederen i koblingen
  serverId: () => kobling.server_id,                                     // egen server_id; tom = alt avvises
  konto: () => kobling.account?.sub,                                     // valgfri, men anbefalt
});
const r = await sjekker.sjekk(fraHeader(req), { scope: ['backup.les'] });
if (!r.ok) return svar(401, { error: 'Ugyldig tjenestetoken: ' + r.feil });
// r.fra = server_id til avsenderen, r.kind = typen, r.scope = scopet som ble godtatt
```

**Avsenderen:**

```js
const { lagHenter } = require('./skjold-tjenestetoken');
const henter = lagHenter({ cloudUrl: 'https://hjem.skjold-lab.com', serverId: () => kobling.server_id, serverSecret: () => kobling.server_secret });
const { token } = await henter.hent('<server_id til mottakeren>', 'drive.snarvei');   // gjenbrukes til ett minutt før utløp
```

## Hvem bruker det

| Tjeneste | Status |
|---|---|
| Skjold Cloud | `naboer` og `tjenestetoken` (`skjold/sky` i `pult-forsterker`) |
| Skjold Backup | Finner tjenestene (Innstillinger → Skjold-tjenester og veiviseren), henter token til Musikk og Drive (disker) |
| Skjold Musikk | `GET /api/skjold/klynge` og kontrollporten 4748 godtar tokenet |
| Skjold Drive | Godtar `backup.les` fra Skjold Backup for eksterne disker med «Ta med i backup» (`GET /api/skjold/lager`, `/tre`, `/fil`; se «Ekstern disk» i `drive/docs/KONTRAKT.md`) |
| Skjold Glimt | Godtar `glimt.chat` på tjeneste-API-et (`glimt/src/skjold-tjenestetoken.js`, samme modul som i Backup) |
| Skjold Bilder, Notat, Skriv | Bør ta inn modulen (se under) |

### Drive, Bilder, Notat og Skriv: anbefalt

- **Alle:** kopier modulen og godta `backup.les` på en liten statusrute (f.eks. `GET /api/skjold/status`: versjon,
  databasestørrelse, siste Nattkopi). Da kan Backup vise mer enn «svarer» og varsle når Nattkopi har stoppet.
- **Drive (fase 2 i `drive/docs/KONTRAKT.md`):** Notat og Skriv henter et token med `drive.snarvei` og kaller Drive
  direkte, uten nettleser. Tokenet sier *hvilken server* som spør. Fase 2 trenger i tillegg *hvilken bruker* snarveien
  gjelder: send brukerens Skjold-`sub` i forespørselen, og la Drive godta den bare når `konto` i tokenet er eieren av
  Drive og brukeren er medlem der. Tokenbytte per bruker (RFC 8693) trengs da ikke for egne servere.
- **Bilder:** samme mønster hvis Bilder senere skal hente fra Drive eller Musikk.

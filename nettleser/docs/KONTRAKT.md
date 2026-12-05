# Skjold Nettleser – synk med Skjold Cloud (kontrakt)

Alle utgavene av Skjold Nettleser (Mac, Windows og Linux på Firefox ESR; Android på GeckoView; iPhone og iPad på
WebKit) synker **bokmerker**, **åpne faner** og **historikk** gjennom Skjold Cloud (`https://hjem.skjold-lab.com`).

## Personvern

- Alt som synkes, krypteres **på enheten** før det sendes. Skjold Cloud lagrer bare krypterte blokker og kan ikke lese
  dem.
- Nøkkelen lages fra en **synkfrase** som brukeren velger første gang, og som skrives inn på hver ny enhet:
  `PBKDF2-SHA256(synkfrase, salt = "skjold-nettleser|" + epost i små bokstaver, 310 000 runder) → AES-GCM 256`.
- Blokk: `JSON → gzip → AES-GCM (12 byte tilfeldig IV) → base64url(iv ‖ chiffertekst)`.
- Selve synkfrasen lagres aldri. Bare den utledede nøkkelen lagres lokalt på enheten.

## Kobling (ingen hemmelighet i appen)

1. `POST /api/nettleser/koble/start` med `{ "navn": "Skjold Nettleser på Mac" }`.
   Svar: `{ "kode": "ABCD-EFGH", "hemmelig": "<48 tegn>", "utloper": <ms> }`. Koden varer i 10 minutter.
2. Nettleseren åpner `https://hjem.skjold-lab.com/nettleser/koble?kode=ABCD-EFGH`. Brukeren logger inn på Skjold
   (som vanlig) og trykker **Koble til**. Siden kaller `POST /api/hjem/nettleser/godkjenn {kode}` med økten.
3. Nettleseren spør `POST /api/nettleser/koble/token {kode, hemmelig}` hvert 2. sekund.
   Svar mens den venter: `202 { "venter": true }`. Etter godkjenning, én gang: `200 { "token": "skn_…", "epost": "…",
   "enhet": "<id>" }`. Avvist eller utløpt: `410`.

Tokenet sendes som `Authorization: Bearer skn_…`. Det lagres som SHA-256 i Cloud, knyttet til kontoen og enheten.

## Synk-API (Bearer skn_…)

| Kall | Svar |
|---|---|
| `GET /api/nettleser/meg` | `{ epost, enhet, navn, enheter: [{ id, navn, sist }] }` |
| `GET /api/nettleser/data` | `{ blokker: { <navn>: { data, t, enhet } } }`, bare metadata uten `data` med `?bare=meta` |
| `PUT /api/nettleser/data/<navn>` `{ data, forrige? }` | `{ ok, t }`. `forrige` = `t` du sist så; er den eldre enn lagret, `409 { t }` (hent og flett først) |
| `DELETE /api/nettleser/token` | Kobler fra denne enheten (tokenet slettes) |
| `GET /api/hjem/nettleser/enheter`, `DELETE /api/hjem/nettleser/enheter/<id>` | Kontosiden: se og koble fra enheter (økt) |

Navn på blokker: `bokmerker`, `historikk`, `faner-<enhet>` (én per enhet). `data` er høyst 400 000 tegn.
Cloud lagrer blokkene i kontoens Durable Object, delt i biter under 100 kB.

## Innholdet (før kryptering)

- `bokmerker`: `{ v: 1, poster: [{ sti: ["Verktøylinje", "Mappe"], tittel, url, lagt: <ms> }] }`.
  Fletting med tre veier (lokalt, Cloud og forrige synk), nøkkel = `sti.join("/") + "\n" + url`: det som er lagt til
  på én side, legges til; det som er slettet på én side (fantes i forrige synk), slettes.
- `historikk`: `{ v: 1, poster: [{ url, tittel, t }] }`, union etter `url` (nyeste `t`), høyst 3000, nyeste først.
- `faner-<enhet>`: `{ v: 1, navn, t, faner: [{ tittel, url }] }`, bare http(s), ingen private vinduer.

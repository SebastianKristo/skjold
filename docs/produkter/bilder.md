<p align="center"><img src="img/bilder.png" width="900" alt="Skjold Bilder"></p>

<p align="center">
<img src="../../bilder/merke/skjold-bilder-ikon.svg" width="72" alt="Skjold Bilder-ikonet"><br>
<sub><code>UNDER ARBEID</code></sub>
</p>

**Skjold Bilder** er bildene og videoene dine, på din egen server. Den sorterer etter personer, steder og ting, viser
kart over hvor bildene er tatt, finner bilder når du skriver «hund på stranden», og tar backup fra telefonen.
Har du Immich i dag, kan Skjold Bilder lese inn biblioteket med personene og albumene du allerede har sortert.

> **Basert på [Immich](https://immich.app).** Funksjonene, oppsettet og maskinlæringen følger Immich, og modellfilene
> hentes fra Immichs samling. Designet er Skjolds eget.

## Dette kan den

| | |
|---|---|
| **Tidslinje** | Alle bildene etter dato, med rask rulling og «For ett år siden» |
| **Personer** | Ansiktsgjenkjenning. Gi navn én gang, så finnes personen i alle bildene |
| **Ting** | Objektgjenkjenning: hund, bil, båt, fjell … med norske navn |
| **Steder og kart** | Kart over hvor bildene er tatt, og bilder samlet per by |
| **Smart søk** | Søk med vanlige ord, også på norsk |
| **Album og deling** | Felles album og delte lenker med passord og utløpsdato |
| **Backup fra telefonen** | Velg album, last opp i bakgrunnen, bare på Wi-Fi |
| **Fra Immich** | Les inn assets, album, personer med navn, favoritter, arkiv og stikkord |
| **Logg inn med Skjold** | Én konto for alle Skjold-tjenestene, og kobling med kode i Skjold Cloud |

All maskinlæring kjører på serveren din. Ingen bilder sendes ut.

## Appene

iPhone, iPad og Android (Expo/React Native), og web-appen i nettleseren. Mørk modus og Skjold-design, med sidemeny på
nettbrett. Faner: Bilder, Utforsk, Kart, Album og Bibliotek.

## Installer

Stacken kommer i `install/compose/`, i Unraid-malene og i Proxmox-menyen. Den har tre containere:

| Container | Hva | Port |
|---|---|---|
| `skjold-bilder` | Serveren og web-appen | 2283 |
| `skjold-bilder-ml` | Ansikter, objekter og smart søk (intern) | 3003 |
| `skjold-bilder-db` | Postgres med pgvector | – |

Bildemappa monteres skrivebeskyttet, og miniatyrene lagres separat. Med Immich-import kan du montere Immichs bibliotek
skrivebeskyttet, så lenker Skjold Bilder til de samme filene i stedet for å kopiere dem.

## For utviklere

| Mappe | Hva |
|---|---|
| [`bilder/server`](../../bilder/) | Node 22, TypeScript, Fastify, Postgres og pgvector |
| [`bilder/ml`](../../bilder/) | Python, FastAPI og onnxruntime (InsightFace, YOLOX og flerspråklig CLIP) |
| [`bilder/app`](../../bilder/) | Expo (React Native) |
| [`bilder/merke`](../../bilder/merke/) | Logoen («vifta») og generatoren |

Arkitekturen og API-et: [bilder/docs/KONTRAKT.md](../../bilder/docs/KONTRAKT.md).

`bilder/` har AGPL-3.0-lisens, som Immich, så kode fra Immich kan brukes. Ansiktsmodellen (InsightFace buffalo_l) er bare
til ikke-kommersiell bruk. Se `bilder/ml/NOTICE.md`.

---

<p align="center"><sub>← <a href="media.md">Skjold Media</a> · <a href="README.md">Alle produktene</a> · <a href="skriv.md">Skjold Skriv</a> →</sub></p>

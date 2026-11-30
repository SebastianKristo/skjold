<p align="center"><img src="../../kontor/merke/skjold-kontor-ordmerke-mork-bakgrunn.svg" width="420" alt="Skjold Kontor"></p>

<p align="center">
<img src="../../kontor/merke/skjold-kontor-ikon.svg" width="72" alt="Skjold Kontor-ikonet"><br>
<sub><code>NY</code></sub>
</p>

**Skjold Kontor** er Dokument, Regneark og Presentasjon i [Skjold Drive](drive.md). Åpne Word-, Excel- og
PowerPoint-filer (og OpenDocument) i nettleseren, i programmet for Mac og Windows og i appen for iPhone, iPad og
Android. Lag nye fra maler, skriv sammen med andre samtidig, og del med en lenke, også til folk uten konto.

> **Bygger på Collabora Online og LibreOffice (MPL-2.0).** Redigeringsmotoren er LibreOffice i nettleseren. Skjold
> Kontor legger på vårt eget utseende og kobler den til Drive. Hvorfor denne motoren: [kontor/docs/VALG.md](../../kontor/docs/VALG.md).

## Dette kan den

| | |
|---|---|
| **Dokument** | Tekst, stiler, tabeller, bilder, topp- og bunntekst, innholdsfortegnelse, kommentarer og spor endringer. .docx, .odt, .doc, .rtf |
| **Regneark** | Formler med formellinje, flere ark, diagrammer, pivottabeller, filtre og betinget formatering. .xlsx, .ods, .xls, .csv |
| **Presentasjon** | Lysbildeliste, oppsett, overganger, notater og fremvisning i nettleseren. .pptx, .odp, .ppt |
| **Samredigering** | Alle som har tilgang, kan skrive samtidig og ser hverandres pekere |
| **Deling** | Med personer på serveren eller med lenke: **Kan se**, **Kan kommentere** eller **Kan redigere**. Gjester uten konto skriver inn et navn |
| **Versjoner** | Hver lagring blir en versjon i Drive. Gjenopprett med ett trykk |
| **Ny** | Startvinduet: maler (CV, søknadsbrev, notater, kalender, budsjett, timeliste, lysbilder), Nylig, Favoritter og Delt med meg |
| **Tre apper** | **Skjold Dokument**, **Skjold Regneark** og **Skjold Presentasjon**: én app per program, hver med sitt ikon, sine maler og sine filtyper. Den samlede **Skjold Kontor** finnes også |
| **Mac og Windows** | Egne programmer: ett vindu per dokument, norske menyer og hurtigtaster, dobbeltklikk på .docx/.xlsx/.pptx i Finder og Utforsker |
| **iPhone, iPad og Android** | Egne apper: Ny, Maler, Nylig og Drive, og «Åpne i Skjold Dokument» (osv.) fra Filer, e-post og andre apper. Liquid Glass på iOS 26 |
| **Drive-appen** | Trykk på en Office-fil i Drive-appen, så åpnes den i redigeringen |
| **Mørk og lys** | Følger Drive. Skjold-farger, Sora og IBM Plex Mono |

## Installer

Skjold Kontor er én ekstra container ved siden av Skjold Drive. Den lagrer ingenting selv.

| Container | Hva | Port |
|---|---|---|
| `skjold-kontor` | Redigeringsmotoren med Skjold-temaet | 9980 |

<details open>
<summary><b>Unraid</b></summary>

Malen `skjold-kontor`, steg for steg i [kontor/README.md](../../kontor/README.md#installer-i-unraid-steg-for-steg):
fyll inn adressen til Kontor og til Drive, gi Kontor en adresse i Cloudflare Tunnel (`kontor.eksempel.no` →
`skjold-kontor:9980`), og sett adressen i Drive under **Administrasjon → Skjold Kontor**.
</details>

<details>
<summary><b>Docker</b> og <b>Portainer</b></summary>

```bash
docker network create skjold 2>/dev/null
curl -fsSLO https://raw.githubusercontent.com/SebastianKristo/skjold/main/kontor/docker-compose.yml
KONTOR_ADRESSE=https://kontor.eksempel.no DRIVE_ADRESSE=https://drive.eksempel.no docker compose up -d
```
</details>

## Programmene

| | |
|---|---|
| **Mac og Windows** | Last ned fra arbeidsflyten «Kontor – Mac og Windows» (Actions → Artifacts): `skjold-dokument-mac`, `skjold-regneark-windows` osv. Eller bygg selv: `kontor/desktop/scripts/mac.sh dokument`. Se [kontor/desktop](../../kontor/desktop/README.md) |
| **iPhone og iPad** | TestFlight: `no.kristo.skjold.dokument`, `no.kristo.skjold.regneark` og `no.kristo.skjold.presentasjon`. I Xcode: `kontor/app/scripts/xcode.sh dokument`. Se [kontor/app](../../kontor/app/README.md) |
| **Android** | `SkjoldDokument.apk` osv. fra utgivelsene `kontor-dokument-android-latest`, `kontor-regneark-android-latest` og `kontor-presentasjon-android-latest` |

Alle trenger nett: redigeringen skjer i Kontor på serveren, og filene ligger i Drive.

## Backup

Ingenting å ta backup av i Kontor: filene og versjonene ligger i Drive. Se [Drive](drive.md#backup).

## Bygger på

| | |
|---|---|
| [Collabora Online](https://www.collaboraonline.com/code/) (CODE) | Redigeringen i nettleseren, samredigeringen og WOPI. MPL-2.0 |
| [LibreOffice](https://www.libreoffice.org) | Motoren under: leser og skriver formatene. MPL-2.0 |

## For utviklere

| Mappe | Hva |
|---|---|
| [`kontor/`](../../kontor) | Dockerfile (motoren + temaet), startfila, temaet, malene, logoen |
| [`drive/server/src/kontor`](../../drive/server/src/kontor) | WOPI-verten i Drive: nøkler, tilgang, låser, CheckFileInfo/GetFile/PutFile/PutRelativeFile |
| [`drive/web/src/views/Kontor.tsx`](../../drive/web/src/views/Kontor.tsx) | Visningen i Drive-web (toppstripen og rammen) |
| [`drive/web/src/startvindu`](../../drive/web/src/startvindu) | Startvinduet, felles for web og Mac/Windows |
| [`drive/app/src/kontor.ts`](../../drive/app/src/kontor.ts) | Drive-appen: engangslenke og nettleseren i appen |
| [`kontor/app`](../../kontor/app) | Skjold Kontor-appen (Expo): iPhone, iPad og Android |
| [`kontor/desktop`](../../kontor/desktop) | Skjold Dokument, Regneark og Presentasjon for Mac og Windows (Tauri 2) |

---

<p align="center"><sub>← <a href="drive.md">Skjold Drive</a> · <a href="README.md">Alle produktene</a> · <a href="skriv.md">Skjold Skriv</a> →</sub></p>

# Skjold Kalender (og Skjoldlab-appene) i Xcode – arbeidsregler for Claude

Denne fila er for Claude i Xcode. Eieren spør på norsk og vil ha svar på norsk (bokmål), med korte, klare setninger.
Gjør endringen eieren ber om, vis hva du endret, og si fra om noe ikke er testet.

Reglene for hele Skjoldlab står i `lab/CLAUDE.md`, og de gjelder her også. Særlig: **ikke fjern funksjoner**, **bruk
designtokens, aldri hex**, og **før endringen i `lab/CHANGELOG.md`**. Reglene for hele repoet står i `CLAUDE.md` på rota.

## Hva dette er

- `lab/apps/ios/` er alle Apple-appene til Skjoldlab, i ett Xcode-prosjekt (`FinansHub.xcodeproj`):
  - **Kalender** (Skjold Kalender, `no.kristo.kalender`): skjemaene `Kalender` (iPhone og iPad) og `KalenderMac` (Mac),
    med widgetene `KalenderWidgets` og `KalenderMacWidgets`.
  - **Huske** (`no.kristo.skjold.huske`): `Huske` og `HuskeMac`.
  - **Homelab** (Skjoldlab-appen, internt `FinansHub`): `FinansHub`, med widgets og klokke.
- Kalender deler server, konto og App Group med Homelab. Den samme Kalender-koden ligger også inni Homelab-appen (flagget
  `KAL_EMBED`). Det som bare hører til den frittstående appen står i `#if !KAL_EMBED`.
- Serveren ligger i `lab/server/`, og API-kontrakten i `lab/shared/schemas/`.

## Prosjektfila lages av XcodeGen

- `FinansHub.xcodeproj` lages av `project.yml` med `xcodegen generate` i denne mappa. Prosjektfila er ikke i git.
- **Endre aldri `.xcodeproj` direkte.** Mål, skjemaer, innstillinger og Info.plist-nøkler endres i `project.yml`.
- `xcodegen` kjører `versjon.sh` selv. Den henter versjonen fra den øverste `## [x.y.z]` i `lab/CHANGELOG.md`.
- Teamet ditt lagres med `./lagre-team.sh` (i `Config/Local.xcconfig`, ikke i git), så `xcodegen` ikke nullstiller signeringen.
- Be eieren kjøre `xcodegen generate` etter at du har lagt til, flyttet eller slettet filer, eller endret `project.yml`.

## Hvor Kalender ligger

| Hva | Hvor |
|---|---|
| Kalender for iPhone og iPad | `Kalender/Sources/`, ressurser i `Kalender/Resources/` |
| Kalender for Mac | `KalenderMac/` |
| Felles kode med Homelab | det `project.yml` tar med under `Kalender:` (se `sources`) |
| Tester | `HomelabTests/`, `KalenderUITests/` |
| Designtokens (generert) | lages av `npm run tokens` i `lab/` fra `lab/shared/design/tokens.json`. Ikke rediger for hånd |

## Regler

1. **Norsk** i alt brukeren ser og i kommentarer. Klart språk, korte setninger. Datoer og tall på norsk.
2. **Tokens, ikke hex.** Farger, skrift, radier og avstander kommer fra designtokens.
3. **Liquid Glass** på iOS 26 og macOS 26, med materialer som reserve på eldre OS. Bruk `if #available`.
4. **Alt må bygge** for både iPhone/iPad og Mac når du endrer delt kode. `KAL_EMBED`-bygget (inni Homelab) må også bygge.
5. **Ikke fjern funksjoner** eieren ikke har bedt om å fjerne. Spør først.
6. **Ingen hemmeligheter, private IP-er eller egne domener** i koden. Bruk `192.168.1.20` og `lab.eksempel.no`.
7. **Originalt design.** Ta gjerne inspirasjon, men kopier aldri logoer, ikoner eller grafikk fra andre.

## Versjon og «Nytt»

- Legg en ny `## [x.y.z] – dd.mm.åååå · Kort tittel` øverst i `lab/CHANGELOG.md`, med kort tekst for brukeren. Den styrer versjonen
  i appene, på serveren og i TestFlight. Byggnummeret settes automatisk.

## Teste

- Bygg `Kalender` (en iPhone-simulator) og `KalenderMac` (My Mac). Endrer du delt kode, bygg `FinansHub` også.
- Endrer du serveren: `cd lab && npm test`.
- Si alltid hva du har bygget og sett, og hva som ikke er prøvd.

## Git og TestFlight

- **Commit bare når eieren ber om det.** Lag da en gren (`kalender/<kort-navn>`), skriv en kort commit-melding på norsk,
  og push. Eieren (eller Claude i skyen) merger.
- Når endringen kommer på `main`, bygger «Lab – TestFlight» appene automatisk, fordi den følger med på `lab/apps/ios/**`.
- Ikke lag tagger og ikke endre arbeidsflytene i `.github/` fra Xcode.
- Commit aldri `FinansHub.xcodeproj`, `Config/Local.xcconfig`, `Config/Versjon.xcconfig`, `build/` eller `DerivedData/`.

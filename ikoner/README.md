# Skjold Ikoner

Ikonpakke for Android med ikoner for Skjold-appene. Ikonene er tegnet på nytt ut fra våre egne logoer (`*/merke/`
og app-ikonene), i en enkel, flat stil. Stilen følger designreglene til ikonpakken
[Delta Icons](https://github.com/Delta-Icons/android) (fri, åpen kildekode): lerret på 192 × 192, ca. 16 px marg,
få detaljer, ingen omriss, bare farger fra paletten deres, og skygge bare som et svakt, mørkt overlegg.
Pakken er vår egen. Den er ikke laget av eller knyttet til Delta-prosjektet.

![Alle ikonene på mørk og lys bakgrunn](forhandsvisning.png)

## Hva ligger her

| Sti | Hva |
|---|---|
| `svg/<navn>.svg` | Kilden: ett SVG per ikon, bare rene baner (ingen tekst, filtre, strek eller eksterne referanser) |
| `komponenter.json` | Hvilke apper hvert ikon hører til (ComponentInfo: `pakke/aktivitet`) |
| `lag.mjs` | Lager alt under fra SVG-ene og lista |
| `png/<navn>.png` | 192 × 192 PNG |
| `forhandsvisning.png` | Alle ikonene på mørk og lys bakgrunn |
| `delta/` | Klart til innsending til Delta Icons (se under) |
| `android/` | Android-appen «Skjold Ikoner» (`no.kristo.skjold.ikoner`, Kotlin og Compose) |

Etter en endring i `svg/` eller `komponenter.json`:

```bash
node ikoner/lag.mjs
```

Skriptet bruker Playwright med Chromium (ingen nye avhengigheter i repoet). Finner ikke Node pakken, sett `NODE_PATH`
til mappen der den er installert globalt. Det sjekker også at navnene er gyldige (små bokstaver, tall og
understrek), at alle farger er fra paletten, og at SVG-ene ikke har tekst, strek eller filtre. Arbeidsflyten
`.github/workflows/ikoner-android.yml` stopper hvis resultatet ikke er laget på nytt og committet.

Lager også `butikk/ikoner/ikoner.png` (ikonet i Skjold Torget) og app-ikonet til pakken (`skjold_ikoner`).

## Ikonene

| Ikon | App | ComponentInfo |
|---|---|---|
| `skjold` | Skjold (enhetene) | `no.kristo.skjold.app/no.kristo.skjold.MainActivity`, `…/no.kristo.skjold.TouchModeActivity` (Skjold Touch) |
| `skjold_musikk` | Skjold Musikk | `no.kristo.skjold.musikk/no.kristo.skjold.musikk.MainActivity` |
| `skjold_media` | Skjold Media (telefon og TV) | `no.kristo.skjold.media/no.skjold.app.IkonVifte`, `.IkonStorOgLiten`, `.IkonSkjermstabel`, `.MainActivity`; `no.kristo.skjold.media.tv/no.skjold.tv.TvActivity` |
| `skjold_bilder` | Skjold Bilder | `no.kristo.skjold.bilder/no.kristo.skjold.bilder.MainActivity` |
| `skjold_drive` | Skjold Drive | `no.kristo.skjold.drive/no.kristo.skjold.drive.MainActivity` |
| `skjold_dokument` | Skjold Dokument | `no.kristo.skjold.dokument/no.kristo.skjold.dokument.MainActivity` |
| `skjold_regneark` | Skjold Regneark | `no.kristo.skjold.regneark/no.kristo.skjold.regneark.MainActivity` |
| `skjold_presentasjon` | Skjold Presentasjon | `no.kristo.skjold.presentasjon/no.kristo.skjold.presentasjon.MainActivity` |
| `skjold_kontor` | Skjold Kontor (samle-appen, bygges bare på bestilling) | `no.kristo.skjold.kontor/no.kristo.skjold.kontor.MainActivity` |
| `skjold_skriv` | Skjold Skriv | `no.kristo.skjold.skriv/app.kobling.mobile.MainActivity` |
| `skjold_notat` | Skjold Notat | `no.kristo.skjold.notat/no.kristo.skjold.notat.MainActivity` |
| `skjold_bifrost` | Skjold Bifrost | `no.kristo.skjold.nettleser/no.kristo.skjold.nettleser.ui.MainActivity` |
| `skjold_lab` | Skjoldlab | `no.kristo.finanshub/no.kristo.finanshub.IconHus` og de andre ikon- og navnealiasene (18 i alt) + `.MainActivity` |
| `skjold_kalender` | Skjold Kalender | `no.kristo.kalender/no.kristo.kalender.MainActivity` |
| `skjold_huske` | Skjold Huske | `no.kristo.skjold.huske/no.kristo.skjold.huske.MainActivity` |
| `skjold_torget` | Skjold Torget | `no.kristo.skjold.butikk/no.kristo.skjold.butikk.ui.MainActivity` |
| `skjold_ikoner` | Skjold Ikoner (denne pakken) | `no.kristo.skjold.ikoner/no.kristo.skjold.ikoner.MainActivity` |
| `skjold_torden` | Skjold Torden | `no.kristo.skjold.torden/no.kristo.skjold.torden.MainActivity` |
| `skjold_glimt` | Skjold Glimt | Frittstående (PWA) |
| `skjold_stack` | Skjold Stack | Frittstående (PWA) |
| `skjold_backup` | Skjold Backup | Frittstående (PWA) |

Frittstående ikoner har ingen app å bytte ut, men kan velges for hånd, for eksempel til en snarvei eller en PWA på
startskjermen (hold på ikonet → Rediger → Skjold Ikoner).

### Usikkert

- **Pakkenavn og aktivitet er lest fra kildene, ikke fra ferdige APK-er.** Der appens `namespace` er et annet enn
  `applicationId` (Skjold Media: `no.skjold.app`, Skjold Skriv: `app.kobling.mobile`, Skjold: `no.kristo.skjold`), heter
  aktivitetsklassen etter namespace. Sjekk med `adb shell cmd package resolve-activity --brief <pakke>` på en telefon.
- **Expo-appene** (Musikk, Bilder, Drive, Kontor) lages med `expo prebuild`, som legger `MainActivity` i pakken
  (`<pakke>.MainActivity`). Skjold Musikk har alternative app-ikoner (`expo-alternate-app-icons`). Velger du et annet
  ikon i appen, kan launcheren se en annen aktivitet (en alias), og da treffer ikke pakken før aliasene er lagt til her.
- **Skjold Notat** lages med `cap add android` og appId `no.kristo.skjold.notat`, så aktiviteten skal være
  `no.kristo.skjold.notat.MainActivity`.
- **PWA-er** (Stack, Backup, Glimt) får et tilfeldig pakkenavn fra Chrome (WebAPK), så de kan ikke kobles automatisk.
- Klokke-appene (Wear OS) er ikke med; launchere for klokka bruker ikke ikonpakker.

## Android-appen

`android/` er en vanlig ikonpakke: ikonene i `res/drawable-nodpi/`, `res/xml/appfilter.xml` og `res/xml/drawable.xml`
(kategoriene «Nye» og «Skjold»), med like kopier i `assets/`. Manifestet har intent-filtrene som Lawnchair, Nova,
Niagara, Smart Launcher, ADW, Apex, Go og andre ser etter, og kan gi ett og ett ikon tilbake når launcheren spør
(«Rediger» på et ikon). Startskjermen viser alle ikonene, og knappen **Bruk i launcher** prøver å sende pakken rett til
Nova, Lawnchair eller Smart Launcher; ellers forklarer den hvor valget ligger.

Bygges av `.github/workflows/ikoner-android.yml` og legges i utgivelsen
[`ikoner-android-latest`](https://github.com/SebastianKristo/skjold/releases/tag/ikoner-android-latest)
(`SkjoldIkoner.apk`), signert med den felles nøkkelen (se `docs/android.md`). Den finnes også i Skjold Torget.

Lokalt (med Android SDK): `cd ikoner/android && ./gradlew :app:assembleDebug`.

## Sende ikonene inn til Delta Icons

`delta/` er laget i formatet Delta bruker for automatisk innsending:

- `delta/icons/<navn>.svg` og `<navn>.png` (192 × 192)
- `delta/icons.yml`: `navn:` med en liste over `pakke/aktivitet`, og `navn: {}` for frittstående ikoner

Slik sender du dem inn:

1. Fork Delta-repoet på GitHub og klon forken din.
2. Kopier filene i `ikoner/delta/icons/` til `contribs/icons/` i forken.
3. Lim innholdet i `ikoner/delta/icons.yml` inn nederst i `contribs/icons.yml`.
4. Les retningslinjene deres for bidrag på nytt (navn, farger og størrelse kan ha endret seg), og rett det som trengs.
5. Commit, push og lag en pull request mot Delta-repoet.

Ikoner som sendes inn til Delta får Delta-prosjektets lisens. Vår egen pakke følger `LISENS.md`: ikonene (design) er
CC BY-NC-SA 4.0, og koden (appen og skriptet) er MIT.

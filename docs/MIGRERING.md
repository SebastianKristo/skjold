# Overgangen til skjold

## Gjeldende plan fra 18.12.2026

Utviklingen av enheter, apper, nettside og tjenester skjer i skjold. Gamle enheter henter fremdeles kode fra pult-forsterker.
De trenger én siste overgang der. Ikke arkiver eller fjern den gamle utgivelsen mens det finnes eldre installasjoner.

### Før publisering

1. Kontroller begge repoenes versjoner og velg to ledige påfølgende versjoner. Reserver den laveste for overgangen i pult-forsterker.
2. Verifiser installasjon, gjenoppretting, alle tester og signering. Sammenlign gjenstående maskinvarefiler og nedlastinger. Sjekk Cloudflare-oppsettet for nettsiden og tilgangen til skjold.
3. Bare etter bestilling fra eieren kjøres «Ny release» i skjold først, med høyeste av de to versjonene. Velg enheter og stabil. Verifiser tagg, markeringsfilen pi/skjold-kilde, webarkivet og fastvaren.
4. Kontroller oppgradering på en testenhet med den gamle kilden. Bare etter egen bestilling kjøres «Ny release» i pult-forsterker med den lavere versjonen. Ikke lag tagger manuelt.
5. Den gamle daemonen henter siste tilgjengelige tagg fra sin egen kilde. Overgangsskriptet henter en nyere stabil utgivelse fra skjold i et separat kildetre. Beta følger main. Installasjonen skriver stien til /usr/local/share/ki-amp/src. Det gamle treet beholdes for tilbakerulling.
6. Kontroller kildestien, origin, versjon, nettverk, lyd, skjerm og webapp. Prøv også neste oppdatering og tilbakerulling. Verifiser at gamle klienter med eldre oppdateringslogikk når overgangen.
7. Bytt de siste direkte nedlastingslenkene først når tilhørende filer finnes i skjold. Kontroller Torget, Flasher, HACS, ESPHome og nettadministrasjon før det gamle repoet pensjoneres.

Planen over gjelder foran den eldre oversikten nedenfor. Ingen utgivelse er bestilt.

## Historikk

### Overgangen til samle-repoet

Alt i Skjold Lab flyttes hit fra `pult-forsterker` (lydsystemet, appene, nettsiden, maskinvaren) og `skjold-klang`
(Skjold Musikk). Det skjer i tre trinn, så ingen enheter eller apper slutter å få oppdateringer på veien.

## Trinn 1 – samle (nå)

- [x] Filene fra `pult-forsterker` på toppnivå, `skjold-klang` i `musikk/`, `latex-editor` i `skriv/` og
      `notat-program` i `notat/` (ferdig flyttet, se under), `torskenes-verden` (Skjoldlab og Skjold Kalender) i `lab/` (uten designskissene i `design_handoff_homelab/`), `glass-dash` (Skjold Stack) i `stack/`. Skjold Stack er ferdig flyttet: `stack/` endres
      bare her, og `glass-dash` hentes ikke lenger. Skjoldlab og Skjold Kalender er også ferdig flyttet (11.12.2026): `lab/`
      endres bare her, og `torskenes-verden` hentes ikke lenger. TestFlight (`lab-testflight.yml`), Android
      (`lab-android.yml`), utgivelsene (`lab-release.yml`, taggene `lab-vX.Y.Z`), Docker-imagene
      (`lab-docker.yml`: `ghcr.io/sebastiankristo/skjold/lab` og `…/lab-oppdaterer`), dokumentasjonssiden (`lab-docs.yml`)
      og logoene, bakgrunnene og 3D-filene bygges herfra. Appenes oppdateringssjekk og updateren leser `lab-v*` her, med
      `v*` i `torskenes-verden` som reserve (`lab/server/system/kilde.js`). Installasjoner som kjører en versjon fra før
      flyttingen, trenger én siste overgangsutgivelse i `torskenes-verden` for å finne veien hit. Wikien (`lab-wiki.yml`)
      venter: den ville overskrevet `Home` og `_Sidebar` i skjold-wikien.
- [x] **Skjold Musikk er ferdig flyttet (11.12.2026):** `musikk/` endres bare her, og `skjold-klang` hentes ikke lenger
      (`musikk/` hadde endringer som ikke fantes der). Docker-imaget (`docker.yml`: `ghcr.io/sebastiankristo/skjold/musikk`),
      Android (`musikk-android.yml`, utgivelsen `musikk-android-latest`) og TestFlight (`musikk-testflight.yml` og
      `musikk-testflight-status.yml`) bygges herfra. Byggnummeret i TestFlight er tidspunktet, som i `skjold-klang`, så det går
      aldri bakover. I `skjold-klang` er push-utløserne for TestFlight, Android og Docker slått av. Serveren henter
      Android-bygg her, med `android-latest` i `skjold-klang` som reserve (`musikk/server/src/androidApp.ts`). Proxmox-
      installasjoner bruker `/opt/skjold/musikk` (sparse checkout); eldre i `/opt/skjold-klang` må flyttes
      (`musikk/docs/proxmox.md`). Unraid og Docker bytter image til `ghcr.io/sebastiankristo/skjold/musikk:latest`.
- [x] **Skjold-hjem / Skjold Cloud (Workeren `skjold/sky` og web-appen `skjold/app`) er ferdig flyttet (13.12.2026):**
      de endres bare her og hentes ikke lenger fra `pult-forsterker`. Arbeidsflyten `sky.yml` ligger i `.github/workflows/`
      og ruller ut Workeren ved push til main. Den trenger secrets `CLOUDFLARE_API_TOKEN` og `CLOUDFLARE_ACCOUNT_ID` i
      dette repoet. I `pult-forsterker` er arbeidsflyten «Sky» slått av.
- [x] **Skjold Notat er ferdig flyttet (12.12.2026):** `notat/` endres bare her, og `notat-program` hentes ikke lenger
      (siste henting fra grenen `claude/great-heisenberg-06gg9m`). Mac-appen (`notat-mac.yml`, utgivelsen
      `notat-mac-latest` med `SkjoldNotat.dmg`), Android (`notat-android.yml`, `notat-android-latest`), TestFlight
      (`notat-testflight.yml`, bygger nå `notat/` her ved push til main) og Docker-imaget (`docker.yml`:
      `ghcr.io/sebastiankristo/skjold/notat`, røyktest `notat-royktest.yml`) bygges herfra. Imaget legges også ut under det
      gamle navnet `ghcr.io/sebastiankristo/skjold-notat` når skjold har skrivetilgang til den pakken. Compose og Unraid
      bruker `skjold/notat:latest`, så Skjold Oppdaterer kan oppdatere Notat. I `notat-program` er de automatiske byggene
      slått av (bare «Run workflow»), og README sier «Flyttet til skjold».
- [x] **Skjold Skriv er ferdig flyttet (12.12.2026):** `skriv/` endres bare her, og `latex-editor` hentes ikke lenger
      (siste henting: «nettbrettoppsettet fra 600 dp» fra `main`, 6234d38; `skriv/` hadde allerede endringer som ikke fantes
      der, så den ble lagt inn som en endring, ikke som en ny kopi). Android (`skriv-android.yml`, `skriv-android-latest`),
      iPhone og iPad (`skriv-testflight.yml`, bundle-ID `no.kristo.skjold.skriv`), Mac (`skriv-mac.yml`, utgivelsen
      `skriv-mac-latest` med `SkjoldSkriv.dmg` i Skjold-vinduet) og Docker-imaget (`docker.yml`:
      `ghcr.io/sebastiankristo/skjold/skriv`) bygges herfra. Imaget legges også ut under det gamle navnet
      `ghcr.io/sebastiankristo/kobling-server` når skjold har skrivetilgang til den pakken. Testene og eksemplene med ekte
      TeX Live kjører i `sjekk.yml`. I `latex-editor` er de automatiske byggene slått av (bare «Run workflow»), og README
      sier «Flyttet til skjold». Proxmox-installasjonene (`kobling-update`) leser fortsatt utgivelsene i `latex-editor`;
      de trenger én siste overgangsutgivelse der (eller å byttes til Docker-imaget) for å få oppdateringer herfra.
- [x] `skjold-media-server` er flyttet inn som `media/`, og imaget bygges her (`ghcr.io/sebastiankristo/skjold/media`). Historikken ligger i de gamle repoene.
      Første commit sier hvilke versjoner som ble flyttet.
- [x] Installasjon: `install/proxmox.sh` (meny), `install/compose/` (Skjold-stacken og dokumentstacken),
      `install/unraid/` (maler for Docker-fanen), `install/backup/` (lokalt og til hytta), `install/README.md`.
- [x] `CLAUDE.md`, `CONTRIBUTING.md`, README.
- [x] Utgivelsene ligger i `.github/workflows-venter/` (kjører ikke). Bare `sjekk.yml` er aktiv, uten hemmeligheter.
- [ ] Gå gjennom koden for private adresser og navn (se «Før publisering»).

Under trinn 1 er de gamle repoene fortsatt kilden: endringer i `pi/` og `skjold/` gjøres der og hentes hit
med `bash scripts/hent-fra-gamle-repoer.sh`.

## Trinn 2 – bytte (når repoet er offentlig)

1. **Repoet er offentlig.** Docker-imagene bygges allerede herfra (`.github/workflows/docker.yml`):
   `ghcr.io/sebastiankristo/skjold/musikk` og `skjold/stack`. De gamle `skjold-musikk` (privat) og `glass-dash` brukes ikke lenger.
2. **Hent siste versjon** én gang til: `bash scripts/hent-fra-gamle-repoer.sh`. Fra nå av committes alt her.
3. **Hemmeligheter** inn i dette repoet (Settings → Secrets and variables → Actions), de samme som i de gamle:
   - Skjold-appen: `ASC_KEY_ID`, `ASC_ISSUER_ID`, `ASC_KEY_P8`, Android-nøkkelen, variabelen `APPLE_TEAM_ID`
   - Nettsiden og Skjold-hjem: Cloudflare-tokenet og konto-ID-en
   - Skjold Musikk: ferdig. TestFlight bruker de felles `ASC_KEY_ID`, `ASC_ISSUER_ID`, `ASC_KEY_P8` og `APPLE_TEAM_ID`, og
     Android den felles Android-nøkkelen
   - Skjoldlab og Kalender: TestFlight, Android og utgivelsen (`lab-release.yml`) bruker de felles hemmelighetene
     (`ASC_KEY_ID`, `ASC_ISSUER_ID`, `ASC_KEY_P8`, `APPLE_TEAM_ID` og `ANDROID_KEYSTORE_BASE64`/`_PASSORD`,
     `ANDROID_KEY_ALIAS`/`_PASSORD`). Den signerte IPA-en i utgivelsen er valgfri (`IOS_CERT_P12_BASE64`, `IOS_CERT_PASSWORD`,
     `IOS_PROFILE_BASE64`); uten dem lages bare den usignerte IPA-en og DMG-en
4. **Arbeidsflytene:** flytt filene fra `.github/workflows-venter/` til `.github/workflows/`. Sjekk at
   `musikk-*.yml` bruker stier under `musikk/` og `lab-*.yml` under `lab/`, og at taggene ikke kolliderer (`skjold-v*`, `app-v*`, `flasher-v*` for
   lydsystemet; Skjold Musikk bruker `musikk-android-latest` (taggen `ios-v*` brukes ikke lenger); Skjoldlab bruker `lab-v*`, `lab-android-latest` og
   `skjoldlab3d`).
5. **Pek alt hit** (søk etter `pult-forsterker` og `skjold-klang`):
   - `pi/update.sh`, `pi/install*.sh`, `pi/proxmox/skjold-lxc.sh` og daemonen (GitHub-repoet for oppdateringer)
   - Appene: oppdateringssjekken (GitHub Releases) i iOS, Android, web og Flasher
   - `install/proxmox.sh`: `REPO` til `skjold`
   - Nettsiden (nedlastingslenker), `hacs.json` / Home Assistant, Homey-appen, ESPHome-manifestene (`fastvare_kilde`)
   - [x] Skjold Musikk: Android-oppdateringen, `klang-update.sh`, `install-updater.sh`, `skjold-oppsett.sh`, docs
6. **Overgangsutgivelse i `pult-forsterker`**: en siste `skjold-v*` der oppdateringen bytter repo på enhetene
   (`git remote set-url` i `/opt/skjold-src`), så enhetene som er ute finner veien hit. Skjold Musikk-serverne som
   oppdaterer seg med git fra `skjold-klang` (`/opt/skjold-klang`), flyttes for hånd (`musikk/docs/proxmox.md`).
7. Lag første utgivelse herfra og sjekk at en enhet, appene og en Skjold Musikk-server oppdaterer seg.

## Trinn 3 – pensjonere

- README i `pult-forsterker` og `skjold-klang` erstattes med en lenke hit.
- Repoene arkiveres (Settings → Archive). Utgivelsene og historikken blir liggende og kan fortsatt lastes ned.

## Før publisering

Gå gjennom og rett i de gamle repoene (så det følger med neste henting), eller her etter trinn 2:

- Private IP-adresser og domener i dokumentasjon og eksempler (f.eks. standardserveren og plassholderne i `notat/src/App.jsx`, `notat/src/SettingsMore.jsx` og `notat/src/SettingsView.jsx`):
  bytt til eksempler.
- Skjold Musikk og Skjold Stack mangler lisensfil: velg lisens (resten av programvaren er MIT) og legg `musikk/` og
  `stack/` inn i `LISENS.md`. Skjold Stack bygger på Glance (sjekk Glance sin lisens for widgetene som er hentet derfra).
- Private IP-adresser og domener i `stack/` (README, `server.js`, `public/index.html`, `unraid/`, `truenas/`, `proxmox/`): bytt til
  eksempler direkte her (skjold er kilden for `stack/`).
- Sjekk at ingen nøkler eller tokens ligger i historikken til de gamle repoene før de blir offentlige
  (`git log -p | grep -i -E "token|secret|password"`), eller la dem forbli private og arkiverte.
- E-postadressen i dokumentasjonen skal være den offentlige kontakten (jemtlands@proton.me). Den private adressen står
  i dag i `skjold/flasher/package.json` (author), `skjold/HANDOFF.md` og `skjold/nettside/README.md`.

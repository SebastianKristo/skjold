# Arbeidsflyter som venter på overgangen

Utgivelsene (enhetene, Skjold-appen, Flasher, nettsiden og Skjold-hjem) kjører fortsatt fra `pult-forsterker`.
Her ligger de klare til trinn 2 i [docs/MIGRERING.md](../../docs/MIGRERING.md): da flyttes de til `.github/workflows/`
og hemmelighetene legges inn i dette repoet.

**Skjold Musikk** (fra `skjold-klang`) er ferdig flyttet (11.12.2026): `musikk-testflight.yml`, `musikk-testflight-status.yml`
og `musikk-android.yml` ligger i `workflows/`, og Docker-imaget bygges av `workflows/docker.yml`. Ingenting av Musikk venter her.

**Skjold Notat** (fra `notat-program`) er ferdig flyttet (12.12.2026): `notat-mac.yml`, `notat-android.yml`,
`notat-testflight.yml` og `notat-royktest.yml` ligger i `workflows/`, og Docker-imaget bygges av `workflows/docker.yml`.
Ingenting av Notat venter her.

`skriv-*.yml` (fra `latex-editor`) er ikke skrevet om ennå: stiene må få `skriv/` foran (`working-directory`, `paths`,
`context`) før de flyttes til `workflows/`.

**Android er allerede aktivt** for alle appene (se [docs/android.md](../../docs/android.md)): `workflows/skriv-android.yml` bygger Android-delen av
`skriv-mobile.yml`, som fortsatt ligger her for iOS og tagg-utgivelsene.

**Skjoldlab og Skjold Kalender** (`lab-*.yml`, fra `torskenes-verden`): nesten alt er flyttet til `workflows/`:
`lab-testflight.yml`, `lab-android.yml` (Android-delen av `lab-mobile.yml`), `lab-release.yml` (taggene `lab-vX.Y.Z`),
`lab-docker.yml` (`ghcr.io/sebastiankristo/skjold/lab` og `…/lab-oppdaterer`), `lab-docs.yml` (GitHub Pages under `/lab/`),
`lab-logos.yml`, `lab-backgrounds.yml` og `lab-skjoldlab3d.yml`. Her ligger fortsatt:
- `lab-mobile.yml`: iOS-sjekken (simulator og `HomelabTests`). Android-delen er i `lab-android.yml`.
- `lab-wiki.yml`: den kopierer `lab/docs/wiki/` inn i GitHub-wikien, og ville overskrevet `Home` og `_Sidebar` i
  skjold-wikien, som er felles for alt. Den må få egne sidenavn (f.eks. et `Lab-`-prefiks) før den flyttes.

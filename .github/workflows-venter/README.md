# Arbeidsflyter som venter på overgangen

Utgivelsene (enhetene, Skjold-appen, Flasher, nettsiden, Skjold-hjem og Skjold Musikk) kjører fortsatt fra
`pult-forsterker` og `skjold-klang`. Her ligger de klare til trinn 2 i [docs/MIGRERING.md](../../docs/MIGRERING.md):
da flyttes de til `.github/workflows/` og hemmelighetene legges inn i dette repoet.

`musikk-*.yml` kommer fra `skjold-klang` og er allerede skrevet om til stier under `musikk/`.

`skriv-*.yml` (fra `latex-editor`) og `notat-*.yml` (fra `notat-program`) er ikke skrevet om ennå: stiene må få
`skriv/` og `notat/` foran (`working-directory`, `paths`, `context`) før de flyttes til `workflows/`.

**Android er allerede aktivt** for alle appene (se [docs/android.md](../../docs/android.md)): `musikk-android.yml` er
flyttet til `workflows/`, og `workflows/skriv-android.yml` og `workflows/notat-android.yml` bygger Android-delen av
`skriv-mobile.yml` og `notat-release.yml`. De to ligger fortsatt her for iOS, Mac og tagg-utgivelsene.

**Skjoldlab og Skjold Kalender** (`lab-*.yml`, fra `torskenes-verden`): TestFlight er flyttet til
`workflows/lab-testflight.yml`, og `workflows/lab-android.yml` bygger Android-delen av `lab-mobile.yml`. `lab-mobile.yml`
ligger fortsatt her for iOS-sjekken (simulator og `HomelabTests`), og `lab-release.yml`, `lab-docker.yml`, `lab-docs.yml`,
`lab-wiki.yml` og de andre venter på trinn 2.

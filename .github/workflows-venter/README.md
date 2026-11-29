# Arbeidsflyter som venter på overgangen

Utgivelsene (enhetene, Skjold-appen, Flasher, nettsiden, Skjold-hjem og Skjold Musikk) kjører fortsatt fra
`pult-forsterker` og `skjold-klang`. Her ligger de klare til trinn 2 i [docs/MIGRERING.md](../../docs/MIGRERING.md):
da flyttes de til `.github/workflows/` og hemmelighetene legges inn i dette repoet.

`musikk-*.yml` kommer fra `skjold-klang` og er allerede skrevet om til stier under `musikk/`.

`skriv-*.yml` (fra `latex-editor`) og `notat-*.yml` (fra `notat-program`) er ikke skrevet om ennå: stiene må få
`skriv/` og `notat/` foran (`working-directory`, `paths`, `context`) før de flyttes til `workflows/`.

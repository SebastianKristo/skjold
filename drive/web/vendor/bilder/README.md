# Bildevisning i Drive

Docker bygger med `drive/` som kontekst. Vite pakker med fontene og gir dem
innholdsbaserte filnavn. Editor og stilark kommer fra Bilder 0.2.44.

Oppdater de felles filene fra roten av en full utsjekk.

```sh
cp bilder/app/public/material/shared/{editor.js,viewer.css} drive/web/vendor/bilder/shared/
cp bilder/app/public/material/assets/{0.woff2,1.woff2,logo.ttf} drive/web/vendor/bilder/assets/
```

`shared/viewer.js` er Drive-tilpasningen av viseren fra `bilder/web-m3`.
Den har egne handlinger for filer og prosjekter. Tilgangssjekker og koblingen
til Drive ligger i `src/views/Bildeverktoy.ts`. Kontroller at redigerte kopier
fortsatt havner i riktig mappe etter en oppdatering.

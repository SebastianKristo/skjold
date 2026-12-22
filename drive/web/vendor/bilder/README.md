# Bildevisning i Drive

Docker bygger med `drive/` som kontekst. Disse seks filene er en versjonert kopi fra
`bilder/web-m3` i commit `38494286`. Vite pakker dem med webappen og gir fontene
innholdsbaserte filnavn. Tilkoblingen til Drive ligger i `src/views/Bildeverktoy.ts`.

Oppdater fra roten av en full utsjekk etter å ha kontrollert at API-et fortsatt stemmer.

```sh
cp bilder/web-m3/shared/{viewer.js,editor.js,viewer.css} drive/web/vendor/bilder/shared/
cp bilder/web-m3/assets/{0.woff2,1.woff2,logo.ttf} drive/web/vendor/bilder/assets/
```

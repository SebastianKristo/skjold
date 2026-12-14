// Lager splash, favicon og merket i appen for alle fire variantene (Skjold Kontor, Dokument, Regneark og Presentasjon).
//   npm run icons
// Alt lages av kontor/merke/lag-merke.mjs (tegnes i Chromium med Playwright):
//   assets/splash-icon.png       flisen med runde hjørner og luft rundt
//   assets/favicon.png           web-eksporten
//   assets/merke.png             KontorMerke i src/ui.tsx
// Skjold Kontor havner i assets/, de andre i assets/<app>/ (samme mapper som i src/logikk/variant.ts).
// App-ikonet (hvit flis: assets/icon.png, adaptive-icon.png og adaptive-bakgrunn.png) lages av
// docs/produkter/logo/lag-hvite-ikoner.mjs, med samme hvite flis som de andre Skjold-appene.
await import('../../merke/lag-merke.mjs');

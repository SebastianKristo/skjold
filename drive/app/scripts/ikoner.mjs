// Lager splash, favicon og merket i appen.
//   npm run icons
// Alt lages av drive/merke/lag-merke.mjs (tegnes i Chromium med Playwright):
//   assets/splash-icon.png       flisen med runde hjørner og luft rundt
//   assets/favicon.png           web-eksporten
//   assets/merke.png             DriveMark i src/components/Brand.tsx
// App-ikonet (hvit flis: assets/icon.png, adaptive-icon.png og adaptive-bakgrunn.png) lages av
// docs/produkter/logo/lag-hvite-ikoner.mjs, med samme hvite flis som de andre Skjold-appene.
await import('../../merke/lag-merke.mjs');

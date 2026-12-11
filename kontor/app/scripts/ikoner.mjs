// Lager app-ikonet, det adaptive Android-ikonet (forgrunn og bakgrunn), splash, favicon og merket i appen for alle fire
// variantene (Skjold Kontor, Dokument, Regneark og Presentasjon).
//   npm run icons
// Alt lages av kontor/merke/lag-merke.mjs (tegnes i Chromium med Playwright):
//   assets/icon.png              flisen uten runde hjørner og uten gjennomsiktighet (iOS og Android runder selv)
//   assets/adaptive-icon.png     motivet alene, innenfor den trygge sonen (forgrunnen på Android)
//   assets/adaptive-bakgrunn.png bakgrunnen alene (bakgrunnen på Android)
//   assets/splash-icon.png       flisen med runde hjørner og luft rundt
//   assets/favicon.png           web-eksporten
//   assets/merke.png             KontorMerke i src/ui.tsx
// Skjold Kontor havner i assets/, de andre i assets/<app>/ (samme mapper som i src/logikk/variant.ts).
await import('../../merke/lag-merke.mjs');

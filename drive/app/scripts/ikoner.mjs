// Lager app-ikonet, det adaptive Android-ikonet (forgrunn og bakgrunn), splash, favicon og merket i appen.
//   npm run icons
// Alt lages av drive/merke/lag-merke.mjs (logoen har skygge og glans, så den tegnes i Chromium med Playwright):
//   assets/icon.png              flisen uten runde hjørner (iOS og Android legger på sine egne)
//   assets/adaptive-icon.png     motivet alene, innenfor den trygge sonen (forgrunnen på Android)
//   assets/adaptive-bakgrunn.png bakgrunnen alene (bakgrunnen på Android)
//   assets/splash-icon.png       flisen med runde hjørner og luft rundt
//   assets/favicon.png           web-eksporten
//   assets/merke.png             DriveMark i src/components/Brand.tsx
await import('../../merke/lag-merke.mjs');

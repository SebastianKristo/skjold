# KI MSH Homey

Dashbord-appen for Homey Pro (iPhone og iPad): samme dashbord som KI MSH for Home Assistant, med Homey som datakilde.
Bundle-ID `no.kristo.kimsh.homey`, navnet på hjemskjermen er «KI MSH Homey».

## Hvor koden ligger

Under overgangen er [`SebastianKristo/ki-msh`](https://github.com/SebastianKristo/ki-msh) kilden, som `notat-program`
for Notat. Appen er bygget av flere deler der, og de endres sammen:

| I ki-msh | Hva |
|---|---|
| `app-homey/` | Capacitor-appen, Homey-adapteren (`web/live-homey.js`) og byggeskriptene |
| `src/` | Kortene og popupene (felles med Home Assistant-utgaven) |
| `app/ios/`, `app/prototype/`, `app/web/native.js` | Det native iOS-prosjektet og runtime som appen kopierer |

Endringer gjøres i ki-msh. Denne mappen har bare det som trengs for å bygge og sende appen til TestFlight herfra.
Koden flyttes inn hit når overgangen gjøres (se `docs/MIGRERING.md`), slik som for Notat.

## TestFlight

Arbeidsflyten `.github/workflows/kimsh-testflight.yml` («KI MSH Homey – TestFlight»):

- Hver time ser den etter nye commits på `main` i ki-msh som rører appen. Finnes det, bygges appen og lastes opp.
- For hånd: Actions → «KI MSH Homey – TestFlight» → Run workflow (kryss av «tving» for å bygge samme commit på nytt).
- Gangen: `npm ci` og `npm run build` i `app-homey/`, `npm run native` (lager `ios/` fra `app/ios/`), `cap sync ios`,
  arkiv uten signering, eksport signert med Apples skybaserte distribusjonssertifikat, opplasting.
- Versjonen er versjonen til ki-msh (`package.json` på roten), byggnummeret er tidspunktet (ååMMddTTmm i norsk tid).
- «Hva du kan teste» lages av commit-meldingene i ki-msh siden forrige opplasting.

Hemmeligheter (de samme som de andre appene): `ASC_KEY_ID`, `ASC_ISSUER_ID`, `ASC_KEY_P8`, `APPLE_TEAM_ID`.
Valgfritt: `KI_HOMEY_CLIENT_ID`, `KI_HOMEY_CLIENT_SECRET` og `KI_HOMEY_CLIENT_REDIRECT` bygger inn Homey-kontoen
(Athom OAuth). Uten dem legges klienten inn i appen.

Første gang må appen finnes i App Store Connect. `scripts/testflight/forbered-app.mjs` registrerer bundle-ID-en selv,
men selve appen kan ikke lages med API-et: finnes den ikke, hopper arbeidsflyten over opplastingen og sier fra i
oppsummeringen. Lag den da for hånd i App Store Connect (Apper → + → Ny app, navn «KI MSH Homey», bundle-ID
`no.kristo.kimsh.homey`) og kjør arbeidsflyten på nytt. Ekstern testing: «TestFlight ekstern» med appen `kimsh`.

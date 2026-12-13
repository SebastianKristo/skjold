# Nyheter i Skjold Notat

Arket «Nytt i Skjold Notat» viser nyhetene i `src/nyheter.mjs` etter en oppdatering. Tegningene ligger i `src/Nyheter.jsx`.

| Felt | Verdi | Brukes |
|---|---|---|
| `id` | unik, endres aldri | lagres som sett på enheten (`marg:nyheter-sett`) |
| `versjon` | f.eks. `1.1` | øverst i tegningen: «Nytt i Skjold Notat 1.1» |
| `tittel`, `tekst` | kort norsk tekst | under tegningen |
| `illustrasjon` | navnet på en tegning i `Nyheter.jsx` | `skriveside`, `ki-oppsett` |
| `plattformer` | `[]` = overalt, ellers `ios` og lignende | `usette` i `nyheter.mjs` |

## Nyhetene

- `ki-gemini-claude` (overalt, tegningen `ki-oppsett`): Gemini Flash (gratis) og Claude kan settes opp under «Sett opp KI».
  Oppsettet ligger i `src/KiOppsett.jsx` og vises øverst i KI-innstillingene og i KI-arket når ingen modeller er satt opp.
- `ny-skriveside-iphone` (bare iPhone, tegningen `skriveside`): den nye skrivesiden.
- `skrivelinje-iphone` (bare iPhone, tegningen `skriveside`): skrivelinja over tastaturet. Knappene, fra venstre:
  + (sett inn, med kommentarer og «Alle blokker»), Spør Glimt (KI på blokken med markøren), bilde, lydnotat (tale til tekst
  via KI-møtenotater; skjult uten mikrofon), B (tekststil, avsnittsstil, liste, justering, farge, blokkmeny, angre og gjør om)
  og «legg bort tastaturet». Angre står som rund glassknapp (`data-glass="angre"`) til venstre for Del og ⋯.
  Håndtaket (seks prikker, `.skriv-handtak`) står til høyre på blokken med markøren. Alt ligger i `src/App.jsx` (nySkriv).

## Toppen: appvelgeren og profilbildet

Øverst til høyre (fanelinja på Mac og web, `nb-topp` på nettbrett) står appvelgeren («Skjold-tjenestene») og profilbildet
(`toppProfil` i `src/App.jsx`, `MyAvatar` med Skjold-ringen). Profilbildet drar ikke vinduet (`nodrag`).

- Mac og web: trykk åpner brukermenyen (`brukerValg`, samme som nederst i sidestolpen) under knappen, med navn og e-post øverst.
- Nettbrett: trykk åpner profilmenyen (`nbProfil`) til høyre (`nb-profilmeny fra-topp`). Logg ut står nederst.
- Appvelgeren (`src/skjold-appvelger.js`) lages av `scripts/appvelger/lag-appvelger.mjs`. Lista kommer fra
  `server/appvelger.js` (`SKJOLD_APPER`): nå også Glimt, Lab og Kalender. Kalender bruker Skjold Kalender, ellers `{lab}/kalender/`.

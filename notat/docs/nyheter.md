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

- `ios-mindre-toppknapper` (1.2.12) gir iPhone en 44 punkter høy knapperad. Del og ⋯ har hver 48 punkter i bredden.

- `android-skrivefelt` (1.2.11) åpner siden øverst på telefon, viser begge skrivefeltene på tomme sider og holder markøren innenfor det synlige arket.

- `ios-kompakt-sidemeny` (1.2.10) åpner ⋯-menyen i øvre høyre hjørne på iPhone. Undermenyene har ekstra plass til søk og lange valg.

- `ios-glass-innstillinger` (1.2.8) bruker systemets Liquid Glass for Tilbake og Ferdig når innstillingsarket er på plass. Eldre systemer beholder de vanlige knappene.

- `ios-behold-tekst` (1.2.7) leser feltet før et trykk utenfor på iOS. En tom avlesning ved fokusskifte eller synk sletter ikke innhold. Vanlige skrive- og slettehendelser lagres som før.

- `mobil-innstillinger` (1.2.6) samler profil, synkstatus og søk øverst. Trykk på profilen for å åpne Min konto. Servergruppen er fortsatt for administratorer.

- `ios-dra-oppdater` (1.2.5) viser en liten indikator over innholdet under dra ned på iPhone og iPad. VoiceOver får tekststatus. «Reduser bevegelse» slår av rotasjon og fjæring.

- `mac-bakgrunn-og-ikoner` (1.2.4, Mac) gir mørkt ark og en lysere, tett sidestolpe i mørk modus. Topplinjen har større ikoner og klikkeflater.

- `synk-og-blokkvalg` (1.2.3): Notat henter endringer ved vindusfokus, gjenåpning og gjenopprettet nett. På iPhone, iPad og Android kan du dra ned øverst i hovedvisningen for å oppdatere. Pil opp og ned går mellom tekstblokker ved første og siste linje. Dra med musa over flere avsnitt og bruk ⌘C eller Ctrl+C for å kopiere ren tekst med linjeskift.
  Delte sider prøver å sende kladder på nytt mens appen er åpen. Vent på lagring før du avslutter appen.

- `tryggere-kontobytte` (1.2.2): Egne notater, usendte endringer, faner og KI-samtaler skilles per server og konto. En eldre lokal kopi knyttes bare til en eksisterende innlogget økt når serveren har bekreftet brukeren. Kopier uten kjent eier beholdes lokalt, men åpnes ikke automatisk. Appen varsler hvis lokal lagring feiler.

- `skriving-blir-staende` (1.2.1, overalt, tegningen `skriveside`): teksten forsvant og markøren hoppet ut av feltet mens
  du skrev. Årsaken: `Editable` skrev teksten fra appen inn i feltet etter hver tegning, også med fokus. Tekst iPhone hadde
  lagt i feltet uten en input-hendelse (autokorrektur, ordforslag, diktering), ble da skrevet over, og markøren havnet
  først i feltet. Nå er feltet fasiten mens det har fokus (`src/feltSynk.mjs`, `test/feltSynk.test.mjs`): tekst fra appen
  skrives bare inn når den er endret utenfra (angre, tekststil, Enter, en annen enhet), og markøren blir stående.
  Henting og lagring i `src/synk.mjs` går heller ikke samtidig lenger (versjonen kunne gå bakover og gi 409).
- `ki-gemini-claude` (overalt, tegningen `ki-oppsett`): Gemini Flash (gratis) og Claude kan settes opp under «Sett opp KI».
  Oppsettet ligger i `src/KiOppsett.jsx` og vises øverst i KI-innstillingene og i KI-arket når ingen modeller er satt opp.
- `ny-skriveside-iphone` (bare iPhone, tegningen `skriveside`): den nye skrivesiden.
- `skrivelinje-iphone` (bare iPhone, tegningen `skriveside`): skrivelinja over tastaturet. Knappene, fra venstre:
  + (sett inn, med kommentarer og «Alle blokker»), Spør Glimt (KI på blokken med markøren), bilde, lydnotat (tale til tekst
  via KI-møtenotater; skjult uten mikrofon), B (tekststil, avsnittsstil, liste, justering, farge, blokkmeny, angre og gjør om)
  og «legg bort tastaturet». Angre står som rund glassknapp (`data-glass="angre"`) til venstre for Del og ⋯.
  Håndtaket (seks prikker, `.skriv-handtak`) står til høyre på blokken med markøren. Alt ligger i `src/App.jsx` (nySkriv).

## Angre på skrivesiden (iPhone)

Angrestegene lages i `src/angre.mjs` (testet i `test/angre.test.mjs`). Før var alt du skrev uten en pause på over ett
sekund, ett steg. På en ny side tømte da ett trykk på angre hele siden. Blokken med markøren forsvant, tastaturet gikk ned,
og angreknappen og «Gjør om» (under B) forsvant med den. Nå begynner et nytt steg når:

| Når | Verdi | Brukes |
|---|---|---|
| Pause i skrivingen | `PAUSE_MS` = 1000 ms | `nyttSteg` |
| Langt steg i samme felt | `MAKS_MS` = 4000 ms | `nyttSteg` |
| Annet felt (tittelen eller en annen blokk) | `feltFor` | `nyttSteg` |
| Blokker lagt til, fjernet eller flyttet (Enter, slett, dra) | `feltFor` gir `blokker` | `nyttSteg` |

Forsvinner blokken med markøren i et angresteg, flytter `tilSteg` i `src/App.jsx` markøren først til blokken foran
(`feltEtterSteg`), ellers til tittelen (`data-tittel`). Da blir tastaturet oppe, og angre og gjør om står der fortsatt.
Et felt som mister fokus, lagrer teksten som står i det (`lagreRest` i `Editable`), også etter `compositionend`.

## Toppen: appvelgeren og profilbildet

Øverst til høyre (fanelinja på Mac og web, `nb-topp` på nettbrett) står appvelgeren («Skjold-tjenestene») og profilbildet
(`toppProfil` i `src/App.jsx`, `MyAvatar` med Skjold-ringen). Profilbildet drar ikke vinduet (`nodrag`).

- Mac og web: trykk åpner brukermenyen (`brukerValg`, samme som nederst i sidestolpen) under knappen, med navn og e-post øverst.
- Nettbrett: trykk åpner profilmenyen (`nbProfil`) til høyre (`nb-profilmeny fra-topp`). Logg ut står nederst.
- Appvelgeren (`src/skjold-appvelger.js`) lages av `scripts/appvelger/lag-appvelger.mjs`. Lista kommer fra
  `server/appvelger.js` (`SKJOLD_APPER`): nå også Glimt, Lab og Kalender. Kalender bruker Skjold Kalender, ellers `{lab}/kalender/`.

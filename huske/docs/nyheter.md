# Nyheter i Skjold Huske

## 1.1.1 – 14.12.2026 · Favoritter i appvelgeren

- **Appvelgeren** (rutenettet øverst til høyre) har fått «Favoritter» øverst, i et eget, varmt panel. Blyanten slår på
  redigering: trykk for å fjerne eller legge til, flytt med pilene eller dra. Uten eget valg er favorittene de seks første
  tjenestene som kan åpnes. Valget lagres i nettleseren. Resten av tjenestene står under.
- Konto har fått et eget ikon i Skjold-stil.

## 1.1.0 – 14.12.2026 · Google Tasks og Påminnelser

- **Google Tasks:** koble Google-kontoen din under Innstillinger, så synkes listene begge veier: tittel, notat, dato, ferdig,
  rekkefølge, underoppgaver og slettinger. Klokkeslett, prioritet, flagg og tagger blir i Huske. Synk hvert 5. minutt og
  med en gang du endrer noe, «Synk nå» og «Koble fra». Oppsett: [google-tasks.md](google-tasks.md).
- **Administratoren** legger inn Google-klienten i Innstillinger (lagres kryptert) eller med `HUSKE_GOOGLE_CLIENT_ID` og
  `HUSKE_GOOGLE_CLIENT_SECRET`. Innstillingene viser den nøyaktige redirect-adressen til Google Cloud Console.
- **Påminnelser:** serveren husker koblingen mellom påminnelser og oppgaver (`/api/huske/eksterne`), så Apple-appen ikke lager
  duplikater på flere enheter.

## 1.0.0 – 14.12.2026 · Egen container

- Skjold Huske er en egen tjeneste med eget Docker-image (`ghcr.io/sebastiankristo/skjold/huske`, port 8383), egne brukere og egen database.
- «Sett opp med Skjold» første gang: godkjenn en kode på hjem.skjold-lab.com/koble, så er du administrator. Huske får adressen huske.skjold-lab.com.
- «Logg inn med Skjold» og passord, i nettleseren og i appene.
- Alt fra Huske i Skjoldlab er med: lister, grupper, deling i sanntid, egen rekkefølge, «Skriv som du snakker», påminnelser med Utsett og Ferdig, steder og Home Assistant.
- «Flytt fra Skjoldlab» i Innstillinger henter listene og oppgavene dine. Eksport og import av fil.
- Konto og sikkerhet: navn, passord og appene som er logget inn. Administratoren legger til brukere.

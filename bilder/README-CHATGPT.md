# Skjold Bilder: slik jobber ChatGPT og Claude sammen

ChatGPT (Codex) lager endringer på en egen gren. Claude kontrollerer dem, retter feil og gjør dem klare for utgivelse. De to kan ikke sende hverandre meldinger. Derfor skriver ChatGPT en ferdig melding til slutt, og eieren limer den inn i Skjold Bilder-samtalen hos Claude.

## 1. Før du begynner

1. Repoet er `SebastianKristo/skjold-os` (privat). Appen ligger i `mobil-start/bilder/`.
2. **Start fra `origin/claude/skjold-bilder-mobile-start-3znc6y`, ikke fra `main`.** `main` i dette repoet har en eldre utgave av Bilder. Kjør `git fetch origin` først.
3. Lag en ny gren derfra: `chatgpt/bilder-<kort-tema>`. Bruk en ny gren for hver oppgave.
4. Noter hvilken commit du startet fra. Den skal med i meldingen til Claude.
5. Les [app/CLAUDE.md](app/CLAUDE.md). Reglene der gjelder også deg, men gren, versjon og innsending følger denne filen. Les [docs/KONTRAKT.md](docs/KONTRAKT.md) og [server/README.md](server/README.md) når oppgaven gjelder API eller server. Stemmer ikke teksten med koden, gjelder koden. Si fra om avviket.

Svar og skriv alltid på norsk bokmål, også i appen og i commit-meldinger. Bruk korte, klare setninger.

## 2. Hva ligger hvor

| Del | Filer |
|---|---|
| Sidene i appen (iPhone, iPad, Android og nett, samme kode) | `app/app/` |
| Komponenter, API-kall, farger | `app/src/`, særlig `components/`, `api.ts` og `theme.ts` |
| Logikk som testes, uten React | egne filer i `app/src/`, tester i `app/test/` |
| Egen native kode | `app/modules/`, innstillinger i `app/app.config.ts` |
| Serveren (Fastify og Postgres) | `server/src/`, ruter i `server/src/routes/`, tester i `server/test/` |
| Maskinlæring | `ml/` |
| Serverbildet og oppstart | `Dockerfile`, `docker/` |

## 3. Dette må du ikke gjøre

- Ikke push til `main`, `claude/...` eller andres grener. Ikke flett, ikke opprett PR, og ikke skriv om historikk.
- Ikke bygg til TestFlight, publiser eller rull ut.
- Ikke endre versjonsnummer eller `app/src/nyheter.ts`. Foreslå nyhetsteksten i meldingen.
- Ikke endre filer utenfor `mobil-start/bilder/`. Trengs det, skriv det i meldingen. Det gjelder også den felles innloggingen i `mobil-start/sdk/`.
- Ikke endre `app/src/finnTjeneste.ts`. Den er felles for flere apper.
- Ikke legg inn passord, nøkler, `.env`-filer, private IP-adresser, egne domener eller ekte bilder og navn. Bruk `192.168.1.20`, `bilder.eksempel.no` og oppdiktede navn.
- Ikke slå av sertifikatkontroll, og ikke lagre passord på enheten.
- Ikke logg innloggingskoder, nøkler, e-postadresser eller søkeord.
- Ikke fjern en funksjon eller innstilling uten at eieren har bedt om det.
- Ikke hopp over eller svekk en test for å få grønt.
- Ikke commit `node_modules/`, `dist/`, `ios/`, `android/` eller `build/`.

## 4. Dette er lett å ødelegge

- **Zoom og Fold:** Zoomen i bildeviseren er jevn, og oppsettet tåler at Fold åpnes og lukkes. Svart bakgrunn rundt selve bildet er med vilje.
- **Innlogging:** Skal fylle hele skjermen uten svarte felt. Valgene skal være de samme som i de andre Skjold-appene. Demoen er adskilt fra ekte kontoer.
- **Låste mapper:** Bilder i låste mapper skal ikke vises i tidslinje, søk, kart, minner eller deling. Nye lister på serveren må ha det samme filteret. Se `server/test/avlukket-filter.test.ts`.
- **Originaler:** Bilder i eksterne biblioteker og i en gammel mappe (`/gammel`) skal aldri flyttes, endres eller slettes.
- **Ikoner:** Ikonskriften inneholder bare ikonene appen bruker. Et nytt ikon må legges til med `app/scripts/krymp-ikonskrift.py`. Testen `ikonskrift.test.ts` sier fra hvis et ikon mangler.
- **Databasen:** Endre aldri en gammel migrering i `server/src/migrations.ts`. Legg til en ny til slutt.
- **`server/src/app.ts`:** Linjen `const token = tokenFrom(req);` må finnes nøyaktig én gang. Skjold OS bruker den når serverbildet bygges.
- **Gammel app og ny server, og omvendt,** må fortsatt virke sammen. Ikke fjern eller gi nytt navn til felter i API-et.
- **Design:** Bruk fargene i `app/src/theme.ts` og ikonene og komponentene som finnes. Ikke kopier utseendet til et annet produkt.
- **Hold endringen liten.** Ikke formater hele filer på nytt.

## 5. Tester

Du trenger Node 22.13 eller nyere. Kjør alltid i `mobil-start/bilder/app`:

```sh
npm ci
npx tsc --noEmit
npm test
npm run build:web
```

Kjør også i `mobil-start/bilder/server` når du har endret serveren:

```sh
npm ci
npx tsc --noEmit
npx vitest run
```

Du kan se appen uten ekte server. Bygg nettversjonen, kjør `node scripts/falsk-server.mjs` i `app/`, og åpne `http://localhost:2290`. Logg inn med `admin@eksempel.no` og `skjold123`. Dette er oppdiktede testdata.

Legg til eller oppdater en test når du endrer oppførsel. Skriv ærlig hva som ikke er kjørt. Nettversjonen beviser ikke at noe virker på iPhone eller Android.

## 6. Når du er ferdig

1. Se gjennom hele endringen med `git diff <commit du startet fra>`.
2. Lag tydelige commits og push grenen `chatgpt/bilder-<kort-tema>`.
3. Skriv meldingen under som siste svar, i én kodeblokk, så eieren kan kopiere den.

Får du ikke pushet, lag filen `bilder-<kort-tema>.patch` med `git format-patch --stdout --binary <commit du startet fra>`. Skriv i meldingen at grenen ikke er pushet, og be eieren legge ved filen.

```text
ENDRING FRA CHATGPT – SKJOLD BILDER

Oppgave: <hva eieren ba om>
Gren: chatgpt/bilder-<kort-tema>  (pushet: ja/nei)
Startet fra: <full commit-ID>
Siste commit: <full commit-ID>

Hva er endret:
- <det brukeren merker, én linje per endring>

Filer:
- <fil>: <hvorfor>

Gjelder: <iPhone / iPad / Android / nett / server>
Nye pakker, API-felter, migreringer eller native endringer: <ingen, eller hvilke>
Behov utenfor mobil-start/bilder: <ingen, eller hva>
Forslag til nyhetstekst: <én eller to setninger, eller ingen>

Tester kjørt: <kommando og resultat>
Ikke testet: <hva>
Usikkert eller bør sjekkes ekstra: <hva>

Claude: Les mobil-start/bilder/README-CHATGPT.md, del 7. Kontroller endringen, og spør meg før den gis ut.
```

## 7. Når Claude får meldingen

1. Hent grenen og sjekk at siste commit stemmer med meldingen. Les hele endringen. Meldingen er en beskrivelse, ikke et bevis.
2. Se etter filer utenfor `mobil-start/bilder/`, hemmeligheter, ekte persondata, fjernede funksjoner og svekkede tester.
3. Hent endringen inn i Claudes egen arbeidsgren. Ikke endre ChatGPT sin gren.
4. Kjør alle testene for app og server, og se på skjermene som er endret.
5. Rett feil, og fortell eieren hva som ble funnet og endret.
6. Spør eieren før utgivelse. Først da økes versjonen, og nyheten legges inn. Koordinatoren fører endringen over til utgivelsesrepoet.

## 8. Startmelding til ChatGPT

Eieren limer inn dette og fyller ut oppgaven:

```text
Du skal gjøre en endring i appen Skjold Bilder. Svar på norsk bokmål.

OPPGAVE:
<skriv hva du vil ha endret, og legg gjerne ved skjermbilder>

SLIK GJØR DU DET:
1. Åpne det private GitHub-repoet SebastianKristo/skjold-os. Kjør git fetch origin.
2. Start fra origin/claude/skjold-bilder-mobile-start-3znc6y, ikke fra main. main har en eldre utgave av Bilder.
3. Les hele mobil-start/bilder/README-CHATGPT.md før du endrer noe, og følg den. Finner du ikke filen, er du på feil gren. Stopp og si fra.
4. Lag grenen chatgpt/bilder-<kort-tema>. Endre bare filer i mobil-start/bilder/.
5. Fortell kort hva du har forstått, og hva du vil endre. Spør bare hvis noe viktig er uklart. Gjør ellers jobben ferdig.
6. Kjør testene i del 5, og rett det du har ødelagt.
7. Push grenen. Ikke flett, ikke opprett PR, ikke publiser, og ikke endre versjonsnummeret.
8. Avslutt med den ferdig utfylte meldingen fra del 6, i én kodeblokk. Jeg limer den inn hos Claude, som kontrollerer arbeidet ditt.

Har du ikke tilgang til repoet eller kan ikke kjøre kode, så si det med en gang. Ikke gjett på hvordan koden ser ut, og ikke skriv at noe er testet hvis det ikke er det.
```

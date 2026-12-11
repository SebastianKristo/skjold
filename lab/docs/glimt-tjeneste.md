# Glimt-tjenesten: samme Glimt i Skjold Glimt og Skjoldlab

Skjold Glimt (chat-appen i `skjold`-repoet, `glimt/`) og Glimt i Skjoldlab er samme Glimt for brukere som kobler dem sammen.
Skjoldlab er kilden: minnet, samtalene og personligheten bor her. Skjold Glimt har sitt eget utseende, men leser og skriver
rett i Skjoldlab. Det finnes bare én kopi.

Uten kobling er Skjold Glimt som før: egne samtaler, og Ollama gjennom [Ollama-inngangen](ollama-inngang.md) eller direkte.

## Hvem eier hva

| Del | Eier | Hvor |
|---|---|---|
| Minnet (AI-minnet og «Glimt husker») | Skjoldlab | `ai_memory43`, `glimt_memory` |
| Samtalene | Skjoldlab | Chat (`hl_chats`). Nye samtaler fra Skjold Glimt havner i mappen **Skjold Glimt** |
| Personligheten (figur og tone) | Skjoldlab | Glimt-innstillingene og personligheten per bruker |
| Modellen og køen | Skjoldlab | AI-gaten, prioriteten «ekstern» (under Skjoldlabs egne kall) |
| Utseendet, innloggingen og egne samtaler uten kobling | Skjold Glimt | `glimt/` i `skjold`-repoet |

## Slik kobler brukeren

1. **Admin** gir tjenestenøkkelen til Skjold Glimt rettigheten **Glimt for brukere**: Innstillinger → Glimt og AI → AI →
   Tjenester → Skjold-tjenester → «Slå på Glimt for brukere». Nøkkelen er den samme som Skjold Glimt bruker mot Ollama-inngangen.
2. **Brukeren** slår på **La Skjold Glimt bruke Glimt-minnet og samtalene mine** under Innstillinger → Konto og sikkerhet →
   Skjold Glimt. Det er av som standard, og gjelder bare brukeren selv.
3. I Skjold Glimt: Innstillinger → **Glimt i Skjoldlab** → «Koble til».
   - Har brukeren koblet **Skjold-kontoen** sin i Skjoldlab (Konto og sikkerhet → Skjold-konto), kjenner Skjoldlab igjen
     Skjold-kontoen Skjold Glimt er logget inn med (`sub`). Da trengs ingen kode.
   - Ellers: trykk **Lag kode** i Skjoldlab og skriv koden (8 tegn, gyldig i 10 minutter, én gang) inn i Skjold Glimt.

Brukeren ser koblingene under Konto og sikkerhet → Skjold Glimt og kan fjerne dem. Slås samtykket av, avvises Skjold Glimt
med en gang.

## Tilgang

Hvert kall til `/api/ai/glimt-tjeneste` sjekker alt på nytt:

1. `Authorization: Bearer skl_…`: en tjenestenøkkel med rettigheten **Glimt for brukere**. Uten nøkkel eller med feil nøkkel: 401.
   Nøkkel uten rettigheten: 403 `{rett:false}`.
2. `X-Skjold-Glimt-Lenke: sgl_…`: lenken til én bruker, laget med `POST /koble`. Bare SHA-256 av lenken lagres. Lenken er bundet
   til nøkkelen den ble laget med; en annen nøkkel får 401.
3. Brukeren finnes, samtykket er på (ellers 403 `{samtykke:false}`), og for en lenke laget med Skjold-kontoen: kontoen er
   fortsatt koblet til den samme brukeren.

Brukeren kommer bare fra lenken, aldri fra en id i forespørselen. Ingen kall kan nå en annen bruker. Mislykkede koblinger telles
per nøkkel (maks 10 per 10 minutter), og svarene følger nøkkelens grense per minutt.

## Personvern: dette sendes aldri

Regelen «Finansdata forlater aldri huset» gjelder fullt ut. Skjold Glimt regnes som utenfor Skjoldlab, så filteret i
`server/glimt/tjeneste/filter.js` holder tilbake:

- **Minne** om økonomi (konto, lønn, lån, gjeld, budsjett, kort, skatt, regninger, beløp i kroner, kontonumre), helse (lege,
  diagnose, medisin, psykolog, terapi, sykdom …) og hemmeligheter (passord, PIN, personnummer). Også alt med kilde Økonomi eller
  Helse, og «Glimt husker»-navn av typen lege, tannlege, fysio, optiker og psykolog.
- **Samtaler** i Økonomi-personaen, systemsamtaler (kvitteringer og skanninger), samtaler som har brukt Økonomi-, Helse- eller
  Mine data-verktøy, og samtaler der en melding fra Skjoldlab er sensitiv. Meldinger som kom fra Skjold Glimt, er allerede der og
  teller ikke.
- **Verktøy** brukes aldri i svar til Skjold Glimt: ikke Økonomi, Helse, Mine data, kalender eller nett. Glimt sier at brukeren
  kan åpne Skjoldlab for det.

Det som holdes tilbake, finnes fortsatt i Skjoldlab. Skjold Glimt får 404 på det, og `GET /minne` sier bare hvor mange punkter
som er holdt tilbake. Skriver brukeren noe sensitivt i Skjold Glimt («husk at lønna er …»), lagres det i Skjoldlab, men vises ikke
tilbake i Skjold Glimt.

Filteret er med vilje strengt. Et ord som «lege» i «legende» holder tilbake et punkt for mye, aldri ett for lite.

## Svarene

`POST /samtaler/:id/svar` bygger konteksten i Skjoldlab: Glimt-personligheten (figur og tone), dagens dato i Oslo og det
filtrerte minnet. Historikken er samtalen i Chat. Modellen er brukerens lokale modell for Chat (aldri sky), innenfor nøkkelens
modelliste. Kallet går gjennom `server/ai/gate.js` med prioriteten «ekstern», og står i AI → Jobber som «Skjold Glimt · …».
«Husk at …» blir et punkt i AI-minnet med kilden «Skjold Glimt» før svaret lages.

Svaret strømmer som NDJSON med de samme hendelsene som Skjold Glimt bruker selv:

```
{"t":"bruker","melding":{…}}          brukerens melding (handling «ny»)
{"t":"start","melding":{…},"modell":"…"}
{"t":"ko","status":"venter","plass":2} mens kallet venter i køen
{"t":"ko","status":"i_gang","kald":true}   kald = modellen lastes inn («Laster inn modellen …»)
{"t":"tekst","d":"…"}                  biter av svaret
{"t":"ferdig","melding":{…}}           eller {"t":"feil","feil":"…","melding":{…}}
{"t":"tittel","tittel":"…"}            første melding i en ny samtale
```

Svaret lagres i samtalen i Skjoldlab, så det vises i Chat med en gang.

## API

Montert på `/api/ai/glimt-tjeneste`. Alle kall krever nøkkelen; alle unntatt `POST /koble` krever også lenken.

| Metode | Sti | Hva |
|---|---|---|
| POST | `/koble` | `{sub}` eller `{kode}`, valgfritt `glimtBruker` → 201 `{lenke, via, bruker:{navn}}`. 404 ukjent Skjold-konto, 403 feil kode eller uten samtykke |
| DELETE | `/koble` | Fjerner lenken i forespørselen |
| GET | `/meg` | `{bruker:{navn}, glimt:{navn, figur, tone}, figurer[], toner[]}` |
| PATCH | `/meg` | `{figur?, tone?}` (`off`, `little`, `full`) |
| GET | `/minne` | `{punkter:[{id, tekst, kilde, opprettet, endret, bareLes?}], holdtTilbake}`. `m…` er AI-minnet, `g…` er «Glimt husker» |
| POST | `/minne` | `{tekst}` → 201 `{punkt}`, eller `{holdtTilbake:true}` når teksten er sensitiv |
| PATCH | `/minne/:id` | `{tekst}` (bare `m…`) |
| DELETE | `/minne/:id` | Sletter i Skjoldlab |
| GET | `/samtaler` | `{samtaler:[{id, tittel, modell, festet, mappe, kilde, opprettet, endret}]}`. `kilde` er `Skjold Glimt` eller `Skjoldlab` |
| POST | `/samtaler` | `{tittel?}` → 201, i mappen «Skjold Glimt» |
| GET | `/samtaler/:id` | `{samtale, meldinger:[{id, rolle:'bruker'|'assistent', innhold, modell, opprettet, …}]}` |
| PATCH | `/samtaler/:id` | `{tittel?, festet?}` |
| DELETE | `/samtaler/:id` | Sletter samtalen i Skjoldlab |
| POST | `/samtaler/:id/svar` | `{innhold}` eller `{handling:'pa-nytt'}` → NDJSON (over). 409 når et svar allerede skrives |
| POST | `/samtaler/:id/stopp` | Stopper svaret som skrives |

For brukeren selv (økt eller app-token, alltid egen bruker; endringer ikke under «Logg inn som»):

| Metode | Sti | Hva |
|---|---|---|
| GET | `/api/me/skjold-glimt` | `{samtykke, skjoldKonto, lenker[], synlige, holdtTilbake}` |
| PUT | `/api/me/skjold-glimt` | `{samtykke: bool}` |
| POST | `/api/me/skjold-glimt/kode` | → 201 `{kode:'ABCD-EFGH', utloper}` (krever samtykke) |
| DELETE | `/api/me/skjold-glimt/lenker/:id` | Fjerner en kobling |

Skjold-kontoen per bruker (`/api/me/skjold-konto`) står i [skjold-cloud.md](skjold-cloud.md#skjold-kontoen-per-bruker).

## Filene

| Fil | Hva |
|---|---|
| `server/glimt/tjeneste/api.js` | Rutene for Skjold Glimt, konteksten og strømmingen |
| `server/glimt/tjeneste/filter.js` | Hva som holdes tilbake |
| `server/glimt/tjeneste/lenker.js` | Samtykket, kodene og lenkene (`glimt_tjeneste_lenker`, `glimt_tjeneste_koder`) |
| `server/glimt/tjeneste/bruker.js` | `/api/me/skjold-glimt` |
| `server/cloud/konto.js` | Skjold-kontoen per bruker |
| `public/js/settings-skjold-glimt.js` | Radene under Konto og sikkerhet |
| `test/glimt-tjeneste.test.js`, `test/skjold-konto.test.js` | Testene |

## Åpne spørsmål

- Skal Skjold Glimt også kunne bruke verktøy som ikke er sensitive (vær, nett)? Nå brukes ingen verktøy, så svarene kan bare
  bygge på samtalen og minnet.
- Skal en egen scope i Skjold Cloud (`glimt.bruker`, fra Skjold Glimt til Skjoldlab) erstatte tjenestenøkkelen? Da kunne Skjold
  Glimt vise at brukeren selv har godkjent tilgangen i Skjold Cloud. Det krever en endring i Skjold Cloud.

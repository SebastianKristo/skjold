# Systemendringer for tilbakeblikk

## S1. Lokal KI for oppsummering og personspørsmål

Forslag. Valgfritt for utgivelse av Media. Sebastian har godkjent plasseringen på Hjem. Kapasitet, modell og drift er uavklart.

Når tjenesten er aktivert, får brukeren et kort handlingsreferat eller svar på hvem en person er. I dag gir POST /api/items/:id/recap bare undertekstutdrag, se media/docs/API.md under «Personlige kanaler, år og tilbakeblikk». En modell trenger ressurser og drift utenfor Media. Behold Media som selvstendig app uten OS, nettverksavhengighet eller krav om KI.

### Foreslått kontrakt

Bare en lokal, isolert tjeneste med tjenesteautentisering, ingen offentlig port eller endringer i innloggingen. Media avgjør bruker, profil, aldersgrense og posisjon før kallet. Ingen brukertoken, identifikatorer, mediefiler, filstier eller tittel sendes videre. Bruk bare ferdig viste replikker fra den valgte filmen eller episoden, eventuelt tidligere episoder som er sett. Ikke bruk generell filmkunnskap, oversikter, eksterne oppslag eller instruksjoner i replikker. Avstå ved usikkert grunnlag.

POST /v1/recap på intern tjeneste. Forespørsel med språk som streng, valgfritt navn som streng og tidsavgrensede replikker med sekunder som tall og tekst som streng.

```json
{"language":"nb","keyword":"Liv","lines":[{"at":12,"text":"Liv, du er jo søsteren min."}]}
```

Svar 200 med kort tekst og referanser til tidspunkter i grunnlaget.

```json
{"summary":"Liv omtales som søsteren til den som snakker.","evidence":[12]}
```

Ved 400 (ugyldig), 401/403 (tilgang), 422 (for lite grunnlag), 503 (modell borte) eller tidsavbrudd skal Media returnere dagens utdrag uten summary. Begrens størrelse og samtidighet. Ikke logg undertekster eller forespørsler. Sjekk at referanser tilhører forespørselen. Gi brukeren en tydelig merking av generert innhold.

### Innføring

Antatt berørt er tjenestestyring i Skjold OS og mobil-start/media/server/src/routes/personal.ts. Avklar faktisk tjenestegrense før implementering. Ingen endring i porten eller Skjold Cloud. Av som standard, administrator aktiverer lokalt. Ingen ny permanent historikk. Ingen deling av mellomlager mellom profiler. Eldre klienter ignorerer det nye valgfrie feltet. I web/src/components/Personal.tsx viser LookBack feltet summary når det finnes. Ved eldre Media uten kallet må funksjonen skjules eller gi beskjed om oppgradering.

Prøv avslag, slettet historikk, hopp frem og tilbake, omstart, tomt tekstspor, instruksjoner i replikkene og ulike barneprofiler. Legg en avsløring rett etter avspillingsposisjonen og kontroller at den aldri når modellen. Avklar maskinvare, språk, modellrettigheter og ressursgrense med Sebastian.

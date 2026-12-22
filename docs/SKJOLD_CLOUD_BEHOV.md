# Hva trenger appene fra Skjold Cloud?

Her kan alle som jobber med Skjold melde inn behov, avklare hva Cloud skal levere og følge arbeidet frem til det er testet i appen.

## Slik bruker vi listen

1. **Appen** leser siste versjon på `main` og søker etter samme behov i listen og åpne pull requests. Legg til appens navn og krav i en eksisterende sak hvis behovet er felles.
2. **Ved et nytt behov** kopierer du malen til slutten av «Åpne saker». Bruk en unik ID, for eksempel `drive-20261221-domenebytte`. Skriv hva som stopper opp, og hvordan løsningen kan testes.
3. **Skjold Cloud** svarer i samme sak med dato, beslutning, eventuelle avklaringer og lenke til API-dokumentasjon eller kode. Oppgi hvilken versjon som trengs, og hvordan eldre klienter påvirkes. Sett status til `Klar for test` når løsningen kan prøves.
4. **Appen** tester, fører resultatet i saken og melder fra om feil. Flytt hele saken til «Ferdige saker» når alle berørte apper har bekreftet at det virker.

Bruk statusene `Ny`, `Trenger avklaring`, `Under arbeid`, `Klar for test` og `Ferdig`. Oppdater via en avgrenset pull request. Bevar andres endringer ved samtidige oppdateringer. Del saks-ID og lenke i chatten. Filen sender ingen automatisk beskjed til andre chatter.

**Personvern og selvhosting** Bruk fiktive eksempler. Utelat personopplysninger, private domener, IP-adresser, nøkler, passord, autentiseringskoder og rålogger. Hver installasjon bruker egne kontoer, data og domene. Beskriv hvem som skal få tilgang, og hvordan vi kontrollerer at andre brukere og installasjoner holdes adskilt.

Se også [selvhosting og kontosøknader](SELVHOSTING.md) og [Logg inn med Skjold](logg-inn-med-skjold.md).

## Mal

```markdown
### <app-ÅÅÅÅMMDD-kortnavn> – <kort tittel>

- **Status** Ny
- **App og plattform** <navn, iOS, Android, web eller annet>
- **Dato og prioritet** <ÅÅÅÅ-MM-DD, blokkerer utgivelse eller kan vente>
- **Behov** <hva prøver brukeren å gjøre, og hva mangler i dag?>
- **Ønsket støtte fra Cloud** <funksjon, data eller API og nødvendige rettigheter>
- **Test** <konkrete steg og forventet resultat, inkludert tilgangskontroll>
- **Lenker** <relevant kode, dokumentasjon eller PR>
- **Svar fra Cloud** Avventer
- **Testresultat per app** Avventer
```

## Åpne saker

<!-- Sett inn nye saker her, over «Ferdige saker». -->

## Ferdige saker

<!-- Behold saks-ID, svar, lenker og testresultater. -->

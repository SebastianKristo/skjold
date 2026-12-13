# Bevegelse i Skjold Bifrost

Felles verdier for alle Skjold-appene. Ut er ca. 70 % av inn.

| Navn | Verdi | Brukes til |
|---|---|---|
| kort | 120 / 90 ms | Trykk, hover, farger |
| middels | 220 / 150 ms | Menyer og paneler, adresselinja, fanetallet, lister |
| lang | 340 / 240 ms | Skjermene over nettsiden (faner, bokmerker, historikk, innstillinger) |
| inn / ut | `cubic-bezier(.2,.8,.2,1)` / `cubic-bezier(.4,0,1,1)` | Det som kommer inn / går ut |
| fjær | stivhet 380, demping 34 (dempingsforhold 0,87) | Slipp etter trykk og sveip, kort som glir på plass |
| trykk | 0,97 (store flater 0,985) | Skala mens noe holdes |
| skala inn | 0,96 | Menyer, paneler og skjermer vokser fra ankeret |

## Android (`android/app/src/main/java/no/kristo/skjold/nettleser/ui/Bevegelse.kt`)

- **Skjermene over nettsiden** vokser ut fra knappene i adresselinja (0,96 → 1 og toning, 340 ms) og krymper tilbake når de lukkes.
- **Adresselinja:** visning og redigering toner over i hverandre. Forslagene og startsiden toner inn og ut.
- **Fremdriften** glir fram, starter fra null ved ny innlasting og toner bort når siden er lastet.
- **Fanetallet** ruller opp når en fane åpnes og ned når en lukkes.
- **Faneoversikten:** sveip et kort til siden for å lukke fanen. Kortet følger fingeren 1:1 og toner ut. Det lukkes ved slipp
  over 40 % av bredden eller med fart (1600 px/s), ellers fjærer det tilbake. Kortene glir på plass med fjær når en fane lukkes.
- **Bokmerker og historikk:** rader toner inn og kollapser jevnt når de slettes (`animateItem`).
- **Trykk:** adressepilla, fanetallet, fanekortene, snarveiene og tjenestene krymper med en gang og slippes med fjær.
- **Haptikk** (strupet): lett ved fanevalg og bytte mellom vanlige og private faner, middels ved start av sveip og langt trykk,
  suksess når et bokmerke eller en snarvei er lagret, advarsel ved sletting og «Lukk alle private faner».
- **Reduser bevegelse:** «Fjern animasjoner» setter animasjonsskalaen til 0. Compose korter da ned alt selv, og
  `roligBevegelse()` fjerner skala.

## Utvidelsen (`utvidelse/felles/skjold.css`)

- Tokens som CSS-variabler i `felles/skjold.css` (startsiden og popupen). Sidepanelet og fanerutenettet har egne
  stilark og bruker de samme tallene.
- **Startsiden:** kontoboksen, tjenestepanelet og «Tilpass Bifrost» vokser fra knappen og krymper ut før de skjules
  (`settSynlig()` i `start/start.js`). Snarveiene løftes inn etter hverandre (25 ms, maks 8). Forslagene toner inn.
- **Popupen:** hvert nytt steg løftes inn, og varslet om ny versjon toner inn.
- **Fanerutenettet:** kortene løftes inn første gang (ikke for hvert tastetrykk i søket).
- **Trykk:** knapper og kort krymper med en gang (0,97 / 0,985) og slippes med fjær.
- **Reduser bevegelse:** løft og skala blir null; bare korte toninger.

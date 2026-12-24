# Bevegelse i Skjold Torget

Felles verdier for alle Skjold-appene. I Torget ligger de i `android/app/src/main/java/no/kristo/skjold/butikk/ui/Bevegelse.kt`
(samme fil som i Skjold Bifrost for Android).

| Navn | Verdi | Brukes til |
|---|---|---|
| `KORT` / `KORT_UT` | 120 / 90 ms | Trykk, farger |
| `MIDDELS` / `MIDDELS_UT` | 220 / 150 ms | Handlingsknappen, framdriften, kort inn og ut |
| `LANG` / `LANG_UT` | 340 / 240 ms | (ark og sider) |
| `Inn` / `Ut` | `cubic-bezier(.2,.8,.2,1)` / `cubic-bezier(.4,0,1,1)` | Det som kommer inn / går ut |
| `fjaer()` | stivhet 380, dempingsforhold 0,87 (≈ demping 34) | Kort som glir på plass, størrelsen på kortene, slipp etter trykk |
| `TRYKK` / `TRYKK_STOR` | 0,97 / 0,985 | Knapper / store flater |
| `SKALA_INN` | 0,96 | Handlingsknappen som bytter form |

## Hvor

- **Rutenettet:** alle elementer har nøkler og `animateItem`. Når en app installeres, glir kortet med fjær fra «Hent flere»
  til «Installert». Bannere, feillinjen og oppsummeringen toner inn og ut.
- **Lasting:** mens katalogen hentes vises fire skjelettkort med myk puls i samme form som appkortene (ingen spinner).
- **Handlingsknappen:** Installer → prosent → hjul → Åpne toner og skalerer (0,96 → 1) over i hverandre. Prosenttallet
  endrer seg uten animasjon.
- **Framdriften:** linja glir mellom bitene som lastes ned (220 ms) og folder seg ut og inn under kortet.
- **Trykk:** alle knapper krymper med en gang (0,97) og slippes med fjær (`Modifier.trykkSkala`).
- **Oppdater-knappen** øverst og hjulet toner over i hverandre.
- **Haptikk** (`rememberHaptikk()`, strupet til én per 60 ms): lett ved Installer/Oppdater og «Sjekk», suksess når appen er
  installert, advarsel ved feil og Avinstaller.

- **Oppstart og inngang** (`ui/ShopStart.kt`, `ui/studio/`): verdiene kommer fra `Skjold-OS/Studio`, ikke fra tabellen
  over. Oppstarten varer 1350 ms. Velkomsten har et merke som svever (5 s hver vei) og en bakgrunn som «puster» (7 s).
  Sidene kommer inn med 6 dp løft og toning på 220 ms. Skyveknappen gir lett vibrasjon ved 16, 48 og 80 %.

## Reduser bevegelse

«Fjern animasjoner» i Android setter animasjonsskalaen til 0. Compose korter da ned alle varigheter selv, og
`roligBevegelse()` fjerner skala ved trykk og bytte, og pulsen i skjelettkortene.
Oppstarten varer da 180 ms uten oppbygging, og velkomsten og inngangen står stille og bytter side uten overgang.

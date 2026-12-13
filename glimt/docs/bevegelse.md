# Bevegelse i Skjold Glimt

Felles verdier for alle Skjold-appene. I Glimt ligger de som CSS-variabler øverst i `public/app.css` (`:root`).

| Token | Verdi | Brukes til |
|---|---|---|
| `--t-kort` / `--t-kort-ut` | 120 / 90 ms | Trykk, hover, farger, rammer |
| `--t-middels` / `--t-middels-ut` | 220 / 150 ms | Menyer og nedtrekk, nye meldinger, varsler, tenkingen |
| `--t-lang` / `--t-lang-ut` | 340 / 240 ms | Dialoger, sidepanelet |
| `--inn` | `cubic-bezier(.2,.8,.2,1)` | Alt som kommer inn |
| `--ut` | `cubic-bezier(.4,0,1,1)` | Alt som går ut |
| `--fjær` / `--t-fjær` | `linear()` fra en fjær med stivhet 380 og demping 34, 340 ms | Slipp etter trykk, sidepanelet når det slippes |
| `--trykk` / `--trykk-stor` | 0,97 / 0,985 | Skala mens en knapp holdes (store flater får 0,985) |
| `--løft` | 6 px | Nye meldinger, forslag og varsler løftes inn |
| `--skala-inn` | 0,96 | Menyer og dialoger vokser fra ankeret |

## Hvor

- **Trykk:** alle knapper, samtaleradene og bildevedlegg krymper med en gang (`scale`, uten forsinkelse) og slippes med fjær.
- **Menyer og modellvelgeren:** vokser ut fra knappen de hører til (`--anker`, settes i `plasser()`), og toner ut når de lukkes.
- **Dialoger:** bakgrunnen toner, dialogen vokser fra der du trykket og krymper ut igjen når den lukkes.
- **Samtalen:** nye meldinger toner inn og løftes 6 px. En åpnet samtale toner inn. «Generer på nytt» kollapser det gamle svaret jevnt.
- **Strømming:** prikkene toner inn, den første teksten toner inn (150 ms), markøren står stille mens teksten kommer og puster mykt når den venter. Knappene under svaret toner inn når svaret er ferdig. Send/stopp-ikonet toner over bare når tilstanden endres.
- **Sidepanelet (mobil):** følger fingeren 1:1. Dra fra venstre kant for å åpne og mot venstre for å lukke. Motstand forbi kanten, fjær ved slipp, terskel på halv bredde eller fart over 0,4 px/ms. Skyggen toner etter hvor langt panelet er dratt.
- **Sidepanel (stor skjerm), «Til bunnen», vedlegg, tenkingen, varsler, slettede samtaler:** samme tokens.
- **Til bunnen:** knappen ruller mykt. Under strømmingen hopper visningen rett ned.

## Reduser bevegelse

Med `prefers-reduced-motion: reduce` blir løft og skala null, trykk gir bare farge, sidepanelet hopper, og alt som kommer
og går toner kort. Hoppende prikker, glansen i «Tenker …», gløden på innloggingen og det levende Glimt-merket står stille.

Bare `transform`, `scale` og `opacity` animeres, med to unntak: sidepanelet på stor skjerm skyver innholdet (`margin`), og slettede elementer kollapser høyden.

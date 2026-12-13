# Bevegelse i Skjold Backup

Felles verdier for alle Skjold-appene. I Backup ligger de som CSS-variabler i `public/index.html` (blokken «Bevegelse» nederst i `<style>`).

| Token | Verdi | Brukes til |
|---|---|---|
| `--t-kort` / `--t-kort-ut` | 120 / 90 ms | Trykk, hover, farger |
| `--t-middels` / `--t-middels-ut` | 220 / 150 ms | Varselet nederst, sidebytte, bakgrunnen bak dialoger |
| `--t-lang` / `--t-lang-ut` | 340 / 240 ms | Dialoger inn og ut |
| `--inn` / `--ut` | `cubic-bezier(.2,.8,.2,1)` / `cubic-bezier(.4,0,1,1)` | Det som kommer inn / går ut |
| `--fjær` / `--t-fjær` | `linear()` fra en fjær med stivhet 380 og demping 34, 340 ms | Slipp etter trykk |
| `--trykk` / `--trykk-stor` | 0,97 / 0,985 | Knapper / rader, nodekort, segmentknapper |
| `--løft` / `--skala-inn` | 6 px / 0,96 | Sidebytte / dialoger |

## Hvor

- **Trykk:** alle knapper, menyknappene, radene i lister og filer krymper med en gang og slippes med fjær.
- **Dialoger** (`dlg()`, `bekreftDlg()`): bakgrunnen toner, dialogen vokser fra der du trykket og krymper ut når den lukkes.
  Dialogen flyttes ut av `#ovl` før den toner ut, så koden som sjekker `ovl.innerHTML` ser at den er lukket med en gang.
  Når en åpen dialog tegnes på nytt (veiviseren, jobbdialogen), står den stille (`.stille`).
- **Sidebytte** (`go()`, tilbake/fram): innholdet løftes inn, kortene i bentoen etter hverandre (25 ms, maks 8).
  Klassen `vis-inn` legges bare på ved sidebytte, så SSE-oppdateringene ikke spiller animasjonen på nytt.
- **Varselet** nederst: løftes inn med `--inn` og går ut med `--ut`.

## Ikke gjort

Brytere (`.tg`) og segmentknapper hopper fortsatt: hele siden tegnes på nytt med `innerHTML` for hver endring, så en
overgang har ingenting å gå fra. Det krever at render() lapper DOM-en i stedet.

## Reduser bevegelse

Med `prefers-reduced-motion: reduce` blir løft og skala null, trykk gir bare farge, og dialoger og sider toner kort.
Innloggingssiden står stille som før.

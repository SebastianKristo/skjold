# Søkeskjerm for Verksted på Raspberry Pi

En Raspberry Pi med skjerm, tastatur og mus ved hylla. Den starter rett i søket i fullskjerm: skriv det du leter etter, så ser du hvor delen ligger. Enter lyser opp skuffen når LED-ene er satt opp.

Pi-en er en tynn klient. Databasen ligger på serveren (samme deler som i web og appene), og Pi-en lagrer ingenting utenom innloggingen.

## Det trengs

- **Raspberry Pi 3** (eller nyere) med strømforsyning på 2,5 A og et minnekort på minst 8 GB.
- **Skjerm** med HDMI, og et **USB-tastatur og en mus**.
- **Raspberry Pi OS Lite** (Bookworm eller nyere, 32- eller 64-bit). Skrivebordet trengs ikke.
- Pi-en må være på **samme nett som serveren** (kablet nett eller WiFi).

## Oppsett

1. **Lag minnekortet** med Raspberry Pi Imager: velg «Raspberry Pi OS Lite». Under innstillingene i Imager setter du vertsnavn (f.eks. `verksted`), bruker og passord, WiFi og landet NO, og slår på SSH.
2. **Start Pi-en** og logg inn (på skjermen eller med `ssh <bruker>@verksted.local`).
3. **Hent oppsettet og kjør det.** Bruk serverens adresse på hjemmenettet, den samme du bruker i nettleseren hjemme:
   ```bash
   sudo apt-get install -y git
   git clone --depth 1 --filter=blob:none --sparse https://github.com/SebastianKristo/skjold.git
   cd skjold && git sparse-checkout set lab/deploy/raspberry-pi && cd lab/deploy/raspberry-pi
   sudo ./installer.sh http://192.168.1.10:3000
   ```
   Lyst tema: `sudo ./installer.sh http://192.168.1.10:3000 lys`.
   Har du ikke tilgang til repoet på Pi-en, kopier `installer.sh` over med `scp` i stedet.
4. **Logg inn på skjermen** med brukernavnet og passordet ditt. Pi-en huskes som pålitelig enhet («Husk enheten»), så den holder seg innlogget så lenge den står på hjemmenettet.

Første oppstart tar et halvt minutt. Etterpå starter skjermen av seg selv hver gang Pi-en får strøm.

## Bruk

| Tast | Hva |
|---|---|
| Skriv | Søker mens du skriver (navn, verdi, kategori, etikett). Deler av ord virker også: «esp» finner «ESP32-C3» |
| `+` | Flere deler på én gang: `esp32 + rød led + motor` gir én linje per del |
| `2x`, `x2`, `2 stk` | Antall på en linje: `2x esp32 + motor x3` |
| Pil opp/ned | Velg i lista |
| Page Up/Down | Bytt til neste eller forrige treff på den valgte linjen (når søket ga flere treff) |
| Enter | Lys opp skuffen. Med flere linjer lyser alle skuffene, hver i sin farge |
| Tab (eller F1, F2, F3) | Bytt modus: **Finn**, **Ta ut** eller **Legg tilbake** |
| Enter igjen | I Ta ut og Legg tilbake: trekker fra eller legger til i lageret |
| Ctrl + Z | Angre det siste du tok ut eller la tilbake |
| Esc | Tøm søket og slå av lyset |

Til høyre ser du plasseringen i stor skrift, antall, bildet og tegningen av skapet. Med flere linjer får skuffene i tegningen samme nummer som i lista, og etter Enter også samme farge som lyset i hylla. På en bred skjerm (24", 1920 × 1080) blir bildet og tegningen ekstra store.

**Ta ut:** trykk Tab, skriv f.eks. `2x esp32 + rød led + motor` og trykk Enter. Skuffene lyser, og du henter delene. Trykk Enter igjen, så trekkes delene fra lageret. Skjermen viser antallet før og etter.

**Legg tilbake:** trykk Tab to ganger (eller F3), skriv det du legger tilbake og gjør det samme. Antallet øker.

Klikk på en linje for å velge den, og klikk igjen for å lyse opp (eller bytte treff i lista). Står skjermen urørt i 5 minutter, tømmes søket og modusen går tilbake til Finn.

Siden er `/verksted/sok` på serveren, så den virker også i en vanlig nettleser.

## Sikkerhet

- Bruk **serverens lokale adresse**, ikke internettadressen. Bare da regnes Pi-en som pålitelig enhet (enhetscookie **og** lokal adresse). Fra internett må passordet tastes inn på nytt etter 30 dager.
- Alt er per bruker. Pi-en viser delene til den som logget inn.
- Ingen passord eller nøkler lagres i oppsettet. `/etc/verksted-sok.env` har bare adressen.

## Feilsøking

- **Svart skjerm eller ingen bilde:** `journalctl -u verksted-sok -f` viser loggen.
- **Bytte adresse:** kjør `sudo ./installer.sh <ny adresse>` på nytt, eller endre `/etc/verksted-sok.env` og kjør `sudo systemctl restart verksted-sok`.
- **Logge inn som en annen:** trykk Ctrl+Alt+F2 for en konsoll, eller koble til med SSH, og kjør `rm -rf ~/.config/chromium && sudo systemctl restart verksted-sok`.
- **Feil tastaturoppsett:** endre `XKB_DEFAULT_LAYOUT` i `/etc/verksted-sok.env` (standard `no`).
- **Fjerne kiosken:** `sudo ./installer.sh --fjern`.

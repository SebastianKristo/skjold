# Skjold Jord for LOLIN32

Samme jordfuktsensor som [Skjold Jord](../jord/LES_MEG.md), men med et LOLIN32 Lite-kort (ESP32) i stedet for XIAO ESP32C3. Den står i bedet eller potta, måler jordfukten hver time og sender den til Home Assistant over Wi-Fi. Mellom målingene sover den. Den lades med USB i bunnen.

Huset er tegnet på nytt for kortet. Lokket sitter på toppen, så kroppen og lokket printes uten støtte, og regnet renner av.

![Skjold Jord for LOLIN32](render/samlet.png) ![Delene](render/eksplodert.png) ![Inni, uten lokk](render/inni.png) ![Bakfra](render/bak.png) ![Undersiden](render/under.png)

**Mål:** 71 × 24 × 69 mm (b × d × h), pluss sensoren og spydet under. Med stiftlister loddet på: 73 × 30 × 69 mm.

**Status: ikke printet og ikke testet.** Modellen er sjekket (se under), og fastvaren er sjekket med `esphome config`. Kortmålene er fra produktsiden og må måles (se «Mål ditt kort»).

## Deler

| Del | Antall | Merknad |
|---|---|---|
| Kapasitiv jordfuktsensor v1.2 eller v2.0 (98 × 23 mm) | 1 | Den svarte med 3-pinners kabel (VCC, GND, AOUT). Samme som i Skjold Jord. Se merknaden om 555-brikken under |
| ESP32 LOLIN32 Lite-klone («LOLIN32 REV1 CH340», 49 × 25,5 mm) | 1 | USB-C eller micro-USB. Innebygd lader og batterikontakt (JST PH2.0). Uten stiftlister er best |
| LiPo 603450, 1200 mAh, 3,7 V, med PH2.0-plugg og beskyttelseskrets | 1 | Samme som i Skjold Jord. **Sjekk polariteten** før du plugger i (se under) |
| Motstand 1 MΩ | 2 | Batterimåling (valgfri) |
| Kondensator 100 nF | 1 | Batterimåling (valgfri) |
| Selvgjengende skrue M2 × 12, senkhode | 4 | Lokket |
| Litt varmlim eller dobbeltsidig skumtape | – | Kortet og batteriet |

**555-brikken på sensoren:** sensoren får 3,3 V fra kortet. De fleste har en **TLC555**, som virker fra 2 V. Noen billige har en **NE555**, som trenger 5 V og gir feil verdier. Står det NE555 på brikken, bytt sensor.

**Polariteten på batteripluggen:** JST PH2.0 har ingen fast standard for rød og svart. Se merkingen (+ og −) ved kontakten på kortet. Står rød ledning mot −, bytt om pinnene i pluggen (løft låsetungen med en nål). Feil vei kan ødelegge laderen.

## Kobling

Pinnene er merket med GPIO-nummeret på kortet.

| Fra | Til | Hvorfor |
|---|---|---|
| Sensor VCC (rød) | **32** | Kortet slår sensoren på bare mens den måler (0,6 s, ca. 5 mA) |
| Sensor GND (svart) | **G** (GND) | |
| Sensor AOUT (gul) | **34** | ADC1, bare inngang. Virker mens Wi-Fi er på |
| Batteriet | Batterikontakten på kortet | Kortet lader det fra USB |
| BAT+ → 1 MΩ → **35** → 1 MΩ → G | Batterimåling (valgfri) | 100 nF fra 35 til G. BAT+ er +-pinnen på batterikontakten (lodd på baksiden av kortet) |

- **Batterimålingen er valgfri.** Kortet har (så vidt vi vet) ingen spenningsdeler selv. Uten deleren: sett `batterideler: "false"` i fastvaren. Da viser **Batteri** «ukjent» i Home Assistant. Mål med et multimeter om 35 allerede har en deler til GND (noen LOLIN32-varianter har det); da trenger du ikke din egen.
- **Unngått:** strapping-pinnene 0, 2, 5, 12 og 15 (kan hindre oppstart), og 22 (den blå LED-en).
- **LED-en på 22** (aktiv lav) lyser bare de 3 minuttene den står våken etter RST. Den er av i søvn.
- Legg spenningsdeleren **under kortet**, ved batteripluggen. Bak kortet er det bare 2,6 mm til batteriet.
- Sensorkabelen: klipp pluggen i kortenden og lodd ledningene rett på 32, G og 34. Pluggen i sensorenden beholdes.

## Mål ditt kort

LOLIN32-kloner er ikke like. Mål med skyvelære og endre øverst i `skjold_jord_lolin32.scad` (blokken «MÅL DITT KORT»), og kjør `lag_jord_lolin32.sh` på nytt. Sjekken sier fra om noe kolliderer.

| Parameter | Standard | Hva |
|---|---|---|
| `kortB`, `kortL`, `kortT` | 25,5 × 49 × 1,6 | Kortet |
| `modB`, `modL`, `modH` | 18 × 25,5 × 3,2 | ESP32-modulen i enden borte fra USB |
| `usbDX`, `usbUt` | 0 / 0,6 | USB-midten fra kortmidten, og hvor langt kontakten stikker ut over kanten |
| `phDX`, `phH`, `phL` | −9,5 / 6,0 / 7,6 | Batterikontakten: midten fra kortmidten, høyden over kortet og lengden |
| `rstDX`, `rstDZ`, `rstH` | 9,0 / 3,0 / 1,8 | RST-knappen: midten fra kortmidten, avstanden fra USB-kanten og høyden over kortet |
| `stifter` | `false` | `true` hvis stiftlistene er loddet på (plasten bak). Huset blir 7 mm dypere |

Retningen: komponentsiden mot deg og USB-enden ned. Negative tall er mot venstre. RST-hullet foran må treffe knappen. Mål det nøye.

## Print

| Fil | Skriver |
|---|---|
| `skjold-jord-lolin32-k2.3mf` | Creality K2 / K2 Pro / K2 Plus (250 × 250 mm) |
| `skjold-jord-lolin32-bambu.3mf` | Bambu Lab (256 × 256 mm). Delene ligger midt på plata |

Begge har alle delene på én plate, med filament per del:

| Del | Filament |
|---|---|
| Kropp (stående), lokk (undersiden ned) og spyd (liggende) | **1: PETG.** Tåler sol, regn og fukt bedre enn PLA |
| SKJOLD og dråpen, felt inn i forsiden | **2: gull PLA** |
| Pakning, mansjett, USB-plugg og RST-propp | **3: TPU 95A** |

- Ingen støtte. Kroppen står og har 4 mm brim. 0,2 mm lag, 3 vegger, 25 % fyll.
- TPU-delene: 100 % fyll og sakte (20–30 mm/s). TPU går ikke gjennom AMS eller CFS: bruk en ekstern spole for filament 3, eller print TPU-delene for seg.
- Uten TPU: print alt i PETG, og tett lokket, sensoren og USB-hullet med silikon.
- Uten gull: gi logoen samme filament som kroppen.

## Montering

1. **Flash fastvaren først** (se under), før kortet går inn i huset.
2. **Lodd** sensorledningene til 32, G og 34, og eventuelt spenningsdeleren (under kortet). Lodd ledningene flatt, så de ikke stikker mer enn 2 mm ut bak kortet.
3. **Sensoren:** tre TPU-mansjetten på sensorkortet fra spissen og opp til streken under kretsene. Senk sensoren ned i huset ovenfra, med komponentene fram, til venstre. Kortkantene går i skinnene. Trykk mansjetten ned i hullet i bunnen til kragen ligger an.
4. **Kortet:** plugg batteriet i kortet. Skyv kortet ned i skinnene til høyre, komponentene fram og USB ned, til det står på stoppene nederst. En dråpe varmlim i skinnene holder det helt stille.
5. **Batteriet** senkes ned bak, mellom ribbene. Legg ledningen ned langs siden, til pluggen under kortet.
6. **RST-proppen** trykkes inn i det lille hullet foran, nede til høyre. **USB-pluggen** trykkes inn i hullet i bunnen.
7. **Lokket:** legg TPU-pakningen i sporet under lokket (foten inn, leppen ut). Et par prikker lim holder den på plass. Sett på lokket og skru det fast med 4 × M2 × 12, jevnt og ikke for hardt. Skruene står utenfor tetningen.
8. **Spydet** trykkes opp i lomma bak til høyre i bunnen. En dråpe lim om det sitter løst.

Sett den i jorda med spydet og sensoren samtidig, til bunnen av huset står 1–2 cm over jorda. Jorda skal ikke nå opp til huset. ESP32-antennen er øverst under lokket. Hold metall unna toppen.

## Fastvare

`esphome/skjold-jord-lolin32.yaml` (ESPHome, board `lolin32_lite`). Samme funksjoner og navn i Home Assistant som Skjold Jord. Bygg den selv i ESPHome (med `wifi_ssid`, `wifi_password` og `skjold_jord_api_key` i `secrets.yaml`), og flash med USB. Wi-Fi kan også settes opp etterpå med Improv over USB, eller via tilgangspunktet **Skjold Jord**. En versjon uten egne hemmeligheter (som den ferdige fastvaren til Skjold Jord): `python3 esphome/lag_ferdig.py jord-lolin32 ut`, og så `esphome compile ut/skjold-jord-lolin32.yaml`. Den er ikke på skjold-lab.com/flasher ennå.

Kortet har en CH340 som USB-brikke. Windows og eldre macOS kan trenge driveren for CH340.

**Slik virker den:**
- Den våkner hvert **Måleintervall** (standard 60 min), slår på sensoren i 0,6 s, måler jordfukt og batteri, sender til Home Assistant og sovner igjen. Det tar vanligvis 4–6 sekunder.
- **Trykk RST** med en binders gjennom hullet foran (ta ut proppen), eller sett i batteriet på nytt. Da står den våken i 3 minutter, og den blå LED-en lyser. Nå kan du oppdatere, kalibrere og endre innstillinger. Den måler hvert 10. sekund mens den er våken.
- **Hold våken** (bryter i Home Assistant): slå på mens den er våken, så sovner den ikke før du slår av igjen.
- Er Wi-Fi ikke satt opp, sover den ikke.

**I Home Assistant** (likt med Skjold Jord):

| Entitet | Hva |
|---|---|
| Jordfukt | 0–100 % (0 = tørr, 100 = som i vann) |
| Trenger vann | På under 25 % |
| Batteri | 0–100 %, ut fra batterispenningen. «Ukjent» uten spenningsdeler |
| Batterispenning, Jordfukt (spenning), Wi-Fi-signal | Diagnostikk |
| Måleintervall, Kalibrering tørr, Kalibrering våt, Hold våken | Innstillinger |

**Kalibrering** (én gang, med den våken etter RST):
1. Tørk av sensoren og hold den i lufta. Les **Jordfukt (spenning)** og skriv tallet i **Kalibrering tørr** (typisk 2,2–2,6 V).
2. Sett sensoren i et glass vann til streken. Les spenningen igjen og skriv den i **Kalibrering våt** (typisk 0,9–1,3 V).

ESP32-en måler litt annerledes enn XIAO-en, så ta kalibreringen på nytt selv om du har tall fra Skjold Jord.

**Oppdatere fastvaren:** trykk RST, og oppdater innen 3 minutter fra ESPHome. Eller via USB.

## Batteritid

Beregnet, ikke målt. Det som avgjør, er strømmen kortet trekker mens ESP32-en sover. En XIAO trekker ca. 45 µA. LOLIN32-kloner har spenningsregulator, lader og CH340 som kan trekke mye mer, og det varierer fra kort til kort.

| Måleintervall | 0,15 mA i søvn (godt kort) | 0,5 mA | 1 mA |
|---|---|---|---|
| 60 min (standard) | ca. 4–5 måneder | ca. 2 måneder | ca. 5 uker |
| 30 min | ca. 3 måneder | ca. 7 uker | ca. 4–5 uker |
| 15 min | ca. 2 måneder | ca. 5 uker | ca. 3–4 uker |

Forutsetter ca. 5 s våken med Wi-Fi per måling (ca. 110 mA i snitt, 0,15 mAh), og 85 % av 1200 mAh brukbart. Svakt Wi-Fi gir lengre tid våken. Fast IP-adresse i ruteren gjør oppkoblingen raskere.

**Mål søvnstrømmen** før huset lukkes: koble et multimeter (mA-området) i serie med batteriets + (mellom pluggen og kortet), vent til den sover (LED-en slukker), og les av.
- Under 0,2 mA: bra.
- 0,5–1 mA: se etter en strøm-LED som lyser hele tiden, og fjern den (eller motstanden foran).
- Flere mA: kortet har trolig en regulator av typen AMS1117 (ca. 5 mA alene). Da varer batteriet bare noen dager. Bruk et annet kort, eller Skjold Jord med XIAO ESP32C3.

## Sjekk og filer

`sh lag_jord_lolin32.sh` (uten skjerm: `xvfb-run -a sh lag_jord_lolin32.sh`) lager STL-ene, sjekker modellen, lager 3MF-filene og bildene. Med stiftlister: `STIFTER=1 sh lag_jord_lolin32.sh`. Krever OpenSCAD og Python med `trimesh`, `manifold3d` og `networkx`.

Sjekken (`sjekk_jord_lolin32.py`) kontrollerer:
- utskriftsdelene er tette, i ett stykke, ligger flatt og får plass på plata
- ingen deler kolliderer i montert stilling: kortet, batteriet, sensoren, batteripluggen og en USB-kabel med støpt hette (12 × 6,5 mm) har plass. Bare TPU-delene presses mot huset (det er det som tetter)
- tungen på kroppen bøyer pakningsleppen i lokket
- sensoren, kortet og batteriet kan senkes ned ovenfra
- kortet ligger fast (0,4 mm i alle retninger treffer huset, lokket eller batteriet)
- en binders når RST-knappen gjennom hullet foran
- kroppen og lokket printes uten støtte

| Fil | Hva |
|---|---|
| `skjold_jord_lolin32.scad` | Modellen (OpenSCAD). «MÅL DITT KORT» øverst |
| `lag_jord_lolin32.sh` | Lager alt |
| `sjekk_jord_lolin32.py` | Sjekken |
| `lag_3mf_jord_lolin32.py` | Lager 3MF-filene (bruker `../fjernkontroll/lag_3mf.py`) |
| `stl/` | Utskriftsdelene: kropp, logo, lokk, pakning, mansjett, plugg, propp, spyd |
| `asm/` | Delene i montert stilling, med referansedelene, for sjekken |
| `render/` | Bildene |
| `esphome/skjold-jord-lolin32.yaml` | Fastvaren |

## Lisens

CC BY-NC-SA 4.0 (se LISENS-MASKINVARE.md i roten). Fastvaren er MIT.

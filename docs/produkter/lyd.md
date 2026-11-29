<p align="center"><img src="img/lyd.png" width="900" alt="Skjold Lyd"></p>

<p align="center">
<a href="#kom-i-gang">Kom i gang</a> ·
<a href="#enhetene">Enhetene</a> ·
<a href="#dette-kan-den">Funksjoner</a> ·
<a href="#for-utviklere">For utviklere</a> ·
<a href="https://skjold-lab.com/">Nettsiden</a>
</p>

**Skjold Lyd** er lydsystemet: forsterkere, spillere og høyttalere du bygger selv. De spiller sammen i alle rom, og du styrer
alt fra én app. Hver enhet er en Raspberry Pi eller en ESP32 med Skjold-programvaren.

<p align="center"><img src="../../skjold/nettside/assets/img/familie-studio.jpg" width="820" alt="Skjold-enhetene"></p>

## Enhetene

| | Hva | Bygget på |
|---|---|---|
| **[S1](https://skjold-lab.com/s1/)** | Streamingforsterker for skrivebordet. 2 × 50 W, skjerm og USB-bryter for to PC-er | Raspberry Pi 4 |
| **[Node](https://skjold-lab.com/node/)** | Liten spiller for rom som allerede har forsterker | Raspberry Pi 4 eller 3B |
| **[Touch](https://skjold-lab.com/touch/)** | Spiller med 7″ berøringsskjerm | Raspberry Pi 4 |
| **[Røst](https://skjold-lab.com/rost/)** | Aktiv høyttaler med skjerm og volumknott | ESP32-S3 |
| **[Stav](https://skjold-lab.com/stav/)** | Fjernkontroll med berøringsskjerm og ladedokk | ESP32 |
| **[Core](https://skjold-lab.com/core/)** | Bare programvaren, på en Pi du har, eller på serveren | Raspberry Pi eller Proxmox |

3D-filer og byggeveiledning per enhet ligger i [`kabinett/`](../../kabinett/) og [docs/byggeveiledning.md](../byggeveiledning.md).

## Dette kan den

| | |
|---|---|
| **Kilder** | AirPlay 2, Spotify Connect, Blåtann, internettradio, AUX og USB-lyd fra PC |
| **Bibliotek** | [Skjold Musikk](musikk.md), Navidrome, Plex, YouTube Music og Lyrion |
| **Flere rom** | Synkron avspilling og grupper, med volum per rom |
| **Lyd** | Equalizer per kilde, loudness og romkorreksjon med mikrofonen i telefonen |
| **Smarthus** | Home Assistant, Homey, Apple Hjem, Matter og MQTT |
| **Styring** | App for iPhone, iPad, Mac og Android, nettleser, knapper, fjernkontroll og API |

<p align="center"><img src="../../skjold/nettside/assets/img/app.png" width="760" alt="Skjold-appen"></p>

## Kom i gang

1. **Last ned [Skjold Flasher](https://github.com/SebastianKristo/pult-forsterker/releases/latest)** for Mac, Windows eller Linux.
2. **Velg enhet**, skriv inn Wi-Fi og navn, og skriv SD-kortet.
3. **Sett kortet i Raspberry Pi-en.** Første oppstart tar 15–20 minutter.
4. **Åpne appen**, eller `http://<navn>.local:8765` i nettleseren.

<details>
<summary><b>Installere for hånd</b> på Raspberry Pi OS</summary>

```bash
git clone https://github.com/SebastianKristo/skjold.git && cd skjold
```

```bash
KI_AMP_BOARD=node bash pi/install.sh
```

Bytt `node` med `main` (S1) eller `touch`, eller bruk `KI_AMP_CORE=1` for Core. Valgene står øverst i
[`pi/install.sh`](../../pi/install.sh).
</details>

<details>
<summary><b>Skjold Core på Proxmox</b>: lyd ut fra serveren</summary>

Velg **Skjold Core** i menyen. Den lager en LXC som spiller på serverens lydkort, HDMI eller USB-DAC:

```bash
bash -c "$(curl -fsSL https://raw.githubusercontent.com/SebastianKristo/skjold/main/install/proxmox.sh)"
```
</details>

Alt fra SD-kort til smarthus: [docs/TOTALINSTRUKS.md](../TOTALINSTRUKS.md). Flere rom: [docs/MULTIROOM.md](../MULTIROOM.md).

## For utviklere

| Mappe | Hva |
|---|---|
| [`pi/`](../../pi/) | Programmet på enhetene (`ki_amp_daemon.py`, port 8765), installasjon og tester (Python) |
| [`skjold/app/`](../../skjold/app/) | Web-appen (Preact) |
| [`skjold/ios/`](../../skjold/ios/), [`skjold/android/`](../../skjold/android/) | Appene (SwiftUI og Compose) |
| [`esphome/`](../../esphome/), [`pcb/`](../../pcb/), [`kabinett/`](../../kabinett/) | ESP-enhetene, kretskort og kabinett |
| [`custom_components/`](../../custom_components/), [`homey/`](../../homey/) | Home Assistant og Homey |

```bash
cd pi && python3 -m pytest -q tests
```

API-et: [docs/api](../api/intro.md).

---

<p align="center"><sub><a href="README.md">Alle produktene</a> · <a href="musikk.md">Skjold Musikk</a> →</sub></p>

<p align="center"><img src="skjold/nettside/assets/img/familie-lab.jpg" width="820" alt="Skjold-familien på et skrivebord: S1, Node, Touch og Stav med Dokk"></p>

<h1 align="center">Skjold</h1>

<p align="center"><b>Musikk i alle rom.</b><br>
Forsterkere, spillere og høyttalere som spiller sammen, styrt fra én app.<br>
Åpen programvare. Tegnet og bygget i Norge av Skjold Lab.</p>

<p align="center">
<a href="https://skjold-lab.com/">Nettside</a> ·
<a href="https://github.com/SebastianKristo/pult-forsterker/releases/latest">Last ned</a> ·
<a href="install/README.md">Installer</a> ·
<a href="docs/TOTALINSTRUKS.md">Kom i gang</a> ·
<a href="docs/api/intro.md">API</a>
</p>

---

Skjold er et lydsystem du kan bygge selv. Hver enhet er en Raspberry Pi eller ESP32 med Skjold-programvaren, og alle
dukker opp i samme app. Spill det samme i hele huset, eller noe forskjellig i hvert rom.

## Produktene

| | Hva | Bygget på |
|---|---|---|
| **[Skjold S1](https://skjold-lab.com/s1/)** | Streamingforsterker for skrivebordet. 2 × 50 W, 4,58″ skjerm, USB-bryter for to PC-er. | Raspberry Pi 4, TPA3116D2 |
| **[Skjold Node](https://skjold-lab.com/node/)** | Liten nettverksspiller for rom som allerede har forsterker. | Raspberry Pi 4 eller 3B |
| **[Skjold Touch](https://skjold-lab.com/touch/)** | Spiller med 7″ berøringsskjerm. | Raspberry Pi 4, PCM5122 |
| **[Skjold Røst](https://skjold-lab.com/rost/)** | Aktiv høyttaler med grill hele veien rundt, skjerm og volumknott. | ESP32-S3 |
| **[Skjold Stav](https://skjold-lab.com/stav/)** | Fjernkontroll med 2,8″ berøringsskjerm, IR og ladedokk. | ESP32 (ESPHome) |
| **[Skjold Core](https://skjold-lab.com/core/)** | Bare programvaren, på en Raspberry Pi du allerede har. | Raspberry Pi 4 eller 3B |
| **Kassett, Hjul, Radio, Sans** | NFC-kassettspiller, dreieknapp-fjernkontroll, kjøkkenradio og romsensor. | ESP32 / Raspberry Pi |
| **Skjold Sensor** | Romsensor i printbar boks: temperatur, luftfuktighet, lys og bevegelse ([kabinett/sensor](kabinett/sensor/LES_MEG.md)). | ESP32 eller D1 mini (ESPHome) |
| **Skjold IR** | IR-sender på Wi-Fi for stereoskapet eller bak TV-en, og IR i Stav-dokka ([kabinett/ir](kabinett/ir/LES_MEG.md)). | ESP32-C3 eller D1 mini (ESPHome) |

## Dette kan den

- **Kilder:** AirPlay 2, Spotify Connect, Blåtann, internettradio, AUX og USB-lyd fra PC.
- **Bibliotek:** Navidrome, Plex, YouTube Music og Lyrion Music Server.
- **Flere rom:** synkron avspilling og grupper, med volum per rom.
- **Lyd:** equalizer per kilde, loudness og romkorreksjon med mikrofonen i telefonen.
- **Smarthus:** Home Assistant, Homey, Apple Hjem, Matter og MQTT. Enhetene finnes automatisk på nettverket.
- **Styring:** app for iPhone og Android, nettleser, knappene på enheten, fjernkontroll eller API.

## Skjold Musikk

**[Skjold Musikk](musikk/)** er musikkappen og -serveren for alt det andre: lytting på PC, mobil og øreplugger, og
casting til Skjold-enhetene. Serveren samler Navidrome, Jellyfin og Plex i ett bibliotek, har podkaster (Apple, NRK,
Podme), Recap og kan hente det du mangler med Yubal. Appen finnes for iPhone, iPad, Android, Mac og nettleser.

Skjold-appen bruker samme server: logg inn under kilden «Skjold Musikk», så får du samme bibliotek, spillelister og
podkaster der, og spiller dem i rommene dine.

## Installere alt på en server

Én kommando på Proxmox-verten, med meny for hva du vil ha (Skjold Core med lyd fra serveren, Skjold Musikk,
Navidrome, Lyrion, Portainer):

```bash
bash -c "$(curl -fsSL https://raw.githubusercontent.com/SebastianKristo/skjold/main/install/proxmox.sh)"
```

Bruker du Portainer, Unraid, TrueNAS eller vanlig Docker: lim inn [`install/compose/docker-compose.yml`](install/compose/docker-compose.yml)
som en stack. Alt står i [install/README.md](install/README.md).

## Kom i gang med en Skjold-enhet

1. **Last ned [Skjold Flasher](https://github.com/SebastianKristo/pult-forsterker/releases/latest)** for Mac, Windows eller Linux.
2. **Velg enhet** (S1, Touch, Node eller Core), skriv inn Wi-Fi og navn, og skriv SD-kortet.
3. **Sett kortet i Raspberry Pi-en.** Første oppstart installerer Skjold. Det tar 15–20 minutter.
4. **Åpne appen** eller `http://<navn>.local:8765` i nettleseren.

Hele veien fra SD-kort til smarthus står i [docs/TOTALINSTRUKS.md](docs/TOTALINSTRUKS.md).

Vil du installere for hånd på en ferdig Raspberry Pi OS?

```bash
git clone https://github.com/SebastianKristo/skjold.git && cd skjold
```

```bash
KI_AMP_BOARD=node bash pi/install.sh
```

Bytt `node` med `main` (S1), `touch` eller bruk `KI_AMP_CORE=1` for Core. Alle valgene står øverst i [`pi/install.sh`](pi/install.sh).

## Last ned

Alt ligger samlet i [siste utgivelse](https://github.com/SebastianKristo/pult-forsterker/releases/latest):

- **Skjold Flasher** (`.dmg`, `.exe`, `.AppImage`)
- **Android-appen** (`.apk`) og **iOS-appen** (usignert `.ipa`)
- **Filer til 3D-printer:** `skjold-3d-print.zip` med én mappe per produkt. Hver mappe har ferdige plater for Creality K2 (`.3mf`), enkeltdeler (STL), kilde (OpenSCAD) og egen `LES_MEG.md`
- **Bruksanvisning** (PDF) og **fastvare** for Røst

## Hva som ligger hvor

| Mappe | Innhold |
|---|---|
| [`install/`](install/) | Installasjon på server: Proxmox-meny og Docker/Portainer-stack |
| [`musikk/`](musikk/) | Skjold Musikk: serveren (`musikk/server`, TypeScript) og appen (`musikk/app`, Expo/React Native) |
| [`skriv/`](skriv/) | Skjold Skriv: LaTeX-rapporter med kretsskjema og samarbeid (server, web, desktop og mobil) |
| [`notat/`](notat/) | Skjold Notat: notater, databaser og kalender (server, web, Mac og mobil) |
| [`pi/`](pi/) | Forsterkerprogrammet (`ki_amp_daemon.py`), installasjon, oppdatering og tester |
| [`skjold/app/`](skjold/app/) | Web-appen (Preact) og skjermbildet til Touch |
| [`skjold/ios/`](skjold/ios/), [`skjold/android/`](skjold/android/) | Appene for iPhone (SwiftUI) og Android (Compose) |
| [`skjold/flasher/`](skjold/flasher/) | Skjold Flasher (Electron) |
| [`skjold/os/`](skjold/os/) | Skjermprogrammet på S1 og Node |
| [`skjold/nettside/`](skjold/nettside/) | Nettsiden |
| [`kabinett/`](kabinett/) | 3D-modeller og utskriftsfiler. Hvert produkt har sin `LES_MEG.md` |
| [`pcb/`](pcb/), [`esphome/`](esphome/) | Kretskort og ESPHome-oppsett |
| [`custom_components/skjold/`](custom_components/skjold/), [`ha-kort/`](ha-kort/) | Home Assistant-integrasjonen og kortet (HACS) |
| [`homey/`](homey/) | Homey-appen |
| [`docs/`](docs/) | Veiledninger og [API-dokumentasjon](docs/api/intro.md) |

Flere veiledninger: [Skjold Touch](docs/SKJOLD_TOUCH.md) · [Oppsett-nett](docs/OPPSETT_NETT.md) · [Flere rom](docs/MULTIROOM.md) · [Skjold-hjem](docs/SKJOLD_HJEM.md) ·
[Fjernstyring](docs/FJERNSTYRING.md) · [Plugins](docs/PLUGINS.md) · [Proxmox og vanlig PC](docs/PROXMOX.md) ·
[Den første pultforsterkeren](docs/PULTFORSTERKER.md)

## Utvikling

Les [CONTRIBUTING.md](CONTRIBUTING.md) først. Det viktigste:

```bash
cd pi && python3 -m pytest -q tests
```

```bash
cd skjold/app && npm ci && npm run dev
```

Web-appen kan kjøres mot en falsk enhet: `python3 skjold/ios/ci/mock_skjold.py 8765`, og åpne
`http://localhost:5173/?host=http://127.0.0.1:8765`.

```bash
cd musikk/server && npm ci && npm test
```

## Status

Skjold er et byggeprosjekt og er ikke til salgs. Programvaren er i daglig bruk, men ikke alt er testet på alle
kombinasjoner av maskinvare. Finner du en feil, [meld den her](https://github.com/SebastianKristo/skjold/issues).

## Lisens

- **Programvare** (`pi/`, `skjold/app`, `skjold/os`, `skjold/flasher`, integrasjonene): MIT. Se [LICENSE](LICENSE).
- **Maskinvare, design og dokumentasjon** (`pcb/`, `kabinett/`, `skjold/design/` m.m.): CC BY-NC-SA 4.0. Du kan bygge
  selv, men ikke for salg. Se [LISENS-MASKINVARE.md](LISENS-MASKINVARE.md).
- **Nettsiden** (`skjold/nettside/`): alle rettigheter forbeholdt.

Full oversikt står i [LISENS.md](LISENS.md). Kommersiell lisens: jemtlands@proton.me

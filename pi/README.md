# Programvare – Raspberry Pi Zero 2 W

```bash
# på PC-en
scp -r pi <bruker>@pultamp.local:~
# på Pi-en
bash ~/pi/install.sh      # 20–30 min, bygger Shairport Sync + NQPTP
sudo reboot
```

Etter omstart: `aplay -l` viser `sndrpihifiberry`, `i2cdetect -y 1` viser `3c`, `curl http://pultamp.local:8765/api/status` svarer med JSON.

**Web-app (fjernkontroll på mobil/Mac/PC):** åpne `http://pultamp.local:8765/` – på iPhone: Del → «Legg til på Hjem-skjerm», så får du den som egen app («Skjold S1»). Filene ligger i `pi/webapp/` og serveres av daemonen; ingen appbutikk, ingen innlogging (bare på hjemmenettet). Viser spiller-nå med cover, volum, kilder, radiokanaler (hold inne for å lagre), USB-switch, hodetelefoner, overtemperatur og innstillinger (auto-demping, auto-kilde, loudness, tale, miks med nivå per kilde, BT-paring).

Logger: `journalctl -u ki-amp -f`, `journalctl -u oled-display -f`.

Innstillinger i `/etc/ki-amp.env` (navn, port, `RELAY_ACTIVE_LOW`). Tilstand (volum, kilde, BT) lagres i `/var/lib/ki-amp/state.json`.

Utvikling uten GPIO: daemonen starter også på en vanlig PC («Kjører uten GPIO») slik at API-et og integrasjonene kan testes.

**Skjold Musikk uten eget oppsett** (`skjold_musikk.py`): er enheten i et hjem i Skjold Cloud, finner den Musikk-serverne
på samme konto og får et tjenestetoken derfra. Ellers bruker den innloggingen Skjold-appen ga den (`musikk.json`, delt
med de andre enhetene). Enheten låner Podme-innloggingen fra Musikk (egen e-post og passord er reserve), og melder seg
selv og Lyrion-serveren til Musikk. Skjold-appen henter adressen og en innlogging herfra.
`GET /api/musikk` (status, aldri tokens), `POST /api/musikk {url, token}` / `{glem: true}`, `POST /api/musikk/app`
(bare på hjemmenettet, gir appen adresse og innlogging).

Skjold Musikk er også en musikktjeneste på skjermen (Skjold Touch og web-appen på enheten: Bibliotek → Skjold Musikk).
Enheten er mellomledd, så nettleseren aldri ser et token: `GET /api/musikk/bib/<sti>` (home, playlists, albums,
albums/<id>, playlists/<id>, artists/<id>, search, favorites, podcasts, podcasts/feed|top|search),
`GET /api/musikk/omslag?id=…&s=300` (omslag), `POST /api/musikk/lyd {tracks}` (lydadresser til Lyrion med lydtoken,
bare lyd), `POST /api/musikk/episode {url}` og `POST /api/musikk/logginn {url, bruker, passord, kode?}` (de to siste
bare på hjemmenettet). Tjenestetokenet fra Skjold Cloud gjelder bare enhetsoppsettet, så enheten ber Musikk om en
vanlig innlogging til biblioteket og holder den i minnet. Avspillingen går som Navidrome: en kø fra appen via
`/api/radio/play` (eller valgt Lyrion-spiller), og «Spilles nå» viser Skjold Musikk-omslaget.

## Teste programvaren på en Pi 4 uten forsterker

Lyd ut på Pi 4 sin 3,5 mm-kontakt i stedet for DAC-en (alt annet – AirPlay, Bluetooth, USB-lyd, loudness, volum, API, HA/Homey – virker som normalt):

```bash
KI_AMP_OUT=headphones bash install.sh
amixer -c Headphones sset PCM 100%
```

Koble 3,5 mm → AUX på en aktiv høyttaler/forsterker. Knapper/encoder/OLED kan kobles rett på Pi-ens header med Dupont (samme GPIO som modulbygget), eller styres fra Home Assistant/Homey/`curl`. Når hovedkortet kommer: kjør `bash install.sh` på nytt (uten `KI_AMP_OUT`) og sett `KI_AMP_BOARD=main` i `/etc/ki-amp.env`.

Merk: USB-gadget-lyd på Pi 4 går over USB-C-porten (den eneste OTG-porten). Da må Pi-en få strøm fra PC-ens USB-port (holder på en USB 3-port for en headless Pi 4) eller via 5 V på header pinne 2/6.

## Plex (valgfritt)

Pi-en kan bli en Plex-spiller som dukker opp som høyttaler i Plexamp-appen. Lyden går samme vei som de andre
kildene (ALSA «plex» → softvol «KI Plex» → CamillaDSP), og Skjold bytter automatisk til kilden **Plex** når noe spilles.

```bash
cd ~/pult-forsterker && git pull
bash pi/update.sh               # ny daemon + /etc/asound.conf med «plex»
bash pi/install_plex.sh         # Plexamp headless (krever Plex Pass); logg inn med kode fra https://plex.tv/claim
# alternativ uten Node.js:  KI_PLEX_PLAYER=caldera bash pi/install_plex.sh   (Caldera Music headless)
```

Ny installasjon: legg til `KI_AMP_PLEX=1` foran `bash install.sh`. Etter innlogging: åpne `http://<pi>:32500`,
velg musikkbiblioteket og **Audio Device = default**. Spilleren kjører som `ki-plex.service` (bruker `ki-plex`).
Daemonen leser «spiller nå» fra spillerens lokale API på :32500 og sender play/pause/neste/forrige dit.

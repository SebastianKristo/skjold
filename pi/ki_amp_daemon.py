#!/usr/bin/env python3
"""Pultforsterker v2 – daemon på Raspberry Pi Zero 2 W.

Innganger: airplay | bt | aux | usb
  airplay/bt/usb kommer alle fra Pi-ens DAC (PCM5102A); aux er 3,5 mm bak.
  Relé 1+2 (L/R) velger DAC eller AUX inn til forsterkeren.
Front: 4 inngangsknapper med LED-ring, 16 mm POWER-knapp (kort trykk = standby,
  hold 3 s = omstart), encoder (volum, trykk = mute). OLED styres av oled_display.py.
Bak: KCD1 bryter all strøm (maskinvare). Strømrelé bryter 24 V til forsterkerkortet i standby.
Volum: 2 x X9C103S (INC/UD/CS delt).
LED-ringer: 2 x 4-kanals MOSFET-kort (3,3 V-jumper), POWER-ringen dimmes med PWM i standby.
HTTP-API (port 8765) + mDNS for Home Assistant-integrasjonen og Homey-appen.

API:
  GET  /                 web-app (PWA) for mobil/PC – hele mappa serveres på / (og /app/): /usr/local/share/ki-amp/webapp
                         (skjold-web-*.zip fra siste skjold-v*-utgivelse, ellers pi/webapp; KI_AMP_WEBAPP overstyrer)
  GET  /api/status
  POST /api/power  {"on":bool}   POST /api/toggle
  POST /api/input  {"input":"airplay|bt|aux|usb"}
  POST /api/volume {"volume":0-100} | {"delta":±n}
  POST /api/loudness {"on":bool, "level":0-10}
  GET  /api/backup (?secrets=exclude|encrypt&pass=) · POST /api/restore {backup,mode,dry_run,passphrase} · GET /api/wrapped?year= · GET/POST /api/roon · GET/POST /api/plexamp
  GET  /api/plugins  {plugins[],sleep,on} · POST /api/plugins/{id} {"enabled",…} · GET /api/lyrics · GET /api/history
  GET/POST /api/homekit  Apple Hjem: status, pin og QR (setup_uri), {"enabled"} / {"reset":true}
  GET  /api/update   {current,latest,available,running,result,log} · POST /api/update starter oppdatering (git pull + update.sh)
  POST /api/play     {"url", "title"?, "announce"?:bool, "volume"?} – spill lydfil/strøm (HA/Homey); announce = oppå det som spiller
  POST /api/mute   {"mute":bool}
  POST /api/bt     {"pairing":true}   (gjør Pi-en synlig 2 min)
  POST /api/auto_input {"on":bool} (bytt kilde automatisk når AirPlay/BT/Radio begynner å spille)
  POST /api/usbsw {"pc":1|2} | {"toggle":true} (USB-delingsswitch: hvilken PC tastatur/mus/disk/USB-lyd følger)
  POST /api/voice {"on":bool} | {"profile":"en"|"no"|"trondersk"} (stemmeprofil for talemeldingene)
  POST /api/level {"source":"airplay|bt|usb|radio|aux|aux2","level":0-100} (nivå per kilde, brukes i miks)
  POST /api/mix {"on":bool} (miks digitale kilder: AirPlay, Bluetooth, USB og Radio kan spille samtidig)
  GET/POST /api/settings  innstillingsmodellen til app/web (samme nøkler som skjold_settings.js); POST = delvis oppdatering
  GET/POST /api/s1f/pins  S1 rev F: GPIO-pinnene (pinne-editoren i web-UI-et); POST skriver /etc/skjold/s1f_pins.yaml og
                          starter ki-amp på nytt · POST /api/s1f/pins/reset sletter den (standardpinnene). Bare hjemmenettet.
  GET/POST /api/stripe    Skjold Touch: LED-stripen {on, farge "#RRGGBB", lysstyrke 0–100, modus (rolig|fast|regnbue|fargeskift|bolge|komet|gnister|av), fart 1–10, snu, hjul_snu}.
                          Lagres i innstillingene. POST bare fra hjemmenettet (pinner i pi/config/touch_pins.yaml).
  POST /api/speaker_relay {"on":bool} (høyttalerne av/på for seg; status har "speakers")
  POST /api/hp_automute {"on":bool} (demp høyttalerne når hodetelefoner er plugget i fronten; status har "headphones")
  POST /api/voice  {"on":bool} (talemeldinger av/på) | {"say":"bt_pairing"} (test)
  GET  /api/cover  (albumbilde fra AirPlay/Blåtann, eller Lyrion når Radio er valgt; jpg/png, ETag = status["cover"])
  GET  /api/events  Server-Sent Events: «data: <samme JSON som /api/status>» straks noe endrer seg (sjekkes hvert 0,25 s),
                    ellers «: ping» hvert 15 s. Appen bruker dette i stedet for polling når det virker.
  Status har også: "product": "s1"|"node"|"core"|… (S1 = hovedkortet, Core = node med KI_AMP_NODE_GPIO=0),
                   "cover_url": relativ /api/cover?v=<hash> eller full https-URL (Spotify), "" uten bilde.
  CORS: alle /api/* svarer med Access-Control-Allow-Origin (+ OPTIONS-preflight og Private Network Access),
        så appen (capacitor://localhost, https://localhost) og andre web-UI kan bruke API-et direkte.
  POST /api/transport {"action":"play|pause|playpause|next|previous|stop"}  (AirPlay/Bluetooth/Radio)
  POST /api/seek {"pos": sekunder}   spol i låten (Lyrion-strømmer med varighet og Plex)
  GET/POST /api/sky  Skjold-hjem (docs/SKJOLD_HJEM.md): {koblet, sted, stedNavn, aktivHoved, erHoved, tilkoblet};
                    POST {"kode":"K7Q2XM"} kobler enheten til et sted, {"koble_fra":true} kobler fra. Nøkkel i
                    /var/lib/ki-amp/sky.json (0600). Sky-adresse: KI_AMP_SKY_URL; KI_AMP_SKY=0 slår modulen av.
                    Status har "sky": {koblet, sted, erAktivHoved}.
  Radiofavoritter: inntil 50 (PRESETS_MAX). state["presets"] har alltid minst 6 plasser (None = tom plass, de 6 første
  er «knappeplassene» på S1/radiokortet) og vokser når flere legges til. Hver favoritt: {title,url,icon,genre}.
  GET  /api/presets                       {"presets":[{n,title,url,icon,image,genre}|null…], "items":[bare fylte],
                                           "count","max":50,"active","lyrion"}
  POST /api/preset  {"n":1-50}            spill kanal n  |  {"n":…, "save":true} lagre det som spiller nå på plass n
  POST /api/presets {"import":true}       hent favorittene (inntil 50) fra Lyrion | {"presets":[{title,url,icon}…]} erstatt alle
  POST /api/presets {"title","url","genre"?,"image"?}   legg til favoritt (første tomme plass, ellers bakerst).
                                          201 {"ok":true,"n":…, ...GET-svaret}; 400 ved manglende url eller fullt (50)
  PUT|POST /api/presets/order {"order":[n…]}   ny rekkefølge (gamle plassnumre, 1-basert; utelatte havner bakerst)
  DELETE /api/presets/{n}                 slett favoritt n (resten rykker opp)
  POST /api/presets/{n}/play              spill favoritt n (som POST /api/preset {"n":n})
  GET  /api/radio/search?q=…              {"q","norway":[st…],"world":[st…],"offline":bool} fra Radio Browser (cache 10 min)
  GET  /api/radio/browse                  {"shelves":[{"id","title","items":[st…]}…],"offline":bool}
                                          id: popular_no, pop, news, classical, jazz, rock, local
         st = {"id"(stationuuid),"name","genre","url"(url_resolved),"image"(favicon),"country"(kode),"codec","bitrate"}
  POST /api/radio/play {"url","title","image"?,"genre"?}   spill en kanal som ikke er favoritt (via Lyrion)
  POST /api/lms/rpc {"player","cmd":[…]}   Lyrion-fjernkontroll: JSON-RPC til alle spillere på serveren (ikke stopserver/pref)
  GET  /api/lms/img?p=/music/<id>/cover_300x300_o   bilde fra Lyrion (bare /music, /imageproxy, /plugins, /html)
  Status: "lyrion": bool (tilkoblet), "lyrion_server": "host:port" for Lyrion JSON-RPC ("" når ikke funnet) – brukes av iOS-appen
          (skjold/ios) til rom/synk og Lyrion-knappen i Kilder. "lyrion_player": Squeezelite-spillerens MAC/playerid i Lyrion.
  Status: "presets" = [{n,title}…] (alle plasser), "presets_count" (antall fylte), "presets_max" (50),
          "radio_now": {"name","genre","now","image","logo"(/api/logo?k=…),"url","n"(favoritt-nr, 0 = ikke favoritt),"playing"} | null
  KI_AMP_RADIOBROWSER=<base-URL> overstyrer Radio Browser-speilene (test).
  POST /api/spotify {"event":"playing|paused|stopped|track_changed|session_connected|session_disconnected|volume_changed|…",
                     "name":…, "artists":…, "album":…, "covers":…, "duration_ms":…, "position_ms":…, "user_name":…}
                     Spotify Connect-hendelse fra librespot (--onevent /usr/local/bin/ki-spotify-event, se ki-spotify.service).
                     «playing» bytter kilde til spotify når auto_input er på. Status: input «spotify», "spotify": {connected, playing, …}.
  GET  /api/spotify  siste Spotify-status (samme som status["spotify"])
  GET  /api/plex     siste Plex-status (samme som status["plex"]): {available, playing, paused, title, artist, album, …}
Radio: Squeezelite-spilleren styres gjennom Lyrion Music Servers JSON-RPC (KI_AMP_LMS_SERVER, ellers oppdaget på nettet).
Spotify Connect: librespot (fra raspotify-pakken) som ki-spotify.service, ut på ALSA-enheten «spotify» (softvol «KI Spotify» →
  dmix → loopback → CamillaDSP), som de andre kildene. Spillernavn = KI_AMP_NAME. librespot har ingen fjernstyring, så
  ◀◀/▶▶ virker ikke for Spotify (styres fra appen); pause/spill-pause og bytte bort fra Spotify starter tjenesten på nytt
  for å stoppe lyden. Volum fra Spotify-appen (volume_changed) settes som daemonvolum når Spotify er valgt.

KI_AMP_BOARD=node (Skjold Node, OLED-utgave: Pi 4/3B, lyd på 3,5 mm, 0,91" SSD1306 128×32 på I²C eies av Skjold OS):
  Pinner leses fra /etc/skjold/node_pins.json (schema 2; ellers repoets skjold/node/config/node_pins.json, ellers innebygde standardverdier).
  Knapper til GND: RADIO GPIO23, AIR·BT GPIO24, ◀◀ GPIO25, ▶▶ GPIO7. LED-ringer GPIO12/16/20/21 (programvare-PWM).
  Volum: 10 kΩ potmeter på ADS1115 A0 (I²C1 0x48), lest med smbus2 ~20 Hz. Volumet settes bare når knotten flyttes
  (glatting + hysterese ±2), så volum fra app/AirPlay står til knotten vris igjen («soft takeover»). Mangler ADS1115,
  fortsetter alt annet (nytt forsøk hvert 10. s). Uten ADS1115 (potmeter.metode "auto"|"rc"): RC-tidsmåling på GPIO17 –
  3V3 → pot pinne 3, glider → 1 kΩ → node → GPIO17, node → kondensator (1 µF; 100 nF–10 µF) → GND. Ladetiden ∝ motstand,
  median av 5 målinger ~10 Hz, selvkalibrerende endepunkter (lagres i /var/lib/ki-amp/node_pot_rc.json). I²C deles med OLED-en (Skjold OS) – daemonen tar aldri bussen eksklusivt.
  Daemonen rører aldri GPIO0/1 (HAT-EEPROM), 2/3 (I²C), 14/15 (UART) eller 18/19 (I²S). SPI er av (GPIO7 = knapp).
  RADIO: trykk = velg radio / neste favoritt (meny), hold 1 s = spill valgt favoritt.
  AIR·BT: trykk = bytt AirPlay ↔ Bluetooth, hold 2 s = BT-paring av/på.
  ◀◀/▶▶: forrige/neste spor (neste/forrige favoritt i radio). ▶▶ hold 1 s = spill/pause.
  ◀◀ hold 3 s = innstillingsmenyen (status["settings_menu"], og ui_event for eldre skjermprosesser): ◀◀/▶▶ = flytt,
  RADIO = endre verdi, AIR·BT = lukk, volumknotten blar (endrer ikke volumet mens menyen er åpen); 20 s uten aktivitet / «Lukk» / ◀◀ hold 3 s = ut. Hold ◀◀ + ▶▶ 3 s = omstart.
  Standardnavn «Skjold Node» (KI_AMP_NAME overstyrer).
Felter i /api/status for skjermen (Skjold OS):
  rebooting: true          ~1,5 s før daemonen kjører systemctl reboot/poweroff (hold ◀◀+▶▶, hold POWER, POST /api/reboot)
  hold: {"key":"knob|src|radio|reboot","p":0–1,"title":…,"sub":…}   mens en knapp holdes inne (vises etter 0,35 s), null ellers;
        etter lagret favoritt i 2,5 s: {"key":"radio","p":1,"title":"Lagret","sub":"P4 på plass 3","saved":3}
  settings_menu: {"open":true,"cat":"INNSTILLINGER","idx":0-basert,"rows":[{"k","n","icon","v"}…],"left":s} | null
  menu: radiomenyen {"open","idx"(1–6),"until"} | null
  bt_pairing_left: sekunder igjen av BT-paringen (0 når av)
  airplay_device: navnet på AirPlay-klienten (Shairport-metadata «snam» via oled_display.py), "" når ingen
  input_seq: øker for hvert knappetrykk/-slipp, encoderhakk og potmeterflytt
  POST /api/reboot {"poweroff":bool}   omstart (eller slå av) etter 1,5 s med rebooting=true
  GET  /api/wifi                        {"networks":[{ssid,signal,security:"open|wpa2|wpa3",active}]} (nmcli; 503 uten NetworkManager)
  POST /api/wifi {"ssid","psk"?,"hidden"?}  koble til Wi-Fi med nmcli (appens oppsett, trinn 2)
  POST /api/test {"channel":"L"|"R"}   kort 440 Hz-tone i venstre/høyre høyttaler (oppsett trinn 3b / Innstillinger → Lyd)
  LED-ringer: RADIO = radio, AIR·BT = AirPlay/Bluetooth/Spotify (blinker under paring), ◀◀/▶▶ = noe spiller.
  KI_AMP_NODE_GPIO=0 (Skjold Core, ren Raspberry Pi): ingen knapper, potmeter eller LED-ringer – bare lyd og API.
  KI_AMP_NODE_BUTTONS=0 lar skjermprosessen eie knappene (daemonen styrer da bare LED-ringene).
  KI_AMP_NODE_POT=0 slår av potmeteret (ADS1115 og RC).
"""
import collections
import asyncio
import json
import math
import mimetypes
import threading
import os
import re
import socket
import uuid
import subprocess
import sys
import time
import base64
import hashlib
import glob
import shlex
import shutil
import urllib.parse
import urllib.request

from aiohttp import web

PORT = int(os.environ.get("KI_AMP_PORT", "8765"))
VERSION = "2.0"
STATUS_FILE = "/run/pultamp_status.json"
COVER_FILE = "/run/pultamp_cover"   # albumbilde fra oled_display.py (AirPlay/BT)
COVER_RADIO = "/run/pultamp_cover_radio"   # stasjons-/albumbilde fra Lyrion
CTRL_FILE = "/run/pultamp_ctrl.json"       # til oled_display.py
STATE_FILE = "/var/lib/ki-amp/state.json"
_FRESH_INSTALL = not os.path.exists(STATE_FILE)   # første oppstart (ny installasjon) – før load_state skriver fila
DEVICE_ID_FILE = os.path.join(os.path.dirname(STATE_FILE), "device_id")
_device_id = ""


def device_id():
    """Fast ID for enheten (mDNS «id», /api/status, Home Assistant, Homey, MQTT). Lagret i DEVICE_ID_FILE.
    Eksisterende enheter beholder vertsnavnet; en ny installasjon får et unikt suffiks hvis navnet er tatt på nettet
    (se resolve_device_id). Før den er avgjort: vertsnavnet."""
    global _device_id
    if not _device_id:
        try:
            _device_id = open(DEVICE_ID_FILE).read().strip()
        except OSError:
            pass
    return _device_id or socket.gethostname()


def _id_taken_on_lan(ident):
    """Annonserer en annen Skjold på LAN-et allerede denne ID-en (mDNS _kipultamp._tcp, txt id=…)?"""
    try:
        own = set(subprocess.run(["hostname", "-I"], capture_output=True, text=True, timeout=3).stdout.split())
        out = subprocess.run(["avahi-browse", "-rpt", "_kipultamp._tcp"], capture_output=True, text=True, timeout=10).stdout
    except Exception:
        return False
    for line in out.splitlines():
        f = line.split(";")
        if f[0] == "=" and len(f) > 9 and f[7] not in own and f'"id={ident}"' in f[9]:
            return True
    return False


def resolve_device_id():
    """Avgjør og lagrer enhets-ID-en én gang. Ny installasjon + ID-en (vertsnavnet) er allerede i bruk av en annen Skjold
    på nettet → «<vertsnavn>-<4 tegn fra machine-id>», så Home Assistant og Homey ser to enheter og ikke én.
    En enhet som har kjørt før (state.json fantes) beholder vertsnavnet, så eksisterende oppføringer ikke brytes."""
    global _device_id
    if os.path.exists(DEVICE_ID_FILE):
        return device_id()
    ident = socket.gethostname()
    if _FRESH_INSTALL and _id_taken_on_lan(ident):
        try:
            mid = open("/etc/machine-id").read().strip()
        except OSError:
            mid = "%012x" % uuid.getnode()
        ident = f"{ident}-{mid[:4]}"
        print(f"Enhets-ID: vertsnavnet er allerede i bruk av en annen Skjold på nettet – bruker {ident}", flush=True)
    try:
        os.makedirs(os.path.dirname(DEVICE_ID_FILE), exist_ok=True)
        with open(DEVICE_ID_FILE, "w") as fh:
            fh.write(ident + "\n")
    except OSError as e:
        print("Enhets-ID ikke lagret:", repr(e), flush=True)
    _device_id = ident
    return ident
RELAY_ACTIVE_LOW = os.environ.get("RELAY_ACTIVE_LOW", "1") == "1"
# Maks X9C-trinn (0-99) ved volum 100 %. 6 ohm / 40 W-høyttalere på 24 V: 85 holder forsterkeren under 40 W.
MAX_TAP = max(10, min(99, int(os.environ.get("KI_AMP_MAX_TAP", "85"))))
PGA_DB = max(-40, min(0, int(os.environ.get("KI_AMP_PGA_DB", "-9"))))   # hovedkortet: fast dempning i PGA2311 (dB, 0 = 2,1 Vrms inn på forsterkeren = klipping)
DSP_WS = os.environ.get("KI_AMP_DSP_WS", "ws://127.0.0.1:1234")   # CamillaDSP (loudness + digitalt volum for AirPlay/BT/USB)
DSP_CAPTURE = os.environ.get("KI_AMP_DSP_CAPTURE", "hw:Loopback,1")
DSP_PLAYBACK = os.environ.get("KI_AMP_DSP_PLAYBACK", "hw:sndrpihifiberry")
DSP_FILE = os.environ.get("KI_AMP_DSP_FILE", "/etc/camilladsp/config.yml")
DSP_FORMAT = os.environ.get("KI_AMP_DSP_FORMAT", "S32LE")   # S16LE for Pi-ens 3,5 mm-utgang (testmodus)
# Lydtest: all lyd (etter EQ og volum) ut på Pi-ens 3,5 mm-kontakt i stedet for forsterkeren/DAC-en (pi/tools/lydtest_jack.sh)
JACK_TEST = os.environ.get("KI_AMP_JACK_TEST", "0") == "1"
# Hodetelefoner på et USB-lydkort (f.eks. Behringer UFO202/UCA202: KI_AMP_HP_DEV=plughw:CODEC): skrus av og på i appen/web
# (POST /api/headphones) – hele kjeden (EQ, eget volum) går dit, og høyttalerne (relé/SDZ) slås av mens de er på.
HP_DEV_ENV = os.environ.get("KI_AMP_HP_DEV", "").strip()
# KI_AMP_MONO=1: L+R summeres (−6 dB hver) til begge utgangene i CamillaDSP – for apparater med ett element (Skjold Radio)

# ---------- GPIO (BCM) ----------
# KI_AMP_BOARD=modules : modulbygget (XH-M562, X9C103S, relékort) – standard
# KI_AMP_BOARD=kit     : Skjold Kit – ferdige moduler uten eget kort: GY-PCM5102 (I2S, XSMT på GPIO 26), TPA3116D2-modul bak
#                        relé på GPIO 27 (høy = på), AUX 1/2 fra to USB-lydkort (UCA202), ingen knapper/encoder. Av/på uten smell:
#                        av = demp i CamillaDSP → XSMT lav → relé av; på = relé på → vent → XSMT høy.
# KI_AMP_BOARD=main    : Pultforsterker hovedkort rev B (PGA2311 på SPI0, knapper/LED/USB-mux via MCP23017 på I2C,
#                        GPIO 27 = «smart relé» (24 V til forsterker + 5 V_SW), GPIO 22 = TPA3116 SDZ, AUX 1 = I2S-ADC, AUX 2 = USB-kodek)
BOARD = os.environ.get("KI_AMP_BOARD", "modules")
# KI_AMP_BOARD=s1f     : Skjold S1 rev F – ferdigmoduler som Kit (PCM5102 I²S + TPA3116 bak relé, AUX 1/2 fra hver sin UCA202,
#                        hodetelefon på UCA202 #1) + knapper, volumhjul, LED-ringer, USB-switch og 4,58″ HDMI-skjerm.
#                        Pinner i pi/config/s1f_pins.yaml, logikk i skjold_s1f.py. Bruker Kit-grenene for lyd og strøm.
S1F = BOARD == "s1f"
S1F_PINS = {}
if S1F:
    import skjold_s1f
    try:
        S1F_PINS = skjold_s1f.load_pins()
    except Exception as _e:
        print("S1F: fant ikke s1f_pins.yaml –", _e, flush=True)
    _usb = S1F_PINS.get("usb_switch") or {}
    for _k, _v in (("KI_AMP_USBSW_PULSE", _usb.get("pulse")), ("KI_AMP_USBSW_SENSE", _usb.get("sense")),
                   ("KI_AMP_USBSW_SENSE_PC1", _usb.get("sense_pc1")), ("KI_AMP_XSMT_PIN", S1F_PINS.get("dac_xsmt") or "none")):
        if _v is not None and not os.environ.get(_k):
            os.environ[_k] = str(_v)
    # relay_active_high i s1f_pins.yaml vinner over RELAY_ACTIVE_LOW i /etc/ki-amp.env (malen har RELAY_ACTIVE_LOW=1,
    # og da ble reléet styrt som lavt-trigget: det klikket aldri med jumperen på H)
    if S1F_PINS.get("relay_active_high") is False:
        os.environ["RELAY_ACTIVE_LOW"] = "1"
    elif S1F_PINS.get("relay_active_high") is True or "RELAY_ACTIVE_LOW" not in os.environ:
        os.environ["RELAY_ACTIVE_LOW"] = "0"
    os.environ.setdefault("KI_AMP_PRODUCT", "s1")
    BOARD = "kit"   # lyd, strøm og relé som Skjold Kit
# Spillernavnet (AirPlay/Spotify/Blåtann/mDNS). Node: «Skjold Node» med mindre brukeren har satt et annet (malverdien
# «Pultforsterker» i ki-amp.env regnes som ikke satt).
NAME = os.environ.get("KI_AMP_NAME", "").strip()
if not NAME or NAME == "Pultforsterker":   # gammelt standardnavn i ki-amp.env
    NAME = ("Skjold Core" if os.environ.get("KI_AMP_NODE_GPIO", "1") == "0" else "Skjold Node") if BOARD == "node" else ("Skjold S1" if BOARD == "main" else "Skjold")
    if os.environ.get("KI_AMP_PRODUCT", "").strip() == "touch":
        NAME = "Skjold Touch"
    if S1F:
        NAME = "Skjold S1"
PIN_RELAY_AMP = 27      # modules: relé 3 (24 V til forsterker)   main: strømrelé + 5V_SW (høy = på)
PIN_RELAY_AUX = 22      # modules: relé lav = DAC, høy = AUX       main: TPA3116 SDZ (høy = forsterker på)
PIN_X9C_INC, PIN_X9C_UD, PIN_X9C_CS = 26, 14, 15   # modules (serial console må være av)
ENC = (23, 24, 25)      # CLK, DT, SW
if BOARD == "main":
    BTN = {}            # knappene sitter på MCP23017 GPA0-4 (AIR, BT, AUX, USB, PWR)
    LED = {}            # LED-ringene på MCP23017 GPB0-3
    LED_POWER = 12      # PWM0
    PIN_DAC_XSMT = 26
    PIN_AMP_SDZ = 22
    PIN_BTN_BAK = 15    # strømknapp bak
    PIN_MCP_INT = 14
    MCP_BTN = {"airplay": 0, "bt": 1, "aux": 2, "usb": 3}; MCP_BTN_POWER = 4
    MCP_LED = {"airplay": 0, "bt": 1, "aux": 2, "usb": 3}; MCP_USB_SEL = 4
    MCP_HP_DET, MCP_HP_EN = 5, 6   # GPA5: hodetelefonjack (bryterkontakt, høy = plugget i), GPA6: EN til TPA6132A2
elif BOARD == "radio":   # Radio Retro: Pi 4 + 3,5 mm + PAM8406, 6 favoritter, SOURCE/◀◀/▶▶, EC11, POWER i toppen
    BTN = {}
    LED = {}
    LED_POWER = 23      # LED-ringen via 2N2222A
    PIN_DAC_XSMT = None
    ENC = (17, 27, 22)
    FAV_BTN = [5, 6, 13, 19, 26, 16]
    FAV_LED = [2, 4, 7, 14, 15, 24]
    RADIO_BTN = {"source": 20, "prev": 21, "next": 12}
elif BOARD == "test":   # testbenk: Pi 4 alene, lyd på 3,5 mm, knapper/LED rett på headeren (unngår I2C, SPI, UART)
    BTN = {"airplay": 5, "bt": 6, "aux": 13, "usb": 19}
    LED = {"airplay": 16, "bt": 20, "aux": 21, "usb": 12}
    LED_POWER = 23
    PIN_DAC_XSMT = None
    ENC = (17, 27, 22)
elif BOARD == "node":   # Skjold Node: pinner fra node_pins.json (se docstring)
    NODE_FORBIDDEN = {0, 1, 2, 3, 14, 15, 18, 19}   # HAT-EEPROM, I²C (OLED + ADS1115), UART, I²S-klokker
    NODE_DEFAULT = {"btn": {"radio": 23, "airbt": 24, "prev": 25, "next": 7},
                    "hold": {"radio": 1.0, "airbt": 2.0, "prev": 3.0, "next": 1.0},
                    "led": {"radio": 12, "airbt": 16, "prev": 20, "next": 21},
                    "both_hold": 3.0, "led_hz": 1000, "led_active_high": True, "bounce": 0.05,
                    "adc": {"port": 1, "addr": 0x48, "ch": 0, "gain": 4.096},
                    "pot": {"vref": 3.3, "hz": 20.0, "alpha": 0.35, "hyst": 2, "dead": 1.5, "invert": False, "metode": "auto"},
                    "rc": {"gpio": 17, "c": 1e-6, "r_ser": 1000.0, "r_pot": 10000.0, "n": 5, "hz": 10.0}}

    def _node_pins():
        cfg = {k: (dict(v) if isinstance(v, dict) else v) for k, v in NODE_DEFAULT.items()}
        here = os.path.dirname(os.path.abspath(__file__))
        cands = [os.environ.get("KI_AMP_NODE_PINS", ""), "/etc/skjold/node_pins.json",
                 os.path.join(here, "..", "skjold", "node", "config", "node_pins.json"),
                 "/opt/skjold/src/skjold/node/config/node_pins.json"]
        for path in cands:
            if not path or not os.path.isfile(path):
                continue
            try:
                with open(path) as fh:
                    pj = json.load(fh)
                if int(pj.get("schema", 1)) < 2:   # rev A/B (ST7735 + encoder): andre pinner – bruk standardverdiene
                    print(f"Node-pinner: {path} er schema {pj.get('schema', 1)} (gammel TFT/encoder-Node) – hoppes over", flush=True)
                    continue
                for b in pj["knapper"]["liste"]:
                    cfg["btn"][b["id"]] = int(b["gpio"])
                    cfg["hold"][b["id"]] = float(b.get("hold_s", cfg["hold"].get(b["id"], 2.0)))
                cfg["both_hold"] = float(pj["knapper"].get("hold_begge_s", cfg["both_hold"]))
                cfg["bounce"] = max(0.005, float(pj["knapper"].get("bounce_ms", 50)) / 1000)
                for l in pj.get("leds", {}).get("liste", []):
                    cfg["led"][l["for"]] = int(l["gpio"])
                cfg["led_hz"] = max(100, int(pj.get("leds", {}).get("pwm_hz", 1000)))
                cfg["led_active_high"] = bool(pj.get("leds", {}).get("aktiv_hoy", True))
                a, po = pj.get("adc") or {}, pj.get("potmeter") or {}
                cfg["adc"].update(port=int(a.get("i2c_port", 1)), addr=int(str(a.get("adresse", "0x48")), 16),
                                  ch=int(po.get("adc_kanal", a.get("kanal", 0))), gain=float(a.get("gain_v", 4.096)))
                cfg["pot"].update(vref=float(po.get("vref_v", 3.3)), hz=float(po.get("poll_hz", 20)), alpha=float(po.get("glatting", 0.35)),
                                  hyst=float(po.get("hysterese", 2)), dead=float(po.get("dodsone_pct", 1.5)), invert=bool(po.get("inverter", False)),
                                  metode=str(po.get("metode", "auto")).lower())
                rc = po.get("rc") or {}
                cfg["rc"].update({k: t(rc[j]) for k, j, t in (("gpio", "gpio", int), ("c", "kondensator_f", float), ("r_ser", "seriemotstand_ohm", float),
                                                              ("r_pot", "pot_ohm", float), ("n", "prover", int), ("hz", "poll_hz", float)) if j in rc})
                print(f"Node-pinner fra {os.path.normpath(path)}", flush=True)
                break
            except Exception as ex:
                print(f"Node-pinner: kunne ikke lese {path}: {ex}", flush=True)
        # aldri rør I²C/UART/HAT-EEPROM/I²S-pinner, og ingen dobbeltbruk
        used = set()
        for grp in ("btn", "led"):
            for k, p in list(cfg[grp].items()):
                if p in NODE_FORBIDDEN or p in used:
                    print(f"Node-pinner: GPIO{p} ({grp}/{k}) er reservert eller i bruk – hoppes over", flush=True)
                    del cfg[grp][k]
                else:
                    used.add(p)
        if cfg["rc"]["gpio"] in NODE_FORBIDDEN or cfg["rc"]["gpio"] in used:
            print(f"Node-pinner: RC-potmeter GPIO{cfg['rc']['gpio']} er reservert eller i bruk – RC-måling av", flush=True)
            cfg["rc"]["gpio"] = None
        return cfg

    NODE = _node_pins()
    BTN = {}            # knappene settes opp i setup_buttons (egen logikk for Node)
    LED = {}            # ringene er PWMLED (node_leds)
    LED_POWER = None    # ingen strømknapp/strømring på Node
    PIN_DAC_XSMT = None
    ENC = None          # ingen encoder på OLED-Noden – volum fra potmeteret (ADS1115)
    NODE_GPIO = os.environ.get("KI_AMP_NODE_GPIO", "1") == "1"   # 0 = Skjold Core: ren Pi uten knapper/potmeter/LED-ringer
    NODE_BUTTONS = NODE_GPIO and os.environ.get("KI_AMP_NODE_BUTTONS", "1") == "1"
elif BOARD == "kit":   # Skjold Kit: alt styres fra appen/HA – ingen knapper, LED-er eller encoder på GPIO
    BTN = {}
    LED = {}
    LED_POWER = None
    _xs = os.environ.get("KI_AMP_XSMT_PIN", "26").strip().lower()
    PIN_DAC_XSMT = None if _xs in ("", "none", "0", "off") else int(_xs)   # GY-PCM5102 XSMT (loddebro H3L åpen), høy = lyd
    ENC = None
else:
    BTN = {"airplay": 5, "bt": 6, "aux": 12, "usb": 13}
    LED = {"airplay": 7, "bt": 8, "aux": 9, "usb": 10}
    LED_POWER = 11      # PWM
    PIN_DAC_XSMT = None
BTN_POWER = {"radio": 3, "test": 26, "main": None, "kit": None}.get(BOARD, 16)
# KI_AMP_POWER_PIN=17: power-knappen på en annen GPIO (BCM), f.eks. når hovedkortet mangler MCP23017
_pp = os.environ.get("KI_AMP_POWER_PIN", "").strip()
POWER_PIN_ENV = int(_pp) if _pp.isdigit() else None   # main: POWER via MCP23017 (GPIO16 er PGA2311 CS) + knapp bak GPIO 15


def _pin_map(name):
    """«airplay:5,bt:6,aux:13,usb:4» → {"airplay": 5, …} (BCM). Ugyldige deler hoppes over."""
    out = {}
    for part in os.environ.get(name, "").split(","):
        k, _, v = part.partition(":")
        if k.strip() and v.strip().isdigit():
            out[k.strip()] = int(v.strip())
    return out


# Hovedkortet uten MCP23017: kildeknappene og ringene rett på GPIO. Navnene som på hovedkortet:
# airplay = «BT/AirPlay», bt = «RADIO», aux = AUX (1/2), usb = USB. F.eks. KI_AMP_BTN_PINS=airplay:5,bt:6,aux:13,usb:4
if BOARD == "main":
    BTN = BTN or _pin_map("KI_AMP_BTN_PINS")
    LED = LED or _pin_map("KI_AMP_LED_PINS")

if S1F and S1F_PINS.get("relay") is not None:
    PIN_RELAY_AMP = int(S1F_PINS["relay"])   # BTN/LED/ENC håndteres av skjold_s1f (Kit-grenene ser ingen knapper)

SPOTIFY_ON = os.environ.get("KI_AMP_SPOTIFY", "1") == "1"   # Spotify Connect (librespot, ki-spotify.service)
PLEX_ON = os.environ.get("KI_AMP_PLEX", "0") == "1"           # Plex-spiller (Plexamp headless / Caldera Music, ki-plex.service)
if BOARD == "node":
    INPUTS = ["radio", "airplay", "bt"]
elif BOARD == "main":
    INPUTS = ["radio", "airplay", "bt", "aux", "aux2", "usb"]
elif BOARD == "kit":
    INPUTS = ["radio", "airplay", "bt", "aux", "aux2"]
else:
    INPUTS = ["radio", "airplay", "bt", "aux", "usb"]
if S1F:
    INPUTS = INPUTS + ["usb"]   # PC 1/PC 2 via USB-gadget + UGREEN-switch
if SPOTIFY_ON:
    INPUTS = INPUTS + ["spotify"]
if PLEX_ON:
    INPUTS = INPUTS + ["plex"]
ROON_ON = os.environ.get("KI_AMP_ROON", "1" if os.path.isdir("/opt/RoonBridge") else "0") == "1"   # Roon-endepunkt (RoonBridge)
if ROON_ON:
    INPUTS = INPUTS + ["roon"]
CYCLE = ["radio", "airplay", "bt", "usb"] if BOARD == "radio" else INPUTS   # SOURCE-knappen
LEVEL_SOURCES = ["airplay", "bt", "usb", "radio", "aux", "aux2", "spotify", "plex", "roon"]   # eget nivå per kilde (ALSA softvol «KI <kilde>» på kortet Loopback)
state = {"power": True, "input": "airplay", "volume": 30, "mute": False, "bt_pairing": False,
         "loudness": True, "loudness_level": 5, "voice": True,
         "presets": [None] * 6, "preset": 0,
         "auto_input": os.environ.get("KI_AMP_AUTO_INPUT", "1") == "1",
         "mix": os.environ.get("KI_AMP_MIX", "0") == "1",
         "usb_pc": 1,   # usb_pc: aktiv PC på USB-delingsswitchen, 1 eller 2
         "headphones": False,   # hodetelefoner i front-jacken (hovedkortet)
         "last_wireless": "airplay",   # sist brukte trådløse kilde (airplay/bt) – «BT»-knappen på hovedkortet
         "speakers": True,      # høyttalerne (reléet til forsterkeren) – kan slås av for seg, lyden går fortsatt til hodetelefoner/USB
         "hp_automute": os.environ.get("KI_AMP_HP_AUTOMUTE", "1") == "1",   # demp høyttalerne når hodetelefoner plugges i
         "warm": False,         # Pi-en er for varm (snitt ≥ 85 °C i ett minutt): volumet holdes på maks 75 til snittet er under 80 °C
         "overtemp": False,     # NTC på kjøleribben over ~75 °C (MCP GPA7) – TPA3116 dempes til den er under ~50 °C
         "levels": {"airplay": 100, "bt": 100, "usb": 100, "radio": 100, "aux": 100, "aux2": 100, "spotify": 100, "plex": 100, "roon": 100},   # nivå per kilde (miks)
         "ui_event": None,      # Node: {"name":"settings","t":…} når ◀◀ holdes 3 s (skjermprosessen viser innstillinger)
         "poweroff": False,     # sammen med rebooting: true = slår av (ikke omstart)
         "boot_s": 45,          # siste målte oppstartstid (s, glidende snitt i /var/lib/skjold/boot_time) – «tilbake om ca. N s»
         "rebooting": False,    # settes ~1,5 s før daemonen starter omstart/slår av (skjermen viser omstart-animasjonen)
         "input_seq": 0,        # teller som øker for hver knapp-/potmeterhendelse
         "night": False,        # nattmodus (S1: dobbelttrykk på power, HA/Homey/appen)
         "night_ev": None,      # siste nattmodus-hendelse til skjermen: {"on","src","steps","t"}
         "hp_volume": 30,       # eget hodetelefonvolum (innstilling hpOwn)
         "settings": {}}
spotify = {"connected": False, "playing": False, "paused": False, "title": "", "artist": "", "album": "", "cover": "",
           "duration": 0, "position": 0, "user": "", "event": "", "t": 0.0, "pos_t": 0.0}
plex = {"available": False, "playing": False, "paused": False, "title": "", "artist": "", "album": "", "cover": "",
        "duration": 0, "position": 0, "t": 0.0}   # Plex-spilleren (pollet fra :32500, se plex_thread)   # siste librespot-hendelse (POST /api/spotify)   # innstillingsmodellen fra appen/web (skjold_settings.js) – se SETTINGS_DEF
LEVELS_ON = os.environ.get("KI_AMP_LEVELS", "1" if BOARD in ("main", "kit") else "0") == "1"   # mix: ikke stopp de andre digitale kildene ved kildebytte   # loudness 0–10 dB · presets: radiokanal 1–6 · auto_input: bytt kilde når noe begynner å spille
_x9c_pos = None
_pairing_until = 0.0
menu = {"open": False, "idx": 1, "until": 0.0, "stepped": 0.0}   # kanalmeny på OLED (hold volumknotten 1 s i radio)
MENU_S = 6.0
MENU_AUTOPLAY_S = 1.8   # radiomenyen: valgt favoritt spiller av seg selv så lenge etter siste trykk

# ---------- maskinvare ----------
class _Dummy:
    value = False


def _mk(cls, *a, **k):
    """Lag én GPIO-enhet; feiler den (pinne opptatt, ikke koblet), fortsetter resten likevel."""
    try:
        return cls(*a, **k)
    except Exception as e:
        print(f"GPIO {a[0] if a else ''} ikke tilgjengelig ({cls.__name__}): {e}", flush=True)
        return None


EARLY_DIR = os.environ.get("SKJOLD_RUN_DIR", "/run/skjold")   # skjold-early.service (skjold/os/skjold_early.py)
BOOT_TIME_FILE = os.environ.get("SKJOLD_BOOT_TIME", "/var/lib/skjold/boot_time")


def _release_early_leds(wait=1.0):
    """skjold-early.service kjører LED-jaget fra like etter kjernen. Be den slippe pinnene (SIGUSR1) før vi tar dem."""
    try:
        with open(os.path.join(EARLY_DIR, "early.pid")) as fh:
            pid = int(fh.read().strip() or 0)
        os.kill(pid, 10)   # SIGUSR1
    except Exception:
        return
    t_end = time.time() + wait
    while time.time() < t_end and not os.path.exists(os.path.join(EARLY_DIR, "early-leds-free")):
        time.sleep(0.02)


def read_boot_time(default=45):
    """Glidende snitt av oppstartstiden (skrives av Skjold OS når den har kontakt med daemonen)."""
    try:
        with open(BOOT_TIME_FILE) as fh:
            raw = fh.read().strip()
        v = json.loads(raw)
        v = v.get("avg") if isinstance(v, dict) else v
        return max(5, min(600, int(round(float(v)))))
    except Exception:
        return default


try:
    from gpiozero import Button, DigitalOutputDevice, OutputDevice, PWMLED, RotaryEncoder, LED as GLED
    HW = True
    if BOARD == "node" and not os.environ.get("GPIOZERO_PIN_FACTORY"):
        try:   # lgpio: tidsstyrt PWM (tx_pwm) i lgpio-biblioteket – jevnere enn gpiozero sin Python-tråd ved 1 kHz
            from gpiozero import Device
            from gpiozero.pins.lgpio import LGPIOFactory
            Device.pin_factory = LGPIOFactory()
        except Exception as e:
            print("lgpio-fabrikk ikke tilgjengelig (LED-PWM blir gpiozero-standard):", e, flush=True)
except Exception as e:
    print("Kjører uten GPIO:", e)
    HW = False

class _OpenDrainOut:
    """Utgang for lavt-triggede relémoduler (IN til GND = på): på = trekk pinnen til 0 V, av = slipp den (høyimpedans).
    En 5 V-modul slår da helt av – med vanlig 3,3 V høy på IN kan optokobleren lede litt og releet bli stående på."""
    def __init__(self, pin):
        import lgpio
        self.pin, self.lg, self._v = pin, lgpio, False
        self.h = lgpio.gpiochip_open(0)
        lgpio.gpio_claim_input(self.h, pin, lgpio.SET_PULL_NONE)

    @property
    def value(self):
        return self._v

    @value.setter
    def value(self, on):
        on = bool(on)
        if on == self._v:
            return
        self.lg.gpio_free(self.h, self.pin)
        if on:
            self.lg.gpio_claim_output(self.h, self.pin, 0)
        else:
            self.lg.gpio_claim_input(self.h, self.pin, self.lg.SET_PULL_NONE)
        self._v = on

    def on(self): self.value = True
    def off(self): self.value = False


# KI_AMP_AMP_RELAY_ACTIVE_LOW=1 (hovedkortet): forsterker-releet er en lavt-trigget modul (klikker når IN går til GND)
AMP_RELAY_ACTIVE_LOW = os.environ.get("KI_AMP_AMP_RELAY_ACTIVE_LOW", "0") == "1"

relay_amp = relay_aux = _Dummy()
dac_xsmt = None
led_power = None
leds, fav_leds = {}, []
node_leds = {}
if HW:
    if BOARD == "radio":
        fav_leds = [l for l in (_mk(GLED, p) for p in FAV_LED) if l]
    elif BOARD == "main":
        if AMP_RELAY_ACTIVE_LOW:
            relay_amp = _mk(_OpenDrainOut, PIN_RELAY_AMP) or _Dummy()   # lavt-trigget relémodul (IN til GND = på)
        else:
            relay_amp = _mk(OutputDevice, PIN_RELAY_AMP, active_high=True, initial_value=False) or _Dummy()     # strømrelé + 5V_SW
        amp_sdz = _mk(OutputDevice, PIN_AMP_SDZ, active_high=True, initial_value=False) or _Dummy()         # TPA3116 SDZ: høy = på
        dac_xsmt = _mk(OutputDevice, PIN_DAC_XSMT, active_high=True, initial_value=False)
        # PGA2311 bit-banges (SPI0 er opptatt av TFT og touch): MOSI GPIO 0, SCLK GPIO 1, CS GPIO 16
        pga_pins = (_mk(DigitalOutputDevice, 0, initial_value=False), _mk(DigitalOutputDevice, 1, initial_value=False), _mk(DigitalOutputDevice, 16, initial_value=True))
        pga = pga_pins if all(pga_pins) else None
        if not pga:
            print("PGA2311 (bit-bang GPIO 0/1/16) ikke tilgjengelig", flush=True)
    elif BOARD == "kit":
        # relémodul i H-modus (jumper på H): høy = 24 V til forsterkeren. Starter AV – apply_power slår på i riktig rekkefølge.
        if os.environ.get("RELAY_ACTIVE_LOW", "0") == "1":   # lavt-trigget modul (L): på = IN til GND, av = slipp pinnen (modulen trekker opp)
            relay_amp = _mk(_OpenDrainOut, PIN_RELAY_AMP) or _Dummy()
        else:
            relay_amp = _mk(OutputDevice, PIN_RELAY_AMP, active_high=True, initial_value=False) or _Dummy()
        if PIN_DAC_XSMT is not None:
            dac_xsmt = _mk(OutputDevice, PIN_DAC_XSMT, active_high=True, initial_value=False)
    elif BOARD == "modules":
        relay_amp = _mk(OutputDevice, PIN_RELAY_AMP, active_high=not RELAY_ACTIVE_LOW, initial_value=True) or _Dummy()
        relay_aux = _mk(OutputDevice, PIN_RELAY_AUX, active_high=not RELAY_ACTIVE_LOW, initial_value=False) or _Dummy()
        x_inc = _mk(DigitalOutputDevice, PIN_X9C_INC, initial_value=True)
        x_ud = _mk(DigitalOutputDevice, PIN_X9C_UD, initial_value=False)
        x_cs = _mk(DigitalOutputDevice, PIN_X9C_CS, initial_value=True)
    elif BOARD == "node" and NODE_GPIO:   # LED-ringene: lgpio tx_pwm ≥ 1 kHz (3,5 mm-lyden bruker maskinvare-PWM0/1)
        _release_early_leds()
        node_leds = {k: l for k, l in ((k, _mk(PWMLED, p, active_high=NODE["led_active_high"], frequency=NODE["led_hz"]))
                                       for k, p in NODE["led"].items()) if l}
    # KI_AMP_LED_ACTIVE_LOW=1: ringene er koblet fra 5 V (LED +) til GPIO-en (LED −), som trekker lavt for å tenne.
    # Gir full lysstyrke uten transistor for 3–6 V-ringer (GPIO-en ser aldri mer enn ca. 2 V når ringen er av).
    _ah = os.environ.get("KI_AMP_LED_ACTIVE_LOW", "0") != "1"
    leds = {k: l for k, l in ((k, _mk(GLED, v, active_high=_ah)) for k, v in LED.items()) if l}
    led_power = _mk(PWMLED, LED_POWER, frequency=400, active_high=_ah) if LED_POWER is not None else None


class Mcp23017:
    """I2C I/O-ekspander på hovedkortet: GPA0-4 knapper (pull-up, aktiv lav), GPA5 jack-deteksjon, GPA6 HP-EN (ut),
    GPB5 overtemperatur (høy = kjøleribben > ~75 °C), GPB0-3 LED-ringer, GPB4 USB-mux (0 = PC 1)."""
    IODIRA, IODIRB, GPPUA, GPIOA, GPIOB, OLATA, OLATB, GPINTENA, IOCON = 0x00, 0x01, 0x0C, 0x12, 0x13, 0x14, 0x15, 0x04, 0x0A

    def __init__(self, addr=0x20, bus=1):
        self.addr, self.ok, self.olata, self.olatb, self.lock = addr, False, 0, 0, threading.Lock()
        try:
            from smbus2 import SMBus
            self.bus = SMBus(bus)
            self._w(self.IOCON, 0x04)                       # IOCON ODR: INTA open-drain (GPIO 14 er også UART TXD)
            self._w(self.IODIRA, 0xBF)                      # GPA6 (HP-EN) ut, resten inn
            self._w(self.GPPUA, 0x3F)                       # pull-up på knappene GPA0-4 og jack-deteksjon GPA5 (GPA7 drives av Schmitt-inverteren)
            self._w(self.GPINTENA, 0x3F); self._w(self.OLATA, 0x00)
            self._w(self.IODIRB, 0x20); self._w(self.OLATB, 0x00)   # GPB5 = overtemperatur inn (fra 74LVC1G14), resten ut
            self.ok = True
            print(f"MCP23017 på 0x{addr:02x} klar", flush=True)
        except Exception as e:
            print("MCP23017 ikke tilgjengelig:", e, flush=True)

    def _w(self, reg, val):
        self.bus.write_byte_data(self.addr, reg, val & 0xFF)

    def read_buttons(self):
        """Sett med trykte knapper (bitnummer) – aktiv lav."""
        if not self.ok:
            return set()
        with self.lock:
            v = self.bus.read_byte_data(self.addr, self.GPIOA)
        return {i for i in range(8) if not (v >> i) & 1}

    def read_overtemp(self):
        """GPB5 høy = kjøleribben er for varm (74LVC1G14-utgangen)."""
        if not self.ok:
            return False
        with self.lock:
            v = self.bus.read_byte_data(self.addr, self.GPIOB)
        return bool((v >> MCP_OVERTEMP) & 1)

    def set_b(self, bit, on):
        if not self.ok:
            return
        with self.lock:
            self.olatb = (self.olatb | (1 << bit)) if on else (self.olatb & ~(1 << bit))
            try:
                self._w(self.OLATB, self.olatb)
            except Exception as e:
                print("MCP23017:", e, flush=True)

    def set_a(self, bit, on):
        """Utgang på port A (bare GPA6 = HP-EN er satt som utgang)."""
        if not self.ok:
            return
        with self.lock:
            self.olata = (self.olata | (1 << bit)) if on else (self.olata & ~(1 << bit))
            try:
                self._w(self.OLATA, self.olata)
            except Exception as e:
                print("MCP23017:", e, flush=True)


class VButton:
    """Programvareknapp med samme grensesnitt som gpiozero.Button (when_pressed/held/released) – matet fra MCP23017."""
    def __init__(self, hold_time=2.0):
        self.hold_time = hold_time; self.when_pressed = self.when_held = self.when_released = None
        self._down = None; self._held = False

    def update(self, pressed, now):
        if pressed and self._down is None:
            self._down = now; self._held = False
            if self.when_pressed: self.when_pressed()
        elif pressed and not self._held and now - self._down >= self.hold_time:
            self._held = True
            if self.when_held: self.when_held()
        elif not pressed and self._down is not None:
            self._down = None
            if self.when_released: self.when_released()


mcp = Mcp23017() if (HW and BOARD == "main") else None


def x9c_step(n):
    if not HW or n == 0 or BOARD != "modules" or not (x_inc and x_ud and x_cs):
        return
    x_ud.value = n > 0
    x_cs.off(); time.sleep(5e-6)
    for _ in range(abs(n)):
        x_inc.off(); time.sleep(5e-6)
        x_inc.on(); time.sleep(5e-6)
    x_cs.on()


def vol_db(v):
    return -80.0 if v <= 0 else max(-60.0, 40.0 * math.log10(v / 100.0))


SPK_TRIM = [0.0, -6.0, -12.0, -18.0, -24.0]   # innstillingen spkTrim: høyttalernivå (fast demping før forsterkeren)


def spk_trim_db():
    """Fast demping av høyttalerne (ikke hodetelefonene), for forsterkere med høy fast gain: da blir lave volum lave."""
    if state.get("headphones"):
        return 0.0
    try:
        return SPK_TRIM[int((state.get("settings") or {}).get("spkTrim", 0))]
    except (TypeError, ValueError, IndexError):
        return 0.0


def pga_write(gain_code):
    """PGA2311: 16 bit (høyre, venstre), MSB først, data leses på stigende SCLK. 0 = mute, 192 = 0 dB, 0,5 dB per trinn."""
    if HW and BOARD == "main" and pga:
        mosi, sclk, cs = pga
        word = ((gain_code & 0xFF) << 8) | (gain_code & 0xFF)
        cs.off()
        for i in range(15, -1, -1):
            sclk.off(); mosi.value = bool((word >> i) & 1); sclk.on()
        sclk.off(); cs.on()


def apply_volume(vol_only=False):
    """AUX: analogt volum (X9C på modulbygget, PGA2311 på hovedkortet). AirPlay/BT/USB: analogt på fast nivå, volum + loudness i CamillaDSP.
    vol_only=True (bare volumet endret, f.eks. mens volumlinjen dras): hopp over nivåene per kilde (amixer) og hele
    DSP-oppsettet – send bare nytt volum til CamillaDSP, så lyden endres i sanntid."""
    global _x9c_pos
    upd = dsp.update_volume if vol_only else dsp.update
    if BOARD in ("radio", "test", "node"):   # bare digitalt volum (CamillaDSP)
        upd(); return
    if BOARD == "kit":   # alt digitalt: volum, nivå per kilde og miks i CamillaDSP/softvol
        if not vol_only: apply_levels()
        upd(); return
    if BOARD == "main":   # rev B: alt er digitalt – PGA2311 står fast, volum og nivåer i CamillaDSP/softvol.
        # Fast analogt nivå (KI_AMP_PGA_DB, standard -9 dB): DAC 2,1 Vrms * -9 dB = 0,74 Vrms = det TPA3116 (26 dB) klarer ved 24 V
        # uten å klippe. Da kan ikke full digital styrke overstyre forsterkeren. Hodetelefonforsterkeren har +6 dB for å kompensere.
        pga_write(0 if (state["mute"] or not state["power"]) else max(1, min(255, 192 + 2 * PGA_DB)))
        if not vol_only: apply_levels()
        upd(); return
    if state["mute"] or not state["power"]:
        target = 0
    elif state["input"] == "aux":
        target = round(state["volume"] * MAX_TAP / 100)
    else:
        target = MAX_TAP
    if _x9c_pos is None:
        x9c_step(-100); _x9c_pos = 0
    x9c_step(target - _x9c_pos); _x9c_pos = target
    upd()


# ---------- Talemeldinger (piper → espeak-ng som reserve), spilles gjennom dmix/CamillaDSP ----------
PHRASES = {
    "bt_pairing": "Bluetooth-paring. Velg Pultforsterker på telefonen.",
    "bt_pairing_timeout": "Ingen enhet koblet til. Paring avsluttet.",
    "bt_connected": "Koblet til {name}.",
    "bt_disconnected": "Bluetooth frakoblet.",
    "input_airplay": "AirPlay.",
    "input_bt": "Bluetooth.",
    "input_aux": "AUX.",
    "input_aux2": "AUX 2.",
    "input_usb": "USB.",
    "input_radio": "Radio.",
    "input_spotify": "Spotify.",
    "input_plex": "Pleks.",
    "radio_preset": "{name}.",
    "radio_saved": "Lagret som kanal {n}.",
    "radio_empty": "Kanal {n} er tom. Hold knappen for å lagre.",
    "power_on": "Pultforsterker er klar.",
    "usb_pc": "USB til {name}.",
    "mix_on": "Miks på.",
    "mix_off": "Miks av.",
    "headphones_on": "Hodetelefoner.",
    "headphones_off": "Høyttalere.",
}
# Trøndersk: samme norske Piper-stemme (mann), men replikkene skrevet på trøndersk. Lages på Pi-en og caches.
PHRASES_TR = {
    "bt_pairing": "Blåtann-paring. Finn Pultforsterker på telefon'n, du.",
    "bt_pairing_timeout": "Ingen kobla sæ te. Æ gir opp å lete, æ.",
    "bt_connected": "No e æ kobla te {name}.",
    "bt_disconnected": "Blåtann e kobla fra.",
    "input_airplay": "Ærplei.",
    "input_bt": "Blåtann.",
    "input_aux": "Auks.",
    "input_aux2": "Auks to.",
    "input_usb": "U S B.",
    "input_radio": "Radio.",
    "input_spotify": "Spotify.",
    "input_plex": "Pleks.",
    "radio_preset": "{name}.",
    "radio_saved": "Lagra på kanal {n}, ja.",
    "radio_empty": "Kanal {n} e tom, du. Hold inne knappen for å lagre.",
    "power_on": "Hei hei! No e æ klar, du.",
    "usb_pc": "U S B over te {name}.",
    "mix_on": "Miksing på.",
    "mix_off": "Miksing av.",
    "headphones_on": "Hodetelefona, ja.",
    "headphones_off": "Høgtalera igjen.",
}
# Stemmeprofiler: en = ferdiginnspilt engelsk AI-stemme (pi/sounds, laget med make_sounds.py),
# no = norsk Piper (bokmål), trondersk = norsk Piper med trønderske replikker. Velges i HA/Homey eller /api/voice.
VOICE_PROFILES = {"en": "English (AI)", "no": "Norsk", "trondersk": "Trøndersk"}
PROFILE_PHRASES = {"no": PHRASES, "trondersk": PHRASES_TR}
SOUNDS_DIR = os.environ.get("KI_AMP_SOUNDS", "/usr/local/share/ki-amp/sounds")
_vp = os.environ.get("KI_AMP_VOICE_PROFILE", "").strip() or os.environ.get("KI_AMP_VOICE_LANG", "en").strip()
state["voice_profile"] = _vp if _vp in VOICE_PROFILES else "en"
TTS_DIR = "/var/cache/ki-amp/tts"
PIPER_VOICE = os.environ.get("KI_AMP_PIPER_VOICE", "/opt/piper/no_NO-talesyntese-medium.onnx")


class Voice:
    def __init__(self):
        self._q = []; self._ev = threading.Event()
        threading.Thread(target=self._run, daemon=True).start()

    def say(self, key, delay=0.0, **kw):
        if not state.get("voice", True) or not state["power"] or key not in PHRASES:
            return
        prof = state.get("voice_profile", "en")
        if prof == "en":   # ferdig WAV: radio_preset_3.wav, radio_saved_3.wav … eller bt_pairing.wav
            for name in ([f"{key}_{kw['n']}"] if "n" in kw else []) + [key]:
                f = os.path.join(SOUNDS_DIR, name + ".wav")
                if os.path.exists(f):
                    self._q.append((time.time() + delay, f)); self._ev.set(); return
        table = PROFILE_PHRASES.get(prof, PHRASES)
        self._q.append((time.time() + delay, table.get(key, PHRASES[key]).format(**kw))); self._ev.set()

    def _wav(self, text):
        import hashlib
        os.makedirs(TTS_DIR, exist_ok=True)
        path = os.path.join(TTS_DIR, hashlib.sha1(text.encode()).hexdigest()[:16] + ".wav")
        if not os.path.exists(path):
            piper = subprocess.run(["sh", "-c", "command -v piper"], capture_output=True, text=True).stdout.strip()
            if piper and os.path.exists(PIPER_VOICE):
                subprocess.run([piper, "--model", PIPER_VOICE, "--output_file", path], input=text, text=True,
                               capture_output=True, timeout=30)
            if not os.path.exists(path):
                subprocess.run(["espeak-ng", "-v", "nb", "-s", "150", "-w", path, text], capture_output=True, timeout=15)
        return path if os.path.exists(path) else None

    def warm(self, prof=None):   # lag faste fraser på forhånd, så første melding kommer uten forsinkelse
        prof = prof or state.get("voice_profile", "en")
        if prof == "en" and os.path.isdir(SOUNDS_DIR):
            return   # ferdiginnspilt
        table = PROFILE_PHRASES.get(prof, PHRASES)
        for k, t in table.items():
            if "{" not in t:
                try: self._wav(t)
                except Exception: pass
        for n in range(1, 7):   # kanal 1–6 også
            for k in ("radio_saved", "radio_empty"):
                try: self._wav(table[k].format(n=n))
                except Exception: pass

    def _run(self):
        while True:
            self._ev.wait(); self._ev.clear()
            while self._q:
                t, text = self._q.pop(0)
                if t > time.time():
                    time.sleep(t - time.time())
                try:
                    wav = text if text.endswith(".wav") and os.path.exists(text) else self._wav(text)
                    if wav and state.get("voice", True):
                        subprocess.run(["aplay", "-q", "-D", "default", wav], timeout=20, check=False)
                except Exception as e:
                    print("Talemelding:", e, flush=True)


voice = Voice()


def set_voice(on):
    state["voice"] = bool(on); changed()


def set_voice_profile(prof):
    if prof not in VOICE_PROFILES:
        raise ValueError(f"profil må være en av {list(VOICE_PROFILES)}")
    state["voice_profile"] = prof; changed()
    def _hello():   # lag lydene for profilen, og si hei i den nye stemmen
        voice.warm(prof); voice.say("power_on")
    threading.Thread(target=_hello, daemon=True).start()


# ---------- CamillaDSP (loudness + digitalt volum) ----------
EQ_SRC = {"airplay": "air", "bt": "bt", "radio": "radio", "aux": "aux", "aux2": "aux", "usb": "usb"}
EQ_BANDS = [("Lowshelf", 60, 0.7), ("Peaking", 250, 1.0), ("Peaking", 1000, 1.0), ("Peaking", 4000, 1.0), ("Highshelf", 12000, 0.7)]


def _eq_verdi(x, grense):
    try:
        v = float(x)
    except (TypeError, ValueError, OverflowError):
        return 0.0
    return max(-grense, min(grense, v)) if math.isfinite(v) else 0.0


def eq_profile():
    """EQ-profilen for det som høres nå: hodetelefoner har egen, ellers per kilde (andre strømmetjenester følger AirPlay)."""
    prof = (settings().get("eq") or {})
    k = "hp" if state.get("headphones") else EQ_SRC.get(state["input"], "air")
    p = prof.get(k) or {}
    eq = p.get("eq") if isinstance(p.get("eq"), list) and len(p.get("eq")) == 5 else [0] * 5
    return [_eq_verdi(x, 12.0) for x in eq], p.get("loud", True) is not False


def usb_audio_cards(path="/proc/asound/cards"):
    """USB-lydkort fra /proc/asound/cards → [(id, beskrivelse)]. Behringer UCA222/UCA202 heter «CODEC» («USB Audio CODEC»)."""
    out = []
    try:
        lines = open(path).read().splitlines()
    except Exception:
        return out
    for i, ln in enumerate(lines):
        m = re.match(r"\s*\d+\s+\[(\S+)\s*\]:\s*USB-Audio\s*-\s*(.*)", ln)
        if m:
            out.append((m.group(1), m.group(2).strip()))
    return out


# Node/Core: «Lydutgang» i appen (settings.out) – samme rekkefølge som listen i appene.
OUT_NAMES = ["3,5 mm (innebygd)", "HDMI", "USB-lydkort (UCA222 / UCA202)", "I²S-kort (HiFiBerry / IQaudio)", "Optisk (S/PDIF)"]


def alsa_card_exists(dev, path="/proc/asound/cards"):
    """Finnes kortet i en ALSA-enhet som «plughw:Headphones» / «hw:vc4hdmi0,0»? (Skjold Core på PC/Proxmox har ikke
    Pi-ens Headphones/vc4hdmi – da skal installasjonens utgang brukes i stedet for et kort som ikke finnes.)"""
    m = re.match(r"(?:plug)?hw:([^,]+)", str(dev or ""))
    if not m:
        return True
    try:
        ids = re.findall(r"^\s*\d+\s+\[(\S+)\s*\]", open(path).read(), re.M)
    except Exception:
        return True
    return m.group(1) in ids


def touch_output():
    """Skjold Touch: «Lydutgang» (settings.tOut) 0 = DAC-kortet, 1 = Pi-ens 3,5 mm, 2 = Auto.
    Auto bruker DAC-kortet når det finnes, ellers Pi-ens 3,5 mm (Touch uten DAC-kort, høyttaler i Pi-en)."""
    try:
        v = int((state.get("settings") or {}).get("tOut", 2))
    except (TypeError, ValueError):
        v = 2
    jack = ("plughw:Headphones", "S16LE")
    if v == 1:
        return jack if alsa_card_exists(jack[0]) else None
    if v == 2 and not alsa_card_exists(DSP_PLAYBACK) and alsa_card_exists(jack[0]):
        return jack
    return None


def node_output():
    """(enhet, format) for valgt utgang på Node/Core, eller None = det installasjonen satte (KI_AMP_DSP_PLAYBACK).
    Bare når brukeren faktisk har valgt utgang i appen; USB uten lydkort tilkoblet faller tilbake til standard."""
    if BOARD != "node":
        return None
    if os.environ.get("KI_AMP_PRODUCT", "").strip() == "touch":
        return touch_output()
    cur = (state.get("settings") or {}).get("out")
    try:
        o = int(cur)
    except (TypeError, ValueError):
        return None
    if o in (0, 1):
        dev = ("plughw:Headphones", "plughw:vc4hdmi0")[o]
        if not alsa_card_exists(dev):   # Core på PC/Proxmox: ikke Pi-ens innebygde utganger
            print(f"Lydutgang: {OUT_NAMES[o]} finnes ikke her ({dev}) – bruker {DSP_PLAYBACK}", flush=True)
            return None
        return dev, "S16LE"
    if o == 2:
        cards = usb_audio_cards()
        if not cards:
            print("Lydutgang: USB-lydkort valgt, men ikke funnet – bruker standardutgangen", flush=True)
            return None
        cid = next((c for c, d in cards if c == "CODEC" or "CODEC" in d), cards[0][0])
        return f"plughw:{cid}", "S16LE"
    return None   # I²S / optisk: kortet installasjonen satte opp


def dsp_playback():
    """S1 rev F: med hodetelefoner i går hele kjeden (EQ, volum) til UCA202 #1 i stedet for PCM5102.
    Node/Core: utgangen som er valgt i appen (f.eks. UCA222 på USB)."""
    if JACK_TEST:
        return "plughw:Headphones"
    if HP_DEV_ENV and not S1F and state.get("headphones"):
        return HP_DEV_ENV
    if S1F and state.get("headphones"):
        return s1f_hp_dev()
    no = node_output()
    return no[0] if no else DSP_PLAYBACK


def s1f_hp_dev():
    """S1 rev F: hvilken UCA202 hodetelefonene står i. Innstillingen hpDev (0 = AUX 1, 1 = AUX 2, satt i appen/web-UI-et)
    vinner; uten den brukes audio.headphones i s1f_pins.yaml / KI_AMP_HP_DEV (standard UCA202 #1)."""
    v = (state.get("settings") or {}).get("hpDev")
    if v in (0, 1, "0", "1"):
        return ("plughw:UCA_AUX1", "plughw:UCA_AUX2")[int(v)]
    return str((S1F_PINS.get("audio") or {}).get("headphones") or os.environ.get("KI_AMP_HP_DEV", "plughw:UCA_AUX1"))


def dsp_format():
    if JACK_TEST:
        return "S16LE"
    no = node_output()
    return no[1] if no else DSP_FORMAT


def eff_volume():
    """Volumet som brukes nå: eget hodetelefonvolum når det er slått på (S1 rev F)."""
    if (S1F or HP_DEV_ENV) and state.get("headphones") and settings().get("hpOwn", True):
        return state.get("hp_volume", state["volume"])
    return state["volume"]


def dsp_volume_db():
    """Behold 0–100 på hjul, i apper og i Lyrion. Skaler bare utgangen til S1-høyttalerne."""
    v = eff_volume()
    if PRODUCT == "s1" and not state.get("headphones"):
        maks = (state.get("settings") or {}).get("spkMax", 100)
        if type(maks) is int and 1 <= maks <= 100:
            v = v * maks / 100
    return (vol_db(v) if state["input"] != "aux" or BOARD in ("main", "kit") else 0.0) + spk_trim_db()


def dsp_config():
    eq, loud_ok = eq_profile()
    lvl = state["loudness_level"] if state["loudness"] and loud_ok else 0
    # Tone gjelder alle kilder, i tillegg til de fem båndene i den valgte profilen.
    innst = settings()
    bass, diskant = (_eq_verdi(innst[k], 6.0) for k in ("bass", "treb"))
    balanse = _eq_verdi(innst["bal"], 5.0)
    # Sett av rom for løft i både kildeprofilen og tonekontrollene.
    pre = -max([0.0] + eq) - max(0.0, bass, diskant)
    eqf = "".join(f"""
  eq{i}:
    type: Biquad
    parameters: {{type: {t}, freq: {f}, {'q' if t == 'Peaking' else 'slope'}: {q if t == 'Peaking' else 6}, gain: {g:.1f}}}""" for i, ((t, f, q), g) in enumerate(zip(EQ_BANDS, eq)) if g)
    tone = []
    for navn, typ, frekvens, db in (("bass", "Lowshelf", 150, bass), ("diskant", "Highshelf", 5000, diskant)):
        if db:
            tone.append(navn)
            eqf += f"""
  {navn}:
    type: Biquad
    parameters: {{type: {typ}, freq: {frekvens}, slope: 6, gain: {db:.1f}}}"""
    # Positiv balanse flytter lyden mot høyre. Demp bare motsatt kanal.
    if balanse:
        eqf += f"""
  balanse:
    type: Gain
    parameters: {{gain: {-abs(balanse) * 3:.1f}}}"""
    rq = roomeq_filters()
    spf = speaker_filters(bool(rq))
    pre -= max([0.0] + [g for _f, _q, g in rq]) + max([0.0] + [g for _f, _q, g in spf])
    eqf += "".join(f"""
  rq{i}:
    type: Biquad
    parameters: {{type: Peaking, freq: {f}, q: {q}, gain: {g:.1f}}}""" for i, (f, q, g) in enumerate(rq))
    eqf += "".join(f"""
  sp{i}:
    type: Biquad
    parameters: {{type: Peaking, freq: {f}, q: {q}, gain: {g:.1f}}}""" for i, (f, q, g) in enumerate(spf))
    names = ", ".join(["pre"] + [f"eq{i}" for i, g in enumerate(eq) if g] + tone + [f"sp{i}" for i in range(len(spf))]
                      + [f"rq{i}" for i in range(len(rq))] + ["loud"])
    try:   # romlig stereo / synk-forsinkelse / trådløs sub (pi/skjold_sync/dspblocks.py)
        from skjold_sync import dspblocks
        xf, xm, xs = dspblocks.extra(plug_cfg("xtc"), plug_cfg("sync"), placement=plug_cfg("placement"))
    except Exception as e:
        print("dspblocks:", e); xf, xm, xs = "", "", []
    if os.environ.get("KI_AMP_MONO", "0") == "1":   # ett element: miks ned til mono før alt annet
        xm = """
  mono:
    channels: {in: 2, out: 2}
    mapping:
      - dest: 0
        sources: [{channel: 0, gain: -6.0}, {channel: 1, gain: -6.0}]
      - dest: 1
        sources: [{channel: 0, gain: -6.0}, {channel: 1, gain: -6.0}]""" + xm
        mono_step = "  - type: Mixer\n    name: mono\n"
    else:
        mono_step = ""
    xm = f"mixers:{xm}\n" if xm else ""
    xs = "".join(st + "\n" for st in xs)
    return f"""devices:
  samplerate: 48000
  chunksize: 1024
  queuelimit: 4
  volume_ramp_time: 60
  capture: {{type: Alsa, channels: 2, device: "{DSP_CAPTURE}", format: S32LE}}
  playback: {{type: Alsa, channels: 2, device: "{dsp_playback()}", format: {dsp_format()}}}
filters:
  pre:
    type: Gain
    parameters: {{gain: {pre:.1f}}}{eqf}
  loud:
    type: Loudness
    parameters: {{fader: Main, reference_level: -10.0, high_boost: {lvl * 0.5:.1f}, low_boost: {float(lvl):.1f}, attenuate_mid: false}}{xf}
{xm}pipeline:
{mono_step}  - type: Filter
    channel: 0
    names: [{names}{", balanse" if balanse > 0 else ""}]
  - type: Filter
    channel: 1
    names: [{names}{", balanse" if balanse < 0 else ""}]
{xs}"""


class Dsp:
    """Egen tråd som holder CamillaDSP oppdatert via websocket (python3-websocket).
    update() skyver hele oppsettet (EQ, loudness …) + volum; update_volume() bare volum/demping – den raske veien mens
    volumlinjen i appen dras, så lyden følger fingeren. Websocketen holdes åpen mellom oppdateringene."""
    def __init__(self):
        self._ev = threading.Event(); self._last_cfg = None; self._full = True; self._ws = None
        self._sent = (None, None)
        threading.Thread(target=self._run, daemon=True).start()

    def update(self):
        self._full = True; self._ev.set()

    def update_volume(self):
        self._ev.set()

    def _send(self, ws, cmd):
        ws.send(json.dumps(cmd)); return json.loads(ws.recv())

    def _sjekk(self, websocket):
        """Les volum og demping fra CamillaDSP. Stemmer de ikke med det Skjold sendte sist (f.eks. etter at CamillaDSP
        startet på nytt på fullt volum), send alt på nytt med en gang."""
        if self._sent == (None, None):
            return
        try:
            ws = self._conn(websocket)
            v = float((self._send(ws, "GetVolume").get("GetVolume") or {}).get("value"))
            m = bool((self._send(ws, "GetMute").get("GetMute") or {}).get("value"))
            if abs(v - float(self._sent[0])) > 0.5 or m != bool(self._sent[1]):
                print(f"CamillaDSP: volum {v:.1f} dB / demping {m} stemte ikke – sender på nytt", flush=True)
                self._last_cfg = None
                self._full = True; self._ev.set()
        except Exception:
            self._drop(); self._last_cfg = None; self._full = True; self._ev.set()

    def _conn(self, websocket):
        if self._ws is None:
            self._ws = websocket.create_connection(DSP_WS, timeout=2)
        return self._ws

    def _drop(self):
        try:
            if self._ws is not None: self._ws.close()
        except Exception:
            pass
        self._ws = None

    def _run(self):
        try:
            import websocket
        except Exception as e:
            print("CamillaDSP-styring av (python3-websocket mangler):", e); return
        self._ev.set()   # skyv oppsett og volum ved oppstart
        while True:
            if not self._ev.wait(3):   # ingen endring på 3 s: sjekk at CamillaDSP har riktig volum (den kan ha startet på nytt)
                self._sjekk(websocket)
                continue
            self._ev.clear()
            full = self._full; self._full = False
            cfg = None
            if full:
                try:
                    cfg = dsp_config()
                except NameError:   # tråden starter før resten av daemonen er lastet (f.eks. roomeq_filters) – prøv igjen
                    self._full = True; time.sleep(1); self._ev.set(); continue
                except Exception as e:
                    print("CamillaDSP-oppsett:", e, flush=True); self._full = True; time.sleep(2); self._ev.set(); continue
                try:   # samme oppsett på disk, så CamillaDSP starter riktig etter omstart/krasj
                    if not os.path.exists(DSP_FILE) or open(DSP_FILE).read() != cfg:
                        with open(DSP_FILE + ".tmp", "w") as fh: fh.write(cfg)
                        os.replace(DSP_FILE + ".tmp", DSP_FILE)
                except Exception as e:
                    print("CamillaDSP-fil:", e)
            try:
                ws = self._conn(websocket)
                if cfg is not None and cfg != self._last_cfg:
                    svar = self._send(ws, {"SetConfig": cfg})
                    if (svar.get("SetConfig") or {}).get("result") == "Ok":
                        self._last_cfg = cfg
                    else:
                        # Et avvist oppsett skal ikke hindre volum og demping.
                        self._last_cfg = None
                        print("CamillaDSP avviste oppsettet:", str(svar)[:300], flush=True)
                    self._sent = (None, None)
                db = dsp_volume_db()
                mute = bool(state["mute"]) or not state["power"] or _rele_demp[0]
                if full or self._sent[0] != db:
                    self._send(ws, {"SetVolume": db})
                if full or self._sent[1] != mute:
                    self._send(ws, {"SetMute": mute})
                self._sent = (db, mute)
            except Exception as e:   # CamillaDSP ikke klar ennå / startet på nytt – koble til igjen
                print("CamillaDSP:", e, flush=True); self._drop(); self._last_cfg = None; self._sent = (None, None)
                self._full = True; time.sleep(2); self._ev.set()


dsp = Dsp()


def apply_input():
    if not HW:
        return
    if BOARD == "main":
        if mcp:   # ringene: «BT» (AirPlay + Bluetooth), «RADIO», AUX (1 og 2), USB
            lit = {"airplay": state["input"] in ("airplay", "bt"), "bt": state["input"] == "radio",
                   "aux": state["input"] in ("aux", "aux2"), "usb": state["input"] == "usb"}
            for k, bit in MCP_LED.items():
                mcp.set_b(bit, bool(state["power"] and lit[k] and led_scale() > 0))
    elif BOARD != "kit":
        relay_aux.value = state["input"] == "aux"
    leds_on = led_scale() > 0
    if BOARD == "main":   # ringer rett på GPIO (KI_AMP_LED_PINS): samme betydning som MCP-ringene
        lit = {"airplay": state["input"] in ("airplay", "bt"), "bt": state["input"] == "radio",
               "aux": state["input"] in ("aux", "aux2"), "usb": state["input"] == "usb"}
        for k, led in leds.items():
            led.value = state["power"] and lit.get(k, False) and leds_on
    else:
        for k, led in leds.items():
            led.value = state["power"] and k == state["input"] and leds_on
    if USBSW_FRONT and usbsw.enabled and leds_on:   # PC 1/2-ringen lyser alltid når den er på, AIRPLAY/BT-ringen for AirPlay, BT og Radio
        if "airplay" in leds:
            leds["airplay"].value = state["power"]
        if "bt" in leds:
            leds["bt"].value = state["power"] and state["input"] in ("airplay", "bt", "radio")
    if BOARD == "node":
        apply_node_leds()
    if BOARD == "radio":
        for i, led in enumerate(fav_leds):
            led.value = state["power"] and state["input"] == "radio" and state["preset"] == i + 1 and leds_on
    if state["input"] != "bt" or not state["bt_pairing"]:
        pass  # BT-LED pulserer under parring (se pairing_task)


LED_LEVELS = [100, 60, 30, 0]   # gamle «led» (Høy, Middels, Lav, Av) → ledLevel i %
LED_GAMMA = 2.2                 # opplevd lysstyrke → PWM-andel (øyet er logaritmisk: 50 % opplevd ≈ 22 % duty)
LED_MODES = ["press", "always", "off"]   # ledMode: Ved trykk / Alltid / Av (appen kan også sende indeks 0–2)


def led_level():
    """Opplevd LED-lysstyrke 0–1 fra «ledLevel» (0–100). Eldre oppsett med bare «led» får nivået fra listen."""
    cur = state.get("settings") or {}
    try:
        if "ledLevel" in cur and cur["ledLevel"] is not None:
            return max(0.0, min(1.0, float(cur["ledLevel"]) / 100.0))
        i = int(cur.get("led", 0))
        return LED_LEVELS[i] / 100.0 if 0 <= i < len(LED_LEVELS) else 1.0
    except (TypeError, ValueError):
        return 1.0


def led_duty(b):
    """Opplevd lysstyrke 0–1 → PWM-andel (gamma)."""
    b = max(0.0, min(1.0, float(b)))
    return b ** LED_GAMMA


def led_mode():
    v = (state.get("settings") or {}).get("ledMode", "press")
    if isinstance(v, int) and not isinstance(v, bool):
        return LED_MODES[v] if 0 <= v < len(LED_MODES) else "press"
    return v if v in LED_MODES else "press"


def led_scale():
    """PWM-andel for full ring ved valgt lysstyrke. PWMLED (node, strøm-LED) skaleres; av/på-LED-er
    (MCP23017 på main, gpiozero LED på modules/radio) kan ikke dimmes – de slukkes bare ved 0 %."""
    return led_duty(led_level())


# ---------- Node: LED-ringene (egen tråd, ~50 Hz under animasjoner) ----------
# Alle verdier her er OPPLEVD lysstyrke 0–1; ganges med ledLevel og gjøres om til PWM-andel med gamma til slutt.
LED_FLASH_S = 1.2     # «Ved trykk»: ringen lyser fullt og toner ut over 1,2 s
LED_GLOW_S, LED_GLOW = 1.6, 0.55   # «Ved trykk»: ringen til ny kilde gløder kort når kilden byttes
LED_RINGS = ("radio", "airbt", "prev", "next")
LED_RING_OF_HOLD = {"radio": ("radio",), "src": ("airbt",), "settings": ("prev",), "play": ("next",), "reboot": ("prev", "next")}
_led_fx = {"flash": {}, "glow": (None, 0.0), "last_input": None, "base": {}, "reboot_t0": 0.0, "sent": {}}
_led_wake = threading.Event()


def _input_ring(inp):
    return "radio" if inp == "radio" else "airbt" if inp in ("airplay", "bt", "spotify", "plex") else None


def node_led_flash(ring):
    """Knappetrykk: ringen lyser opp (i modus «press» og «always»)."""
    _led_fx["flash"][ring] = time.time(); _led_wake.set()


def apply_node_leds(playing=None):
    """Node: grunnlyset for modus «Alltid» (RADIO = radio, AIR·BT = AirPlay/Blåtann/Spotify, ◀◀/▶▶ = noe spiller,
    svakt ellers). Selve skrivingen til pinnene gjør node_led_tick (trykk-blink, glød, paring, hold, omstart)."""
    if not node_leds:
        return
    on = state["power"]
    if playing is None:
        try:
            playing = bool(read_status().get("playing"))
        except Exception:
            playing = False
    ring = _input_ring(state["input"])
    _led_fx["base"] = {"radio": 1.0 if on and ring == "radio" else 0.0, "airbt": 1.0 if on and ring == "airbt" else 0.0,
                       "prev": (0.75 if playing else 0.3) if on else 0.0, "next": (0.75 if playing else 0.3) if on else 0.0}
    if _led_fx["last_input"] is not None and state["input"] != _led_fx["last_input"] and ring:
        _led_fx["glow"] = (ring, time.time())
    _led_fx["last_input"] = state["input"]
    node_led_tick()


def node_led_targets(now=None):
    """→ (opplevd lysstyrke per ring 0–1 før ledLevel, animasjon pågår?)."""
    now = time.time() if now is None else now
    out = {k: 0.0 for k in LED_RINGS}
    mode = led_mode()
    if state.get("rebooting"):   # omstart/slå av: alle opp, så toner de ut én etter én
        t = now - (_led_fx["reboot_t0"] or now)
        for i, k in enumerate(LED_RINGS):
            out[k] = 0.0 if mode == "off" else max(0.0, 1.0 - max(0.0, t - 0.25 - i * 0.18) / 0.7)
        return out, t < 2.5
    early = os.path.exists(os.path.join(EARLY_DIR, "early-leds-free")) and not os.path.exists(os.path.join(EARLY_DIR, "os-ready"))
    if early and mode != "off" and _uptime() < 180:   # fortsatt oppstart: fortsett jaget fra skjold-early til Skjold OS er klar
        ph = (now * 1.6) % len(LED_RINGS)
        for i, k in enumerate(LED_RINGS):
            d = (ph - i) % len(LED_RINGS)
            out[k] = max(0.0, 1.0 - d / 1.6)
        return out, True
    if mode == "off":
        return out, False
    anim = False
    if mode == "always":
        out.update({k: v for k, v in _led_fx["base"].items() if k in out})
    for k, t in list(_led_fx["flash"].items()):
        u = (now - t) / LED_FLASH_S
        if u >= 1:
            _led_fx["flash"].pop(k, None); continue
        out[k] = max(out[k], (1 - u) ** 1.5); anim = True
    g, t = _led_fx["glow"]
    if g and mode == "press":
        u = (now - t) / LED_GLOW_S
        if u < 1:
            out[g] = max(out[g], LED_GLOW * (min(1.0, u * 6) if u < 0.17 else (1 - u) / 0.83)); anim = True
        else:
            _led_fx["glow"] = (None, 0.0)
    for key, h in list(_press.items()):   # hold: ringen følger fremdriften
        el = now - h["t0"]
        if el < HOLD_SHOW_S:
            anim = True; continue
        p = min(1.0, el / max(0.1, h["dur"]))
        for k in LED_RING_OF_HOLD.get(key, ()):
            out[k] = max(out[k], 0.15 + 0.85 * p)
        anim = True
    if state["bt_pairing"]:
        out["airbt"] = (math.sin(now * 2 * math.pi * 1.1) + 1) / 2; anim = True
    return out, anim


def _uptime():
    try:
        with open("/proc/uptime") as fh:
            return float(fh.read().split()[0])
    except Exception:
        return 1e9


def node_led_tick(now=None):
    """Skriv ringene (bare de som har endret seg). Returnerer True mens noe animeres."""
    if not node_leds:
        return False
    tgt, anim = node_led_targets(now)
    lvl = led_level()
    for k, led in node_leds.items():
        d = round(led_duty(tgt.get(k, 0.0) * lvl), 4)
        if _led_fx["sent"].get(k) == d:
            continue
        try:
            led.value = d; _led_fx["sent"][k] = d
        except Exception as e:
            print("LED-ring:", e, flush=True)
    return anim


def node_led_thread(stop=None):
    while not (stop and stop.is_set()):
        try:
            anim = node_led_tick()
        except Exception as e:
            print("LED-tråd:", e, flush=True); anim = False
        _led_wake.wait(0.02 if anim else 0.25); _led_wake.clear()


# Oppstart: reléet til forsterkeren holdes av til CamillaDSP og lydkortet har startet, så det ikke kommer smell og
# rare lyder fra høyttalerne mens Pi-en starter. KI_AMP_BOOT_RELAY_DELAY = sekunder etter at daemonen er klar.
BOOT_RELAY_DELAY = float(os.environ.get("KI_AMP_BOOT_RELAY_DELAY", "4"))
_boot_hold = [True]
_rele_demp = [False]   # demp i CamillaDSP mens reléet slår av/på, så høyttalerne ikke smeller
RELE_DEMP_S = float(os.environ.get("KI_AMP_RELAY_MUTE_S", "0.3"))   # ventetid etter demping før reléet brytes


def speakers_on():
    """TPA3116 skal være aktiv: på, høyttalerne ikke slått av, ikke dempet av hodetelefoner (auto-demping), og ferdig startet."""
    return (bool(state["power"]) and state.get("speakers", True) is not False and not (state["headphones"] and state["hp_automute"])
            and not state["overtemp"] and not _boot_hold[0])


def apply_relay():
    """Kit / S1 rev F: reléet følger speakers_on(). På: strøm først, la TPA3116 starte i stillhet, så XSMT høy.
    Av: XSMT lav (myk demping i DAC-en), så brytes 24 V."""
    if not HW:
        return
    want = speakers_on()
    if bool(relay_amp.value) == want:
        return
    _rele_demp[0] = True; _safe(dsp.update_volume)   # lyden dempes mykt (CamillaDSP-rampe) før noe slås av eller på
    try:
        if want:
            relay_amp.value = True; time.sleep(float(os.environ.get("KI_AMP_KIT_ON_DELAY", "0.8")))   # TPA3116 starter i stillhet
            if dac_xsmt: dac_xsmt.value = True
            time.sleep(0.05)
        else:
            time.sleep(RELE_DEMP_S)
            if dac_xsmt: dac_xsmt.value = False
            time.sleep(0.1); relay_amp.value = False
    finally:
        _rele_demp[0] = False; _safe(dsp.update_volume)


def _boot_release():
    """Slipp reléet når CamillaDSP kjører (eller etter maks 30 s) + BOOT_RELAY_DELAY."""
    t0 = time.time()
    while time.time() - t0 < 30:
        try:
            if subprocess.run(["systemctl", "is-active", "--quiet", "camilladsp"], timeout=5).returncode == 0:
                break
        except Exception:
            break
        time.sleep(0.5)
    time.sleep(BOOT_RELAY_DELAY)
    _boot_hold[0] = False
    print("Høyttalere: oppstart ferdig, reléet kan slås på", flush=True)
    _apply_speakers()


def _apply_speakers():
    if BOARD == "kit" or S1F or HP_DEV_ENV:
        _safe(apply_relay)
    elif BOARD == "main":   # hovedkortet: reléet er strøm til hele kortet; høyttalerne styres med SDZ (apply_headphones)
        _safe(apply_headphones)
    elif HW:
        _safe(lambda: setattr(relay_amp, "value", speakers_on()))


def set_speakers(on):
    state["speakers"] = bool(on)
    _apply_speakers()
    changed()


def apply_headphones():
    """Hodetelefonforsterker (TPA6132A2 EN på MCP GPA6) følger jacken; høyttalerne dempes via SDZ hvis auto-demping er på."""
    dsp.update()   # egen EQ-profil for hodetelefoner (S1 rev F: også utgangen – CamillaDSP spiller til UCA202 #1)
    if (S1F or HP_DEV_ENV) and HW:   # høyttalerne av (relé) mens hodetelefonene står i, eller når de er slått av
        apply_relay()
    if not (HW and BOARD == "main"):
        return
    if mcp:
        mcp.set_a(MCP_HP_EN, state["power"] and state["headphones"])
    amp_sdz.value = speakers_on()


MCP_OVERTEMP = 5   # GPB5 (port B) – GPA7/GPB7 kan ikke brukes som innganger (Microchip-errata)


def set_overtemp(hot):
    if hot == state["overtemp"]:
        return
    state["overtemp"] = hot
    print("OVERTEMPERATUR: kjøleribben er for varm – forsterkeren dempes" if hot else "Temperatur OK igjen – forsterkeren er på", flush=True)
    if HW and BOARD == "main":
        amp_sdz.value = speakers_on()
    changed()


def set_headphones(plugged):
    if plugged == state["headphones"]:
        return
    state["headphones"] = plugged
    apply_headphones(); changed()
    voice.say("headphones_on" if plugged else "headphones_off")


def set_hp_automute(on):
    state["hp_automute"] = bool(on); apply_headphones(); changed()


def apply_power():
    if HW and BOARD == "main":   # rekkefølge mot plopp: av = XSMT/SDZ lav, så strøm; på = strøm, vent, så XSMT/SDZ høy
        if state["power"]:
            relay_amp.value = True; time.sleep(0.3)
            if dac_xsmt: dac_xsmt.value = True
            apply_volume(); time.sleep(0.2); apply_headphones()
        else:
            amp_sdz.value = False
            if mcp: mcp.set_a(MCP_HP_EN, False)
            if dac_xsmt: dac_xsmt.value = False
            time.sleep(0.1); relay_amp.value = False
    elif HW and BOARD == "kit":   # modulene har ingen SDZ: demp digitalt og i DAC-en (XSMT, myk rampe) før 24 V brytes
        if state["power"]:
            apply_relay()   # bare hvis høyttalerne er på, ikke hodetelefoner med auto-demping, og oppstarten er ferdig
            time.sleep(0.05)
        else:
            dsp.update(); time.sleep(0.15)   # CamillaDSP demper (power av) – lyden er borte før noe slås av
            apply_relay()
    elif HW:
        relay_amp.value = speakers_on()
    if HW:
        if led_power:
            led_power.value = (1.0 if state["power"] else 0.1) * led_scale()
        apply_input()
    apply_volume()   # mute i CamillaDSP + PGA2311 i standby
    # OLED av i standby håndteres av oled_display.py via ctrl-filen
    units = [u for u in ("shairport-sync", "bluealsa-aplay", "ki-usb-audio", "ki-squeezelite", "ki-aux1", "ki-aux2", "ki-spotify", "ki-plex")   # bare tjenester som er slått på
             if subprocess.run(["systemctl", "is-enabled", "--quiet", u], check=False).returncode == 0]
    if not state["power"]:   # stopp det som spiller pent før tjenestene tas ned
        airplay_spilte = False
        try:
            raw = read_raw(); airplay_spilte = bool(raw.get("playing")) and raw.get("source") == "airplay"
        except Exception:
            pass
        _pause_others("")
        if lyr.info.get("mode") == "play":
            lyr.cmd(["pause", "1"])
        _power_off_t[0] = time.time()
        if settings().get("wake", True):
            # «Slå på ved signal»: AirPlay, Blåtann og Spotify blir stående i standby, så de kan vekke forsterkeren.
            # Spilte AirPlay, startes mottakeren på nytt – da kobles avsenderen fra i stedet for å spille videre i stillhet.
            if airplay_spilte and "shairport-sync" in units:
                subprocess.run(["systemctl", "try-restart", "shairport-sync"], check=False, timeout=20,
                               stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            units = [u for u in units if u not in WAKE_UNITS]
    subprocess.run(["systemctl", "start" if state["power"] else "stop", *units],
                   check=False, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


WAKE_UNITS = ("shairport-sync", "bluealsa-aplay", "ki-spotify")   # mottakerne som kan vekke forsterkeren fra standby
WAKE_GRACE_S = 8            # så lenge etter «av» ser vi bort fra signal (avsenderen rekker å stoppe)
_power_off_t = [0.0]


def wake_decision(power, playing, source, quiet_seen, wake_on, since_off):
    """Skal forsterkeren slås på av et signal? Gir (vekk, quiet_seen).

    Den våkner bare når noe BEGYNNER å spille i standby: først må det ha vært stille (quiet_seen), ellers ville en
    telefon som overser «pause» slått forsterkeren på igjen rett etter at du slo den av."""
    if power:
        return False, False
    if not playing:
        return False, True
    if quiet_seen and wake_on and source in ("airplay", "bt", "spotify") and since_off > WAKE_GRACE_S:
        return True, False
    return False, quiet_seen


# ---------- innstillinger (app/web, samme nøkler som skjold_settings.js) ----------
SETTINGS_DEF = {"out": 3, "bass": 0, "treb": 0, "bal": 0, "vstart": 0, "vmax": 0, "perIn": True, "hpOwn": True, "hpDev": 0, "spkTrim": 0, "spkMax": 100, "lvlAux": 0, "lvlUsb": 0,
                "name": 0, "nameCustom": "", "updChannel": 0, "updAuto": True, "setupDone": False, "nAux1": "AUX 1", "nAux2": "AUX 2", "nUsb1": "PC 1", "nUsb2": "PC 2", "hold": 2,
                "voice": True, "lang": 0, "vv": 1, "dim": 1, "off": 1, "clock": True, "clockStyle": 0, "saver": 0, "bright": 0, "led": 0, "ledLevel": 100, "ledMode": "press", "auto": 1, "wake": True,
                # Musikktjenester – lagres her så appen (iOS/Android) og web-UI-et deler innloggingene
                "ytmEn": False, "ytmUser": "", "ytmCookie": "", "ndEn": False, "ndUrl": "", "ndUser": "", "ndPass": "",
                "plexEn": False, "plexUrl": "", "plexToken": "",
                # Podme (pi/skjold_podme.py): Schibsted-kontoen, så podkastene du følger i Podme (også premium) kommer med
                "podmeEmail": "", "podmePass": "",
                # Music Assistant (bibliotek for TIDAL/Qobuz/Deezer/Spotify/YouTube Music/Plex/Jellyfin/podkaster)
                "maEn": False, "maUrl": "", "maToken": "",
                # yubal: last ned det du søker etter og ikke har, rett inn i Navidrome-biblioteket (pi/skjold_yubal.py)
                "yubalUrl": "", "yubalAuto": True, "yubalAlbum": False,
                # ESPHome-nøkkelen (api: encryption: key) for Skjold-tilbehøret (Kassett, Hjul, Hylle, Fjernkontroll …):
                # én felles nøkkel, delt med alle Skjold-enhetene, vist i web-UI-et for secrets.yaml og Home Assistant
                "navSkjul": [], "esphomeKey": "",
                # Skjold Touch-skjermen (synkes med app og web-UI)
                "tRole": 0, "tOut": 2, "tStandby": 1, "tIdle": 0, "tNight": False, "tTips": True,
                # Skjold Touch: startside, ringeklokke (0 kamera, 1 bare varsel, 2 av), nattmodus (0 av, 1 tidsplan, 2 HA/Homey, 3 på)
                "tStart": 0, "tBell": 0, "tKal": True, "tNav": 0, "tLyd": 1, "tLydP": -1, "tNightMode": 0, "tNStart": 22, "tNEnd": 7, "tVoice": False, "tWake": 0, "tMic": True, "tBright": 100,
                # Skjold S1: dobbelttrykk på power (0 = Nattmodus, 1 = Av) og Nattlys-klokke i nattmodus
                "dblPower": 0, "nightLight": True,
                # Hjemskjermen: rekkefølge og synlighet for seksjonene (skjold_homelayout.py) – per enhet, synkes til alle klienter
                "homeLayout": [],
                "eq": {k: {"preset": p, "eq": e, "loud": k != "hp"} for k, p, e in (("air", 0, [0, 0, 0, 0, 0]), ("bt", 1, [5, 2, 0, 0, 1]), ("radio", 2, [-2, -1, 2, 3, 1]),
                                                                                     ("aux", 0, [0, 0, 0, 0, 0]), ("usb", 0, [0, 0, 0, 0, 0]), ("hp", 3, [2, 1, 0, -2, -3]))}}
VMAX = [100, 90, 80, 70]; VSTART = [None, 20, 30, 40]; LANG_PROFILE = {0: "no", 1: "en"}
SETTINGS_APPLIED = {"out", "tOut", "eq", "bass", "treb", "bal", "dblPower", "nightLight", "hpOwn", "hpDev", "spkTrim", "spkMax", "led", "ledLevel", "ledMode", "name", "nameCustom", "voice", "lang", "vmax", "vstart", "nUsb1", "nUsb2", "wake", "bright", "dim", "off", "clock", "clockStyle"}   # bright/dim/off/clock*: Skjold OS   # resten lagres og vises, men styrer ingenting ennå


def settings():
    s_ = dict(SETTINGS_DEF); s_["eq"] = {k: dict(v) for k, v in SETTINGS_DEF["eq"].items()}
    cur = state.get("settings") or {}
    for k, v in cur.items():
        if k == "eq" and isinstance(v, dict):
            for src, prof in v.items():
                if src in s_["eq"] and isinstance(prof, dict): s_["eq"][src].update(prof)
        elif k in s_: s_[k] = v
    if "ledLevel" not in cur or cur.get("ledLevel") is None:   # eldre oppsett: bare «led»
        s_["ledLevel"] = int(round(led_level() * 100))
    s_["ledMode"] = led_mode()
    return s_


def apply_settings(changed_keys=()):
    s_ = settings()
    global USBSW_NAMES
    env_names = _usbsw_n + ["PC 1", "PC 2"][len(_usbsw_n):]   # KI_AMP_USBSW_NAMES er standard til brukeren setter navn i appen
    USBSW_NAMES = [str(s_["nUsb1"] if s_["nUsb1"] != SETTINGS_DEF["nUsb1"] else env_names[0])[:16],
                   str(s_["nUsb2"] if s_["nUsb2"] != SETTINGS_DEF["nUsb2"] else env_names[1])[:16]]
    if {"eq", "bass", "treb", "bal", "out", "tOut"}.intersection(changed_keys) or ("hpDev" in changed_keys and S1F and state.get("headphones")):
        dsp.update()   # out: ny lydutgang (Node/Core) · hpDev: hodetelefonene flyttet til den andre UCA202-en
    if "voice" in changed_keys: state["voice"] = bool(s_["voice"])
    if "lang" in changed_keys and LANG_PROFILE.get(int(s_["lang"]) if str(s_["lang"]).isdigit() else -1):
        state["voice_profile"] = LANG_PROFILE[int(s_["lang"])]
    if {"spkTrim", "spkMax"}.intersection(changed_keys):
        apply_volume()
    vmax = VMAX[int(s_["vmax"])] if str(s_["vmax"]).isdigit() and int(s_["vmax"]) < len(VMAX) else 100
    if state["volume"] > vmax:
        state["volume"] = vmax; apply_volume()
    if {"led", "ledLevel", "ledMode"} & set(changed_keys) and HW:
        _safe(apply_input)
        if led_power: _safe(lambda: setattr(led_power, "value", (1.0 if state["power"] else 0.1) * led_scale()))
    if not changed_keys or {"name", "nameCustom"} & set(changed_keys):
        apply_name(force_services=bool(changed_keys))


# ---------- enhetsnavn (AirPlay / Spotify / Blåtann) ----------
NAMES = ["Skjold S1", "Stue", "Kontor", "Soverom"]   # samme liste som skjold_settings.js / app settings.ts
NAME_ENV = NAME   # KI_AMP_NAME eller kortets standard
SHAIRPORT_CONF = os.environ.get("KI_AMP_SHAIRPORT_CONF", "/etc/shairport-sync.conf")
SPOTIFY_DROPIN = os.environ.get("KI_AMP_SPOTIFY_DROPIN", "/etc/systemd/system/ki-spotify.service.d/ki-name.conf")
_name_applied = [None]


def effective_name():
    """Eget navn (nameCustom) > valg fra listen (name, satt av brukeren) > KI_AMP_NAME > kortets standard."""
    s_ = settings()
    custom = re.sub(r'[\x00-\x1f"\\/;]', "", str(s_.get("nameCustom") or "")).strip()[:32]
    if custom:
        return custom
    cur = state.get("settings") or {}
    if "name" in cur:   # bare når brukeren faktisk har valgt i appen; ellers gjelder env/standard
        try:
            return NAMES[int(cur["name"])]
        except Exception:
            pass
    return NAME_ENV


def _airplay_conf_name():
    try:
        with open(SHAIRPORT_CONF) as fh:
            m = re.search(r'^\s*name\s*=\s*"([^"]*)";', fh.read(), flags=re.M)
        return m.group(1) if m else None
    except Exception:
        return None


def _splash_navn(navn):
    """Skriv navnet til oppstartsskjermen (Plymouth) og lag bildet på nytt. install_splash.sh gjør ingenting
    hvis bildet er det samme; ellers oppdateres initramfs (tar litt tid, i bakgrunnen)."""
    try:
        f = os.path.join(os.path.dirname(STATE_FILE), "navn")
        if _read_text(f).strip() == navn:
            return
        with open(f, "w") as fh:
            fh.write(navn + "\n")
        src = _upd_src()
        if src and os.path.isfile(os.path.join(src, "pi", "install_splash.sh")):
            subprocess.run(["bash", os.path.join(src, "pi", "install_splash.sh")], timeout=600,
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    except Exception as e:
        print("Oppstartsskjerm:", e, flush=True)


def apply_name(force_services=False):
    """Sett spillernavnet. Tjenestene (AirPlay, Spotify, Blåtann) endres/restartes bare når navnet faktisk endres
    (ved oppstart kun hvis det avviker fra det installasjonen satte, dvs. KI_AMP_NAME)."""
    global NAME
    new = effective_name()
    old = _name_applied[0]
    NAME = new
    if old is None and not force_services and _airplay_conf_name() not in (None, new):
        force_services = True   # installasjonen satte et gammelt navn (f.eks. «Pultforsterker») i shairport-sync.conf
    if old == new or (old is None and new == NAME_ENV and not force_services):
        _name_applied[0] = new; return
    _name_applied[0] = new
    if HW:
        threading.Thread(target=_splash_navn, args=(new,), daemon=True).start()   # navnet på oppstartsskjermen
    if HW and os.path.exists(AVAHI_SVC):
        threading.Thread(target=start_mdns_avahi, daemon=True).start()   # nytt navn i mDNS-annonsen
    if not HW:
        print(f"navn: «{new}» (simulering – AirPlay/Spotify/Blåtann ikke endret)", flush=True); return
    threading.Thread(target=_apply_name_services, args=(new,), daemon=True).start()


def _apply_name_services(name):
    q = dict(check=False, timeout=20, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    # bare tjenester som faktisk er installert (simulering/testmaskin: ingenting skrives i /etc)
    try:   # AirPlay: name = "…"; i general-blokken
        if not os.path.isfile(SHAIRPORT_CONF): raise FileNotFoundError(SHAIRPORT_CONF + " finnes ikke – hopper over")
        with open(SHAIRPORT_CONF) as fh: conf = fh.read()
        new_conf, n = re.subn(r'^(\s*name\s*=\s*)"[^"]*";', lambda m: m.group(1) + '"' + name + '";', conf, count=1, flags=re.M)
        if n and new_conf != conf:
            with open(SHAIRPORT_CONF, "w") as fh: fh.write(new_conf)
            subprocess.run(["systemctl", "try-restart", "shairport-sync"], **q)
    except Exception as e:
        print("navn/AirPlay:", e, flush=True)
    try:   # Spotify: ki-spotify leser KI_AMP_NAME – drop-in overstyrer /etc/ki-amp.env
        if not os.path.isfile("/etc/systemd/system/ki-spotify.service"): raise FileNotFoundError("ki-spotify er ikke installert – hopper over")
        os.makedirs(os.path.dirname(SPOTIFY_DROPIN), exist_ok=True)
        with open(SPOTIFY_DROPIN, "w") as fh:
            fh.write('[Service]\nEnvironment="KI_AMP_NAME=%s"\n' % name.replace("%", "%%"))
        subprocess.run(["systemctl", "daemon-reload"], **q)
        subprocess.run(["systemctl", "try-restart", "ki-spotify"], **q)
    except Exception as e:
        print("navn/Spotify:", e, flush=True)
    try:
        subprocess.run(["bluetoothctl", "system-alias", name], **q)
    except Exception as e:
        print("navn/Blåtann:", e, flush=True)
    print(f"navn: «{name}» satt for AirPlay/Spotify/Blåtann", flush=True)


def _norm_led_patch(patch, cur):
    """«led» (Høy/Middels/Lav/Av) og «ledLevel» (0–100) holdes i takt; «ledMode» godtar navn eller indeks."""
    patch = dict(patch)
    if "ledLevel" in patch:
        try: patch["ledLevel"] = max(0, min(100, int(round(float(patch["ledLevel"])))))
        except (TypeError, ValueError): patch.pop("ledLevel")
    if "led" in patch and "ledLevel" not in patch:
        try: patch["ledLevel"] = LED_LEVELS[max(0, min(3, int(patch["led"])))]
        except (TypeError, ValueError): pass
    elif "ledLevel" in patch and "led" not in patch:
        v = patch["ledLevel"]; patch["led"] = 0 if v >= 80 else 1 if v >= 45 else 2 if v > 0 else 3
    if "ledMode" in patch:
        m = patch["ledMode"]
        if isinstance(m, int) and not isinstance(m, bool) and 0 <= m < len(LED_MODES): patch["ledMode"] = LED_MODES[m]
        elif m not in LED_MODES: patch.pop("ledMode")
    return patch


import skjold_homelayout as _homelayout   # noqa: E402  (hjemskjermens rekkefølge – validering)


NAV_SKJUL_OK = {"radio", "ytm", "nd", "sw", "ma", "eq"}


def update_settings(patch):
    cur = state.setdefault("settings", {})
    patch = _norm_led_patch(patch, cur)
    for k, v in patch.items():
        if k not in SETTINGS_DEF: continue
        if k == "spkMax" and (type(v) is not int or not 1 <= v <= 100): continue
        if k == "eq":
            if not isinstance(v, dict): continue
            eq = cur.setdefault("eq", {})
            for src, prof in v.items():
                if src in SETTINGS_DEF["eq"] and isinstance(prof, dict):
                    cl = {kk: prof[kk] for kk in ("preset", "eq", "loud") if kk in prof}
                    if "eq" in cl and not (isinstance(cl["eq"], list) and len(cl["eq"]) == 5): cl.pop("eq")
                    eq.setdefault(src, {}).update(cl)
        elif k == "homeLayout":
            cur[k] = _homelayout.clean(v)
        elif k == "navSkjul":   # skjult i sidemenyen (appen og nettleseren): bare kjente id-er
            cur[k] = sorted({str(x) for x in (v if isinstance(v, list) else []) if str(x) in NAV_SKJUL_OK})
        elif k == "esphomeKey":   # ESPHome krever base64 av nøyaktig 32 byte; ugyldig nøkkel lagres ikke
            import base64 as _b64
            v = str(v or "").strip()
            try:
                if v and len(_b64.b64decode(v, validate=True)) != 32:
                    continue
            except Exception:
                continue
            cur[k] = v
        else:
            cur[k] = v
    apply_settings(set(patch)); changed()


# ---------- fjernstyring (Cloudflare Tunnel) – web-UI-et på denne enheten via f.eks. styring.skjold-lab.com ----------
# Enheten der fjernstyring slås på er «master»: tunnelen går hit. Tokenet lagres bare i REMOTE_FILE (0600), aldri i status.
REMOTE_FILE = os.path.join(os.path.dirname(STATE_FILE), "remote.json")
_remote_job = {"busy": False, "log": ""}


def _remote_cfg():
    try:
        with open(REMOTE_FILE) as fh:
            return json.load(fh)
    except Exception:
        return {}


def remote_status():
    cfg = _remote_cfg()
    active = subprocess.run(["systemctl", "is-active", "--quiet", "cloudflared"]).returncode == 0 if HW else bool(cfg.get("enabled"))
    import shutil
    return {"enabled": bool(cfg.get("enabled")), "host": cfg.get("host", ""), "master": bool(cfg.get("enabled")), "active": active,
            "installed": bool(shutil.which("cloudflared")) or not HW, "busy": _remote_job["busy"], "log": _remote_job["log"][-600:],
            "has_token": bool(cfg.get("token"))}


def _remote_run(enable, token, host):
    _remote_job.update(busy=True, log="")
    def log(t):
        _remote_job["log"] += t.rstrip() + "\n"; print("Fjernstyring:", t.rstrip(), flush=True)
    try:
        cfg = _remote_cfg()
        if host: cfg["host"] = host.strip().removeprefix("https://").strip("/")
        if token: cfg["token"] = token.strip()
        if not HW:
            cfg["enabled"] = enable; log("simulering – ingen endring"); return
        q = dict(capture_output=True, text=True, timeout=300)
        if enable:
            if not cfg.get("token"):
                log("Mangler tunnel-token fra Cloudflare."); return
            import shutil
            if not shutil.which("cloudflared"):
                log("Installerer cloudflared …")
                cmds = ["mkdir -p --mode=0755 /usr/share/keyrings",
                        "curl -fsSL https://pkg.cloudflare.com/cloudflare-main.gpg -o /usr/share/keyrings/cloudflare-main.gpg",
                        "echo 'deb [signed-by=/usr/share/keyrings/cloudflare-main.gpg] https://pkg.cloudflare.com/cloudflared any main' > /etc/apt/sources.list.d/cloudflared.list",
                        "apt-get update -qq", "DEBIAN_FRONTEND=noninteractive apt-get install -y -qq cloudflared"]
                for c in cmds:
                    r = subprocess.run(["sh", "-c", c], **q)
                    if r.returncode != 0:
                        log(f"Feilet: {c}\n{(r.stderr or r.stdout)[-300:]}"); return
            subprocess.run(["cloudflared", "service", "uninstall"], **q)
            r = subprocess.run(["cloudflared", "service", "install", cfg["token"]], **q)
            if r.returncode != 0:
                log("cloudflared service install feilet:\n" + (r.stderr or r.stdout)[-400:]); return
            subprocess.run(["systemctl", "enable", "--now", "cloudflared"], **q)
            cfg["enabled"] = True; log("Fjernstyring er på" + (f": https://{cfg['host']}" if cfg.get("host") else "") + ".")
        else:
            subprocess.run(["cloudflared", "service", "uninstall"], **q)
            cfg["enabled"] = False; log("Fjernstyring er av.")
    except Exception as e:
        log(f"Feil: {e!r}")
    finally:
        try:
            os.makedirs(os.path.dirname(REMOTE_FILE), exist_ok=True)
            fd = os.open(REMOTE_FILE, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
            with os.fdopen(fd, "w") as fh: json.dump(cfg, fh)
        except Exception:
            pass
        _remote_job["busy"] = False; changed()


async def h_remote_get(_r):
    return web.json_response(remote_status())


async def h_remote_post(r):
    try:
        b = await r.json()
    except Exception:
        b = {}
    if _remote_job["busy"]:
        return web.json_response({"error": "holder på – vent litt"}, status=409)
    threading.Thread(target=_remote_run, args=(bool(b.get("enable", True)), str(b.get("token") or ""), str(b.get("host") or "")), daemon=True).start()
    await asyncio.sleep(0.2)
    return web.json_response(remote_status())


async def h_settings_get(_r): return web.json_response({"settings": settings(), "applied": sorted(SETTINGS_APPLIED), "schema_version": 1})


async def h_settings_reset(r):
    """POST /api/settings/reset → alle innstillinger tilbake til standard (equalizer-profilene beholdes).
    Wi-Fi, Blåtann-paringer og favoritter røres ikke – det gjør bare tilbakestillingen med power-knappen på S1."""
    update_settings({k: v for k, v in SETTINGS_DEF.items() if k != "eq"})
    return await h_settings_get(r)


# Innlogginger til musikktjenester deles med de andre Skjold-enhetene på nettet (S1, Touch, Node …): logger du inn
# YouTube Music på én, virker det på alle. KI_AMP_SHARE_SETTINGS=0 slår det av.
SHARED_SETTINGS = ("esphomeKey", "ytmEn", "ytmUser", "ytmCookie", "ndEn", "ndUrl", "ndUser", "ndPass", "yubalUrl", "yubalAuto", "yubalAlbum", "plexEn", "plexUrl", "plexToken", "maEn", "maUrl", "maToken", "podmeEmail", "podmePass")
SHARE_SETTINGS = os.environ.get("KI_AMP_SHARE_SETTINGS", "1") != "0"


def _push_shared(patch):
    """Send de delte innstillingene til de andre Skjold-enhetene (bakgrunnstråd; feiler stille for enheter som er av)."""
    for p in _peers():
        if p.get("id") == device_id():
            continue
        try:
            req = urllib.request.Request(p["base"] + "/api/settings", data=json.dumps(patch).encode(), method="POST",
                                         headers={"Content-Type": "application/json", "X-Skjold-Peer": device_id()})
            urllib.request.urlopen(req, timeout=5).read()
        except Exception as e:
            print("Deling av innstillinger til", p.get("navn") or p["base"], "feilet:", e, flush=True)


def _pull_shared():
    """Ved oppstart: hent innlogginger denne enheten mangler fra en annen Skjold (f.eks. ny Touch ved siden av S1)."""
    time.sleep(45)   # la LAN-oppdagelsen finne de andre først
    for p in _peers():
        if p.get("id") == device_id():
            continue
        try:
            with urllib.request.urlopen(p["base"] + "/api/settings", timeout=5) as r:
                theirs = (json.loads(r.read()) or {}).get("settings") or {}
        except Exception:
            continue
        mine = settings()
        patch = {}
        for svc, keys in (("ytmCookie", ("ytmEn", "ytmUser", "ytmCookie")), ("ndUrl", ("ndEn", "ndUrl", "ndUser", "ndPass")),
                          ("plexUrl", ("plexEn", "plexUrl", "plexToken")), ("maUrl", ("maEn", "maUrl", "maToken")),
                          ("podmeEmail", ("podmeEmail", "podmePass")), ("esphomeKey", ("esphomeKey",))):
            if not mine.get(svc) and theirs.get(svc):
                patch.update({k: theirs[k] for k in keys if k in theirs})
        if patch:
            print("Hentet innlogginger fra", p.get("navn") or p["base"] + ":", ", ".join(sorted(patch)), flush=True)
            update_settings(patch)
    # Ingen Skjold på nettet har en ESPHome-nøkkel ennå: lag én og del den
    if not settings().get("esphomeKey"):
        import base64 as _b64
        key = _b64.b64encode(os.urandom(32)).decode()
        update_settings({"esphomeKey": key})
        _push_shared({"esphomeKey": key})
        print("Laget ny ESPHome-nøkkel for Skjold-tilbehøret (delt med de andre Skjold-enhetene)", flush=True)


# Delte innlogginger med tidsstempel (pi/skjold_innlogging.py): nyeste innlogging vinner på alle enhetene, også de som
# var av da du logget inn. SUB/WAVE (plugin) er med. _push_shared over sender fortsatt til eldre Skjold-enheter.
import skjold_innlogging as _innmod   # noqa: E402


def _delt_les(t):
    if t in _innmod.EGNE:   # Skjold Musikk (pi/skjold_musikk.py)
        return musikk_link.delt_les() if musikk_link else {}
    if t in _innmod.INNSTILLINGER:
        s = settings()
        return {k: s.get(k) for k in _innmod.INNSTILLINGER[t][0]}
    c = plug_cfg(t)
    return {k: c.get(k) for k in _innmod.PLUGINS[t][0]}


def _delt_skriv(t, data):
    if t in _innmod.EGNE:
        if musikk_link:
            musikk_link.delt_skriv(data)
        return
    if t in _innmod.INNSTILLINGER:
        update_settings({k: v for k, v in (data or {}).items() if k in _innmod.INNSTILLINGER[t][0]})
        return
    c = plug_cfg(t)
    c.update({k: v for k, v in (data or {}).items() if k in _innmod.PLUGINS[t][0]})
    _plug_save(t, c)
    changed()


deling = _innmod.Deling(os.path.join(os.path.dirname(STATE_FILE), "delt_innlogging.json"), _delt_les, _delt_skriv,
                        lambda: _peers(), lambda: device_id(), aktiv=SHARE_SETTINGS)


async def h_delt(r):
    """GET /api/delt → innloggingene med tidsstempel. POST /api/delt (fra en annen Skjold) → ta imot det som er nyere."""
    if r.method == "POST":
        try:
            b = await r.json()
        except Exception:
            b = {}
        if not isinstance(b, dict):
            return web.json_response({"error": "forventer et objekt"}, status=400)
        nye = await asyncio.get_running_loop().run_in_executor(None, deling.ta_imot, b)
        return web.json_response({"ok": True, "tatt_imot": nye})
    return web.json_response(deling.alle())


async def h_settings_post(r):
    body = await r.json()
    if not isinstance(body, dict): return web.json_response({"error": "forventer et objekt med nøkler"}, status=400)
    fra_annen = bool(r.headers.get("X-Skjold-Peer"))   # ikke send videre det som kom fra en annen enhet
    før = {} if fra_annen else {t: _delt_les(t) for t in _innmod.tjenester_for(body)}
    update_settings(body)
    endret = {t for t, v in før.items() if _delt_les(t) != v}   # logget inn, ut eller endret her
    shared = {k: body[k] for k in SHARED_SETTINGS if k in body}
    if shared and SHARE_SETTINGS and not fra_annen:
        threading.Thread(target=_push_shared, args=(shared,), daemon=True).start()
    if endret:
        deling.endret(endret)
    return await h_settings_get(r)


_saved_state = [""]
_state_loaded = [False]
# changed() kalles fra mange tråder (Lyrion, knapper, HTTP). Uten lås kunne to tråder skrive samme .tmp-fil samtidig:
# den ene byttet inn en halvskrevet fil, den andre feilet («No such file»). Låsen gjør skrivingen én om gangen.
_save_lock = threading.Lock()
_ctrl_lock = threading.Lock()


def save_state():
    # Ikke lagre før load_state() har lest fila: tråder som startes ved import (dørklokke, vinyl, Røst …) kan kalle
    # changed() før main() er i gang, og da ble standardverdiene (tomme innstillinger, ingen favoritter) skrevet over
    # det som var lagret. Det slettet innlogginger og favoritter på Touch ved hver omstart.
    if not _state_loaded[0]:
        return
    with _save_lock:
        _save_state()


def _save_state():
    try:
        os.makedirs(os.path.dirname(STATE_FILE), exist_ok=True)
        data = json.dumps({k: state[k] for k in ("input", "volume", "mute", "loudness", "loudness_level", "voice", "presets", "preset", "auto_input", "mix", "usb_pc", "voice_profile", "levels", "hp_automute", "speakers", "settings", "night", "hp_volume")})
        if data == _saved_state[0]:
            return
        # atomisk: skriv ferdig til en midlertidig fil og bytt – et strømbrudd midt i skrivingen gir aldri en halv fil
        # (som ville nullstilt navn, favoritter og innlogginger ved neste oppstart)
        tmp = STATE_FILE + ".tmp"
        with open(tmp, "w") as fh:
            fh.write(data); fh.flush(); os.fsync(fh.fileno())
        os.replace(tmp, STATE_FILE)
        _saved_state[0] = data
    except Exception as e:   # før: stille – da ble innstillinger og favoritter borte ved neste omstart uten at noe sa fra
        if _saved_state[0] != "feil":
            print("Kunne ikke lagre tilstanden (" + STATE_FILE + "):", repr(e), flush=True)
            _saved_state[0] = "feil"


def load_state():
    try:
        with open(STATE_FILE) as fh:
            saved = json.load(fh)
            if isinstance(saved.get("levels"), dict):
                state["levels"].update({k: int(v) for k, v in saved.pop("levels").items() if k in state["levels"]})
            state.update({k: v for k, v in saved.items() if k in state})
    except Exception:
        pass
    try:
        state["presets"] = norm_presets(state["presets"] if isinstance(state["presets"], list) else [])
    except Exception:
        state["presets"] = [None] * 6
    _state_loaded[0] = True


def write_ctrl():
    with _ctrl_lock:
        _write_ctrl()


def _write_ctrl():
    try:
        tmp = CTRL_FILE + ".tmp"
        with open(tmp, "w") as fh:
            json.dump({**state, "lyrion": lyr.connected, "radio": lyr.info if state["input"] == "radio" else {},
                       "menu": dict(menu) if menu["open"] else None}, fh)
        os.replace(tmp, CTRL_FILE)
    except Exception:
        pass


_SECRET_KEY = re.compile(r"(pass|passord|password|token|cookie|secret|apikey|api_key|key|pin)$", re.I)


def public_settings():
    """Innstillingene slik de vises i /api/status, /api/events og /run/pultamp_ctrl.json: uten passord, tokens og
    plugin-oppsett. (Appene henter hele settet fra /api/settings.)"""
    return {k: v for k, v in (state.get("settings") or {}).items() if k != "plugins" and not _SECRET_KEY.search(k)}


def changed():
    write_ctrl(); save_state()
    try:
        hk_sync()   # Apple Hjem ser av/på, kilde og volum
    except Exception:
        pass


def read_raw():
    """AirPlay/Bluetooth-metadata fra oled_display.py, uavhengig av valgt kilde."""
    try:
        with open(STATUS_FILE) as fh:
            return json.load(fh)
    except Exception:
        return {}


# Etter play/pause fra appen/knappene: vis ny tilstand straks (i opptil 3 s) til kilden selv melder den, så status ikke
# blinker tilbake mens oled_display.py/Lyrion ennå ikke har oppdatert seg.
_transport_hint = {"playing": False, "until": 0.0, "src": ""}
PRODUCT = {"main": "s1", "node": "node" if BOARD != "node" or NODE_GPIO else "core"}.get(BOARD, BOARD)
if S1F:
    PRODUCT = "s1"
if os.environ.get("KI_AMP_PRODUCT", "").strip() in ("s1", "node", "core", "touch"):   # Skjold Touch (7″ berøringsskjerm) m.fl.
    PRODUCT = os.environ["KI_AMP_PRODUCT"].strip()


def read_status():
    st = read_raw()
    raw_ap = st.get("airplay_device", "")
    if state["input"] == "radio":   # metadata fra Lyrion
        r = lyr.info
        st = {"playing": r.get("mode") == "play", "paused": r.get("mode") == "pause", "source": "radio",
              "lyrion_track": bool(r.get("track")), "cover": lyr.cover_id, "title": r.get("song") or r.get("station", ""),
              "artist": r.get("artist") or (r.get("station", "") if r.get("song") else ""),
              "album": r.get("station", ""), "duration": r.get("duration", 0), "position": r.get("time", 0),
              "bt_device": st.get("bt_device", "")}
    elif state["input"] == "spotify" or (spotify["playing"] and not st.get("playing")):
        st = {"playing": spotify["playing"], "paused": spotify["paused"], "source": "spotify", "cover": spotify["cover"],
              "title": spotify["title"], "artist": spotify["artist"], "album": spotify["album"],
              "duration": spotify["duration"], "position": spotify_pos(), "bt_device": st.get("bt_device", "")}
    elif state["input"] == "plex" or (plex["playing"] and not st.get("playing")):
        st = {"playing": plex["playing"], "paused": plex["paused"], "source": "plex", "cover": plex["cover"],
              "title": plex["title"], "artist": plex["artist"], "album": plex["album"],
              "duration": plex["duration"], "position": plex["position"], "bt_device": st.get("bt_device", "")}
    elif state["input"] == "roon" or (ROON_ON and _extras_roon["playing"] and not st.get("playing")):
        st = {"playing": _extras_roon["playing"], "paused": False, "source": "roon", "cover": "", "title": "Roon", "artist": "",
              "album": "", "duration": 0, "position": 0, "bt_device": st.get("bt_device", "")}
    extra = {"presets": [{"n": i + 1, "title": (p or {}).get("title", ""), "logo": _logos.path_for((p or {}).get("icon") or (p or {}).get("image") or "", _logos.logo_name((p or {}).get("title", ""), (p or {}).get("url", ""))) if p else ""} for i, p in enumerate(state["presets"])],
             "presets_count": sum(1 for p in state["presets"] if p), "presets_max": PRESETS_MAX, "radio_now": radio_now(),
             "station": lyr.info.get("station", ""), "lyrion": lyr.connected, "net": net_info(),
             "source_label": (last_play.get("source") or "") if state["input"] == "radio" and last_play.get("source") and lyr.info.get("url") == last_play.get("url") else "",
             "lyrion_server": f"{lyr.host}:{lyr.port}" if lyr.host else "", "lyrion_player": lyr.player,
             # strømmen som spilles, for «Denne enheten» i appene (tom for AirPlay, Blåtann, Spotify, AUX …)
             "listen": listen_path(lyr.info.get("url") or "") if state["input"] == "radio" else ""}
    playing, paused = bool(st.get("playing")), bool(st.get("paused"))
    if _transport_hint["until"] > time.time() and _transport_hint["src"] == st.get("source", ""):
        if playing == _transport_hint["playing"]:
            _transport_hint["until"] = 0   # kilden har tatt igjen
        else:
            playing = _transport_hint["playing"]; paused = not playing
    cover = st.get("cover", "") or ""
    swm = subwave_meta() if st.get("source") == "radio" else None   # SUB/WAVE: låtinfo fra stasjonens API
    if swm and swm["title"]:
        st = {**st, "title": swm["title"], "artist": swm["artist"] or st.get("artist", ""), "album": swm["album"] or swm.get("station") or "SUB/WAVE"}
        if "position" in swm:   # posisjonen i låten (ikke tiden siden radiostrømmen startet), så sangteksten går i takt
            st["position"] = swm["position"]
            st["duration"] = swm.get("duration") or st.get("duration", 0)
        if swm["cover"].startswith(("http://", "https://")): cover = swm["cover"]
    cover_url = cover if cover.startswith(("http://", "https://")) else (f"/api/cover?v={cover}" if cover else "")
    return {**state, "settings": public_settings(), **extra, "lyrion_track": bool(st.get("lyrion_track")), "playing": playing, "paused": paused, "cover_url": cover_url, "product": PRODUCT, "eff_volume": eff_volume(), "source": st.get("source", ""), "cover": cover, "title": st.get("title", ""), "artist": st.get("artist", ""), "album": st.get("album", ""),
            "duration": st.get("duration", 0), "position": st.get("position", 0), "bt_device": st.get("bt_device", ""),
            "name": NAME, "version": VERSION, "id": device_id(), "presets": extra["presets"],
            "presets_count": extra["presets_count"], "presets_max": PRESETS_MAX, "radio_now": extra["radio_now"], "source_label": extra["source_label"], "lyrion_server": extra["lyrion_server"], "lyrion_player": extra["lyrion_player"],
            "usb_names": USBSW_NAMES, "voice_profiles": VOICE_PROFILES, "inputs": INPUTS, "board": "s1f" if S1F else BOARD,
            "spotify": dict(spotify), "plex": dict(plex), "airplay_device": raw_ap or "",
            "bt_pairing_left": max(0, int(round(_pairing_until - time.time()))) if state["bt_pairing"] else 0,
            "menu": dict(menu) if menu["open"] else None, "hold": s1f_hold() or hold_status(), "settings_menu": smenu_status(),
            "sky": sky.kort(), "sleep": sleep_left(), "autostandby": autostandby_left(), "kids": plug_on("kids"), "subwave": subwave_playing(), "subwave_admin": subwave_admin(), "lms_player": lyr.player, "lms_host": lyr.host or "",
            "ui": s1f_ui(), "hw_rev": "F" if S1F else "", "hp_switch": bool(HP_DEV_ENV) and not S1F,
            "night": {"on": bool(state.get("night")), "src": (state.get("night_ev") or {}).get("src", ""),
                      "steps": (state.get("night_ev") or {}).get("steps") or [], "t": (state.get("night_ev") or {}).get("t", 0)},
            **feat_status()}


# ---------- USB-delingsswitch (Ugreen 2 PC → 4 USB) ----------
# Knappen på switchen trykkes via optokobler (PC817) fra USBSW_PULSE. Hvilken PC som er valgt leses fra switchens
# PC 1-LED via en PC817 til USBSW_SENSE (intern pull-up). USBSW_SENSE_PC1 sier hvilket nivå som betyr PC 1.
USBSW_PULSE = os.environ.get("KI_AMP_USBSW_PULSE", "").strip()
USBSW_SENSE = os.environ.get("KI_AMP_USBSW_SENSE", "").strip()
USBSW_SENSE_PC1 = os.environ.get("KI_AMP_USBSW_SENSE_PC1", "low").strip().lower()   # low | high
USBSW_FRONT = os.environ.get("KI_AMP_USBSW_FRONT", "0") == "1"
# opto = via PC817 (GPIO høy = trykk). direct = ledningen fra knappen rett på GPIO: pinnen står åpen (inngang uten pull)
# og trekkes til 0 V under trykket. Bare trygt når knappens «varme» side er 3,3 V eller lavere (mål først!).
HP_DET_INV = os.environ.get("KI_AMP_HP_DET_INV", "0") == "1"   # 1 hvis jacken er koblet motsatt (lav = plugget i)
USBSW_MODE = os.environ.get("KI_AMP_USBSW_MODE", "mux" if BOARD == "main" else "opto").strip().lower()   # mux = TS3USB221 på hovedkortet (MCP GPB4)   # 1 = AIRPLAY-knappen blir PC 1/2, BT-knappen blir AIRPLAY/BT
_usbsw_n = [n.strip() for n in os.environ.get("KI_AMP_USBSW_NAMES", "").split(",") if n.strip()]
USBSW_NAMES = (_usbsw_n + ["PC 1", "PC 2"][len(_usbsw_n):])[:2]   # f.eks. KI_AMP_USBSW_NAMES=MacBook,Jobb-PC


class _OpenDrain:
    """Direkte kobling til knappen: høyimpedans i ro, 0 V under trykk (som en åpen kollektor)."""
    def __init__(self, pin):
        self.pin, self.ok = pin, False
        try:
            import lgpio
            self.lg = lgpio; self.h = lgpio.gpiochip_open(0)
            lgpio.gpio_claim_input(self.h, pin, lgpio.SET_PULL_NONE)
            self.ok = True
        except Exception as e:
            print(f"USB-switch: GPIO {pin} ikke tilgjengelig (direkte):", e, flush=True)

    def on(self):    # trekk knappen til 0 V
        self.lg.gpio_free(self.h, self.pin); self.lg.gpio_claim_output(self.h, self.pin, 0)

    def off(self):   # slipp: tilbake til åpen inngang
        self.lg.gpio_free(self.h, self.pin); self.lg.gpio_claim_input(self.h, self.pin, self.lg.SET_PULL_NONE)


class _LcusRelay:
    """USB-relé med CH340 (LCUS-1/2/4, 1a86:7523): kommandoen A0 <kanal> <0|1> <sum> på 9600 baud.
    Brukes til å «trykke» på knappen til USB-switchen (KI_AMP_USBSW_MODE=lcus)."""
    def __init__(self, dev, ch=1):
        import termios
        self.ch, self.ok = int(ch), False
        try:
            self.fd = os.open(dev, os.O_RDWR | os.O_NOCTTY)
            a = termios.tcgetattr(self.fd)
            a[0] = a[1] = a[3] = 0                      # rå: ingen tegnbehandling, ekko eller linjemodus
            a[2] = termios.CS8 | termios.CREAD | termios.CLOCAL
            a[4] = a[5] = termios.B9600
            termios.tcsetattr(self.fd, termios.TCSANOW, a)
            self.ok = True
            self.off()
        except Exception as e:
            print(f"USB-switch: fant ikke USB-releet på {dev}:", e, flush=True)

    def _send(self, on):
        b = bytes([0xA0, self.ch, 1 if on else 0, (0xA0 + self.ch + (1 if on else 0)) & 0xFF])
        os.write(self.fd, b)

    def on(self): self._send(True)
    def off(self): self._send(False)


def _lcus_dev():
    import glob as _g
    d = os.environ.get("KI_AMP_USBSW_DEV", "").strip()
    if d:
        return d
    by_id = sorted(_g.glob("/dev/serial/by-id/usb-1a86*"))   # stabilt navn selv om ttyUSB-nummeret endrer seg
    return by_id[0] if by_id else "/dev/ttyUSB0"


class UsbSwitch:
    def __init__(self):
        self.pulse = self.sense = None
        self.lock = threading.Lock()

    @property
    def enabled(self):
        return self.pulse is not None

    def start(self):
        if USBSW_MODE == "mux":   # hovedkortet: nivå på MCP23017 GPB4 velger PC direkte – ingen puls, ingen avlesning
            if not mcp or not mcp.ok:
                return
            self.pulse = "mux"; state["usbsw"] = True; state["usb_pc_names"] = USBSW_NAMES
            mcp.set_b(MCP_USB_SEL, state["usb_pc"] == 2)
            print(f"USB-switch: mux på hovedkortet, aktiv {USBSW_NAMES[state['usb_pc'] - 1]}", flush=True); return
        if USBSW_MODE == "lcus":   # USB-relé (CH340) i en av Pi-ens USB-porter: ingen GPIO-pinne
            r = _LcusRelay(_lcus_dev(), os.environ.get("KI_AMP_USBSW_CH", "1"))
            if not r.ok:
                return
            self.pulse = r
            if USBSW_SENSE and HW:
                from gpiozero import DigitalInputDevice
                self.sense = _mk(DigitalInputDevice, int(USBSW_SENSE), pull_up=True, bounce_time=0.05)
                if self.sense:
                    self.sense.when_activated = self.sense.when_deactivated = lambda: _safe(self._update)
                    self._update()
            state["usbsw"] = True; state["usb_pc_names"] = USBSW_NAMES
            print(f"USB-switch: USB-relé (CH340) på {_lcus_dev()}, kanal {r.ch}, avlesning {'GPIO ' + USBSW_SENSE if self.sense else 'av'}, "
                  f"aktiv {USBSW_NAMES[state['usb_pc'] - 1]}", flush=True)
            return
        if not (HW and USBSW_PULSE):
            return
        if USBSW_MODE == "direct":
            self.pulse = _OpenDrain(int(USBSW_PULSE))
            if not self.pulse.ok:
                self.pulse = None; return
        else:
            self.pulse = _mk(DigitalOutputDevice, int(USBSW_PULSE), initial_value=False)
        if USBSW_SENSE:
            from gpiozero import DigitalInputDevice
            self.sense = _mk(DigitalInputDevice, int(USBSW_SENSE), pull_up=True, bounce_time=0.05)
            if self.sense:
                self.sense.when_activated = self.sense.when_deactivated = lambda: _safe(self._update)
                self._update()
        state["usbsw"] = self.enabled; state["usb_pc_names"] = USBSW_NAMES
        print(f"USB-switch: puls GPIO {USBSW_PULSE}, avlesning {'GPIO ' + USBSW_SENSE if self.sense else 'av'} "
              f"(PC 1 = {USBSW_SENSE_PC1}), modus {USBSW_MODE}, aktiv {USBSW_NAMES[state['usb_pc'] - 1]}", flush=True)

    def read(self):
        """1 eller 2 fra LED-avlesningen, None uten avlesning. is_active = pinnen er lav (optokobleren leder)."""
        if not self.sense:
            return None
        low = bool(self.sense.is_active)
        return 1 if low == (USBSW_SENSE_PC1 == "low") else 2

    def _update(self):
        pc = self.read()
        if pc and pc != state["usb_pc"]:
            state["usb_pc"] = pc; changed()
            voice.say("usb_pc", n=pc, name=USBSW_NAMES[pc - 1])
            print("USB-switch:", USBSW_NAMES[pc - 1], flush=True)

    def _press(self):
        self.pulse.on(); time.sleep(0.15); self.pulse.off(); time.sleep(0.5)   # som et trykk; switchen trenger litt tid

    def set(self, pc):
        if not self.enabled:
            raise RuntimeError("USB-switch er ikke satt opp (KI_AMP_USBSW_PULSE)")
        with self.lock:
            if self.pulse == "mux":
                if pc != state["usb_pc"]:
                    mcp.set_b(MCP_USB_SEL, pc == 2); state["usb_pc"] = pc; changed()
                    voice.say("usb_pc", n=pc, name=USBSW_NAMES[pc - 1])
                return
            cur = self.read() or state["usb_pc"]
            if cur == pc:
                return
            self._press()
            if self.sense and self.read() != pc:   # prøv én gang til hvis den ikke byttet
                self._press()
            new = self.read() or pc
            if new != state["usb_pc"]:
                voice.say("usb_pc", n=new, name=USBSW_NAMES[new - 1])
            state["usb_pc"] = new; changed()

    def toggle(self):
        self.set(2 if (self.read() or state["usb_pc"]) == 1 else 1)


usbsw = UsbSwitch()


# ---------- handlinger ----------
def set_power(on):
    was = state["power"]
    state["power"] = bool(on); apply_power()
    if S1F:
        apply_headphones()   # relé av igjen hvis hodetelefonene står i
    changed()
    if state["power"] and not was:
        voice.say("power_on", delay=2.5)   # vent til tjenestene er oppe igjen


def set_input(inp, announce=True):
    if inp in INPUTS:
        prev = state["input"]
        state["input"] = inp
        if inp in ("airplay", "bt"):
            state["last_wireless"] = inp   # «BT»-knappen på hovedkortet går tilbake til den sist brukte trådløse kilden
        apply_input(); apply_volume(); changed()
        if prev != inp:
            if not (state["mix"] and inp != "aux"):   # miks: la AirPlay/BT/USB/Radio spille videre oppå hverandre
                threading.Thread(target=_pause_others, args=(inp,), daemon=True).start()
            if announce:
                voice.say("input_" + inp)


def _airplay_hard_stop(inp):
    """AirPlay 2-avsendere (iPhone) overser ofte «Pause» fra mottakeren. Spiller AirPlay fortsatt etter 3 s, og brukeren
    fortsatt står på den nye kilden, kobles avsenderen fra ved å starte shairport-sync på nytt."""
    time.sleep(3)
    raw = read_raw()
    if state["input"] == inp and inp != "airplay" and raw.get("playing") and raw.get("source") == "airplay":
        print("AirPlay spiller fortsatt etter kildebytte – starter shairport-sync på nytt", flush=True)
        subprocess.run(["systemctl", "try-restart", "shairport-sync"], check=False, timeout=20,
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def _pause_others(inp):
    """Som en ekte inngangsvelger: stopp AirPlay/Bluetooth som spiller på en annen kilde enn den valgte."""
    st = read_status()
    if lyr.info.get("mode") == "play" and inp != "radio":
        lyr.cmd(["pause", "1"])
    if spotify["playing"] and inp != "spotify" and st.get("source") != "spotify":
        spotify_stop()   # Spotify spiller i bakgrunnen mens en annen kilde vises
    if plex["playing"] and inp != "plex" and st.get("source") != "plex":
        plex_cmd("pause")
    # AirPlay/Blåtann som spiller «bak» den valgte kilden: read_status() viser radio/Spotify/Plex når de er valgt, så
    # se på rå status (ellers fortsatte AirPlay å spille, og follow_source satte radioen på pause igjen).
    raw = read_raw()
    if raw.get("playing") and raw.get("source") in ("airplay", "bt") and raw.get("source") != inp \
            and not (st.get("playing") and st.get("source") == raw.get("source")):
        try:
            if raw["source"] == "bt":
                _busctl("call", "org.bluez", _bt_player(), "org.bluez.MediaPlayer1", "Pause")
            else:
                _busctl("call", SPS[0], SPS[1], SPS[2], "Pause")
                threading.Thread(target=_airplay_hard_stop, args=(inp,), daemon=True).start()
        except Exception as e:
            print("Pause AirPlay/Blåtann:", e, flush=True)
    if not st.get("playing") or st.get("source") in ("", inp, "radio"):
        return
    try:
        if st.get("source") == "bt":
            _busctl("call", "org.bluez", _bt_player(), "org.bluez.MediaPlayer1", "Pause")
        elif st.get("source") == "airplay":
            _busctl("call", SPS[0], SPS[1], SPS[2], "Pause")
        elif st.get("source") == "spotify":
            spotify_stop()
        elif st.get("source") == "plex":
            plex_cmd("pause")
    except Exception as e:
        print("Pause annen kilde:", e, flush=True)


LEVEL_CTL = {"airplay": "KI AirPlay", "bt": "KI Bluetooth", "usb": "KI USB", "radio": "KI Radio", "aux": "KI AUX1", "aux2": "KI AUX2",
             "spotify": "KI Spotify", "plex": "KI Plex", "roon": "KI Roon"}


def apply_levels():
    """Nivå per kilde via ALSA softvol (asound.conf) – bare når kontrollene finnes (hovedkortet / rev B-oppsett)."""
    if not LEVELS_ON:
        return
    for src, name in LEVEL_CTL.items():
        v = int(state["levels"].get(src, 100))
        if not state["mix"] and src != state["input"]:   # uten miks: bare valgt kilde slipper gjennom
            v = 0
        subprocess.run(["amixer", "-q", "-c", "Loopback", "sset", name, f"{max(0, min(100, v))}"], check=False,
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def set_level(src, v):
    if src not in LEVEL_SOURCES:
        raise ValueError(f"kilde må være en av {LEVEL_SOURCES}")
    state["levels"][src] = max(0, min(100, int(v))); apply_levels(); changed()


def set_loudness(on=None, level=None):
    if on is not None:
        state["loudness"] = bool(on)
    if level is not None:
        state["loudness_level"] = max(0, min(10, int(level)))
    apply_volume(); changed()


def volume_cap():
    """«Maks volum» fra innstillingene (100, 90, 80 eller 70)."""
    try:
        i = int(settings().get("vmax", 0))
        cap = VMAX[i] if 0 <= i < len(VMAX) else 100
    except (TypeError, ValueError):
        cap = 100
    return min(cap, WARM_VOLUME) if state.get("warm") else cap


# --- Varmevern uten egen sensor (S1 rev F, Node, Touch, Core på Pi): CPU-temperaturen i kassen ---
# 85/78 °C og maks 75 (27.12.2026): med 80/70 og maks 60 ble S1 stående på 60 nesten hele tiden. En Pi 4 i kassen
# ligger rundt 78 °C, så vernet slapp aldri. Pi-en struper selv først ved 80–85 °C.
# 2.1.2027: slipper under 80 °C (ikke 78), og bruker snittet av det siste minuttet. En kort topp over 85 °C (f.eks. under
# en oppdatering) låste ellers volumet, fordi Pi-en i kassen ligger på 78–82 °C og aldri kom under 78.
WARM_ON_C, WARM_OFF_C, WARM_VOLUME = 85.0, 80.0, 75
WARM_SNITT = 12   # målinger i snittet (_warm_tick går hvert 5. s ⇒ ett minutt)
_warm_maal = collections.deque(maxlen=WARM_SNITT)
# Ikke på PC/Proxmox (pi/install_x86.sh setter KI_AMP_PLATFORM=x86): der er thermal_zone0 vertens CPU, som tåler langt
# over 80 °C, og forsterkeren står ikke i samme kasse. Volumet ble da holdt nede bare fordi serveren hadde mye å gjøre.
WARM_GUARD = os.environ.get("KI_AMP_WARM_GUARD", "0" if os.environ.get("KI_AMP_PLATFORM", "").strip() == "x86" else "1") == "1"


def cpu_temp(path="/sys/class/thermal/thermal_zone0/temp"):
    try:
        with open(path) as f:
            return int(f.read().strip()) / 1000.0
    except (OSError, ValueError):
        return None


def warm_decision(temp, warm):
    """For varmt? Slår inn ved 85 °C og slipper først under 80 °C, så det ikke vipper frem og tilbake."""
    if temp is None:
        return bool(warm)
    return True if temp >= WARM_ON_C else False if temp <= WARM_OFF_C else bool(warm)


def _warm_tick():
    if not WARM_GUARD:
        return
    t = cpu_temp()
    if t is not None:
        _warm_maal.append(t)
    if len(_warm_maal) < WARM_SNITT and not state.get("warm"):
        return   # vent på et helt minutt med målinger før vernet kan slå inn
    t = sum(_warm_maal) / len(_warm_maal) if _warm_maal else None
    w = warm_decision(t, state.get("warm"))
    if w == bool(state.get("warm")):
        return
    state["warm"] = w
    print(f"Varmevern {'på' if w else 'av'} ({t:.0f} °C)" + (f": volumet holdes på maks {WARM_VOLUME}" if w else ""), flush=True)
    if w and int(state.get("volume") or 0) > WARM_VOLUME:
        set_volume(WARM_VOLUME)
    changed()


def set_volume(v):
    v = min(int(v), volume_cap())   # gjelder alle veier inn: appen, AirPlay-volum, Lyrion, MQTT, vekking
    if (S1F or HP_DEV_ENV) and state.get("headphones") and settings().get("hpOwn", True):
        state["hp_volume"] = max(0, min(100, int(v)))
        if state["hp_volume"] > 0: state["mute"] = False
        apply_volume(vol_only=True); changed(); return
    state["volume"] = max(0, min(100, int(v)))
    if state["volume"] > 0:
        state["mute"] = False
    apply_volume(vol_only=True); changed()


def set_mute(m):
    state["mute"] = bool(m); apply_volume(); changed()


_pairing_known = ""


def bt_pairing(on=True, reason=""):
    global _pairing_until, _pairing_known
    if on and not state["bt_pairing"]:
        voice.say("bt_pairing")
    elif not on and state["bt_pairing"] and reason == "timeout":
        voice.say("bt_pairing_timeout")
    state["bt_pairing"] = bool(on)
    # S1 rev F: 60 s (pair_s i pinnefila). Ellers 2 minutter, som appene sier.
    secs = float((globals().get("S1F_PINS") or {}).get("timing", {}).get("pair_s", 60)) if S1F else 120
    _pairing_until = time.time() + secs if on else 0
    _pairing_known = read_status().get("bt_device", "") if on else ""
    for args in ([["power", "on"], ["pairable", "on"], ["discoverable", "on"]] if on else [["discoverable", "off"]]):
        subprocess.run(["bluetoothctl", *args], check=False, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=5)
    changed()


# ---------- knapper ----------
def _safe(fn, *a):
    try:
        fn(*a)
    except Exception as e:
        print("Knapp:", e, flush=True)


_power_press_t = 0.0


def _hold_btn(b, short, held, key=None, info=None, on_change=None, ring=None):
    """Kort trykk = short(), hold = held(). gpiozero har ingen «was_held», så vi holder styr på det selv.
    Alt kjøres via _safe – et unntak i en knapp-callback dreper ellers lgpio-tråden og alle knappene slutter å virke.
    key/info: fremdrift i status["hold"] mens knappen holdes (info() → (tittel, undertekst) eller None = ingen hold-handling).
    on_change(): kalles ved trykk og slipp (brukes for «hold begge»)."""
    st = {"held": False}   # gpiozero tillater ikke nye attributter på Button

    def _p():
        st["held"] = False; input_event()
        if ring: node_led_flash(ring)
        if key:
            _press[key] = {"t0": time.time(), "dur": float(getattr(b, "hold_time", 2.0) or 2.0), "info": info}
        if on_change: _safe(on_change)

    def _h():
        st["held"] = True
        if key: _press.pop(key, None)
        _safe(held)

    def _r():
        input_event()
        if key: _press.pop(key, None)
        if on_change: _safe(on_change)
        if not st["held"]:
            _safe(short)
    b.when_pressed, b.when_held, b.when_released = _p, _h, _r


def menu_open():
    if not lyr.connected:
        return
    menu.update(open=True, idx=state["preset"] or 1, until=time.time() + MENU_S, stepped=0.0); write_ctrl()


def menu_close():
    menu["open"] = False; write_ctrl()


def menu_step(d):
    menu["idx"] = (menu["idx"] - 1 + d) % len(state["presets"]) + 1; menu["until"] = time.time() + MENU_S
    menu["stepped"] = time.time(); write_ctrl()


def menu_pick():
    n = menu["idx"]; menu_close()
    if n <= len(state["presets"]) and state["presets"][n - 1]:
        _safe(play_preset, n)
    else:
        voice.say("radio_empty", n=n)


def menu_save():
    n = menu["idx"]; menu_close(); _safe(save_preset, n)


async def menu_task():
    while True:
        if menu["open"] and menu.get("stepped") and time.time() - menu["stepped"] > MENU_AUTOPLAY_S:
            menu["stepped"] = 0.0   # blått til en ny favoritt: spill den (som en bilradio) – hold er ikke nødvendig
            n = menu["idx"]
            if n != state["preset"] or state["input"] != "radio" or lyr.info.get("mode") != "play":
                if n <= len(state["presets"]) and state["presets"][n - 1]:
                    await asyncio.get_running_loop().run_in_executor(None, menu_pick)
        if menu["open"] and time.time() > menu["until"]:
            menu_close()
        if smenu["open"] and time.time() > smenu["until"]:
            smenu_close()
        await asyncio.sleep(0.3)


# ---------- skjermhendelser (Skjold OS): input_seq, hold-fremdrift, bekreftelser, omstart ----------
_press = {}                          # knapp som holdes inne: key → {"t0", "dur", "info"}
_toast = {"v": None, "until": 0.0}   # kort bekreftelse i status["hold"] (f.eks. «Lagret»)
HOLD_SHOW_S = 0.35                   # vis hold-fremdrift først etter dette (et vanlig trykk skal ikke blinke)
REBOOT_DELAY = 1.5


def input_event():
    state["input_seq"] = int(state.get("input_seq") or 0) + 1


def toast(title, sub="", key="radio", secs=2.5, **extra):
    _toast.update(v={"key": key, "p": 1, "title": title, "sub": sub, **extra}, until=time.time() + secs)


def hold_status():
    now = time.time()
    if _toast["v"] and now < _toast["until"]:
        return dict(_toast["v"])
    best = None
    for k, h in list(_press.items()):
        el = now - h["t0"]
        if el < HOLD_SHOW_S:
            continue
        try:
            txt = h["info"]() if h.get("info") else None
        except Exception:
            txt = None
        if not txt:
            continue
        cand = {"key": k, "p": round(min(1.0, el / max(0.1, h["dur"])), 3), "title": txt[0], "sub": txt[1]}
        if best is None or k == "reboot":
            best = cand
    return best


def system_reboot(poweroff=False, why=""):
    """Omstart/slå av: status["rebooting"]=true skrives ut først, så skjermen rekker omstart-animasjonen."""
    if state.get("rebooting"):
        return
    state["rebooting"] = True; state["poweroff"] = bool(poweroff); state["boot_s"] = read_boot_time(); _press.clear()
    _led_fx["reboot_t0"] = time.time(); _led_wake.set()
    print(f"{why or 'Omstart'} – {'slår av' if poweroff else 'starter på nytt'} om {REBOOT_DELAY} s", flush=True)
    save_state(); write_ctrl()

    def _go():
        time.sleep(REBOOT_DELAY)
        if os.environ.get("KI_AMP_NO_REBOOT") == "1":   # test/simulering
            print("KI_AMP_NO_REBOOT=1: hopper over systemctl", flush=True); return
        subprocess.run(["systemctl", "poweroff" if poweroff else "reboot"], check=False)
    threading.Thread(target=_go, daemon=True).start()


async def h_reboot(r):
    try:
        b = await r.json()
    except Exception:
        b = {}
    system_reboot(bool((b or {}).get("poweroff")), "API")
    return j()


# ---------- Wi-Fi i oppsettet (appen) og høyttalertest ----------
def _nm_fields(line):
    """nmcli -t skiller felt med ':' og escaper ':' i verdier som '\\:'."""
    out, cur, esc = [], "", False
    for ch in line:
        if esc: cur += ch; esc = False
        elif ch == "\\": esc = True
        elif ch == ":": out.append(cur); cur = ""
        else: cur += ch
    out.append(cur)
    return out


def _wifi_scan(rescan="auto"):
    r = subprocess.run(["nmcli", "-t", "-f", "IN-USE,SSID,SIGNAL,SECURITY", "device", "wifi", "list", "--rescan", rescan],
                       capture_output=True, text=True, timeout=20)
    if r.returncode:
        raise RuntimeError((r.stderr or r.stdout or "nmcli feilet").strip()[:200])
    nets = {}
    for line in r.stdout.splitlines():
        f = _nm_fields(line)
        if len(f) < 4 or not f[1].strip(): continue
        sec = f[3].upper()
        n = {"ssid": f[1], "signal": int(f[2] or 0) if f[2].isdigit() else 0, "active": f[0].strip() == "*",
             "security": "open" if not sec.strip() or sec.strip() == "--" else "wpa3" if "SAE" in sec or "WPA3" in sec else "wpa2"}
        old = nets.get(n["ssid"])
        if not old or n["active"] or (n["signal"] > old["signal"] and not old["active"]): nets[n["ssid"]] = n
    return sorted(nets.values(), key=lambda n: (not n["active"], -n["signal"]))


# --- Oppsett-nett: eget Wi-Fi med oppsettside når enheten ikke har nett (pi/skjold_setupnet.py) ---
import skjold_setupnet as _snmod      # noqa: E402
setupnet = _snmod.SetupNet({"device_id": lambda: device_id(), "changed": lambda: changed(), "scan": lambda: _wifi_scan("yes"), "port": PORT})
SETUP_NET_ON = os.environ.get("KI_AMP_SETUP_NET", "1").strip() not in ("0", "false", "nei")


def _setupnet_loop():
    while True:
        time.sleep(15)
        setupnet.tick()


_ble = {"proc": None, "state": "", "error": "", "ssid": "", "url": ""}


def _ble_read(proc):
    for line in proc.stdout:
        try:
            ev = json.loads(line)
        except ValueError:
            continue
        _ble.update(state=ev.get("state", ""), error=ev.get("error", ""), ssid=ev.get("ssid", _ble["ssid"]), url=ev.get("url", ""))
        print("Bluetooth-oppsett:", ev, flush=True)
        changed()
    proc.wait()
    if _ble["state"] not in ("done", "error"):
        _ble["state"] = "stopped"
    changed()


def ble_setup(on: bool):
    """Start/stopp Wi-Fi-oppsett over Bluetooth (pi/skjold_improv.py som egen prosess, Improv Wi-Fi)."""
    p = _ble["proc"]
    if p and p.poll() is None:
        p.terminate()
    _ble.update(proc=None, state="", error="", ssid="", url="")
    if on:
        p = subprocess.Popen([sys.executable, "-m", "skjold_improv", (NAME or "Skjold")[:20], str(PORT)], cwd=SRC_DIR,
                             stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True)
        _ble.update(proc=p, state="starting")
        threading.Thread(target=_ble_read, args=(p,), daemon=True).start()
    changed()


def ble_status():
    return {k: v for k, v in _ble.items() if k != "proc"} if _ble["state"] else None


async def h_oppsett(r):
    """GET /oppsett → oppsettsiden (velg Wi-Fi). GET /api/oppsett → tilstanden til oppsett-nettet.
    POST /api/oppsett {start|stop|ble|kabel|skjul}: oppsett-nett for mobilen (QR), Bluetooth eller Ethernet («kabel»: true =
    slå av oppsett-nettet og vent på kabelen, false = oppsett-nettet igjen), startet fra Touch/appen. «skjul»: true =
    skjermen går tilbake til forsterkeren og viser bare «Ingen Wi-Fi» (oppsett-nettet går videre), false = vis oppsettet igjen."""
    if r.method == "POST":
        try:
            b = await r.json()
        except Exception:
            b = {}
        loop = asyncio.get_running_loop()
        if b.get("start"):
            ok = await loop.run_in_executor(None, setupnet.start_manual)
            if not ok:
                return web.json_response({"error": "fikk ikke startet oppsett-nettet (ingen Wi-Fi-brikke?)"}, status=502)
        elif b.get("stop"):
            await loop.run_in_executor(None, setupnet.stop)
        if "kabel" in b:   # Touch: «Bruk kabel» (oppsett-nettet av, vent på Ethernet) eller tilbake til oppsett-nettet
            await loop.run_in_executor(None, setupnet.bruk_kabel, bool(b["kabel"]))
        if "ble" in b:
            await loop.run_in_executor(None, ble_setup, bool(b["ble"]))
        if "skjul" in b:
            setupnet.skjul(bool(b["skjul"]))
        return web.json_response({**(setupnet.status() or {"active": False}), "ble": ble_status()})
    setupnet.hit()
    if r.path.startswith("/api/"):
        return web.json_response(setupnet.status() or {"active": False})
    return web.Response(text=_snmod.page(socket.gethostname(), setupnet.ssid(), PORT), content_type="text/html",
                        headers={"Cache-Control": "no-store"})


async def h_port80(r):
    """Port 80: telefonens «har jeg nett?»-sjekk og http://<navn>.local uten portnummer sendes til riktig side."""
    if setupnet.active:
        setupnet.hit()
        raise web.HTTPFound(f"http://{_snmod.IP}:{PORT}/oppsett")
    host = (r.host or socket.gethostname() + ".local").split(":")[0]
    raise web.HTTPFound(f"http://{host}:{PORT}/")


async def h_wifi_get(_r):
    """GET /api/wifi → {"networks":[{ssid,signal 0-100,security open|wpa2|wpa3,active}]} via NetworkManager (nmcli)."""
    if setupnet.active:
        # Radioen er aksesspunkt: en ny skanning gir ofte bare vårt eget oppsett-nett (som siden filtrerer bort), så
        # listen ble tom. Slå sammen det som ses nå med skanningen fra rett før oppsett-nettet startet.
        try:
            n = await asyncio.to_thread(_wifi_scan)
        except Exception:
            n = []
        seen, out = set(), []
        for x in [x for x in n if not str(x.get("ssid", "")).startswith("Skjold-oppsett-")] + list(setupnet.networks):
            if x.get("ssid") and x["ssid"] not in seen:
                seen.add(x["ssid"]); out.append(x)
        return web.json_response({"networks": sorted(out, key=lambda x: -int(x.get("signal") or 0))})
    try:
        return web.json_response({"networks": await asyncio.to_thread(_wifi_scan)})
    except FileNotFoundError:
        return web.json_response({"error": "nmcli finnes ikke på denne enheten", "networks": []}, status=503)
    except Exception as e:
        return web.json_response({"error": str(e), "networks": []}, status=503)


async def h_wifi_post(r):
    """POST /api/wifi {"ssid","psk"?,"hidden"?:bool,"security"?:"wpa2|wpa3|open"} → kobler til med nmcli."""
    try:
        b = await r.json()
    except Exception:
        b = {}
    ssid, psk = str((b or {}).get("ssid") or "").strip(), str((b or {}).get("psk") or "")
    if not ssid or len(ssid) > 32: return web.json_response({"error": "mangler gyldig ssid"}, status=400)
    if psk and not 8 <= len(psk) <= 63: return web.json_response({"error": "passordet må ha 8–63 tegn"}, status=400)
    if setupnet.active:      # fra oppsettsiden: oppsett-nettet må ned før enheten kan koble til, så svaret kommer først
        setupnet.connect_async(ssid, psk, bool((b or {}).get("hidden")))
        return web.json_response({"ok": True, "ssid": ssid, "pending": True})
    cmd = ["nmcli", "device", "wifi", "connect", ssid] + (["password", psk] if psk else []) + (["hidden", "yes"] if b.get("hidden") else [])
    try:
        res = await asyncio.to_thread(subprocess.run, cmd, capture_output=True, text=True, timeout=45)
    except FileNotFoundError:
        return web.json_response({"error": "nmcli finnes ikke på denne enheten"}, status=503)
    except subprocess.TimeoutExpired:
        return web.json_response({"error": "tidsavbrudd"}, status=504)
    if res.returncode:
        return web.json_response({"error": (res.stderr or res.stdout or "kunne ikke koble til").strip()[:200]}, status=400)
    return web.json_response({"ok": True, "ssid": ssid})


def _test_tone(channel):
    import wave, struct
    path = f"/tmp/skjold-test-{channel}.wav"
    if not os.path.exists(path):
        rate, n = 44100, int(44100 * 0.8)
        with wave.open(path, "wb") as w:
            w.setnchannels(2); w.setsampwidth(2); w.setframerate(rate)
            fr = bytearray()
            for i in range(n):
                env = min(1.0, i / 2000, (n - i) / 2000)
                v = int(9000 * env * math.sin(2 * math.pi * 440 * i / rate))
                fr += struct.pack("<hh", v if channel == "L" else 0, v if channel == "R" else 0)
            w.writeframes(bytes(fr))
    subprocess.run(["aplay", "-q", "-D", "default", path], timeout=10, check=False,
                   stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


async def h_test(r):
    """POST /api/test {"channel":"L"|"R"} → kort 440 Hz-tone i venstre eller høyre høyttaler (aplay)."""
    try:
        b = await r.json()
    except Exception:
        b = {}
    ch = str((b or {}).get("channel") or "").upper()
    if ch not in ("L", "R"): return web.json_response({"error": "channel må være L eller R"}, status=400)
    try:
        await asyncio.to_thread(_test_tone, ch)
    except FileNotFoundError:
        return web.json_response({"error": "aplay finnes ikke på denne enheten"}, status=503)
    except Exception as e:
        return web.json_response({"error": str(e)}, status=500)
    return web.json_response({"ok": True, "channel": ch})


# ---------- innstillingsmeny på Node (◀◀ holdt 3 s) ----------
# (nøkkel, navn, ikon, valg) – nøklene er de samme som i /api/settings (skjold_settings.js). Valg: liste = indeks,
# bool = På/Av, None = bare visning. «auto_input» er en tilstand, ikke en innstilling (samme som POST /api/auto_input).
SMENU_ITEMS = [("bright", "Lysstyrke", "▣", ["Auto", "Høy", "Middels", "Lav"]),
               ("vmax", "Maks volum", "♪", ["100 %", "90 %", "80 %", "70 %"]),
               ("vstart", "Startvolum", "♪", ["Sist brukt", "20", "30", "40"]),
               ("voice", "Talebeskjed", "♪", bool),
               ("lang", "Språk", "♪", ["Norsk", "English", "Svenska", "Dansk"]),
               ("clock", "Standby-klokke", "▣", bool),
               ("clockStyle", "Klokkestil", "▣", ["Node", "Stor", "Analog", "Ord", "Linje", "Dato"]),
               ("dim", "Dimme etter", "▣", ["Av", "30 s", "1 min"]),
               ("off", "Slukk etter", "▣", ["Av", "2 min", "5 min"]),
               ("saver", "Skjermsparer", "▣", ["Omslag og klokke", "Klokke på svart", "Svart"]),
               ("ledLevel", "LED-lysstyrke", "○", ["100 %", "75 %", "50 %", "25 %", "10 %", "0 %"]),
               ("ledMode", "LED-modus", "○", ["Ved trykk", "Alltid", "Av"]),
               ("auto_input", "Auto-kilde", "⇄", bool),
               ("_name", "Navn", "i", None), ("_lyrion", "Lyrion", "◠", None), ("_version", "Programvare", "i", None),
               ("_close", "Lukk", "×", None)]
SMENU_S = 20.0
smenu = {"open": False, "idx": 0, "until": 0.0}


def _smenu_value(k, kind):
    if k == "_name": return NAME
    if k == "_lyrion": return "Tilkoblet" if lyr.connected else "Frakoblet"
    if k == "_version": return VERSION
    if k == "_close": return ""
    v = state["auto_input"] if k == "auto_input" else settings().get(k)
    if k == "ledLevel": return "%d %%" % round(led_level() * 100)
    if k == "ledMode": return kind[LED_MODES.index(led_mode())]
    if kind is bool: return "På" if v else "Av"
    try: return kind[int(v)]
    except (TypeError, ValueError, IndexError): return str(v)


def smenu_status():
    if not smenu["open"]:
        return None
    return {"open": True, "cat": "INNSTILLINGER", "idx": smenu["idx"], "left": max(0, round(smenu["until"] - time.time(), 1)),
            "rows": [{"k": k, "n": n, "icon": ic, "v": _smenu_value(k, kind)} for k, n, ic, kind in SMENU_ITEMS]}


def smenu_open():
    menu["open"] = False
    smenu.update(open=True, idx=0, until=time.time() + SMENU_S)
    state["ui_event"] = {"name": "settings", "t": time.time()}; write_ctrl()


def smenu_close():
    smenu["open"] = False; write_ctrl()


def smenu_step(d):
    smenu["idx"] = (smenu["idx"] + d) % len(SMENU_ITEMS); smenu["until"] = time.time() + SMENU_S; write_ctrl()


def smenu_press():
    """Trykk = neste verdi for raden (lagres med update_settings, som POST /api/settings)."""
    smenu["until"] = time.time() + SMENU_S
    k, _n, _ic, kind = SMENU_ITEMS[smenu["idx"]]
    if k == "_close":
        smenu_close(); return
    if kind is None:
        return
    if k == "auto_input":
        state["auto_input"] = not state["auto_input"]; changed(); return
    cur = settings().get(k)
    if k == "ledLevel":   # 100 → 75 → 50 → 25 → 10 → 0 → 100 (nærmeste trinn under nåverdien)
        steps = [100, 75, 50, 25, 10, 0]; now_ = round(led_level() * 100)
        update_settings({k: next((s_ for s_ in steps if s_ < now_), 100)}); return
    if k == "ledMode":
        update_settings({k: LED_MODES[(LED_MODES.index(led_mode()) + 1) % len(LED_MODES)]}); return
    if kind is bool:
        new = not cur
    else:
        try: new = (int(cur) + 1) % len(kind)
        except (TypeError, ValueError): new = 0
    update_settings({k: new})


# Volumknotten som rullehjul mens innstillingsmenyen er åpen: knotten endrer ikke volumet da, men flytter markøren ett
# hakk per POT_MENU_STEP volumprosent. Når menyen lukkes, gjelder knotten volum igjen fra der den står (soft takeover).
POT_MENU_STEP = 6
_pot_menu = {"ref": None, "last": None}


def pot_volume(new):
    """Kalles av potmeter-trådene (ADS1115 og RC) med knottens nye verdi 0–100."""
    last, _pot_menu["last"] = _pot_menu["last"], new
    if smenu["open"]:
        ref = _pot_menu["ref"]
        if ref is None:
            ref = _pot_menu["ref"] = last if last is not None else new
        d = int((new - ref) / POT_MENU_STEP)
        if d:
            _pot_menu["ref"] = ref + d * POT_MENU_STEP
            input_event(); smenu_step(max(-3, min(3, d)))
        return
    _pot_menu["ref"] = None
    if new != state["volume"]:
        input_event(); _safe(set_volume, new)


def setup_buttons():
    if not HW:
        return []
    objs = []
    if BOARD == "radio":
        for i, pin in enumerate(FAV_BTN):   # kort trykk = spill kanal, hold 2 s = lagre det som spiller
            b = _mk(Button, pin, pull_up=True, bounce_time=0.05, hold_time=2.0)
            if not b:
                continue
            _hold_btn(b, lambda n=i + 1: play_preset(n), lambda n=i + 1: save_preset(n))
            objs.append(b)
        src = _mk(Button, RADIO_BTN["source"], pull_up=True, bounce_time=0.05) or _Dummy()
        src.when_pressed = lambda: _safe(lambda: set_input(CYCLE[(CYCLE.index(state["input"]) + 1) % len(CYCLE)] if state["input"] in CYCLE else CYCLE[0]))
        objs.append(src)
        for k, act in (("prev", "previous"), ("next", "next")):
            b = _mk(Button, RADIO_BTN[k], pull_up=True, bounce_time=0.05) or _Dummy()
            b.when_pressed = lambda a=act: _safe(transport, a)
            objs.append(b)
    if BOARD == "node":
        return setup_node_buttons() if NODE_BUTTONS else []
    if BOARD == "kit":   # ingen knapper på kit-bygget (åpne GPIO-er skulle ellers gitt falske trykk)
        print("Knapper: ingen (Skjold Kit – styres fra appen/HA)", flush=True)
        return []
    mcp_btns = {}
    if BOARD == "main" and mcp and mcp.ok:   # knappene via MCP23017 – pollet fra INT-pinnen og hvert 50 ms
        for name, bit in MCP_BTN.items():
            mcp_btns[name] = VButton(hold_time=2.0)
        mcp_btns["power"] = VButton(hold_time=3.0)
        bits = dict(MCP_BTN, power=MCP_BTN_POWER)

        hp_last, hp_since = [state["headphones"]], [time.time()]

        def mcp_poll():
            while True:
                try:
                    pressed = mcp.read_buttons(); now = time.time()
                    for name, vb in mcp_btns.items():
                        if (bits[name] in pressed) != (vb._down is not None) and not vb.when_held:
                            input_event()   # knapper uten _hold_btn (som teller selv)
                        vb.update(bits[name] in pressed, now)
                    # jack-bryteren: kontakten ligger mot OUTL (0 V) uten plugg = lav; plugg inn bryter den = pull-up = høy
                    _safe(lambda: set_overtemp(mcp.read_overtemp()))   # GPB5 høy = for varmt
                    plugged = (MCP_HP_DET not in pressed) != HP_DET_INV
                    if plugged == hp_last[0]:
                        hp_since[0] = now
                    elif now - hp_since[0] > 0.15:   # 150 ms stabilt før vi tror på det
                        hp_last[0] = plugged; hp_since[0] = now
                        _safe(lambda: set_headphones(plugged))
                except Exception as e:
                    print("MCP-knapper:", e, flush=True); time.sleep(1)
                time.sleep(0.03)
        threading.Thread(target=mcp_poll, daemon=True).start()
        bak = _mk(Button, PIN_BTN_BAK, pull_up=True, bounce_time=0.05)
        if bak:
            bak.when_pressed = lambda: _safe(lambda: set_power(not state["power"]))   # strømknappen bak
            objs.append(bak)
    for name, pin in (BTN.items() if not mcp_btns else [(n, None) for n in MCP_BTN]):
        b = mcp_btns[name] if mcp_btns else _mk(Button, pin, pull_up=True, bounce_time=0.05, hold_time=2.0)
        if not b:
            continue
        if USBSW_FRONT and usbsw.enabled and name == "airplay":
            # USB-switch montert: knappen oppe til venstre er «PC 1/2» (kort trykk bytter PC)
            b.when_pressed = lambda: _safe(usbsw.toggle)
        elif USBSW_FRONT and usbsw.enabled and name == "bt":
            # «AIRPLAY/BT»: kort trykk AirPlay → BT (hvis tilkoblet) → Radio (hvis Lyrion) → AirPlay, hold 2 s = BT-parring
            def _cycle():
                order = ["airplay"] + (["bt"] if read_raw().get("bt_device") else []) + (["radio"] if lyr.connected else [])
                cur = state["input"]
                set_input(order[(order.index(cur) + 1) % len(order)] if cur in order else "airplay")
            _hold_btn(b, _cycle, lambda: bt_pairing(not state["bt_pairing"]))
        elif name == "airplay" and BOARD == "main":
            # hovedkortet: knappen oppe til venstre heter «BT». Kort trykk veksler Bluetooth ↔ AirPlay (fra en annen kilde: sist brukte
            # trådløse). Hold 2 s mens Bluetooth er valgt = BT-parring av/på.
            def _wireless():
                if state["input"] == "bt":
                    set_input("airplay")
                elif state["input"] == "airplay":
                    set_input("bt")
                else:
                    set_input(state.get("last_wireless", "bt"))
            _hold_btn(b, _wireless, lambda: bt_pairing(not state["bt_pairing"]) if state["input"] == "bt" else None)
        elif name == "bt" and BOARD == "main":
            # knappen oppe til høyre heter «RADIO»: første trykk velger radio, neste trykk går til neste favoritt (menyen vises)
            def _radio():
                if state["input"] != "radio":
                    set_input("radio")
                else:
                    step_preset(1)
            _hold_btn(b, _radio, menu_open)
        elif name == "airplay":
            # kort trykk: AirPlay; trykk igjen mens AirPlay er valgt = Radio (Lyrion), og tilbake
            _hold_btn(b, lambda: set_input("radio" if state["input"] == "airplay" and lyr.connected else "airplay"),
                      lambda: bt_pairing(not state["bt_pairing"]))   # hold AIRPLAY 2 s = BT-parring av/på
        elif name == "aux" and BOARD == "main":
            b.when_pressed = lambda: _safe(set_input, "aux2" if state["input"] == "aux" else "aux")   # AUX-knappen veksler AUX 1 / AUX 2
        elif name == "usb" and BOARD == "main":
            # USB-knappen: første trykk velger USB-lyd, hvert trykk etterpå bytter USB-huben mellom PC 1 og PC 2 (lyden følger PC-en)
            def _usb():
                if not state["power"] and usbsw.enabled:   # standby: knappen bytter bare PC (huben har strøm, lyset er av)
                    usbsw.toggle()
                elif state["input"] != "usb":
                    set_input("usb")
                elif usbsw.enabled:
                    usbsw.toggle()
            b.when_pressed = lambda: _safe(_usb)
        else:
            b.when_pressed = lambda n=name: _safe(set_input, n)
        objs.append(b)
    pwr_pin = BTN_POWER
    if BOARD == "main" and not mcp_btns:   # hovedkortet uten MCP23017: power rett på en GPIO (standard 15, «knapp bak»)
        pwr_pin = POWER_PIN_ENV if POWER_PIN_ENV is not None else PIN_BTN_BAK
    elif POWER_PIN_ENV is not None and not mcp_btns:
        pwr_pin = POWER_PIN_ENV
    p = mcp_btns["power"] if mcp_btns else ((pwr_pin is not None and _mk(Button, pwr_pin, pull_up=True, bounce_time=0.08, hold_time=3.0)) or _Dummy())
    if not mcp_btns and pwr_pin is not None:
        print(f"Power-knapp: GPIO{pwr_pin} (til GND, kort trykk = av/på, hold 3 s = omstart)", flush=True)
    _pw_last = [0.0]

    def _power_short():
        # billige trykknapper prellar ved slipp: to korte trykk etter hverandre slo strømmen på og straks av igjen
        if time.time() - _pw_last[0] < 0.8:
            print("Power: ignorerer prell", flush=True); return
        _pw_last[0] = time.time()
        print("Power: kort trykk →", "standby" if state["power"] else "på", flush=True)
        set_power(not state["power"])
    _hold_btn(p, _power_short, lambda: system_reboot(why="POWER holdt"),   # hold 3 s = omstart
              key="reboot", info=lambda: ("Omstart", "Fortsett å holde"))
    objs.append(p)
    vol = _mk(RotaryEncoder, ENC[0], ENC[1], max_steps=0, wrap=False) or _Dummy()
    vol.when_rotated_clockwise = lambda: _safe(lambda: (input_event(), menu_step(1) if menu["open"] else set_volume(state["volume"] + 2)))
    vol.when_rotated_counter_clockwise = lambda: _safe(lambda: (input_event(), menu_step(-1) if menu["open"] else set_volume(state["volume"] - 2)))
    objs.append(vol)
    sw = _mk(Button, ENC[2], pull_up=True, bounce_time=0.05, hold_time=1.0) or _Dummy()

    def sw_released():
        if menu["open"]:
            menu_pick()                      # trykk i menyen = spill kanalen
        else:
            set_mute(not state["mute"])      # ellers mute som før

    def sw_held():
        if menu["open"]:
            menu_save()                      # hold i menyen = lagre det som spiller på plassen
        elif state["input"] == "radio" or lyr.connected:
            if state["input"] != "radio":
                set_input("radio")
            menu_open()                      # hold 1 s = kanalmeny

    _hold_btn(sw, sw_released, sw_held)
    objs.append(sw)
    print(f"Knapper klare ({BOARD}): " + (", ".join(f"{n}=GPIO{p}" for n, p in BTN.items()) + (f", power=GPIO{BTN_POWER}" if BTN_POWER is not None else ", power=bare knapp bak (MCP mangler)") if not mcp_btns else "via MCP23017 + knapp bak GPIO 15") + f", encoder={ENC}", flush=True)
    return objs


def setup_node_buttons():
    """Skjold Node: RADIO, AIR·BT, ◀◀, ▶▶ (til GND, intern pull-up). Ingen encoder (volum = potmeter, node_pot_thread)."""
    objs, btn = [], {}
    for k, pin in NODE["btn"].items():
        b = _mk(Button, pin, pull_up=True, bounce_time=NODE["bounce"], hold_time=NODE["hold"].get(k, 2.0))
        if b:
            btn[k] = b; objs.append(b)

    def _radio_short():   # første trykk = radio, så neste favoritt (menyen på skjermen); i innstillingene: endre verdi
        if smenu["open"]:
            smenu_press()
        elif state["input"] != "radio":
            set_input("radio")
            menu_open()
        elif menu["open"]:
            menu_step(1)
        else:
            menu_open(); menu_step(1)

    def _radio_held():    # hold = spill favoritten som er valgt (tom plass i menyen + radio spiller = lagre der)
        if menu["open"] and menu["idx"] <= len(state["presets"]) and not state["presets"][menu["idx"] - 1] and state["input"] == "radio" and lyr.info.get("url"):
            menu_save()
        elif menu["open"]:
            menu_pick()
        elif state["preset"]:
            play_preset(state["preset"])
        else:
            set_input("radio")

    def _wireless():      # AirPlay ↔ Bluetooth (fra radio/Spotify: sist brukte trådløse); i innstillingene: lukk
        if smenu["open"]:
            smenu_close()
        elif state["input"] == "bt":
            set_input("airplay")
        elif state["input"] == "airplay":
            set_input("bt")
        else:
            set_input(state.get("last_wireless", "airplay"))

    def _pair():
        if not state["bt_pairing"] and state["input"] != "bt":
            set_input("bt", announce=False)
        bt_pairing(not state["bt_pairing"]); apply_input()

    def _radio_info():
        if menu["open"]:
            n = menu["idx"]; p = state["presets"][n - 1] if n <= len(state["presets"]) else None
            if p:
                return (f"Spill favoritt {n}", p.get("title") or f"Kanal {n}")
            if state["input"] == "radio" and lyr.info.get("url"):
                return (f"Lagre på plass {n}", lyr.info.get("station") or "Det som spiller nå")
            return None
        if 0 < state["preset"] <= len(state["presets"]) and state["presets"][state["preset"] - 1]:
            return (f"Spill favoritt {state['preset']}", state["presets"][state["preset"] - 1].get("title", ""))
        return None

    if "radio" in btn:
        _hold_btn(btn["radio"], _radio_short, _radio_held, key="radio", info=_radio_info, ring="radio")
    if "airbt" in btn:
        _hold_btn(btn["airbt"], _wireless, _pair, key="src", ring="airbt",
                  info=lambda: ("Stopp paring", "Fortsett å holde") if state["bt_pairing"] else ("Blåtann-paring", "Fortsett å holde"))

    # ◀◀ + ▶▶ holdt samtidig = omstart (egen tidtaker fra den andre knappen trykkes). Mens begge er/var nede
    # undertrykkes de vanlige trykk-/hold-handlingene til begge er sluppet.
    both = {"on": False, "ending": False, "timer": None}

    def _both_pressed():
        return all(k in btn and btn[k].is_pressed for k in ("prev", "next"))

    def _both_fire():
        if _both_pressed():
            system_reboot(why="◀◀ + ▶▶ holdt")

    def _both_track():    # on_change for ◀◀ og ▶▶ (trykk og slipp)
        n = sum(1 for k in ("prev", "next") if k in btn and btn[k].is_pressed)
        if n == 2:
            both.update(on=True, ending=False)
            if both["timer"] is None:
                _press["reboot"] = {"t0": time.time(), "dur": NODE["both_hold"], "info": lambda: ("Omstart", "Hold begge")}
                both["timer"] = threading.Timer(NODE["both_hold"], lambda: _safe(_both_fire)); both["timer"].daemon = True
                both["timer"].start()
            return
        if both["timer"] is not None:
            both["timer"].cancel(); both["timer"] = None
        _press.pop("reboot", None)
        if n == 0 and both["on"]:
            both["ending"] = True          # siste slipp: handlingene for dette slippet er fortsatt undertrykt
        elif n == 1 and both["ending"]:
            both.update(on=False, ending=False)   # nytt enkelttrykk etter «hold begge»

    def _skip(act):
        if both["on"]:
            return
        if state["bt_pairing"] and act == "previous":   # ◀◀ avbryter paringen (som skjermen sier)
            bt_pairing(False); apply_input()
        elif smenu["open"]:
            smenu_step(1 if act == "next" else -1)
        elif menu["open"] and state["input"] == "radio":
            menu_step(1 if act == "next" else -1)
        else:
            transport(act)

    def _next_held():     # ▶▶ hold 1 s = spill/pause (i radiomenyen: spill valgt, i innstillingene: endre verdi)
        if both["on"] or _both_pressed():
            return
        if smenu["open"]:
            smenu_press()
        elif menu["open"]:
            menu_pick()
        else:
            transport("playpause")

    def _prev_held():     # ◀◀ hold 3 s = innstillinger av/på
        if both["on"] or _both_pressed():
            return
        smenu_close() if smenu["open"] else smenu_open()

    if "prev" in btn:
        _hold_btn(btn["prev"], lambda: _skip("previous"), _prev_held, key="settings", on_change=_both_track, ring="prev",
                  info=lambda: None if both["on"] else (("Lukk innstillinger", "Fortsett å holde") if smenu["open"] else ("Innstillinger", "Fortsett å holde")))
    if "next" in btn:
        _hold_btn(btn["next"], lambda: _skip("next"), _next_held, key="play", on_change=_both_track, ring="next",
                  info=lambda: None if both["on"] else (("Endre", "Fortsett å holde") if smenu["open"] else
                                                       ("Spill valgt", "Fortsett å holde") if menu["open"] else
                                                       ("Spill / pause", "Fortsett å holde")))
    print("Knapper klare (node): " + ", ".join(f"{k}=GPIO{p}" for k, p in NODE["btn"].items())
          + ", LED-ringer=" + ", ".join(f"{k}=GPIO{p}" for k, p in NODE["led"].items()), flush=True)
    return objs


# ---------- Node: potmeter (volum) via ADS1115 på I²C ----------
class Ads1115:
    """ADS1115 med smbus2, kontinuerlig modus (enkeltkanal mot GND). Åpner /dev/i2c-N delt (ingen eksklusiv lås)
    – Skjold OS skriver til OLED-en (0x3C) på samme buss. Hver lesing er én I²C-transaksjon i kjernen."""
    PGA = {6.144: 0, 4.096: 1, 2.048: 2, 1.024: 3, 0.512: 4, 0.256: 5}

    def __init__(self, port=1, addr=0x48, ch=0, gain=4.096, bus=None):
        self.addr, self.gain = addr, gain
        if bus is None:
            from smbus2 import SMBus
            bus = SMBus(port)
        self.bus = bus
        # OS=0 | MUX=1xx (AINch mot GND) | PGA | MODE=0 (kontinuerlig) | DR=100 (128 SPS) | COMP_QUE=11 (av)
        cfg = ((4 + (ch & 3)) << 12) | (self.PGA.get(gain, 1) << 9) | (0 << 8) | (4 << 5) | 3
        self.cfg = [(cfg >> 8) & 0xFF, cfg & 0xFF]
        self.configure()

    def configure(self):
        self.bus.write_i2c_block_data(self.addr, 0x01, self.cfg)

    def volts(self):
        hi, lo = self.bus.read_i2c_block_data(self.addr, 0x00, 2)
        raw = (hi << 8) | lo
        if raw >= 0x8000:
            raw -= 0x10000
        return raw * self.gain / 32768.0

    def close(self):
        try:
            self.bus.close()
        except Exception:
            pass


class PotVolume:
    """Spenning → volum 0–100 med glatting, dødsone i endene og hysterese. update() returnerer et nytt volum
    bare når knotten faktisk er flyttet minst «hyst» fra der den sist satte volumet («soft takeover»: volum fra
    app/AirPlay står til knotten vris igjen; da tar knotten over med sin egen posisjon). Første måling setter
    ikke volumet (startvolumet/lagret volum beholdes til knotten flyttes)."""

    def __init__(self, vref=3.3, alpha=0.35, hyst=2, dead=1.5, invert=False):
        self.vref, self.alpha, self.hyst, self.dead, self.invert = vref, alpha, hyst, dead, invert
        self.avg = None; self.anchor = None

    def percent(self, v):
        p = max(0.0, min(1.0, v / self.vref)) * 100.0
        if self.invert:
            p = 100.0 - p
        d = self.dead   # dødsone i endene så 0 og 100 nås sikkert
        return max(0.0, min(100.0, (p - d) * 100.0 / (100.0 - 2 * d)))

    def update(self, v):
        p = self.percent(v)
        self.avg = p if self.avg is None else self.avg + self.alpha * (p - self.avg)
        pos = int(round(self.avg))
        if self.anchor is None:
            self.anchor = pos; return None
        if abs(pos - self.anchor) >= self.hyst or (pos in (0, 100) and pos != self.anchor):
            self.anchor = pos; return pos
        return None


def node_pot_thread(make_adc=None, stop=None, make_rc=None):
    """Velger metode (potmeter.metode: ads1115 | rc | auto). auto: ADS1115 hvis den svarer ved oppstart, ellers RC på GPIO17.
    ADS1115: poller ~20 Hz. Mangler den (ikke koblet / feil adresse), prøver vi igjen hvert 10. s uten å stoppe noe annet."""
    a, pc = NODE["adc"], NODE["pot"]
    make_adc = make_adc or (lambda: Ads1115(a["port"], a["addr"], a["ch"], a["gain"]))
    metode = pc.get("metode", "auto")
    if metode not in ("ads1115", "rc"):
        try:
            d = make_adc(); d.volts(); d.close(); metode = "ads1115"
        except Exception as e:
            metode = "rc" if NODE["rc"].get("gpio") is not None else "ads1115"
            print(f"Potmeter: ADS1115 ikke funnet ({e})", flush=True)
    print(f"Potmeter-metode: {'ADS1115 (I²C, mest nøyaktig)' if metode == 'ads1115' else 'RC-tidsmåling på GPIO%s' % NODE['rc'].get('gpio')}"
          f" (potmeter.metode={pc.get('metode', 'auto')})", flush=True)
    if metode == "rc":
        return node_rc_thread(make_rc=make_rc, stop=stop)
    pot = PotVolume(pc["vref"], pc["alpha"], pc["hyst"], pc["dead"], pc["invert"])
    adc, warned, errs, period = None, False, 0, 1.0 / max(1.0, pc["hz"])
    while not (stop and stop.is_set()):
        if adc is None:
            try:
                adc = make_adc(); adc.volts()
                print(f"Potmeter: ADS1115 på I²C {a['port']} 0x{a['addr']:02x} kanal A{a['ch']}", flush=True)
                warned, errs = False, 0; pot.avg = pot.anchor = None
            except Exception as e:
                if adc is not None:
                    adc.close()
                adc = None
                if not warned:
                    print(f"Potmeter: fant ikke ADS1115 (0x{a['addr']:02x}): {e} – volum bare fra app/API, prøver igjen", flush=True)
                    warned = True
                (stop.wait(10) if stop else time.sleep(10)); continue
        try:
            v = adc.volts(); errs = 0
            new = pot.update(v)
            if new is not None:
                pot_volume(new)
        except Exception as e:
            errs += 1
            if errs >= 10:   # modulen forsvant (løs ledning) – start på nytt
                print(f"Potmeter: ADS1115 svarer ikke ({e}) – prøver igjen", flush=True)
                adc.close(); adc = None; warned = False
            elif errs == 3:
                try:
                    adc.configure()   # f.eks. strømbrudd på modulen: konfigurasjonen er tapt
                except Exception:
                    pass
        (stop.wait(period) if stop else time.sleep(period))


# ---------- Node: potmeter uten ADC – RC-tidsmåling på én GPIO ----------
# 3V3 → pot pinne 3, glider (pinne 2) → 1 kΩ → node RC → GPIO17; node RC → kondensator → GND (pinne 1 ikke koblet).
# Måling: GPIO lav (tømmer kondensatoren), så inngang uten pull og tid til den leser høy (~1,3–1,6 V på BCM2711).
# t = R·C·ln(3,3/(3,3−Vth)) der R = 1 kΩ + motstanden mellom glider og pinne 3 – altså lineær i knottens posisjon.
RC_CAL_FILE = os.path.join(os.path.dirname(STATE_FILE), "node_pot_rc.json")


class RcGpio:
    """Rask lavnivå-tilgang til én pinne: lgpio (foretrukket), ellers RPi.GPIO, ellers gpiozero-pinneobjekt (function-bytte)."""

    def __init__(self, pin):
        self.pin, self.kind = pin, None
        try:
            import lgpio
            self.lg, self.h = lgpio, lgpio.gpiochip_open(0); self.kind = "lgpio"
            self.lg.gpio_claim_input(self.h, pin, lgpio.SET_PULL_NONE); return
        except Exception:
            pass
        try:
            import RPi.GPIO as G
            G.setwarnings(False); G.setmode(G.BCM); G.setup(pin, G.IN, pull_up_down=G.PUD_OFF)
            self.G, self.kind = G, "RPi.GPIO"; return
        except Exception:
            pass
        from gpiozero import Device
        if Device.pin_factory is None:
            Device.pin_factory = Device._default_pin_factory()
        self.p = Device.pin_factory.pin(pin); self.kind = "gpiozero"
        self.p.function = "input"; self.p.pull = "floating"

    def _claim(self, out):
        """lgpio: samme håndtak kan ta pinnen på nytt i annen modus – uten gpio_free (feilet free én gang, ble pinnen
        stående ufrigjort/frigjort og hver måling etterpå ga «GPIO not allocated»)."""
        lg = self.lg
        try:
            lg.gpio_claim_output(self.h, self.pin, 0) if out else lg.gpio_claim_input(self.h, self.pin, lg.SET_PULL_NONE)
        except lg.error:
            try:
                lg.gpio_free(self.h, self.pin)
            except lg.error:
                pass
            lg.gpio_claim_output(self.h, self.pin, 0) if out else lg.gpio_claim_input(self.h, self.pin, lg.SET_PULL_NONE)

    def low(self):
        if self.kind == "lgpio":
            self._claim(True)
        elif self.kind == "RPi.GPIO":
            self.G.setup(self.pin, self.G.OUT, initial=self.G.LOW)
        else:
            self.p.function = "output"; self.p.state = 0

    def release(self):
        if self.kind == "lgpio":
            self._claim(False)
        elif self.kind == "RPi.GPIO":
            self.G.setup(self.pin, self.G.IN, pull_up_down=self.G.PUD_OFF)
        else:
            self.p.function = "input"; self.p.pull = "floating"

    def read(self):
        if self.kind == "lgpio":
            return self.lg.gpio_read(self.h, self.pin) == 1
        if self.kind == "RPi.GPIO":
            return bool(self.G.input(self.pin))
        return bool(self.p.state)

    def close(self):
        try:
            self.release()
            if self.kind == "lgpio":
                self.lg.gpio_free(self.h, self.pin); self.lg.gpiochip_close(self.h)
        except Exception:
            pass


class RcPot:
    """Ladetid → posisjon 0–1. sample(): én måling (s) eller None ved tidsavbrudd. reading(): median av n.
    Endepunktene læres fra observerte ytterpunkter (lo/hi) og lagres; før knotten er vridd et stykke brukes teorien.
    Polling sover i små steg (τ_max/250) (lav CPU); bare for C < ~180 nF (målingen < 1 ms) spinner vi."""
    VTH_LN = 0.6   # ln(3,3/(3,3−1,5)) ≈ 0,55; litt romslig – bare startgjetning, kalibreringen tar over

    def __init__(self, io, c=1e-6, r_ser=1000.0, r_pot=10000.0, n=5, cal=None, clock=time.perf_counter, sleep=time.sleep):
        self.io, self.c, self.r_ser, self.r_pot, self.n, self.clock, self.sleep = io, c, r_ser, r_pot, max(1, n), clock, sleep
        self.tau_max = (r_ser + r_pot) * c
        self.timeout = 4.0 * self.tau_max + 0.002
        self.discharge = max(0.001, 5 * c * 220.0)   # tømmes via 220 Ω vernemotstand GPIO17 → node RC (begrenser strømmen inn i pinnen)
        self.step = self.tau_max / 250
        self.t_lo = self.VTH_LN * r_ser * c; self.t_hi = self.VTH_LN * (r_ser + r_pot) * c   # teori
        cal = cal or {}
        self.lo, self.hi = cal.get("t_min"), cal.get("t_max")
        if cal.get("c") not in (None, c):
            self.lo = self.hi = None   # annen kondensator – kalibrer på nytt
        self.dirty = False

    def sample(self):
        io = self.io
        io.low(); self.sleep(self.discharge); io.release()
        t0 = self.clock()
        while not io.read():
            if self.clock() - t0 > self.timeout:
                return None
            if self.tau_max >= 2e-3:   # bare under ~180 nF er hele målingen så kort (< 1 ms) at vi spinner
                self.sleep(self.step)
        return self.clock() - t0

    def reading(self):
        s = [self.sample() for _ in range(self.n)]
        ok = sorted(x for x in s if x is not None)
        if len(ok) * 2 <= len(s):
            return None
        return ok[len(ok) // 2]

    def learn(self, t):
        if self.lo is None or t < self.lo:
            self.lo = t; self.dirty = True
        if self.hi is None or t > self.hi:
            self.hi = t; self.dirty = True

    def calibrated(self):
        return self.lo is not None and self.hi is not None and self.hi - self.lo >= 0.5 * (self.t_hi - self.t_lo)

    def frac(self, t):
        """0 = knotten helt mot klokka (lang tid, høy motstand), 1 = helt med klokka (kort tid)."""
        lo, hi = (self.lo, self.hi) if self.calibrated() else (self.t_lo, self.t_hi)
        return max(0.0, min(1.0, 1.0 - (t - lo) / (hi - lo)))

    def cal(self):
        return {"t_min": self.lo, "t_max": self.hi, "c": self.c}


def node_rc_thread(make_rc=None, stop=None, cal_file=None):
    """RC-potmeteret i egen tråd (~10 Hz). Gjenbruker PotVolume (glatting, dødsone, hysterese, settes bare ved flytt)."""
    rc, pc = NODE["rc"], NODE["pot"]
    cal_file = cal_file or RC_CAL_FILE
    cal = {}
    try:
        with open(cal_file) as fh:
            cal = json.load(fh)
    except Exception:
        pass
    _w = (lambda s: stop.wait(s)) if stop else time.sleep
    try:
        meter = make_rc(cal) if make_rc else RcPot(RcGpio(rc["gpio"]), rc["c"], rc["r_ser"], rc["r_pot"], rc["n"], cal)
    except Exception as e:
        print(f"Potmeter (RC): GPIO{rc.get('gpio')} utilgjengelig: {e} – volum bare fra app/API", flush=True); return
    print(f"Potmeter (RC): GPIO{rc.get('gpio')} via {getattr(meter.io, 'kind', '?')}, C={meter.c * 1e6:g} µF, τ_max={meter.tau_max * 1000:.1f} ms"
          + ("" if meter.calibrated() else " – vri knotten helt rundt én gang for kalibrering"), flush=True)
    pot = PotVolume(pc["vref"], pc["alpha"], pc["hyst"], pc["dead"], pc["invert"])
    period, warned, saved = 1.0 / max(1.0, rc["hz"]), False, time.monotonic()
    while not (stop and stop.is_set()):
        t0 = time.monotonic()
        try:
            t = meter.reading()
        except Exception as e:
            print("Potmeter (RC):", e, flush=True); _w(2); continue
        if t is None:   # ikke koblet / feil kondensator – rør ikke volumet
            if not warned:
                print(f"Potmeter (RC): ingen ladetid på GPIO{rc.get('gpio')} (ikke koblet?) – prøver igjen", flush=True); warned = True
            pot.avg = pot.anchor = None; _w(2); continue
        if warned:
            print("Potmeter (RC): måler igjen", flush=True); warned = False
        meter.learn(t)
        new = pot.update(meter.frac(t) * pc["vref"])
        if new is not None:
            pot_volume(new)
        if meter.dirty and time.monotonic() - saved > 30:
            try:
                os.makedirs(os.path.dirname(cal_file), exist_ok=True)
                with open(cal_file + ".tmp", "w") as fh:
                    json.dump(meter.cal(), fh)
                os.replace(cal_file + ".tmp", cal_file); meter.dirty = False
            except Exception:
                pass
            saved = time.monotonic()
        _w(max(0.01, period - (time.monotonic() - t0)))
    try:
        meter.io.close()
    except Exception:
        pass


# ---------- potensiometer som volumknapp (test uten ADC: RC-tidsmåling) ----------
# KI_AMP_POT=rc:24  -> pot (VCC→3,3 V, OUT→node), node→kondensator→GND, node→220 Ω→GPIO 24
# Pi-en har ingen analog inngang, så vi lader kondensatoren gjennom poten og måler tiden til GPIO-en leser «høy».
def pot_thread(pin, invert=False):
    try:
        import lgpio
        h = lgpio.gpiochip_open(0)
    except Exception as e:
        print("Potensiometer av (lgpio):", e, flush=True); return
    def _free():
        try:
            lgpio.gpio_free(h, pin)
        except Exception:
            pass   # ikke tatt ennå (første runde)
    lo, hi, avg, last = None, None, None, None
    print(f"Potensiometer på GPIO {pin} (RC) – vri helt rundt én gang for kalibrering", flush=True)
    while True:
        try:
            _free(); lgpio.gpio_claim_output(h, pin, 0); time.sleep(0.02)   # tøm kondensatoren
            _free(); lgpio.gpio_claim_input(h, pin)
            t0 = time.perf_counter()
            while lgpio.gpio_read(h, pin) == 0 and time.perf_counter() - t0 < 0.25:
                pass
            t = time.perf_counter() - t0
            if t >= 0.25 or t < 0.00002:   # ikke koblet til (pinnen henger lav/høy) – ikke rør volumet
                time.sleep(0.5); continue
            avg = t if avg is None else avg * 0.7 + t * 0.3
            lo = avg if lo is None else min(lo, avg); hi = avg if hi is None else max(hi, avg)
            if hi - lo > 0.0005:
                v = round(100 * (1 - (avg - lo) / (hi - lo)))                # lav tid (lav motstand) = høyt volum
                if invert:
                    v = 100 - v
                if last is None or abs(v - last) >= 2:
                    if last is not None:
                        set_volume(v)
                    last = v
        except Exception as e:
            print("Potensiometer:", e, flush=True); time.sleep(1)
        time.sleep(0.05)


async def pairing_task():
    """BT-LED pulserer under parring, og parring slås av etter 2 min eller når en enhet kobler til."""
    import math
    while True:
        if state["bt_pairing"]:
            dev = read_status().get("bt_device", "")
            if time.time() > _pairing_until:
                bt_pairing(False, "timeout"); apply_input()
            elif dev and dev != _pairing_known:   # en ny enhet koblet til
                bt_pairing(False, "connected"); apply_input()
            elif HW and "airbt" in node_leds:
                _led_wake.set()   # node_led_thread pulserer AIR·BT-ringen
            elif HW and ("airplay" if BOARD == "main" else "bt") in leds:   # hovedkortet: BT/AirPlay-ringen blinker
                leds["airplay" if BOARD == "main" else "bt"].value = (math.sin(time.time() * 2 * math.pi * 1.1) + 1) / 2 > 0.5 and led_scale() > 0
        await asyncio.sleep(0.05 if state["bt_pairing"] else 0.5)   # uten paring (alltid på Core): ikke 20 ganger i sekundet


# ---------- HTTP ----------
def j(_r=None):
    return web.json_response(read_status())


async def h_status(_r): return j()
async def _obj(r):
    """JSON-kroppen som dict ({} ved tom/ugyldig kropp) – så en slurvete klient får standardoppførsel, ikke 500."""
    b = await _json(r)
    return b if isinstance(b, dict) else {}
# Av/på, kildebytte, demping og paring kjører systemctl/amixer/bluetoothctl (opptil flere sekunder): i egen tråd, så
# hendelser (SSE/WebSocket) og andre forespørsler ikke fryser imens.
async def h_power(r): await asyncio.to_thread(set_power, (await _obj(r)).get("on", True)); return j()
async def h_toggle(_r): await asyncio.to_thread(set_power, not state["power"]); return j()
async def h_input(r):
    inp = (await _obj(r)).get("input", "")
    if inp not in INPUTS:
        return web.json_response({"error": f"input må være en av {INPUTS}"}, status=400)
    await asyncio.to_thread(set_input, inp); return j()
async def h_volume(r):
    b = await _json(r)
    if not isinstance(b, dict):
        return web.json_response({"error": "forventet et JSON-objekt"}, status=400)
    if b.get("source") == "airplay" and not (state["input"] == "airplay" or state["auto_input"]):
        return j()   # AirPlay-volum skal ikke styre en annen valgt kilde
    try:   # delta er relativt til volumet som gjelder nå (hodetelefonvolumet når de står i)
        v = eff_volume() + int(b["delta"]) if "delta" in b else int(b.get("volume", eff_volume()))
    except (TypeError, ValueError):
        return web.json_response({"error": "volume/delta må være et heltall"}, status=400)
    if b.get("source") == "airplay":
        # Sikkerhet: AirPlay kan sende fullt volum når en ny telefon kobler til (eller telefonens volum står høyt).
        # Volumet fra AirPlay får aldri hoppe mer enn AP_MAKS_HOPP opp på én gang – glideren dras gradvis uansett.
        cur = eff_volume()
        if v > cur + AP_MAKS_HOPP:
            print(f"AirPlay-volum {v} begrenset til {cur + AP_MAKS_HOPP} (for stort hopp fra {cur})", flush=True)
            v = cur + AP_MAKS_HOPP
    set_volume(v)
    if b.get("source") == "airplay":
        _ap_vol["fra_ap"] = state["volume"]   # kom fra iPhone: ikke send det tilbake
    return j()
async def h_mute(r): await asyncio.to_thread(set_mute, (await _obj(r)).get("mute", True)); return j()
async def h_bt(r):
    """POST /api/bt {"pairing": bool} starter/stopper paring · {"forget": true} glemmer alle parede enheter."""
    b = await _obj(r)
    if b.get("forget"):
        await asyncio.to_thread(_bt_forget_all)
        return j()
    try:
        await asyncio.to_thread(bt_pairing, b.get("pairing", True))
    except subprocess.TimeoutExpired:
        return web.json_response({"error": "Blåtann svarer ikke på denne enheten"}, status=503)
    return j()
async def h_voice(r):
    b = await r.json()
    if "on" in b:
        set_voice(b["on"])
    if b.get("profile"):   # {"profile": "en" | "no" | "trondersk"}
        try:
            set_voice_profile(b["profile"])
        except ValueError as e:
            return web.json_response({"error": str(e)}, status=400)
    if b.get("say"):   # test: {"say":"bt_pairing"}
        voice.say(b["say"])
    return j()


async def h_logo(r):
    """GET /api/logo?k=<nøkkel> → kanallogo (hentet, cachet og servert av Skjold; se skjold_logos.py)."""
    res = await asyncio.get_running_loop().run_in_executor(None, _logos.get, r.query.get("k", ""))
    if not res:
        return web.Response(status=404, text="ingen logo")
    body, ct = res
    return web.Response(body=body, content_type=ct, headers={"Cache-Control": "public, max-age=86400", "Access-Control-Allow-Origin": "*"})


async def h_cover(r):
    try:
        with open(COVER_RADIO if state["input"] == "radio" else COVER_FILE, "rb") as fh:
            img = fh.read()
    except OSError:
        return web.Response(status=404, headers={"Cache-Control": "no-store"})
    etag = '"' + hashlib.sha1(img).hexdigest()[:12] + '"'
    # ?v=<hash> fra status gir en ny URL per bilde – den kan caches lenge; uten v må nettleseren spørre hver gang
    cache = "public, max-age=86400, immutable" if r.query.get("v") else "no-cache"
    if r.headers.get("If-None-Match") == etag:
        return web.Response(status=304, headers={"ETag": etag, "Cache-Control": cache})
    ctype = "image/png" if img[:8] == b"\x89PNG\r\n\x1a\n" else "image/jpeg"
    w = r.query.get("w", "")
    if w.isdigit() and 16 <= int(w) <= 1024:   # ?w=240: nedskalert, kvadratisk JPEG (Skjold Hjul S og andre små skjermer)
        try:
            img = await asyncio.get_running_loop().run_in_executor(None, _cover_scaled, img, int(w))
            ctype = "image/jpeg"
        except Exception:
            pass
    return web.Response(body=img, content_type=ctype, headers={"Cache-Control": cache, "ETag": etag})


def _cover_scaled(img, w):
    """Beskjær til kvadrat, skaler til w × w og lagre som baseline-JPEG (ESPHome online_image tåler ikke progressiv)."""
    import io
    from PIL import Image
    im = Image.open(io.BytesIO(img)).convert("RGB")
    s = min(im.size)
    im = im.crop(((im.width - s) // 2, (im.height - s) // 2, (im.width + s) // 2, (im.height + s) // 2)).resize((w, w))
    out = io.BytesIO()
    im.save(out, "JPEG", quality=82, progressive=False)
    return out.getvalue()


def _event_key(st):
    """Det appen trenger å få vite straks (posisjonen teller bare ved hopp, ikke hvert sekund)."""
    return json.dumps({k: v for k, v in st.items() if k not in ("position", "bt_pairing_left", "hold", "settings_menu", "input_seq")},
                      sort_keys=True, default=str)


async def h_events(r):
    """Server-Sent Events: send status når den endrer seg. Pi Zero: én billig read_status() per 0,25 s per klient."""
    resp = web.StreamResponse(headers={"Content-Type": "text/event-stream", "Cache-Control": "no-cache",
                                       "X-Accel-Buffering": "no", **_cors_headers(r)})
    await resp.prepare(r)
    last, last_send = None, 0.0
    try:
        await resp.write(b"retry: 2000\n\n")
        while True:
            st = read_status(); key = _event_key(st); now = time.time()
            if key != last or now - last_send > 5:   # hvert 5. s uansett (posisjon/hold)
                await resp.write(b"data: " + json.dumps(st, default=str).encode() + b"\n\n")
                last, last_send = key, now
            await asyncio.sleep(0.25)
    except (ConnectionResetError, asyncio.CancelledError, RuntimeError):
        pass
    return resp


def _cors_headers(r):
    h = {"Access-Control-Allow-Origin": r.headers.get("Origin") or "*", "Vary": "Origin",
         "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS", "Access-Control-Max-Age": "600",
         "Access-Control-Allow-Headers": r.headers.get("Access-Control-Request-Headers") or "Content-Type"}
    if r.headers.get("Access-Control-Request-Private-Network"):
        h["Access-Control-Allow-Private-Network"] = "true"
    return h


CORS_EXTRA = {o.strip().rstrip("/") for o in os.environ.get("KI_AMP_CORS_ORIGINS", "").split(",") if o.strip()}


def _origin_ok(r):
    """Hvem får kalle API-et fra en nettleser? API-et har ingen innlogging, så en fremmed nettside brukeren tilfeldigvis
    besøker må ikke kunne styre (eller lese fra) enheten. Tillatt: ingen Origin (Home Assistant, Homey, appene, curl),
    samme vert, appens egne (capacitor/localhost), andre enheter på hjemmenettet (privat IP, *.local, navn uten punktum),
    Skjold-hjem, og det som står i KI_AMP_CORS_ORIGINS (kommadelt)."""
    o = r.headers.get("Origin")
    if not o or o == "null" and r.method in ("GET", "HEAD"):
        return True
    try:
        u = urllib.parse.urlsplit(o)
    except ValueError:
        return False
    h = (u.hostname or "").lower()
    if u.scheme in ("capacitor", "ionic") or h in ("localhost", "127.0.0.1", "::1") or u.netloc == r.host:
        return True
    if o.rstrip("/") in CORS_EXTRA or h.endswith(".local") or (h and "." not in h and ":" not in h):
        return True
    try:
        import ipaddress
        ip = ipaddress.ip_address(h)
        return ip.is_private or ip.is_link_local or ip.is_loopback
    except ValueError:
        pass
    try:   # Skjold-hjem (skyen enheten er koblet til) og fjernstyring via eget domene (samme vert som forespørselen)
        sky_host = urllib.parse.urlsplit(str(getattr(sky, "url", "") or "")).hostname
        return bool(sky_host) and h == sky_host
    except Exception:
        return False


# Vern mot DNS-rebinding: en fremmed nettside kan la sitt eget navn (ond.example.com) peke til enhetens IP. Da er
# Origin og Host like, og nettleseren tror den snakker med samme side. Derfor må Host i nettleser-forespørsler være et
# navn vi kjenner: IP-adresse, localhost, *.local og navn uten punktum, vanlige navn på hjemmenettet (.lan, .home,
# .home.arpa, .internal, .localdomain, .ts.net), maskinens eget navn, Skjold-hjem, fjernstyringsdomenet og det som står i
# KI_AMP_HOSTS eller KI_AMP_CORS_ORIGINS. Apper, Home Assistant, Homey og curl sender verken Origin eller Sec-Fetch-Site
# og berøres ikke.
HOSTS_EXTRA = {h.strip().lower().rstrip(".") for h in os.environ.get("KI_AMP_HOSTS", "").split(",") if h.strip()}
LAN_ENDELSER = (".local", ".lan", ".home", ".home.arpa", ".internal", ".localdomain", ".ts.net")


def _vertsnavn(host):
    """«navn:8765» → «navn», «[fe80::1]:8765» → «fe80::1» (små bokstaver, uten punktum til slutt)."""
    h = str(host or "").strip().lower()
    if h.startswith("["):
        h = h[1:].split("]", 1)[0]
    elif h.count(":") == 1:
        h = h.split(":", 1)[0]
    return h.rstrip(".")


def _host_ok(r):
    """Er Host et navn enheten kan nås på uten at det er en fremmed nettside (DNS-rebinding)? Se over.
    Forespørsler fra maskinen selv (cloudflared-tunnelen for fjernstyring, skjermen) godtas alltid."""
    if str(getattr(r, "remote", "") or "") in ("127.0.0.1", "::1"):
        return True
    h = _vertsnavn(getattr(r, "host", "") or r.headers.get("Host", ""))
    if not h:
        return False
    try:
        import ipaddress
        ipaddress.ip_address(h)
        return True
    except ValueError:
        pass
    if h == "localhost" or ("." not in h) or h.endswith(LAN_ENDELSER) or h in HOSTS_EXTRA:
        return True
    egne = {_vertsnavn(urllib.parse.urlsplit(o).netloc) for o in CORS_EXTRA}
    try:
        egne |= {socket.gethostname().lower(), socket.getfqdn().lower()}
    except Exception:
        pass
    try:
        egne.add(_vertsnavn(urllib.parse.urlsplit(str(getattr(sky, "url", "") or "")).netloc))
    except Exception:
        pass
    try:
        egne.add(_vertsnavn(_remote_cfg().get("host", "")))
    except Exception:
        pass
    return h in egne - {""}


def _fra_nettleser(r):
    """Kommer forespørselen fra en nettleser? (Origin eller Sec-Fetch-Site; apper og curl sender ingen av dem.)"""
    return bool(r.headers.get("Origin") or r.headers.get("Sec-Fetch-Site"))


@web.middleware
async def cors_mw(r, handler):
    """CORS for /api/*: appen (capacitor://localhost / https://localhost) og web-UI fra en annen enhet på hjemmenettet.
    Origin speiles bare for kjente avsendere (_origin_ok); fremmede nettsider får 403."""
    if not r.path.startswith("/api/"):
        if r.path == "/touch.html" and r.remote in ("127.0.0.1", "::1"):
            touch.skjerm_tid = time.monotonic()
        return await handler(r)
    if _fra_nettleser(r) and not _host_ok(r):
        return web.json_response({"error": "ukjent vertsnavn (Host) – legg det til i KI_AMP_HOSTS om det er ditt"}, status=403)
    if not _origin_ok(r):
        return web.json_response({"error": "ukjent opphav (Origin) – legg det til i KI_AMP_CORS_ORIGINS om det er ditt"}, status=403)
    if r.method == "OPTIONS":
        return web.Response(status=204, headers=_cors_headers(r))
    try:
        resp = await handler(r)
    except web.HTTPException as e:
        resp = e
    except (json.JSONDecodeError, UnicodeDecodeError):
        # tom eller ødelagt kropp skal gi en forklaring klienten kan bruke, ikke «500 Internal Server Error»
        resp = web.json_response({"error": "ugyldig JSON i forespørselen"}, status=400)
    except (KeyError, TypeError, AttributeError) as e:
        if r.method not in ("POST", "PUT", "PATCH", "DELETE"):
            raise
        # et felt mangler eller har feil type (f.eks. en liste der det skulle vært et objekt)
        print(f"{r.method} {r.path}: ugyldig forespørsel ({type(e).__name__}: {e})", flush=True)
        resp = web.json_response({"error": "ugyldig forespørsel: " + (f"mangler {e}" if isinstance(e, KeyError) else str(e))[:160]}, status=400)
    if not resp.prepared:
        for k, v in _cors_headers(r).items():
            resp.headers.setdefault(k, v)
    if isinstance(resp, web.HTTPException) and not isinstance(resp, web.Response):
        raise resp
    return resp




def follow_source():
    """Bytt kilde automatisk når AirPlay eller Bluetooth begynner å spille (som en vanlig forsterker med auto-input)."""
    last = (None, False)
    last_dev = None
    tick = 0
    quiet = False
    while True:
        time.sleep(1)
        tick += 1
        if LEVELS_ON and tick % 5 == 0:   # softvol-kontrollene finnes først når kilden har åpnet lyd – sett nivåene jevnlig
            _safe(apply_levels)
        if node_leds:   # ◀◀/▶▶-ringene følger «spiller nå»
            _safe(apply_node_leds)
        try:
            st = read_raw()          # rå AirPlay/BT-status – også når Radio er valgt
            dev = st.get("bt_device", "")
            if last_dev is not None and dev != last_dev and state["power"]:
                if dev:
                    voice.say("bt_connected", name=dev)
                else:
                    voice.say("bt_disconnected")
            last_dev = dev
            cur = (st.get("source"), bool(st.get("playing")))
            if lyr.info.get("mode") == "play" and state["input"] != "radio" and not st.get("playing"):
                cur = ("radio", True)
            vekk, quiet = wake_decision(state["power"], cur[1], cur[0], quiet, settings().get("wake", True), time.time() - _power_off_t[0])
            if vekk:
                print("Slås på av", cur[0], flush=True)
                set_power(True); set_input(cur[0], announce=False)
            if state["auto_input"] and cur != last and cur[1] and cur[0] in ("airplay", "bt", "radio") and state["power"] and state["input"] != cur[0]:
                print("Auto-kilde:", cur[0], flush=True)
                set_input(cur[0], announce=False)
            # Uten miks: AirPlay/Blåtann og radio skal aldri spille samtidig (Node/Core har ingen nivåstyring per kilde
            # som demper den andre) – stopp radioen når en trådløs kilde spiller.
            if not state["mix"] and st.get("playing") and st.get("source") in ("airplay", "bt") and lyr.info.get("mode") == "play":
                print("Stopper radio – %s spiller (miks er av)" % st.get("source"), flush=True)
                lyr.cmd(["pause", "1"]); lyr.info = {**lyr.info, "mode": "pause"}
            last = cur
        except Exception as e:
            print("Auto-kilde:", e, flush=True)


# ---------- Spotify Connect (librespot --onevent → POST /api/spotify) ----------
def spotify_stop():
    """librespot har ingen pause-API – start tjenesten på nytt (stopper avspillingen, enheten dukker opp igjen i appen)."""
    if spotify["playing"]:
        spotify.update(playing=False, paused=False)
        subprocess.run(["systemctl", "restart", "ki-spotify"], check=False, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def spotify_pos(now=None):
    """Fremdrift i sekunder: siste posisjon fra librespot + tiden siden, mens den spiller (begrenset til varigheten)."""
    now = time.time() if now is None else now
    p = spotify.get("position") or 0
    if spotify.get("playing") and spotify.get("pos_t"):
        p += int(now - spotify["pos_t"])
    d = spotify.get("duration") or 0
    return min(p, d) if d else p


def _ms(v):
    try:
        return int(float(v)) // 1000
    except (TypeError, ValueError):
        return 0


_spotify_conn = [0.0]


def spotify_event(b):
    ev = str(b.get("event") or b.get("player_event") or "").strip().lower()
    was = spotify["playing"]
    cur = spotify_pos()            # posisjonen før tilstanden endres (pause skal fryse der den var)
    spotify.update(event=ev, t=time.time())
    if ev in ("session_connected", "session_client_changed"):
        spotify.update(connected=True, user=b.get("user_name", spotify["user"]))
        _spotify_conn[0] = time.time()
    elif ev == "volume_changed" and b.get("volume") not in (None, ""):
        # Volumet i Spotify-appen følger daemonvolumet (som AirPlay-pvol). librespot kjører med --volume-ctrl fixed
        # (lyden skaleres ikke to ganger); de første 3 s etter tilkobling ignoreres (librespot melder --initial-volume).
        try:
            v = round(int(float(b["volume"])) * 100 / 65535)
        except (TypeError, ValueError):
            v = None
        if v is not None and state["input"] == "spotify" and time.time() - _spotify_conn[0] > 3:
            set_volume(v)
    elif ev == "session_disconnected":
        spotify.update(connected=False, playing=False, paused=False)
    elif ev in ("playing", "started"):
        spotify.update(playing=True, paused=False, connected=True)
    elif ev == "paused":
        spotify.update(playing=False, paused=True)
    elif ev in ("stopped", "unavailable"):
        spotify.update(playing=False, paused=False)
    if b.get("name"):
        spotify["title"] = str(b["name"])
    if b.get("artists"):
        spotify["artist"] = ", ".join(str(b["artists"]).split("\n"))
    if b.get("album"):
        spotify["album"] = str(b["album"])
    if b.get("covers"):
        spotify["cover"] = str(b["covers"]).split("\n")[0]
    if b.get("duration_ms") not in (None, ""):
        spotify["duration"] = _ms(b["duration_ms"])
    if b.get("position_ms") not in (None, ""):
        spotify["position"] = _ms(b["position_ms"])
        spotify["pos_t"] = time.time()
    elif ev in ("track_changed", "changed") and b.get("name"):
        spotify.update(position=0, pos_t=time.time())   # ny låt uten posisjon: fra start
    elif ev in ("playing", "started", "paused", "stopped"):
        spotify.update(position=cur, pos_t=time.time())
    if spotify["playing"] and not was and not state["power"] and "spotify" in INPUTS and settings().get("wake", True) \
            and time.time() - _power_off_t[0] > WAKE_GRACE_S:
        print("Slås på av spotify", flush=True)      # «Slå på ved signal»: Spotify Connect vekker forsterkeren
        set_power(True); set_input("spotify", announce=False)
    elif spotify["playing"] and not was and state["auto_input"] and state["power"] and state["input"] != "spotify" and "spotify" in INPUTS:
        print("Auto-kilde: spotify", flush=True)
        set_input("spotify", announce=False)
    else:
        apply_input(); write_ctrl()


async def h_spotify(r):
    try:
        b = await r.json()
    except Exception:
        b = dict(await r.post())
    if not isinstance(b, dict) or not (b.get("event") or b.get("player_event")):
        return web.json_response({"error": "mangler event"}, status=400)
    spotify_event(b)
    return web.json_response(dict(spotify))


async def h_spotify_get(_r): return web.json_response(dict(spotify))


# ---------- Plex (Plexamp headless / Caldera Music som ki-plex.service, lyd ut på ALSA «plex» → softvol «KI Plex») ----------
# Spilleren styres fra Plexamp-appen (den dukker opp som «cast»-mål). Daemonen leser tilstanden fra spillerens lokale
# Plex-companion-API på :32500 (/player/timeline/poll) og sender play/pause/neste/forrige dit. Svarer ikke API-et
# (eldre/nyere spiller), ser daemonen i stedet om tjenestens prosesser har en ALSA-avspillingsenhet åpen.
PLEX_PORT = int(os.environ.get("KI_AMP_PLEX_PORT", "32500"))
PLEX_USER = os.environ.get("KI_AMP_PLEX_USER", "ki-plex")
PLEX_CMD = {"play": "play", "pause": "pause", "playpause": None, "stop": "stop", "next": "skipNext", "previous": "skipPrevious"}
_plex_cid = [0]


def _plex_get(path, timeout=2.0):
    _plex_cid[0] += 1
    sep = "&" if "?" in path else "?"
    req = urllib.request.Request(f"http://127.0.0.1:{PLEX_PORT}{path}{sep}type=music&commandID={_plex_cid[0]}",
                                 headers={"X-Plex-Client-Identifier": "skjold-" + socket.gethostname(),
                                          "X-Plex-Device-Name": "Skjold", "Accept": "application/xml"})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read()


def plex_cmd(action):
    """Send play/pause/neste/forrige til Plex-spilleren. True hvis den svarte."""
    if action == "playpause":
        action = "pause" if plex["playing"] else "play"
    cmd = PLEX_CMD.get(action)
    if not cmd:
        return False
    try:
        _plex_get(f"/player/playback/{cmd}")
        return True
    except Exception as e:
        print("Plex:", e, flush=True)
        return False


def _plex_timeline():
    """Musikk-tidslinjen fra :32500 som dict, eller None hvis API-et ikke svarer."""
    import xml.etree.ElementTree as ET
    try:
        root = ET.fromstring(_plex_get("/player/timeline/poll?wait=0&includeMetadata=1"))
    except Exception:
        return None
    tl = next((t for t in root.iter("Timeline") if t.get("type") == "music"), None)
    if tl is None:
        return {"state": "stopped"}
    out = {"state": tl.get("state", "stopped"), "time": int(tl.get("time") or 0) // 1000,
           "duration": int(tl.get("duration") or 0) // 1000}
    tr = next(iter(tl.iter("Track")), None)
    if tr is not None:
        out.update(title=tr.get("title", ""), artist=tr.get("originalTitle") or tr.get("grandparentTitle", ""),
                   album=tr.get("parentTitle", ""))
        if not out["duration"]:
            out["duration"] = int(tr.get("duration") or 0) // 1000
        thumb = tr.get("thumb") or tr.get("parentThumb") or ""
        addr, port, proto = tl.get("address"), tl.get("port"), tl.get("protocol") or "http"
        if thumb.startswith(("http://", "https://")):
            out["cover"] = thumb
        elif thumb and addr and port:
            tok = tl.get("token") or ""
            out["cover"] = f"{proto}://{addr}:{port}{thumb}" + (f"?X-Plex-Token={tok}" if tok else "")
    return out


def _plex_pcm_open():
    """Har en prosess som kjører som ki-plex en ALSA-avspillingsenhet åpen? (reserve når API-et ikke svarer)"""
    try:
        import pwd
        uid = pwd.getpwnam(PLEX_USER).pw_uid
    except Exception:
        return False
    for pid in os.listdir("/proc"):
        if not pid.isdigit():
            continue
        try:
            if os.stat(f"/proc/{pid}").st_uid != uid:
                continue
            for fd in os.listdir(f"/proc/{pid}/fd"):
                if re.match(r"/dev/snd/pcmC\d+D\d+p$", os.readlink(f"/proc/{pid}/fd/{fd}")):
                    return True
        except OSError:
            continue
    return False


def plex_thread():
    while True:
        time.sleep(1.5)
        try:
            if not state["power"]:
                continue
            was = plex["playing"]
            tl = _plex_timeline()
            if tl is None:
                on = _plex_pcm_open()
                plex.update(available=False, playing=on, paused=False, t=time.time())
                if not on:
                    plex.update(title="", artist="", album="", cover="", duration=0, position=0)
            else:
                st = tl["state"]
                plex.update(available=True, playing=st == "playing", paused=st == "paused", t=time.time(),
                            position=tl.get("time", 0), duration=tl.get("duration", 0))
                if st == "stopped":
                    plex.update(title="", artist="", album="", cover="")
                else:
                    for k in ("title", "artist", "album", "cover"):
                        if k in tl:
                            plex[k] = tl[k]
            if plex["playing"] and not was and state["auto_input"] and state["input"] != "plex" and "plex" in INPUTS:
                print("Auto-kilde: plex", flush=True)
                set_input("plex", announce=False)
            elif plex["playing"] != was:
                apply_input(); write_ctrl()
        except Exception as e:
            print("Plex-tråd:", e, flush=True)


async def h_plex_get(_r): return web.json_response(dict(plex))


async def _spol_etter_hopp(retning, hopp_s):
    sek = spoler.spoletid(hopp_s)
    if sek <= 0:
        return
    loop = asyncio.get_running_loop()
    base = nfc_paret_base()
    if base:   # paret: det er den andre Skjold-enheten som spiller
        def tr(a):
            return _hjul_post(base, "/api/transport", {"action": a})
    else:
        tr = transport
    # Kilder Skjold kan pause (Lyrion: radio, Navidrome, YT Music via Lyrion/MA; AirPlay; Blåtann): lyden står mens
    # spolene spoler. Spotify (librespot) kan ikke styres herfra – da spoler spolene mens lyden spiller videre.
    try:
        await loop.run_in_executor(None, tr, "pause")
        pauset = True
    except Exception:
        pauset = False
    spoler.tving(retning, sek)
    await asyncio.sleep(sek)
    if pauset:
        try:
            await loop.run_in_executor(None, tr, "play")
        except Exception:
            pass


async def h_transport(r):
    a = (await r.json()).get("action", "")
    if a not in TRANSPORT:
        return web.json_response({"error": f"action må være en av {sorted(TRANSPORT)}"}, status=400)
    before = read_status()
    # Kassett-spilleren: la spolene spole fysisk noen sekunder før låten byttes (lyden står så lenge), som en ekte kassett.
    vent = spoler.skal_vente(bool(nfc.active_uid)) if a in ("next", "previous") and "spoler" in globals() else 0.0
    if vent > 0 and before.get("playing"):
        loop = asyncio.get_running_loop()
        try:
            await loop.run_in_executor(None, transport, "pause")
        except Exception:
            pass
        spoler.tving(1 if a == "next" else -1, vent)
        await asyncio.sleep(vent)
        try:
            await loop.run_in_executor(None, transport, a)
            if state["input"] != "radio":
                await loop.run_in_executor(None, transport, "play")
        except Exception as e:
            return web.json_response({"error": str(e)}, status=409)
        await asyncio.sleep(0.6)
        return j()
    try:
        await asyncio.get_running_loop().run_in_executor(None, transport, a)
    except Exception as e:
        return web.json_response({"error": str(e)}, status=409)
    if a in ("play", "pause", "playpause", "stop"):
        want = (not before["playing"]) if a == "playpause" else a == "play"
        _transport_hint.update(playing=want, until=time.time() + 3.0, src=before["source"])
        return j()
    await asyncio.sleep(0.6)   # neste/forrige: la metadata rekke å oppdatere seg
    return j()
def seek_to(pos):
    """Spol til `pos` sekunder i låten som spilles: Lyrion-strømmer (Navidrome, YouTube Music, Plex-bibliotek og andre
    låter med varighet) og Plex-spilleren. Direktesendt radio, AirPlay, Bluetooth og Spotify kan ikke spoles herfra."""
    pos = max(0.0, float(pos))
    st = read_status()
    dur = float(st.get("duration") or 0)
    if dur > 0:
        pos = min(pos, max(0.0, dur - 1))
    if st.get("source") == "plex":
        _plex_get(f"/player/playback/seekTo?offset={int(pos * 1000)}")
        plex.update(position=int(pos), t=time.time())
    elif state["input"] == "radio":
        if dur <= 0 and (state["preset"] or not last_play.get("url")):   # radiokanal = direktesending
            raise RuntimeError("Direktesending kan ikke spoles")
        lyr.cmd(["time", f"{pos:.1f}"])
        lyr.info = {**lyr.info, "time": pos}
    else:
        raise RuntimeError("Denne kilden kan ikke spoles fra Skjold")
    changed()


async def h_seek(r):
    b = await r.json()
    try:
        await asyncio.get_running_loop().run_in_executor(None, seek_to, b.get("pos", b.get("position", 0)))
    except (RuntimeError, ValueError, TypeError) as e:
        return web.json_response({"error": str(e)}, status=409)
    except Exception as e:
        return web.json_response({"error": f"Spoling feilet: {e}"}, status=502)
    return j()


async def h_loudness(r):
    b = await r.json(); set_loudness(b.get("on"), b.get("level")); return j()


# ---------- Lyrion Music Server (radio via Squeezelite) ----------
LMS_SERVER = os.environ.get("KI_AMP_LMS_SERVER", "").strip()
# KI_AMP_LMS_SERVER=auto: bruk Lyrion på en annen Skjold (S1 først) som den finner selv – på LAN-et eller via Skjold-hjem,
# uten IP-adresse – og den innebygde Lyrion-serveren (127.0.0.1) som reserve når ingen svarer.
LMS_AUTO = LMS_SERVER.lower() == "auto"
if LMS_AUTO:
    LMS_SERVER = "127.0.0.1"
LMS_PORT = int(os.environ.get("KI_AMP_LMS_PORT", "9000"))


def _player_mac():
    if os.environ.get("KI_AMP_LMS_PLAYER"):
        return os.environ["KI_AMP_LMS_PLAYER"].lower()
    # samme rekkefølge som ki-squeezelite.service: kablet, så Wi-Fi (Pi Zero 2 W har ikke eth0), så avledet av machine-id
    for nic in ("eth0", "end0", "wlan0"):
        try:
            m = open(f"/sys/class/net/{nic}/address").read().strip().lower()
            if m and m != "00:00:00:00:00:00":
                return m
        except OSError:
            continue
    try:
        h = open("/etc/machine-id").read().strip()[:10]
        return "02:" + ":".join(h[i:i + 2] for i in range(0, 10, 2))
    except OSError:
        return "00:00:00:00:00:01"


def _lms_fra_skjold():
    """Auto: Lyrion-serveren på en annen Skjold-enhet (S1 og andre forsterkere før Touch/Node), eller None."""
    rang = lambda p: (0 if "s1" in str(p.get("produkt", "")).lower() else 2 if str(p.get("produkt", "")).lower() in ("touch", "node", "core") else 1)
    for p in sorted(_peer_liste(), key=rang):
        if _lms_alive(p["ip"], LMS_PORT):
            return p
    return None


def _lms_alive(host, port):
    """Svarer Lyrion på host:port? (rask sjekk av JSON-RPC)"""
    try:
        body = json.dumps({"id": 1, "method": "slim.request", "params": ["", ["serverstatus", 0, 0]]}).encode()
        req = urllib.request.Request(f"http://{host}:{port}/jsonrpc.js", data=body, headers={"Content-Type": "application/json"})
        with urllib.request.urlopen(req, timeout=3) as r:
            return "result" in json.loads(r.read())
    except Exception:
        return False


LMS_ACTIVE_FILE = "/run/ki-amp-lms"


def _ip_of(host):
    try:
        return socket.gethostbyname(host)
    except OSError:
        return host


def _same_lms(a, b):
    """Samme server? (KI_AMP_LMS_SERVER kan være et navn som skjold-s1.local, oppdagelsen gir IP-en)"""
    return bool(a and b) and (a == b or _ip_of(a) == _ip_of(b))


def _lms_active(host):
    """Squeezelite må spille fra samme server som daemonen styrer: skriv den aktive serveren og start spilleren på nytt
    (ki-squeezelite-start leser fila før KI_AMP_LMS_SERVER)."""
    try:
        if host == LMS_SERVER:
            os.remove(LMS_ACTIVE_FILE)
        else:
            with open(LMS_ACTIVE_FILE, "w") as fh:
                fh.write(host)
    except OSError:
        pass
    if os.path.exists("/usr/local/bin/ki-squeezelite-start"):
        subprocess.run(["systemctl", "try-restart", "ki-squeezelite"], capture_output=True, timeout=20, check=False)


def _same_track(lp, track):
    # iPeng kan bytte spor når som helst. Godta også vår egen proxy-URL.
    if not lp:
        return False
    url = track.get("url")
    if url:
        return url == lp.get("url") or url == lp.get("lyr_url")
    return not (track.get("id") or track.get("title")) and time.time() - lp.get("t", 0) < 5


class Lyrion:
    """Tynn JSON-RPC-klient mot Lyrion + poller for stasjon, låt og stasjonsbilde."""

    def __init__(self):
        self.host = LMS_SERVER or None
        self.port = LMS_PORT
        self.player = _player_mac()
        self.info = {}
        self.connected = False
        self.cover_id = ""
        self._art = None
        self._vol_ok = False
        self._lms_vol = None
        self._lms_mute = None
        self.pinned = False   # med i en gruppe på en annen enhets Lyrion: ikke gå tilbake til hovedserveren
        self.resume = None    # strømmen som spilte da serveren forsvant (startes igjen når den er tilbake)
        if os.environ.get("KI_AMP_LMS", "1") == "1":
            if LMS_SERVER and os.path.exists(LMS_ACTIVE_FILE):   # daemonen startet på nytt mens spilleren var på reserve
                threading.Thread(target=_lms_active, args=(LMS_SERVER,), daemon=True).start()
            threading.Thread(target=self._run, daemon=True).start()

    def discover(self):
        """Lyrions UDP-oppdagelse (port 3483) – svaret gir JSON-porten."""
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.setsockopt(socket.SOL_SOCKET, socket.SO_BROADCAST, 1); s.settimeout(2)
        try:
            s.sendto(b"eIPAD\0NAME\0JSON\0", ("255.255.255.255", 3483))
            data, addr = s.recvfrom(1024)
            i, port = 1, LMS_PORT
            while i + 5 <= len(data):
                tag, ln = data[i:i + 4], data[i + 4]; val = data[i + 5:i + 5 + ln]; i += 5 + ln
                if tag == b"JSON":
                    port = int(val.decode())
            self.host, self.port = addr[0], port
            print("Lyrion funnet:", self.host, self.port, flush=True)
        except OSError:
            pass
        finally:
            s.close()

    def rpc(self, cmd, player=True):
        if not self.host:
            raise RuntimeError("Lyrion ikke funnet (sett KI_AMP_LMS_SERVER)")
        body = json.dumps({"id": 1, "method": "slim.request", "params": [self.player if player else "", cmd]}).encode()
        req = urllib.request.Request(f"http://{self.host}:{self.port}/jsonrpc.js", data=body, headers={"Content-Type": "application/json"})
        with urllib.request.urlopen(req, timeout=4) as r:
            return json.loads(r.read()).get("result", {})

    def rpc_as(self, player, cmd):
        """Kommando for en annen spiller på samme server (gruppering)."""
        if not self.host:
            raise RuntimeError("Lyrion ikke funnet")
        body = json.dumps({"id": 1, "method": "slim.request", "params": [player, cmd]}).encode()
        req = urllib.request.Request(f"http://{self.host}:{self.port}/jsonrpc.js", data=body, headers={"Content-Type": "application/json"})
        with urllib.request.urlopen(req, timeout=4) as r:
            return json.loads(r.read()).get("result", {})

    def cmd(self, c):
        try:
            self.rpc(c)
        except Exception as e:
            print("Lyrion:", e, flush=True)

    # Lyrion-serveren kan forsvinne mens noe spiller (S1 med serveren starter på nytt, eller nettet faller ut).
    # Radio og andre direktestrømmer (SUB/WAVE, nettradio) startes da igjen av seg selv når en server svarer –
    # den samme etter omstarten, eller reserveserveren. Låter fra et bibliotek fortsetter ikke (køen ligger i Lyrion).
    RESUME_S = 900
    RESUME_WAIT = 6

    def _husk_avspilling(self):
        lp = last_play
        if self.info.get("mode") == "play" and lp.get("url") and not lp.get("source") and state.get("input") == "radio":
            self.resume = {"url": lp["url"], "title": lp.get("title", ""), "art": lp.get("art", ""), "t": time.time()}
            print("Lyrion: husker", lp.get("title") or lp["url"], "– fortsetter når serveren er tilbake", flush=True)

    def _gjenoppta(self):
        r, self.resume = self.resume, None
        if not r or time.time() - r["t"] > self.RESUME_S:
            return
        if not state.get("power") or state.get("input") != "radio" or self.info.get("mode") == "play":
            return
        if last_play.get("url") and last_play.get("t", 0) > r["t"]:
            return   # noe annet er startet siden
        def igjen():   # spilleren (squeezelite) kobler seg til serveren litt etter daemonen: prøv noen ganger
            for _ in range(4):
                time.sleep(self.RESUME_WAIT)
                if self.info.get("mode") == "play" or state.get("input") != "radio":
                    return
                print("Lyrion: fortsetter", r["title"] or r["url"], flush=True)
                _trygt(play_url, r["url"], r["title"], r["art"])
        threading.Thread(target=igjen, daemon=True).start()

    def url(self, path):
        if not path:
            return ""
        return path if path.startswith("http") else f"http://{self.host}:{self.port}/{path.lstrip('/')}"

    def favorites(self):
        r = self.rpc(["favorites", "items", 0, 200, "want_url:1"], player=False)
        out = []
        for it in r.get("loop_loop", []):
            if int(it.get("isaudio", 0)) and it.get("url"):
                out.append({"title": it.get("name", ""), "url": it["url"], "icon": self.url(it.get("image", ""))})
        return out

    def _run(self):
        last_try = last_home = last_favs = 0
        while True:
            time.sleep(1.5)
            if not self.host:
                if time.time() - last_try > 30:
                    last_try = time.time(); self.discover()
                continue
            try:
                r = self.rpc(["status", "-", 1, "tags:aAlcKNjJxuo"])
                loop = (r.get("playlist_loop") or [{}])[0]
                station = r.get("current_title") or loop.get("remote_title") or ""
                song, artist = loop.get("title", ""), loop.get("artist", "")
                if song and not artist and " - " in song and int(r.get("remote", 0) or 0):
                    artist, song = song.split(" - ", 1)
                if song == station and int(r.get("remote", 0) or 0) and not artist:
                    song = ""
                cover = loop.get("coverid") or loop.get("artwork_track_id") or loop.get("id")
                art = loop.get("artwork_url") or r.get("artwork_url") or (f"music/{cover}/cover.jpg" if cover else "")
                if not int(r.get("remote", 0) or 0) and loop.get("album"):
                    station = loop["album"]
                lp = last_play if last_play.get("url") else {}
                # Lyrion har ofte verken kanalnavn eller bilde for strømmer uten ICY-data, og rapporterer gjerne en
                # omdirigert adresse – bruk navnet/bildet vi selv startet med (favoritt, søk, Navidrome).
                same = _same_track(lp, loop)
                if same and lp.get("source"):   # låt fra et bibliotek (Navidrome): vår metadata er riktigere
                    song, artist, station = lp.get("track") or lp.get("title", ""), lp.get("artist", ""), lp.get("album", "")
                    if lp.get("art"): art = lp["art"]
                    if lp.get("duration") and not float(r.get("duration", 0) or 0): r["duration"] = lp["duration"]
                if same and not (station or loop.get("album")) and not lp.get("source"):
                    station = lp.get("title", "")
                # Mange kanaler sender «låt – artist» bare i strømmen (ICY), og Lyrion viser det ikke alltid: les det selv
                if not song and r.get("mode") == "play" and not (same and lp.get("source")):
                    t = icy.title(lp["url"] if same and lp else loop.get("url", ""))
                    if t and t != station:
                        artist, song = t.split(" - ", 1) if " - " in t else ("", t)
                if same and not art and lp.get("art"):
                    art = lp["art"]
                # Lyrions standardbilde for radio (masten i html/images/…) er ikke et ekte cover: bruk kanalens logo
                # (favoritt/søk) når vi har en – ellers ble logoen overstyrt av masten i alle appene.
                if not art or _generic_art(art):
                    logo = _known_logo(loop.get("url", ""), lp if same else None)
                    if logo: art = logo
                self.info = {"mode": r.get("mode", "stop"), "track": bool(artist or loop.get("album") or cover),
                             "station": station if same and lp.get("source") else (station or loop.get("album", "")), "song": song,
                             "artist": artist, "url": lp["url"] if same and lp else loop.get("url", ""), "art": self.url(art),
                             "duration": float(r.get("duration", 0) or 0), "time": float(r.get("time", 0) or 0)}
                if not self.connected:
                    print("Lyrion tilkoblet, spiller", self.player, flush=True)
                self.connected = True; self._sist_feil = ""
                self._gjenoppta()
                try:
                    self._sync_volume(r)
                except (OSError, ValueError, TypeError) as e:
                    print("Lyrion-volum:", type(e).__name__, flush=True)
                self._fetch_art()
                if not any(state["presets"]) and time.time() - last_favs > 60:   # ikke hvert 1,5 s når Lyrion ikke har favoritter
                    last_favs = time.time()
                    favs = self.favorites()[:PRESETS_MAX]
                    if favs:
                        state["presets"] = norm_presets(favs); changed()
                        print("Radiokanaler hentet fra Lyrion-favoritter:", [f["title"] for f in favs], flush=True)
                if state["input"] == "radio":
                    write_ctrl()
            except urllib.error.HTTPError as e:
                self.connected = False; print("Lyrion:", e, flush=True); time.sleep(10)
            except Exception as e:
                if self.connected:
                    print("Lyrion borte:", e, flush=True)
                    self._husk_avspilling()
                elif f"{type(e).__name__}: {e}" != getattr(self, "_sist_feil", ""):
                    # før: ingenting i loggen når det aldri ble kontakt – S1 sto med «lyrion: false» uten spor (2.1.2027)
                    print(f"Lyrion: ingen kontakt med {self.host}:{self.port} – {type(e).__name__}: {e}", flush=True)
                self._sist_feil = f"{type(e).__name__}: {e}"
                self.connected = False; self.info = {}
                if not LMS_SERVER:
                    self.host = None
                elif time.time() - last_try > 30:
                    # Den faste adressen svarer ikke (f.eks. serveren har fått ny IP): let på nettet, og bruk ellers
                    # den innebygde Lyrion-serveren (Pi 4/5 installerer den som reserve, pi/ensure_lyrion.sh).
                    last_try = time.time(); old = self.host
                    self.discover()
                    if self.host == old and old not in ("127.0.0.1", "localhost") and _lms_alive("127.0.0.1", LMS_PORT):
                        self.host, self.port = "127.0.0.1", LMS_PORT
                    if self.host != old and not _same_lms(self.host, old):
                        print(f"Lyrion: {old} svarer ikke, bruker {self.host}", flush=True)
                        _lms_active(self.host)
            if LMS_AUTO and not self.pinned and time.time() - last_home > 60:
                # auto: en annen Skjold (S1) med Lyrion går foran den innebygde serveren – sjekk jevnlig
                last_home = time.time()
                p = _lms_fra_skjold()
                if p and not _same_lms(self.host or "", p["ip"]):
                    print(f"Lyrion: bruker serveren på {p.get('navn') or p['ip']} ({p['ip']})", flush=True)
                    self.host, self.port = p["ip"], LMS_PORT; self.connected = False
                    _lms_active(p["ip"])
                continue
            if LMS_SERVER and not self.pinned and self.host != LMS_SERVER and self.connected and time.time() - last_home > 60:
                last_home = time.time()
                if _same_lms(self.host, LMS_SERVER):   # oppdagelsen fant hovedserveren under en annen adresse
                    continue
                # på reserve: gå tilbake til hovedserveren når den svarer igjen (rom grupperes på samme server)
                if _lms_alive(LMS_SERVER, LMS_PORT):
                    print("Lyrion: hovedserveren", LMS_SERVER, "svarer igjen", flush=True)
                    self.host, self.port = LMS_SERVER, LMS_PORT; self.connected = False
                    _lms_active(LMS_SERVER)

    def _sync_volume(self, r):
        """Volumet ligger i CamillaDSP. Lyrion settes til «fast utnivå» (Squeezelite får alltid 100 %), men glideren i
        Lyrion speiler forsterkerens volum: endres den i Lyrion, tar vi det over – endres det her, flyttes glideren."""
        v = r.get("mixer volume")
        if v is None and r.get("mode") == "play":
            v = self.rpc(["mixer", "volume", "?"]).get("_volume")
        if v is None:
            return
        raw = int(float(v)); v, muted = abs(raw), raw < 0 or str(r.get("mixer muting", 0)) == "1"   # negativt = mutet i Lyrion
        if not self._vol_ok:
            self.rpc(["playerpref", "digitalVolumeControl", "0"])   # «Output level is fixed at 100%»
            self._vol_ok = True; self._lms_vol = None; self._lms_mute = None
        # Lyrion styrer oss når radio er valgt eller Lyrion faktisk spiller (startet fra Lyrion/Material-appen)
        ours = state["input"] == "radio" or r.get("mode") == "play"
        if self._lms_vol is not None and v != self._lms_vol:      # noen dro i glideren i Lyrion
            self._lms_vol = v
            if ours:
                set_volume(v)
                print("Volum fra Lyrion:", v, flush=True)
        elif v != eff_volume():                                  # vårt volum er endret – vis det i Lyrion
            local = eff_volume()
            self.rpc(["mixer", "volume", local])
            self._lms_vol = local
        else:
            self._lms_vol = v
        if ours and muted != self._lms_mute and (self._lms_mute is not None or muted):
            set_mute(muted)
        elif self._lms_mute is not None and bool(state.get("mute")) != muted:
            self.rpc(["mixer", "muting", 1 if state.get("mute") else 0]); muted = bool(state.get("mute"))
        self._lms_mute = muted

    def _fetch_art(self):
        art = self.info.get("art", "")
        if art == self._art and (self.cover_id or time.monotonic() < getattr(self, "_art_retry", 0)):
            return
        self._art = art
        if not art:
            self.cover_id = ""; return
        try:
            with urllib.request.urlopen(art, timeout=5) as r:
                img = r.read()
            with open(COVER_RADIO + ".tmp", "wb") as fh:
                fh.write(img)
            os.replace(COVER_RADIO + ".tmp", COVER_RADIO)
            self.cover_id = hashlib.sha1(img).hexdigest()[:12]
        except Exception as e:
            self._art_retry = time.monotonic() + 15
            print("Stasjonsbilde:", type(e).__name__, flush=True); self.cover_id = ""


def _generic_art(a):
    a = str(a or "").lower()
    return "html/images/" in a or a.endswith(("/radio.png", "/radio.svg", "/cover.png")) or "/plugins/" in a and "icon" in a


def _known_logo(url, lp=None):
    """Logo for strømmen som spiller: favoritten med samme URL, sist startede strøm (søk/Navidrome) eller radio_tmp."""
    for p in state.get("presets") or []:
        if p and p.get("url") == url and (p.get("icon") or p.get("image")):
            return p.get("icon") or p.get("image")
    if lp and lp.get("art"):
        return lp["art"]
    if radio_tmp.get("url") == url and radio_tmp.get("icon"):
        return radio_tmp["icon"]
    if 0 < (state.get("preset") or 0) <= len(state.get("presets") or []):
        p = state["presets"][state["preset"] - 1]
        if p and not url and lp and lyr.info.get("mode") == "play" and (p.get("icon") or p.get("image")):
            return p.get("icon") or p.get("image")
    return ""


class Icy:
    """Leser «StreamTitle» (ICY-metadata) direkte fra radiostrømmen i bakgrunnen, for kanaler der Lyrion mangler låt/artist."""
    JUNK = ("", "-", " - ", "unknown", "advert", "reklame")

    EVERY_S = 20      # vanlig: les tittelen hvert 20. s
    NO_ICY_S = 600    # strømmen sender ikke ICY-data: hver ny lesing er en ekstra tilkobling til kanalen for ingenting

    def __init__(self):
        self.url, self.text, self.t, self._busy = "", "", 0.0, False
        self.wait = self.EVERY_S

    def title(self, url):
        if not url or not url.startswith("http") or "/api/stream/" in url:
            return ""
        if url != self.url:
            self.url, self.text, self.t, self.wait = url, "", 0.0, self.EVERY_S
        if time.time() - self.t > self.wait and not self._busy:
            self._busy = True; self.t = time.time()
            threading.Thread(target=self._read, args=(url,), daemon=True).start()
        return self.text if self.url == url else ""

    def _read(self, url):
        try:
            req = urllib.request.Request(url, headers={"Icy-MetaData": "1", "User-Agent": "Skjold/1.0"})
            with urllib.request.urlopen(req, timeout=6) as r:
                n = int(r.headers.get("icy-metaint") or 0)
                if not n or n > 1_000_000:
                    if self.url == url:
                        self.wait = self.NO_ICY_S
                    return
                r.read(n); ln = r.read(1)[0] * 16
                meta = r.read(ln).rstrip(b"\0")
            raw = meta.decode("utf-8", "replace")
            if "\ufffd" in raw:
                raw = meta.decode("latin-1")
            m = re.search(r"StreamTitle='(.*?)';", raw, re.S)
            t = (m.group(1).strip() if m else "")
            if t.lower() in self.JUNK or t.lower().startswith(("http", "www.")):
                t = ""
            if self.url == url:
                self.text = t[:200]
        except Exception:
            pass
        finally:
            self._busy = False


icy = Icy()
lyr = Lyrion()
import skjold_logos as _logos   # noqa: E402  (kanallogoer servert fra /api/logo – samme opphav som API-et)
_logos.lyrion_base = lambda: f"http://{lyr.host}:{lyr.port}" if lyr.host else None


PRESETS_MIN, PRESETS_MAX = 6, 50
last_play = {}   # siste strøm Skjold startet selv: {url,title,art,t} – fyller inn når Lyrion mangler metadata
radio_tmp = {}   # kanal spilt via /api/radio/play (ikke favoritt): {title,url,icon,genre}


def norm_presets(lst=None):
    """Minst 6 plasser, maks 50 fylte; tomme plasser bak de 6 første fjernes."""
    lst = [p if isinstance(p, dict) and p.get("url") else None for p in (state["presets"] if lst is None else lst)]
    head, tail = lst[:PRESETS_MIN], [p for p in lst[PRESETS_MIN:] if p]
    head += [None] * (PRESETS_MIN - len(head))
    out = head + tail
    while sum(1 for p in out if p) > PRESETS_MAX:
        out.pop(max(i for i, p in enumerate(out) if p))
    return out + [None] * (PRESETS_MIN - len(out))


def preset_out(i, p):
    if not p:
        return None
    return {"n": i + 1, "title": p.get("title", ""), "url": p.get("url", ""), "icon": p.get("icon", ""),
            "image": p.get("icon", "") or p.get("image", ""), "genre": p.get("genre", ""),
            "logo": _logos.path_for(p.get("icon", "") or p.get("image", ""), _logos.logo_name(p.get("title", ""), p.get("url", "")))}


def presets_payload():
    out = [preset_out(i, p) for i, p in enumerate(state["presets"])]
    return {"presets": out, "items": [p for p in out if p], "count": sum(1 for p in out if p), "max": PRESETS_MAX,
            "active": state["preset"], "lyrion": lyr.connected}


def radio_now():
    if state["input"] != "radio":
        return None
    i = lyr.info; url = i.get("url", "")
    n = state["preset"] if state["preset"] and 0 < state["preset"] <= len(state["presets"]) and (state["presets"][state["preset"] - 1] or {}).get("url") == url else 0
    p = state["presets"][n - 1] if n else (radio_tmp if radio_tmp.get("url") == url else {})
    if not p and url:
        p = next((x for x in state["presets"] if x and x.get("url") == url), {})
    name = (p or {}).get("title") or i.get("station", "")
    if not name and not url:
        return None
    now = " – ".join(x for x in (i.get("artist", ""), i.get("song", "")) if x)
    logo_src = (p or {}).get("icon", "") or (p or {}).get("image", "") or (i.get("art", "") if not _generic_art(i.get("art", "")) and not (p or {}).get("source") else "")
    return {"name": name, "genre": (p or {}).get("genre", ""), "now": now, "image": (p or {}).get("icon", "") or i.get("art", ""),
            "logo": _logos.path_for(logo_src, _logos.logo_name(name, url)),
            "url": url, "n": n, "playing": i.get("mode") == "play"}


PROXIED = {}   # id -> opprinnelig strøm-URL (Navidrome o.l.), servert til Lyrion via /api/stream/<id>.mp3


def listen_path(url):
    """«Lytt på denne enheten»: relativ adresse til strømmen via Skjold (/api/stream/<id>.mp3), så telefonen/PC-en kan
    spille det samme som Skjold – også http-strømmer fra en https-side og Navidrome uten å kjenne innloggingen."""
    if not url or not str(url).startswith(("http://", "https://")):
        return ""
    m = re.search(r"/api/stream/([0-9a-f]{16})\.mp3", url)
    if m and m.group(1) in PROXIED:   # allerede vår egen proxy (Lyrion rapporterer adressen den fikk)
        return f"/api/stream/{m.group(1)}.mp3"
    import hashlib as _h
    sid = _h.sha1(url.encode()).hexdigest()[:16]
    PROXIED[sid] = url
    while len(PROXIED) > 200: PROXIED.pop(next(iter(PROXIED)))
    return f"/api/stream/{sid}.mp3"


def nd_mp3(url):
    """Navidrome-/Subsonic-strøm uten format (appene ber om originalfila, ofte FLAC): be om MP3 320 kbps. Proxy-adressen
    slutter på .mp3, og en Squeezebox (eller squeezelite) som får FLAC merket som MP3, hopper rett til neste låt."""
    if "/rest/stream" not in url:
        return url
    from urllib.parse import parse_qsl, urlsplit
    q = dict(parse_qsl(urlsplit(url).query))
    if q.get("format") and q["format"] != "raw":
        return url
    if "format" in q:
        url = re.sub(r"([?&])format=raw(&|$)", lambda m: m.group(1) if m.group(2) else "", url).rstrip("&?")
    return url + ("&" if "?" in url else "?") + "format=mp3&maxBitRate=320&estimateContentLength=true"


def proxied_url(url):
    """Strømmer med innlogging i adressen (Navidrome/Subsonic) går via Skjold: Lyrion trenger da bare å nå Pi-en,
    og adressen er en ren …/<id>.mp3 som Lyrion kjenner igjen som lyd."""
    import hashlib as _h
    url = nd_mp3(url)
    sid = _h.sha1(url.encode()).hexdigest()[:16]
    PROXIED[sid] = url
    while len(PROXIED) > 200: PROXIED.pop(next(iter(PROXIED)))
    return f"http://{_local_ip()}:{PORT}/api/stream/{sid}.mp3"


async def h_stream(r):
    sid = r.match_info["sid"].split(".")[0]
    url = PROXIED.get(sid)
    if not url:
        return web.Response(status=404)
    import aiohttp as _a
    hdr = {"User-Agent": "Skjold"}
    if r.headers.get("Range"): hdr["Range"] = r.headers["Range"]
    try:
        sess = _a.ClientSession(timeout=_a.ClientTimeout(total=None, sock_connect=8, sock_read=60))
        up = await sess.get(url, headers=hdr)
    except Exception as e:
        print("strøm-proxy: kunne ikke hente", url.split("?")[0], repr(e), flush=True)
        await sess.close(); return web.Response(status=502)
    out = web.StreamResponse(status=up.status, headers={k: v for k, v in up.headers.items()
                                                        if k in ("Content-Type", "Content-Length", "Content-Range", "Accept-Ranges")})
    if "Content-Type" not in out.headers: out.content_type = "audio/mpeg"
    try:
        await out.prepare(r)
        async for chunk in up.content.iter_chunked(32768):
            await out.write(chunk)
        await out.write_eof()
    except (ConnectionResetError, asyncio.CancelledError):
        pass
    finally:
        up.release(); await sess.close()
    return out


def skjul_url(u):
    """Adressen uten brukernavn og passord, til loggen: http://bruker:passord@vert/x → http://***@vert/x."""
    return re.sub(r"(://)[^/@\s]+@", r"\1***@", str(u or ""))


def _diag_stream(url):
    """Feilsøking: kan Pi-en hente strømmen selv, og hva sier Lyrion etter et par sekunder?"""
    # Brukernavn og passord i adressen (http://bruker:passord@vert/…) skal aldri i loggen. urllib takler dem heller
    # ikke i adressen, så de sendes som Basic-innlogging.
    pu = urllib.parse.urlsplit(url)
    headers = {"Range": "bytes=0-4095", "User-Agent": "Skjold"}
    if pu.username is not None:
        cred = f"{urllib.parse.unquote(pu.username)}:{urllib.parse.unquote(pu.password or '')}"
        headers["Authorization"] = "Basic " + base64.b64encode(cred.encode()).decode()
        url = urllib.parse.urlunsplit(pu._replace(netloc=pu.netloc.rsplit("@", 1)[1]))
    base = url.split("?")[0]
    try:
        req = urllib.request.Request(url, headers=headers)
        with urllib.request.urlopen(req, timeout=6) as r:
            head = r.read(4096)
            print(f"  Strømtest {base}: HTTP {r.status}, {r.headers.get('Content-Type')}, {len(head)} byte, start={head[:4]!r}", flush=True)
    except Exception as e:
        print(f"  Strømtest {base}: FEIL {e!r}", flush=True)
    time.sleep(3)
    try:
        st = lyr.rpc(["status", "-", 1, "tags:aluo"])
        pl = (st.get("playlist_loop") or [{}])[0]
        print(f"  Lyrion etter 3 s: mode={st.get('mode')} tid={st.get('time')} låt={pl.get('title')!r} type={pl.get('type')!r} feil={st.get('error') or st.get('player_connected')}", flush=True)
    except Exception as e:
        print("  Lyrion-status feilet:", repr(e), flush=True)


def _diag_player(player):
    """Feilsøking for «Spill på» en annen Lyrion-spiller: hva sier Lyrion om den etter 4 s (journalctl -u ki-amp)?"""
    time.sleep(4)
    try:
        st = lyr.rpc_as(player, ["status", "-", 1, "tags:aluoT"]) or {}
        pl = (st.get("playlist_loop") or [{}])[0]
        print(f"  {st.get('player_name') or player} etter 4 s: mode={st.get('mode')} tid={st.get('time')} tilkoblet={st.get('player_connected')}"
              f" på={st.get('power')} gruppe={st.get('sync_master') or '-'}/{st.get('sync_slaves') or '-'} låt={pl.get('title')!r}"
              f" type={pl.get('type')!r} adresse={str(pl.get('url') or '')[:90]!r} melding={st.get('error') or st.get('current_title') or ''!r}", flush=True)
    except Exception as e:
        print("  Lyrion-status for", player, "feilet:", repr(e), flush=True)


def _trygt(fn, *a, **kw):
    try:
        return fn(*a, **kw)
    except Exception as e:
        print(f"{getattr(fn, '__name__', fn)}:", e, flush=True)


def play_url(url, title="", image="", genre="", meta=None):
    """Spill en vilkårlig strøm via Lyrion (kanal som ikke er favoritt)."""
    if not url or not str(url).startswith(("http://", "https://")):
        raise ValueError("url må være http(s)")
    if not state["power"]:
        set_power(True)
    print(f"Spiller strøm via Lyrion: {title or '?'} ({skjul_url(url.split('?')[0])})", flush=True)
    lyr_url = proxied_url(url) if "/rest/stream" in url else url
    if lyr_url != url: print("  via Skjold:", skjul_url(lyr_url.split("?")[0]), flush=True)
    r = lyr.rpc(["playlist", "play", lyr_url, title or ""])
    print("  Lyrion svarte:", skjul_url(r), flush=True)
    threading.Thread(target=_diag_stream, args=(url,), daemon=True).start()
    radio_tmp.clear(); radio_tmp.update(title=title or "", url=url, icon=image or "", genre=genre or "")
    lyr.info = {**lyr.info, "mode": "play", "station": title or "", "song": "", "artist": "", "url": url, "art": image or ""}
    last_play.clear(); last_play.update(url=url, lyr_url=lyr_url, title=title or "", art=image or "", t=time.time(), **(meta or {}))
    n = next((k + 1 for k, p in enumerate(state["presets"]) if p and p.get("url") == url), 0)
    state["preset"] = n
    set_input("radio", announce=False)
    apply_input(); changed()


def play_on(player, items, start=0.0, shuffle=None, repeat=None):
    """Spill en kø på en annen Lyrion-spiller (Squeezebox, piCorePlayer, en annen Skjold …) via samme Lyrion-server.
    items: [{url, title}]. Navidrome-strømmer går via Skjold (proxied_url), som for egen spiller: rå Subsonic-adresser
    med innlogging kjenner Lyrion ikke igjen som lyd. start > 0: spol dit når spilleren har begynt å spille."""
    player = str(player or "").strip()
    if not re.match(r"^[0-9a-fA-F:.-]{8,40}$", player):
        raise ValueError("ugyldig spiller")
    first = True
    for it in list(items or [])[:100]:
        url = str((it or {}).get("url") or "")
        if not url.startswith(("http://", "https://")):
            continue
        u = proxied_url(url) if "/rest/stream" in url else url
        lyr.rpc_as(player, ["playlist", "play" if first else "add", u, str(it.get("title") or "")])
        first = False
    if first:
        raise ValueError("ingen spillbare adresser")
    # tilfeldig rekkefølge og gjenta som i appen (Lyrion stokker resten og beholder låten som spiller)
    if shuffle is not None:
        lyr.rpc_as(player, ["playlist", "shuffle", 1 if shuffle else 0])
    if repeat is not None:
        lyr.rpc_as(player, ["playlist", "repeat", 2 if repeat else 0])
    print(f"Spiller {len(items)} på Lyrion-spiller {player}", flush=True)
    threading.Thread(target=_diag_player, args=(player,), daemon=True).start()
    if start and start > 1:
        def seek():
            for _ in range(10):
                time.sleep(1.5)
                try:
                    if (lyr.rpc_as(player, ["status", "-", 1]) or {}).get("mode") == "play":
                        break
                except Exception:
                    pass
            try:
                lyr.rpc_as(player, ["time", round(start)])
            except Exception as e:
                print("Lyrion (spoling):", e, flush=True)
        threading.Thread(target=seek, daemon=True).start()


async def h_lyrion_play(r):
    """POST /api/lyrion/play {player: MAC, items: [{url, title}], start?, shuffle?, repeat?} – appene spiller bibliotek, radio og podkaster
    på en ren Lyrion-spiller (f.eks. Squeezebox) gjennom Skjold."""
    b = await _obj(r)
    try:
        await asyncio.to_thread(play_on, b.get("player"), b.get("items") or [], float(b.get("start") or 0),
                                None if b.get("shuffle") is None else bool(b.get("shuffle")),
                                None if b.get("repeat") is None else bool(b.get("repeat")))
    except ValueError as e:
        return web.json_response({"error": str(e)}, status=400)
    except Exception as e:
        return web.json_response({"error": f"Lyrion: {e}"}, status=502)
    return web.json_response({"ok": True})


def play_preset(n, announce=True):
    p = state["presets"][n - 1] if 1 <= n <= len(state["presets"]) else None
    if not p:
        raise RuntimeError(f"radiokanal {n} er ikke lagret")
    if not state["power"]:
        set_power(True)
    lyr.rpc(["playlist", "play", p["url"], p.get("title", "")])
    lyr.info = {**lyr.info, "mode": "play", "station": p.get("title", ""), "song": "", "artist": "", "url": p["url"], "art": p.get("icon", "")}
    last_play.clear(); last_play.update(url=p["url"], title=p.get("title", ""), art=p.get("icon", ""), t=time.time())
    state["preset"] = n
    set_input("radio", announce=False)
    apply_input(); changed()
    if announce:
        voice.say("radio_preset", n=n, name=p.get("title") or f"kanal {n}")


def step_preset(d):
    filled = [i + 1 for i, p in enumerate(state["presets"]) if p]
    if not filled:
        raise RuntimeError("ingen radiokanaler lagret")
    cur = state["preset"] if state["preset"] in filled else filled[0] - (1 if d > 0 else -1)
    idx = (filled.index(cur) + d) % len(filled) if cur in filled else (0 if d > 0 else len(filled) - 1)
    play_preset(filled[idx])


def save_preset(n):
    i = lyr.info
    if not i.get("url"):
        raise RuntimeError("ingen radiokanal spiller nå")
    if not 1 <= n <= PRESETS_MAX:
        raise RuntimeError(f"plass må være 1–{PRESETS_MAX}")
    if n > len(state["presets"]):
        state["presets"] = state["presets"] + [None] * (n - len(state["presets"]))
    g = radio_tmp.get("genre", "") if radio_tmp.get("url") == i["url"] else ""
    state["presets"][n - 1] = {"title": i.get("station") or i.get("song") or f"Kanal {n}", "url": i["url"], "icon": i.get("art", ""), "genre": g}
    state["presets"] = norm_presets(); n = min(n, len(state["presets"]))
    state["preset"] = n
    toast("Lagret", f"{state['presets'][n - 1]['title']} på plass {n}", saved=n)
    apply_input(); changed()
    voice.say("radio_saved", n=n)


async def h_auto_input(r):
    state["auto_input"] = bool((await r.json()).get("on", True)); changed(); return j()


async def h_headphones(r):
    """POST /api/headphones {"on": bool} – lyden til hodetelefonutgangen på USB-lydkortet (KI_AMP_HP_DEV)."""
    if not (HP_DEV_ENV or S1F):
        return web.json_response({"error": "ingen hodetelefonutgang satt opp (KI_AMP_HP_DEV)"}, status=409)
    b = await _obj(r)
    await asyncio.to_thread(set_headphones, bool(b.get("on")))
    return j()


async def h_usbsw(r):
    b = await r.json()
    try:
        if b.get("toggle"):
            await asyncio.get_running_loop().run_in_executor(None, usbsw.toggle)
        else:
            pc = int(b.get("pc", 0))
            if pc not in (1, 2):
                return web.json_response({"error": "pc må være 1 eller 2"}, status=400)
            await asyncio.get_running_loop().run_in_executor(None, usbsw.set, pc)
    except RuntimeError as e:
        return web.json_response({"error": str(e)}, status=409)
    return j()


async def h_level(r):
    b = await r.json()
    try:
        set_level(b.get("source", ""), int(b.get("level", 100)))
    except (ValueError, TypeError) as e:
        return web.json_response({"error": str(e)}, status=400)
    return j()


async def h_speaker_relay(r):
    """POST /api/speaker_relay {"on": bool} – høyttalerne (reléet til forsterkeren) av eller på, uten å slå av resten."""
    set_speakers(bool((await _obj(r)).get("on", True))); return j()


async def h_hp_automute(r):
    set_hp_automute(bool((await r.json()).get("on", True))); return j()


async def h_mix(r):
    on = bool((await r.json()).get("on", False))
    if on != state["mix"]:
        voice.say("mix_on" if on else "mix_off")
    state["mix"] = on; changed(); return j()


async def h_menu(r):
    b = await r.json()
    a = b.get("action")
    {"open": menu_open, "close": menu_close, "pick": menu_pick, "save": menu_save,
     "up": lambda: menu_step(-1), "down": lambda: menu_step(1)}.get(a, lambda: None)()
    return web.json_response({"menu": menu})


async def h_presets(_r):
    return web.json_response(presets_payload())


async def h_preset(r):
    b = await r.json()
    try:
        n = int(b.get("n", 0))
    except (TypeError, ValueError):
        n = 0
    lim = PRESETS_MAX if b.get("save") else len(state["presets"])
    if not 1 <= n <= lim:
        return web.json_response({"error": f"n må være 1–{lim}"}, status=400)
    try:
        fn = save_preset if b.get("save") else play_preset
        await asyncio.get_running_loop().run_in_executor(None, fn, n)
    except Exception as e:
        return web.json_response({"error": str(e)}, status=409)
    await asyncio.sleep(1.0)
    return j()


async def h_presets_set(r):
    b = await r.json()
    try:
        if b.get("import"):
            favs = await asyncio.get_running_loop().run_in_executor(None, lyr.favorites)
            state["presets"] = norm_presets(favs[:PRESETS_MAX])
        elif isinstance(b.get("presets"), list):
            if sum(1 for p in b["presets"] if isinstance(p, dict) and p.get("url")) > PRESETS_MAX:
                return web.json_response({"error": f"maks {PRESETS_MAX} favoritter"}, status=400)
            state["presets"] = norm_presets(b["presets"])
        elif b.get("url") or b.get("title"):
            url = str(b.get("url") or "").strip()
            if not url.startswith(("http://", "https://")):
                return web.json_response({"error": "url må være http(s)"}, status=400)
            if sum(1 for p in state["presets"] if p) >= PRESETS_MAX:
                return web.json_response({"error": f"maks {PRESETS_MAX} favoritter"}, status=400)
            item = {"title": str(b.get("title") or url)[:120], "url": url,
                    "icon": str(b.get("image") or b.get("icon") or ""), "genre": str(b.get("genre") or "")[:60]}
            lst = list(state["presets"])
            k = next((i for i, p in enumerate(lst) if not p), None)
            if k is None:
                lst.append(item); k = len(lst) - 1
            else:
                lst[k] = item
            state["presets"] = norm_presets(lst); changed()
            return web.json_response({"ok": True, "n": k + 1, **presets_payload()}, status=201)
        else:
            return web.json_response({"error": "ukjent forespørsel"}, status=400)
    except Exception as e:
        return web.json_response({"error": str(e)}, status=409)
    if state["preset"] > len(state["presets"]) or (state["preset"] and not state["presets"][state["preset"] - 1]):
        state["preset"] = 0
    changed()
    return web.json_response(presets_payload())


def _remap_active(old_lst):
    """Etter rekkefølge/sletting: finn aktiv favoritt igjen ut fra URL."""
    cur = old_lst[state["preset"] - 1] if 0 < state["preset"] <= len(old_lst) else None
    state["preset"] = next((i + 1 for i, p in enumerate(state["presets"]) if p and cur and p.get("url") == cur.get("url")), 0)


async def h_presets_order(r):
    try:
        b = await r.json(); order = [int(x) for x in b.get("order", [])]
    except Exception:
        return web.json_response({"error": "order må være en liste med plassnumre"}, status=400)
    old = list(state["presets"])
    if any(not 1 <= n <= len(old) for n in order) or len(set(order)) != len(order):
        return web.json_response({"error": f"ugyldig order (1–{len(old)}, ingen duplikater)"}, status=400)
    picked = [old[n - 1] for n in order if old[n - 1]]
    rest = [p for i, p in enumerate(old) if p and (i + 1) not in order]
    state["presets"] = norm_presets(picked + rest)
    _remap_active(old); changed()
    return web.json_response(presets_payload())


def _n_of(r):
    try:
        n = int(r.match_info["n"])
    except (KeyError, ValueError):
        n = 0
    return n if 1 <= n <= len(state["presets"]) else 0


async def h_preset_delete(r):
    n = _n_of(r)
    if not n or not state["presets"][n - 1]:
        return web.json_response({"error": "finnes ikke"}, status=404)
    old = list(state["presets"]); lst = list(old); lst.pop(n - 1)
    state["presets"] = norm_presets([p for p in lst if p])
    _remap_active(old); changed()
    return web.json_response(presets_payload())


async def h_preset_play(r):
    n = _n_of(r)
    if not n or not state["presets"][n - 1]:
        return web.json_response({"error": "finnes ikke"}, status=404)
    try:
        await asyncio.get_running_loop().run_in_executor(None, play_preset, n)
    except Exception as e:
        return web.json_response({"error": str(e)}, status=409)
    return j()


# ---------- Radio Browser (søk/utforsk) ----------
RB_MIRRORS = [m for m in os.environ.get("KI_AMP_RADIOBROWSER", "").split(",") if m] or \
    ["https://de1.api.radio-browser.info", "https://de2.api.radio-browser.info", "https://fi1.api.radio-browser.info",
     "https://all.api.radio-browser.info"]
RB_CACHE_S = 600
_rb_cache = {}
_rb_good = [0]
RB_GENRES = [("pop", "Pop og hits", "pop"), ("news", "Nyheter og prat", "news"), ("classical", "Klassisk", "classical"),
             ("jazz", "Jazz", "jazz"), ("rock", "Rock", "rock"), ("local", "Lokal", "local")]
_RB_LABEL = {"pop": "Pop og hits", "hits": "Pop og hits", "top 40": "Pop og hits", "news": "Nyheter og prat", "talk": "Nyheter og prat",
             "classical": "Klassisk", "jazz": "Jazz", "rock": "Rock", "local": "Lokal"}


class RBOffline(Exception):
    pass


def rb_get(path, params):
    """GET mot Radio Browser med speil-fallback, timeout og 10 min cache. Kaster RBOffline når alle feiler."""
    import urllib.parse
    key = path + "?" + urllib.parse.urlencode(sorted(params.items()))
    hit = _rb_cache.get(key)
    if hit and time.time() - hit[0] < RB_CACHE_S:
        return hit[1]
    err = None
    for k in range(len(RB_MIRRORS)):
        base = RB_MIRRORS[(_rb_good[0] + k) % len(RB_MIRRORS)]
        try:
            req = urllib.request.Request(base.rstrip("/") + key, headers={"User-Agent": f"Skjold/2.0", "Accept": "application/json"})
            with urllib.request.urlopen(req, timeout=5) as resp:
                data = json.loads(resp.read().decode("utf-8", "replace"))
            _rb_good[0] = (_rb_good[0] + k) % len(RB_MIRRORS)
            _rb_cache[key] = (time.time(), data)
            if len(_rb_cache) > 200:
                for kk in sorted(_rb_cache, key=lambda x: _rb_cache[x][0])[:50]:
                    _rb_cache.pop(kk, None)
            return data
        except Exception as e:
            err = e
    if hit:
        return hit[1]   # gammel cache er bedre enn ingenting
    raise RBOffline(str(err))


def rb_station(s):
    tags = [t.strip() for t in (s.get("tags") or "").split(",") if t.strip()]
    genre = next((_RB_LABEL[t.lower()] for t in tags if t.lower() in _RB_LABEL), "") or ", ".join(tags[:2]).title()
    return {"id": s.get("stationuuid", ""), "name": (s.get("name") or "").strip(), "genre": genre,
            "url": s.get("url_resolved") or s.get("url") or "", "image": s.get("favicon") or "",
            "country": s.get("countrycode") or "", "codec": s.get("codec") or "", "bitrate": int(s.get("bitrate") or 0)}


def rb_list(params, limit=20):
    base = {"hidebroken": "true", "order": "clickcount", "reverse": "true", "limit": str(limit)}
    out, seen = [], set()
    for s in rb_get("/json/stations/search", {**base, **params}) or []:
        st = rb_station(s)
        if st["name"] and st["url"].startswith(("http://", "https://")) and st["url"] not in seen:
            seen.add(st["url"]); out.append(st)
    return out


def radio_search(q):
    try:
        no = rb_list({"name": q, "countrycode": "NO"}, 20)
        urls = {s["url"] for s in no}
        world = [s for s in rb_list({"name": q}, 30) if s["url"] not in urls and s["country"] != "NO"][:20]
        return {"q": q, "norway": no, "world": world, "offline": False}
    except RBOffline as e:
        return {"q": q, "norway": [], "world": [], "offline": True, "error": str(e)}


def radio_browse():
    from concurrent.futures import ThreadPoolExecutor
    jobs = [("popular_no", "Populære i Norge", {"countrycode": "NO"})] + \
           [(gid, title, {"countrycode": "NO", "tag": tag}) for gid, title, tag in RB_GENRES]
    offline = [False]

    def run(job):
        gid, title, params = job
        try:
            items = rb_list(params, 20)
            if len(items) < 4 and gid != "popular_no":   # for få norske: fyll på fra hele verden
                urls = {s["url"] for s in items}
                items += [s for s in rb_list({"tag": params["tag"]}, 20) if s["url"] not in urls]
            return {"id": gid, "title": title, "items": items[:20]}
        except RBOffline:
            offline[0] = True
            return {"id": gid, "title": title, "items": []}
    with ThreadPoolExecutor(4) as ex:
        shelves = list(ex.map(run, jobs))
    return {"shelves": shelves, "offline": offline[0]}


# --- Stemme: «spill …» fra Home Assistant Assist (intensjonen SkjoldSpill i Skjold-integrasjonen) ---
def _stemme_norm(t):
    return re.sub(r"[^0-9a-zæøå ]+", "", str(t or "").lower().replace("-", " ")).strip()


def stemme_finn_favoritt(q, presets):
    """Radiofavoritten som passer best med det som ble sagt (nummer 1–50, eller navnet). Ren funksjon (testes)."""
    ql = _stemme_norm(q)
    m = re.fullmatch(r"(?:favoritt|kanal|nummer)?\s*(\d{1,2})", ql)
    if m and 1 <= int(m.group(1)) <= len(presets) and presets[int(m.group(1)) - 1]:
        return int(m.group(1))
    best, score = 0, 0
    for i, p in enumerate(presets):
        n = _stemme_norm((p or {}).get("title"))
        if not n:
            continue
        sc = 3 if n == ql else 2 if ql and (ql in n or n in ql) else 1 if ql and set(ql.split()) & set(n.split()) else 0
        if sc > score:
            best, score = i + 1, sc
    return best if score >= 2 else 0


def stemme_spill(q, kind=""):
    """Spill det som ble sagt: radiofavoritt → (radio: kanalsøk) → Navidrome-låt → YouTube Music → kanalsøk.
    Gir {"type", "title"} eller LookupError med en setning Assist kan si."""
    q = str(q or "").strip()
    if not q:
        raise LookupError("Hva vil du høre på?")
    if kind in ("", "radio"):
        n = stemme_finn_favoritt(q, state["presets"])
        if n:
            play_preset(n, announce=False)
            return {"type": "radio", "title": state["presets"][n - 1].get("title") or f"kanal {n}"}
    if kind == "radio":
        r = radio_search(q[:80]); st = (r.get("norway") or r.get("world") or [None])[0]
        if st:
            play_url(st["url"], st["name"], st.get("image", ""), st.get("genre", ""))
            return {"type": "radio", "title": st["name"]}
        raise LookupError(f"Fant ingen radiokanal som heter {q}")
    nd = _nd()
    if nd:
        try:
            r = nd._call("search3", query=q, songCount=10, albumCount=0, artistCount=0)
            songs = (r.get("searchResult3") or {}).get("song") or []
            if songs:
                from skjold_smartradio import nd_stream_url
                s0 = songs[0]
                cover = _nd_signed("getCoverArt", id=s0.get("coverArt"), size=500) if s0.get("coverArt") else ""
                play_url(nd_stream_url(nd, s0["id"]), (s0.get("title") or "") + (" – " + s0["artist"] if s0.get("artist") else ""), cover, "Navidrome",
                         {"track": s0.get("title") or "", "artist": s0.get("artist") or "", "album": s0.get("album") or "",
                          "duration": float(s0.get("duration") or 0), "source": "Navidrome"})
                return {"type": "låt", "title": (s0.get("title") or "") + (" med " + s0["artist"] if s0.get("artist") else "")}
        except Exception as e:
            print("Stemme: Navidrome-søket feilet:", e, flush=True)
    if not ytm.missing():
        try:
            tr = ytm.search(q, limit=10)["tracks"]
            if tr:
                ytm_play_queue(tr, 0, with_stream=True)
                return {"type": "låt", "title": tr[0]["title"] + (" med " + tr[0]["artist"] if tr[0].get("artist") else "")}
        except Exception as e:
            print("Stemme: YouTube Music-søket feilet:", e, flush=True)
    r = radio_search(q[:80]); st = (r.get("norway") or r.get("world") or [None])[0]
    if st:
        play_url(st["url"], st["name"], st.get("image", ""), st.get("genre", ""))
        return {"type": "radio", "title": st["name"]}
    raise LookupError(f"Fant ikke {q}")


async def h_stemme_spill(r):
    """POST /api/voice/play {"query": "…", "kind": "" | "radio" | "musikk"} → {"ok", "type", "title"} | 404 {"error"}."""
    b = await _obj(r)
    try:
        res = await asyncio.to_thread(stemme_spill, str(b.get("query") or ""), str(b.get("kind") or "").replace("musikk", "låt") if b.get("kind") != "radio" else "radio")
    except LookupError as e:
        return web.json_response({"ok": False, "error": str(e)}, status=404)
    except Exception as e:
        return web.json_response({"ok": False, "error": str(e)}, status=409)
    return web.json_response({"ok": True, **res})


async def h_radio_search(r):
    q = (r.query.get("q") or "").strip()
    if not q:
        return web.json_response({"q": "", "norway": [], "world": [], "offline": False})
    return web.json_response(await asyncio.get_running_loop().run_in_executor(None, radio_search, q[:80]))


async def h_radio_browse(_r):
    return web.json_response(await asyncio.get_running_loop().run_in_executor(None, radio_browse))


# ---------- Lyrion-fjernkontroll: appen styrer alle spillere på Lyrion-serveren (Squeezebox, piCorePlayer, Røst …) ----------
# POST /api/lms/rpc {"player": "<mac>"|"", "cmd": [...]}  → Lyrion JSON-RPC (slim.request) mot serveren daemonen bruker
# GET  /api/lms/img?p=/music/<id>/cover_300x300_o         → bilde fra Lyrion (appen når ikke serveren direkte i nettleseren)
LMS_SPERRET = {"stopserver", "restartserver", "debug", "logging", "pref", "wipecache"}

async def h_lms_rpc(r):
    try:
        b = await r.json()
    except Exception:
        b = {}
    cmd, player = b.get("cmd"), str(b.get("player") or "")
    if not isinstance(cmd, list) or not cmd or not all(isinstance(x, (str, int, float)) for x in cmd) or len(cmd) > 40:
        return web.json_response({"error": "cmd må være en liste"}, status=400)
    if str(cmd[0]) in LMS_SPERRET:
        return web.json_response({"error": "kommandoen er ikke tillatt herfra"}, status=403)
    if player and not re.fullmatch(r"[0-9a-fA-F:.\-]{6,40}", player):
        return web.json_response({"error": "ugyldig spiller"}, status=400)
    if not lyr.host:
        return web.json_response({"error": "Lyrion ikke funnet"}, status=503)
    try:
        res = await asyncio.get_running_loop().run_in_executor(None, lyr.rpc_as, player, [str(x) if not isinstance(x, (int, float)) else x for x in cmd])
        return web.json_response({"result": res, "server": f"{lyr.host}:{lyr.port}"})
    except Exception as e:
        return web.json_response({"error": str(e)}, status=502)

async def h_lms_img(r):
    p = r.query.get("p", "")
    if not re.fullmatch(r"/(music|imageproxy|plugins|html)/[\w./%?=&:+\-]{1,500}", p) or ".." in p or not lyr.host:
        return web.Response(status=404)
    def hent():
        with urllib.request.urlopen(f"http://{lyr.host}:{lyr.port}{p}", timeout=6) as u:
            return u.read(4_000_000), u.headers.get("Content-Type", "image/jpeg")
    try:
        data, ct = await asyncio.get_running_loop().run_in_executor(None, hent)
    except Exception:
        return web.Response(status=404)
    if not ct.startswith("image/"):
        return web.Response(status=404)
    return web.Response(body=data, content_type=ct.split(";")[0], headers={"Cache-Control": "public, max-age=86400"})

async def h_radio_play(r):
    try:
        b = await r.json()
    except Exception:
        b = {}
    url = str(b.get("url") or "").strip()
    if not url.startswith(("http://", "https://")):
        return web.json_response({"error": "url må være http(s)"}, status=400)
    try:
        meta = {"track": str(b.get("track") or ""), "artist": str(b.get("artist") or ""), "album": str(b.get("album") or ""),
                "duration": float(b.get("duration") or 0), "source": str(b.get("source") or "")}
        await asyncio.get_running_loop().run_in_executor(None, lambda: play_url(url, str(b.get("title") or ""),
                                                         str(b.get("image") or ""), str(b.get("genre") or ""), meta))
    except Exception as e:
        print("radio/play feilet:", repr(e), flush=True)
        return web.json_response({"error": str(e)}, status=409)
    return j()


_announce_lock = threading.Lock()


def announce_url(url, vol=None):
    """Kunngjøring (HA TTS, dørklokke …): lydfila spilles OPPÅ det som spiller (dmix), uten å bytte kilde."""
    if not shutil.which("ffmpeg"):
        raise RuntimeError("ffmpeg mangler (kjør pi/update.sh)")
    with _announce_lock:
        filt = ["-af", f"volume={max(0.0, min(2.0, float(vol))):.2f}"] if vol is not None else []
        dec = subprocess.Popen(["ffmpeg", "-nostdin", "-loglevel", "error", "-i", url, *filt, "-ac", "2", "-ar", "48000", "-f", "wav", "-"],
                               stdout=subprocess.PIPE)
        try:
            subprocess.run(["aplay", "-q", "-D", "default"], stdin=dec.stdout, timeout=300, check=False)
        finally:
            dec.kill()


async def h_play(r):
    """POST /api/play {"url", "title"?, "artist"?, "image"?, "announce"?: bool, "volume"?: 0–100}
    Spill en lydfil/mediestrøm (Home Assistant media, Homey, lenker). announce=true spiller den oppå det som spiller."""
    try:
        b = await r.json()
    except Exception:
        b = {}
    url = str(b.get("url") or "").strip()
    if not url.startswith(("http://", "https://")):
        return web.json_response({"error": "url må være http(s)"}, status=400)
    loop = asyncio.get_running_loop()
    try:
        if b.get("announce"):
            v = b.get("volume")
            loop.run_in_executor(None, announce_url, url, (float(v) / max(1, state["volume"])) if v not in (None, "") else None)
            return j()
        if b.get("volume") not in (None, ""):
            set_volume(int(b["volume"]))
        title = str(b.get("title") or "") or urllib.parse.unquote(url.split("?")[0].rstrip("/").rsplit("/", 1)[-1])[:80]
        meta = {"track": title, "artist": str(b.get("artist") or ""), "album": str(b.get("album") or ""), "duration": 0.0, "source": "media"}
        await loop.run_in_executor(None, lambda: play_url(url, title, str(b.get("image") or ""), "", meta))
    except Exception as e:
        print("play feilet:", repr(e), flush=True)
        return web.json_response({"error": str(e)}, status=409)
    return j()


# ---------- Programvareoppdatering fra appen / web-UI ----------
UPD_LOG = "/var/log/skjold-update.log"
UPD_MAX_AGE = 900   # «finnes det en ny versjon» spør GitHub høyst hvert 15. min (delt cache med endringsloggen)


def _rel_ver(t):
    try:
        return tuple(int(x) for x in str(t).split("skjold-v", 1)[1].split("."))
    except Exception:
        return (0,)


def _upd_src():
    for c in (_read_text("/usr/local/share/ki-amp/src"), "/opt/skjold/src", os.path.expanduser("~pi/pult-forsterker")):
        if c and os.path.isdir(os.path.join(c, ".git")) and os.path.isfile(os.path.join(c, "pi", "update.sh")):
            return c
    return ""


def _read_text(path):
    try:
        with open(path) as fh:
            return fh.read().strip()
    except OSError:
        return ""


def _beta():
    try:
        return int(settings().get("updChannel") or 0) == 1
    except Exception:
        return False


def _latest_release():
    # Samme diskcache som endringsloggen (CHANGELOG): én GitHub-spørring per 15 min, også etter omstart, og ingen
    # nye forsøk rett etter en feil. Uten innlogging tåler GitHub 60 i timen per IP, delt av alle enhetene i huset.
    beta = _beta()
    d = CHANGELOG.refresh(max_age=UPD_MAX_AGE)
    if not d.get("releases") and d.get("offline"):
        raise RuntimeError(d.get("error") or "GitHub svarer ikke")
    tags = [x["tag"] for x in d.get("releases") or [] if beta or not x.get("prerelease")]
    return max(tags, key=_rel_ver) if tags else ""


def _upd_running():
    try:
        return subprocess.run(["systemctl", "is-active", "--quiet", "skjold-update"], check=False).returncode == 0
    except FileNotFoundError:  # Uten systemd kjører ingen oppdatering via systemctl.
        return False


def update_info(check=True):
    cur = _read_text("/usr/local/share/ki-amp/release")
    latest, err = "", ""
    if check:
        try:
            latest = _latest_release()
        except Exception as e:
            err = f"Fant ikke nyeste versjon: {e}"
    log = _read_text(UPD_LOG).splitlines()
    last = next((l for l in reversed(log) if l.startswith("SKJOLD-RESULTAT:")), "")
    src = _upd_src()
    return {"current": cur or None, "version": VERSION, "latest": latest or None,
            "available": bool(latest) and (not cur or cur == "lokal" or _rel_ver(latest) > _rel_ver(cur)),
            "running": _upd_running(), "result": last.split(":", 1)[1].strip() if last else None,
            "log": [l for l in log if not l.startswith("SKJOLD-RESULTAT:")][-30:], "can_update": bool(src), "error": err or None,
            "channel": "beta" if _beta() else "stabil", "can_rollback": bool(glob.glob("/var/lib/skjold/rollback/2*")),
            "rolled_back": (cur or "forrige versjon") if last and "rullet tilbake" in last else None}   # tekst: appen viser versjonen


# Kildetreet kan bli skadet hvis enheten mister strømmen midt i en nedlasting («object file … is empty», en gammel
# index.lock). Rydd opp før oppdateringen; går git fortsatt ikke, hentes .git på nytt fra GitHub (filene blir der).
GIT_REPAIR = (
    "if ! pgrep -x git >/dev/null; then rm -f .git/index.lock .git/HEAD.lock .git/refs/heads/*.lock; fi; "
    "find .git/objects -type f -empty -delete 2>/dev/null; "
    "if ! git -c safe.directory='*' fsck --connectivity-only -q >/dev/null 2>&1 || ! git -c safe.directory='*' fetch -q --tags origin; then "
    "echo '== Kildetreet er skadet – henter det på nytt fra GitHub'; "
    "U=$(git -c safe.directory='*' remote get-url origin 2>/dev/null || echo https://github.com/SebastianKristo/skjold.git); "
    "N=\"$PWD.ny-git\"; rm -rf \"$N\" && git clone -q --depth 50 --no-checkout \"$U\" \"$N\" && rm -rf .git && mv \"$N/.git\" .git && rm -rf \"$N\" "
    "&& git -c safe.directory='*' reset -q --hard && echo '== Kildetreet er reparert'; fi; ")


def start_update():
    src = _upd_src()
    if not src:
        raise RuntimeError("Fant ikke kildetreet (kjør pi/update.sh én gang fra terminalen først)")
    if _upd_running():
        return
    # Stabil: gå til nyeste stabile release-tag (aldri bakover); Beta: siste main. Øyeblikksbilde først, helsesjekk etterpå.
    try:
        tag = "" if _beta() else _latest_release()
    except Exception:
        tag = ""
    # Utgivelsen kan komme fra skjold-repoet (eller reserven pult-forsterker), men koden hentes med git fra kildetreets
    # remote. Finnes ikke taggen der ennå, brukes den nyeste taggen som finnes.
    target = (f"T={shlex.quote(tag)}; if ! git -c safe.directory='*' rev-parse -q --verify \"refs/tags/$T\" >/dev/null; then "
              "N=$(git -c safe.directory='*' tag -l 'skjold-v*' --sort=-v:refname | head -n1); echo \"== $T finnes ikke i kildetreet – bruker ${N:-ingen}\"; T=\"$N\"; fi; "
              "if [ -z \"$T\" ]; then echo '== Fant ingen utgivelse i kildetreet'; "
              "elif git -c safe.directory='*' merge-base --is-ancestor \"$T\" HEAD 2>/dev/null; then echo \"== Har allerede $T\"; "
              f"else B=$(git -c safe.directory='*' rev-parse --abbrev-ref HEAD); [ \"$B\" = HEAD ] && B=main; git -c safe.directory='*' checkout -q -B \"$B\" \"$T\"; fi"
              if tag else "git -c safe.directory='*' pull --ff-only")
    # Oppdateringen kjører som root, mens kildetreet ofte eies av brukeren (git: «dubious ownership»). Godta det for
    # alle git-kall i skriptet – også dem i update.sh og skjold_safeupdate.py – via miljøet (git ≥ 2.31).
    script = ("export GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=safe.directory GIT_CONFIG_VALUE_0='*'; "
              f"KILDE={shlex.quote(src)}; EIER=$(stat -c %U:%G \"$KILDE\"); chown -R \"$EIER\" \"$KILDE\" 2>/dev/null || true; "
              f"cd {shlex.quote(src)} && echo \"== $(date '+%F %T') Henter nyeste versjon ({'beta' if _beta() else 'stabil'})\" && "
              "{ python3 /usr/local/bin/skjold_safeupdate.py snapshot \"$PWD\" >/dev/null 2>&1 || python3 pi/skjold_safeupdate.py snapshot \"$PWD\" >/dev/null 2>&1 || true; } && "
              + GIT_REPAIR +
              "git -c safe.directory='*' fetch -q --tags origin && " + target + " && "
              f"echo '== Installerer' && SKJOLD_CHANNEL={'beta' if _beta() else 'stabil'} bash pi/update.sh && "
              "{ [ -f /etc/systemd/system/skjold-os.service ] && [ -f skjold/os/install.sh ] && bash skjold/os/install.sh || true; }; "
              "rc=$?; chown -R \"$EIER\" \"$KILDE\" 2>/dev/null || true; "   # filene tilbake til eieren (git pull som bruker virker)
              "if [ $rc = 0 ]; then echo 'SKJOLD-RESULTAT: ok'; systemctl start --no-block skjold-healthcheck.service 2>/dev/null || true; "
              "else echo \"SKJOLD-RESULTAT: feil ($rc)\"; python3 /usr/local/bin/skjold_safeupdate.py rollback \"installasjonen feilet ($rc)\" || true; fi")
    with open(UPD_LOG, "w") as fh:
        fh.write("== Starter oppdatering\n")
    # egen systemd-enhet: overlever at ki-amp startes på nytt underveis
    subprocess.run(["systemd-run", "--unit=skjold-update", "--collect", "--quiet",
                    "-p", f"StandardOutput=append:{UPD_LOG}", "-p", f"StandardError=append:{UPD_LOG}",
                    "/bin/bash", "-c", script], check=True, timeout=10)


async def h_update_get(r):
    """GET /api/update → {current, latest, available, running, result, log[], can_update}"""
    check = r.query.get("check", "1") != "0"
    return web.json_response(await asyncio.get_running_loop().run_in_executor(None, update_info, check))


async def h_update_post(r):
    """POST /api/update → henter nyeste versjon (git pull + update.sh) i bakgrunnen. Følg med via GET /api/update.
    {"rollback": true} legger tilbake forrige versjon (øyeblikksbildet fra siste oppdatering)."""
    try:
        b = await r.json()
    except Exception:
        b = {}
    if b.get("rollback"):
        if _upd_running():
            return web.json_response({"error": "en oppdatering pågår"}, status=409)
        subprocess.run(["systemd-run", "--unit=skjold-update", "--collect", "--quiet",
                        "-p", f"StandardOutput=append:{UPD_LOG}", "-p", f"StandardError=append:{UPD_LOG}",
                        "/usr/bin/python3", "/usr/local/bin/skjold_safeupdate.py", "rollback", "manuelt"], check=False, timeout=10)
        return web.json_response(await asyncio.get_running_loop().run_in_executor(None, update_info, False))
    try:
        await asyncio.get_running_loop().run_in_executor(None, start_update)
    except Exception as e:
        return web.json_response({"error": str(e)}, status=409)
    return web.json_response(await asyncio.get_running_loop().run_in_executor(None, update_info, False))


# ---------- Apple Hjem (HomeKit) – Skjold som ikke-sertifisert TV-tilbehør (pi/skjold_homekit.py, HAP-python) ----------
try:
    import skjold_homekit as _hkmod
except Exception as _e:   # modulen mangler i en gammel installasjon
    _hkmod = None
HK_PORT = int(os.environ.get("KI_AMP_HOMEKIT_PORT", "51826"))
HK_DIR = os.environ.get("KI_AMP_HOMEKIT_DIR", "/var/lib/ki-amp")
_hk = {"obj": None}


def hk_cfg():
    return ((state.get("settings") or {}).get("plugins") or {}).get("homekit") or {}


def _hk_state():
    pres = state.get("presets") or []
    return {**{k: state.get(k) for k in ("power", "input", "volume", "mute", "preset")},
            "presets_full": [p if isinstance(p, dict) else None for p in pres], "version": VERSION,
            "product": PRODUCT, "id": device_id()}


def _hk_transport(a):
    try:
        transport(a)
    except Exception as e:
        print("HomeKit transport:", e, flush=True)


def hk_bridge():
    return {"state": _hk_state, "set_power": set_power, "set_input": lambda i: set_input(i),
            "play_preset": lambda n: play_preset(n), "set_volume": set_volume, "set_mute": set_mute,
            "transport": _hk_transport}


def hk_get():
    if _hkmod is None:
        return None
    if _hk["obj"] is None:
        _hk["obj"] = _hkmod.SkjoldHomeKit(hk_bridge(), name=NAME, port=HK_PORT, persist=os.path.join(HK_DIR, "homekit.state"),
                                          pin_file=os.path.join(HK_DIR, "homekit.pin"), inputs=[i for i in INPUTS])
    return _hk["obj"]


def hk_apply():
    hk = hk_get()
    if hk is None:
        return
    if hk_cfg().get("enabled"):
        hk.start()
    else:
        hk.stop()


def hk_sync():
    hk = _hk["obj"]
    if hk is not None:
        hk.sync()


def hk_info():
    hk = hk_get()
    on = bool(hk_cfg().get("enabled"))
    if hk is None:
        return {"enabled": on, "available": False, "running": False, "paired": False, "pin": "", "setup_uri": "",
                "port": HK_PORT, "error": "skjold_homekit.py mangler (kjør pi/update.sh)"}
    return {"enabled": on, **hk.info()}


async def h_homekit(r):
    """GET /api/homekit → {enabled, available, running, paired, pin, setup_uri, port, error}
    POST /api/homekit {"enabled": bool} slår av/på · {"reset": true} glemmer alle paringer."""
    loop = asyncio.get_running_loop()
    if r.method == "POST":
        try:
            b = await r.json()
        except Exception:
            b = {}
        if "enabled" in b:
            s = state.setdefault("settings", {})
            s.setdefault("plugins", {})["homekit"] = {**hk_cfg(), "enabled": bool(b["enabled"])}
            save_state()
            await loop.run_in_executor(None, hk_apply)
        if b.get("reset") and hk_get() is not None:
            await loop.run_in_executor(None, hk_get().reset)
    return web.json_response(await loop.run_in_executor(None, hk_info))


# ---------- Plugins (Skjold-egne og Lyrion) – GET /api/plugins, POST /api/plugins/{id}, GET /api/lyrics, GET /api/history ----------
# Innstillingene ligger i state["settings"]["plugins"][id], så appen, web-UI-et og Touch deler dem.
NRK_P1 = "https://lyd.nrk.no/nrk_radio_p1_ostlandssendingen_mp3_h"
_HX = {}   # ctx for skjold_home_extras/pluginstore/smartradio (fylles når web-appen starter)


def _cdsp_probe():
    import urllib.parse as _up
    u = _up.urlparse(DSP_WS)
    with socket.create_connection((u.hostname or "127.0.0.1", u.port or 1234), timeout=2):
        return True, "svarer på " + str(u.port or 1234)


PLUGIN_DEFS = [
    ("xtc", "Romlig stereo", "skjold", "Lyd", "Krysstalekansellering og virtuell surround (HRTF) fra to høyttalere, tilpasset hvor du sitter.",
     {"strength": 70, "span_cm": 50, "dist_cm": 60, "mode": "stereo", "surround": 60, "width": 50, "offset_cm": 0}),
    ("placement", "Høyttalerplassering", "skjold", "Lyd", "Måler hvor høyttalerne står og stiller forsinkelse og nivå per høyttaler for multiroom og 5.1.",
     {"layout": "2.0", "speakers": [], "trims": {}, "result": {}, "measured": 0}),
    ("sync", "Synkron multiroom", "skjold", "Lyd", "Spill helt synkront i flere rom uten Lyrion, og bruk en enhet som trådløs sub.",
     {"role": "off", "leader": "", "followers": [], "buffer_ms": 200, "room_delay_ms": 0, "sub_mode": "off", "sub_for": "",
      "sub_xover": 80, "sub_phase": 0, "sub_fine_ms": 0.0, "sub_level": 0.0}),
    # id, navn, kilde, kategori, beskrivelse, standardinnstillinger
    ("sleep", "Sovetimer", "skjold", "Verktøy", "Skrur ned lyden det siste minuttet og slår av etter 15 til 90 minutter.", {"minutes": 30}),
    ("alarm", "Vekkerklokke", "skjold", "Verktøy", "Vekk med en radiofavoritt eller en strøm. Flere alarmer, valgfrie ukedager og myk oppstart.",
     {"alarms": [{"time": "07:00", "days": [0, 1, 2, 3, 4], "preset": 1, "url": "", "volume": 30, "fade": 3, "on": True}],
      "light": {"enabled": False, "entities": [], "minutes": 10, "step": 20, "ha_url": "", "ha_token": ""}}),
    ("presence", "Tilstede-modus", "skjold", "Hjem", "Bortreise: spiller radio i tilfeldige økter med lavt volum, så det virker som noen er hjemme.",
     {"source": "favorites", "start": "07:00", "end": "23:00", "min_on": 10, "max_on": 60, "min_off": 15, "max_off": 120,
      "volume": 15, "rooms": [], "rotate": False, "seed": 0}),
    ("discover", "Oppdag uke", "skjold", "Musikk", "Ny spilleliste hver uke med 30–40 låter du ikke har hørt på en stund, basert på det du lytter til.", {}),
    ("podsum", "Podkastsammendrag", "skjold", "Radio og podkast", "Hver morgen: kort, opplest sammendrag av nye episoder fra podkastene du følger – og tilbud om å spille dem.", {}),
    ("news", "Morgennyheter", "skjold", "Radio og podkast", "Spiller NRK P1 med nyheter til fast tid på hverdager.",
     {"time": "06:30", "days": [0, 1, 2, 3, 4], "url": NRK_P1, "volume": 25, "minutes": 15}),
    ("lyrics", "Sangtekster", "skjold", "Verktøy", "Viser teksten til låten som spiller, synkronisert når den finnes. Fra lrclib.net.", {}),
    ("history", "Lyttehistorikk", "skjold", "Verktøy", "Husker de siste 500 låtene og kanalene som er spilt, med tid og kilde.", {}),
    ("nightcap", "Volumtak om natten", "skjold", "Verktøy", "Begrenser volumet om natten, så ingen vekkes av et uhell.", {"start": "22:00", "end": "07:00", "max": 25}),
    ("listenbrainz", "ListenBrainz", "skjold", "Verktøy", "Registrerer det du spiller på ListenBrainz. Lim inn brukertokenet fra listenbrainz.org/settings.", {"token": ""}),
    ("lastfm", "Last.fm", "skjold", "Verktøy", "Registrerer det du spiller på Last.fm. Krever egen API-nøkkel, hemmelighet og sesjonsnøkkel.", {"key": "", "secret": "", "session": ""}),
    ("webhook", "Webhooks", "skjold", "Verktøy", "Sender en JSON-melding til din adresse når låt, avspilling eller kilde endres.", {"url": ""}),
    ("subwave", "SUB/WAVE", "skjold", "Radio og podkast", "Selvhostet AI-DJ-radio (getsubwave.com). Spill stasjonen, se DJ-loggen og køen, og ønsk deg låter.",
     {"url": "", "user": "", "password": "", "name": "", "image": "", "extra": []}),   # extra: flere stasjoner [{name,url,user,password,image}]
    ("spotty", "Spotty", "lyrion", "Musikk", "Spotify i Lyrion, med søk, spillelister og Spotify Connect. Krever Spotify Premium.", {}),
    ("tidal", "TIDAL", "lyrion", "Musikk", "Strømming i FLAC fra TIDAL. Krever abonnement.", {}),
    ("qobuz", "Qobuz", "lyrion", "Musikk", "Hi-res opptil 24-bit / 192 kHz. Krever abonnement.", {}),
    ("deezer", "Deezer", "lyrion", "Musikk", "Flow, mikser og spillelister fra Deezer.", {}),
    ("podcast", "Podkaster", "lyrion", "Radio og podkast", "Abonner på podkaster. Fortsetter der du slapp, også i et annet rom.", {}),
    ("rp", "Radio Paradise", "lyrion", "Radio og podkast", "Reklamefri radio i FLAC.", {}),
    ("bbc", "BBC Sounds", "lyrion", "Radio og podkast", "Direktesendinger og opptak fra BBC.", {}),
    ("dstm", "Ikke stopp musikken", "lyrion", "Verktøy", "Fyller køen med lignende musikk når den tar slutt.", {}),
    ("kids", "Barnerom-modus", "skjold", "Verktøy", "Maks volum, bare utvalgte kilder og kanaler, og leggetid med myk avslutning. Låses med PIN.",
     {"max": 40, "inputs": ["radio"], "presets": [], "bedtime": "20:00", "pin": ""}),
    ("record", "Radioopptak", "skjold", "Radio og podkast", "Ta opp en radiofavoritt eller strøm nå eller til fast tid, og spill av opptaket senere.",
     {"schedules": [], "max_mb": 2000, "smb_share": "", "smb_sub": "Radioopptak", "smb_user": "", "smb_password": "", "smb_domain": "",
      "smb_vers": "auto", "split": True, "fmt": "mp3", "min_len": 60, "keep_dupes": False, "keep_raw": False}),
    ("mqtt", "MQTT-bro", "skjold", "Verktøy", "Publiserer status og tar imot kommandoer over MQTT, med valgfri Home Assistant-oppdagelse.",
     {"host": "", "port": 1883, "user": "", "password": "", "tls": False, "prefix": "skjold", "discovery": True}),
    ("snapcast", "Snapcast", "skjold", "Verktøy", "Beta: synkron lyd til flere høyttalere med Snapcast. Krever pi/install_snapcast.sh.",
     {"role": "server", "server": ""}),
    ("roon", "Roon", "skjold", "Musikk", "Skjold blir et Roon-endepunkt (RoonBridge). Lyden går gjennom Skjold med EQ og volum.", {}),
    ("plexamp", "Plexamp", "skjold", "Musikk", "Plexamp headless på Skjold: velg den som spiller i Plexamp-appen. Krever Plex Pass.", {"name": ""}),
    ("autostandby", "Automatisk standby", "skjold", "Verktøy", "Går i standby når det ikke har kommet lyd på en stund, og våkner når noe begynner å spille.",
     {"minutes": 15, "pause_counts": True}),
    ("backup", "Backup", "skjold", "Verktøy", "Lagrer innstillinger, favoritter, EQ og plugins hver natt til NAS (Radioopptak-delingen) eller på Skjold.",
     {"nightly": True, "keep": 14, "passphrase": ""}),
    ("wrapped", "Skjold Wrapped", "skjold", "Verktøy", "Årsoppsummering av det du har hørt: minutter, topp-artister, låter og kanaler.", {}),
    ("roomeq", "Romkorreksjon", "skjold", "Verktøy", "Mål rommet med mikrofonen på telefonen og demp basstopper mellom 40 og 300 Hz.",
     {"filters": [], "tilt": 0.0, "measured": ""}),
    ("speakers", "Skjold Sertifisert", "skjold", "Verktøy", "EQ-profil for høyttalerne dine: mål dem selv med mikrofonen, eller hent en delt profil fra Skjold Cloud.",
     {"profile": {}, "profile_id": "", "target": "flat", "mic": "iphone", "calibration": "", "share": True}),
]
PLUGIN_BY_ID = {p[0]: p for p in PLUGIN_DEFS}
_plug_lock = threading.Lock()


def plug_cfg(pid):
    d = PLUGIN_BY_ID[pid][5]
    cur = ((state.get("settings") or {}).get("plugins") or {}).get(pid) or {}
    out = {"enabled": bool(cur.get("enabled", False))}
    for k, v in d.items():
        out[k] = cur.get(k, json.loads(json.dumps(v)))
    return out


def plug_on(pid):
    return plug_cfg(pid)["enabled"]


def _plug_save(pid, cfg):
    with _plug_lock:
        s = state.setdefault("settings", {})
        pl = s.setdefault("plugins", {})
        pl[pid] = cfg
    save_state()


def plug_status(pid, cfg):
    src = PLUGIN_BY_ID[pid][2]
    if src == "kommer":
        return "Kommer"
    if src == "lyrion":
        return "I Lyrion"
    if not cfg["enabled"]:
        return "Av"
    if pid == "listenbrainz" and not cfg.get("token"):
        return "Krever oppsett"
    if pid == "lastfm" and not (cfg.get("key") and cfg.get("secret") and cfg.get("session")):
        return "Krever oppsett"
    if pid == "webhook" and not str(cfg.get("url", "")).startswith(("http://", "https://")):
        return "Krever oppsett"
    if pid == "subwave" and not sw_stations(cfg):
        return "Krever oppsett"
    if pid == "mqtt":
        if not cfg.get("host"): return "Krever oppsett"
        if not mqtt_available(): return "Krever paho-mqtt"
        return "Tilkoblet" if _mqtt["ok"] else ("Feil: " + _mqtt["err"] if _mqtt["err"] else "Kobler til …")
    if pid == "record" and any(x["recording"] for x in rec_list()):
        return "Tar opp"
    if pid == "roon":
        st = _xmod.roon_status()
        return "Installerer …" if st["job"]["busy"] else ("Ikke installert" if not st["installed"] else ("Spiller" if _extras_roon["playing"] else ("Klar" if st["service"] == "active" else "Stoppet")))
    if pid == "plexamp":
        st = _xmod.plex_status()
        return "Installerer …" if st["job"]["busy"] else ("Ikke installert" if not st["installed"] else ("Krever innlogging" if not st["signed_in"] else ("Klar" if st["service"] == "active" else "Stoppet")))
    if pid == "autostandby" and autostandby_left():
        return "Standby om " + str(max(1, int(round(autostandby_left() / 60)))) + " min"
    if pid == "backup":
        return "Siste: " + time.strftime("%d.%m %H:%M", time.localtime(_backup["last"])) if _backup["last"] else "På"
    if pid == "roomeq" and not cfg.get("filters"):
        return "Krever måling"
    if pid == "snapcast":
        return "Beta"
    if pid == "presence" and _HX.get("presence"):
        return _HX["presence"].status()
    if pid == "alarm" and _HX.get("wakelight") and _HX["wakelight"].run:
        return "Vekkelys på"
    if pid == "sleep" and _sleep["until"]:
        return "Slår av om " + str(max(1, int(round((_sleep["until"] - time.time()) / 60)))) + " min"
    return "På"


def lyrion_plugins_url():
    h = lyr.host or "skjold.local"
    return f"http://{h}:{lyr.port or 9000}/settings/index.html"


def plugins_payload():
    out = []
    for pid, name, src, cat, desc, _d in PLUGIN_DEFS:
        cfg = plug_cfg(pid)
        if pid == "lastfm" and cfg.get("secret"):
            cfg = {**cfg, "secret": "••••••"}
        if pid == "listenbrainz" and cfg.get("token"):
            cfg = {**cfg, "token": "••••••" + str(cfg["token"])[-4:]}
        if pid == "alarm" and (cfg.get("light") or {}).get("ha_token"):
            cfg = {**cfg, "light": {**cfg["light"], "ha_token": "••••••"}}
        for sk in ("password", "pin", "smb_password", "passphrase"):
            if cfg.get(sk):
                cfg = {**cfg, sk: "••••••"}
        item = {"id": pid, "name": name, "src": src, "cat": cat, "desc": desc, "enabled": cfg["enabled"] and src == "skjold",
                "status": plug_status(pid, plug_cfg(pid)), "cfg": cfg}
        if src == "lyrion":
            item["url"] = lyrion_plugins_url()
        out.append(item)
    return {"plugins": out, "sleep": sleep_left(), "on": sum(1 for p in out if p["enabled"])}


# --- Sovetimer ---
_sleep = {"until": 0.0, "start_vol": None}


def sleep_left():
    return max(0, int(round(_sleep["until"] - time.time()))) if _sleep["until"] else 0


def sleep_fade_volume(start_vol, left):
    """Volum det siste minuttet: lineært fra startvolumet ned mot 0."""
    if left >= 60:
        return start_vol
    return max(0, int(round(start_vol * max(0.0, left) / 60.0)))


def sleep_start(minutes):
    if minutes <= 0:
        if _sleep["start_vol"] is not None:
            set_volume(_sleep["start_vol"])
        _sleep.update(until=0.0, start_vol=None); return
    _sleep.update(until=time.time() + minutes * 60, start_vol=None)


def _sleep_tick():
    if not _sleep["until"]:
        return
    left = _sleep["until"] - time.time()
    if left <= 60 and _sleep["start_vol"] is None:
        _sleep["start_vol"] = state["volume"]
    if left <= 0:
        v0 = _sleep["start_vol"]
        _sleep.update(until=0.0, start_vol=None)
        print("Sovetimer: slår av", flush=True)
        set_power(False)
        if v0 is not None:
            state["volume"] = v0; changed()   # neste gang den slås på: samme volum som før
        return
    if _sleep["start_vol"] is not None:
        v = sleep_fade_volume(_sleep["start_vol"], left)
        if v != state["volume"]:
            set_volume(v)


# --- Vekkerklokke og morgennyheter ---
def hhmm_ok(s):
    return isinstance(s, str) and re.fullmatch(r"([01]\d|2[0-3]):[0-5]\d", s) is not None


def alarm_due(alarm, tm, fired):
    """tm: time.struct_time (lokal). fired: sett med nøkler som allerede er utløst. Gir nøkkelen hvis alarmen skal gå nå."""
    if not alarm.get("on", True) or not hhmm_ok(alarm.get("time")):
        return None
    if alarm["time"] != "%02d:%02d" % (tm.tm_hour, tm.tm_min):
        return None
    days = alarm.get("days")
    if days and tm.tm_wday not in days:
        return None
    key = "%s|%04d-%02d-%02d|%s" % (alarm.get("id", ""), tm.tm_year, tm.tm_mon, tm.tm_mday, alarm["time"])
    return None if key in fired else key


_alarm_fired = set()


def _fade_in(target, minutes):
    steps = max(1, int(minutes * 60 / 5))
    for i in range(1, steps + 1):
        if not state["power"]:
            return
        set_volume(int(round(target * i / steps)))
        time.sleep(5)


def fire_alarm(a, label="Vekkerklokke"):
    vol = max(0, min(100, int(a.get("volume", 30))))
    fade = max(0, min(30, int(a.get("fade", 0) or 0)))
    print(f"{label}: {a.get('time')} – spiller", flush=True)
    if not state["power"]:
        set_power(True)
    set_volume(0 if fade else vol)
    try:
        n = int(a.get("preset") or 0)
        if a.get("url"):
            play_url(a["url"], a.get("title") or label)
        elif n and 1 <= n <= len(state["presets"]) and state["presets"][n - 1]:
            play_preset(n, announce=False)
        else:
            first = next((i + 1 for i, p in enumerate(state["presets"]) if p), 0)
            if first: play_preset(first, announce=False)
    except Exception as e:
        print(f"{label} feilet:", e, flush=True)
    if fade:
        threading.Thread(target=_fade_in, args=(vol, fade), daemon=True).start()


def _alarm_tick():
    tm = time.localtime()
    if globals().get("touch"):
        touch.ring.tick()          # slumring og alarmer ingen har slått av
    if plug_on("alarm"):
        for i, a in enumerate(plug_cfg("alarm").get("alarms") or []):
            k = alarm_due({**a, "id": f"a{i}"}, tm, _alarm_fired)
            if k:
                _alarm_fired.add(k); fire_alarm(a)
                if globals().get("touch"):
                    touch.ring.start(a)     # skjermene viser «God morgen» med Slumre og Slå av
    if plug_on("news"):
        c = plug_cfg("news")
        k = alarm_due({"time": c.get("time"), "days": c.get("days"), "id": "news"}, tm, _alarm_fired)
        if k:
            _alarm_fired.add(k)
            if _HX.get("store_event"): threading.Thread(target=_HX["store_event"], args=("before_news",), daemon=True).start()
            fire_alarm({"time": c.get("time"), "url": c.get("url") or NRK_P1, "title": "NRK P1", "volume": c.get("volume", 25), "fade": 1}, "Morgennyheter")
            mins = int(c.get("minutes") or 0)
            if mins > 0 and not _sleep["until"]:
                sleep_start(mins)
    if len(_alarm_fired) > 200:
        _alarm_fired.clear()


# --- Volumtak om natten ---
def in_window(hm, start, end):
    """hm/start/end som 'HH:MM'. Vinduet kan gå over midnatt (22:00–07:00)."""
    if not (hhmm_ok(start) and hhmm_ok(end)):
        return False
    if start == end:
        return False
    return start <= hm < end if start < end else (hm >= start or hm < end)


def nightcap_limit(now_hm=None):
    if not plug_on("nightcap"):
        return None
    c = plug_cfg("nightcap")
    hm = now_hm or time.strftime("%H:%M")
    return max(0, min(100, int(c.get("max", 25)))) if in_window(hm, c.get("start"), c.get("end")) else None


def _nightcap_tick():
    lim = nightcap_limit()
    if lim is not None and state["volume"] > lim:
        set_volume(lim)


# --- Sangtekster (lrclib.net) ---
_lyr_cache = {}


def parse_lrc(text):
    out = []
    for line in str(text or "").splitlines():
        m = re.match(r"^\s*((?:\[\d+:\d+(?:[.:]\d+)?\])+)(.*)$", line)
        if not m:
            continue
        words = m.group(2).strip()
        for t in re.findall(r"\[(\d+):(\d+(?:[.:]\d+)?)\]", m.group(1)):
            out.append({"t": round(int(t[0]) * 60 + float(t[1].replace(":", ".")), 2), "l": words})
    out.sort(key=lambda x: x["t"])
    return out


def lyrics_from_lrclib(data):
    if not isinstance(data, dict):
        return {"found": False, "plain": "", "synced": []}
    plain = data.get("plainLyrics") or ""
    synced = parse_lrc(data.get("syncedLyrics") or "")
    if not plain and synced:
        plain = "\n".join(x["l"] for x in synced)
    return {"found": bool(plain or synced), "plain": plain, "synced": synced, "instrumental": bool(data.get("instrumental"))}


def fetch_lyrics(artist, title, duration=0):
    key = (artist.lower(), title.lower())
    if key in _lyr_cache:
        return _lyr_cache[key]
    q = {"artist_name": artist, "track_name": title}
    if duration and duration > 0:
        q["duration"] = int(round(duration))
    url = "https://lrclib.net/api/get?" + urllib.parse.urlencode(q)
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "Skjold/2.0 (https://github.com/SebastianKristo/skjold)"})
        with urllib.request.urlopen(req, timeout=8) as r:
            res = lyrics_from_lrclib(json.loads(r.read()))
    except urllib.error.HTTPError as e:
        res = {"found": False, "plain": "", "synced": [], "error": None if e.code == 404 else f"HTTP {e.code}"}
    except Exception as e:
        return {"found": False, "plain": "", "synced": [], "error": str(e)}   # nettfeil: ikke cache
    _lyr_cache[key] = res
    if len(_lyr_cache) > 300:
        _lyr_cache.pop(next(iter(_lyr_cache)))
    return res


async def h_lyrics(_r):
    if not (plug_on("lyrics") or subwave_playing()):   # SUB/WAVE viser alltid tekst, som i SUB/WAVE sin egen spiller
        return web.json_response({"enabled": False, "found": False})
    s = read_status()
    title, artist = str(s.get("title") or ""), str(s.get("artist") or "")
    if not title or not artist:
        return web.json_response({"enabled": True, "found": False, "title": title, "artist": artist})
    res = await asyncio.get_running_loop().run_in_executor(None, fetch_lyrics, artist, title, float(s.get("duration") or 0))
    return web.json_response({"enabled": True, "title": title, "artist": artist, "position": s.get("position", 0), **res})


# --- Låtvakt: historikk, scrobbling og webhooks ---
HISTORY_FILE = os.path.join(os.path.dirname(STATE_FILE), "history.json")
_hist = {"items": None}
_watch = {"key": "", "playing": None, "input": None, "start": 0.0, "listened": 0.0, "last": 0.0, "scrobbled": False, "logged": False, "track": {}}


def _hist_load():
    if _hist["items"] is None:
        try:
            with open(HISTORY_FILE) as fh:
                _hist["items"] = json.load(fh)[-500:]
        except Exception:
            _hist["items"] = []
    return _hist["items"]


def history_add(entry):
    items = _hist_load()
    items.append(entry)
    del items[:-500]
    try:
        with open(HISTORY_FILE + ".tmp", "w") as fh:
            json.dump(items, fh)
        os.replace(HISTORY_FILE + ".tmp", HISTORY_FILE)
    except Exception:
        pass


# --- Nylig spilt: alltid på (uavhengig av Lyttehistorikk-tillegget), de siste 30 ulike, med det som trengs for å spille
# dem igjen. Vises på Hjem i web-UI og appen (GET /api/recent, POST /api/recent/play {key}).
RECENT_FILE = os.path.join(os.path.dirname(STATE_FILE), "recent.json")
_recent = {"items": None}


def _recent_load():
    if _recent["items"] is None:
        try:
            with open(RECENT_FILE) as fh:
                _recent["items"] = [x for x in json.load(fh) if isinstance(x, dict) and x.get("key")][:30]
        except Exception:
            _recent["items"] = []
    return _recent["items"]


def recent_entry(s, lp, now):
    """Status + siste strøm Skjold startet → oppføring i Nylig spilt (eller None). Ren funksjon (testes)."""
    inp = s.get("input")
    title, artist = str(s.get("title") or ""), str(s.get("artist") or "")
    rn = s.get("radio_now") or {}
    if inp == "radio":
        url = str(rn.get("url") or lp.get("url") or "")
        egen = bool(lp.get("url")) and lp.get("url") == (rn.get("url") or lp.get("url"))
        if egen and lp.get("source"):          # låt fra Navidrome / YouTube Music m.fl., startet av Skjold
            t = str(lp.get("track") or title or lp.get("title") or "")
            if not t:
                return None
            a = str(lp.get("artist") or artist)
            return {"key": "lib:" + t.lower() + "|" + a.lower(), "t": int(now), "title": t, "sub": a, "kind": str(lp["source"]),
                    "input": "radio", "station": False, "image": str(lp.get("art") or ""),
                    "replay": {"url": lp["url"], "title": str(lp.get("title") or t), "image": str(lp.get("art") or ""),
                               "genre": str(lp["source"]), "meta": {k: lp.get(k) for k in ("track", "artist", "album", "duration", "source") if lp.get(k)}}}
        name = str(rn.get("name") or s.get("station") or "")
        if not name:
            return None
        img = str(rn.get("logo") or rn.get("image") or (lp.get("art") if egen else "") or "")
        return {"key": "radio:" + name.lower(), "t": int(now), "title": name, "sub": "Radio", "kind": "Radio", "input": "radio", "station": True,
                "image": img if img.startswith(("http://", "https://")) else "", "replay": {"url": url, "title": name, "image": img} if url else {"input": "radio"}}
    if not title or inp not in INPUTS:
        return None
    return {"key": f"{inp}:{title.lower()}|{artist.lower()}", "t": int(now), "title": title, "sub": artist, "kind": str(s.get("source_label") or {"airplay": "AirPlay", "bt": "Bluetooth", "spotify": "Spotify", "usb": "USB", "aux": "AUX", "aux2": "AUX 2",
                                                                   "plex": "Plex", "roon": "Roon"}.get(inp, inp)),
            "input": inp, "station": False, "image": "", "replay": {"input": inp}}


def recent_add(e):
    if not e:
        return
    items = [x for x in _recent_load() if x.get("key") != e["key"]]
    items.insert(0, e)
    _recent["items"] = items[:30]
    try:
        with open(RECENT_FILE + ".tmp", "w") as fh:
            json.dump(_recent["items"], fh)
        os.replace(RECENT_FILE + ".tmp", RECENT_FILE)
    except Exception:
        pass


async def h_recent(r):
    if r.method == "POST":
        b = await _obj(r)
        e = next((x for x in _recent_load() if x.get("key") == b.get("key")), None)
        if not e:
            return web.json_response({"error": "finnes ikke i Nylig spilt"}, status=404)
        rp = e.get("replay") or {}
        try:
            if rp.get("url"):
                await asyncio.to_thread(play_url, rp["url"], rp.get("title", ""), rp.get("image", ""), rp.get("genre", ""), rp.get("meta") or None)
            elif rp.get("input") in INPUTS:
                await asyncio.to_thread(set_input, rp["input"])
        except Exception as ex:
            return web.json_response({"error": str(ex)}, status=409)
        return j()
    return web.json_response({"items": [{k: v for k, v in x.items() if k != "replay"} | {"replay": bool(x.get("replay"))} for x in _recent_load()]})


async def h_history(_r):
    return web.json_response({"enabled": plug_on("history"), "items": list(reversed(_hist_load()))[:500]})


def scrobble_due(listened, duration):
    """ListenBrainz/Last.fm-regelen: halve låten eller 4 minutter, og låten må være over 30 s (ukjent lengde: 4 min)."""
    if duration and duration > 0:
        return duration > 30 and listened >= min(duration / 2.0, 240)
    return listened >= 240


def lastfm_sig(params, secret):
    s = "".join(k + str(params[k]) for k in sorted(params) if k not in ("format", "callback")) + secret
    return hashlib.md5(s.encode("utf-8")).hexdigest()


def _post_json(url, body, headers=None, timeout=8):
    req = urllib.request.Request(url, data=json.dumps(body).encode(), headers={"Content-Type": "application/json", "User-Agent": "Skjold/2.0", **(headers or {})})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.status


def _lb_submit(kind, tr, ts=None):
    tok = plug_cfg("listenbrainz").get("token")
    if not tok:
        return
    meta = {"artist_name": tr["artist"], "track_name": tr["title"], "additional_info": {"media_player": "Skjold", "submission_client": "Skjold"}}
    if tr.get("album"): meta["release_name"] = tr["album"]
    pl = {"track_metadata": meta}
    if ts: pl["listened_at"] = int(ts)
    try:
        _post_json("https://api.listenbrainz.org/1/submit-listens", {"listen_type": kind, "payload": [pl]}, {"Authorization": "Token " + tok})
    except Exception as e:
        print("ListenBrainz:", e, flush=True)


def _lastfm_call(method, tr, ts=None):
    c = plug_cfg("lastfm")
    if not (c.get("key") and c.get("secret") and c.get("session")):
        return
    p = {"method": method, "api_key": c["key"], "sk": c["session"], "artist": tr["artist"], "track": tr["title"]}
    if tr.get("album"): p["album"] = tr["album"]
    if ts: p["timestamp"] = str(int(ts))
    p["api_sig"] = lastfm_sig(p, c["secret"]); p["format"] = "json"
    try:
        req = urllib.request.Request("https://ws.audioscrobbler.com/2.0/", data=urllib.parse.urlencode(p).encode(), headers={"User-Agent": "Skjold/2.0"})
        urllib.request.urlopen(req, timeout=8).read()
    except Exception as e:
        print("Last.fm:", e, flush=True)


def _webhook(event, data):
    c = plug_cfg("webhook")
    u = str(c.get("url") or "")
    if not c["enabled"] or not u.startswith(("http://", "https://")):
        return
    try:
        _post_json(u, {"event": event, "device": NAME, "id": device_id(), "t": int(time.time()), **data}, timeout=5)
    except Exception as e:
        print("Webhook:", e, flush=True)


def _bg(f, *a):
    threading.Thread(target=f, args=a, daemon=True).start()


def _watch_tick():
    s = read_status()
    now = time.time()
    playing = bool(s.get("playing")) and bool(state["power"])
    title, artist = str(s.get("title") or ""), str(s.get("artist") or "")
    rn0 = s.get("radio_now") or {}
    # Radio uten låtinfo: logg kanalen (ellers ble ingenting lagret i lyttehistorikken for radio)
    hist_title = title or (rn0.get("name") or "")
    key = f"{s.get('input')}|{artist}|{hist_title}" if hist_title else ""
    w = _watch
    if w["last"] and w["playing"]:
        w["listened"] += min(5.0, now - w["last"])
    w["last"] = now
    if w["input"] is not None and s.get("input") != w["input"]:
        _bg(_webhook, "source", {"input": s.get("input")})
    w["input"] = s.get("input")
    if key != w["key"]:
        w.update(key=key, start=now, listened=0.0, scrobbled=False, logged=False, recent=False,
                 track={"title": title, "artist": artist, "album": str(s.get("album") or ""), "duration": float(s.get("duration") or 0), "input": s.get("input")})
        if key and playing:
            if wrapped_on():
                _wrapped.track(now, artist, title, (s.get("radio_now") or {}).get("name") or "")
            if artist and plug_on("listenbrainz"): _bg(_lb_submit, "playing_now", dict(w["track"]))
            if artist and plug_on("lastfm"): _bg(_lastfm_call, "track.updateNowPlaying", dict(w["track"]))
            _bg(_webhook, "track", {"title": title, "artist": artist, "album": w["track"]["album"], "input": s.get("input")})
    if key and playing and not w.get("recent"):
        w["recent"] = True
        try:
            recent_add(recent_entry(s, dict(last_play), now))
        except Exception as e:
            print("Nylig spilt:", e, flush=True)
    # Lyttehistorikk: logg når låten faktisk spilles – også hvis den startet på pause/før avspilling kom i gang
    # (før ble den bare logget hvis «spiller» var sant akkurat i tikket låten byttet, og ofte aldri).
    if key and playing and not w.get("logged") and plug_on("history"):
        w["logged"] = True
        rn = rn0
        history_add({"t": int(now), "title": hist_title, "artist": artist, "album": w["track"].get("album", ""), "input": s.get("input"),
                     "source": s.get("source_label") or s.get("input"), "station": rn.get("name") or "",
                     "cover": s.get("cover_url") or (rn.get("logo") if rn.get("logo") else rn.get("image")) or "",
                     "rom": NAME, "url": rn.get("url") or (last_play.get("url") if s.get("input") == "radio" else "") or ""})
    if w["playing"] is not None and playing != w["playing"]:
        _bg(_webhook, "play" if playing else "pause", {"title": title, "artist": artist, "input": s.get("input")})
    w["playing"] = playing
    tr = w["track"]
    if key and artist and not w["scrobbled"] and scrobble_due(w["listened"], tr.get("duration", 0)):
        w["scrobbled"] = True
        if plug_on("listenbrainz"): _bg(_lb_submit, "single", dict(tr), w["start"])
        if plug_on("lastfm"): _bg(_lastfm_call, "track.scrobble", dict(tr), w["start"])


# --- Barnerom-modus ---
def kids_rules():
    if not plug_on("kids"):
        return None
    if "security" in globals() and security.active:   # sikkerhetsmodus: full styrke selv på barnerommet
        return None
    c = plug_cfg("kids")
    return {"max": max(0, min(100, int(c.get("max", 40)))), "inputs": [str(x) for x in c.get("inputs") or []],
            "presets": [int(x) for x in c.get("presets") or []], "bedtime": c.get("bedtime") or ""}


def kids_allowed_preset(n, rules):
    return not rules["presets"] or n in rules["presets"]


_kids_fired = set()


def _kids_tick():
    r = kids_rules()
    if not r:
        return
    if state["volume"] > r["max"]:
        set_volume(r["max"])
    if not state["power"]:
        return
    if r["inputs"] and state["input"] not in r["inputs"]:
        print("Barnerom: kilden", state["input"], "er låst", flush=True)
        set_input(r["inputs"][0], announce=False)
    if state["input"] == "radio" and r["presets"] and state["preset"] and not kids_allowed_preset(state["preset"], r):
        try: play_preset(r["presets"][0], announce=False)
        except Exception as e: print("Barnerom:", e, flush=True)
    if hhmm_ok(r["bedtime"]):
        k = alarm_due({"time": r["bedtime"], "id": "kids"}, time.localtime(), _kids_fired)
        if k:
            _kids_fired.add(k); print("Barnerom: leggetid", flush=True); sleep_start(1)


# --- Radioopptak (ffmpeg) ---
REC_DIR = os.environ.get("KI_AMP_REC_DIR", "/var/lib/skjold/opptak")
_rec = {"procs": {}, "fired": set()}


def _safe_name(s):
    return re.sub(r"[^A-Za-z0-9æøåÆØÅ_-]+", "-", str(s or "opptak")).strip("-")[:40] or "opptak"


def rec_source(spec):
    """{'preset': n} eller {'url': …} → (url, navn)."""
    if spec.get("url"):
        return str(spec["url"]), str(spec.get("title") or spec.get("program") or "strøm")
    if spec.get("nrk") in _progmod.NRK_CHANNELS:
        nm, u = _progmod.NRK_CHANNELS[spec["nrk"]]
        return u, nm
    n = int(spec.get("preset") or 0)
    p = state["presets"][n - 1] if 1 <= n <= len(state["presets"]) else None
    if not p:
        raise ValueError("velg en radiofavoritt eller en URL")
    return p["url"], p.get("title") or f"kanal {n}"


import skjold_rec as _recmod   # noqa: E402  (SMB, ICY-opptak og deling i låter)
import skjold_programs as _progmod   # noqa: E402  (planlagte programopptak som podkast + endringslogg)

PROG = _progmod.Programs(os.path.join(REC_DIR, "programmer"))

REC_SONGS = os.path.join(REC_DIR, "songs.json")
_rec_smb = {"ok": False, "msg": "", "sig": None, "lock": threading.Lock()}


def rec_smb_ensure(force=False):
    """Monter SMB-delingen fra Radioopptak-innstillingene (ved oppstart, før opptak og når innstillingene endres)."""
    c = plug_cfg("record")
    sig = json.dumps([c.get(k) for k in ("smb_share", "smb_user", "smb_password", "smb_domain", "smb_vers")])
    with _rec_smb["lock"]:
        if not c.get("smb_share"):
            if _recmod.smb_mounted():
                _recmod.smb_umount()
            _rec_smb.update(ok=False, msg="", sig=sig)
            return False
        if not force and sig == _rec_smb["sig"] and _rec_smb["ok"] and _recmod.smb_mounted():
            return True
        try:
            ok, msg = _recmod.smb_mount(c)
        except Exception as e:
            ok, msg = False, str(e)
        _rec_smb.update(ok=ok, msg=msg, sig=sig)
        print("Radioopptak SMB:", msg, flush=True)
        return ok


def rec_song_dir():
    """Mappen låtene lagres i: SMB-delingen (+ undermappe) når den er montert, ellers lokalt."""
    c = plug_cfg("record")
    if c.get("smb_share") and rec_smb_ensure():
        d = os.path.join(_recmod.SMB_MNT, _recmod.safe_name(c.get("smb_sub") or "", 80)) if c.get("smb_sub") else _recmod.SMB_MNT
        return d, "smb"
    return os.path.join(REC_DIR, "Låter"), "lokalt"


def _songs_load():
    try:
        with open(REC_SONGS) as fh:
            return json.load(fh)
    except Exception:
        return []


def _songs_add(items):
    cur = (items + _songs_load())[:500]
    os.makedirs(REC_DIR, exist_ok=True)
    with open(REC_SONGS + ".tmp", "w") as fh:
        json.dump(cur, fh, ensure_ascii=False)
    os.replace(REC_SONGS + ".tmp", REC_SONGS)


def rec_title_now(url):
    """Låt/artist for strømmer uten ICY: Lyrion-info hvis den spiller samme URL, ellers ICY-avlesning."""
    i = lyr.info or {}
    if i.get("url") == url and i.get("song"):
        return f"{i.get('artist')} - {i['song']}" if i.get("artist") else i["song"]
    return icy.title(url)


def rec_start(spec):
    if not shutil.which("ffmpeg"):
        raise RuntimeError("ffmpeg mangler (kjør pi/update.sh)")
    url, name = rec_source(spec)
    mins = max(1, min(240, int(spec.get("minutes") or 60)))
    os.makedirs(REC_DIR, exist_ok=True)
    fn = f"{_safe_name(name)}-{time.strftime('%Y%m%d-%H%M')}.mp3"
    path = os.path.join(REC_DIR, fn)
    n = int(spec.get("preset") or 0)
    p = state["presets"][n - 1] if 1 <= n <= len(state["presets"]) else None
    r = _recmod.IcyRecorder(url, path, mins * 60, get_title=lambda: rec_title_now(url))
    _rec["procs"][fn] = {"rec": r, "end": time.time() + mins * 60, "channel": name, "url": url, "t0": time.time(),
                         "icon": (p or {}).get("icon") or (p or {}).get("image") or "",
                         "program": str(spec.get("program") or "").strip(), "keep": int(spec.get("keep") or 8), "mins": mins}
    print("Radioopptak:", fn, f"({mins} min)", flush=True)
    if plug_cfg("record").get("smb_share"):
        threading.Thread(target=rec_smb_ensure, daemon=True).start()
    rec_prune()
    return fn


def _rec_cover(icon, dest):
    if not icon or not str(icon).startswith("http"):
        return ""
    try:
        with urllib.request.urlopen(urllib.request.Request(icon, headers={"User-Agent": "Skjold/1.0"}), timeout=8) as r:
            data = r.read(2_000_000)
        with open(dest, "wb") as fh:
            fh.write(data)
        return dest
    except Exception:
        return ""


def rec_split(fn, job):
    """Etter opptak: finn låtbytter (metadata + lydmønster), lagre hver låt som egen fil med tagger på SMB/lokalt."""
    c = plug_cfg("record")
    path = os.path.join(REC_DIR, fn)
    events = list(job["rec"].events)
    _recmod.save_events(path, {"channel": job["channel"], "url": job["url"], "t0": job["t0"], "events": events})
    if not c.get("split", True) or not events or not os.path.isfile(path):
        return
    res = []
    try:
        pcm = _recmod.decode_mono(path)
        f = _recmod.features(pcm)
        total = len(pcm) / _recmod.SR
        # metadata kom på byte-posisjon i strømmen; skaler til faktisk varighet hvis bitraten var omtrentlig
        songs, delay = _recmod.plan_songs(f, events, total, float(c.get("min_len", 60)))
        print(f"Radioopptak: {fn}: {len(songs)} låter (metadata-forsinkelse {delay:.1f} s)", flush=True)
        base, where = rec_song_dir()
        cover = _rec_cover(job.get("icon"), os.path.join(REC_DIR, fn + ".cover.jpg"))
        for sg in songs:
            rel = _recmod.song_relpath(sg["artist"], sg["title"], c.get("fmt", "mp3"))
            dest = os.path.join(base, rel)
            item = {"artist": sg["artist"], "title": sg["title"], "dur": round(sg["end"] - sg["start"]), "t": int(job["t0"] + sg["start"]),
                    "channel": job["channel"], "file": rel, "where": where, "status": "ok"}
            if os.path.exists(dest) and not c.get("keep_dupes"):
                item["status"] = "duplikat"
            else:
                if os.path.exists(dest):
                    dest = dest.rsplit(".", 1)[0] + time.strftime(" (%Y%m%d-%H%M)") + "." + dest.rsplit(".", 1)[1]
                try:
                    _recmod.export_song(path, sg, dest, c.get("fmt", "mp3"), job["channel"], job["t0"], cover)
                except Exception as e:
                    item.update(status="feil", error=str(e)[:200])
            res.append(item)
        if cover:
            try: os.remove(cover)
            except OSError: pass
    except Exception as e:
        print("Radioopptak: deling feilet:", e, flush=True)
        res.append({"artist": "", "title": fn, "status": "feil", "error": str(e)[:200], "t": int(time.time()), "channel": job["channel"]})
    if res:
        _songs_add(res)
    if not c.get("keep_raw") and any(x["status"] == "ok" for x in res):
        try: os.remove(path)
        except OSError: pass


def rec_list():
    try:
        files = [f for f in os.listdir(REC_DIR) if f.endswith(".mp3")]
    except OSError:
        files = []
    out = []
    for f in sorted(files, reverse=True):
        st = os.stat(os.path.join(REC_DIR, f))
        pr = _rec["procs"].get(f)
        out.append({"name": f, "size": st.st_size, "t": int(st.st_mtime), "recording": bool(pr and pr["rec"].alive()),
                    "songs": len(pr["rec"].events) if pr else None})
    return out


def rec_prune():
    lim = max(100, int(plug_cfg("record").get("max_mb", 2000))) * 1024 * 1024
    items = sorted(rec_list(), key=lambda x: x["t"])
    total = sum(x["size"] for x in items)
    for x in items:
        if total <= lim:
            break
        if not x["recording"]:
            try: os.remove(os.path.join(REC_DIR, x["name"])); total -= x["size"]
            except OSError: pass


def rec_delete(name):
    if "/" in name or not name.endswith(".mp3"):
        raise ValueError("ugyldig filnavn")
    pr = _rec["procs"].pop(name, None)
    if pr and pr["rec"].alive():
        pr["rec"].terminate()
        return
    os.remove(os.path.join(REC_DIR, name))


def _rec_tick():
    for fn, job in list(_rec["procs"].items()):
        if not job["rec"].alive():
            _rec["procs"].pop(fn, None)
            threading.Thread(target=rec_program_done if job.get("program") else rec_split, args=(fn, job), daemon=True).start()
    if not plug_on("record"):
        return
    tm = time.localtime()
    for i, sc in enumerate(plug_cfg("record").get("schedules") or []):
        k = alarm_due({**sc, "id": f"r{i}"}, tm, _rec["fired"])
        if k:
            _rec["fired"].add(k)
            try: rec_start(sc)
            except Exception as e: print("Radioopptak:", e, flush=True)


def rec_program_done(fn, job):
    """Programopptak: lagres som episode (lokalt for podkast-feeden + kopi på SMB i «Programmer/<navn>/»), behold N siste."""
    path = os.path.join(REC_DIR, fn)
    if not os.path.isfile(path) or os.path.getsize(path) < 10_000:
        return
    extra = []
    c = plug_cfg("record")
    if c.get("smb_share"):
        base, where = rec_song_dir()
        if where == "smb":
            extra.append(os.path.join(base, "Programmer"))
    try:
        ep = PROG.add(path, job["program"], job["t0"], time.time() - job["t0"], job.get("channel", ""), job.get("icon", ""),
                      job.get("keep", 8), extra)
        print("Programopptak:", job["program"], ep["file"], flush=True)
    except Exception as e:
        print("Programopptak feilet:", e, flush=True)


def rec_feed_url():
    return f"http://{_local_ip()}:{PORT}/api/recordings/feed.xml"


def rec_payload():
    c = plug_cfg("record")
    return {"items": rec_list(), "dir": REC_DIR, "songs": _songs_load()[:200],
            "programs": PROG.listing(), "feed": rec_feed_url(),
            "smb": {"set": bool(c.get("smb_share")), "ok": _rec_smb["ok"] and _recmod.smb_mounted(), "msg": _rec_smb["msg"],
                    "share": _recmod.smb_norm_share(c.get("smb_share", ""))}}


async def h_recordings(_r):
    return web.json_response(rec_payload())


async def h_recording_file(r):
    name = r.match_info["name"]
    if "/" in name or not name.endswith(".mp3"):
        return web.json_response({"error": "ugyldig"}, status=400)
    path = os.path.join(REC_DIR, name)
    if not os.path.isfile(path):
        return web.json_response({"error": "finnes ikke"}, status=404)
    return web.FileResponse(path, headers={"Content-Type": "audio/mpeg"})


async def h_recordings_post(r):
    try:
        b = await r.json()
    except Exception:
        b = {}
    loop = asyncio.get_running_loop()
    try:
        if b.get("delete"):
            await loop.run_in_executor(None, rec_delete, str(b["delete"]))
        elif b.get("play"):
            name = str(b["play"])
            if "/" in name: raise ValueError("ugyldig filnavn")
            url = f"http://{_local_ip()}:{PORT}/api/recordings/file/{urllib.parse.quote(name)}"
            await loop.run_in_executor(None, lambda: play_url(url, name.rsplit(".", 1)[0]))
        elif b.get("start"):
            await loop.run_in_executor(None, rec_start, b["start"])
        elif b.get("smb_test"):
            await loop.run_in_executor(None, lambda: rec_smb_ensure(force=True))
            if not _rec_smb["ok"]:
                return web.json_response({**rec_payload(), "error": _rec_smb["msg"] or "kunne ikke koble til"}, status=400)
        elif b.get("smb_shares") is not None:
            c = plug_cfg("record")
            q = b["smb_shares"] if isinstance(b["smb_shares"], dict) else {}
            pw = q.get("password") if q.get("password") and not str(q.get("password")).startswith("••••••") else c.get("smb_password", "")
            shares = await loop.run_in_executor(None, lambda: _recmod.smb_list_shares(q.get("server") or c.get("smb_share", ""), q.get("user", c.get("smb_user", "")), pw, q.get("domain", c.get("smb_domain", ""))))
            return web.json_response({"shares": shares})
        elif b.get("delete_episode"):
            x = b["delete_episode"]
            await loop.run_in_executor(None, PROG.remove_episode, str(x.get("prog", "")), str(x.get("file", "")))
        elif b.get("play_episode"):
            x = b["play_episode"]
            if not PROG.path(str(x.get("prog", "")), str(x.get("file", ""))): raise ValueError("finnes ikke")
            url = f"http://{_local_ip()}:{PORT}/api/recordings/prog/{urllib.parse.quote(x['prog'])}/{urllib.parse.quote(x['file'])}"
            await loop.run_in_executor(None, lambda: play_url(url, str(x.get("title") or x["file"])))
        elif b.get("clear_songs"):
            try: os.remove(REC_SONGS)
            except OSError: pass
    except Exception as e:
        return web.json_response({"error": str(e)}, status=400)
    return web.json_response(rec_payload())


async def h_rec_feed(r):
    """GET /api/recordings/feed.xml[?p=<program>] → podkast-RSS for programopptakene."""
    base = f"http://{r.host}" if r.host else f"http://{_local_ip()}:{PORT}"
    xml = _progmod.build_feed(PROG.listing(), base, r.query.get("p") or None)
    return web.Response(text=xml, content_type="application/rss+xml", charset="utf-8")


async def h_rec_prog_file(r):
    p = PROG.path(r.match_info["prog"], r.match_info["name"])
    if not p:
        return web.json_response({"error": "finnes ikke"}, status=404)
    return web.FileResponse(p, headers={"Content-Type": "audio/mpeg"})


async def h_rec_guide(r):
    """GET /api/recordings/guide?ch=p1&date=YYYY-MM-DD → sendinger fra NRKs programguide."""
    ch = r.query.get("ch", "p1")
    if ch not in _progmod.NRK_CHANNELS:
        return web.json_response({"error": "ukjent kanal"}, status=400)
    try:
        shows = await asyncio.get_running_loop().run_in_executor(None, _progmod.nrk_guide, ch, r.query.get("date") or None)
    except Exception as e:
        return web.json_response({"error": f"fikk ikke programguiden: {e}", "shows": [],
                                  "channels": {k: v[0] for k, v in _progmod.NRK_CHANNELS.items()}}, status=502)
    return web.json_response({"channel": ch, "shows": shows, "channels": {k: v[0] for k, v in _progmod.NRK_CHANNELS.items()}})


# --- Endringslogg («Hva er nytt») ---
CHANGELOG = _progmod.Changelog("/var/lib/skjold/changelog.json")


async def h_changelog(r):
    """GET /api/changelog → {current, notes{tag,name,body,date,url}, history[], offline}"""
    cur = r.query.get("tag") or _read_text("/usr/local/share/ki-amp/release") or ""
    d = await asyncio.get_running_loop().run_in_executor(None, CHANGELOG.payload, cur, _beta())
    return web.json_response(d)


# --- MQTT-bro (paho-mqtt) ---
_mqtt_events = []   # power-hendelser som venter på å bli sendt (single_press/double_press/long_press)
_mqtt = {"client": None, "ok": False, "err": "", "last": "", "cfg": None}


def mqtt_available():
    try:
        import paho.mqtt.client  # noqa: F401
        return True
    except Exception:
        return False


def mqtt_base():
    return f"{(plug_cfg('mqtt').get('prefix') or 'skjold').strip('/')}/{device_id()}"


def mqtt_state_json():
    s = read_status()
    out = {k: s.get(k) for k in ("power", "input", "volume", "mute", "playing", "title", "artist", "album", "preset", "station", "sleep", "headphones")}
    out["night"] = bool(state.get("night"))
    out["presence"] = plug_on("presence")
    return json.dumps(out, ensure_ascii=False)


def mqtt_command(topic_tail, payload):
    """skjold/<id>/set med JSON {volume|input|power|preset|transport|mute}, eller …/set/<felt> med ren verdi."""
    try:
        data = json.loads(payload) if payload.strip().startswith("{") else {topic_tail or "": payload.strip()}
    except Exception:
        return
    for k, v in data.items():
        try:
            if k == "volume": set_volume(int(float(v)))
            elif k == "input": set_input(str(v), announce=False)
            elif k == "power": set_power(str(v).lower() in ("1", "true", "on", "på"))
            elif k == "mute": set_mute(str(v).lower() in ("1", "true", "on"))
            elif k == "preset": play_preset(int(v), announce=False)
            elif k == "transport": transport(str(v))
            elif k == "presence" and _HX.get("presence"): _HX["presence"].set_enabled(str(v).lower() in ("1", "true", "on", "på"))
            elif k == "night": night_set(str(v).strip().lower() in ("1", "true", "on", "på"), "Home Assistant")
            elif k == "night_trigger": power_event("double_press", src="Home Assistant"); night_toggle("Home Assistant")
            elif k == "alarm": (touch.ring.snooze if str(v).strip().lower() in ("snooze", "slumre") else touch.ring.stop)()
            elif k == "screen": touch.command("wake" if str(v).strip().lower() in ("1", "true", "on", "på", "wake") else "standby")
        except Exception as e:
            print("MQTT-kommando:", k, e, flush=True)


def _mqtt_discovery(cl, base):
    dev = {"identifiers": [device_id()], "name": NAME, "manufacturer": "Skjold", "model": PRODUCT}
    pre = "homeassistant"
    hid = device_id().replace("-", "_")
    ents = [
        ("number", "volume", {"name": "Volum", "command_topic": base + "/set/volume", "state_topic": base + "/state", "value_template": "{{ value_json.volume }}", "min": 0, "max": 100}),
        ("switch", "power", {"name": "Strøm", "command_topic": base + "/set/power", "state_topic": base + "/state", "value_template": "{{ 'ON' if value_json.power else 'OFF' }}", "payload_on": "on", "payload_off": "off", "state_on": "ON", "state_off": "OFF"}),
        ("select", "input", {"name": "Kilde", "command_topic": base + "/set/input", "state_topic": base + "/state", "value_template": "{{ value_json.input }}", "options": list(INPUTS)}),
        ("switch", "presence", {"name": "Tilstede-modus", "command_topic": base + "/set/presence", "state_topic": base + "/state", "value_template": "{{ 'ON' if value_json.presence else 'OFF' }}", "payload_on": "on", "payload_off": "off", "state_on": "ON", "state_off": "OFF"}),
        ("sensor", "title", {"name": "Spiller nå", "state_topic": base + "/state", "value_template": "{{ value_json.title }}"}),
    ]
    for comp, key, cfg in ents:
        cfg.update(unique_id=f"{hid}_{key}", device=dev, availability_topic=base + "/online")
        cl.publish(f"{pre}/{comp}/{hid}/{key}/config", json.dumps(cfg, ensure_ascii=False), retain=True)
    import skjold_s1f as _s1
    for topic, cfg in _s1.mqtt_night_discovery(base, hid, dev):   # nattmodus: utløser, event, knapp og bryter
        cl.publish(topic, json.dumps(cfg, ensure_ascii=False), retain=True)
    if os.environ.get("KI_AMP_PRODUCT", "").strip() == "touch":   # Skjold Touch: vekkeklokke og skjerm som entiteter
        import skjold_touch as _tm
        for topic, cfg in _tm.mqtt_discovery(base, hid, dev):
            cl.publish(topic, json.dumps(cfg, ensure_ascii=False), retain=True)


def _mqtt_tick():
    c = plug_cfg("mqtt")
    want = c["enabled"] and c.get("host")
    sig = json.dumps([c.get(k) for k in ("host", "port", "user", "password", "tls", "prefix", "discovery")]) if want else ""
    if _mqtt["cfg"] != sig:
        if _mqtt["client"]:
            try: _mqtt["client"].loop_stop(); _mqtt["client"].disconnect()
            except Exception: pass
        _mqtt.update(client=None, ok=False, cfg=sig, last="", err="")
        if not want:
            return
        if not mqtt_available():
            _mqtt["err"] = "krever paho-mqtt (kjør pi/update.sh)"; return
        import paho.mqtt.client as mqtt
        base = mqtt_base()
        try:
            try: cl = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2, client_id="skjold-" + socket.gethostname())
            except Exception: cl = mqtt.Client(client_id="skjold-" + socket.gethostname())
            if c.get("user"): cl.username_pw_set(c["user"], c.get("password") or None)
            if c.get("tls"): cl.tls_set()
            cl.will_set(base + "/online", "offline", retain=True)

            def on_connect(client, *_a):
                _mqtt.update(ok=True, err="")
                client.publish(base + "/online", "online", retain=True)
                client.subscribe(base + "/set"); client.subscribe(base + "/set/#"); client.subscribe(base + "/night/steps")
                client.publish(base + "/night", "ON" if state.get("night") else "OFF", retain=True)
                if plug_cfg("mqtt").get("discovery"): _mqtt_discovery(client, base)

            def on_message(_c, _u, msg):
                if msg.topic == base + "/night/steps":   # automasjonens steg, live fra HA
                    night_steps(msg.payload.decode("utf-8", "replace")); return
                tail = msg.topic[len(base) + 5:] if msg.topic.startswith(base + "/set/") else ""
                mqtt_command(tail, msg.payload.decode("utf-8", "replace"))

            cl.on_connect = on_connect; cl.on_message = on_message
            cl.on_disconnect = lambda *_a: _mqtt.update(ok=False)
            cl.connect_async(c["host"], int(c.get("port") or (8883 if c.get("tls") else 1883)), 60)
            cl.loop_start()
            _mqtt["client"] = cl
        except Exception as e:
            _mqtt["err"] = str(e); return
    cl = _mqtt["client"]
    if cl and _mqtt["ok"]:
        j = mqtt_state_json()
        if j != _mqtt["last"]:
            cl.publish(mqtt_base() + "/state", j, retain=True); _mqtt["last"] = j
        nv = "ON" if state.get("night") else "OFF"
        if _mqtt.get("night") != nv:
            cl.publish(mqtt_base() + "/night", nv, retain=True); _mqtt["night"] = nv
        if globals().get("touch"):
            av = "ON" if touch.ring.on else "OFF"
            if _mqtt.get("alarm") != av:
                cl.publish(mqtt_base() + "/alarm", av, retain=True); _mqtt["alarm"] = av
        while _mqtt_events:
            ev = _mqtt_events.pop(0)
            cl.publish(mqtt_base() + "/event/power", ev)


# --- Snapcast (beta): JSON-RPC mot snapserver på port 1705 ---
def snap_rpc(method, params=None, host=None, timeout=4):
    h = host or plug_cfg("snapcast").get("server") or "127.0.0.1"
    with socket.create_connection((h, 1705), timeout=timeout) as s:
        s.sendall((json.dumps({"id": 1, "jsonrpc": "2.0", "method": method, "params": params or {}}) + "\r\n").encode())
        buf = b""
        while b"\n" not in buf:
            chunk = s.recv(65536)
            if not chunk: break
            buf += chunk
    r = json.loads(buf.split(b"\n", 1)[0])
    if "error" in r:
        raise RuntimeError(r["error"].get("message", "feil"))
    return r.get("result", {})


def snap_clients(status):
    out = []
    for g in (status.get("server") or {}).get("groups", []):
        for c in g.get("clients", []):
            cfg = c.get("config", {})
            out.append({"id": c.get("id"), "name": cfg.get("name") or (c.get("host") or {}).get("name", ""), "connected": c.get("connected", False),
                        "latency": cfg.get("latency", 0), "volume": (cfg.get("volume") or {}).get("percent", 100), "muted": (cfg.get("volume") or {}).get("muted", False)})
    return out


async def h_snapcast(r):
    loop = asyncio.get_running_loop()
    try:
        if r.method == "POST":
            b = await r.json()
            cid = str(b.get("id") or "")
            if "latency" in b:
                await loop.run_in_executor(None, snap_rpc, "Client.SetLatency", {"id": cid, "latency": int(b["latency"])})
            if "volume" in b:
                await loop.run_in_executor(None, snap_rpc, "Client.SetVolume", {"id": cid, "volume": {"percent": int(b["volume"]), "muted": bool(b.get("muted", False))}})
        st = await loop.run_in_executor(None, snap_rpc, "Server.GetStatus")
        return web.json_response({"ok": True, "clients": snap_clients(st), "role": plug_cfg("snapcast").get("role")})
    except Exception as e:
        return web.json_response({"ok": False, "error": f"Får ikke kontakt med snapserver: {e}", "clients": [], "role": plug_cfg("snapcast").get("role")})


# --- Skjold Sertifisert: høyttalerprofiler (pi/skjold_speakerprofiles.py, sky: /hoyttaler/*) ---
def speakers_sanitize(k, v):
    if k == "profile":
        if not isinstance(v, dict):
            return {}
        filt = []
        for f in (v.get("filters") or [])[:10]:
            try:
                filt.append({"f": float(f["f"]), "q": float(f.get("q", 1)), "g": max(-12.0, min(3.0, float(f["g"])))})
            except (KeyError, TypeError, ValueError):
                continue
        keep = {kk: v.get(kk) for kk in ("brand", "model", "target", "valid", "score", "points", "sensitivity", "impedance",
                                          "measured", "certified", "source", "hint")}
        return {**keep, "brand": str(keep.get("brand") or "")[:60], "model": str(keep.get("model") or "")[:80], "filters": filt,
                "curve": [c for c in (v.get("curve") or [])[:400] if isinstance(c, dict)],
                "after": [c for c in (v.get("after") or [])[:400] if isinstance(c, dict)]}
    if k == "target":
        return v if v in ("flat", "varm", "bass") else "flat"
    if k == "mic":
        return v if v in ("flat", "iphone", "android", "s1", "file") else "iphone"
    if k == "calibration":
        return str(v or "")[:200000]
    if k == "profile_id":
        return str(v or "")[:64]
    if k == "share":
        return bool(v)
    return v


def speaker_filters(roomeq_on=False):
    if not plug_on("speakers"):
        return []
    try:
        import skjold_speakerprofiles as sp
    except Exception as e:
        print("speakerprofiles:", e); return []
    return sp.dsp_filters(plug_cfg("speakers").get("profile"), roomeq_on)


_sp_sessions = {}
_sp_store = None


def _sp():
    global _sp_store
    import skjold_speakerprofiles as sp
    if _sp_store is None:
        _sp_store = sp.Store(SKY_URL)
    return sp, _sp_store


def _sp_source():
    try:
        with open("/etc/machine-id") as f:
            return "skjold:" + f.read().strip()
    except OSError:
        return "skjold:" + socket.gethostname()


async def h_speakers(r):
    """GET/POST /api/speakers – innstillinger og aktiv profil. POST {"use": "<sky-id>"} henter og tar i bruk en delt profil."""
    if r.method == "POST":
        try:
            b = await r.json()
        except Exception:
            b = {}
        try:
            if b.get("use"):
                sp, st = _sp()
                cloud = await asyncio.get_running_loop().run_in_executor(None, st.get, str(b["use"]))
                tgt = b.get("target") or plug_cfg("speakers")["target"]
                filters, after = sp.profile_from_curve(cloud.get("kurve") or [], tgt)
                b = {"enabled": True, "profile_id": str(b["use"]), "target": tgt, "profile": {
                    "brand": cloud.get("merke"), "model": cloud.get("modell"), "target": tgt, "filters": filters,
                    "curve": cloud.get("kurve"), "after": after, "valid": cloud.get("gyldig"), "score": cloud.get("score"),
                    "points": cloud.get("antall"), "certified": cloud.get("sertifisert"), "source": "cloud",
                    "sensitivity": cloud.get("folsomhet"), "impedance": cloud.get("impedans"),
                    "hint": sp.power_hint(cloud.get("folsomhet"), cloud.get("impedans"))}}
            plugin_update("speakers", b)
        except Exception as e:
            return web.json_response({"error": str(e)}, status=400)
    c = plug_cfg("speakers")
    c["calibration"] = bool(c.get("calibration"))
    c["active_filters"] = [{"f": f, "q": q, "g": g} for f, q, g in speaker_filters(bool(roomeq_filters()))]
    c["roomeq_on"] = plug_on("roomeq")
    return web.json_response(c)


async def h_speakers_measure(r):
    """POST /api/speakers/measure?session=&mode=gated|near&gate=5&reset=1&sr=  (body: WAV/PCM av sweepen)
    → målingen for dette punktet + forhåndsvisning av profilen for økten (snitt av målingene)."""
    sp, _st = _sp()
    body = await r.read()
    if len(body) > 40 * 1024 * 1024:
        return web.json_response({"error": "opptaket er for stort"}, status=413)
    q, c = r.query, plug_cfg("speakers")
    sid = q.get("session", "default")[:64]
    try:
        m = await asyncio.get_running_loop().run_in_executor(None, lambda: sp.measure(
            body, r.headers.get("Content-Type", ""), int(q.get("sr") or 48000), q.get("mode", "gated"),
            float(q.get("gate") or 5), c["mic"], c["calibration"] if c["mic"] == "file" else ""))
    except Exception as e:
        return web.json_response({"error": str(e)}, status=400)
    now = time.time()
    for k in [k for k, v in _sp_sessions.items() if now - v["t"] > 1800]:
        _sp_sessions.pop(k)
    s = _sp_sessions.setdefault(sid, {"t": now, "near": None, "far": []})
    if q.get("reset") in ("1", "true"):
        s.update(near=None, far=[])
    s["t"] = now
    if m["mode"] == "near":
        s["near"] = m
    else:
        s["far"] = (s["far"] + [m])[-6:]
    meas = [sp.splice(s["near"], f) if s["near"] else f for f in s["far"]] or [m]
    prof = sp.build_profile(meas, q.get("brand", ""), q.get("model", ""), c["target"])
    return web.json_response({"point": {"mode": m["mode"], "snr": m["snr"], "clipped": m["clipped"], "valid": m["valid"]},
                              "near": bool(s["near"]), "gated": len(s["far"]), "profile": prof})


async def h_speakers_save(r):
    """POST /api/speakers/save {session, brand, model, target, sensitivity, impedance, apply, share} → profil (lagres og evt. deles)."""
    sp, st = _sp()
    try:
        b = await r.json()
    except Exception:
        b = {}
    s = _sp_sessions.get(str(b.get("session") or "default"))
    if not s or not s["far"]:
        return web.json_response({"error": "ingen gated måling i økten – mål minst én gang ≈ 1 m foran høyttaleren"}, status=400)
    if not str(b.get("brand") or "").strip() or not str(b.get("model") or "").strip():
        return web.json_response({"error": "oppgi merke og modell"}, status=400)
    meas = [sp.splice(s["near"], f) if s["near"] else f for f in s["far"]]

    def num(k):
        try:
            return float(b[k]) if b.get(k) not in (None, "") else None
        except (TypeError, ValueError):
            return None
    prof = sp.build_profile(meas, b["brand"], b["model"], b.get("target") or plug_cfg("speakers")["target"], num("sensitivity"), num("impedance"))
    prof["source"] = "own"
    out = {"profile": prof, "shared": None}
    if b.get("apply", True):
        plugin_update("speakers", {"enabled": True, "profile": prof, "profile_id": "", "target": prof["target"]})
    if b.get("share", plug_cfg("speakers")["share"]):
        try:
            out["shared"] = await asyncio.get_running_loop().run_in_executor(None, st.submit, prof, _sp_source())
            if out["shared"] and out["shared"].get("id"):
                plugin_update("speakers", {"profile_id": out["shared"]["id"]})
        except Exception as e:
            out["shared"] = {"error": f"kunne ikke dele nå ({e}) – prøv «Del» senere"}
    return web.json_response(out)


async def h_speakers_search(r):
    _sp_mod, st = _sp()
    return web.json_response(await asyncio.get_running_loop().run_in_executor(None, st.search, r.query.get("q", "")))


async def h_speakers_profile(r):
    _sp_mod, st = _sp()
    try:
        return web.json_response(await asyncio.get_running_loop().run_in_executor(None, st.get, r.match_info["pid"]))
    except Exception as e:
        return web.json_response({"error": f"fant ikke profilen ({e})"}, status=404)


async def h_speakers_share(r):
    """POST /api/speakers/share – del aktiv egen profil. /api/speakers/flag {id, reason} – flagg en delt profil."""
    _sp_mod, st = _sp()
    try:
        b = await r.json()
    except Exception:
        b = {}
    loop = asyncio.get_running_loop()
    try:
        if r.path.endswith("/flag"):
            return web.json_response(await loop.run_in_executor(None, st.flag, str(b.get("id") or ""), b.get("reason", "")))
        prof = plug_cfg("speakers")["profile"]
        if not prof.get("curve") or prof.get("source") != "own":
            return web.json_response({"error": "ingen egen måling å dele"}, status=400)
        res = await loop.run_in_executor(None, st.submit, prof, _sp_source())
        if res and res.get("id"):
            plugin_update("speakers", {"profile_id": res["id"]})
        return web.json_response(res)
    except Exception as e:
        return web.json_response({"error": str(e)}, status=502)


async def h_speakers_calibration(r):
    """POST /api/speakers/calibration (tekst: kalibreringsfil «frekvens dB») → antall punkter; tom kropp fjerner den."""
    import skjold_speakerprofiles as sp
    txt = (await r.read()).decode("utf-8", "replace")
    pts = sp.parse_calibration(txt)
    if txt.strip() and len(pts) < 5:
        return web.json_response({"error": "fant ingen gyldige linjer «frekvens dB»"}, status=400)
    plugin_update("speakers", {"calibration": txt if pts else "", "mic": "file" if pts else "iphone"})
    return web.json_response({"points": len(pts)})


# --- Romkorreksjon: sweep og filtre ---
def roomeq_filters():
    """Lagrede kutt (bare når pluginen er på): [(freq, q, gain)], begrenset til 40–300 Hz, maks −10 dB / +3 dB."""
    if not plug_on("roomeq"):
        return []
    out = []
    for f in (plug_cfg("roomeq").get("filters") or [])[:8]:
        try:
            fr, q, g = float(f["f"]), float(f.get("q", 4)), float(f["g"])
        except Exception:
            continue
        if 40 <= fr <= 300 and 0.3 <= q <= 15:
            out.append((round(fr, 1), round(q, 2), max(-10.0, min(3.0, g))))
    return out


def log_sweep(f1=20.0, f2=20000.0, dur=6.0, sr=48000):
    import numpy as np
    t = np.arange(int(dur * sr)) / sr
    k = math.log(f2 / f1)
    x = np.sin(2 * math.pi * f1 * dur / k * (np.exp(t / dur * k) - 1))
    fade = int(0.05 * sr)
    w = np.ones_like(x); w[:fade] = np.linspace(0, 1, fade); w[-fade:] = np.linspace(1, 0, fade)
    return (x * w * 0.5).astype("float32")


def _play_sweep(level):
    import numpy as np, wave
    x = log_sweep()
    path = "/tmp/skjold-sweep.wav"
    pcm = (np.clip(x * level, -1, 1) * 32767).astype("<i2")
    st = np.repeat(pcm[:, None], 2, axis=1)
    with wave.open(path, "wb") as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(48000); w.writeframes(st.tobytes())
    subprocess.run(["aplay", "-q", "-D", "default", path], timeout=30, check=False)


async def h_roomeq_sweep(r):
    try:
        b = await r.json()
    except Exception:
        b = {}
    level = max(0.05, min(1.0, float(b.get("level", 0.5))))
    delay = max(0.0, min(3.0, float(b.get("delay", 1.0))))

    def run():
        time.sleep(delay); _play_sweep(level)
    threading.Thread(target=run, daemon=True).start()
    return web.json_response({"f1": 20, "f2": 20000, "dur": 6.0, "sr": 48000, "delay": delay})


async def h_xtc_test(r):
    """POST /api/xtc/test – «Lyttetest»: rosa støy som vandrer venstre → midt → høyre (også brukt som sub-test)."""
    def run():
        import wave, skjold_xtc
        with wave.open("/tmp/skjold-xtc.wav", "wb") as w:
            w.setnchannels(2); w.setsampwidth(2); w.setframerate(48000); w.writeframes(skjold_xtc.test_signal(48000).tobytes())
        subprocess.run(["aplay", "-q", "-D", "default", "/tmp/skjold-xtc.wav"], timeout=30, check=False)
    threading.Thread(target=run, daemon=True).start()
    return web.json_response({"ok": True, "dur": 6.0})


# --- Høyttalerplassering (pi/skjold_placement.py): sweep per høyttaler i tidsluker, mobil- eller enhetsmikrofon ---
MIC_DEV = os.environ.get("SKJOLD_MIC_DEV", "default")
_place_last = {}


def _placement_speakers():
    sp = plug_cfg("placement")["speakers"]
    return sp or [{"name": "Venstre", "host": "", "channel": "L", "role": "L"}, {"name": "Høyre", "host": "", "channel": "R", "role": "R"}]


def _place_play_local(channel, at, level=0.4):
    """Spill placement-sweepen på kanal L/R/both ved klokkeslett «at» (time.time())."""
    import numpy as np, wave, skjold_placement as pl
    x = (np.clip(pl.sweep() * level, -1, 1) * 32767).astype("<i2")
    z = np.zeros_like(x)
    st = np.stack([x if channel in ("L", "both") else z, x if channel in ("R", "both") else z], 1)
    path = f"/tmp/skjold-place-{channel}.wav"
    with wave.open(path, "wb") as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(48000); w.writeframes(st.tobytes())
    time.sleep(max(0.0, at - time.time()))
    subprocess.run(["aplay", "-q", "-D", "default", path], timeout=10, check=False)


def _place_remote(host, path, body, timeout=15):
    url = f"http://{host if ':' in host else host + ':8765'}{path}"
    req = urllib.request.Request(url, data=json.dumps(body).encode(), headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=timeout) as f:
        return json.loads(f.read() or b"{}")


def _place_schedule(speakers, lead=2.0):
    """Planlegg sweeps: høyttaler i spiller i luke i. Returnerer (start_at, [slot-starttider])."""
    import skjold_placement as pl
    t0 = time.time() + lead
    slots = [t0 + a for a, _b in pl.sequence_signal(len(speakers), lead_s=0.5)]
    for sp, at in zip(speakers, slots):
        if sp.get("host"):
            threading.Thread(target=lambda h=sp["host"], c=sp.get("channel", "both"), a=at: _place_safe(lambda: _place_remote(h, "/api/placement/play", {"channel": c, "at": a})), daemon=True).start()
        else:
            threading.Thread(target=_place_play_local, args=(sp.get("channel", "both"), at), daemon=True).start()
    return t0, slots


def _place_safe(fn):
    try:
        return fn()
    except Exception as e:
        print("plassering:", e)
        return None


def _place_record_local(at, dur):
    """Ta opp mikrofonen på denne enheten fra «at» i dur sekunder → numpy float. None uten mikrofon."""
    import numpy as np
    time.sleep(max(0.0, at - time.time()))
    p = subprocess.run(["arecord", "-q", "-D", MIC_DEV, "-f", "S16_LE", "-c", "1", "-r", "48000", "-d", str(int(math.ceil(dur))), "-t", "raw"],
                       capture_output=True, timeout=dur + 10)
    if p.returncode or not p.stdout:
        return None
    return np.frombuffer(p.stdout, "<i2").astype(float) / 32768


async def h_placement(r):
    """GET/POST /api/placement – innstillinger + siste resultat. POST-bodyen går til pluginen «placement»."""
    if r.method == "POST":
        try:
            plugin_update("placement", await r.json())
        except (ValueError, TypeError) as e:
            return web.json_response({"error": str(e)}, status=400)
    return web.json_response({**plug_cfg("placement"), "speakers_eff": _placement_speakers(), "mic": MIC_DEV, "last": _place_last})


async def h_placement_play(r):
    """POST /api/placement/play {channel, at} – kalles av lederen på de andre enhetene."""
    b = await r.json()
    ch = b.get("channel", "both") if b.get("channel") in ("L", "R", "both") else "both"
    at = float(b.get("at") or time.time() + 0.5)
    if abs(at - time.time()) > 60:
        return web.json_response({"error": "tidspunkt for langt unna"}, status=400)
    threading.Thread(target=_place_play_local, args=(ch, at), daemon=True).start()
    return web.json_response({"ok": True})


async def h_placement_start(r):
    """POST /api/placement/start – mobilmåling: spill sweep på hver høyttaler etter tur. Klienten tar opp record_s sekunder
    fra start_at og sender opptaket til /api/placement/analyze."""
    import skjold_placement as pl
    sp = _placement_speakers()
    t0, slots = _place_schedule(sp, lead=2.0)
    return web.json_response({"start_at": t0, "now": time.time(), "n": len(sp), "slot_s": pl.SLOT_S, "lead_s": 0.5,
                              "record_s": 0.5 + len(sp) * pl.SLOT_S + 1.0, "speakers": sp})


async def h_placement_analyze(r):
    """POST /api/placement/analyze?n=&lead=0.5 (WAV eller rå s16le) → ankomst, forsinkelse og nivå per høyttaler.
    Klienten trimmer opptaket så det starter ved start_at (eller sender ?skip=sekunder)."""
    global _place_last
    import skjold_placement as pl, skjold_roomeq as rq
    body = await r.read()
    if len(body) > 40 * 1024 * 1024:
        return web.json_response({"error": "opptaket er for stort"}, status=413)
    sp = _placement_speakers()
    n = int(r.query.get("n") or len(sp))
    skip = float(r.query.get("skip") or 0)

    def work():
        x, sr = rq.decode(body, r.headers.get("Content-Type", ""), int(r.query.get("sr") or 48000))
        if sr != pl.SR:
            x = rq._resample(x, sr, pl.SR)
        x = x[int(max(0.0, skip) * pl.SR):]
        arr = pl.arrivals(x, n, pl.SR, float(r.query.get("lead") or 0.5))
        al = pl.align(arr)
        out = {"mode": "phone", "arrivals": arr, "align": al, "speakers": sp[:n], "t": time.time()}
        if any(a["snr_db"] < 15 for a in arr):
            out["warning"] = "svakt signal fra minst én høyttaler – skru opp volumet eller flytt mobilen nærmere"
        lc = [i for i, s in enumerate(sp[:n]) if not s.get("host") and s.get("channel") in ("L", "R")]
        if len(lc) == 2 and arr[lc[0]]["t_ms"] is not None and arr[lc[1]]["t_ms"] is not None:
            x_cfg = plug_cfg("xtc")
            iL = lc[0] if sp[lc[0]]["channel"] == "L" else lc[1]
            iR = lc[1] if iL == lc[0] else lc[0]
            import skjold_spatial
            out["offset_cm"] = skjold_spatial.offset_from_tdoa(x_cfg["span_cm"], x_cfg["dist_cm"], arr[iR]["t_ms"] - arr[iL]["t_ms"])
        return out
    try:
        _place_last = await asyncio.get_running_loop().run_in_executor(None, work)
    except Exception as e:
        return web.json_response({"error": str(e)}, status=400)
    return web.json_response(_place_last)


async def h_placement_record(r):
    """POST /api/placement/record {at, dur, n} – ta opp med enhetens mikrofon og returner ankomsttider (enhetsmodus)."""
    import skjold_placement as pl
    b = await r.json()
    at, dur, n = float(b.get("at") or time.time()), float(b.get("dur") or 6), int(b.get("n") or 2)
    x = await asyncio.get_running_loop().run_in_executor(None, _place_record_local, at, min(dur, 30))
    if x is None:
        return web.json_response({"error": "ingen mikrofon på denne enheten"}, status=409)
    return web.json_response({"arrivals": pl.arrivals(x, n)})


async def h_placement_devices(r):
    """POST /api/placement/devices – enhetsmodus: alle høyttalere (hele enheter) spiller etter tur mens alle enhetene
    tar opp; toveis ankomsttider → avstander → posisjoner (MDS). Valgfritt mobilopptak kan senere plassere lytteren."""
    global _place_last
    import numpy as np, skjold_placement as pl
    sp = [s for s in _placement_speakers()]
    if len(sp) < 3:
        return web.json_response({"error": "trenger minst tre enheter med mikrofon for å finne posisjoner"}, status=400)
    n = len(sp)
    dur = 0.5 + n * pl.SLOT_S + 1.0
    t0, _slots = _place_schedule(sp, lead=3.0)
    loop = asyncio.get_running_loop()

    def rec(s):
        if s.get("host"):
            return _place_remote(s["host"], "/api/placement/record", {"at": t0, "dur": dur, "n": n}, timeout=dur + 20)
        x = _place_record_local(t0, dur)
        return {"arrivals": pl.arrivals(x, n)} if x is not None else {"error": "ingen mikrofon"}
    res = await asyncio.gather(*[loop.run_in_executor(None, lambda s=s: _place_safe(lambda: rec(s))) for s in sp])
    T = np.zeros((n, n))
    for j, rj in enumerate(res):
        if not rj or "arrivals" not in rj or any(a["t_ms"] is None for a in rj["arrivals"]):
            return web.json_response({"error": f"{sp[j].get('name') or sp[j].get('host') or 'denne'}: {(rj or {}).get('error', 'ingen svar')}"}, status=409)
        for i, a in enumerate(rj["arrivals"]):
            T[i, j] = a["t_ms"] / 1000
    roles = [s.get("role") for s in sp]
    front = roles.index("C") if "C" in roles else None
    left = roles.index("L") if "L" in roles else None
    phone = (_place_last or {}).get("arrivals") if (_place_last or {}).get("mode") == "phone" else None
    lt = [a["t_ms"] for a in phone] if phone and len(phone) == n else None
    out = pl.solve(T, lt, front=front, layout=plug_cfg("placement")["layout"], left=left)
    _place_last = {"mode": "devices", **out, "speakers": sp, "t": time.time(), "listener_measured": lt is not None}
    return web.json_response(_place_last)


async def h_placement_apply(r):
    """POST /api/placement/apply – bruk siste resultat: lokale kanaler → trims her, andre enheter → room_delay_ms der."""
    last = _place_last or {}
    al = last.get("align") or last.get("trims")
    if not al:
        return web.json_response({"error": "ingen måling ennå"}, status=400)
    sp = last.get("speakers") or _placement_speakers()
    trims, remote = {}, []
    for s, t in zip(sp, al):
        if not s.get("host") and s.get("channel") in ("L", "R"):
            trims[s["channel"]] = {"delay_ms": t["delay_ms"], "gain_db": t["gain_db"]}
        elif s.get("host"):
            remote.append((s["host"], t))
        else:
            trims["L"] = trims["R"] = {"delay_ms": t["delay_ms"], "gain_db": t["gain_db"]}
    plugin_update("placement", {"enabled": True, "trims": trims, "result": {k: last.get(k) for k in ("positions", "angles", "roles") if k in last}, "measured": int(time.time())})
    done = []
    for host, t in remote:
        ok = _place_safe(lambda: _place_remote(host, "/api/sync", {"room_delay_ms": t["delay_ms"]}))
        _place_safe(lambda: _place_remote(host, "/api/placement", {"enabled": True, "trims": {"L": {"delay_ms": 0, "gain_db": t["gain_db"]}, "R": {"delay_ms": 0, "gain_db": t["gain_db"]}}}))
        done.append({"host": host, "ok": ok is not None})
    if "offset_cm" in last:
        plugin_update("xtc", {"offset_cm": int(round(last["offset_cm"]))})
    return web.json_response({"ok": True, "trims": trims, "remote": done})


_sync_proc = None


def sync_apply():
    """Start/stopp synk-motoren (python3 -m skjold_sync.engine) etter innstillingene i pluginen «sync»."""
    global _sync_proc
    c = plug_cfg("sync")
    if _sync_proc and _sync_proc.poll() is None:
        _sync_proc.terminate()
    _sync_proc = None
    if not c["enabled"] or c["role"] == "off":
        return
    args = (["leader", ",".join(c["followers"]) or "127.0.0.1", str(c["buffer_ms"])] if c["role"] == "leader"
            else ["follower", c["leader"] or "127.0.0.1", str(c["room_delay_ms"])])
    _sync_proc = subprocess.Popen([sys.executable, "-m", "skjold_sync.engine", *args], cwd=SRC_DIR)


async def h_sync(r):
    if r.method == "POST":
        try:
            plugin_update("sync", await r.json())
        except (ValueError, TypeError) as e:
            return web.json_response({"error": str(e)}, status=400)
        sync_apply()
    from skjold_sync.engine import status
    return web.json_response({**plug_cfg("sync"), **status(), "running": bool(_sync_proc and _sync_proc.poll() is None)})


async def h_roomeq_analyze(r):
    """POST /api/roomeq/analyze?session=<id>&reset=1&sr=48000  (body: WAV, eller rå s16le mono med ?sr=)
    → {curve, after, filters [{f,q,g}], target, points, point, clipped}. Felles analyse for web, iOS og Android;
    flere målepunkter i samme økt snittes. Lagre forslaget med POST /api/plugins/roomeq {"enabled":true,"filters":[…]}."""
    try:
        import skjold_roomeq as rq
    except Exception as e:
        return web.json_response({"error": f"Romkorreksjon mangler (kjør pi/update.sh): {e}"}, status=503)
    body = await r.read()
    if len(body) > 40 * 1024 * 1024:
        return web.json_response({"error": "opptaket er for stort"}, status=413)
    q = r.query
    try:
        out = await asyncio.get_running_loop().run_in_executor(None, lambda: rq.analyze(
            body, r.headers.get("Content-Type", ""), int(q.get("sr") or 48000), q.get("session", ""), q.get("reset") in ("1", "true")))
    except Exception as e:
        return web.json_response({"error": str(e)}, status=400)
    return web.json_response(out)


# --- SUB/WAVE (getsubwave.com): AI-DJ-nettradio. MCP (JSON-RPC 2.0 over «streamable HTTP») på <stasjon>/api/mcp ---
class SubwaveClient:
    """Liten MCP-klient: initialize → notifications/initialized → tools/list, deretter tools/call. Svar kan komme som JSON
    eller som SSE («data:»-linjer). Mcp-Session-Id tas vare på. Lesekall caches i 10 s."""

    def __init__(self, base, user="", password="", timeout=8, opener=None):
        self.base = str(base or "").rstrip("/")
        self.user, self.password, self.timeout = user or "", password or "", timeout
        self.session = None
        self.tools = None
        self._id = 0
        self._cache = {}
        self._open = opener or urllib.request.urlopen

    @property
    def endpoint(self):
        return self.base + "/api/mcp"

    def _headers(self):
        h = {"Content-Type": "application/json", "Accept": "application/json, text/event-stream", "User-Agent": "Skjold/2.0"}
        if self.session:
            h["Mcp-Session-Id"] = self.session
        if self.password:
            h["Authorization"] = "Basic " + base64.b64encode(f"{self.user or 'skjold'}:{self.password}".encode()).decode()
        return h

    @staticmethod
    def parse_body(ctype, raw, want_id=None):
        """JSON-svar eller SSE: plukk siste «data:»-melding (med riktig id hvis gitt)."""
        txt = raw.decode("utf-8", "replace") if isinstance(raw, (bytes, bytearray)) else str(raw)
        if "text/event-stream" in (ctype or "") or txt.lstrip().startswith(("event:", "data:", "id:")):
            msgs, cur = [], []
            for line in txt.splitlines():
                if line.startswith("data:"):
                    cur.append(line[5:].lstrip())
                elif not line.strip() and cur:
                    msgs.append("\n".join(cur)); cur = []
            if cur:
                msgs.append("\n".join(cur))
            objs = []
            for m in msgs:
                try: objs.append(json.loads(m))
                except Exception: pass
            pick = [o for o in objs if isinstance(o, dict) and (want_id is None or o.get("id") == want_id)]
            return pick[-1] if pick else (objs[-1] if objs else None)
        return json.loads(txt) if txt.strip() else None

    def _post(self, msg, expect=True):
        req = urllib.request.Request(self.endpoint, data=json.dumps(msg).encode(), headers=self._headers(), method="POST")
        with self._open(req, timeout=self.timeout) as r:
            sid = r.headers.get("Mcp-Session-Id") or r.headers.get("mcp-session-id")
            if sid:
                self.session = sid
            raw = r.read()
            if not expect:
                return None
            return self.parse_body(r.headers.get("Content-Type", ""), raw, msg.get("id"))

    def _rpc(self, method, params=None):
        self._id += 1
        res = self._post({"jsonrpc": "2.0", "id": self._id, "method": method, "params": params or {}})
        if not isinstance(res, dict):
            raise RuntimeError("tomt svar fra SUB/WAVE")
        if res.get("error"):
            raise RuntimeError(res["error"].get("message") or "feil fra SUB/WAVE")
        return res.get("result") or {}

    def connect(self):
        if self.tools is not None:
            return
        self._rpc("initialize", {"protocolVersion": "2025-03-26", "capabilities": {}, "clientInfo": {"name": "Skjold", "version": VERSION}})
        try: self._post({"jsonrpc": "2.0", "method": "notifications/initialized"}, expect=False)
        except Exception: pass
        self.tools = {t.get("name"): t for t in (self._rpc("tools/list").get("tools") or [])}

    @staticmethod
    def unwrap(result):
        """tools/call-resultat → Python-verdi: structuredContent, ellers JSON i første tekstblokk, ellers teksten."""
        if not isinstance(result, dict):
            return result
        if result.get("structuredContent") is not None:
            return result["structuredContent"]
        texts = [c.get("text", "") for c in result.get("content") or [] if isinstance(c, dict) and c.get("type") == "text"]
        joined = "\n".join(texts)
        try: return json.loads(joined)
        except Exception: return joined

    def args_for(self, tool, values):
        """Map våre verdier (text, name, …) til argumentnavnene verktøyet faktisk har (fra tools/list)."""
        props = (((self.tools or {}).get(tool) or {}).get("inputSchema") or {}).get("properties") or {}
        if not props:
            return {k: v for k, v in values.items() if v not in (None, "")}
        out = {}
        for key, val in values.items():
            if val in (None, ""):
                continue
            if key in props:
                out[key] = val; continue
            cand = {"text": ("request", "text", "query", "prompt", "message", "song"), "name": ("name", "requester", "from", "listener", "user")}.get(key, (key,))
            hit = next((p for p in props if any(c in p.lower() for c in cand) and p not in out), None)
            if hit:
                out[hit] = val
        return out

    def call(self, tool, values=None, cache=False):
        key = (tool, json.dumps(values or {}, sort_keys=True))
        if cache and key in self._cache and time.time() - self._cache[key][0] < 10:
            return self._cache[key][1]
        try:
            self.connect()
            if self.tools and tool not in self.tools:
                raise RuntimeError(f"stasjonen har ikke verktøyet {tool}")
            val = self.unwrap(self._rpc("tools/call", {"name": tool, "arguments": self.args_for(tool, values or {})}))
        except urllib.error.HTTPError as e:
            if e.code in (400, 404) and self.session:   # økten er utløpt: start på nytt én gang
                self.session = None; self.tools = None
                self.connect()
                val = self.unwrap(self._rpc("tools/call", {"name": tool, "arguments": self.args_for(tool, values or {})}))
            elif e.code == 401:
                raise RuntimeError("SUB/WAVE krever passord (Basic auth)")
            else:
                raise
        if cache:
            self._cache[key] = (time.time(), val)
        return val


_sw = {}   # sig -> SubwaveClient


def _sw_img_ok(v):
    """Stasjonsbilde: http(s)-adresse eller et lite data:image (valgt i appen). Ellers tomt."""
    v = str(v or "").strip()
    return v if (v.startswith(("http://", "https://")) and len(v) <= 500) or (v.startswith("data:image/") and len(v) <= 300000) else ""


def sw_base(url):
    """Stasjonsadressen uten sider bak: «http://x:7700/admin», «…/stream.mp3», «…/api/mcp» → «http://x:7700».
    Det er lett å lime inn adressen til admin-siden eller strømmen; Skjold trenger roten."""
    u = str(url or "").strip().rstrip("/")
    u = re.sub(r"/(admin|dashboard|login|listen|player|api/mcp|api|stream\.\w+)(/.*)?$", "", u, flags=re.I)
    return u.rstrip("/")


def sw_stations(c=None):
    """Alle SUB/WAVE-stasjonene: den første (url/user/password/name) og «extra». Bare de med gyldig adresse."""
    c = c or plug_cfg("subwave")
    raw = [{"name": c.get("name") or "", "url": c.get("url"), "user": c.get("user"), "password": c.get("password")}]
    raw += [x for x in (c.get("extra") or []) if isinstance(x, dict)]
    out = []
    for n, x in enumerate(raw):
        u = sw_base(x.get("url"))
        if u.startswith(("http://", "https://")):
            out.append({"i": len(out), "name": str(x.get("name") or "").strip() or ("SUB/WAVE" if not out else f"SUB/WAVE {len(out) + 1}"),
                        "url": u, "user": str(x.get("user") or ""), "password": str(x.get("password") or ""),
                        "image": str(x.get("image") or "").strip()})
    return out


_sw_img = {}   # stasjonsadresse -> (tid, bilde)
SW_IMG_KEYS = ("station_image", "stationImage", "image", "image_url", "imageUrl", "logo", "logo_url", "artwork", "artwork_url", "cover", "cover_url", "picture", "icon")


def sw_station_image(x):
    """Bildet til en SUB/WAVE-stasjon: det du har lagt inn selv, ellers det stasjonen oppgir (stasjonstilstand/helse),
    ellers ingenting. Relative adresser gjøres om til fulle mot stasjonen. Hurtigbuffer i 10 min per stasjon."""
    if x.get("image"):
        return x["image"]
    hit = _sw_img.get(x["url"])
    if hit and time.time() - hit[0] < 600:
        return hit[1]
    img = ""
    try:
        cl = subwave(x["i"])
        for tool in ("subwave_station_state", "subwave_health"):
            try:
                d = cl.call(tool, cache=True) if cl else None
            except Exception:
                d = None
            st = d.get("station") if isinstance(d, dict) and isinstance(d.get("station"), dict) else d
            v = _find(st, *SW_IMG_KEYS) if isinstance(st, (dict, list)) else None
            if isinstance(v, str) and v.strip():
                img = urllib.parse.urljoin(x["url"] + "/", v.strip())
                break
    except Exception:
        pass
    _sw_img[x["url"]] = (time.time(), img)
    return img


def _sw_station(i=None):
    c = plug_cfg("subwave")
    if not c["enabled"]:
        return None
    st = sw_stations(c)
    if not st:
        return None
    if i is None:
        i = subwave_playing_idx()
    try:
        i = int(i if i is not None else 0)
    except (TypeError, ValueError):
        i = 0
    return st[i] if 0 <= i < len(st) else st[0]


def subwave(i=None):
    """MCP-klienten for stasjon i (None = den som spiller, ellers den første)."""
    x = _sw_station(i)
    if not x:
        return None
    sig = json.dumps([x["url"], x["user"], x["password"]])
    if sig not in _sw:
        _sw[sig] = SubwaveClient(x["url"], x["user"], x["password"])
    return _sw[sig]


def subwave_stream_url(fmt="mp3", i=None):
    x = _sw_station(i) or {"url": "", "user": "", "password": ""}
    u = urllib.parse.urlsplit(x["url"])
    net = u.netloc
    if x.get("password"):
        net = urllib.parse.quote(x.get("user") or "skjold", safe="") + ":" + urllib.parse.quote(x["password"], safe="") + "@" + u.netloc
    return urllib.parse.urlunsplit((u.scheme, net, (u.path or "") + "/stream." + fmt, "", ""))


def subwave_playing_idx():
    """Indeksen til SUB/WAVE-stasjonen som spiller nå, eller None."""
    c = plug_cfg("subwave")
    url = str((lyr.info or {}).get("url") or "")
    if not (c["enabled"] and state["input"] == "radio" and "/stream." in url):
        return None
    for x in sw_stations(c):
        u = urllib.parse.urlsplit(x["url"])
        host, path = u.netloc.split("@")[-1], (u.path or "")
        if host and host in url and (path + "/stream.") in url:
            return x["i"]
    return None


def subwave_playing():
    return subwave_playing_idx() is not None


def subwave_admin():
    """True når SUB/WAVE-stasjonen som spiller har admin-passord (da kan låten hoppes over)."""
    i = subwave_playing_idx()
    x = _sw_station(i) if i is not None else None
    return bool(x and x.get("password"))


def subwave_skip():
    """Hopp over låten på SUB/WAVE-stasjonen som spiller (krever admin-passord). True hvis det ble gjort."""
    if not subwave_admin():
        return False
    cl = subwave()
    cl.call("subwave_skip_track")
    cl._cache.clear()   # ny låt: ikke vis den gamle fra cachen
    return True


def _find(d, *names):
    """Første verdi for et av nøkkelnavnene, søkt rekursivt (SUB/WAVE-svarene er ikke dokumentert felt for felt)."""
    if isinstance(d, dict):
        for n in names:
            if d.get(n) not in (None, "", [], {}):
                return d[n]
        for v in d.values():
            r = _find(v, *names)
            if r not in (None, ""):
                return r
    elif isinstance(d, list):
        for v in d:
            r = _find(v, *names)
            if r not in (None, ""):
                return r
    return None


# subwave_meta() kalles fra read_status() i hendelsesløkka (SSE hvert 0,25 s). Spørringen mot stasjonen (opptil 8 s)
# kjøres derfor i en egen tråd, høyst hvert SW_NP_S sekund – også når stasjonen ikke svarer (før: nytt forsøk hver gang).
SW_NP_S = 5
_swnp = {"cl": None, "t": 0.0, "np": None, "busy": False, "err": ""}


def _sw_np_hent(cl):
    np, err = None, ""
    try:
        np = cl.call("subwave_now_playing", cache=True)
    except Exception as e:
        err = str(e)
    if err and err != _swnp["err"]:
        print("SUB/WAVE:", err, flush=True)
    if _swnp["cl"] is cl:
        _swnp.update(np=np, err=err)
    _swnp.update(t=time.time(), busy=False)


def subwave_meta():
    """Låt/artist/album/omslag fra subwave_now_playing (hentes i bakgrunnen), eller None."""
    cl = subwave()
    if not cl or not subwave_playing():
        return None
    if _swnp["cl"] is not cl:   # en annen stasjon: ikke vis forrige stasjons låt
        _swnp.update(cl=cl, np=None, t=0.0, err="")
    if time.time() - _swnp["t"] >= SW_NP_S and not _swnp["busy"]:
        _swnp.update(busy=True, t=time.time())
        threading.Thread(target=_sw_np_hent, args=(cl,), daemon=True).start()
    np = _swnp["np"]
    if not isinstance(np, dict):
        return None
    tr = np.get("track") if isinstance(np.get("track"), dict) else np
    out = {"title": str(_find(tr, "title", "name", "track") or ""), "artist": str(_find(tr, "artist", "artists") or ""),
           "station": (_sw_station() or {}).get("name", ""), "album": str(_find(tr, "album") or ""), "cover": str(_find(tr, "cover_url", "coverUrl", "artwork_url", "artwork", "art", "cover", "image") or "")}
    out.update(subwave_pos(np, tr, out["title"]))
    return out


SW_DELAY = float(os.environ.get("KI_AMP_SW_DELAY", "2.5"))   # det du hører ligger litt etter stasjonen (strøm- og Lyrion-buffer)
_swpos = {"key": None, "t": 0.0, "title": None, "first": 0.0}


def _sekunder(v):
    """Tall eller «m:ss» → sekunder; svært store tall regnes som millisekunder."""
    if isinstance(v, str) and re.match(r"^\d+:\d{2}(:\d{2})?$", v.strip()):
        n = 0.0
        for x in v.strip().split(":"):
            n = n * 60 + float(x)
        return n
    try:
        f = float(v)
    except (TypeError, ValueError):
        return None
    return f / 1000.0 if f > 36000 else f


def _tidspunkt(v):
    """Starttid (epoch s/ms eller ISO 8601) → epoch sekunder."""
    if isinstance(v, (int, float)):
        return float(v) / 1000.0 if v > 1e11 else float(v)
    if isinstance(v, str) and v.strip():
        try:
            import datetime
            return datetime.datetime.fromisoformat(v.strip().replace("Z", "+00:00")).timestamp()
        except ValueError:
            return None
    return None


def subwave_pos(np, tr, title, now=None):
    """Posisjon og lengde i låten SUB/WAVE spiller (for sangteksten i takt). Lyrion kjenner bare tiden siden strømmen
    startet. Bruker starttid hvis stasjonen oppgir den, ellers «elapsed» pluss tiden siden svaret kom (svaret caches
    i 10 s), minus forsinkelsen i strømmen. {} hvis stasjonen ikke oppgir noe."""
    now = now or time.time()
    dur = _sekunder(_find(tr, "duration", "duration_s", "length", "dur") or _find(np, "duration", "duration_s"))
    start = _tidspunkt(_find(np, "started_at", "startedAt", "start_time", "started", "start") or _find(tr, "started_at", "startedAt"))
    pos = None
    if start:
        pos = now - start
    else:
        el = _sekunder(_find(np, "elapsed", "elapsed_s", "position", "progress", "pos") or _find(tr, "elapsed", "position", "progress"))
        if el is not None:
            key = (title, el)
            if _swpos["key"] != key:
                _swpos["key"], _swpos["t"] = key, now
            pos = el + (now - _swpos["t"])
    if pos is None and title:   # stasjonen oppgir ingen tid: regn fra da Skjold så at låten byttet (grovere, opptil ~10 s)
        if _swpos.get("title") != title:
            _swpos["title"], _swpos["first"] = title, now
        pos = now - _swpos["first"] + SW_DELAY   # bytte sett på stasjonen = starten på det du hører om litt
    out = {}
    if pos is not None:
        pos = max(0.0, pos - SW_DELAY)
        out["position"] = min(pos, dur) if dur else pos
    if dur:
        out["duration"] = dur
    return out


async def h_subwave(r):
    loop = asyncio.get_running_loop()
    b = {}
    if r.method == "POST":
        try:
            b = await r.json()
        except Exception:
            b = {}
    si = b.get("station", r.query.get("station"))   # hvilken stasjon (indeks); tom = den som spiller, ellers den første
    si = None if si in (None, "") else si
    stn = _sw_station(si)
    cl = subwave(si)
    if not cl or not stn:
        return web.json_response({"configured": False, "stations": []})
    if r.method == "POST":
        try:
            if b.get("favorite"):
                fmt = "opus" if b.get("opus") else "mp3"
                url = subwave_stream_url(fmt, stn["i"])
                if not any(p and p.get("url") == url for p in state["presets"]):
                    lst = list(state["presets"]); item = {"title": stn["name"], "url": url, "icon": await loop.run_in_executor(None, sw_station_image, stn), "genre": "AI-DJ"}
                    k = next((i for i, p in enumerate(lst) if not p), None)
                    if k is None: lst.append(item)
                    else: lst[k] = item
                    state["presets"] = norm_presets(lst); changed()
                return web.json_response({"ok": True})
            if b.get("play"):
                await loop.run_in_executor(None, lambda: play_url(subwave_stream_url("mp3", stn["i"]), stn["name"]))
                return web.json_response({"ok": True})
            if b.get("text"):
                res = await loop.run_in_executor(None, lambda: cl.call("subwave_request_song", {"text": str(b["text"])[:300], "name": str(b.get("name") or "")[:40]}))
                return web.json_response({"ok": True, "result": res})
            if b.get("action") in ("skip", "announce"):
                if not stn.get("password"):
                    return web.json_response({"error": "admin krever passord"}, status=403)
                tool = "subwave_skip_track" if b["action"] == "skip" else "subwave_dj_announce"
                res = await loop.run_in_executor(None, lambda: cl.call(tool, {"text": str(b.get("text") or "")[:300]}))
                return web.json_response({"ok": True, "result": res})
        except Exception as e:
            return web.json_response({"error": str(e)}, status=502)
        return web.json_response({"error": "ukjent handling"}, status=400)
    pi_ = subwave_playing_idx()
    out = {"configured": True, "playing": pi_ == stn["i"], "admin": bool(stn.get("password")), "station": stn["i"], "name": stn["name"],
           "playing_station": pi_, "stations": [{"i": x["i"], "name": x["name"], "admin": bool(x.get("password")), "image": await loop.run_in_executor(None, sw_station_image, x)} for x in sw_stations()]}
    for k, tool in (("health", "subwave_health"), ("now_playing", "subwave_now_playing"), ("state", "subwave_station_state"), ("schedule", "subwave_schedule")):
        if k != "health" and r.query.get("health") == "1":
            continue
        try:
            out[k] = await loop.run_in_executor(None, lambda t=tool: cl.call(t, cache=True))
        except Exception as e:
            out[k] = None; out.setdefault("error", str(e))
    return web.json_response(out)


# ---------- Ekstra plugins: Roon, Plexamp, backup, automatisk standby og Skjold Wrapped (pi/skjold_extras.py) ----------
import skjold_extras as _xmod   # noqa: E402
SRC_DIR = os.path.dirname(os.path.abspath(__file__))
_extras_roon = {"playing": False}
_auto = _xmod.AutoStandby()
_wrapped = _xmod.Wrapped(os.path.join(os.path.dirname(STATE_FILE), "wrapped.json"))
_backup = {"last": 0.0, "msg": "", "day": ""}
_wr_last = {"t": 0.0}


def wrapped_on():
    return plug_on("wrapped") or plug_on("history")


def autostandby_left():
    c = plug_cfg("autostandby")
    return _auto.left(int(c.get("minutes") or 0)) if c["enabled"] and state["power"] else 0


def _src_tree():
    for c in (_read_text("/usr/local/share/ki-amp/src") if "_read_text" in globals() else "", os.path.dirname(SRC_DIR), "/opt/skjold-src"):
        if c and os.path.isfile(os.path.join(c, "pi", "install_plex.sh")):
            return c
    return ""


def _extras_tick():
    now = time.time()
    s = None
    # Roon: bytt kilde når RoonBridge begynner å spille
    if ROON_ON:
        was = _extras_roon["playing"]
        _extras_roon["playing"] = _xmod.roon_playing()
        if _extras_roon["playing"] and not was and state["auto_input"] and state["input"] != "roon" and state["power"]:
            print("Auto-kilde: roon", flush=True)
            set_input("roon", announce=False)
        elif _extras_roon["playing"] != was:
            changed()
    # automatisk standby
    c = plug_cfg("autostandby")
    if c["enabled"]:
        s = s or read_status()
        # AUX/USB har ingen «spiller»-status (analog/PC-lyd): tell aldri ned der, ellers slo den seg av midt i lyttingen
        aktiv = bool(s.get("playing")) or state["input"] in ("aux", "aux2", "usb")
        if _auto.tick(now, int(c.get("minutes") or 0), bool(state["power"]), aktiv, bool(s.get("paused")), bool(c.get("pause_counts", True))):
            print("Automatisk standby: ingen lyd på", c.get("minutes"), "min", flush=True)
            _auto.idle_s = 0.0
            set_power(False)
    else:
        _auto.tick(now, 0, False, False)
    # Wrapped: lyttetid
    if wrapped_on():
        s = s or read_status()
        dt = 0.0 if not _wr_last["t"] else min(30.0, now - _wr_last["t"])
        _wr_last["t"] = now
        if s.get("playing") and state["power"]:
            _wrapped.listen(now, dt, s.get("input") or "", NAME)
    # nattlig backup kl. 03:xx
    b = plug_cfg("backup")
    lt = time.localtime(now)
    day = time.strftime("%Y-%m-%d", lt)
    if b["enabled"] and b.get("nightly") and lt.tm_hour == 3 and _backup["day"] != day:
        _backup["day"] = day
        threading.Thread(target=backup_to_storage, daemon=True).start()


def backup_extra_files():
    return {"homekit.state": os.path.join(HK_DIR, "homekit.state"), "homekit.pin": os.path.join(HK_DIR, "homekit.pin"),
            "wrapped.json": _wrapped.path, "history.json": HISTORY_FILE}


def make_backup(secrets_mode="exclude", passphrase="", include_files=True):
    dev = {"name": NAME, "id": device_id(), "product": PRODUCT, "version": VERSION, "board": BOARD}
    return _xmod.make_backup(state, dev, backup_extra_files() if include_files else None, secrets_mode, passphrase)


def backup_to_storage():
    """Nattlig backup: til SMB-delingen fra Radioopptak (mappen Skjold-backup/<navn>/) hvis den er satt opp, ellers lokalt."""
    try:
        b = plug_cfg("backup")
        pw = b.get("passphrase") or ""
        data = make_backup("encrypt" if pw else "exclude", pw)
        rc = plug_cfg("record")
        if rc.get("smb_share") and rec_smb_ensure():
            folder = os.path.join(_recmod.SMB_MNT, "Skjold-backup", _recmod.safe_name(NAME, 60)); where = "NAS"
        else:
            folder = os.path.join(os.path.dirname(STATE_FILE), "backup"); where = "lokalt"
        os.makedirs(folder, exist_ok=True)
        fn = os.path.join(folder, _xmod.backup_filename(NAME))
        with open(fn + ".tmp", "w") as fh:
            json.dump(data, fh)
        os.replace(fn + ".tmp", fn)
        _xmod.rotate_backups(folder, int(b.get("keep") or 14))
        _backup.update(last=time.time(), msg=f"Lagret {where}: {os.path.basename(fn)}")
        print("Backup:", _backup["msg"], flush=True)
    except Exception as e:
        _backup["msg"] = f"Feil: {e}"
        print("Backup feilet:", e, flush=True)


async def h_backup_get(r):
    """GET /api/backup?secrets=exclude|encrypt&pass=… → JSON-fil til nedlasting. ?info=1 gir bare status."""
    if r.query.get("info") == "1":
        return web.json_response({"last": _backup["last"], "msg": _backup["msg"], "cfg": plugins_payload()})
    mode = r.query.get("secrets", "exclude")
    try:
        data = make_backup("encrypt" if mode == "encrypt" else "exclude", r.query.get("pass", ""))
    except ValueError as e:
        return web.json_response({"error": str(e)}, status=400)
    fn = _xmod.backup_filename(NAME)
    return web.json_response(data, headers={"Content-Disposition": f'attachment; filename="{fn}"'})


async def h_backup_post(r):
    """POST /api/backup {"action":"now"} → ta backup til NAS/lokalt nå."""
    b = await r.json()
    if (b or {}).get("action") == "now":
        await asyncio.get_running_loop().run_in_executor(None, backup_to_storage)
        return web.json_response({"last": _backup["last"], "msg": _backup["msg"]})
    return web.json_response({"error": "ukjent handling"}, status=400)


async def h_restore(r):
    """POST /api/restore {"backup":{…}, "mode":"settings"|"all", "dry_run":bool, "passphrase":"…"}"""
    try:
        b = await r.json()
        backup = b.get("backup"); mode = "all" if b.get("mode") == "all" else "settings"
        prev = _xmod.preview_restore(state, backup, mode)
        if b.get("dry_run", True):
            return web.json_response({"preview": prev})
        written = _xmod.apply_restore(state, backup, mode, str(b.get("passphrase") or ""), backup_extra_files())
    except (ValueError, TypeError, KeyError) as e:
        return web.json_response({"error": str(e)}, status=400)
    state["presets"] = norm_presets(state["presets"] if isinstance(state["presets"], list) else [])
    save_state(); apply_settings(tuple((state.get("settings") or {}).keys())); dsp.update(); apply_volume(); changed()
    if any(w.startswith("homekit") for w in written):
        print("Gjenoppretting: HomeKit-paringer skrevet – starter HomeKit på nytt ved neste omstart", flush=True)
    return web.json_response({"ok": True, "preview": prev, "files": written})


async def h_wrapped(r):
    try:
        year = int(r.query.get("year") or time.localtime().tm_year)
    except ValueError:
        year = time.localtime().tm_year
    return web.json_response({**_wrapped.summary(year), "years": _wrapped.years(), "enabled": wrapped_on(), "name": NAME})


async def h_roon(r):
    if r.method == "POST":
        b = await r.json()
        a = (b or {}).get("action")
        try:
            if a == "install":
                _xmod.run_job("roon", ["sudo", "-n"] + _xmod.roon_install_cmd() if os.geteuid() != 0 else _xmod.roon_install_cmd())
            elif a in ("start", "stop", "restart"):
                _xmod.service_ctl(_xmod.ROON_UNIT, a)
            else:
                return web.json_response({"error": "ukjent handling"}, status=400)
        except ValueError as e:
            return web.json_response({"error": str(e)}, status=400)
    return web.json_response({**_xmod.roon_status(), "playing": _extras_roon["playing"], "input": "roon" in INPUTS})


async def h_plexamp(r):
    if r.method == "POST":
        b = await r.json()
        a = (b or {}).get("action")
        try:
            if a == "install":
                src = _src_tree()
                if not src:
                    raise ValueError("fant ikke pi/install_plex.sh (kildetreet) – kjør pi/update.sh én gang")
                _xmod.run_job("plex", ["bash", os.path.join(src, "pi", "install_plex.sh")], env={"KI_PLEX_SKIP_LOGIN": "1", "KI_AMP_NAME": NAME})
            elif a == "claim":
                inp = _xmod.plex_claim_input(b.get("code"), b.get("name") or plug_cfg("plexamp").get("name") or NAME)
                _xmod.service_ctl(_xmod.PLEX_UNIT, "stop")
                _xmod.run_job("plex_claim", _xmod.plex_claim_cmd(), stdin_text=inp, timeout=120)
            elif a in ("start", "stop", "restart"):
                _xmod.service_ctl(_xmod.PLEX_UNIT, a)
            else:
                return web.json_response({"error": "ukjent handling"}, status=400)
        except ValueError as e:
            return web.json_response({"error": str(e)}, status=400)
    return web.json_response({**_xmod.plex_status(), "input": "plex" in INPUTS, "playing": plex["playing"]})


FD_VARSEL, FD_GRENSE = 1500, 6000   # åpne filer/sockets: varsle i loggen, og start på nytt før alt stopper opp
_fd_sist = [0.0]


def fd_typer(pid="self"):
    """Åpne fildeskriptorer gruppert etter type: {"socket": 12, "anon_inode:[eventpoll]": 1, "/dev/null": 1, …}."""
    d = f"/proc/{pid}/fd"; ut = collections.Counter()
    for f in os.listdir(d):
        try:
            m = os.readlink(os.path.join(d, f))
        except OSError:
            continue
        ut[m.split(":[", 1)[0] if m.startswith("socket:") else m] += 1
    return dict(ut.most_common())


def _fd_vakt():
    """Lekker noe fildeskriptorer, skriv hva det er – og start tjenesten på nytt før den går tom (systemd starter den igjen)."""
    try:
        n = len(os.listdir("/proc/self/fd"))
    except OSError:
        return
    if n >= FD_GRENSE:
        print(f"For mange åpne filer ({n}): {dict(list(fd_typer().items())[:6])} – starter på nytt", flush=True)
        os._exit(3)
    if n >= FD_VARSEL and time.time() - _fd_sist[0] > 3600:
        _fd_sist[0] = time.time()
        print(f"Mange åpne filer ({n}): {dict(list(fd_typer().items())[:6])}", flush=True)


def _plugins_thread():
    n = 0
    while True:
        for f in (_sleep_tick, _nightcap_tick, _kids_tick):
            try: f()
            except Exception as e: print("Plugin:", f.__name__, e, flush=True)
        if n % 60 == 0:
            try: _fd_vakt()
            except Exception as e: print("Plugin: _fd_vakt", e, flush=True)
        if n % 5 == 0:
            for f in (_alarm_tick, _warm_tick, _watch_tick, _rec_tick, _mqtt_tick, _extras_tick, lambda: "audiobooks" in globals() and _abs_tick()):
                try: f()
                except Exception as e: print("Plugin:", f.__name__, e, flush=True)
        n += 1
        time.sleep(1)


def plugin_update(pid, body):
    if pid not in PLUGIN_BY_ID:
        raise KeyError(pid)
    src = PLUGIN_BY_ID[pid][2]
    if src != "skjold":
        raise ValueError("denne pluginen styres i Lyrion" if src == "lyrion" else "denne pluginen er ikke klar ennå")
    cfg = plug_cfg(pid)
    defaults = PLUGIN_BY_ID[pid][5]
    if "enabled" in body:
        if pid == "kids" and cfg["enabled"] and not body["enabled"] and cfg.get("pin") and str(body.get("pin_check", "")) != str(cfg["pin"]):
            raise ValueError("feil PIN")
        cfg["enabled"] = bool(body["enabled"])
    for k in defaults:
        if k not in body:
            continue
        v = body[k]
        if k in ("token", "secret", "password", "pin", "smb_password", "passphrase") and isinstance(v, str) and v.startswith("••••••"):
            continue   # maskert verdi sendt tilbake uendret
        if k in ("time", "start", "end") and not hhmm_ok(v):
            raise ValueError(f"{k} må være TT:MM")
        if k == "days":
            v = sorted({int(d) for d in v if 0 <= int(d) <= 6})
        if k in ("pause_counts", "nightly"):
            v = bool(v)
        if k == "keep":
            v = max(1, min(60, int(v)))
        if k == "passphrase":
            v = str(v or "")[:200]
            if v and len(v) < 6:
                raise ValueError("passfrasen må være minst 6 tegn")
        if k == "name":
            v = str(v or "")[:40]
        if k in ("volume", "max", "minutes", "preset", "fade", "port", "max_mb", "min_len"):
            v = int(v)
        if k == "min_len":
            v = max(20, min(900, v))
        if k in ("split", "keep_dupes", "keep_raw"):
            v = bool(v)
        if k == "fmt" and v not in ("mp3", "flac", "m4a"):
            raise ValueError("format må være mp3, flac eller m4a")
        if k == "smb_vers" and v not in ("auto", "3.1.1", "3.0", "2.1", "2.0", "1.0"):
            raise ValueError("ukjent SMB-versjon")
        if k in ("smb_share", "smb_sub", "smb_user", "smb_domain", "smb_password"):
            v = str(v or "")[:300]
        if k in ("tls", "discovery"):
            v = bool(v)
        if k == "bedtime" and v and not hhmm_ok(v):
            raise ValueError("leggetid må være TT:MM")
        if k == "inputs":
            v = [str(x) for x in v if str(x) in INPUTS]
        if k == "presets":
            v = sorted({int(x) for x in v if 1 <= int(x) <= PRESETS_MAX})
        if k == "schedules":
            v = [{"time": a["time"], "days": sorted({int(d) for d in a.get("days") or [] if 0 <= int(d) <= 6}), "minutes": max(1, min(240, int(a.get("minutes", 60)))),
                  "preset": int(a.get("preset") or 0), "url": str(a.get("url") or "")[:500], "on": bool(a.get("on", True))}
                 for a in (v or [])[:10] if hhmm_ok(a.get("time"))]
        if k == "filters":
            v = [{"f": float(f["f"]), "q": float(f.get("q", 4)), "g": max(-10.0, min(3.0, float(f["g"])))} for f in (v or [])[:8] if 40 <= float(f["f"]) <= 300]
        if k == "tilt":
            v = max(-3.0, min(3.0, float(v)))
        if k == "extra" and pid == "subwave":   # flere SUB/WAVE-stasjoner
            v = [{"name": str(x.get("name") or "")[:40], "url": str(x.get("url") or "").strip()[:300], "user": str(x.get("user") or "")[:100],
                  "password": str(x.get("password") or "")[:200], "image": _sw_img_ok(x.get("image"))} for x in (v or [])[:10] if isinstance(x, dict)]
        if k == "alarms":
            al = []
            for a in (v or [])[:10]:
                if not hhmm_ok(a.get("time")):
                    raise ValueError("alarmtid må være TT:MM")
                al.append({"time": a["time"], "days": sorted({int(d) for d in a.get("days") or [] if 0 <= int(d) <= 6}),
                           "preset": int(a.get("preset") or 0), "url": str(a.get("url") or "")[:500],
                           "volume": max(0, min(100, int(a.get("volume", 30)))), "fade": max(0, min(30, int(a.get("fade", 0) or 0))), "on": bool(a.get("on", True)),
                           "name": str(a.get("name") or "")[:24], "smart": bool(a.get("smart", False))})
            v = al
        if pid in ("xtc", "sync", "placement"):
            from skjold_sync import dspblocks
            v = dspblocks.sanitize(k, v)
        if pid == "speakers":
            v = speakers_sanitize(k, v)
        cfg[k] = v
    if pid in ("xtc", "sync", "placement"):
        _plug_save(pid, cfg)
    if pid in ("roomeq", "xtc", "sync", "speakers"):
        dsp.update()
    if pid == "record" and any(k.startswith("smb_") for k in body):
        _plug_save(pid, cfg)
        threading.Thread(target=rec_smb_ensure, kwargs={"force": True}, daemon=True).start()
    if pid == "sleep":
        if "minutes" in body and cfg["enabled"]:
            sleep_start(int(body["minutes"]))
        if not cfg["enabled"]:
            sleep_start(0)
    _plug_save(pid, cfg)
    return plugins_payload()


async def h_plugins_get(_r):
    return web.json_response(plugins_payload())


async def h_plugin_post(r):
    try:
        b = await r.json()
    except Exception:
        b = {}
    try:
        pid = r.match_info["pid"]
        delt = pid in _innmod.PLUGINS and not r.headers.get("X-Skjold-Peer") and isinstance(b, dict) \
            and any(k in b for k in _innmod.PLUGINS[pid][0])
        før = _delt_les(pid) if delt else None
        out = plugin_update(pid, b if isinstance(b, dict) else {})
        if delt and _delt_les(pid) != før:   # SUB/WAVE satt opp eller endret her: del med de andre Skjold-enhetene
            deling.endret([pid])
        return web.json_response(out)
    except KeyError:
        return web.json_response({"error": "ukjent plugin"}, status=404)
    except (ValueError, TypeError) as e:
        return web.json_response({"error": str(e)}, status=400)


# ---------- avspillingskontroll (AirPlay via Shairport Sync D-Bus, Bluetooth via BlueZ AVRCP) ----------
TRANSPORT = {"play", "pause", "playpause", "next", "previous", "stop"}
SPS = ("org.gnome.ShairportSync", "/org/gnome/ShairportSync", "org.gnome.ShairportSync.RemoteControl")
SPS_CMD = {"play": "Play", "pause": "Pause", "playpause": "PlayPause", "next": "Next", "previous": "Previous", "stop": "Stop"}
BT_CMD = {"play": "Play", "pause": "Pause", "next": "Next", "previous": "Previous", "stop": "Stop"}


def _busctl(*args):
    r = subprocess.run(["busctl", "--system", *args], capture_output=True, text=True, timeout=4)
    if r.returncode != 0:
        raise RuntimeError((r.stderr or r.stdout).strip() or "busctl feilet")
    return r.stdout


def _bt_player():
    out = _busctl("tree", "--list", "org.bluez")
    players = [l.strip() for l in out.splitlines() if re.search(r"/dev_[0-9A-F_]+/player\d+$", l.strip())]
    if not players:
        raise RuntimeError("ingen Bluetooth-enhet med avspillingskontroll tilkoblet")
    return players[0]


def transport(action):
    if state["input"] == "radio":
        if action == "next" and subwave_playing():   # SUB/WAVE: «neste» hopper over låten på stasjonen, bytter ikke kanal
            if not subwave_skip():
                raise RuntimeError("For å hoppe over låter på SUB/WAVE trenger Skjold admin-passordet: Integrasjoner → SUB/WAVE → Admin")
            return
        if action in ("next", "previous"):
            step_preset(1 if action == "next" else -1); return
        lyr.cmd({"play": ["play"], "pause": ["pause", "1"], "playpause": ["pause"], "stop": ["stop"]}[action])
        if action == "play" and lyr.info.get("mode") == "stop" and state["preset"]:
            play_preset(state["preset"])
        return
    st = read_status()
    if state["input"] == "spotify" or st.get("source") == "spotify":
        if action in ("pause", "stop") or (action == "playpause" and spotify["playing"]):
            spotify_stop(); return
        raise RuntimeError("Spotify styres fra Spotify-appen (librespot har ingen fjernstyring)")
    if state["input"] == "plex" or st.get("source") == "plex":
        if not plex_cmd(action):
            raise RuntimeError("Plex-spilleren svarer ikke – styr den fra Plexamp-appen")
        plex.update(playing=action in ("play", "next", "previous") or (action == "playpause" and not plex["playing"]),
                    paused=action in ("pause",) or (action == "playpause" and plex["playing"]))
        return
    src = st.get("source") or ("bt" if state["input"] == "bt" else "airplay")
    if src == "bt" or state["input"] == "bt":
        if action == "playpause":
            action = "pause" if st.get("playing") else "play"
        _busctl("call", "org.bluez", _bt_player(), "org.bluez.MediaPlayer1", BT_CMD[action])
    else:
        _busctl("call", SPS[0], SPS[1], SPS[2], SPS_CMD[action])


_net_cache = {"t": 0.0, "v": {"ip": "", "ssid": "", "dbm": None}, "busy": False}

# AirPlay-volumet speiles til iPhone/Mac: endres volumet på Skjold (Touch, appen, knotten, HA …) mens AirPlay spiller,
# flyttes glideren på telefonen også. shairport-sync sender det over DACP (D-Bus SetAirplayVolume, −30…0 dB).
# Samme lineære skala som pvol → /api/volume i oled_display.py, så verdien som kommer tilbake er den samme (ingen sløyfe).
_ap_vol = {"fra_ap": None}
AP_MAKS_HOPP = int(os.environ.get("KI_AMP_AIRPLAY_MAX_STEP", "12"))   # største volumhopp opp fra AirPlay i ett steg


def airplay_db(v):
    v = max(0, min(100, int(v)))
    return -144.0 if v == 0 else round(v * 30 / 100 - 30, 2)


def _airplay_vol_sync():
    sist, endret, venter = state["volume"], 0.0, False
    while True:
        time.sleep(0.25)
        try:
            cur = state["volume"]
            if cur != sist:
                sist, endret, venter = cur, time.time(), True
            if not venter or time.time() - endret < 0.35:
                continue
            venter = False
            if cur == _ap_vol["fra_ap"]:
                continue
            st = read_status()
            if not (state["input"] == "airplay" or (state["auto_input"] and st.get("source") == "airplay")) or not st.get("playing"):
                continue
            _busctl("call", SPS[0], SPS[1], SPS[2], "SetAirplayVolume", "d", str(airplay_db(cur)))
            _ap_vol["fra_ap"] = cur
        except Exception as e:
            print("AirPlay-volum til telefonen:", str(e)[:120], flush=True)
            time.sleep(30)   # eldre shairport-sync uten SetAirplayVolume: ikke mas


if HW or os.path.exists("/etc/shairport-sync.conf"):
    threading.Thread(target=_airplay_vol_sync, daemon=True).start()


def net_info():
    """IP, Wi-Fi-navn og signal (dBm) for systemsiden på skjermen. Hurtigbufret i 30 s.
    read_status() kaller denne i hendelsesløkka (SSE hvert 0,25 s): iwgetid/nmcli kan bruke flere sekunder, så de
    kjøres i en egen tråd, og svaret er forrige verdi til den er ferdig."""
    if time.time() - _net_cache["t"] >= 30 and not _net_cache.get("busy"):
        _net_cache["busy"] = True
        _net_cache["t"] = time.time()
        threading.Thread(target=_net_refresh, daemon=True).start()
    return _net_cache["v"]


def _har_wifi():
    try:
        return any(os.path.isdir(f"/sys/class/net/{n}/wireless") for n in os.listdir("/sys/class/net"))
    except OSError:
        return True


def _net_refresh():
    try:
        _net_cache["v"] = _net_read()
    except Exception as e:
        print("Nettinfo:", e, flush=True)
    finally:
        _net_cache.update(t=time.time(), busy=False)


def _net_read():
    ip, ssid, dbm = _local_ip(), "", None
    wifi = _har_wifi()   # PC/Proxmox-LXC med kabel: ingen Wi-Fi å spørre om
    try:
        if wifi:
            r = subprocess.run(["iwgetid", "-r"], capture_output=True, text=True, timeout=2)
            ssid = r.stdout.strip()
    except Exception:
        pass
    if wifi and not ssid:
        try:   # --rescan no: ellers kan nmcli starte et nytt Wi-Fi-søk (flere sekunder) hver gang
            r = subprocess.run(["nmcli", "-t", "-f", "ACTIVE,SSID", "device", "wifi", "list", "--rescan", "no"],
                               capture_output=True, text=True, timeout=3)
            ssid = next((ln.split(":", 1)[1] for ln in r.stdout.splitlines() if ln.startswith("yes:")), "")
        except Exception:
            pass
    try:
        for ln in open("/proc/net/wireless").read().splitlines()[2:]:
            f = ln.split()
            if len(f) > 3:
                dbm = int(float(f[3].rstrip(".")))
                break
    except Exception:
        pass
    return {"ip": "" if ip == "127.0.0.1" else ip, "ssid": ssid, "dbm": dbm}


def _local_ip():
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect(("10.255.255.255", 1)); return s.getsockname()[0]
    except Exception:
        return "127.0.0.1"
    finally:
        s.close()


# ---------- Skjold-hjem: sky-relé (docs/SKJOLD_HJEM.md) ----------
# Én WebSocket ut til skyen (Cloudflare Worker «skjold-hjem»). Skyen sender forespørsler («req») som besvares mot eget API
# på 127.0.0.1, eller – når denne enheten er aktiv hovedenhet og «til» er en annen enhet – mot den enheten på LAN-et
# (funnet via mDNS). Nøkkelen ligger bare i sky.json (0600) og vises aldri i API-et.
SKY_FILE = os.environ.get("KI_AMP_SKY_FILE", os.path.join(os.path.dirname(STATE_FILE), "sky.json"))
SKY_URL = os.environ.get("KI_AMP_SKY_URL", "https://hjem.skjold-lab.com").rstrip("/")
# Ikke med i et hjem: si fra til Skjold-hjem, så en enhet i et hjem på samme internettlinje kan melde oss inn (=0: av)
SKY_OPPDAG = os.environ.get("KI_AMP_SKY_OPPDAG", "1") != "0"


def _privat_ip(ip):
    """Privat IPv4-adresse (10/8, 172.16/12, 192.168/16) – bare slike leveres koblingskoder til."""
    try:
        import ipaddress
        a = ipaddress.ip_address(str(ip or ""))
        return a.version == 4 and a.is_private and not a.is_loopback and not a.is_link_local
    except ValueError:
        return False
SKY_AUTO = os.environ.get("KI_AMP_SKY_AUTO", "1") != "0"   # la en enhet på samme nett melde denne inn i sitt sted
SKY_PING_S = 20          # ping hvert 20. s (skyen kobler fra etter 45 s uten livstegn)
SKY_STILLE_S = 60        # ingen melding fra skyen på så lenge ⇒ ny tilkobling
SKY_MAX_BODY = 700_000   # Cloudflare tillater 1 MiB per WebSocket-melding; base64 gir +33 %
# Svar med innlogginger (tokens) gis bare på hjemmenettet, aldri gjennom reléet
SKY_BARE_LOKALT = {"/api/musikk/app", "/api/delt", "/api/musikk/episode", "/api/musikk/logginn"}
SKY_HOP = {"host", "connection", "content-length", "transfer-encoding", "keep-alive", "upgrade", "te", "trailer",
           "proxy-authorization", "proxy-connection"}


class SkyFeil(Exception):
    def __init__(self, melding, status=400):
        super().__init__(melding); self.status = status


class LanPeers:
    """Andre Skjold-enheter på LAN-et (mDNS _kipultamp._tcp). python3-zeroconf (kun søk, ingen annonsering – den gjør
    avahi), ellers «avahi-browse» hvert 30. s. Kjører i egen tråd; `peers` byttes ut atomisk: id → {id,navn,ip,port,produkt}."""
    TYPE = "_kipultamp._tcp.local."

    def __init__(self, own_id):
        self.own_id, self.peers, self._zc, self._navn = own_id, {}, None, {}

    def start(self):
        threading.Thread(target=self._run, daemon=True, name="sky-lan").start()

    def _sett(self, navn, info):
        p = dict(self.peers)
        if info and info.get("id") and info["id"] != self.own_id:
            self._navn[navn] = info["id"]; p[info["id"]] = info
        elif navn in self._navn:
            p.pop(self._navn.pop(navn), None)
        self.peers = p

    def _run(self):
        try:
            from zeroconf import Zeroconf, ServiceBrowser, ServiceStateChange
        except Exception:
            return self._avahi_loop()
        try:
            self._zc = Zeroconf()

            def endring(zeroconf, service_type, name, state_change):
                if state_change is ServiceStateChange.Removed:
                    self._sett(name, None); return
                threading.Thread(target=self._los, args=(zeroconf, service_type, name), daemon=True).start()
            ServiceBrowser(self._zc, self.TYPE, handlers=[endring])
        except Exception as e:
            print("sky: mDNS-søk (zeroconf) feilet, bruker avahi-browse:", repr(e), flush=True)
            self._avahi_loop()

    def _los(self, zc, typ, name):
        try:
            info = zc.get_service_info(typ, name, 3000)
            if not info:
                return
            props = {(k.decode() if isinstance(k, bytes) else k): (v.decode() if isinstance(v, bytes) else (v or ""))
                     for k, v in (info.properties or {}).items()}
            ips = [a for a in info.parsed_addresses() if ":" not in a]
            if ips:
                self._sett(name, {"id": props.get("id", ""), "navn": props.get("name", name.split(".")[0]), "ip": ips[0],
                                  "port": info.port, "produkt": props.get("product", "")})
        except Exception as e:
            print("sky: mDNS-oppslag feilet:", repr(e), flush=True)

    @staticmethod
    def parse_avahi(text, own_id=""):
        """Tolker `avahi-browse -rpt _kipultamp._tcp` (linjer «=;iface;proto;navn;type;domene;vert;adresse;port;txt»)."""
        ut = {}
        for line in text.splitlines():
            f = line.split(";")
            if len(f) < 10 or f[0] != "=" or f[2] != "IPv4":
                continue
            txt = dict(kv.split("=", 1) for kv in re.findall(r'"([^"]*)"', ";".join(f[9:])) if "=" in kv)
            pid = txt.get("id", "")
            if pid and pid != own_id and pid not in ut:
                navn = re.sub(r"\\(\d{3})", lambda m: chr(int(m.group(1))), f[3])
                ut[pid] = {"id": pid, "navn": txt.get("name", navn), "ip": f[7], "port": int(f[8]), "produkt": txt.get("product", "")}
        return ut

    def _avahi_loop(self):
        while True:
            try:
                r = subprocess.run(["avahi-browse", "-rpt", "_kipultamp._tcp"], capture_output=True, text=True, timeout=15)
                self.peers = self.parse_avahi(r.stdout, self.own_id)
            except FileNotFoundError:
                print("sky: verken zeroconf eller avahi-browse – LAN-videresending av", flush=True); return
            except Exception as e:
                print("sky: avahi-browse feilet:", repr(e), flush=True)
            time.sleep(30)

    def close(self):
        if self._zc:
            try:
                self._zc.close()
            except Exception:
                pass


class Sky:
    def __init__(self, path=SKY_FILE, url=SKY_URL, local=None, ident=None, info=None, lan=None):
        self.path, self.default_url = path, url
        self.local = local or f"http://127.0.0.1:{PORT}"
        self.ident = ident or device_id()
        self.info = info or (lambda: {"navn": NAME, "produkt": PRODUCT, "versjon": VERSION})
        self.lan = lan if lan is not None else LanPeers(self.ident)
        self.naboer = {}   # fra skyen: Skjold-enhetene i samme hjem med LAN-adresse
        self.cfg = self._les()
        self.tilkoblet, self.aktiv, self.hoved, self.sist_feil = False, None, None, ""
        self._ws, self._wake, self._http, self._subs = None, None, None, {}
        self._send_lock = None
        self._flytt_oppgave = None

    # --- lagring ---
    def _les(self):
        try:
            with open(self.path) as fh:
                c = json.load(fh)
            return c if all(c.get(k) for k in ("url", "sted", "id", "noekkel")) else {}
        except (OSError, ValueError):
            return {}

    def _skriv(self, cfg):
        d = os.path.dirname(self.path)
        if d:
            os.makedirs(d, exist_ok=True)
        tmp = self.path + ".tmp"
        fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
        with os.fdopen(fd, "w") as fh:
            json.dump(cfg, fh)
        os.chmod(tmp, 0o600)
        os.replace(tmp, self.path)

    # --- status (aldri nøkkelen) ---
    def status(self):
        return {"koblet": bool(self.cfg), "sted": self.cfg.get("sted"), "stedNavn": self.cfg.get("stedNavn"),
                "aktivHoved": self.aktiv, "erHoved": bool(self.cfg) and self.aktiv == self.cfg.get("id"),
                "tilkoblet": self.tilkoblet, "url": self.cfg.get("url") or self.default_url, "id": self.cfg.get("id") or self.ident,
                "feil": self.sist_feil or None}

    def kort(self):
        return {"koblet": bool(self.cfg), "sted": self.cfg.get("sted"), "erAktivHoved": self.status()["erHoved"]}

    # --- HTTP-klient ---
    def http(self):
        import aiohttp
        if self._http is None or self._http.closed:
            self._http = aiohttp.ClientSession()
        return self._http

    def _vekk(self):
        if self._wake:
            self._wake.set()
        if self._ws is not None and not self._ws.closed:
            asyncio.ensure_future(self._ws.close())

    async def kobl(self, kode, url=None):
        import aiohttp
        kode = re.sub(r"[\s-]", "", str(kode or "")).upper()
        if not re.fullmatch(r"[A-Z0-9]{6}", kode):
            raise SkyFeil("koden må ha seks tegn")
        base = (url or self.default_url).rstrip("/")
        i = self.info()
        try:
            async with self.http().post(base + "/enhet/kobl", json={"kode": kode, "id": self.ident, "navn": i.get("navn"),
                                                                     "produkt": i.get("produkt")},
                                        timeout=aiohttp.ClientTimeout(total=15)) as r:
                try:
                    data = await r.json(content_type=None)
                except ValueError:
                    data = {}
                if not isinstance(data, dict):
                    data = {}
                if r.status == 429:
                    raise SkyFeil("For mange forsøk. Vent før du lager en ny koblingskode.", 429)
                if r.status == 200 and not (data.get("sted") and data.get("noekkel")):
                    raise SkyFeil("Ufullstendig svar fra Skjold Cloud", 502)
                if r.status != 200:
                    raise SkyFeil((data or {}).get("feil") or f"skyen svarte {r.status}", 404 if r.status == 404 else 502)
        except SkyFeil:
            raise
        except asyncio.TimeoutError:
            raise SkyFeil("Skjold Cloud svarte ikke innen 15 sekunder. Kontroller nett og klokke på enheten.", 504)
        except Exception as e:
            raise SkyFeil(f"fikk ikke kontakt med skyen: {e}", 502)
        cfg = {"url": base, "sted": data["sted"], "stedNavn": data.get("stedNavn"), "id": self.ident, "noekkel": data["noekkel"]}
        self._skriv(cfg)
        self.cfg, self.sist_feil, self.aktiv = cfg, "", None
        self._vekk()
        if self is sky and musikk_link:
            musikk_link.sky_endret()
        return self.status()

    def koble_fra(self):
        try:
            os.remove(self.path)
        except FileNotFoundError:
            pass
        self.cfg, self.aktiv, self.hoved = {}, None, None
        self._vekk()
        if self is sky and musikk_link:
            musikk_link.sky_endret()
        return self.status()

    # --- WebSocket-løkka ---
    async def run(self):
        self._wake = asyncio.Event()
        self._send_lock = asyncio.Lock()
        pause = 2
        while True:
            if not self.cfg:
                # ikke med i et hjem: si fra til skyen at vi finnes (egen LAN-adresse). Står en enhet i et hjem på samme
                # internettlinje, leverer den en koblingskode til oss over LAN-et, og vi melder oss inn selv.
                self._wake.clear()
                if SKY_OPPDAG:
                    await self._oppdag()
                try:
                    await asyncio.wait_for(self._wake.wait(), 120 if SKY_OPPDAG else None)
                except asyncio.TimeoutError:
                    pass
                continue
            self._wake.clear()
            t0 = time.monotonic()
            try:
                await self._okt(dict(self.cfg))
                self.sist_feil = ""
            except asyncio.CancelledError:
                raise
            except Exception as e:
                self.sist_feil = str(e) or repr(e)
                if getattr(e, "status", None) == 401:
                    self.sist_feil = "skyen avviste enhetsnøkkelen – koble til på nytt"
                    pause = 60
            finally:
                self.tilkoblet, self._ws = False, None
                for t in list(self._subs.values()):
                    t.cancel()
                self._subs.clear()
            if time.monotonic() - t0 > 60:
                pause = 2   # var oppe en stund – prøv raskt igjen
            if self._wake.is_set():
                continue    # ny konfigurasjon (kobl/koble_fra)
            try:
                await asyncio.wait_for(self._wake.wait(), pause)
            except asyncio.TimeoutError:
                pass
            pause = min(60, pause * 2)

    async def _okt(self, cfg):
        url = re.sub(r"^http", "ws", cfg["url"]) + "/enhet/ws"
        ws = await asyncio.wait_for(self.http().ws_connect(url, headers={"Authorization": f"Bearer {cfg['id']}.{cfg['noekkel']}"},
                                                           autoping=True, max_msg_size=4 * 1024 * 1024), 20)
        self._ws, self.tilkoblet, self.sist_feil = ws, True, ""
        print(f"sky: tilkoblet {cfg['url']} (sted {cfg['sted']})", flush=True)
        pinger = asyncio.create_task(self._pinger(ws))
        try:
            import aiohttp
            while True:
                try:
                    msg = await ws.receive(timeout=SKY_STILLE_S)
                except asyncio.TimeoutError:
                    raise RuntimeError("ingen livstegn fra skyen")
                if msg.type != aiohttp.WSMsgType.TEXT:
                    if msg.type in (aiohttp.WSMsgType.CLOSE, aiohttp.WSMsgType.CLOSED, aiohttp.WSMsgType.CLOSING, aiohttp.WSMsgType.ERROR):
                        if ws.close_code and ws.close_code >= 4000:
                            raise RuntimeError(f"skyen lukket tilkoblingen ({ws.close_code})")
                        return
                    continue
                try:
                    m = json.loads(msg.data)
                except ValueError:
                    continue
                self._melding(m)
        finally:
            pinger.cancel()
            if not ws.closed:
                await ws.close()

    def _melding(self, m):
        t = m.get("t")
        if t == "ping":
            asyncio.create_task(self._send_raw('{"t":"pong"}'))
        elif t == "rolle":
            self.aktiv, self.hoved = m.get("aktiv"), m.get("hoved")
        elif t == "req":
            asyncio.create_task(self._req(m))
        elif t == "sub" and m.get("rid"):
            self._subs[m["rid"]] = asyncio.create_task(self._sub(m))
        elif t == "unsub":
            task = self._subs.pop(m.get("rid"), None)
            if task:
                task.cancel()
        elif t == "inviter":
            asyncio.create_task(self._inviter(m))
        elif t == "flytt":   # enheten er flyttet til et annet hjem (docs/HJEM-FAMILIE-KONTRAKT.md, punkt 3)
            self._flytt_oppgave = asyncio.create_task(self._flytt(m))
        elif t == "naboer":   # Skjold-enhetene i samme hjem med LAN-adresse (også på andre nett/VLAN enn dette)
            eg = self.cfg.get("id") or self.ident
            self.naboer = {str(e["id"]): {"id": str(e["id"]), "navn": str(e.get("navn") or ""), "ip": str(e["ip"]), "port": int(e.get("port") or 8765),
                                          "produkt": str(e.get("produkt") or "")}
                           for e in (m.get("enheter") or []) if isinstance(e, dict) and e.get("id") and e.get("ip") and str(e["id"]) != eg}

    async def _flytt(self, m):
        """Skyen har flyttet enheten til et annet sted og sendt en koblingskode der. Vi kobler oss til med koden
        (samme som vanlig kobling). kobl() skriver ny sky.json bare når skyen svarer OK, og lukker så økten, så run()
        kobler til det nye stedet med den nye nøkkelen. Feiler det, beholder vi den gamle konfigurasjonen."""
        kode, navn = str(m.get("kode") or ""), str(m.get("stedNavn") or "")
        print(f"sky: flytter enheten til {navn or 'et annet sted'}", flush=True)
        try:
            await self.kobl(kode, self.cfg.get("url"))
        except asyncio.CancelledError:
            raise
        except Exception as e:
            print(f"sky: flytting til {navn or 'det nye stedet'} feilet, beholder gammelt sted: {e}", flush=True)
            return False
        print(f"sky: flyttet til {self.cfg.get('stedNavn') or navn} (sted {self.cfg.get('sted')})", flush=True)
        return True

    async def _oppdag(self):
        import aiohttp
        i = self.info()
        try:
            meg = {"ip": _local_ip(), "port": PORT}
            async with self.http().post(self.default_url.rstrip("/") + "/enhet/oppdag",
                                        json={"id": self.ident, "navn": i.get("navn"), "produkt": i.get("produkt"), "meg": meg},
                                        timeout=aiohttp.ClientTimeout(total=10)) as r:
                await r.read()
        except asyncio.CancelledError:
            raise
        except Exception:
            pass

    async def _inviter(self, m):
        """Skyen ber oss levere en koblingskode til en Skjold-enhet på LAN-et som ikke er med i stedet ennå.
        Enheten melder seg så inn selv. Vi rører ikke enheter som alt er koblet til et sted (heller ikke eldre
        programvare som ikke kjenner «auto»), og bare enheter mDNS har funnet."""
        import aiohttp
        til, kode = str(m.get("til") or ""), str(m.get("kode") or "")
        base = self._maal(til)
        if not base and _privat_ip(m.get("ip")):   # enhet på samme internettlinje, men et annet nett/VLAN (fra skyen)
            base = f"http://{m['ip']}:{max(1, min(65535, int(m.get('port') or PORT)))}"
        if not base or base == self.local or not re.fullmatch(r"[A-Z0-9]{6}", kode):
            return False
        try:
            async with self.http().get(base + "/api/sky", timeout=aiohttp.ClientTimeout(total=6)) as r:
                st = await r.json(content_type=None) if r.status == 200 else None
            if not isinstance(st, dict) or st.get("koblet") or (st.get("id") and st.get("id") != til):
                return False
            async with self.http().post(base + "/api/sky", json={"kode": kode, "auto": True, "url": self.cfg.get("url")},
                                        timeout=aiohttp.ClientTimeout(total=25)) as r:
                ok = r.status == 200
            print(f"sky: {'meldte inn' if ok else 'fikk ikke meldt inn'} {til} i stedet", flush=True)
            return ok
        except asyncio.CancelledError:
            raise
        except Exception as e:
            print(f"sky: nådde ikke {til} for innmelding: {e}", flush=True)
            return False

    def _hei(self):
        i = self.info()
        lan = sorted(self.lan.peers.values(), key=lambda p: p.get("id", "")) if self.lan else []
        try:
            meg = {"ip": _local_ip(), "port": PORT}
        except Exception:
            meg = None
        return {"t": "hei", "id": self.cfg.get("id") or self.ident, "navn": i.get("navn"), "produkt": i.get("produkt"),
                "versjon": i.get("versjon"), "lan": lan, "meg": meg}

    async def _pinger(self, ws):
        """«hei» ved tilkobling og når LAN-lista endres; ping hvert 20. s."""
        sist_hei, neste_ping = None, time.monotonic() + SKY_PING_S
        while not ws.closed:
            hei = self._hei()
            if hei != sist_hei:
                await self._send(hei); sist_hei = hei
            if time.monotonic() >= neste_ping:
                await self._send_raw('{"t":"ping"}'); neste_ping = time.monotonic() + SKY_PING_S
            await asyncio.sleep(2)

    async def _send_raw(self, tekst):
        ws = self._ws
        if ws is None or ws.closed:
            return False
        try:
            async with self._send_lock:
                await ws.send_str(tekst)
            return True
        except Exception:
            return False

    async def _send(self, obj):
        return await self._send_raw(json.dumps(obj, separators=(",", ":")))

    def _maal(self, til):
        """Basis-URL for forespørselen: eget API, eller en LAN-enhet (bare de mDNS har funnet – ingen vilkårlige adresser)."""
        if not til or til == self.ident or til == self.cfg.get("id"):
            return self.local
        p = (self.lan.peers if self.lan else {}).get(til)
        if p and p.get("ip") and p.get("port"):
            return f"http://{p['ip']}:{int(p['port'])}"
        return None

    @staticmethod
    def _sjekk_sti(m, p):
        if not p.startswith("/api/") or ".." in p or "\x00" in p:
            return "bare /api/* kan nås via skyen"
        if p.split("?")[0].rstrip("/") == "/api/sky" and m != "GET":
            return "skykobling kan bare endres lokalt"
        if p.split("?")[0].rstrip("/") in SKY_BARE_LOKALT:
            return "innlogginger kan bare hentes på hjemmenettet"
        return None

    async def _req(self, m):
        import aiohttp
        import base64
        rid, metode, p = m.get("rid"), str(m.get("m") or "GET").upper(), str(m.get("p") or "/")

        def feil(s, tekst):
            return {"t": "res", "rid": rid, "s": s, "h": {"content-type": "application/json"},
                    "b": base64.b64encode(json.dumps({"feil": tekst}).encode()).decode()}
        hindring = self._sjekk_sti(metode, p)
        base = self._maal(m.get("til"))
        if hindring:
            res = feil(403, hindring)
        elif base is None:
            res = feil(502, f"finner ikke {m.get('til')} på LAN-et")
        else:
            try:
                body = base64.b64decode(m["b"]) if m.get("b") else None
                h = {k: v for k, v in (m.get("h") or {}).items() if k.lower() not in SKY_HOP}
                async with self.http().request(metode, base + p, data=body, headers=h, allow_redirects=False,
                                               timeout=aiohttp.ClientTimeout(total=20)) as r:
                    data = await r.read()
                    if len(data) > SKY_MAX_BODY:
                        res = feil(413, "svaret er for stort for reléet")
                    else:
                        hh = {k.lower(): v for k, v in r.headers.items()
                              if k.lower() in ("content-type", "cache-control", "etag", "last-modified")}
                        res = {"t": "res", "rid": rid, "s": r.status, "h": hh, "b": base64.b64encode(data).decode()}
            except Exception as e:
                res = feil(502, f"{type(e).__name__}: {e}")
        await self._send(res)

    async def _sub(self, m):
        import aiohttp
        rid, p = m.get("rid"), str(m.get("p") or "/api/events")
        base = self._maal(m.get("til"))
        avsluttet = False
        try:
            if base is None or self._sjekk_sti("GET", p):
                return
            async with self.http().get(base + p, timeout=aiohttp.ClientTimeout(total=None, sock_connect=10, sock_read=None),
                                       headers={"Accept": "text/event-stream"}) as r:
                if r.status != 200:
                    return
                async for line in r.content:
                    line = line.decode("utf-8", "replace").rstrip("\r\n")
                    if line.startswith("data:"):
                        await self._send({"t": "ev", "rid": rid, "d": line[5:].lstrip(" ")})
        except asyncio.CancelledError:
            avsluttet = True   # unsub / frakobling – ikke svar
            raise
        except Exception as e:
            print("sky: SSE-relé feilet:", repr(e), flush=True)
        finally:
            self._subs.pop(rid, None)
            if not avsluttet:
                await self._send({"t": "res", "rid": rid, "s": 204})   # strømmen tok slutt ⇒ skyen lukker for klienten

    async def close(self):
        if self._http is not None and not self._http.closed:
            await self._http.close()


sky = Sky(lan=False)   # LAN-søket startes i on_startup (ikke ved import / i tester)


# ---------- Skjold Musikk: delt oppsett med enhetene og Skjold-appen (pi/skjold_musikk.py) ----------
# Enheten finner Musikk via Skjold Cloud (tjenestetoken) eller innloggingen Skjold-appen ga den, låner Podme-innloggingen
# derfra og melder seg selv og Lyrion til Musikk. Skjold-appen henter adressen og en innlogging herfra.
def _musikk_info():
    try:
        base = f"http://{_local_ip()}:{PORT}"
    except Exception:
        base = ""
    return {"navn": effective_name(), "base": base, "lyrion": f"{lyr.host}:{lyr.port}" if getattr(lyr, "host", None) else ""}


try:
    import skjold_musikk as _musikkmod
    musikk_link = _musikkmod.Musikk(os.path.join(os.path.dirname(STATE_FILE), "musikk.json"), sky=lambda: sky.cfg, info=_musikk_info,
                                    endret=lambda: deling.endret(["musikk"]))
except Exception as e:   # gammel installasjon uten modulen
    print("Skjold Musikk-koblingen er ikke tilgjengelig:", e, flush=True)
    _musikkmod, musikk_link = None, None


async def h_musikk(r):
    """GET /api/musikk → status (aldri tokens). POST {url, token} → bruk denne innloggingen (fra Skjold-appen eller
    web-UI-et; deles med de andre enhetene). POST {glem: true} → glem den (Skjold Cloud brukes da, hvis enheten er i et hjem).
    POST {hei: true} → let etter Musikk nå."""
    if musikk_link is None:
        return web.json_response({"available": False, "error": "skjold_musikk mangler (kjør pi/update.sh)"})
    loop = asyncio.get_running_loop()
    if r.method == "POST":
        try:
            b = await r.json()
        except Exception:
            b = {}
        if not isinstance(b, dict):
            return web.json_response({"error": "forventer et objekt"}, status=400)
        try:
            if b.get("glem"):
                await loop.run_in_executor(None, lambda: musikk_link.sett("", ""))
            elif "url" in b:
                fra = str(b.get("fra") or "app")[:20]
                await loop.run_in_executor(None, lambda: musikk_link.sett(str(b.get("url") or ""), str(b.get("token") or ""), fra))
        except _musikkmod.MusikkFeil as e:
            return web.json_response({"error": str(e)}, status=e.status)
        await loop.run_in_executor(None, musikk_link.hei)
    return web.json_response({"available": True, **musikk_link.status()})


async def h_musikk_app(r):
    """POST /api/musikk/app {navn} → {url, token, kilde, navn}: Skjold-appen setter opp Skjold Musikk av seg selv.
    Bare på hjemmenettet (reléet stenger stien). Svaret lagres ikke i mellomlager."""
    if musikk_link is None:
        return web.json_response({"error": "skjold_musikk mangler"}, status=404)
    try:
        b = await r.json()
    except Exception:
        b = {}
    navn = str((b or {}).get("navn") or "Skjold-appen")[:40] if isinstance(b, dict) else "Skjold-appen"
    try:
        out = await asyncio.get_running_loop().run_in_executor(None, lambda: musikk_link.app_innlogging(navn))
    except _musikkmod.MusikkFeil as e:
        return web.json_response({"error": str(e)}, status=e.status if 400 <= e.status < 600 else 502)
    return web.json_response({**out, "enhet": effective_name()}, headers={"Cache-Control": "no-store"})


# ---------- Skjold Musikk som musikktjeneste på skjermen (Skjold Touch og web-appen på enheten) ----------
# Enheten er mellomledd: nettleseren spør her, enheten spør Musikk med innloggingen sin. Ingen tokens til nettleseren.
def _musikk_feil(e):
    st = getattr(e, "status", 502)
    return web.json_response({"error": str(e)}, status=st if 400 <= st < 600 else 502)


async def h_musikk_bib(r):
    """GET /api/musikk/bib/<sti>?… → svaret fra Musikk (/api/<sti>): home, playlists, albums/<id>, artists/<id>, search,
    favorites, podcasts, podcasts/feed|top|search."""
    if musikk_link is None:
        return web.json_response({"error": "skjold_musikk mangler"}, status=404)
    sti = "/api/" + r.match_info.get("sti", "").strip("/")
    try:
        j = await asyncio.get_running_loop().run_in_executor(None, lambda: musikk_link.les(sti, r.query_string))
    except _musikkmod.MusikkFeil as e:
        return _musikk_feil(e)
    return web.json_response(j, headers={"Cache-Control": "no-store"})


async def h_musikk_omslag(r):
    """GET /api/musikk/omslag?id=<cover-id eller bildeadresse>&s=300 → bildet (via Musikk, med innloggingen her)."""
    if musikk_link is None:
        return web.Response(status=404)
    try:
        s = int(r.query.get("s") or 300)
    except ValueError:
        s = 300
    try:
        typ, data = await asyncio.get_running_loop().run_in_executor(None, lambda: musikk_link.bilde(r.query.get("id", ""), s))
    except _musikkmod.MusikkFeil as e:
        return web.Response(status=e.status if 400 <= e.status < 600 else 502)
    return web.Response(body=data, content_type=typ.split(";")[0], headers={"Cache-Control": "private, max-age=86400"})


async def h_musikk_lyd(r):
    """POST /api/musikk/lyd {tracks:[{id,title,artist}]} → {items:[{id, url, title, bilde?}]}: lydadressene Lyrion
    spiller (lydtoken, bare lyd) og omslaget som full adresse til denne enheten (for «Spilles nå» i alle klientene)."""
    if musikk_link is None:
        return web.json_response({"error": "skjold_musikk mangler"}, status=404)
    try:
        b = await r.json()
    except Exception:
        b = {}
    spor = (b or {}).get("tracks") if isinstance(b, dict) else None
    if not isinstance(spor, list):
        return web.json_response({"error": "forventer tracks"}, status=400)
    try:
        items = await asyncio.get_running_loop().run_in_executor(None, lambda: musikk_link.lyd(spor))
    except _musikkmod.MusikkFeil as e:
        return _musikk_feil(e)
    try:
        egen = f"http://{_local_ip()}:{PORT}"
    except Exception:
        egen = ""
    cover = {str(t.get("id")): str(t.get("coverId") or "") for t in spor if isinstance(t, dict)}
    for it in items:
        c = cover.get(it["id"], "")
        if c and egen:
            it["bilde"] = f"{egen}/api/musikk/omslag?id={urllib.parse.quote(c, safe='')}&s=600"
    return web.json_response({"items": items}, headers={"Cache-Control": "no-store"})


async def h_musikk_episode(r):
    """POST /api/musikk/episode {url} → {url}: lydadressen til en podkastepisode fra Musikk. Bare på hjemmenettet."""
    if musikk_link is None:
        return web.json_response({"error": "skjold_musikk mangler"}, status=404)
    try:
        b = await r.json()
    except Exception:
        b = {}
    try:
        u = await asyncio.get_running_loop().run_in_executor(None, lambda: musikk_link.episode(str((b or {}).get("url") or "") if isinstance(b, dict) else ""))
    except _musikkmod.MusikkFeil as e:
        return _musikk_feil(e)
    return web.json_response({"url": u}, headers={"Cache-Control": "no-store"})


async def h_musikk_logginn(r):
    """POST /api/musikk/logginn {url, bruker, passord, kode?} → status, eller {tofaktor: true}. «Koble til Skjold Musikk»
    på skjermen. Passordet lagres ikke; enheten husker bare innloggingen Musikk gir (og deler den som før)."""
    if musikk_link is None:
        return web.json_response({"error": "skjold_musikk mangler"}, status=404)
    try:
        b = await r.json()
    except Exception:
        b = {}
    if not isinstance(b, dict):
        return web.json_response({"error": "forventer et objekt"}, status=400)
    loop = asyncio.get_running_loop()
    try:
        if b.get("nett"):
            data = await loop.run_in_executor(None, lambda: musikk_link.nettlogin(str(b.get("url") or ""), str(b.get("id") or "")))
            return web.json_response(data, headers={"Cache-Control": "no-store"})
        ut = await loop.run_in_executor(None, lambda: musikk_link.logg_inn(str(b.get("url") or ""), str(b.get("bruker") or ""),
                                                                           str(b.get("passord") or ""), str(b.get("kode") or "")))
    except _musikkmod.MusikkFeil as e:
        return _musikk_feil(e)
    if ut.get("tofaktor"):
        return web.json_response({"tofaktor": True})
    await loop.run_in_executor(None, musikk_link.hei)
    return web.json_response({"available": True, **musikk_link.status()})


async def h_rom(_r):
    """Andre Skjold-enheter på LAN-et (mDNS) – brukes av Skjold Touch-skjermens romvelger."""
    peers = sorted((sky.lan.peers.values() if getattr(sky, "lan", None) else []), key=lambda p: str(p.get("navn") or ""))
    return web.json_response({"rom": [{"id": p.get("id"), "navn": p.get("navn"), "produkt": p.get("produkt"),
                                       "base": f"http://{p['ip']}:{int(p['port'])}"} for p in peers if p.get("ip") and p.get("port")]})


async def h_sky_get(_r):
    return web.json_response(sky.status())


async def h_sky_post(r):
    try:
        b = await r.json()
    except Exception:
        b = {}
    try:
        if b.get("koble_fra"):
            return web.json_response(sky.koble_fra())
        if b.get("kode"):
            # «auto»: en annen Skjold-enhet på nettet melder oss inn i sitt sted. Det skjer bare når vi ikke er med i
            # noe sted fra før, og kan slås av med KI_AMP_SKY_AUTO=0. En kode du taster selv går alltid gjennom.
            if b.get("auto") and (sky.cfg or not SKY_AUTO):
                grunn = "enheten er allerede koblet til et sted" if sky.cfg else "automatisk innmelding er slått av"
                return web.json_response({"error": grunn, "feil": grunn, **sky.status()}, status=409)
            return web.json_response(await sky.kobl(b["kode"], b.get("url")))
    except SkyFeil as e:
        return web.json_response({"error": str(e), "feil": str(e), **sky.status()}, status=e.status)
    return web.json_response({"error": "oppgi kode eller koble_fra"}, status=400)


# ---------- Intercom, låtgjenkjenning/vinylmodus, dørklokke, rutiner og trygg oppdatering (egne moduler) ----------
import skjold_intercom as _icmod      # noqa: E402
import skjold_recognize as _rcmod     # noqa: E402
import skjold_doorbell as _dbmod      # noqa: E402
import skjold_routines as _rtmod      # noqa: E402
FEAT_DIR = os.path.dirname(STATE_FILE)
FEAT_FILE = os.path.join(FEAT_DIR, "features.json")
FEAT_DEF = {"recognize": {"acoustid_key": "", "audd_token": "", "seconds": 12, "vinyl_aux": False, "vinyl_aux2": False,
                          "vinyl_usb": False, "vinyl_manual": False},
            "s1_hold": {"aux": "", "usb": ""}}
_feat = {"cfg": None, "last_hit": None, "vinyl": None}


def feat_cfg():
    if _feat["cfg"] is None:
        c = json.loads(json.dumps(FEAT_DEF))
        try:
            with open(FEAT_FILE) as fh:
                for k, v in json.load(fh).items():
                    if k in c and isinstance(v, dict):
                        c[k].update({kk: vv for kk, vv in v.items() if kk in c[k]})
        except Exception:
            pass
        _feat["cfg"] = c
    return _feat["cfg"]


def feat_save():
    os.makedirs(FEAT_DIR, exist_ok=True)
    with open(FEAT_FILE + ".tmp", "w") as fh:
        json.dump(feat_cfg(), fh)
    os.chmod(FEAT_FILE + ".tmp", 0o600)
    os.replace(FEAT_FILE + ".tmp", FEAT_FILE)


def feat_public():
    c = json.loads(json.dumps(feat_cfg()))
    for k in ("acoustid_key", "audd_token"):
        if c["recognize"].get(k):
            c["recognize"][k] = "••••••"
    return c


def _peer_liste():
    """Andre Skjold-enheter: mDNS på LAN-et, pluss enhetene i samme Skjold-hjem (skyen kjenner LAN-adressene deres,
    så de finnes også når de står på et annet nett/VLAN enn dette). id → {id, navn, ip, port, produkt}."""
    lan = getattr(sky, "lan", None)
    alle = dict(getattr(sky, "naboer", None) or {})
    alle.update(lan.peers if lan else {})
    return [p for p in alle.values() if p.get("ip") and p.get("port") and p.get("id") != device_id()]


def _peers():
    return [{"id": p.get("id"), "navn": p.get("navn"), "base": f"http://{p['ip']}:{int(p['port'])}"} for p in _peer_liste()]


# ---------- Grupper: spill det samme i flere rom (Lyrion-synk) ----------
# Lederen er enheten du styrer. Rommene i gruppen må spille fra samme Lyrion-server: bruker et rom en annen server,
# bes det om å koble spilleren sin til lederens server (/api/group/join) før det synkroniseres. Kilder som går via
# Lyrion (radio, Navidrome, YouTube Music, podkaster) følger gruppen; AirPlay, Blåtann og Spotify gjør det ikke.

def _peer_json(base, path, body=None, timeout=5):
    req = urllib.request.Request(base.rstrip("/") + path, data=None if body is None else json.dumps(body).encode(),
                                 method="GET" if body is None else "POST", headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.loads(r.read() or b"{}")


def _lms_players():
    try:
        return {str(p.get("playerid", "")).lower() for p in lyr.rpc(["players", 0, 100], player=False).get("players_loop", [])}
    except Exception:
        return set()


def group_followers():
    """Spillerne som er synket med denne (MAC-adresser), uten denne selv."""
    try:
        r = lyr.rpc(["status", "-", 1])
    except Exception:
        return set()
    ids = set()
    for k in ("sync_master", "sync_slaves"):
        ids |= {x.strip().lower() for x in str(r.get(k) or "").split(",") if x.strip()}
    ids.discard(lyr.player)
    return ids


def group_set(bases):
    """Gjør rommene (adresser til andre Skjold-enheter) til én gruppe med denne som leder. Tom liste = løs opp."""
    if not lyr.host:
        raise RuntimeError("Lyrion er ikke tilkoblet – gruppering bruker Lyrion")
    want, res = {}, []
    for b in bases:
        b = str(b or "").strip().rstrip("/")
        if not b.startswith(("http://", "https://")):
            continue
        try:
            st = _peer_json(b, "/api/status")
        except Exception:
            res.append({"base": b, "ok": False, "error": "svarer ikke"}); continue
        mac = str(st.get("lms_player") or "").lower()
        if not mac or mac == lyr.player:
            continue   # denne enheten selv
        if not _same_lms(str(st.get("lms_host") or ""), lyr.host) or mac not in _lms_players():
            try:
                _peer_json(b, "/api/group/join", {"host": lyr.host if lyr.host not in ("127.0.0.1", "localhost") else _local_ip(), "port": lyr.port})
            except Exception as e:
                res.append({"base": b, "name": st.get("name"), "ok": False, "error": f"kunne ikke koble til Lyrion her: {e}"}); continue
            for _ in range(25):   # squeezelite starter på nytt mot vår server
                if mac in _lms_players():
                    break
                time.sleep(1)
        if mac not in _lms_players():
            res.append({"base": b, "name": st.get("name"), "ok": False, "error": "spilleren dukket ikke opp i Lyrion"}); continue
        want[mac] = b; res.append({"base": b, "name": st.get("name"), "ok": True})
    cur = group_followers()
    for m in cur - set(want):
        try: lyr.rpc_as(m, ["sync", "-"])
        except Exception as e: print("Gruppe: løs opp", m, e, flush=True)
        if _group["bases"].get(m):   # rommet ble flyttet hit for gruppen: la det gå tilbake til sin egen Lyrion
            try: _peer_json(_group["bases"][m], "/api/group/join", {"leave": True})
            except Exception: pass
    for m in set(want) - cur:
        lyr.rpc(["sync", m])
    _group["bases"] = dict(want)
    _justert.clear()
    threading.Timer(8, lambda: _trygt(group_align)).start()   # når spillerne har kommet i gang
    print("Gruppe:", ", ".join(x.get("name") or x["base"] for x in res if x.get("ok")) or "ingen", flush=True)
    return res


_group = {"bases": {}}


# ---------- Skjold Synk: rommene i en gruppe høres samtidig (pi/skjold_synk.py) ----------
import skjold_synk as _synk   # noqa: E402
_maaler = _synk.Maaler(DSP_WS)
SYNK_FILE = os.path.join(FEAT_DIR, "synk.json")
_justert = {}   # spiller-MAC → playDelay (ms) vi sist satte i Lyrion


def synk_trim():
    try:
        with open(SYNK_FILE) as f:
            return float(json.load(f).get("trim_ms") or 0)
    except Exception:
        return 0.0


def output_latency():
    """Denne enhetens forsinkelse fra squeezelite til høyttaleren (ms), målt mens den spiller."""
    return _maaler.maal(synk_trim())


def _finn_baser(macs):
    """Adressen til Skjold-enhetene med disse Lyrion-spillerne (spør enhetene på nettet)."""
    mangler = [m for m in macs if m not in _group["bases"]]
    if not mangler:
        return
    for p in _peers():
        try:
            mac = str(_peer_json(p["base"], "/api/status", timeout=3).get("lms_player") or "").lower()
        except Exception:
            continue
        if mac in mangler:
            _group["bases"][mac] = p["base"]


def group_align():
    """Lederen: sett Lyrions playDelay for hver spiller i gruppen lik spillerens målte utgangsforsinkelse."""
    if not lyr.host:
        return []
    try:
        r = lyr.rpc(["status", "-", 1])
    except Exception:
        return []
    if str(r.get("sync_master") or "").lower() != lyr.player:
        return []   # ikke med i en gruppe, eller en annen enhet leder
    f = group_followers()
    _finn_baser(f)
    maal = {lyr.player: output_latency()}
    for m in f:
        b = _group["bases"].get(m)
        if not b:
            continue
        try:
            maal[m] = _peer_json(b, "/api/sync/latency", timeout=4)
        except Exception:
            pass
    ut = []
    for mac, x in maal.items():
        ms = (x or {}).get("ms")
        if ms is None:
            continue
        ms = max(0, int(round(ms)))
        if _synk.trenger_endring(_justert.get(mac), ms):
            try:
                (lyr.rpc(["playerpref", "playDelay", str(ms)]) if mac == lyr.player else lyr.rpc_as(mac, ["playerpref", "playDelay", str(ms)]))
                _justert[mac] = ms
                print(f"Synk: {mac} playDelay {ms} ms", flush=True)
            except Exception as e:
                print("Synk:", e, flush=True)
        ut.append({"player": mac, "ms": ms, "running": bool((x or {}).get("running"))})
    return ut


def _synk_loop():
    time.sleep(40)
    while True:
        try:
            if lyr.host and lyr.connected:
                group_align()
        except Exception as e:
            print("Synk:", e, flush=True)
        time.sleep(15)


if os.environ.get("KI_AMP_LMS", "1") == "1":
    threading.Thread(target=_synk_loop, daemon=True).start()


async def h_sync_latency(r):
    """GET /api/sync/latency → {ms, running, deler}. POST {trim_ms} finjusterer rommet (ms, + = senere ut, − = tidligere)."""
    loop = asyncio.get_running_loop()
    if r.method == "POST":
        try:
            b = await r.json()
            trim = max(-2000.0, min(2000.0, float(b.get("trim_ms", 0))))
        except Exception:
            return web.json_response({"error": "trim_ms må være et tall"}, status=400)
        os.makedirs(os.path.dirname(SYNK_FILE) or ".", exist_ok=True)
        with open(SYNK_FILE, "w") as f:
            json.dump({"trim_ms": trim}, f)
        _justert.clear()   # la lederen sette playDelay på nytt
    return web.json_response({**await loop.run_in_executor(None, output_latency), "trim_ms": synk_trim()})


async def h_sync_align(_r):
    """POST /api/sync/align: juster gruppen nå (lederen)."""
    return web.json_response({"rom": await asyncio.get_running_loop().run_in_executor(None, group_align)})


async def h_group(r):
    """GET /api/group → rommene i gruppen. POST {members:[base…]} lager gruppen (denne enheten leder), [] løser opp."""
    loop = asyncio.get_running_loop()
    if r.method == "POST":
        try:
            b = await r.json()
        except Exception:
            b = {}
        # Touch sender sin egen adresse som http://localhost:8765 (kiosken kjører på enheten selv). Kommer kallet fra en
        # annen maskin, er «localhost» den som spør – ikke denne enheten. Bytt den ut med avsenderens adresse.
        rem = (r.remote or "").split("%")[0]
        def _fra(m):
            u = urllib.parse.urlsplit(str(m or ""))
            if u.hostname in ("localhost", "127.0.0.1", "::1") and rem and rem not in ("127.0.0.1", "::1"):
                host = f"[{rem}]" if ":" in rem else rem
                return urllib.parse.urlunsplit((u.scheme or "http", f"{host}:{u.port or PORT}", "", "", ""))
            return m
        members = [_fra(m) for m in (b.get("members") or [])]
        try:
            res = await loop.run_in_executor(None, group_set, members)
        except Exception as e:
            return web.json_response({"error": str(e)}, status=502)
        return web.json_response({"ok": all(x["ok"] for x in res), "members": res})
    f = await loop.run_in_executor(None, group_followers)
    # Lyrion husker synkroniseringen også etter omstart, mens _group bare husker det denne økten har gjort: finn
    # adressen til de andre rommene i gruppen ved å spørre Skjold-enhetene på nettet hvilken spiller de har.
    ukjent = [m for m in f if m not in _group["bases"]]
    if ukjent:
        def finn():
            for p in _peers():
                try:
                    mac = str(_peer_json(p["base"], "/api/status", timeout=3).get("lms_player") or "").lower()
                except Exception:
                    continue
                if mac in ukjent:
                    _group["bases"][mac] = p["base"]
        await loop.run_in_executor(None, finn)
    return web.json_response({"leader": lyr.player, "followers": sorted(f), "bases": [b for m, b in _group["bases"].items() if m in f]})


async def h_group_join(r):
    """POST {host, port}: koble spilleren til lederens Lyrion-server så den kan gruppes. {leave:true} = tilbake."""
    try:
        b = await r.json()
    except Exception:
        b = {}
    loop = asyncio.get_running_loop()
    if b.get("leave"):
        lyr.pinned = False
        home = LMS_SERVER or None
        if home and not _same_lms(lyr.host or "", home):
            lyr.host, lyr.port = home, LMS_PORT
            await loop.run_in_executor(None, _lms_active, home)
        return web.json_response({"ok": True})
    host = str(b.get("host") or "").strip()
    if not re.match(r"^[\w.-]+$", host):
        return web.json_response({"error": "ugyldig server"}, status=400)
    port = int(b.get("port") or LMS_PORT)
    if not await loop.run_in_executor(None, _lms_alive, host, port):
        return web.json_response({"error": f"Lyrion svarer ikke på {host}"}, status=502)
    lyr.pinned = True
    if not _same_lms(lyr.host or "", host):
        lyr.host, lyr.port = host, port
        await loop.run_in_executor(None, _lms_active, host)
    return web.json_response({"ok": True})


async def h_peers(_r):
    """GET /api/peers → andre Skjold-enheter denne enheten ser på LAN-et (mDNS), så web-UI kan liste dem uten at
    nettleseren har vært innom dem før: [{id, navn, base}]."""
    return web.json_response({"peers": _peers()})


def _local(path, body=None):
    req = urllib.request.Request(f"http://127.0.0.1:{PORT}{path}", data=json.dumps(body or {}).encode(), method="POST",
                                 headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=20) as r:
        return json.loads(r.read() or b"{}")


def _tts(text):
    try:
        return voice._wav(str(text)[:400])
    except Exception as e:   # verken piper eller espeak-ng
        print("Tekst til tale:", e, flush=True)
        return None


intercom = _icmod.Intercom({"announce": announce_url, "get_volume": lambda: state["volume"], "set_volume": set_volume,
                            "peers": _peers, "self_id": socket.gethostname, "tts": _tts})
doorbell = _dbmod.Doorbell({"announce": announce_url, "get_volume": lambda: state["volume"], "set_volume": set_volume,
                            "peers": _peers, "changed": changed, "make_tone": _icmod.make_tone, "tmpdir": "/tmp"},
                           os.path.join(FEAT_DIR, "doorbell.json"))
threading.Thread(target=doorbell.watch, daemon=True).start()

# ---------- Senk musikken og si … (pi/skjold_duck.py) ----------
import skjold_duck as _duckmod   # noqa: E402
ducker = _duckmod.Ducker({"get_volume": lambda: state["volume"], "set_volume": set_volume, "announce": announce_url,
                          "say": lambda t: voice._wav(t), "post": _duckmod.http_post},
                         os.path.join(FEAT_DIR, "duck.json"))


async def h_duck(r):
    """POST /api/duck {tekst?, lyd?, db?, sekunder?, kilde?, slutt?} · GET/POST /api/duck/innstillinger."""
    loop = asyncio.get_running_loop()
    if r.match_info.get("act") == "innstillinger":
        if r.method == "POST":
            return web.json_response(ducker.sett(await r.json()))
        return web.json_response(ducker.cfg)
    try:
        b = await r.json()
    except Exception:
        b = {}
    if b.get("kilde") == "telefon" or not (b.get("tekst") or b.get("lyd")) or float(b.get("sekunder") or 0) < 1:
        return web.json_response(await loop.run_in_executor(None, ducker.duck, b))
    loop.run_in_executor(None, ducker.duck, b)   # lange varsler: svar med en gang
    return web.json_response({"ok": True, "startet": True})


DUCK_ROUTES = [("POST", "/api/duck", h_duck), ("GET", "/api/duck/{act}", h_duck), ("POST", "/api/duck/{act}", h_duck)]


def _preset_n(v):
    try:
        return int(v)
    except (TypeError, ValueError):
        name = str(v or "").strip().lower()
        for i, p in enumerate(state.get("presets") or []):
            if p and str(p.get("title", "")).lower() == name:
                return i + 1
        raise ValueError(f"fant ikke radiofavoritten «{v}»")


def routine_step(st):
    """Ett rutine-steg utført her (rom-steg sendes til den andre Skjold av skjold_routines)."""
    t, v = st["type"], st.get("verdi")
    if t == "power":
        set_power(bool(v))
    elif t == "input":
        set_input(str(v))
    elif t == "preset":
        set_power(True); play_preset(_preset_n(v))
    elif t == "play_url":
        set_power(True); play_url(str(v), st.get("tittel") or "")
    elif t == "nrk":
        set_power(True); _local("/api/nrk/play", {"query": v} if not str(v).isdigit() else {"id": v})
    elif t == "ma":
        set_power(True); _local("/api/ma/play", {"uri": v})
    elif t == "volume":
        set_volume(int(v))
    elif t == "eq" and isinstance(v, dict):
        update_settings({"eq": v})
    elif t == "announce":
        intercom.send(None, "", to="self", text=str(v), hop=True)
    elif t == "sleep":
        sleep_start(int(v or 0))
    elif t == "night":
        night_set(bool(v), "Rutine")
    elif t == "podsum" and _HX.get("podsum"):
        _HX["podsum"].run()
    elif t in ("nd_album", "nd_playlist", "nd_song", "nd_artist"):
        set_power(True); nfc_play_navidrome(t[3:], str(v))
    elif t == "ytm":   # YouTube Music-samling («al:…» / «pl:…»), innebygd
        set_power(True); ytm_play_queue(ytm.tracks(str(v)), 0, with_stream=True)


routines = _rtmod.Routines({"do": routine_step, "peers": _peers,
                            "names": lambda: {str(NAME).lower(), socket.gethostname().lower(), "her", "dette rommet"}},
                           os.path.join(FEAT_DIR, "routines.json"))
wishlist = _rcmod.Wishlist(os.path.join(FEAT_DIR, "wishlist.json"))


# ---------- Skjold Cloud – ende-til-ende-kryptert synk mellom hjem (pi/skjold_cloud.py) ----------
try:
    import skjold_cloud as _scmod
except Exception:   # cryptography mangler / gammel installasjon
    _scmod = None
_SC_SKIP = {"eq", "plugins", "name", "nameCustom"}   # navnet er per høyttaler; plugins har egen del


def _sc_hent(d):
    s_ = state.get("settings") or {}
    if d == "favoritter":
        return {str(i + 1): p for i, p in enumerate(state.get("presets") or []) if isinstance(p, dict)}
    if d == "rutiner":
        return {r["id"]: r for r in routines.load() if r.get("id")}
    if d == "eq":
        return dict(s_.get("eq") or {})
    if d == "innstillinger":
        return {k: v for k, v in s_.items() if k not in _SC_SKIP}
    if d == "plugins":
        return {k: v for k, v in (s_.get("plugins") or {}).items()}
    return {}   # wrapped/historikk/kassetter: bare lesing foreløpig


def _sc_sett(d, v):
    if d == "favoritter":
        pres = list(state.get("presets") or [])
        for k, p in v.items():
            if k.isdigit() and 1 <= int(k) <= max(len(pres), 6):
                pres += [None] * (int(k) - len(pres)); pres[int(k) - 1] = p
        state["presets"] = norm_presets(pres); save_state(); changed()
    elif d == "rutiner":
        for r_ in v.values():
            routines.save(r_)
        for r_ in routines.load():
            if r_.get("id") not in v:
                routines.delete(r_["id"])
    elif d in ("eq", "innstillinger"):
        update_settings({"eq": v} if d == "eq" else v)
    elif d == "plugins":
        state.setdefault("settings", {})["plugins"] = v; save_state(); changed()


async def _sc_http(metode, url, hdr, body):
    async with sky.http().request(metode, url, headers=hdr, json=body, timeout=__import__("aiohttp").ClientTimeout(total=30)) as resp:
        try:
            return resp.status, await resp.json(content_type=None)
        except Exception:
            return resp.status, {}


cloud = _scmod.SkjoldCloud({"hent": _sc_hent, "sett": _sc_sett, "sky": lambda: sky.cfg},
                           os.path.join(FEAT_DIR, "cloud.json"), http=_sc_http) if _scmod else None


async def cloud_task():
    """Synk ved endring (sjekk hvert minutt) og ellers hver time."""
    sist = None
    while True:
        await asyncio.sleep(60)
        try:
            if not (cloud and cloud.s.get("enabled")):
                continue
            fp = _scmod._h([_sc_hent(d) for d in cloud.s.get("deler", [])])
            if fp != sist or time.time() - cloud.s.get("sist_synk", 0) > 3600:
                r_ = await cloud.synk()
                if r_.get("ok"):
                    sist = _scmod._h([_sc_hent(d) for d in cloud.s.get("deler", [])])
        except Exception as e:
            print("Skjold Cloud:", e, flush=True)


async def h_cloud(r):
    """GET /api/cloud → status · POST {"aktiver":true[, "frase":"12 ord"]} | {"deaktiver":true} | {"deler":[…]} | {"synk":true}.
    Frasen returneres bare én gang (ved aktivering uten frase)."""
    if cloud is None:
        return web.json_response({"available": False, "error": "skjold_cloud mangler (kjør pi/update.sh)"})
    if r.method == "POST":
        b = await r.json()
        out = {}
        try:
            if b.get("aktiver"):
                out = cloud.aktiver(b.get("frase") or None)
            if b.get("deaktiver"):
                cloud.deaktiver()
            if isinstance(b.get("deler"), list):
                cloud.velg(b["deler"])
            if b.get("synk") or b.get("aktiver"):
                out["synk"] = await cloud.synk()
        except ValueError as e:
            return web.json_response({"error": str(e)}, status=400)
        return web.json_response({"available": True, **cloud.status(), **out})
    return web.json_response({"available": True, **cloud.status()})


# ---------- Matter (pluginen «Matter», pi/matter: matter.js i skjold-matter.service) ----------
MATTER_FLAG = os.environ.get("KI_AMP_MATTER_FLAG", "/var/lib/ki-amp/matter.on")
MATTER_STATUS = os.environ.get("KI_AMP_MATTER_STATUS", "http://127.0.0.1:8767")
MATTER_INSTALL = "/usr/local/share/skjold-matter/install.sh"
MATTER_UNINSTALL = "/usr/local/share/skjold-matter/uninstall.sh"
_matter_job = {"busy": False, "error": "", "what": ""}


def _mem_mb():
    try:
        with open("/proc/meminfo") as f:
            return int(next(l for l in f if l.startswith("MemTotal")).split()[1]) // 1024
    except Exception:
        return 0


def _matter_uninstall():
    _matter_job.update(busy=True, error="", what="uninstall")
    try:
        p = subprocess.run(["bash", MATTER_UNINSTALL], capture_output=True, text=True, timeout=600, check=False)
        if p.returncode:
            _matter_job["error"] = (p.stderr or p.stdout or "avinstalleringen feilet").strip()[-300:]
    except Exception as e:
        _matter_job["error"] = str(e)
    finally:
        _matter_job.update(busy=False, what="")


def _matter_install():
    _matter_job.update(busy=True, error="", what="install")
    try:
        p = subprocess.run(["bash", MATTER_INSTALL], capture_output=True, text=True, timeout=1200, check=False)
        if p.returncode:
            _matter_job["error"] = (p.stderr or p.stdout or "installasjonen feilet").strip()[-300:]
    except Exception as e:
        _matter_job["error"] = str(e)
    finally:
        _matter_job.update(busy=False, what="")


async def _matter_call(path, method="GET"):
    import aiohttp as _a
    async with _a.ClientSession(timeout=_a.ClientTimeout(total=4)) as s_:
        async with s_.request(method, MATTER_STATUS + path) as resp:
            return await resp.json(content_type=None)


async def h_matter(r):
    """GET /api/matter → {enabled, available, running, commissioned, fabrics, qr, manual, endpoints, error}
    POST {"install": true} installerer pluginen (Node 20 + matter.js, ca. 150 MB) og slår den på ·
    {"uninstall": true} fjerner alt igjen · {"enabled": bool} slår av/på · {"reset": true} glemmer paringer.
    Matter er en plugin: ingenting av den ligger på enheten før den installeres."""
    if r.method == "POST":
        b = await r.json()
        if b.get("uninstall") and not _matter_job["busy"] and os.path.exists(MATTER_UNINSTALL):
            threading.Thread(target=_matter_uninstall, daemon=True, name="matter-uninstall").start()
            b = {}
        if b.get("install"):
            b["enabled"] = True
        if "enabled" in b:
            if b["enabled"]:
                os.makedirs(os.path.dirname(MATTER_FLAG), exist_ok=True)
                open(MATTER_FLAG, "w").close()
                if not os.path.isdir("/opt/skjold-matter/node_modules") and os.path.exists(MATTER_INSTALL):
                    if not _matter_job["busy"]:
                        threading.Thread(target=_matter_install, daemon=True, name="matter-install").start()
                else:
                    subprocess.run(["systemctl", "enable", "--now", "skjold-matter"], check=False, capture_output=True)
            else:
                try:
                    os.remove(MATTER_FLAG)
                except OSError:
                    pass
                subprocess.run(["systemctl", "disable", "--now", "skjold-matter"], check=False, capture_output=True)
        if b.get("reset"):
            try:
                await _matter_call("/reset", "POST")
            except Exception as e:
                _matter_job["error"] = f"Glem paringer: {e}"
            await asyncio.sleep(3)
    on = os.path.exists(MATTER_FLAG)
    mem = _mem_mb()
    out = {"enabled": on, "available": os.path.exists(MATTER_INSTALL) or os.path.isdir("/opt/skjold-matter"),
           "installed": os.path.isdir("/opt/skjold-matter/node_modules"), "busy": _matter_job["what"],
           "memMB": mem, "lowmem": 0 < mem < 1500,
           "running": False, "commissioned": False, "fabrics": [], "qr": "", "manual": "", "endpoints": [],
           "error": _matter_job["error"] or ({"install": "Installerer Node og matter.js …", "uninstall": "Avinstallerer …"}.get(_matter_job["what"], ""))}
    if on:
        try:
            out.update(await _matter_call("/status"))
        except Exception:
            pass
    return web.json_response(out)


def _nd():
    s_ = settings()
    if s_.get("ndUrl") and s_.get("ndUser") and s_.get("ndPass"):
        return _rcmod.Subsonic(s_["ndUrl"], s_["ndUser"], s_["ndPass"])
    return None


def _vinyl_dev(inp):
    if S1F:
        return {"aux": "plughw:UCA_AUX1", "aux2": "plughw:UCA_AUX2"}.get(inp, os.environ.get("KI_AMP_VINYL_DEV", DSP_CAPTURE))
    return os.environ.get("KI_AMP_VINYL_DEV", DSP_CAPTURE)


def _vinyl_meta(m):
    _feat["vinyl"] = m
    changed()


vinyl = _rcmod.VinylWatcher({"active_input": lambda: state["input"] if state.get("power") else "",
                             "enabled_for": lambda i: (globals().get("vinyl_rec") is None or vinyl_rec.state != "recording") and bool(feat_cfg()["recognize"].get("vinyl_" + i)) and bool(feat_cfg()["recognize"].get("acoustid_key") or feat_cfg()["recognize"].get("audd_token")),
                             "cfg": lambda: feat_cfg()["recognize"], "device": _vinyl_dev, "set_meta": _vinyl_meta,
                             "log_track": lambda e: history_add({**e, "t": time.time(), "input": state["input"]})})
threading.Thread(target=vinyl.run, daemon=True).start()


def feat_status():
    out = {"doorbell": doorbell.status(), "recognized": _feat["last_hit"] if _feat["last_hit"] and time.time() - _feat["last_hit"].get("t", 0) < 600 else None}
    out.update(touch.status())
    out["setup_net"] = setupnet.status()
    out["ble_setup"] = ble_status()
    out["home"] = touch.home()      # vær, sol, kalender og neste alarm til standby-stilene (tom uten Home Assistant)
    m = _feat["vinyl"]
    if m and state.get("input") in ("aux", "aux2", "usb"):
        out.update({"title": m["title"], "artist": m["artist"], "album": m["album"], "cover_url": m.get("art", ""),
                    "vinyl": {"tracks": m.get("tracks") or [], "pos": m.get("pos"), "via": m.get("via", "")}})
    return out


def recognize_now():
    """«Hva er dette?»: radio/strøm tas opp fra URL-en, ellers fra lydinngangen."""
    cfg = feat_cfg()["recognize"]
    if state.get("input") in ("aux", "aux2", "usb") and (cfg.get("vinyl_" + state["input"]) or cfg.get("vinyl_manual")):
        vinyl.manual = True   # vinylmodus tar det fra sin egen lydbuffer
    url = (lyr.info or {}).get("url", "") if state.get("input") == "radio" else ""
    res = _rcmod.recognize(cfg, url=url if url.startswith("http") else "", device="" if url else _vinyl_dev(state.get("input", "")))
    _feat["last_hit"] = res
    changed()
    return res


async def _json(r):
    try:
        return await r.json()
    except Exception:
        return {}


async def h_features(r):
    if r.method == "POST":
        b = await _json(r)
        c = feat_cfg()
        for sec in ("recognize", "s1_hold"):
            for k, v in (b.get(sec) or {}).items():
                if k in c[sec] and not (isinstance(v, str) and v.startswith("••••")):
                    c[sec][k] = (bool(v) if isinstance(FEAT_DEF[sec][k], bool) else int(v) if isinstance(FEAT_DEF[sec][k], int) else str(v)[:300])
        feat_save()
    return web.json_response(feat_public())


async def h_intercom(r):
    loop = asyncio.get_running_loop()
    ctype = r.headers.get("Content-Type", "")
    text, to, data = r.query.get("text", ""), r.query.get("to", "all"), b""
    if ctype.startswith("multipart/"):
        async for part in (await r.multipart()):
            if part.name == "to":
                to = (await part.text()) or to
            elif part.name == "text":
                text = await part.text()
            elif part.name in ("file", "audio"):
                ctype = part.headers.get("Content-Type", "audio/webm"); data = bytes(await part.read())
    elif ctype.startswith("application/json"):
        b = await _json(r); text, to = str(b.get("text") or ""), b.get("to") or to
    else:
        data = await r.read()
    try:
        res = await loop.run_in_executor(None, lambda: intercom.send(data or None, ctype, to=to, text=text,
                                                                     sender=r.headers.get("X-Skjold-From", ""), hop=r.query.get("hop") == "1"))
    except ValueError as e:
        return web.json_response({"error": str(e)}, status=400)
    return web.json_response(res)


async def h_recognize(r):
    if r.method == "GET":
        return web.json_response({"last": _feat["last_hit"], "wishlist": wishlist.load()})
    b = await _json(r)
    loop = asyncio.get_running_loop()
    try:
        if b.get("wish"):
            hit = b["wish"] if isinstance(b["wish"], dict) else (_feat["last_hit"] or {})
            if not hit.get("title"):
                return web.json_response({"error": "ingenting å lagre"}, status=400)
            return web.json_response(await loop.run_in_executor(None, lambda: wishlist.add(hit, _nd())))
        if "remove" in b:
            return web.json_response({"wishlist": wishlist.remove(int(b["remove"]))})
        return web.json_response(await loop.run_in_executor(None, recognize_now))
    except (ValueError, RuntimeError) as e:
        return web.json_response({"error": str(e)}, status=409)


async def h_doorbell(r):
    if r.method == "GET":
        return web.json_response(_dbmod.masked(doorbell.cfg))
    b = await _json(r)
    if any(k in b for k in _dbmod.DEFAULTS):
        try:
            return web.json_response(doorbell.save(b))
        except ValueError as e:
            return web.json_response({"error": str(e)}, status=400)
    if not doorbell.cfg.get("enabled") and r.query.get("hop") != "1" and not b.get("test"):
        return web.json_response({"error": "dørklokke-modus er av"}, status=409)
    return web.json_response(doorbell.ring(hop=r.query.get("hop") == "1"))


async def h_doorbell_camera(_r):
    req = _dbmod.camera_request(doorbell.cfg)
    if not req:
        return web.json_response({"error": "ingen kamera satt opp"}, status=404)
    def get():
        with urllib.request.urlopen(req, timeout=8) as rr:
            return rr.read(), rr.headers.get("Content-Type", "image/jpeg")
    try:
        data, ct = await asyncio.get_running_loop().run_in_executor(None, get)
    except Exception as e:
        return web.json_response({"error": f"fikk ikke kamerabildet: {e}"}, status=502)
    return web.Response(body=data, content_type=ct.split(";")[0], headers={"Cache-Control": "no-store"})


async def h_routines(r):
    rid = r.match_info.get("rid", "")
    try:
        if r.method == "GET":
            return web.json_response({"routines": routines.load(), "running": list(routines.running), "last": routines.last,
                                      "types": list(_rtmod.STEP_TYPES), "icons": list(_rtmod.ICONS)})
        if r.method == "DELETE":
            return web.json_response({"routines": routines.delete(rid)})
        b = await _json(r)
        if r.path.endswith("/run"):
            return web.json_response(routines.run(rid or b.get("id") or b.get("navn") or ""))
        if r.path.endswith("/steps"):
            steg = [_rtmod.clean_step(s) for s in b.get("steg") or []]
            threading.Thread(target=routines.run_steps, args=(steg,), daemon=True).start()
            return web.json_response({"ok": True, "steg": len(steg)})
        return web.json_response({"routines": routines.save(b)})
    except KeyError as e:
        return web.json_response({"error": str(e).strip("'")}, status=404)
    except (ValueError, TypeError) as e:
        return web.json_response({"error": str(e)}, status=400)


def s1_hold_routine(btn):
    """S1-knapp holdt inne: kjør rutinen som er koblet til knappen (AUX/USB), hvis satt. True = håndtert."""
    rid = feat_cfg()["s1_hold"].get(btn)
    if rid and routines.find(rid):
        routines.run(rid)
        return True
    return False


# --- Home Assistant: finn servere, logg inn (OAuth → langtidstoken), entiteter og kamerabilder (pi/skjold_ha.py) ---
import skjold_ha as _hamod   # noqa: E402


def _ha_cfg():
    c = doorbell.cfg if doorbell.cfg.get("ha_url") else (feat_cfg().get("doorbell") or {})
    return str(c.get("ha_url") or ""), str(c.get("ha_token") or "")


async def h_ha(r):
    loop = asyncio.get_running_loop()
    if r.method == "POST":
        b = await _json(r)
        if b.get("logout"):
            doorbell.save({"ha_url": "", "ha_token": ""}); return web.json_response({"connected": False})
        url, tok = _hamod._norm(b.get("url")), str(b.get("token") or "").strip()
        if not url or not tok:
            return web.json_response({"error": "adresse og token må fylles ut"}, status=400)
        try:
            inf = await loop.run_in_executor(None, _hamod.info, url, tok)
        except RuntimeError as e:
            return web.json_response({"error": str(e)}, status=400)
        doorbell.save({"ha_url": url, "ha_token": tok})
        return web.json_response({"connected": True, **inf})
    url, tok = _ha_cfg()
    if not (url and tok):
        return web.json_response({"connected": False, "url": url})
    try:
        inf = await loop.run_in_executor(None, _hamod.info, url, tok)
        return web.json_response({"connected": True, **inf, "camera_entity": doorbell.cfg.get("camera_entity", ""),
                                  "trigger_entity": doorbell.cfg.get("trigger_entity", "")})
    except RuntimeError as e:
        return web.json_response({"connected": False, "url": url, "error": str(e)})


async def h_ha_discover(_r):
    return web.json_response({"servers": await asyncio.get_running_loop().run_in_executor(None, _hamod.discover, 3.0)})


async def h_ha_login(r):
    url = r.query.get("url", "")
    if not url:
        return web.json_response({"error": "url mangler"}, status=400)
    origin = f"{r.scheme}://{r.host}"
    raise web.HTTPFound(_hamod.login_url(url, origin, r.query.get("back", "")))


async def h_ha_callback(r):
    try:
        url, tok, back = await asyncio.get_running_loop().run_in_executor(
            None, _hamod.finish_login, r.query.get("state", ""), r.query.get("code", ""), "Skjold " + NAME)
        doorbell.save({"ha_url": url, "ha_token": tok})
        msg, ok = "Innlogget i Home Assistant. Du kan lukke dette vinduet.", True
    except Exception as e:
        back, msg, ok = "/", "Innloggingen feilet: " + str(e)[:160], False
    sep = "&" if "?" in back else "?"
    html = ("<!doctype html><meta charset=utf-8><meta name=viewport content='width=device-width'>"
            "<body style='background:#0b0b0c;color:#f2f2ee;font-family:sans-serif;padding:40px'>"
            f"<h2>{'✓' if ok else '✗'} {msg}</h2><script>setTimeout(()=>location.href={json.dumps(back + sep + 'ha=' + ('ok' if ok else 'feil'))},1200)</script>")
    return web.Response(text=html, content_type="text/html")


async def h_ha_entities(r):
    url, tok = _ha_cfg()
    if not (url and tok):
        return web.json_response({"error": "Home Assistant er ikke koblet til"}, status=409)
    try:
        ents = await asyncio.get_running_loop().run_in_executor(None, _hamod.entities, url, tok, r.query.get("domains", ""), r.query.get("q", ""))
    except Exception as e:
        return web.json_response({"error": "Får ikke hentet entitetene: " + str(e)[:120]}, status=502)
    return web.json_response({"entities": ents})


async def h_ha_camera(r):
    url, tok = _ha_cfg()
    ent = r.query.get("entity", "")
    if not (url and tok and ent.startswith("camera.")):
        return web.json_response({"error": "ukjent kamera"}, status=400)
    try:
        data, ct = await asyncio.get_running_loop().run_in_executor(None, _hamod.camera, url, tok, ent)
    except Exception as e:
        return web.json_response({"error": f"fikk ikke kamerabildet: {e}"}, status=502)
    return web.Response(body=data, content_type=ct.split(";")[0], headers={"Cache-Control": "no-store"})


HA_ROUTES = [("GET", "/api/ha", h_ha), ("POST", "/api/ha", h_ha), ("GET", "/api/ha/discover", h_ha_discover),
             ("GET", "/api/ha/login", h_ha_login), ("GET", "/api/ha/callback", h_ha_callback),
             ("GET", "/api/ha/entities", h_ha_entities), ("GET", "/api/ha/camera", h_ha_camera)]


FEAT_ROUTES = [("GET", "/api/features", h_features), ("POST", "/api/features", h_features),
               ("POST", "/api/intercom", h_intercom), ("GET", "/api/recognize", h_recognize), ("POST", "/api/recognize", h_recognize),
               ("GET", "/api/doorbell", h_doorbell), ("POST", "/api/doorbell", h_doorbell), ("GET", "/api/doorbell/camera", h_doorbell_camera),
               ("GET", "/api/routines", h_routines), ("POST", "/api/routines", h_routines), ("POST", "/api/routines/steps", h_routines),
               ("POST", "/api/routines/{rid}/run", h_routines), ("DELETE", "/api/routines/{rid}", h_routines)]
FEAT_ROUTES += [("GET", "/api/peers", h_peers), ("GET", "/api/group", h_group), ("POST", "/api/group", h_group), ("POST", "/api/group/join", h_group_join),
                ("GET", "/api/sync/latency", h_sync_latency), ("POST", "/api/sync/latency", h_sync_latency), ("POST", "/api/sync/align", h_sync_align)]
FEAT_ROUTES += DUCK_ROUTES
FEAT_ROUTES += HA_ROUTES

# --- Skjold Touch: smarthusfliser, vekkeklokke som ringer, stemmeoverlegg og skjermkommandoer (pi/skjold_touch.py) ---
import skjold_touch as _tmod      # noqa: E402


def _touch_ha():
    c = doorbell.cfg if doorbell.cfg.get("ha_url") else (feat_cfg().get("doorbell") or {})
    return c


touch = _tmod.Touch({"changed": lambda: changed(), "pause": lambda: transport("pause"), "fire": lambda a: fire_alarm(a),
                     "ha": _touch_ha, "alarms": lambda: (plug_cfg("alarm").get("alarms") or []) if plug_on("alarm") else [],
                     "volume_step": lambda d: set_volume(max(0, min(100, int(state["volume"]) + d))),
                     "playpause": lambda: transport("playpause")}, os.path.join(FEAT_DIR, "touch.json"))
FEAT_ROUTES += _tmod.routes(touch)
FEAT_ROUTES += [("GET", "/oppsett", h_oppsett), ("GET", "/api/oppsett", h_oppsett), ("POST", "/api/oppsett", h_oppsett)]
# --- Skjold Touch: av/på-bryter med lys, volumhjul, LED-stripe og ReSpeaker Lite (pi/skjold_touch_hw.py) ---
# Pinnene i /etc/skjold/touch_pins.yaml eller pi/config/touch_pins.yaml. Slås på med «aktiv: true» eller KI_AMP_TOUCH_GPIO=1.
import skjold_touch_hw as _thw   # noqa: E402
import skjold_stripe as _stripe  # noqa: E402
TOUCH_PINS = {}
_touch_hw = {"hw": None, "feil": ""}
if os.environ.get("KI_AMP_PRODUCT", "").strip() == "touch":
    try:
        TOUCH_PINS = _thw.load_pins()
    except FileNotFoundError:
        pass
    except Exception as _e:   # reserverte eller doble pinner: ingenting settes opp
        _touch_hw["feil"] = str(_e)
        print("Touch: pinnefila avvist –", _e, flush=True)
TOUCH_HW = bool(TOUCH_PINS) and _thw.aktiv(TOUCH_PINS)

if os.environ.get("KI_TOUCH_ENC", "").strip() and not (TOUCH_HW and (TOUCH_PINS.get("encoder") or {}).get("a") is not None):
    try:
        _touch_enc = _tmod.start_encoder(touch.ctx, os.environ["KI_TOUCH_ENC"], touch,
                                          invert=lambda: not bool(((state.get("settings") or {}).get("stripe") or {}).get("hjul_snu")))
    except Exception as _e:
        print("Touch: volumhjulet er ikke tilgjengelig:", _e, flush=True)


def stripe_cfg():
    return _stripe.clean({}, (state.get("settings") or {}).get("stripe"))


def _touch_retning():
    # Fysisk orientering sett forfra, motsatt av 0.1.333. Behold lagrede valg og lokale pinnefiler.
    cfg = stripe_cfg()
    return {**cfg, "snu": not cfg["snu"], "hjul_snu": not cfg["hjul_snu"]}


def _touch_playing():
    try:
        return bool(read_status().get("playing"))
    except Exception:
        return False


def touch_hw_start():
    """Starter bryteren, lyset, volumhjulet og LED-stripen på Touch (fra on_startup)."""
    if not TOUCH_HW:
        return
    from types import SimpleNamespace as NS
    api = NS(state=state, set_power=set_power, poweroff=lambda: system_reboot(True, "Av/på-bryteren holdt"),
             led_scale=led_scale, encoder_ctx=touch.ctx, touch=touch, mute_toggle=lambda: set_mute(not state.get("mute")),
             stripe_state=lambda: {"power": state.get("power"), "volume": eff_volume()}, stripe_playing=_touch_playing,
             stripe_cfg=_touch_retning)
    print(_thw.oppsummering(TOUCH_PINS), flush=True)
    if not HW:
        print("Touch: kjører uten GPIO (gpiozero mangler)", flush=True); return
    try:
        _touch_hw["hw"] = _thw.TouchHardware(TOUCH_PINS, api)
    except Exception as ex:
        _touch_hw["feil"] = str(ex)
        print("Touch: GPIO feilet:", ex, flush=True)


async def h_stripe(r):
    """GET /api/stripe → {on, farge, lysstyrke, modus, tilkoblet, antall, …}. POST {on?, farge?, lysstyrke? (0–100),
    modus?, fart? (1–10), snu?, hjul_snu?} lagrer i innstillingene (se skjold_stripe.MODUSER). Bare fra hjemmenettet."""
    if r.method == "POST":
        if not _origin_ok(r):
            return web.json_response({"error": "bare tillatt fra hjemmenettet"}, status=403)
        try:
            b = await r.json()
        except Exception:
            b = {}
        try:
            ny = _stripe.clean(b, (state.get("settings") or {}).get("stripe"))
        except ValueError as e:
            return web.json_response({"error": str(e)}, status=400)
        state.setdefault("settings", {})["stripe"] = ny
        changed()
    hw = _touch_hw.get("hw")
    st = hw.stripe.status() if hw and hw.stripe else {"tilkoblet": False, "antall": (TOUCH_PINS.get("strip") or {}).get("antall"),
                                                       "gpio": (TOUCH_PINS.get("strip") or {}).get("gpio"), "feil": _touch_hw["feil"]}
    return web.json_response({**stripe_cfg(), **st, "aktiv": TOUCH_HW})


FEAT_ROUTES += [("GET", "/api/stripe", h_stripe), ("POST", "/api/stripe", h_stripe)]



# ---------- Platesamling: vinyl til FLAC med sporoppdeling (pi/skjold_vinyl.py) ----------
import skjold_vinyl as _vymod   # noqa: E402
vinyl_archive = _vymod.Archive(os.path.join(REC_DIR, "vinyl.json"))


def _vinyl_raw():
    return state.setdefault("settings", {}).setdefault("plugins", {}).setdefault("record", {})


def _vinyl_cfg():
    c = _vinyl_raw()
    return {k: c.get("vinyl_" + k, v) for k, v in _vymod.DEFAULTS.items()}


def _vinyl_rec_dev():
    d = _vinyl_cfg().get("device") or ""
    return d or _vinyl_dev(state.get("input") if state.get("input") in ("aux", "aux2", "usb") else "aux")


def _vinyl_root():
    d, where = rec_song_dir()
    if where == "smb":
        return d, "smb"
    return os.path.join(REC_DIR, "Platesamling"), "lokalt"


def _vinyl_identify(path):
    return _rcmod.recognize(feat_cfg()["recognize"], rec=lambda *_a: path)


vinyl_rec = _vymod.Session({"device": _vinyl_rec_dev, "root": _vinyl_root, "identify": _vinyl_identify,
                            "release": _rcmod.mb_release_tracks, "tmp": os.path.join(REC_DIR, ".vinyl"),
                            "cfg": _vinyl_cfg, "on_change": changed}, vinyl_archive)


async def h_vinyl(r):
    act = r.match_info.get("act", "")
    loop = asyncio.get_running_loop()
    try:
        if r.method == "GET":
            if act == "archive":
                return web.json_response({"albums": vinyl_archive.load()})
            return web.json_response({**vinyl_rec.status(), "cfg": _vinyl_cfg()})
        if r.method == "DELETE":
            return web.json_response({"albums": vinyl_archive.delete(act)})
        b = await _json(r)
        if act == "start":
            return web.json_response(await loop.run_in_executor(None, lambda: vinyl_rec.start_side(str(b.get("side") or ""))))
        if act == "stop":
            return web.json_response(await loop.run_in_executor(None, vinyl_rec.stop_side))
        if act == "edit":
            return web.json_response(vinyl_rec.edit(b))
        if act == "save":
            return web.json_response(vinyl_rec.finish())
        if act == "cancel":
            return web.json_response(vinyl_rec.cancel())
        if act == "archive":
            root = _vinyl_root()[0]
            return web.json_response(await loop.run_in_executor(None, lambda: vinyl_archive.edit(str(b.get("id", "")), b, root)))
        if act == "settings":
            c = _vinyl_raw()
            for k, d in _vymod.DEFAULTS.items():
                if k in b:
                    c["vinyl_" + k] = type(d)(b[k])
            save_state()
            return web.json_response(_vinyl_cfg())
        return web.json_response({"error": "ukjent handling"}, status=404)
    except KeyError as e:
        return web.json_response({"error": str(e).strip("'")}, status=404)
    except (ValueError, RuntimeError) as e:
        return web.json_response({"error": str(e)}, status=409)


FEAT_ROUTES += [("GET", "/api/vinyl", h_vinyl), ("GET", "/api/vinyl/{act}", h_vinyl), ("POST", "/api/vinyl/{act}", h_vinyl),
                ("DELETE", "/api/vinyl/{act}", h_vinyl)]

# ---------- Plex og Jellyfin som musikkilder (pi/skjold_medialib.py) ----------
import skjold_medialib as _mlmod   # noqa: E402
medialib = _mlmod.MediaLib(os.path.join(FEAT_DIR, "medialib.json"))


def medialib_play(tracks, source):
    tracks = [t for t in tracks if t.get("url")]
    if not tracks:
        raise RuntimeError("ingen spor å spille")
    t0 = tracks[0]
    play_url(t0["url"], t0["title"], t0["cover"], "", {"track": t0["title"], "artist": t0["artist"], "album": t0["album"],
                                                         "duration": t0.get("duration") or 0, "source": source})
    for t in tracks[1:]:
        lyr.cmd(["playlist", "add", proxied_url(t["url"]), t["title"]])
    return {"ok": True, "playing": t0["title"], "count": len(tracks)}


async def h_medialib(r):
    """Plex/Jellyfin: se pi/skjold_medialib.py for API-et."""
    loop = asyncio.get_running_loop()
    kind, act, ident = r.match_info.get("kind"), r.match_info.get("act"), r.match_info.get("id")
    try:
        if not kind:
            if r.method == "POST":
                return web.json_response(medialib.set(await r.json()))
            return web.json_response(medialib.public())
        c = medialib.client(kind)
        src = "Plex" if kind == "plex" else "Jellyfin"
        run = lambda f, *a: loop.run_in_executor(None, f, *a)   # noqa: E731
        if act == "test":
            return web.json_response(await run(c.test))
        if act == "albums":
            return web.json_response(await run(c.albums, r.query.get("type", "newest")))
        if act == "album":
            return web.json_response(await run(c.album, ident))
        if act == "playlists":
            return web.json_response(await run(c.playlists))
        if act == "playlist":
            return web.json_response(await run(c.playlist, ident))
        if act == "search":
            return web.json_response(await run(c.search, r.query.get("q", "")))
        if act == "play" and r.method == "POST":
            b = await r.json()
            if b.get("album"):
                tracks = (await run(c.album, str(b["album"])))["tracks"]
            elif b.get("playlist"):
                tracks = await run(c.playlist, str(b["playlist"]))
            else:
                tracks = [t for t in b.get("tracks") or [] if isinstance(t, dict)]
            start = int(b.get("start") or 0)
            return web.json_response(await run(medialib_play, tracks[start:] + tracks[:start], src))
        return web.json_response({"error": "ukjent handling"}, status=404)
    except urllib.error.HTTPError as e:
        return web.json_response({"ok": False, "error": f"{kind}: HTTP {e.code} (sjekk token/nøkkel)"}, status=502)
    except Exception as e:
        return web.json_response({"ok": False, "error": str(e)}, status=400)


FEAT_ROUTES += [("GET", "/api/medialib", h_medialib), ("POST", "/api/medialib", h_medialib),
                ("GET", "/api/medialib/{kind}/{act}", h_medialib), ("POST", "/api/medialib/{kind}/{act}", h_medialib),
                ("GET", "/api/medialib/{kind}/{act}/{id}", h_medialib)]

# ---------- Sikkerhetsmodus, sanglek, lydbøker, køhistorikk, bass management, AirPlay-ID ----------
import skjold_security as _secmod   # noqa: E402
import skjold_quiz as _quizmod      # noqa: E402
import skjold_abs as _absmod        # noqa: E402
import skjold_qhist as _qhmod       # noqa: E402

security = _secmod.Security({"get_power": lambda: state["power"], "set_power": set_power,
                             "get_volume": lambda: state["volume"], "set_volume": set_volume,
                             "announce": lambda src: announce_url(src), "say": _tts, "post": _secmod.http_post},
                            os.path.join(FEAT_DIR, "security.json"))


async def h_security(r):
    """POST /api/security {action: trigger|stop, rom?, lyd?, tekst?, grunn?} · GET /api/security · GET/POST /api/security/innstillinger."""
    loop = asyncio.get_running_loop()
    if r.match_info.get("act") == "innstillinger":
        if r.method == "POST":
            return web.json_response(security.sett(await r.json()))
        return web.json_response(security.cfg)
    if r.method == "GET":
        return web.json_response(security.status())
    try:
        b = await r.json()
    except Exception:
        b = {}
    fwd = not b.get("videresendt")
    if b.get("action") == "stop":
        return web.json_response(await loop.run_in_executor(None, lambda: security.stop(forward=fwd, rom=b.get("rom"))))
    if b.get("action") == "trigger":
        res = security.trigger(b, forward=fwd)
        return web.json_response(res, status=200 if res.get("ok") else 409)
    return web.json_response({"error": "action må være trigger eller stop"}, status=400)


def _nd_signed(path, **params):
    nd = _nd()
    if not nd:
        raise RuntimeError("Navidrome er ikke satt opp")
    import secrets as _sec
    salt = _sec.token_hex(6)
    q = {"u": nd.user, "t": hashlib.md5((nd.pw + salt).encode()).hexdigest(), "s": salt, "v": "1.16.1", "c": "skjold", **params}
    return f"{nd.url}/rest/{path}.view?" + urllib.parse.urlencode(q)


def _quiz_songs(kilde, ident, tiar, n):
    nd = _nd()
    if not nd:
        raise RuntimeError("Navidrome er ikke satt opp (Integrasjoner → Navidrome)")
    from skjold_smartradio import nd_stream_url
    return _quizmod.subsonic_songs(nd._call, lambda i: nd_stream_url(nd, i), lambda c: _nd_signed("getCoverArt", id=c, size=500),
                                   kilde, ident, tiar, n)


def _play_at(url, title, cover, start_s, meta=None):
    play_url(url, title, cover, "", meta or {"track": title, "artist": "", "source": "media"})
    if start_s and start_s > 1:
        def seek():
            time.sleep(1.2)
            try:
                lyr.cmd(["time", str(int(start_s))])
            except Exception as e:
                print("spol:", e, flush=True)
        threading.Thread(target=seek, daemon=True).start()


quiz = _quizmod.Quiz({"songs": _quiz_songs,
                      "play": lambda url, t, c, start: _play_at(url, t, "", start, {"track": t, "artist": "Sanglek", "source": "Sanglek"}),
                      "pause": lambda: transport("pause")})


async def h_quiz(r):
    if r.method == "GET":
        return web.json_response(quiz.state())
    try:
        b = await r.json()
        return web.json_response(await asyncio.get_running_loop().run_in_executor(None, quiz.handle, b))
    except Exception as e:
        return web.json_response({"error": str(e)}, status=400)


def _abs_position():
    i = lyr.info or {}
    return i.get("url"), float(i.get("time") or 0)


audiobooks = _absmod.Audiobooks({"play": lambda url, t, c, start: _play_at(url, t, c, start, {"track": t, "artist": "Lydbok", "source": "Lydbok"}),
                                 "queue": lambda url, t: lyr.cmd(["playlist", "add", url, t]),
                                 "position": _abs_position, "pause": lambda: transport("pause"),
                                 "playing": lambda: (lyr.info or {}).get("mode") == "play"},
                                os.path.join(FEAT_DIR, "abs.json"))


def _abs_tick():
    if audiobooks.cur:
        audiobooks.tick()


async def h_abs(r):
    """Audiobookshelf – se pi/skjold_abs.py."""
    loop = asyncio.get_running_loop()
    run = lambda f, *a: loop.run_in_executor(None, f, *a)   # noqa: E731
    act, ident = r.match_info.get("act"), r.match_info.get("id")
    try:
        if not act:
            if r.method == "POST":
                return web.json_response(await run(audiobooks.sett, await r.json()))
            return web.json_response(audiobooks.public())
        if act == "biblioteker":
            return web.json_response(await run(lambda: audiobooks.client().libraries()))
        if act == "boker":
            lib = r.query.get("bibliotek") or audiobooks.cfg["bibliotek"]
            if not lib:
                libs = await run(lambda: audiobooks.client().libraries())
                lib = libs[0]["id"] if libs else ""
            return web.json_response(await run(lambda: audiobooks.client().items(lib)))
        if act == "bok" and ident:
            b = await run(lambda: audiobooks.client().book(ident))
            b.pop("filer", None)
            return web.json_response(b)
        if act == "spill" and r.method == "POST":
            b = await r.json()
            return web.json_response(await run(audiobooks.play, str(b.get("id") or ""), bool(b.get("fra_start"))))
        if act == "sovetimer" and r.method == "POST":
            b = await r.json()
            return web.json_response(await run(audiobooks.set_sleep, b.get("modus") or "av", b.get("minutter")))
        if act == "naa":
            return web.json_response(audiobooks.now())
        return web.json_response({"error": "ukjent handling"}, status=404)
    except urllib.error.HTTPError as e:
        return web.json_response({"ok": False, "error": f"Audiobookshelf: HTTP {e.code} (sjekk adresse og token)"}, status=502)
    except Exception as e:
        return web.json_response({"ok": False, "error": str(e)}, status=400)


async def h_qhist(r):
    """GET /api/qhist?dag=&fra=&til=&rom=&alle=1 · POST /api/qhist/spill {spor, rom?}."""
    loop = asyncio.get_running_loop()
    if r.match_info.get("act") == "spill":
        b = await r.json()
        rom = str(b.get("rom") or "").rstrip("/")
        if rom and rom.startswith(("http://", "https://")):
            try:
                res = await loop.run_in_executor(None, lambda: _secmod.http_post(rom + "/api/qhist/spill", {"spor": b.get("spor") or []}, 20))
                return web.json_response(res)
            except Exception as e:
                return web.json_response({"error": f"rommet svarer ikke: {e}"}, status=502)
        return web.json_response(await loop.run_in_executor(None, _qhist_play, b.get("spor") or []))
    q = r.query
    items = list(_hist_load())
    if q.get("alle"):
        def hent(p):
            try:
                with urllib.request.urlopen(p["base"] + "/api/history", timeout=4) as f:
                    return [{**e, "rom": e.get("rom") or p.get("navn") or "", "base": p["base"]} for e in json.loads(f.read()).get("items", [])]
            except Exception:
                return []
        for lst in await asyncio.gather(*[loop.run_in_executor(None, hent, p) for p in _peers()]):
            items += lst
    for e in items:
        e.setdefault("rom", NAME)
    rom = q.get("rom") or None
    f = _qhmod.filtrer(items, q.get("dag"), q.get("fra"), q.get("til"), rom)
    okter = _qhmod.okter(f)
    for o in okter:
        o["spor"] = _qhmod.unike_spor(o["spor"])
    return web.json_response({"rom": sorted({str(e.get("rom") or "") for e in items}), "her": NAME,
                              "aktiv": plug_on("history"), "okter": okter})


def _qhist_play(spor):
    """Spill sporene igjen som kø: strømmer/kanaler direkte, låter slås opp i Navidrome (eller lagret URL)."""
    urls = []
    nd = _nd()
    from skjold_smartradio import nd_stream_url
    for e in spor:
        sp = _qhmod.spillbar(e)
        if not sp:
            continue
        if sp["type"] == "sok":
            sid = None
            if nd:
                try:
                    sid = nd.find_song(sp["artist"], sp["tittel"])
                except Exception:
                    sid = None
            if sid:
                urls.append((nd_stream_url(nd, sid), f"{sp['artist']} – {sp['tittel']}", ""))
            elif sp.get("url", "").startswith(("http://", "https://")):
                urls.append((sp["url"], sp["tittel"], ""))
        else:
            urls.append((sp["url"], sp["tittel"], sp.get("cover", "")))
    if not urls:
        raise RuntimeError("fant ingenting å spille")
    u0, t0, c0 = urls[0]
    play_url(u0, t0, c0, "", {"track": t0, "source": "Køhistorikk"})
    for u, t, _c in urls[1:]:
        lyr.cmd(["playlist", "add", proxied_url(u) if "/rest/stream" in u else u, t])
    return {"ok": True, "antall": len(urls), "spiller": t0}


# --- Bass management (pi/skjold_bassmgmt.py): mål sub mot hovedhøyttalerne med mobilen ---
_bass = {"sub": "", "forrige": None, "siste": None}


async def h_bass(r):
    """POST /api/bass/start {sub} · POST /api/bass/analyze (opptak) · POST /api/bass/apply · POST /api/bass/avbryt."""
    import skjold_placement as pl
    loop = asyncio.get_running_loop()
    act = r.match_info.get("act")
    if act == "start":
        b = await r.json()
        sub = str(b.get("sub") or "").strip()
        if not sub:
            return web.json_response({"error": "velg sub-enheten (adresse)"}, status=400)
        try:
            cur = await loop.run_in_executor(None, lambda: _place_remote_get(sub, "/api/sync"))
            _bass["forrige"] = {k: cur.get(k) for k in ("sub_phase", "sub_fine_ms", "sub_level")}
            await loop.run_in_executor(None, lambda: _place_remote(sub, "/api/sync", {"sub_phase": 0, "sub_fine_ms": 0.0, "sub_level": 0.0}))
        except Exception as e:
            return web.json_response({"error": f"sub-enheten svarer ikke: {e}"}, status=502)
        _bass["sub"] = sub
        t0, slots = _place_schedule([{"host": "", "channel": "both"}, {"host": sub, "channel": "both"}], lead=2.0)
        return web.json_response({"start_at": t0, "now": time.time(), "n": 2, "slot_s": pl.SLOT_S, "lead_s": 0.5,
                                  "record_s": 0.5 + 2 * pl.SLOT_S + 1.0})
    if act == "analyze":
        import skjold_bassmgmt as bmm, skjold_roomeq as rq
        body = await r.read()
        if len(body) > 40 * 1024 * 1024:
            return web.json_response({"error": "opptaket er for stort"}, status=413)

        def work():
            x, sr = rq.decode(body, r.headers.get("Content-Type", ""), int(r.query.get("sr") or 48000))
            if sr != pl.SR:
                x = rq._resample(x, sr, pl.SR)
            x = x[int(max(0.0, float(r.query.get("skip") or 0)) * pl.SR):]
            irs = bmm.slot_irs(x, 2, pl.SR)
            xover = int((plug_cfg("sync") or {}).get("sub_xover", 80))
            return {**bmm.analyze(irs[0], irs[1], xover, pl.SR), "xover": xover}
        try:
            _bass["siste"] = await loop.run_in_executor(None, work)
        except Exception as e:
            return web.json_response({"error": str(e)}, status=400)
        return web.json_response(_bass["siste"])
    if act in ("apply", "avbryt"):
        sub = _bass["sub"]
        if not sub:
            return web.json_response({"error": "ingen måling i gang"}, status=409)
        res = _bass["siste"] if act == "apply" else None
        body = ({k: res[k] for k in ("sub_phase", "sub_fine_ms", "sub_level")} if res else
                {k: v for k, v in (_bass["forrige"] or {}).items() if v is not None})
        try:
            await loop.run_in_executor(None, lambda: _place_remote(sub, "/api/sync", body))
            if res and res.get("main_delay_ms"):
                plugin_update("sync", {"room_delay_ms": round(float(plug_cfg("sync").get("room_delay_ms", 0)) + res["main_delay_ms"], 1)})
        except Exception as e:
            return web.json_response({"error": f"sub-enheten svarer ikke: {e}"}, status=502)
        return web.json_response({"ok": True, "satt": body, "hoved_forsinkelse_ms": (res or {}).get("main_delay_ms", 0)})
    return web.json_response({"error": "ukjent handling"}, status=404)


def _place_remote_get(host, path, timeout=8):
    url = f"http://{host if ':' in host else host + ':8765'}{path}"
    with urllib.request.urlopen(url, timeout=timeout) as f:
        return json.loads(f.read() or b"{}")


def ensure_airplay_id():
    """Unik AirPlay 2-ID per enhet (klonede maskiner kan ellers få samme) – se pi/skjold_airplay.py."""
    import skjold_airplay as apm
    try:
        if not os.path.isfile(SHAIRPORT_CONF):
            return
        conf = open(SHAIRPORT_CONF).read()
        dev = apm.device_id(apm.read_machine_id(), apm.read_mac(), socket.gethostname())
        if apm.current_id(conf) == dev:
            return
        new = apm.ensure_id(conf, dev)
        if new != conf:
            with open(SHAIRPORT_CONF, "w") as fh:
                fh.write(new)
            subprocess.run(["systemctl", "try-restart", "shairport-sync"], check=False, timeout=20,
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            print("AirPlay: unik enhets-ID satt", dev, flush=True)
    except Exception as e:
        print("AirPlay-ID:", e, flush=True)


if HW:
    threading.Thread(target=ensure_airplay_id, daemon=True).start()

FEAT_ROUTES += [("GET", "/api/security", h_security), ("POST", "/api/security", h_security),
                ("GET", "/api/security/{act}", h_security), ("POST", "/api/security/{act}", h_security),
                ("GET", "/api/quiz", h_quiz), ("POST", "/api/quiz", h_quiz),
                ("GET", "/api/abs", h_abs), ("POST", "/api/abs", h_abs), ("GET", "/api/abs/{act}", h_abs),
                ("POST", "/api/abs/{act}", h_abs), ("GET", "/api/abs/{act}/{id}", h_abs),
                ("GET", "/api/qhist", h_qhist), ("POST", "/api/qhist/{act}", h_qhist),
                ("POST", "/api/bass/{act}", h_bass)]

# ---------- Skjold Kassett: NFC-kassetter (pi/skjold_nfc.py, esphome/skjold-kassett.yaml) ----------
import skjold_nfc as _nfcmod   # noqa: E402
nfc = _nfcmod.NfcStore(os.path.join(FEAT_DIR, "nfc_cards.json"))
spoler = _nfcmod.Spoler(os.path.join(FEAT_DIR, "kassett_spoler.json"))   # spolene i vinduet på Kassett-spilleren


def nfc_play_navidrome(kind, item_id):
    s_ = settings()
    if not s_.get("ndUrl"):
        raise RuntimeError("Navidrome er ikke satt opp")
    tracks = _nfcmod.subsonic_tracks(s_["ndUrl"], s_["ndUser"], s_["ndPass"], kind, item_id, _rcmod._get_json)
    if not tracks:
        raise RuntimeError("tom spilleliste")
    t0 = tracks[0]
    play_url(t0["url"], t0["title"], t0["cover"], "", {"track": t0["title"], "artist": t0["artist"], "album": t0["album"], "source": "Navidrome"})
    for t in tracks[1:]:
        lyr.cmd(["playlist", "add", proxied_url(t["url"]), t["title"]])


def nfc_current():
    return _nfcmod.current_to_card(state, radio_now(), last_play)


def _nfc_nd_search(q):
    nd = _nd()
    if not nd:
        return []
    r = nd._call("search3", query=q, albumCount=20, songCount=0, artistCount=0)
    return (r.get("searchResult3") or {}).get("album") or []


def _nfc_ytm_find(artist, album):
    if ytm.missing():
        return None
    return ytm.find_album(artist, album)


import skjold_ytm as _ytmmod   # noqa: E402
import skjold_yubal as _yubalmod   # noqa: E402
import skjold_populaert as _popmod   # noqa: E402
ytm = _ytmmod.Ytm(settings, cache_dir=os.path.join(os.path.dirname(STATE_FILE) or "/var/lib/ki-amp", "ytm"))


def ytm_play_queue(tracks, index=0, with_stream=False):
    """YouTube Music-låter → Lyrion: første spilles straks, resten legges i køen (som Navidrome-kassetter)."""
    if with_stream:
        base = f"http://{_local_ip()}:{PORT}"
        ext = "aac" if shutil.which("ffmpeg") else "m4a"   # ADTS: fragmentert m4a stoppet etter noen sekunder i Lyrion
        tracks = [{**t, "stream": f"{base}/api/ytm/stream/{t['id']}.{ext}"} for t in tracks]
    if tracks:
        try:   # slå opp første låt før Lyrion får adressen (ellers gir Lyrion opp mens yt-dlp jobber)
            ytm.stream_url(tracks[max(0, min(len(tracks) - 1, int(index or 0)))]["id"])
        except Exception as e:
            print("YouTube Music: fant ikke lyden til første låt", repr(e), flush=True)
    if not tracks:
        raise RuntimeError("tom samling")
    index = max(0, min(len(tracks) - 1, int(index or 0)))
    t0 = tracks[index]
    play_url(t0["stream"], t0["title"] + (" – " + t0["artist"] if t0.get("artist") else ""), t0.get("cover", ""), "",
             {"track": t0["title"], "artist": t0.get("artist", ""), "album": t0.get("album", ""), "source": "YouTube Music"})
    for t in tracks[index + 1:]:
        lyr.cmd(["playlist", "add", t["stream"], t["title"]])


def _nfc_ma_search(q):
    m = _HX.get("ma")
    if not m:
        return []
    return (m.search(q, kinds=["albums"], limit=20) or {}).get("albums") or []


def nfc_resolve(card, force=False):
    """Album-kassett → hvor den spilles fra (Navidrome hvis du har albumet, ellers YouTube Music via Music Assistant).
    Svaret caches på kassetten; et YouTube-treff sjekkes mot Navidrome på nytt maks én gang i døgnet."""
    if card.get("handling") != "album" or not (force or _nfcmod.trenger_ny_losning(card)):
        return card
    v = card.get("verdi") or {}
    lo = _nfcmod.resolve_album(v.get("artist", ""), v.get("album", ""), _nfc_nd_search, _nfc_ma_search, ytm_find=_nfc_ytm_find)
    if not lo and (card.get("losning") or {}).get("kilde"):
        return card                       # behold forrige treff hvis søket feilet nå (f.eks. uten nett)
    ny = nfc.lagre_losning(card["uid"], lo) or card
    if not lo:
        _toast_safe(f"Fant ikke «{v.get('album', '')}» i Navidrome eller YouTube Music")
    return ny


def _toast_safe(msg):
    try:
        toast(msg)
    except Exception:
        print(msg, flush=True)


def nfc_paret_base():
    """Basen (http://ip:port) til den parede Skjold-enheten, eller None (= denne)."""
    navn = (nfc.oppsett().get("paret") or "").strip().lower()
    if not navn or navn in {str(NAME).lower(), socket.gethostname().lower(), "her", "dette rommet"}:
        return None
    for p in _peers():
        if str(p.get("navn") or "").lower() == navn or str(p.get("id") or "").lower() == navn:
            return p["base"]
    return None


def _remote_status(base):
    with urllib.request.urlopen(base.rstrip("/") + "/api/status", timeout=2) as resp:
        return json.loads(resp.read() or b"{}")


_nfc_cover_dir = os.path.join(FEAT_DIR, "kassett_cover")


def nfc_cover(artist, album):
    """(bytes, content-type) for et albumcover: Navidrome → iTunes → Cover Art Archive. Caches på disk."""
    import hashlib as _h
    os.makedirs(_nfc_cover_dir, exist_ok=True)
    f = os.path.join(_nfc_cover_dir, _h.sha1(f"{artist}|{album}".lower().encode()).hexdigest()[:16])
    if os.path.isfile(f):
        b = open(f, "rb").read()
        return b, ("image/png" if b[:4] == b"\x89PNG" else "image/jpeg")
    def get(u, t=10):
        with urllib.request.urlopen(urllib.request.Request(u, headers={"User-Agent": "SkjoldKassett/1.0"}), timeout=t) as resp:
            return resp.read(4_000_000)
    kandidater = []
    try:
        hit = _nfcmod.best_album(_nfc_nd_search(f"{artist} {album}".strip()), artist, album)
        nd = _nd()
        if hit and nd:
            kandidater.append(lambda: get(_nfcmod.subsonic_cover_url(nd.url, nd.user, nd.pw, hit.get("coverArt") or hit["id"])))
    except Exception:
        pass
    def itunes():
        q = urllib.parse.urlencode({"term": f"{artist} {album}", "entity": "album", "limit": 5, "country": "NO"})
        res = json.loads(get("https://itunes.apple.com/search?" + q)).get("results") or []
        hit = _nfcmod.best_album(res, artist, album, "collectionName", "artistName") or (res[0] if res else None)
        return get(re.sub(r"/\d+x\d+bb\.", "/600x600bb.", hit["artworkUrl100"])) if hit and hit.get("artworkUrl100") else None
    def caa():
        q = urllib.parse.quote(f'releasegroup:"{album}" AND artist:"{artist}"')
        rg = json.loads(get(f"https://musicbrainz.org/ws/2/release-group/?query={q}&fmt=json&limit=1")).get("release-groups") or []
        return get(f"https://coverartarchive.org/release-group/{rg[0]['id']}/front-500") if rg else None
    for fn in kandidater + [itunes, caa]:
        try:
            b = fn()
        except Exception:
            b = None
        if b and (b[:3] == b"\xff\xd8\xff" or b[:8] == b"\x89PNG\r\n\x1a\n"):
            open(f, "wb").write(b)
            return b, ("image/png" if b[:4] == b"\x89PNG" else "image/jpeg")
    return None


def nfc_label_image(url):
    """Cover → data-URI, så etikettarket kan skrives ut uten nett. Relative adresser (/api/cover, /api/logo) hentes lokalt."""
    try:
        u = str(url or "")
        if u.startswith("/"):
            u = f"http://127.0.0.1:{PORT}{u}"
        if not u.startswith(("http://", "https://")):
            return u if u.startswith("data:image/") else None
        req = urllib.request.Request(u, headers={"User-Agent": "Skjold"})
        with urllib.request.urlopen(req, timeout=6) as resp:
            ct = (resp.headers.get("Content-Type") or "image/jpeg").split(";")[0]
            data = resp.read(3_000_000)
        if not ct.startswith("image/"):
            return None
        return f"data:{ct};base64," + base64.b64encode(data).decode()
    except Exception:
        return None


def _kassett_sky(metode, sti, kropp=None):
    """Skjold Cloud: anonym, kryptert delingspostkasse for kassetter (/del i skjold-hjem-workeren)."""
    data = json.dumps(kropp).encode() if kropp is not None else None
    req = urllib.request.Request(SKY_URL + sti, data=data, method=metode,
                                 headers={"Content-Type": "application/json", "User-Agent": "Skjold/2.0"})
    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            return json.loads(resp.read() or b"{}")
    except urllib.error.HTTPError as e:
        try:
            j_ = json.loads(e.read() or b"{}")
            msg = j_.get("feil") or j_.get("error") or ""
        except Exception:
            msg = ""
        if e.code == 404:
            raise ValueError("fant ikke delingen – den er utløpt (14 dager) eller koden er feil")
        raise ValueError(msg or f"Skjold Cloud svarte {e.code}")


# Kassettspillere som har kontakt med denne Skjold-en (ESP-en spør /api/nfc/spoler ofte og sender /api/nfc/scan):
# vises på Kassetter-siden, så du ser hvilken Skjold spilleren er koblet til.
nfc_spillere = {}   # ip → {"navn", "ip", "sist", "sist_brikke", "sist_uid"}
_nfc_andre = {"t": 0.0, "liste": []}


def _nfc_spiller_sett(ip, navn="", uid=""):
    if not ip or ip in ("127.0.0.1", "::1"):
        return
    x = nfc_spillere.setdefault(ip, {"navn": "", "ip": ip, "sist": 0.0, "sist_brikke": 0.0, "sist_uid": ""})
    x["sist"] = time.time()
    if navn:
        x["navn"] = str(navn)[:40]
    if uid:
        x["sist_brikke"], x["sist_uid"] = time.time(), str(uid)


def _nfc_spillere_her():
    nå = time.time()
    return [{**x, "aktiv": nå - x["sist"] < 15} for x in sorted(nfc_spillere.values(), key=lambda v: -v["sist"]) if nå - x["sist"] < 86400]


def _nfc_andre_spillere():
    """Kassettspillere som har kontakt med en annen Skjold på nettet (cache 15 s)."""
    if time.time() - _nfc_andre["t"] < 15:
        return _nfc_andre["liste"]
    ut = []
    for p in _peers():
        if p.get("id") == device_id():
            continue
        try:
            with urllib.request.urlopen(p["base"] + "/api/nfc/spillere", timeout=1.5) as r:
                sp = [x for x in (json.loads(r.read()) or {}).get("spillere") or [] if x.get("aktiv")]
            if sp:
                ut.append({"enhet": p.get("navn") or p["base"], "base": p["base"], "spillere": sp})
        except Exception:
            pass
    _nfc_andre.update(t=time.time(), liste=ut)
    return ut


def _nfc_til_andre(metode, sti, body=None):
    """Kassettene er felles for hele Skjold-systemet: send endringen til de andre enhetene (bakgrunn, feiler stille)."""
    def jobb():
        for p in _peers():
            if p.get("id") == device_id():
                continue
            try:
                req = urllib.request.Request(p["base"] + sti, method=metode, data=json.dumps(body or {}).encode() if body is not None else None,
                                             headers={"Content-Type": "application/json", "X-Skjold-Peer": device_id()})
                urllib.request.urlopen(req, timeout=4).read()
            except Exception as e:
                print("Kassett-synk til", p.get("navn") or p["base"], "feilet:", str(e)[:80], flush=True)
    threading.Thread(target=jobb, daemon=True).start()


def _nfc_hent_fra_andre():
    """Ved oppstart: kassetter denne enheten mangler hentes fra de andre (ny Touch får kassettene til S1)."""
    time.sleep(50)
    mine = {c["uid"] for c in nfc.list()}
    for p in _peers():
        if p.get("id") == device_id():
            continue
        try:
            with urllib.request.urlopen(p["base"] + "/api/nfc/cards", timeout=5) as r:
                for c in (json.loads(r.read()) or {}).get("cards") or []:
                    if c.get("uid") and c["uid"] not in mine:
                        nfc.put(c); mine.add(c["uid"])
        except Exception:
            pass


threading.Thread(target=lambda: _safe(_nfc_hent_fra_andre), daemon=True).start()

# Kassettspillere (ESPHome) uten fungerende Skjold-adresse får adressen til denne Skjold-en (pi/skjold_esphome.py):
# ingen IP å taste inn, og spilleren finner tilbake når en Skjold får ny adresse. KI_AMP_KASSETT_AUTO=0 slår av.
try:   # valgfri: mangler modulen (eldre installasjon), skal resten av Skjold likevel starte
    import skjold_esphome as _espmod   # noqa: E402
except ImportError as _e:
    _espmod = None
    print("Skjold Kassett: automatisk adresse er av –", _e, flush=True)


def _kassett_auto():
    time.sleep(30)
    while True:
        try:
            _espmod.pass_paa(_local_ip(), logg=lambda m: print("Skjold Kassett:", m, flush=True))
        except Exception as e:
            print("Skjold Kassett: automatisk adresse feilet:", str(e)[:120], flush=True)
        time.sleep(60)


if _espmod and os.environ.get("KI_AMP_KASSETT_AUTO", "1") != "0" and (HW or os.path.exists("/etc/ki-amp.env")):
    threading.Thread(target=_kassett_auto, daemon=True).start()


async def h_nfc(r):
    """POST /api/nfc/scan {uid,device} · POST /api/nfc/remove {uid} · GET/POST /api/nfc/cards · DELETE /api/nfc/cards/{uid}
    · POST /api/nfc/learn {timeout, kort?} · GET /api/nfc (status) · GET/POST /api/nfc/spoler (spolene i vinduet)."""
    act = r.match_info.get("act", "")
    if r.path.rstrip("/").endswith("/share/import"):
        act = "share-import"
    try:
        b = await r.json() if r.method == "POST" and r.can_read_body else {}
    except Exception:
        b = {}
    loop = asyncio.get_running_loop()
    try:
        if act == "stats":
            # Kassett-Wrapped: GET /api/nfc/stats?periode=uke|mnd|år|alt&glemt=8
            try:
                glemt = int(r.query.get("glemt") or 8)
            except ValueError:
                glemt = 8
            return web.json_response(await loop.run_in_executor(None, lambda: nfc.stats(r.query.get("periode") or "år", glemt)))
        if act == "share":
            # Del kassetter: POST {uids:[…], sky:false} → {kode, lenke, web}. sky:true → kryptert via Skjold Cloud (kort kode).
            want = [u for u in (b.get("uids") or []) if u]
            cards = [c for c in ((nfc.get(u) for u in want) if want else nfc.list()) if c]
            fra = str(b.get("fra") or NAME)[:60]
            if b.get("sky"):
                blob, key, n = _nfcmod.sky_pakk(cards, fra)
                res = await loop.run_in_executor(None, lambda: _kassett_sky("POST", "/del", {"blob": blob}))
                return web.json_response({**_nfcmod.sky_kode(res["id"], key), "delt": n, "hoppet_over": len(cards) - n,
                                          "utloper": res.get("utloper"), "sky": True})
            return web.json_response({**_nfcmod.del_kode(cards, fra), "sky": False})
        if act == "share-import":
            # Mottatt delingskode/lenke (QR) → ventende kassetter. Skjold Cloud-koder (S…) hentes og dekrypteres her.
            kode = str(b.get("kode") or b.get("lenke") or "")
            sk = _nfcmod.er_sky_kode(kode)
            if sk:
                d = await loop.run_in_executor(None, lambda: _nfcmod.sky_les(sk, lambda i: _kassett_sky("GET", "/del/" + i)["blob"]))
                res = nfc.importer_deling(d)
            else:
                res = nfc.importer_deling(kode)
            changed()
            if res["lagt_til"]:
                _toast_safe(f"{res['lagt_til']} delt{'e' if res['lagt_til'] > 1 else ''} kassett{'er' if res['lagt_til'] > 1 else ''}"
                            + (f" fra {res['fra']}" if res.get("fra") else "") + " venter på en NFC-brikke")
            return web.json_response(res)
        if act == "spillere":
            return web.json_response({"spillere": _nfc_spillere_her()})
        if act == "" and r.method == "GET":
            her = _nfc_spillere_her()
            andre = [] if any(x["aktiv"] for x in her) else await loop.run_in_executor(None, _nfc_andre_spillere)
            return web.json_response({"learning": nfc.learning(), "learn_until": nfc.learn_until, "last": nfc.last,
                                      "active": nfc.active_uid, "cards": nfc.list(), "spillere": her, "andre_spillere": andre,
                                      **nfc.oppsett()})
        if act == "oppsett":
            # Paring (hvilken Skjold spiller kassettene) og ventende album. GET: også enhetene som kan velges.
            if r.method == "POST":
                res = nfc.sett_oppsett(b); changed()
            else:
                res = nfc.oppsett()
            enheter = [{"navn": NAME, "her": True}] + [{"navn": p.get("navn"), "her": False} for p in _peers() if p.get("navn")]
            return web.json_response({**res, "enheter": enheter})
        if act == "import":
            res = nfc.importer(b.get("tekst") or "\n".join(b.get("linjer") or [])); changed()
            return web.json_response(res)
        if act == "finn":
            # Forhåndsvis hvor et album spilles fra: GET /api/nfc/finn?artist=&album=
            a_, al = (r.query.get("artist") or ""), (r.query.get("album") or "")
            lo = await loop.run_in_executor(None, lambda: _nfcmod.resolve_album(a_, al, _nfc_nd_search, _nfc_ma_search))
            return web.json_response({"losning": lo, "kilde": _nfcmod.KILDE_NAVN.get((lo or {}).get("kilde"), "")})
        if act == "sok":
            # Forslag mens du skriver: Navidrome først, så Music Assistant. GET /api/nfc/sok?q=
            q = r.query.get("q") or ""
            def sok():
                out = []
                try:
                    out += [{"artist": a.get("artist", ""), "album": a.get("name", ""), "kilde": "Navidrome"} for a in _nfc_nd_search(q)[:8]]
                except Exception:
                    pass
                try:
                    out += [{"artist": a.get("artist", ""), "album": a.get("name", ""), "kilde": a.get("provider", "") or "Music Assistant"}
                            for a in _nfc_ma_search(q)[:8]]
                except Exception:
                    pass
                return out
            return web.json_response({"treff": await loop.run_in_executor(None, sok)})
        if act == "cover":
            a_, al = (r.query.get("artist") or ""), (r.query.get("album") or "")
            res = await loop.run_in_executor(None, nfc_cover, a_, al)
            if not res:
                raise web.HTTPNotFound()
            return web.Response(body=res[0], content_type=res[1], headers={"Cache-Control": "max-age=604800"})
        fra_peer = bool(r.headers.get("X-Skjold-Peer"))
        if act == "cards":
            if r.method == "DELETE":
                uid = r.match_info.get("uid", "")
                ok = nfc.delete(uid)
                if not fra_peer:
                    _nfc_til_andre("DELETE", "/api/nfc/cards/" + urllib.parse.quote(uid))
                changed()
                return web.json_response({"ok": ok, "cards": nfc.list()})
            if r.method == "POST":
                card = nfc.put(b)
                if fra_peer and b.get("_laert") and nfc.learning():
                    # kassetten ble koblet på enheten som har kassettspilleren, mens denne ventet: ferdig her også
                    nfc.learn_until = 0.0; nfc.learn_draft = None
                    nfc.last = {"uid": card["uid"], "t": time.time(), "known": True, "navn": card["navn"]}
                elif not fra_peer:
                    _nfc_til_andre("POST", "/api/nfc/cards", card)
                changed()
                return web.json_response({"card": card, "cards": nfc.list()})
            return web.json_response({"cards": nfc.list()})
        if act == "spoler":
            # Spolene i Kassett-spillerens vindu. GET: hva motoren skal gjøre nå (ESP-en spør ofte) · POST: innstillinger.
            if r.method == "POST":
                return web.json_response(spoler.sett(b))
            _nfc_spiller_sett(r.remote)
            base = nfc_paret_base()   # paret med en annen Skjold: spolene følger den enhetens avspilling
            try:
                st = await loop.run_in_executor(None, _remote_status, base) if base else await loop.run_in_executor(None, read_status)
            except Exception:
                st = await loop.run_in_executor(None, read_status)
            svar = spoler.status(st, bool(nfc.active_uid))
            hopp = spoler.hent_hopp()
            if hopp:   # spolt i låten utenfra (Touch/Lyrion): pause, la spolene spole fysisk, og spill videre
                asyncio.ensure_future(_spol_etter_hopp(*hopp))
            return web.json_response(svar)
        if act == "label":
            # Ferdig etikettark (SVG, A4, kuttlinjer som kabinett/kassett). ?uids=A,B (tom = alle) &start=n &kutt=0
            q = r.query
            want = [x for x in (q.get("uids") or "").split(",") if x.strip()]
            cards = [nfc.get(u) for u in want] if want else nfc.list()
            cards = [c for c in cards if c]
            svg = await loop.run_in_executor(None, lambda: _nfcmod.label_sheet_svg(
                cards, nfc_label_image, int(q.get("start") or 0), q.get("kutt", "1") != "0"))
            return web.Response(text=svg, content_type="image/svg+xml",
                                headers={"Content-Disposition": 'inline; filename="kassett-etiketter.svg"'})
        if act == "ndef":
            uid = (r.query.get("uid") if r.method == "GET" else b.get("uid")) or ""
            return web.json_response({"url": _nfcmod.ndef_url(uid), "uid": _nfcmod.norm_uid(uid)})
        if act == "learn":
            # Lær-modus gjelder hele systemet: kassettspilleren kan være koblet til en annen Skjold enn den du står på
            if b.get("stop"):
                nfc.learn_until = 0.0
                if not fra_peer:
                    _nfc_til_andre("POST", "/api/nfc/learn", {"stop": True})
                return web.json_response({"learning": False})
            kort = b.get("kort") or None
            if not fra_peer and not (kort or {}).get("handling"):
                cur = await loop.run_in_executor(None, nfc_current)   # «det som spiller nå» her, ikke der spilleren er
                if cur:
                    kort = {**cur, **(kort or {})}
            res = nfc.learn(b.get("timeout") or 30, kort)
            if not fra_peer:
                _nfc_til_andre("POST", "/api/nfc/learn", {"timeout": b.get("timeout") or 30, "kort": kort})
            return web.json_response(res)
        if act == "scan":
            _nfc_spiller_sett(r.remote, b.get("device") or "", b.get("uid") or "")
            res = await loop.run_in_executor(None, lambda: nfc.scan(b.get("uid", ""), nfc_current, nfc_resolve,
                                                                    nfc.oppsett().get("paret") or ""))
            card = res["card"]
            if card and res["learned"]:   # ny kassett: til alle Skjold-enhetene (og avslutt ventingen der)
                _nfc_til_andre("POST", "/api/nfc/cards", {**card, "_laert": True})
            if card and not res["learned"]:
                if card["handling"] == "routine":
                    routines.run(str(card.get("verdi") or card.get("navn")))
                else:
                    threading.Thread(target=routines.run_steps, args=(res["steps"],), daemon=True).start()
                history_add({"t": int(time.time()), "title": card["navn"], "artist": card.get("undertittel", ""), "album": "",
                             "input": "kassett", "source": "Kassett", "station": "", "cover": card.get("omslag", "")})
            changed()
            if res.get("feil"):   # ESP-en viser rødt lys når «ok» er false
                _toast_safe(res["feil"])
            return web.json_response({"known": res["known"], "learned": res["learned"], "card": card,
                                      "ok": not res.get("feil"), "feil": res.get("feil", ""),
                                      "kilde": _nfcmod.KILDE_NAVN.get(((card or {}).get("losning") or {}).get("kilde"), "")})
        if act == "remove":
            res = nfc.removed(b.get("uid", ""))
            if res["pause"]:
                base = nfc_paret_base()
                if base:
                    await loop.run_in_executor(None, lambda: _hjul_post(base, "/api/transport", {"action": "pause"}))
                else:
                    await loop.run_in_executor(None, transport, "pause")
            return web.json_response(res)
    except (ValueError, KeyError) as e:
        return web.json_response({"error": str(e)}, status=400)
    except Exception as e:
        return web.json_response({"error": str(e)}, status=500)
    raise web.HTTPNotFound()


FEAT_ROUTES += [("GET", "/api/nfc", h_nfc), ("POST", "/api/nfc/share/import", h_nfc), ("POST", "/api/nfc/{act}", h_nfc), ("GET", "/api/nfc/{act}", h_nfc),
                ("DELETE", "/api/nfc/{act}/{uid}", h_nfc)]

# ---------- Skjold Hjul: ESPHome-fjernkontroll (pi/skjold_hjul.py, esphome/skjold-hjul.yaml) ----------
import skjold_hjul as _hjmod   # noqa: E402


def _hjul_post(base, path, body):
    req = urllib.request.Request(base.rstrip("/") + path, data=json.dumps(body).encode(), method="POST",
                                 headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=5) as resp:
        return json.loads(resp.read() or b"{}")


def _hjul_forward(base, body):
    req = urllib.request.Request(base.rstrip("/") + "/api/hjul/event", data=json.dumps(body).encode(), method="POST",
                                 headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=5) as resp:
        return json.loads(resp.read() or b"{}")


def _hjul_volume():
    return state["hp_volume"] if ((S1F or HP_DEV_ENV) and state.get("headphones") and settings().get("hpOwn", True)) else state["volume"]


hjul = _hjmod.Hjul({"get_volume": _hjul_volume, "set_volume": set_volume, "transport": lambda a: transport(a),
                    "playing": lambda: read_status().get("playing"),
                    "run_steps": lambda st: threading.Thread(target=routines.run_steps, args=(st,), daemon=True).start(),
                    "steps_for": _nfcmod.steps_for, "clean_card": _nfcmod.clean_card, "peers": _peers, "forward": _hjul_forward},
                   os.path.join(FEAT_DIR, "hjul.json"))


async def h_hjul(r):
    """GET /api/hjul (oppsett, enheter, rom) · POST /api/hjul {favoritter, steg, enheter, glem}
    · POST /api/hjul/event {device, type: rot|klikk|dobbel|lang|fav|hei, delta, n, batteri}."""
    act = r.match_info.get("act", "")
    try:
        b = await r.json() if r.method == "POST" and r.can_read_body else {}
    except Exception:
        b = {}
    loop = asyncio.get_running_loop()
    try:
        if act == "event":
            res = await loop.run_in_executor(None, hjul.event, b)
            return web.json_response(res)
        if r.method == "POST":
            res = hjul.set_config(b); changed()
            return web.json_response(res)
        return web.json_response(hjul.config())
    except (ValueError, KeyError) as e:
        return web.json_response({"error": str(e)}, status=400)
    except Exception as e:
        return web.json_response({"error": str(e)}, status=500)


FEAT_ROUTES += [("GET", "/api/hjul", h_hjul), ("POST", "/api/hjul", h_hjul), ("POST", "/api/hjul/{act}", h_hjul)]


# ---------- Skjold Stav: fjernkontrollen melder seg (pi/skjold_stav.py, esphome/skjold-fjernkontroll*.yaml) ----------
import skjold_stav as _stavmod   # noqa: E402


def _stav_tast(ev):
    # egen hendelse i /api/status (ikke last_event, som er power-knappen): integrasjonene avfyrer når seq endres
    state["stav_event"] = {**ev, "t": time.time(), "seq": int((state.get("stav_event") or {}).get("seq", 0)) + 1}
    _webhook("stav_tast", ev)
    changed()


stav = _stavmod.Stav({"on_tast": _stav_tast}, os.path.join(FEAT_DIR, "stav.json"))


async def h_stav(r):
    """GET /api/stav → {seq, enheter:{id:{navn,batteri,lader,versjon,sist,tilkoblet,tast:{knapp,type,t,seq}}}}
    · POST /api/stav {id, navn, batteri, lader, versjon, tast?, type?} (fra Staven) · POST /api/stav {glem: id}."""
    if r.method == "GET":
        return web.json_response(stav.config())
    try:
        b = await r.json()
    except Exception:
        b = {}
    if not isinstance(b, dict):
        return web.json_response({"error": "forventer et objekt"}, status=400)
    if b.get("glem"):
        res = stav.glem(b["glem"]); changed()
        return web.json_response(res)
    try:
        return web.json_response(stav.meld(b, r.remote or ""))
    except ValueError as e:
        return web.json_response({"error": str(e)}, status=400)


FEAT_ROUTES += [("GET", "/api/stav", h_stav), ("POST", "/api/stav", h_stav)]


# ---------- Skjold IR: send en IR-kode via dokka eller en Skjold IR-sender (esphome/skjold-ir.yaml) ----------
IR_PORT = 4747
IR_PROT = {"nec": 1, "samsung": 2, "sony": 3, "rc5": 4, "lg": 5}


def ir_pakke(maal, prot, data, bits=0) -> bytes:
    """«SKIR1 <mål> <protokoll> <hex> <bits>» – samme pakke som Skjold Stav sender."""
    maal = str(maal or "alle").strip().lower().replace(" ", "")[:23] or "alle"
    p = IR_PROT.get(str(prot).lower(), prot)
    p = int(p)
    if not 1 <= p <= 5:
        raise ValueError("protokoll må være 1–5 (nec, samsung, sony, rc5, lg)")
    d = int(str(data), 16) if isinstance(data, str) else int(data)
    if not 0 <= d <= 0xFFFFFFFF:
        raise ValueError("data utenfor 32 bit")
    return f"SKIR1 {maal} {p} {d:08X} {int(bits or 0)}".encode()


def ir_send(maal, prot, data, bits=0):
    pk = ir_pakke(maal, prot, data, bits)
    sk = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        sk.setsockopt(socket.SOL_SOCKET, socket.SO_BROADCAST, 1)
        sk.sendto(pk, ("255.255.255.255", IR_PORT))   # én gang: en kode sendt to ganger ville slått TV-en av og på
    finally:
        sk.close()
    return pk.decode()


async def h_ir(r):
    """POST /api/ir {mål: "dokk"|"skap"|"alle", protokoll: 1–5|"nec"…, data: "00FF02FD"|int, bits: 0}
    → sender koden som UDP-kringkasting til Skjold IR-senderne (og dokka)."""
    try:
        b = await r.json()
    except Exception:
        b = {}
    try:
        sendt = ir_send(b.get("mål") or b.get("maal") or b.get("target") or "alle", b.get("protokoll") or b.get("protocol") or 1,
                        b.get("data", 0), b.get("bits") or 0)
    except (ValueError, TypeError) as e:
        return web.json_response({"error": str(e)}, status=400)
    except OSError as e:
        return web.json_response({"error": str(e)}, status=503)
    return web.json_response({"ok": True, "sendt": sendt})


FEAT_ROUTES += [("POST", "/api/ir", h_ir)]


# ---------- Skjold Sensor: romsensorene på nettet (pi/skjold_sensorer.py) til Home Assistant og appene ----------
import skjold_sensorer as _sensmod   # noqa: E402
sensorer = _sensmod.Sensorer({"changed": lambda: changed()})
if os.environ.get("KI_AMP_SENSORER", "1") != "0":   # finnes ikke avahi-browse, stopper søket stille
    sensorer.start()


async def h_sensorer(_r):
    """GET /api/sensorer → {enheter: {mac: {navn, ip, tilkoblet, sist, verdier: {Temperatur, Luftfuktighet, Lys, Bevegelse, …}}}}"""
    return web.json_response(sensorer.status())


async def h_sensorer_sett(r):
    """POST /api/sensorer/sett {mac, navn, verdi}: endrer Oppdateringsintervall, Bevegelse av etter,
    Tilstedeværelse av etter eller Status-LED på en Skjold Sensor."""
    try:
        b = await r.json()
        await asyncio.get_running_loop().run_in_executor(None, sensorer.sett, str(b["mac"]), str(b["navn"]), b["verdi"])
    except (KeyError, ValueError, TypeError) as e:
        return web.json_response({"error": str(e)}, status=400)
    except LookupError as e:
        return web.json_response({"error": str(e)}, status=404)
    except OSError as e:
        return web.json_response({"error": str(e)}, status=502)
    changed()
    return web.json_response(sensorer.status())


FEAT_ROUTES += [("GET", "/api/sensorer", h_sensorer), ("POST", "/api/sensorer/sett", h_sensorer_sett)]


# ---------- Skjold Kassetthylle: ta ut en kassett = spill den (pi/skjold_hylle.py, esphome/skjold-hylle.yaml) ----------
import skjold_hylle as _hymod   # noqa: E402


def _hylle_spill(uid, device):
    """Samme som at kassetten settes inn i kassettspilleren: /api/nfc/scan (paret enhet, album-oppslag, historikk)."""
    req = urllib.request.Request(f"http://127.0.0.1:{PORT}/api/nfc/scan", method="POST",
                                 data=json.dumps({"uid": uid, "device": device}).encode(), headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=20) as resp:
        return json.loads(resp.read() or b"{}")


def _hylle_stopp(uid):
    nfc.removed(uid)
    base = nfc_paret_base()
    try:
        if base:
            _hjul_post(base, "/api/transport", {"action": "pause"})
        else:
            transport("pause")
    except Exception as e:
        print("Kassetthylle: pause:", e, flush=True)
    changed()


hylle = _hymod.Hylle({"spill": _hylle_spill, "stopp": _hylle_stopp, "kjent": lambda u: bool(nfc.get(u)),
                      "aktiv": lambda: nfc.active_uid}, os.path.join(FEAT_DIR, "hylle.json"))


async def h_hylle(r):
    """GET /api/hylle (hyller og plasser) · GET /api/hylle/lys?device= (én bokstav per plass: s/i/t/u)
    · POST /api/hylle/event {device, plass, uid, type: inn|ut|hei, antall?} · POST /api/hylle {device, navn?, antall?, glem?}."""
    act = r.match_info.get("act", "")
    loop = asyncio.get_running_loop()
    try:
        if act == "lys":
            return web.Response(text=hylle.lys(r.query.get("device", "hylle")), content_type="text/plain")
        if r.method == "POST":
            b = await r.json()
            if act == "event":
                res = await loop.run_in_executor(None, hylle.event, b)
                changed()
                return web.json_response(res)
            return web.json_response(hylle.sett(b))
        return web.json_response(hylle.status())
    except ValueError as e:
        return web.json_response({"error": str(e)}, status=400)


FEAT_ROUTES += [("GET", "/api/hylle", h_hylle), ("POST", "/api/hylle", h_hylle),
                ("GET", "/api/hylle/{act}", h_hylle), ("POST", "/api/hylle/{act}", h_hylle)]

# ---------- Skjold Røst: ESP32-høyttalere via Lyrion (pi/skjold_rost.py, firmware/rost/) ----------
import skjold_rost as _rostmod   # noqa: E402


def _mini_rpc(player, cmd):
    if not lyr.host:
        raise RuntimeError("Lyrion ikke funnet")
    body = json.dumps({"id": 1, "method": "slim.request", "params": [player, cmd]}).encode()
    req = urllib.request.Request(f"http://{lyr.host}:{lyr.port}/jsonrpc.js", data=body, headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=4) as resp:
        return json.loads(resp.read()).get("result", {}) or {}


minis = _rostmod.Minis(_mini_rpc, lambda: lyr.player, lambda: state["presets"])
dusj = _rostmod.Dusj(minis, os.path.join(FEAT_DIR, "rost_dusj.json"))


def _dusj_loop():
    n = 0
    while True:
        time.sleep(5)
        try:
            if n % 120 == 0:          # hvert 10. minutt: hold dusj-favoritten på preset 5 (nye Røst-er, endrede favoritter)
                dusj.legg_paa_preset()
            dusj.tick()
        except Exception as e:
            print("Røst dusj:", e, flush=True)
        n += 1


threading.Thread(target=_dusj_loop, daemon=True, name="rost-dusj").start()


async def h_rost_dusj(r):
    """GET/POST /api/rost/dusj {på, favoritt, minutter}: dusj-modus (langt trykk på ⏻ på Røst)."""
    loop = asyncio.get_running_loop()
    if r.method == "POST":
        b = await r.json()
        return web.json_response(await loop.run_in_executor(None, dusj.sett, b))
    return web.json_response(dusj.status())


async def h_mini(r):
    """GET /api/rost (Røst-høyttalere i Lyrion) · POST /api/rost {id, action: sync|unsync|volume|power|presets, value}."""
    loop = asyncio.get_running_loop()
    if r.method == "POST":
        try:
            b = await r.json()
            return web.json_response(await loop.run_in_executor(None, minis.act, b))
        except Exception as e:
            return web.json_response({"ok": False, "error": str(e)}, status=400)
    return web.json_response(await loop.run_in_executor(None, minis.list))


FEAT_ROUTES += [("GET", "/api/rost/dusj", h_rost_dusj), ("POST", "/api/rost/dusj", h_rost_dusj),
                ("GET", "/api/rost", h_mini), ("POST", "/api/rost", h_mini),
                ("GET", "/api/mini", h_mini), ("POST", "/api/mini", h_mini)]   # /api/mini: gammelt navn

AVAHI_SVC = "/etc/avahi/services/skjold.service"


def start_mdns_avahi():
    """Annonser via avahi-daemon (kjører allerede for AirPlay). To mDNS-svarere på samme maskin (avahi + python-zeroconf)
    gjør at spørringer fra Home Assistant/Homey ofte ikke blir besvart – derfor avahi når den finnes."""
    if not os.path.isdir(os.path.dirname(AVAHI_SVC)) or subprocess.run(["systemctl", "is-active", "--quiet", "avahi-daemon"]).returncode != 0:
        return False
    from xml.sax.saxutils import escape
    txt = {"id": device_id(), "version": VERSION, "name": NAME, "type": "pultforsterker", "product": PRODUCT, "path": "/api/status"}
    rec = "".join(f"<txt-record>{escape(k)}={escape(str(v))}</txt-record>" for k, v in txt.items())
    xml = ('<?xml version="1.0" standalone=\'no\'?>\n<!DOCTYPE service-group SYSTEM "avahi-service.dtd">\n'
           f'<service-group><name>{escape(NAME)}</name><service><type>_kipultamp._tcp</type><port>{PORT}</port>{rec}</service></service-group>\n')
    try:
        old = open(AVAHI_SVC).read() if os.path.exists(AVAHI_SVC) else ""
        if old != xml:
            open(AVAHI_SVC, "w").write(xml)   # avahi leser mappen på nytt av seg selv (inotify)
        print(f"mDNS (avahi): {NAME}._kipultamp._tcp port {PORT}", flush=True); return True
    except Exception as e:
        print("avahi-tjeneste ikke skrevet:", repr(e), flush=True); return False


def start_mdns():
    resolve_device_id()   # før annonseringen: unik ID hvis vertsnavnet er tatt på nettet (ny installasjon)
    if start_mdns_avahi():
        return None
    try:
        from zeroconf import ServiceInfo, Zeroconf
        info = ServiceInfo("_kipultamp._tcp.local.", f"{NAME}._kipultamp._tcp.local.",
                           addresses=[socket.inet_aton(_local_ip())], port=PORT,
                           properties={"id": device_id(), "version": VERSION, "name": NAME, "type": "pultforsterker",
                                       "product": PRODUCT, "path": "/api/status"},
                           server=f"{socket.gethostname()}.local.")
        zc = Zeroconf(); zc.register_service(info)
        print(f"mDNS: {NAME}._kipultamp._tcp på {_local_ip()}:{PORT}", flush=True); return zc
    except Exception as e:
        print("mDNS ikke startet:", repr(e), flush=True); return None


# ---------- Skjold S1 rev F: nattmodus, bursdagshilsen, knapper og WebSocket ----------
_s1f = {"controls": None, "hw": None}


def power_event(kind, src="Skjold"):
    """single_press / double_press / long_press på power: MQTT (HA event + device trigger) og webhook."""
    _mqtt_events.append(kind)
    ev = {"type": "event", "name": "power_" + kind, "device": NAME, "src": src}
    if kind == "double_press":
        ev["action"] = "nattmodus" if int(settings().get("dblPower", 0) or 0) == 0 else "av"
    state["last_event"] = {**ev, "t": time.time(), "seq": int((state.get("last_event") or {}).get("seq", 0)) + 1}
    _webhook("power_" + kind, ev)
    changed()


def night_set(on, src="Skjold", steps=None):
    """Sett nattmodus. Endrer ikke av/på. Ingen ekko: samme verdi utenfra gjør ingenting."""
    on = bool(on)
    if on == bool(state.get("night")) and src != "Skjold":
        return
    state["night"] = on
    state["night_ev"] = {"on": on, "src": src, "steps": steps if isinstance(steps, list) else None, "t": time.time()}
    if _s1f["controls"]:
        _s1f["controls"].flash_night()
    _webhook("night", {"on": on, "src": src})
    changed()
    print(f"Nattmodus {'på' if on else 'av'} ({src})", flush=True)


def night_toggle(src="Skjold"):
    night_set(not state.get("night"), src)


def night_steps(payload):
    import skjold_s1f as _s1
    steps = _s1.parse_steps(payload)
    if steps is not None and state.get("night_ev"):
        state["night_ev"] = {**state["night_ev"], "steps": steps}; changed()


S1F_UI = os.environ.get("KI_AMP_S1F_UI", "http://127.0.0.1:8766")   # skjold-ui (skjermen) – se pi/skjold_ui/KONTRAKT.md


def s1f_ui_event(ev, src, d=0):
    """Gi skjermen hendelsen først. True = skjold-ui brukte den (hilsen, meny, hjul holdt) – ikke gjør noe her."""
    try:
        req = urllib.request.Request(S1F_UI + "/ui/event", data=json.dumps({"ev": ev, "src": src, "d": d}).encode(),
                                     headers={"Content-Type": "application/json"})
        with urllib.request.urlopen(req, timeout=0.3) as r:
            return bool(json.loads(r.read() or b"{}").get("consumed"))
    except Exception:
        return False   # skjold-ui kjører ikke: knappene virker som vanlig


def s1f_hold():
    c = _s1f["controls"]
    return c.hold if c else None


def s1f_ui():
    c = _s1f["controls"]
    return c.ui if c else None


def _s1f_api():
    from types import SimpleNamespace as NS
    return NS(state=state, set_input=lambda i: set_input(i), set_power=set_power, set_mute=set_mute, set_volume=set_volume,
              transport=transport, bt_pairing=lambda on: bt_pairing(on, "knapp"), step_preset=step_preset, save_preset=save_preset,
              play_preset=lambda n: play_preset(n), usb_toggle=usbsw.toggle, usb_set=usbsw.set,
              reboot=lambda: system_reboot(why="POWER holdt"), factory_reset=lambda: factory_reset(), input_event=lambda: (input_event(), changed()), night_toggle=night_toggle, night_set=night_set,
              power_event=power_event, smenu_open=smenu_open, smenu_close=smenu_close, smenu_step=smenu_step,
              smenu_press=smenu_press, smenu_is_open=lambda: bool(smenu["open"]), smenu_idx=lambda: smenu["idx"] if smenu["open"] else None,
              settings=settings, ui_event=s1f_ui_event, hold_routine=lambda b: s1_hold_routine(b), set_headphones=set_headphones, led_scale=lambda: led_level(),
              settings_patch=update_settings, settings_reset=lambda: update_settings({k: v for k, v in SETTINGS_DEF.items() if k != "eq"}),
              presets_set=_s1f_presets_set, bt_forget=_bt_forget_all, speaker_test=lambda ch: threading.Thread(target=_test_tone, args=(ch,), daemon=True).start(),
              test_voice=lambda: voice.say("power_on"), preview_clock=lambda: state.update(ui_event={"name": "preview_clock", "t": time.time()}) or changed())


def wifi_forget_all(run=subprocess.run):
    """Sletter alle lagrede Wi-Fi-nett (NetworkManager). Returnerer antallet."""
    n = 0
    try:
        out = run(["nmcli", "-t", "-f", "UUID,TYPE", "connection", "show"], capture_output=True, text=True, timeout=8).stdout
        for line in out.splitlines():
            uuid, _, typ = line.partition(":")
            if typ.strip() == "802-11-wireless" and uuid:
                run(["nmcli", "connection", "delete", "uuid", uuid], capture_output=True, timeout=8); n += 1
    except Exception as e:
        print("Wi-Fi glem:", e, flush=True)
    return n


def _wired_up():
    for n in ("eth0", "end0"):
        try:
            with open(f"/sys/class/net/{n}/carrier") as f:
                if f.read().strip() == "1":
                    return True
        except OSError:
            pass
    return False


def factory_reset(why="POWER holdt i 10 s"):
    """Tilbake til fabrikkinnstillinger: innstillinger og Blåtann-paringer slettes, første oppsett vises igjen, og enheten
    starter på nytt. Virker uten nett og i standby.

    Wi-Fi-nettene slettes når enheten kan nås etterpå: oppsett-nettet er på (standard) og enheten har Wi-Fi, det står en
    nettverkskabel i, eller KI_AMP_RESET_WIFI=1 er satt. Etter omstart starter oppsett-nettet «Skjold-oppsett-XXXX».
    KI_AMP_RESET_WIFI=0 beholder alltid nettene."""
    print(f"Tilbakestilling ({why})", flush=True)
    update_settings({**{k: v for k, v in SETTINGS_DEF.items() if k != "eq"}, "setupDone": False})
    _bt_forget_all()
    rw = os.environ.get("KI_AMP_RESET_WIFI", "").strip()
    if rw != "0" and (rw == "1" or _wired_up() or (SETUP_NET_ON and setupnet.wifi_dev())):
        print("Tilbakestilling: slettet", wifi_forget_all(), "Wi-Fi-nett", flush=True)
    else:
        print("Tilbakestilling: Wi-Fi beholdes (ingen vei tilbake uten oppsett-nett eller kabel)", flush=True)
    state["night"] = False; state["mute"] = False
    save_state()
    system_reboot(why="Tilbakestilt")


def _s1f_presets_set(lst):
    cur = list(state["presets"])
    for i, p in enumerate(lst[:6]):
        if p.get("url"):
            while len(cur) <= i: cur.append(None)
            cur[i] = {"title": p.get("title", ""), "url": p["url"], "icon": (cur[i] or {}).get("icon", "")}
    state["presets"] = norm_presets(cur); changed()


def _bt_forget_all():
    try:
        out = subprocess.run(["bluetoothctl", "devices", "Paired"], capture_output=True, text=True, timeout=5).stdout
        for line in out.splitlines():
            parts = line.split()
            if len(parts) >= 2 and parts[0] == "Device":
                subprocess.run(["bluetoothctl", "remove", parts[1]], capture_output=True, timeout=5)
    except Exception as e:
        print("BT glem:", e, flush=True)


def s1f_start():
    import skjold_s1f as _s1
    api = _s1f_api()
    _s1f["controls"] = _s1.S1FControls(api, S1F_PINS.get("timing"))
    if not HW:
        print("S1F: kjører uten GPIO (bare API/WebSocket)", flush=True); return
    try:
        _s1f["hw"] = _s1.S1FHardware(S1F_PINS, _s1f["controls"], api)
        b = S1F_PINS.get("buttons") or {}; e = S1F_PINS.get("encoder") or {}
        print(f"S1F: knapper {b}, volumhjul {e}, relé {S1F_PINS.get('relay')}, pinner fra {S1F_PINS.get('_file')}", flush=True)
    except Exception as ex:
        print("S1F: GPIO feilet:", ex, flush=True)


# ---------- S1 rev F: pinne-editoren i web-UI-et (Innstillinger → Maskinvare → Pinner) ----------
def _s1f_pins_sjekk(r):
    """Bare på S1 rev F, og bare fra hjemmenettet (samme opphavssjekk som /api/settings, se _origin_ok)."""
    if not S1F:
        return web.json_response({"error": "pinne-editoren finnes bare på Skjold S1 rev F (KI_AMP_BOARD=s1f)"}, status=404)
    if not _origin_ok(r):
        return web.json_response({"error": "bare tillatt fra hjemmenettet"}, status=403)
    return None


def _s1f_restart_snart(sek=1.0):
    """Start ki-amp på nytt litt etter at svaret er sendt, så de nye pinnene tas i bruk (systemd gjør jobben)."""
    def _kjør():
        print("S1F: pinnene er endret – starter ki-amp på nytt", flush=True)
        try:
            subprocess.Popen(["systemctl", "restart", "--no-block", "ki-amp"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        except Exception as e:
            print("S1F: klarte ikke å starte ki-amp på nytt:", e, flush=True)
    asyncio.get_running_loop().call_later(sek, _kjør)


def _s1f_pins_info():
    import skjold_s1f as _s1
    nå = _s1.load_pins()
    try:
        std = _s1.pin_bruk(_s1.load_pins(_s1.standard_fil()))
    except FileNotFoundError:
        std = None
    hw = _s1f.get("hw")
    return {"fil": nå.get("_file"), "egen_fil": _s1.ETC_PINS, "overstyrt": os.path.exists(_s1.ETC_PINS),
            "pinner": _s1.pin_bruk(nå), "aktive": _s1.pin_bruk(S1F_PINS) if S1F_PINS else None, "standard": std,
            "maskinvarefeil": list(getattr(hw, "feil", []) or []), "regler": _s1.pinne_regler()}


async def h_s1f_pins(r):
    """GET /api/s1f/pins → pinnene på S1 rev F (fila som brukes, de som kjører nå, standardverdiene og reglene).
    POST {pinner: {funksjon: BCM|null}} validerer og skriver /etc/skjold/s1f_pins.yaml og starter ki-amp på nytt.
    POST {pinner, dry_run: true} validerer bare. Bare på hjemmenettet og bare med KI_AMP_BOARD=s1f."""
    nei = _s1f_pins_sjekk(r)
    if nei is not None:
        return nei
    import skjold_s1f as _s1
    loop = asyncio.get_running_loop()
    if r.method == "GET":
        return web.json_response(await loop.run_in_executor(None, _s1f_pins_info))
    b = await r.json()
    if not isinstance(b, dict) or not isinstance(b.get("pinner"), dict):
        return web.json_response({"error": "forventer {\"pinner\": {funksjon: gpio}}"}, status=400)
    if b.get("dry_run"):
        full = {**_s1.pin_bruk(_s1.load_pins()), **b["pinner"]}
        return web.json_response(_s1.valider_pinner(full))
    try:
        res = await loop.run_in_executor(None, _s1.lagre_pinner, b["pinner"])
    except ValueError as e:
        v = e.args[1] if len(e.args) > 1 else {"feil": [str(e)], "advarsler": []}
        return web.json_response({"error": "pinnene ble ikke lagret: " + str(e.args[0]), **v}, status=400)
    except OSError as e:
        return web.json_response({"error": f"kunne ikke skrive {_s1.ETC_PINS}: {e}"}, status=500)
    print(f"S1F: nye pinner lagret i {res['fil']}", flush=True)
    omstart = b.get("restart", True) is not False
    if omstart:
        _s1f_restart_snart()
    return web.json_response({**res, "restart": omstart})


async def h_s1f_pins_reset(r):
    """POST /api/s1f/pins/reset → slett /etc/skjold/s1f_pins.yaml (standardpinnene brukes igjen) og start ki-amp på nytt."""
    nei = _s1f_pins_sjekk(r)
    if nei is not None:
        return nei
    import skjold_s1f as _s1
    try:
        fantes = _s1.tilbakestill_pinner()
    except OSError as e:
        return web.json_response({"error": f"kunne ikke slette {_s1.ETC_PINS}: {e}"}, status=500)
    if fantes:
        _s1f_restart_snart()
    return web.json_response({"ok": True, "slettet": fantes, "restart": fantes})


async def h_night(r):
    if r.method == "POST":
        try:
            b = await r.json()
        except Exception:
            b = {}
        if "on" in b:
            night_set(bool(b["on"]), str(b.get("src") or "Appen"), b.get("steps"))
        else:
            night_toggle(str(b.get("src") or "Appen"))
    return web.json_response({"on": bool(state.get("night")), "ev": state.get("night_ev")})


async def h_ws(r):
    """WebSocket med meldingene fra designet (state, input, wl, src, vol, mute, power, pause, next, set, presets,
    forget, reset, setup, setupTest, testVoice, previewClock, updSync, nightMode, nightState)."""
    import skjold_s1f as _s1
    ws = web.WebSocketResponse(heartbeat=25)
    await ws.prepare(r)
    api = _s1f_api()
    last = [None]

    async def pump():
        while not ws.closed:
            try:
                m = _s1.design_state(read_status(), settings())
                js = json.dumps(m, ensure_ascii=False, default=str)
                if js != last[0]:
                    last[0] = js; await ws.send_str(js)
            except Exception as e:
                print("ws:", e, flush=True)
            await asyncio.sleep(0.25)
    task = asyncio.create_task(pump())
    try:
        async for msg in ws:
            if msg.type != web.WSMsgType.TEXT:
                continue
            try:
                m = json.loads(msg.data)
                if m.get("type") == "hello":
                    last[0] = None; continue
                res = await asyncio.to_thread(_s1.ws_command, m, api)
                if res:
                    await ws.send_str(json.dumps(res, ensure_ascii=False))
            except Exception as e:
                await ws.send_str(json.dumps({"type": "error", "error": str(e)}, ensure_ascii=False))
    finally:
        task.cancel()
    return ws


def _notify_watchdog(addr):
    with socket.socket(socket.AF_UNIX, socket.SOCK_DGRAM) as sock:
        sock.setblocking(False)
        sock.sendto(b"WATCHDOG=1", "\0" + addr[1:] if addr.startswith("@") else addr)


async def enhetsvakt():
    # Send fra selve API-løkka. En separat tråd ville også svart ved heng.
    addr = os.environ.get("NOTIFY_SOCKET")
    sist_start = -300
    while True:
        if addr:
            try:
                _notify_watchdog(addr)
            except OSError as e:
                print("Systemd-vakt:", e, flush=True)
        now = time.monotonic()
        if PRODUCT == "touch" and touch.skjerm_tid and now - touch.skjerm_tid > 90 and now - sist_start > 300:
            sist_start = now
            touch.skjerm_tid = 0.0
            print("Touch-skjermen svarer ikke. Starter bare kiosken på nytt.", flush=True)
            try:
                await asyncio.to_thread(subprocess.run, ["systemctl", "--no-block", "try-restart", "skjold-touch.service"], timeout=5)
            except (OSError, subprocess.TimeoutExpired) as e:
                print("Touch-vakt:", e, flush=True)
        await asyncio.sleep(15)


class RomHjul:
    """Slå sammen raske hakk, og send bare relative endringer til valgt rom på LAN."""
    def __init__(self):
        self.vent = {}
        self.task = None

    def legg_til(self, rom, steg):
        self.vent[rom] = self.vent.get(rom, 0) + steg
        if not self.task or self.task.done():
            self.task = asyncio.create_task(self.send())

    async def send(self):
        import aiohttp
        while self.vent:
            await asyncio.sleep(0.06)
            rom, steg = self.vent.popitem()
            if not steg or rom != touch.fjernrom or time.monotonic() - touch.skjerm_tid >= 20:
                continue
            p = sky.lan.peers.get(rom) if sky.lan else None
            if not p or not _privat_ip(p.get("ip")) or p.get("port") != PORT:
                continue
            try:
                async with sky.http().post(f"http://{p['ip']}:{PORT}/api/volume", json={"delta": steg},
                                           allow_redirects=False, timeout=aiohttp.ClientTimeout(total=2)) as r:
                    r.raise_for_status()
            except (aiohttp.ClientError, asyncio.TimeoutError):
                self.vent.clear()  # ikke spill av gamle volumendringer når rommet kommer tilbake


async def on_startup(app):
    loop = asyncio.get_running_loop()
    hjul = RomHjul()
    touch.ctx["rom_step"] = lambda rom, d: loop.call_soon_threadsafe(hjul.legg_til, rom, d)
    app["enhetsvakt"] = asyncio.create_task(enhetsvakt())
    # zeroconf sin synkrone API kan ikke kalles fra aiohttp-løkka (gir EventLoopBlocked etter 10 s) – kjør i egen tråd
    app["zc"] = await asyncio.get_running_loop().run_in_executor(None, start_mdns)
    app["btn"] = setup_buttons()
    if S1F:
        s1f_start()
    if TOUCH_HW:
        touch_hw_start()
    app["pair"] = asyncio.create_task(pairing_task())
    app["menu"] = asyncio.create_task(menu_task())
    # Romvelgeren og hjulet trenger lokal oppdagelse også uten Cloud.
    sky.ident = device_id(); sky.lan = LanPeers(sky.ident); sky.lan.start()
    if os.environ.get("KI_AMP_SKY", "1") != "0":   # Skjold-hjem: sky-relé (gjør ingenting før enheten er koblet)
        app["sky"] = asyncio.create_task(sky.run())
        app["cloud"] = asyncio.create_task(cloud_task())
    if node_leds:
        apply_node_leds(); threading.Thread(target=node_led_thread, daemon=True, name="node-led").start()
    if SETUP_NET_ON:
        threading.Thread(target=_setupnet_loop, daemon=True, name="oppsett-nett").start()
        try:      # port 80: fanget portal og http://<navn>.local uten portnummer. Er porten opptatt, hopper vi over.
            p80 = web.Application(); p80.router.add_route("*", "/{tail:.*}", h_port80)
            app["p80"] = web.AppRunner(p80); await app["p80"].setup()
            await web.TCPSite(app["p80"], "0.0.0.0", 80).start()
        except OSError as e:
            print("Port 80 er ikke ledig – oppsettsiden nås på port", PORT, f"({e})", flush=True)


async def on_cleanup(app):
    if app.get("enhetsvakt"):
        app["enhetsvakt"].cancel()
    if app.get("p80"):
        await app["p80"].cleanup()
    if app.get("sky"):
        app["sky"].cancel()
    await sky.close()
    if sky.lan:
        sky.lan.close()
    if app.get("zc"):
        await asyncio.get_running_loop().run_in_executor(None, app["zc"].close)


def main():
    load_state()
    state["boot_s"] = read_boot_time()
    if state["input"] not in INPUTS:   # f.eks. «aux» lagret fra et annet kort
        state["input"] = "airplay"
    state["usbsw"], state["usb_pc_names"] = False, USBSW_NAMES
    state["voice_profiles"] = VOICE_PROFILES
    if state.get("voice_profile") not in VOICE_PROFILES:
        state["voice_profile"] = "en"
    threading.Thread(target=voice.warm, daemon=True).start()   # etter load_state: riktig profil
    threading.Thread(target=_plugins_thread, daemon=True).start()
    if plug_cfg("record").get("smb_share"):   # monter SMB-delingen for radioopptak ved oppstart
        threading.Thread(target=rec_smb_ensure, daemon=True).start()
    threading.Thread(target=sync_apply, daemon=True).start()   # synkron multiroom / trådløs sub
    threading.Thread(target=hk_apply, daemon=True).start()   # Apple Hjem (HomeKit), hvis slått på   # sovetimer, vekkerklokke, volumtak, historikk, scrobbling
    apply_settings()   # navn på USB-switch, maksvolum osv. fra lagrede innstillinger
    usbsw.start()
    if settings()["vstart"] and str(settings()["vstart"]).isdigit() and VSTART[int(settings()["vstart"])]:
        state["volume"] = VSTART[int(settings()["vstart"])]   # startvolum
    apply_power(); changed()
    threading.Thread(target=_boot_release, daemon=True).start()   # høyttalerne på først når lyden er klar
    if BOARD == "node" and HW and NAME == NAME_ENV:   # Blåtann-navnet følger spillernavnet («Skjold Node»); ellers apply_name
        threading.Thread(target=lambda: subprocess.run(["bluetoothctl", "system-alias", NAME], check=False, timeout=10,
                         stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL), daemon=True).start()
    threading.Thread(target=follow_source, daemon=True).start()   # auto-kilde (kan slås av) + BT-talemeldinger
    if PLEX_ON:
        threading.Thread(target=plex_thread, daemon=True).start()   # Plex: «spiller nå» + auto-kilde
    if BOARD == "node" and NODE_GPIO and HW and os.environ.get("KI_AMP_NODE_POT", "1") == "1":
        threading.Thread(target=node_pot_thread, daemon=True).start()   # volum fra potmeteret (ADS1115 eller RC)
    pot = os.environ.get("KI_AMP_POT", "")
    if pot.startswith("rc:"):   # rc:24 eller rc:24:inv (snu retningen)
        parts = pot.split(":")
        threading.Thread(target=pot_thread, args=(int(parts[1]), len(parts) > 2 and parts[2] == "inv"), daemon=True).start()
    app = web.Application(middlewares=[cors_mw], client_max_size=48 * 1024 * 1024)   # romkorreksjon-opptak
    app.add_routes([web.get("/api/status", h_status), web.get("/api/ws", h_ws), web.get("/api/night", h_night), web.post("/api/night", h_night), web.get("/api/events", h_events), web.post("/api/power", h_power), web.post("/api/toggle", h_toggle),
                    web.post("/api/input", h_input), web.post("/api/volume", h_volume), web.post("/api/mute", h_mute),
                    web.post("/api/bt", h_bt), web.post("/api/settings/reset", h_settings_reset), web.post("/api/loudness", h_loudness), web.post("/api/play", h_play), web.get("/api/plugins", h_plugins_get), web.get("/api/backup", h_backup_get), web.post("/api/backup", h_backup_post), web.post("/api/restore", h_restore), web.get("/api/wrapped", h_wrapped), web.get("/api/roon", h_roon), web.post("/api/roon", h_roon), web.get("/api/plexamp", h_plexamp), web.post("/api/plexamp", h_plexamp), web.get("/api/homekit", h_homekit), web.post("/api/homekit", h_homekit), web.get("/api/cloud", h_cloud), web.post("/api/cloud", h_cloud), web.get("/api/matter", h_matter), web.post("/api/matter", h_matter), web.post("/api/plugins/{pid}", h_plugin_post), web.get("/api/lyrics", h_lyrics), web.get("/api/history", h_history), web.get("/api/recent", h_recent), web.post("/api/voice/play", h_stemme_spill), web.post("/api/recent/play", h_recent), web.get("/api/recordings", h_recordings), web.post("/api/recordings", h_recordings_post), web.get("/api/recordings/file/{name}", h_recording_file), web.get("/api/recordings/feed.xml", h_rec_feed), web.get("/api/recordings/prog/{prog}/{name}", h_rec_prog_file), web.get("/api/recordings/guide", h_rec_guide), web.get("/api/changelog", h_changelog), web.get("/api/snapcast", h_snapcast), web.post("/api/snapcast", h_snapcast), web.post("/api/roomeq/sweep", h_roomeq_sweep), web.post("/api/xtc/test", h_xtc_test), web.get("/api/placement", h_placement), web.post("/api/placement", h_placement), web.post("/api/placement/play", h_placement_play), web.post("/api/placement/start", h_placement_start), web.post("/api/placement/analyze", h_placement_analyze), web.post("/api/placement/record", h_placement_record), web.post("/api/placement/devices", h_placement_devices), web.post("/api/placement/apply", h_placement_apply), web.get("/api/sync", h_sync), web.post("/api/sync", h_sync), web.post("/api/roomeq/analyze", h_roomeq_analyze), web.get("/api/speakers", h_speakers), web.post("/api/speakers", h_speakers), web.post("/api/speakers/measure", h_speakers_measure), web.post("/api/speakers/save", h_speakers_save), web.get("/api/speakers/search", h_speakers_search), web.get("/api/speakers/profile/{pid}", h_speakers_profile), web.post("/api/speakers/share", h_speakers_share), web.post("/api/speakers/flag", h_speakers_share), web.post("/api/speakers/calibration", h_speakers_calibration), web.get("/api/subwave", h_subwave), web.post("/api/subwave", h_subwave), web.get("/api/update", h_update_get), web.post("/api/update", h_update_post), web.post("/api/transport", h_transport), web.post("/api/seek", h_seek), web.get("/api/cover", h_cover), web.get("/api/logo", h_logo), web.get("/api/remote", h_remote_get), web.post("/api/remote", h_remote_post), web.get("/api/stream/{sid}", h_stream), web.post("/api/voice", h_voice),
                    web.get("/api/presets", h_presets), web.post("/api/preset", h_preset), web.post("/api/presets", h_presets_set),
                    web.put("/api/presets/order", h_presets_order), web.post("/api/presets/order", h_presets_order),
                    web.delete("/api/presets/{n}", h_preset_delete), web.post("/api/presets/{n}/play", h_preset_play),
                    web.get("/api/radio/search", h_radio_search), web.get("/api/radio/browse", h_radio_browse), web.post("/api/radio/play", h_radio_play), web.post("/api/lyrion/play", h_lyrion_play), web.post("/api/lms/rpc", h_lms_rpc), web.get("/api/lms/img", h_lms_img), web.post("/api/menu", h_menu), web.post("/api/auto_input", h_auto_input), web.post("/api/mix", h_mix), web.post("/api/usbsw", h_usbsw), web.post("/api/headphones", h_headphones), web.post("/api/level", h_level), web.post("/api/hp_automute", h_hp_automute), web.post("/api/speaker_relay", h_speaker_relay),
                    web.get("/api/settings", h_settings_get), web.post("/api/settings", h_settings_post), web.get("/api/s1f/pins", h_s1f_pins), web.post("/api/s1f/pins", h_s1f_pins), web.post("/api/s1f/pins/reset", h_s1f_pins_reset), web.get("/api/delt", h_delt), web.post("/api/delt", h_delt), web.get("/api/musikk", h_musikk), web.post("/api/musikk", h_musikk), web.post("/api/musikk/app", h_musikk_app), web.get("/api/musikk/bib/{sti:.+}", h_musikk_bib), web.get("/api/musikk/omslag", h_musikk_omslag), web.post("/api/musikk/lyd", h_musikk_lyd), web.post("/api/musikk/episode", h_musikk_episode), web.post("/api/musikk/logginn", h_musikk_logginn),
                    web.post("/api/spotify", h_spotify), web.get("/api/spotify", h_spotify_get), web.get("/api/plex", h_plex_get), web.post("/api/reboot", h_reboot),
                    web.get("/api/wifi", h_wifi_get), web.post("/api/wifi", h_wifi_post), web.post("/api/test", h_test),
                    web.get("/api/sky", h_sky_get), web.get("/api/rom", h_rom), web.post("/api/sky", h_sky_post)])
    # Music Assistant og NRK på forespørsel (egne moduler, se pi/skjold_ma.py og pi/skjold_nrk.py)
    try:
        import skjold_ma as _ma, skjold_nrk as _nrk
        _ma_ctx = {"settings": settings, "name": lambda: NAME, "mac": lambda: lyr.player}
        app.add_routes(_ma.routes(_ma_ctx)); _HX["ma"] = _ma_ctx.get("ma")
        _nrk_ctx = {"play_url": play_url, "lyr_cmd": lyr.cmd, "lyr_info": lambda: lyr.info, "play_on": play_on,
                    "data_dir": os.path.dirname(STATE_FILE) or "/var/lib/ki-amp"}
        app.add_routes(_nrk.routes(_nrk_ctx))
    except Exception as e:
        _nrk_ctx = {}
        print("Music Assistant/NRK ikke tilgjengelig:", e, flush=True)
    # Podkaster: Apple Podcasts-katalogen, NRK og egne RSS-adresser, med favoritter (pi/skjold_pod.py)
    try:
        import skjold_pod as _pod
        app.add_routes(_pod.routes({"play_url": play_url, "lyr_cmd": lyr.cmd, "lyr_info": lambda: lyr.info, "nrk": _nrk_ctx.get("nrk"), "settings": settings, "play_on": play_on,
                                    "data_dir": os.path.dirname(STATE_FILE) or "/var/lib/ki-amp", "musikk": musikk_link}))
    except Exception as e:
        print("Podkaster ikke tilgjengelig:", e, flush=True)
    # YouTube Music innebygd (pi/skjold_ytm.py) – ytmusicapi + yt-dlp, ingen Music Assistant
    try:
        app.add_routes(_ytmmod.routes(ytm, {"stream_base": lambda: f"http://{_local_ip()}:{PORT}", "play": ytm_play_queue}))
        app.add_routes(_yubalmod.routes(_yubalmod.Yubal(settings, _nd)))
        app.add_routes(_popmod.routes(_popmod.Populaert(settings)))
        # hent YouTube Music-forsiden i bakgrunnen etter oppstart, så Bibliotek er klart når noen åpner det
        threading.Timer(20, lambda: ytm.signed_in() and not ytm.missing() and ytm.refresh_home_bg()).start()
    except Exception as e:
        print("YouTube Music ikke tilgjengelig:", e, flush=True)
    if SHARE_SETTINGS:   # innlogginger delt med de andre Skjold-enhetene i hjemmet
        threading.Thread(target=lambda: _safe(_pull_shared), daemon=True).start()
        threading.Thread(target=deling.lokke, daemon=True, name="delte-innlogginger").start()
    if musikk_link is not None:   # finn Skjold Musikk (Cloud eller delt innlogging) og hold Podme-statusen fersk
        threading.Thread(target=musikk_link.lokke, daemon=True, name="skjold-musikk").start()
    # Smart radio, Oppdag-liste, hjem-ekstra, plugin-butikk og helsesjekk (egne moduler, minimale kroker her)
    _hx_ctx = {"settings": settings, "subsonic": _nd, "play_url": play_url, "lyr_info": lambda: lyr.info, "lyr_cmd": lyr.cmd,
               "data_dir": os.path.dirname(STATE_FILE) or "/var/lib/ki-amp", "history": lambda: list(_hist_load()),
               "wishlist": wishlist.load, "alarm_cfg": lambda: plug_cfg("alarm"), "ha_fallback": lambda: feat_cfg().get("doorbell") or {},
               "power": lambda: state["power"], "power_set": set_power, "volume_set": set_volume, "presets": lambda: state["presets"],
               "play_preset": lambda n: play_preset(n, announce=False), "nrk_p1": NRK_P1, "plug_cfg": lambda: plug_cfg("presence"),
               "plug_save": lambda c: _plug_save("presence", c), "toast": lambda t, s="": toast(t, s, key="plugin", secs=8),
               "announce": announce_url, "version": _read_text("/usr/local/share/ki-amp/release") or VERSION,
               "update": lambda: update_info(False), "lyrion": lambda: (bool(lyr.player), lyr.player or "ingen spiller funnet"),
               "camilla": _cdsp_probe, "extra": lambda: {"input": state.get("input"), "settings": state.get("settings")}}
    _hx_ctx.update({"tts": _tts, "rb_list": rb_list, "radio_search": radio_search, "routines": routines})
    try:
        import skjold_nrk as _nrk_ps
        _hx_ctx["nrk"] = _nrk_ps.NRK(os.path.join(_hx_ctx["data_dir"], "nrk_progress.json"))
    except Exception as e:
        print("NRK for podkastsammendrag:", e, flush=True)
    for _modname in ("skjold_smartradio", "skjold_home_extras", "skjold_pluginstore", "skjold_health",
                     "skjold_libtag", "skjold_ask", "skjold_podsum"):   # lydtagger, «Spill noe til …», podkastsammendrag
        try:
            _m = __import__(_modname)
            if _modname == "skjold_smartradio":
                _hx_ctx["ma"] = _HX.get("ma")
                app.add_routes(_m.routes(_hx_ctx)); app.add_routes(_m.discover_routes(_hx_ctx))
            else:
                app.add_routes(_m.routes(_hx_ctx))
        except Exception as e:
            print(_modname, "ikke tilgjengelig:", e, flush=True)
    _HX.update(_hx_ctx)
    app.add_routes([web.route(m_, p_, h_) for m_, p_, h_ in FEAT_ROUTES])
    # web-app (PWA) for mobil/PC: http://<pi>:8765/  (filer i pi/webapp)
    webdir = os.environ.get("KI_AMP_WEBAPP", "")
    for cand in ([webdir] if webdir else []) + ["/usr/local/share/ki-amp/webapp", os.path.join(os.path.dirname(os.path.abspath(__file__)), "webapp")]:
        if cand and os.path.isdir(cand):
            webdir = cand; break
    if webdir and os.path.isdir(webdir):
        root = os.path.realpath(webdir)
        mimetypes.add_type("application/manifest+json", ".webmanifest"); mimetypes.add_type("image/svg+xml", ".svg")
        mimetypes.add_type("text/javascript", ".js"); mimetypes.add_type("font/woff2", ".woff2")

        async def h_index(_r): return web.FileResponse(os.path.join(root, "index.html"), headers={"Cache-Control": "no-cache"})

        async def h_web(r):
            """Hele web-app-mappa på '/' (icons/, manifest.webmanifest, assets/ …). Ingen sti ut av mappa."""
            rel = r.match_info.get("path", "")
            if rel.startswith("api/") or "\x00" in rel: raise web.HTTPNotFound()
            full = os.path.realpath(os.path.join(root, rel))
            if full != root and not full.startswith(root + os.sep): raise web.HTTPNotFound()
            if os.path.isdir(full): full = os.path.join(full, "index.html")
            if not os.path.isfile(full): raise web.HTTPNotFound()
            ct = mimetypes.guess_type(full)[0] or "application/octet-stream"
            cache = "no-cache" if full.endswith((".html", ".webmanifest")) or os.path.basename(full) in ("sw.js", "service-worker.js") else "max-age=3600"
            return web.FileResponse(full, headers={"Cache-Control": cache, "Content-Type": ct})
        app.add_routes([web.get("/", h_index), web.get("/index.html", h_index), web.static("/app", root),
                        web.get("/{path:.+}", h_web)])   # sist: /api/* og /app/ vinner
    app.on_startup.append(on_startup); app.on_cleanup.append(on_cleanup)
    web.run_app(app, host="0.0.0.0", port=PORT, print=None)


if __name__ == "__main__":
    main()

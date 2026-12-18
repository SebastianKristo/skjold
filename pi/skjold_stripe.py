"""Skjold Touch: LED-stripe (WS2812B på SPI0 MOSI, GPIO 10) med rpi_ws281x.

- Av når enheten er av (eller stripen er slått av i appen).
- Mens den spiller: en effekt brukeren velger i appen (modus), i valgt farge og fart:
  rolig (pust), fast, regnbue (beveger seg langs stripen), fargeskift (hele stripen bytter farge),
  bolge (lysbølge), komet (løpende lys med hale) og gnister.
- Volumet vises kort (1,5 s) som en søyle over stripen når det endres.
- Innstillingene ({on, volumsoyle, farge, lysstyrke, modus, fart, snu, hjul_snu}) lagres i daemonens innstillinger
  (GET/POST /api/stripe). snu og hjul_snu snur volumsøylen og volumhjulet i forhold til pinnefila.

Bare én tråd rører stripen. Fargene regnes ut i frame(), som er ren logikk og testes uten maskinvare.
Mangler rpi_ws281x, logges det én linje, og resten av daemonen går som før.
"""
import colorsys
import math
import re
import threading
import time

DEFAULTS = {"on": True, "volumsoyle": True, "farge": "#D9A441", "lysstyrke": 100, "modus": "rolig", "fart": 5, "snu": False, "hjul_snu": False}
MODUSER = ("rolig", "fast", "regnbue", "fargeskift", "bolge", "komet", "gnister", "av")
VOLUM_S = 1.5        # så lenge volumsøylen vises
FPS = 30
_HEX = re.compile(r"^#?([0-9a-fA-F]{6})$")


def clean(patch, cur=None):
    """Gyldige innstillinger fra en POST. Ukjente nøkler og ugyldige verdier hoppes over (ValueError ved feil farge/modus)."""
    out = {**DEFAULTS, **(cur or {})}
    p = patch if isinstance(patch, dict) else {}
    for k in ("on", "volumsoyle", "snu", "hjul_snu"):
        if k in p:
            out[k] = bool(p[k])
    if "farge" in p:
        m = _HEX.match(str(p["farge"] or "").strip())
        if not m:
            raise ValueError("farge må være #RRGGBB")
        out["farge"] = "#" + m.group(1).upper()
    if "lysstyrke" in p:
        try:
            out["lysstyrke"] = max(0, min(100, int(round(float(p["lysstyrke"])))))
        except (TypeError, ValueError):
            raise ValueError("lysstyrke må være 0–100")
    if "fart" in p:
        try:
            out["fart"] = max(1, min(10, int(round(float(p["fart"])))))
        except (TypeError, ValueError):
            raise ValueError("fart må være 1–10")
    if "modus" in p:
        if p["modus"] not in MODUSER:
            raise ValueError("modus må være en av: " + ", ".join(MODUSER))
        out["modus"] = p["modus"]
    return {k: out[k] for k in DEFAULTS}


def rgb(hexfarge):
    m = _HEX.match(str(hexfarge or ""))
    v = m.group(1) if m else DEFAULTS["farge"][1:]
    return int(v[0:2], 16), int(v[2:4], 16), int(v[4:6], 16)


def _skaler(c, k):
    k = max(0.0, min(1.0, k))
    return tuple(int(round(x * k)) for x in c)


def _hsv(h, k):
    r, g, b = colorsys.hsv_to_rgb(h % 1.0, 1.0, 1.0)
    return _skaler((r * 255, g * 255, b * 255), k)


def fartfaktor(fart):
    """1 (sakte) … 10 (raskt). 5 er standard og gir faktor 1."""
    try:
        f = float(fart)
    except (TypeError, ValueError):
        f = 5.0
    return 2.0 ** ((max(1.0, min(10.0, f)) - 5.0) / 2.5)


def effekt(modus, t, n, farge, k, fart=5):
    """Fargene for n LED-er i en effekt ved tid t (sekunder). farge er (r, g, b), k er lysstyrken 0–1."""
    f = fartfaktor(fart)
    if modus == "regnbue":       # regnbuen glir langs stripen
        return [_hsv(t * f / 12.0 + i / max(n, 1), k) for i in range(n)]
    if modus == "fargeskift":    # hele stripen går gjennom fargene sammen
        return [_hsv(t * f / 20.0, k)] * n
    if modus == "bolge":         # en lysbølge i valgt farge går langs stripen
        return [_skaler(farge, k * (0.15 + 0.85 * (0.5 + 0.5 * math.sin(2 * math.pi * (i / max(n, 1) - t * f / 4.0))))) for i in range(n)]
    if modus == "komet":         # et løpende lys med hale, som går rundt
        hode = (t * f * n / 3.0) % n
        return [_skaler(farge, k * max(0.0, 1.0 - ((hode - i) % n) / 2.5)) for i in range(n)]
    if modus == "gnister":       # hver LED blinker mykt i sin egen takt
        return [_skaler(farge, k * (0.08 + 0.92 * (0.5 + 0.5 * math.sin(2 * math.pi * (t * f * 0.35 + ((i * 0.618) % 1.0) * 3.0))) ** 3)) for i in range(n)]
    if modus == "fast":
        return [_skaler(farge, k)] * n
    pust = 0.75 + 0.25 * math.sin(t * f * 2 * math.pi / 8.0)   # rolig: pust over 8 s
    return [_skaler(farge, k * pust)] * n


def frame(t, n, cfg, power, playing, volume=None, vol_until=0.0):
    """Fargene (r, g, b) for alle n LED-ene ved tid t. volume vises som søyle til vol_until."""
    cfg = {**DEFAULTS, **(cfg or {})}
    av = [(0, 0, 0)] * n
    if not power or not cfg["on"] or cfg["modus"] == "av" or n <= 0:
        return av
    k = cfg["lysstyrke"] / 100.0
    farge = rgb(cfg["farge"])
    if cfg["volumsoyle"] and volume is not None and t < vol_until:
        # søyle: like mange LED-er som volumet tilsvarer, den siste delvis tent; resten svakt
        nivå = max(0.0, min(1.0, float(volume) / 100.0)) * n
        ut = []
        for i in range(n):
            del_ = max(0.0, min(1.0, nivå - i))
            ut.append(_skaler(farge, k * max(del_, 0.06)))
        return ut
    if not playing:
        return av
    return effekt(cfg["modus"], t, n, farge, k, cfg.get("fart", 5))


class Stripe:
    """Eier stripen og tråden som tegner den. get_state() → {"power", "volume"} (billig, leses hver frame);
    get_playing() → bool (leses én gang i sekundet); get_cfg() → innstillingene."""

    def __init__(self, pins, get_state, get_playing, get_cfg, log=print):
        s = pins.get("strip") or {}
        self.gpio = s.get("gpio")
        self.n = int(s.get("antall") or 6)
        self.maks = max(0, min(255, int(s.get("lysstyrke") if s.get("lysstyrke") is not None else 128)))
        self.rekkefolge = str(s.get("rekkefolge") or "RGB").upper()
        # snu: true = første LED er i motsatt ende (volumsøylen fyller fra den andre siden)
        self.snu = bool(s.get("snu"))
        if sorted(self.rekkefolge) != ["B", "G", "R"]:
            self.rekkefolge = "RGB"
        self.get_state, self.get_playing, self.get_cfg, self.log = get_state, get_playing, get_cfg, log
        self.strip = None
        self.feil = ""
        self.ok = False
        if self.gpio is None:
            self.feil = "ingen stripe i pinnefila"; return
        try:
            from rpi_ws281x import PixelStrip, Color  # type: ignore
        except Exception:
            self.feil = "rpi_ws281x mangler"
            log("LED-stripe: rpi_ws281x mangler (sudo pip3 install --break-system-packages rpi_ws281x)", flush=True)
            return
        try:
            # SPI-modus på GPIO 10: frekvens 800 kHz, DMA 10, ikke invertert, kanal 0
            self.strip = PixelStrip(self.n, int(self.gpio), 800000, 10, False, self.maks, 0)
            self.strip.begin()
            self._color = Color
            self.ok = True
        except Exception as e:
            self.feil = str(e)
            log("LED-stripe: kunne ikke starte:", e, flush=True)

    def indeks(self, i, cfg=None):
        """LED-nummeret på stripen. Pinnefila (snu) og appen (snu) snur hver for seg."""
        snu = self.snu != bool((cfg or {}).get("snu"))
        return self.n - 1 - i if snu else i

    def _farge(self, c):
        v = dict(zip("RGB", c))
        return self._color(*(v[x] for x in self.rekkefolge))

    def status(self):
        return {"tilkoblet": self.ok, "antall": self.n, "gpio": self.gpio, "feil": self.feil}

    def start(self):
        if self.ok:
            threading.Thread(target=self._loop, daemon=True, name="led-stripe").start()
        return self

    def _loop(self):
        sist = None; oppfrisk = 0.0; vol = None; vol_until = 0.0; playing = False; neste_play = 0.0   # all tid er monotonic
        while True:
            t = time.monotonic()
            try:
                st = self.get_state() or {}
                v = st.get("volume")
                if vol is not None and v is not None and v != vol:
                    vol_until = t + VOLUM_S
                vol = v
                if t >= neste_play:
                    neste_play = t + 1.0
                    try:
                        playing = bool(self.get_playing())
                    except Exception:
                        playing = False
                cfg = self.get_cfg() or {}
                f = frame(t, self.n, cfg, bool(st.get("power")), playing, vol, vol_until)
                # Send også av og fast farge på nytt etter en kort signalforstyrrelse.
                if (f, cfg.get("snu")) != sist or t >= oppfrisk:
                    for i, c in enumerate(f):
                        self.strip.setPixelColor(self.indeks(i, cfg), self._farge(c))
                    self.strip.show()
                    oppfrisk = t + 1.0
                    sist = (f, cfg.get("snu"))
                rolig = not any(any(c) for c in f)
            except Exception as e:
                self.log("LED-stripe:", e, flush=True)
                rolig = True
                time.sleep(1.0)
            time.sleep(0.1 if rolig else 1.0 / FPS)

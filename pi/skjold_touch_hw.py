"""Skjold Touch: av/på-bryter med lys, volumhjul (EC11), LED-stripe og ReSpeaker Lite på Pi-ens GPIO.

Pinnene leses fra /etc/skjold/touch_pins.yaml, ellers pi/config/touch_pins.yaml (samme mekanisme som skjold_s1f).
Alt slås på med «aktiv: true» i fila eller KI_AMP_TOUCH_GPIO=1. Ren logikk (lasting, sjekk av pinner, bryterlogikk,
lyset) testes uten GPIO i pi/tests/test_touch_hw.py.

Skallskriptene (pi/tools/touch_hw_setup.sh) spør denne fila:  python3 skjold_touch_hw.py sh  →  AKTIV=1 STRIPE=1 …
"""
import os
import sys
import threading
import time

HER = os.path.dirname(os.path.abspath(__file__))
PIN_FILES = ["/etc/skjold/touch_pins.yaml", os.path.join(HER, "config", "touch_pins.yaml"),
             "/usr/local/share/ki-amp/touch_pins.yaml"]

# Pinner Python aldri skal røre på Touch
RESERVERT = {0: "HAT-EEPROM (ID_SD)", 1: "HAT-EEPROM (ID_SC)", 2: "I²C SDA", 3: "I²C SCL", 14: "UART TXD", 15: "UART RXD",
             18: "I²S BCLK (ReSpeaker)", 19: "I²S LRCLK (ReSpeaker)", 20: "I²S data inn (mikrofon)", 21: "I²S data ut (lyd)"}
DEFAULT_TIMING = {"hold_poweroff": 3.0, "hold_show": 0.35}

# (seksjon, nøkkel) for alle pinnene i fila
PINNER = [("power", "knapp"), ("power", "led"), ("encoder", "a"), ("encoder", "b"), ("encoder", "sw"), ("strip", "gpio")]


def _parse(text):
    from skjold_s1f import parse_yaml   # liten YAML-leser uten PyYAML
    return parse_yaml(text)


def pin_bruk(cfg):
    """{"power.knapp": 6, …} – bare pinnene som er satt."""
    out = {}
    for sek, key in PINNER:
        v = (cfg.get(sek) or {}).get(key)
        if v is not None:
            out[f"{sek}.{key}"] = v
    return out


def valider(cfg):
    """Liste med feil: reserverte pinner, pinner brukt to ganger og verdier som ikke er tall."""
    feil, sett = [], {}
    for fid, v in pin_bruk(cfg).items():
        if isinstance(v, bool) or not isinstance(v, int) or not 0 <= v <= 27:
            feil.append(f"{fid}: «{v}» er ikke et GPIO-nummer (0–27)"); continue
        if v in RESERVERT:
            feil.append(f"{fid}: GPIO{v} er reservert ({RESERVERT[v]})"); continue
        if v in sett:
            feil.append(f"{fid}: GPIO{v} brukes allerede av {sett[v]}"); continue
        sett[v] = fid
    return feil


def load_pins(path=None, files=None):
    """Første pinnefil som finnes. ValueError hvis den bruker reserverte eller doble pinner."""
    for p in ([path] if path else (files or PIN_FILES)):
        if p and os.path.exists(p):
            with open(p) as fh:
                cfg = _parse(fh.read())
            cfg["_file"] = p
            cfg["timing"] = {**DEFAULT_TIMING, **(cfg.get("timing") or {})}
            feil = valider(cfg)
            if feil:
                raise ValueError(f"{p}: " + "; ".join(feil))
            return cfg
    raise FileNotFoundError("fant ingen touch_pins.yaml")


def aktiv(cfg, env=None):
    """KI_AMP_TOUCH_GPIO=1/0 vinner; ellers «aktiv: true» i fila."""
    env = os.environ if env is None else env
    e = str(env.get("KI_AMP_TOUCH_GPIO", "")).strip()
    if e in ("1", "0"):
        return e == "1"
    return (cfg or {}).get("aktiv") is True


def har_stripe(cfg):
    return (cfg.get("strip") or {}).get("gpio") is not None


def har_respeaker(cfg):
    return str((cfg.get("audio") or {}).get("i2s") or "").strip().lower() == "respeaker"


def shell_info(cfg, env=None):
    """Det skallskriptene trenger, som KEY=0/1-linjer."""
    a = bool(cfg) and aktiv(cfg, env)
    return {"AKTIV": int(a), "STRIPE": int(a and har_stripe(cfg)), "RESPEAKER": int(a and har_respeaker(cfg)),
            "FIL": (cfg or {}).get("_file", "")}


# ---------------------------------------------------------------- logikk (ren, tid sendes inn)

def led_verdi(t, power, rebooting=False, skala=1.0):
    """Lyset i bryteren 0–1: fullt når enheten er på, svakt i standby, blinker mens den slår seg av."""
    if rebooting:
        return skala if int(t / 0.3) % 2 == 0 else 0.0
    return skala * (1.0 if power else 0.08)


class Bryter:
    """Av/på-bryteren: kort trykk = av/på, holdt i hold_poweroff sekunder = slå av Pi-en trygt.
    api: state, set_power(on), poweroff()."""

    def __init__(self, api, timing=None):
        from skjold_s1f import ClickHold
        T = {**DEFAULT_TIMING, **(timing or {})}
        self.api = api
        self.lock = threading.RLock()
        self.knapp = ClickHold("power", self._on, hold=float(T["hold_poweroff"]), show=float(T["hold_show"]))

    def press(self, t=None):
        with self.lock:
            self.knapp.press(time.monotonic() if t is None else t)

    def release(self, t=None):
        with self.lock:
            self.knapp.release(time.monotonic() if t is None else t)

    def tick(self, t=None):
        with self.lock:
            self.knapp.tick(time.monotonic() if t is None else t)

    def _on(self, kind, name, n):
        if kind == "hold":
            self.api.poweroff()
        else:
            self.api.set_power(not self.api.state.get("power"))


# ---------------------------------------------------------------- maskinvare (gpiozero)

def hjul_snudd(enc, api):
    """Volumhjulet snus i pinnefila (encoder.invert) og/eller i appen (stripe.hjul_snu). Begge snur hver for seg."""
    try:
        app = bool((api.stripe_cfg() or {}).get("hjul_snu"))
    except Exception:
        app = False
    return (enc.get("invert") is True) != app


class TouchHardware:
    """api: state, set_power, poweroff, led_scale(), encoder_ctx (dict for skjold_touch.start_encoder), touch,
    mute_toggle(), stripe_state(), stripe_playing(), stripe_cfg()."""

    def __init__(self, pins, api, log=print):
        self.p, self.api, self.log = pins, api, log
        self.objs, self.feil, self.led, self.stripe = [], [], None, None
        self.bryter = Bryter(api, pins.get("timing"))
        bounce = float(pins.get("bounce") or 0.03)
        pw = pins.get("power") or {}
        try:
            from gpiozero import Button, PWMLED
        except Exception as e:
            self.feil.append(f"gpiozero: {e}"); Button = PWMLED = None
        if Button and pw.get("knapp") is not None:
            b = self._lag(f"bryter (GPIO{pw['knapp']})", lambda: Button(int(pw["knapp"]), pull_up=True, bounce_time=bounce))
            if b:
                b.when_pressed = lambda: self._safe(self.bryter.press)
                b.when_released = lambda: self._safe(self.bryter.release)
        if PWMLED and pw.get("led") is not None:
            self.led = self._lag(f"lys (GPIO{pw['led']})",
                                 lambda: PWMLED(int(pw["led"]), active_high=pw.get("led_aktiv_hoy", True) is not False, frequency=400))
        enc = pins.get("encoder") or {}
        if enc.get("a") is not None and enc.get("b") is not None:
            import skjold_touch
            spec = ",".join(str(enc[k]) for k in ("a", "b", "sw") if enc.get(k) is not None)
            trykk = api.mute_toggle if str(enc.get("trykk") or "").lower() == "mute" else None
            r = self._lag(f"volumhjul (GPIO{spec})",
                          lambda: skjold_touch.start_encoder(api.encoder_ctx, spec, api.touch, invert=lambda: hjul_snudd(enc, api), trykk=trykk))
            if r:
                self.objs.extend(o for o in r if o)
        if har_stripe(pins):
            import skjold_stripe
            self.stripe = skjold_stripe.Stripe(pins, api.stripe_state, api.stripe_playing, api.stripe_cfg, log=log).start()
        threading.Thread(target=self._loop, daemon=True, name="touch-gpio").start()

    def _lag(self, navn, fn):
        try:
            o = fn()
            if o is not None:
                self.objs.append(o)
            return o
        except Exception as e:
            self.feil.append(f"{navn}: {e}")
            self.log(f"Touch: {navn} feilet: {e}", flush=True)
            return None

    def _safe(self, fn, *a):
        try:
            fn(*a)
        except Exception as e:
            self.log("Touch:", e, flush=True)

    def _loop(self):
        sist = None
        while True:
            t = time.monotonic()
            self._safe(self.bryter.tick, t)
            if self.led is not None:
                try:
                    st = self.api.state
                    v = round(led_verdi(t, bool(st.get("power")), bool(st.get("rebooting")), self.api.led_scale()), 3)
                    if v != sist:
                        self.led.value = v; sist = v
                except Exception as e:
                    self.log("Touch lys:", e, flush=True)
            time.sleep(0.05)


def oppsummering(pins):
    """Logglinja ved oppstart."""
    pw, enc, s = pins.get("power") or {}, pins.get("encoder") or {}, pins.get("strip") or {}
    hjul = {k: enc.get(k) for k in ("a", "b", "sw", "invert") if k in enc}
    stripe = f"GPIO{s.get('gpio')} ×{s.get('antall')}" if s.get("gpio") is not None else "ingen"
    lyd = (pins.get("audio") or {}).get("i2s") or "ingen"
    return (f"Touch: bryter {pw.get('knapp')}, lys {pw.get('led')}, volumhjul {hjul}, stripe {stripe}, lyd {lyd}, "
            f"pinner fra {pins.get('_file')}")


if __name__ == "__main__":
    # python3 skjold_touch_hw.py sh  → linjer for skallskriptene (AKTIV, STRIPE, RESPEAKER, FIL)
    if len(sys.argv) > 1 and sys.argv[1] == "sh":
        sys.path.insert(0, HER)
        try:
            cfg = load_pins(os.environ.get("SKJOLD_TOUCH_PINS") or None)   # SKJOLD_TOUCH_PINS: egen fil (testene)
        except Exception as e:
            print(f"# {e}", file=sys.stderr); cfg = {}
        for k, v in shell_info(cfg).items():
            print(f"{k}={v}")
    else:
        print(__doc__)

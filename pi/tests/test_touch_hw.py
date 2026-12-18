"""Skjold Touch: pinnefila, bryteren, volumhjulet, LED-stripen og config.txt-oppsettet (uten GPIO)."""
import builtins
import os
import subprocess
import sys
import types

HER = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, HER)
import skjold_stripe as stripe  # noqa: E402
import skjold_touch_hw as thw  # noqa: E402

REPO_FIL = os.path.join(HER, "config", "touch_pins.yaml")


def _skriv(tmp_path, navn, tekst):
    p = tmp_path / navn
    p.write_text(tekst)
    return str(p)


# ---------------------------------------------------------------- pinnefila

def test_repo_fila_har_pinnene():
    cfg = thw.load_pins(REPO_FIL)
    assert cfg["power"] == {"knapp": 6, "led": 13, "led_aktiv_hoy": True}
    assert {k: cfg["encoder"][k] for k in ("a", "b", "sw", "invert")} == {"a": 8, "b": 25, "sw": 7, "invert": True}
    assert cfg["strip"] == {"gpio": 10, "antall": 6, "lysstyrke": 128, "rekkefolge": "RGB", "snu": True}
    assert cfg["audio"]["i2s"] == "respeaker"
    assert cfg["timing"]["hold_poweroff"] == 3.0
    assert thw.valider(cfg) == []
    # standard av, så en Touch med DAC-kort ikke endres av en oppdatering
    assert cfg["aktiv"] is False and not thw.aktiv(cfg, {})


def test_etc_vinner_over_repo(tmp_path):
    etc = _skriv(tmp_path, "etc.yaml", "aktiv: true\npower:\n  knapp: 16\n  led: 12\n")
    cfg = thw.load_pins(files=[etc, REPO_FIL])
    assert cfg["_file"] == etc and cfg["power"]["knapp"] == 16
    cfg = thw.load_pins(files=[str(tmp_path / "finnes-ikke.yaml"), REPO_FIL])
    assert cfg["_file"] == REPO_FIL


def test_pin_files_rekkefolge():
    assert thw.PIN_FILES[0] == "/etc/skjold/touch_pins.yaml"
    assert thw.PIN_FILES[1] == REPO_FIL


def test_reserverte_pinner_avvises(tmp_path):
    for pin in (2, 3, 14, 15, 18, 19, 20, 21):
        p = _skriv(tmp_path, f"r{pin}.yaml", f"power:\n  knapp: {pin}\n")
        try:
            thw.load_pins(p)
        except ValueError as e:
            assert f"GPIO{pin}" in str(e) and "reservert" in str(e)
        else:
            raise AssertionError(f"GPIO{pin} ble ikke avvist")


def test_doble_pinner_avvises():
    feil = thw.valider({"power": {"knapp": 6, "led": 6}})
    assert feil and "brukes allerede" in feil[0]


def test_aktiv_fra_env_og_fil():
    assert thw.aktiv({"aktiv": True}, {})
    assert not thw.aktiv({"aktiv": True}, {"KI_AMP_TOUCH_GPIO": "0"})
    assert thw.aktiv({"aktiv": False}, {"KI_AMP_TOUCH_GPIO": "1"})
    info = thw.shell_info(thw.load_pins(REPO_FIL), {"KI_AMP_TOUCH_GPIO": "1"})
    assert (info["AKTIV"], info["STRIPE"], info["RESPEAKER"]) == (1, 1, 1)
    assert thw.shell_info(thw.load_pins(REPO_FIL), {})["STRIPE"] == 0


def test_oppsummering_lister_pinnene():
    linje = thw.oppsummering(thw.load_pins(REPO_FIL))
    assert linje.startswith("Touch: bryter 6, lys 13, volumhjul") and "stripe GPIO10 ×6" in linje and "pinner fra" in linje


# ---------------------------------------------------------------- bryter og lys

class Api:
    def __init__(self):
        self.state = {"power": True}
        self.calls = []

    def set_power(self, on):
        self.calls.append(("power", on)); self.state["power"] = on

    def poweroff(self):
        self.calls.append(("poweroff",))


def test_kort_trykk_er_av_pa():
    a = Api(); b = thw.Bryter(a)
    b.press(0.0); b.tick(0.1); b.release(0.15)
    assert a.calls == [("power", False)]


def test_holdt_i_3_s_slar_av_pi():
    a = Api(); b = thw.Bryter(a)
    b.press(0.0); b.tick(1.0); b.tick(3.05); b.release(3.5)
    assert a.calls == [("poweroff",)]


def test_lyset_folger_power():
    assert thw.led_verdi(0, True) == 1.0
    assert 0 < thw.led_verdi(0, False) < 0.2
    assert thw.led_verdi(0.0, True, rebooting=True) == 1.0 and thw.led_verdi(0.35, True, rebooting=True) == 0.0


# ---------------------------------------------------------------- volumhjulet

class _FakeEnc:
    def __init__(self, a, b, max_steps=0):
        self.pins = (a, b); self.when_rotated_clockwise = self.when_rotated_counter_clockwise = None


class _FakeBtn:
    def __init__(self, pin, pull_up=True, bounce_time=None):
        self.pin = pin; self.when_pressed = None


def _hjul(monkeypatch, invert, trykk=None):
    monkeypatch.setitem(sys.modules, "gpiozero", types.SimpleNamespace(RotaryEncoder=_FakeEnc, Button=_FakeBtn))
    import skjold_touch
    steg, pp = [], []
    ctx = {"volume_step": steg.append, "playpause": lambda: pp.append(1)}
    enc, btn = skjold_touch.start_encoder(ctx, "8,25,7", None, invert=invert, trykk=trykk)
    return enc, btn, steg, pp


def test_hjul_med_klokka_er_volum_opp(monkeypatch):
    enc, btn, steg, pp = _hjul(monkeypatch, False)
    enc.when_rotated_clockwise(); enc.when_rotated_counter_clockwise()
    assert steg == [2, -2] and enc.pins == (8, 25)
    btn.when_pressed()
    assert pp == [1]


def test_invert_snur_retningen(monkeypatch):
    enc, _, steg, _ = _hjul(monkeypatch, True)
    enc.when_rotated_clockwise(); enc.when_rotated_counter_clockwise()
    assert steg == [-2, 2]


def test_trykk_kan_vaere_mute(monkeypatch):
    m = []
    _, btn, _, pp = _hjul(monkeypatch, False, trykk=lambda: m.append("mute"))
    btn.when_pressed()
    assert m == ["mute"] and pp == []


# ---------------------------------------------------------------- LED-stripen

def test_stripe_taler_at_rpi_ws281x_mangler(monkeypatch):
    ekte = builtins.__import__

    def imp(name, *a, **k):
        if name == "rpi_ws281x":
            raise ImportError("ingen")
        return ekte(name, *a, **k)
    monkeypatch.setattr(builtins, "__import__", imp)
    logg = []
    s = stripe.Stripe({"strip": {"gpio": 10, "antall": 6}}, dict, lambda: False, dict,
                      log=lambda *a, **k: logg.append(" ".join(map(str, a))))
    assert not s.ok and s.status()["tilkoblet"] is False and "rpi_ws281x mangler" in s.feil
    assert any("LED-stripe: rpi_ws281x mangler" in l for l in logg)
    assert s.start() is s   # ingen tråd, ingen feil


def test_stripe_av_nar_enheten_er_av():
    assert stripe.frame(0, 6, {}, power=False, playing=True) == [(0, 0, 0)] * 6
    assert stripe.frame(0, 6, {"modus": "av"}, power=True, playing=True) == [(0, 0, 0)] * 6
    assert stripe.frame(0, 6, {}, power=True, playing=False) == [(0, 0, 0)] * 6


def test_stripe_rolig_gull_nar_den_spiller():
    f = stripe.frame(0, 6, {}, power=True, playing=True)
    assert len(set(f)) == 1 and f[0][0] > f[0][1] > f[0][2] > 0   # #D9A441: rød > grønn > blå


def test_volumsoylen_skalerer_til_antallet():
    for n in (6, 10, 60):
        f = stripe.frame(0, n, {}, power=True, playing=False, volume=50, vol_until=1.0)
        fulle = sum(1 for c in f if c[0] > 100)
        assert fulle == n // 2
    f = stripe.frame(0, 6, {}, power=True, playing=False, volume=100, vol_until=1.0)
    assert all(c[0] > 100 for c in f)
    # etter 1,5 s er søylen borte
    assert stripe.frame(2.0, 6, {}, power=True, playing=False, volume=100, vol_until=1.5) == [(0, 0, 0)] * 6


def test_stripe_innstillinger():
    c = stripe.clean({"farge": "ff0000", "lysstyrke": 150, "modus": "regnbue", "ukjent": 1})
    assert c == {"on": True, "volumsoyle": True, "farge": "#FF0000", "lysstyrke": 100, "modus": "regnbue", "fart": 5, "snu": False, "hjul_snu": False}
    for feil in ({"farge": "rød"}, {"modus": "disko"}):
        try:
            stripe.clean(feil)
        except ValueError:
            pass
        else:
            raise AssertionError(feil)


# ---------------------------------------------------------------- update.sh og touch_hw_setup.sh

def _setup(tmp_path, cfg_tekst, gpio="1"):
    cfg = _skriv(tmp_path, "config.txt", cfg_tekst)
    env = {**os.environ, "CFG": cfg, "SUDO": "", "TOUCH_HW_BARE_CONFIG": "1", "KI_AMP_TOUCH_GPIO": gpio,
           "SKJOLD_TOUCH_PINS": REPO_FIL, "KI_AMP_ENV_FILE": str(tmp_path / "ki-amp.env")}
    r = subprocess.run(["bash", os.path.join(HER, "tools", "touch_hw_setup.sh")], env=env, capture_output=True, text=True)
    assert r.returncode == 0, r.stderr
    return open(cfg).read(), r.stdout


def test_config_txt_med_stripe_og_respeaker(tmp_path):
    tekst, ut = _setup(tmp_path, "[all]\ndtparam=audio=on\ndtoverlay=hifiberry-dacplus-std\ndtparam=i2c_arm=on\n")
    linjer = tekst.splitlines()
    assert "dtparam=audio=on" not in linjer and "dtparam=audio=off" in linjer
    for l in ("dtparam=spi=on", "dtoverlay=spi0-0cs", "core_freq=500", "core_freq_min=500", "dtoverlay=ki-respeaker"):
        assert linjer.count(l) == 1, l
    assert "#dtoverlay=hifiberry-dacplus-std" in linjer and "dtoverlay=hifiberry-dacplus-std" not in linjer
    assert not any("#" in l and not l.startswith("#") for l in linjer)   # kommentarer på egen linje
    assert "OMSTART=1" in ut
    # idempotent: andre gang endres ingenting
    p = tmp_path / "config.txt"
    tekst2, ut2 = _setup(tmp_path, tekst)
    assert tekst2 == tekst and "OMSTART=0" in ut2 and p.exists()


def test_config_txt_urort_uten_aktiv_fil(tmp_path):
    start = "[all]\ndtparam=audio=on\n"
    tekst, _ = _setup(tmp_path, start, gpio="0")
    assert tekst == start


def test_sjekk(tmp_path):
    env = {**os.environ, "SUDO": "", "SKJOLD_TOUCH_PINS": REPO_FIL, "KI_AMP_ENV_FILE": str(tmp_path / "x")}
    s = os.path.join(HER, "tools", "touch_hw_setup.sh")
    ja = subprocess.run(["bash", s, "--sjekk"], env={**env, "KI_AMP_TOUCH_GPIO": "1"}, capture_output=True, text=True).stdout.strip()
    nei = subprocess.run(["bash", s, "--sjekk"], env={**env, "KI_AMP_TOUCH_GPIO": "0"}, capture_output=True, text=True).stdout.strip()
    assert (ja, nei) == ("1", "0")


def test_update_sh_legger_ikke_inn_audio_on_med_stripe():
    tekst = open(os.path.join(HER, "update.sh"), encoding="utf-8").read()
    blokk = tekst[tekst.index("TOUCH_HW=$(bash \"$SRC/tools/touch_hw_setup.sh\" --sjekk"):]
    blokk = blokk[:blokk.index("\nfi\n")]
    # audio=on legges bare inn når touch_hw_setup.sh --sjekk sier at stripe/ReSpeaker ikke er satt opp
    assert '[ "$TOUCH_HW" != 1 ]' in blokk and "dtparam=audio=on" in blokk
    assert tekst.index("touch_hw_setup.sh\" ||") < tekst.index("TOUCH_HW=$(bash")
    assert 'touch_pins.yaml" /usr/local/share/ki-amp/touch_pins.yaml' in tekst



def test_stripe_snu_speiler_rekkefolgen():
    import skjold_stripe
    s = skjold_stripe.Stripe({"strip": {"gpio": None, "antall": 6, "snu": True}}, dict, lambda: False, dict, log=lambda *a, **k: None)
    assert [s.indeks(i) for i in range(6)] == [5, 4, 3, 2, 1, 0]
    s = skjold_stripe.Stripe({"strip": {"gpio": None, "antall": 6}}, dict, lambda: False, dict, log=lambda *a, **k: None)
    assert [s.indeks(i) for i in range(6)] == list(range(6))


def test_stripe_snu_fra_appen_snur_pinnefila():
    import skjold_stripe
    s = skjold_stripe.Stripe({"strip": {"gpio": None, "antall": 6, "snu": True}}, dict, lambda: False, dict, log=lambda *a, **k: None)
    assert [s.indeks(i, {"snu": True}) for i in range(6)] == list(range(6))
    assert [s.indeks(i, {"snu": False}) for i in range(6)] == [5, 4, 3, 2, 1, 0]


def test_stripe_effektene():
    import skjold_stripe as st
    for modus in st.MODUSER:
        if modus == "av":
            continue
        f1 = st.frame(1.0, 6, {"modus": modus}, power=True, playing=True)
        assert len(f1) == 6 and all(len(c) == 3 and all(0 <= x <= 255 for x in c) for c in f1), modus
        assert any(any(c) for c in f1), modus
    # bevegelige effekter endrer seg over tid, fast gjør det ikke
    for modus in ("regnbue", "fargeskift", "bolge", "komet", "gnister"):
        assert st.frame(0.0, 6, {"modus": modus}, True, True) != st.frame(1.3, 6, {"modus": modus}, True, True), modus
    assert st.frame(0.0, 6, {"modus": "fast"}, True, True) == st.frame(3.0, 6, {"modus": "fast"}, True, True)
    # farten: høyere fart flytter regnbuen lenger på samme tid
    assert st.fartfaktor(10) > st.fartfaktor(5) == 1.0 > st.fartfaktor(1)
    c = st.clean({"fart": 99, "snu": 1, "hjul_snu": True, "modus": "komet"})
    assert (c["fart"], c["snu"], c["hjul_snu"], c["modus"]) == (10, True, True, "komet")


def test_hjulet_kan_snus_fra_appen():
    import skjold_touch_hw as hw
    class Api:
        def __init__(self, v): self.v = v
        def stripe_cfg(self): return {"hjul_snu": self.v}
    assert hw.hjul_snudd({"invert": True}, Api(False)) is True
    assert hw.hjul_snudd({"invert": True}, Api(True)) is False
    assert hw.hjul_snudd({"invert": False}, Api(True)) is True


def test_skjul_url_fjerner_passord():
    import ki_amp_daemon as d
    assert d.skjul_url("http://bruker:hemmelig@192.168.1.20:7700/stream.mp3") == "http://***@192.168.1.20:7700/stream.mp3"
    assert d.skjul_url("https://radio.eksempel.no/a") == "https://radio.eksempel.no/a"


def test_wake_args_begge_og_nabu_navn(tmp_path):
    import skjold_touch as t
    assert t.wake_args("ok_nabu+hey_jarvis", str(tmp_path)) == "--wake-word-name ok_nabu --wake-word-name hey_jarvis"
    d = tmp_path / "wyoming_openwakeword"; d.mkdir()
    (d / "handler.py").write_text("DEFAULT = 'okay_nabu'\n")
    assert t.wake_args("ok_nabu", str(tmp_path)) == "--wake-word-name okay_nabu"
    assert "ok_nabu+hey_jarvis" in t.WAKE_WORDS


def test_stripe_uten_volumsoyle_beholder_effekten():
    cfg = stripe.clean({"modus": "regnbue", "farge": "#FFFFFF", "volumsoyle": False})
    assert stripe.clean({"fart": 7}, cfg)["volumsoyle"] is False
    for spiller in (True, False):
        assert stripe.frame(1, 6, cfg, True, spiller, 80, 2) == stripe.frame(1, 6, cfg, True, spiller)


def test_stripe_sender_av_pa_nytt_uten_a_blinke_ved_manglende_volum(monkeypatch):
    s = stripe.Stripe({}, dict, lambda: False, dict)
    tider = iter([0, .1, .2, 1.1])
    verdier = iter([25, None, 25, 25])
    sendt = []
    s.get_state = lambda: {"power": True, "volume": next(verdier)}
    s.strip = types.SimpleNamespace(setPixelColor=lambda i, c: sendt.append(c), show=lambda: None)
    s._color = lambda *rgb: rgb
    monkeypatch.setattr(stripe, "time", types.SimpleNamespace(monotonic=lambda: next(tider), sleep=lambda _: None))
    try:
        s._loop()
    except StopIteration:
        pass
    assert sendt == [(0, 0, 0)] * (2 * s.n)

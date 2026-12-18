"""Volumhjulets trykk: vanlig (jordet ved trykk) og omvendt (sw_active_high: true, jordet i ro)."""
import sys
import types

import skjold_s1f as s1


class _Pinne:
    def __init__(self, *a, **k):
        self.when_pressed = self.when_released = None
        self.when_rotated_clockwise = self.when_rotated_counter_clockwise = None
        self.when_activated = self.when_deactivated = None
        self.value = 0


def _maskinvare(monkeypatch, enc):
    gz = types.ModuleType("gpiozero")
    gz.Button = gz.PWMLED = gz.RotaryEncoder = gz.DigitalInputDevice = _Pinne
    monkeypatch.setitem(sys.modules, "gpiozero", gz)
    monkeypatch.setattr(s1.threading, "Thread", lambda *a, **k: types.SimpleNamespace(start=lambda: None))
    logg = []
    controls = types.SimpleNamespace(btn={}, press=lambda n: logg.append(("ned", n)), release=lambda n: logg.append(("opp", n)),
                                     rotate=lambda d: None)
    hw = s1.S1FHardware({"encoder": enc}, controls, types.SimpleNamespace())
    return hw.objs[-1], logg


def test_vanlig_knapp(monkeypatch):
    sw, logg = _maskinvare(monkeypatch, {"sw": 11})
    sw.when_pressed(); sw.when_released()
    assert logg == [("ned", "enc"), ("opp", "enc")]


def test_omvendt_knapp(monkeypatch):
    sw, logg = _maskinvare(monkeypatch, {"sw": 11, "sw_active_high": True})
    # Pinnen går høy (gpiozero: «sluppet») når du trykker, og lav («trykket») når du slipper
    sw.when_released(); sw.when_pressed()
    assert logg == [("ned", "enc"), ("opp", "enc")]


def test_sw_active_high_er_ikke_en_pinne():
    c = s1.parse_yaml("encoder:\n  a: 9\n  b: 10\n  sw: 11\n  sw_active_high: true\n")
    assert s1.pin_bruk(c)["encoder.sw"] == 11

"""net_info() kalles fra read_status() i hendelsesløkka (SSE hvert 0,25 s). iwgetid/nmcli skal aldri blokkere den."""
import os
import sys
import tempfile
import threading
import time
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
os.environ.setdefault("KI_AMP_SKY_FILE", os.path.join(tempfile.mkdtemp(), "sky.json"))
os.environ.setdefault("KI_AMP_LMS", "0")
import ki_amp_daemon as d  # noqa: E402


def test_net_info_blokkerer_ikke():
    ferdig = threading.Event()

    def treg(*a, **k):
        ferdig.wait(5)
        return {"ip": "10.0.0.5", "ssid": "Hjem", "dbm": -50}

    with mock.patch.dict(d._net_cache, {"t": 0.0, "v": {"ip": "", "ssid": "", "dbm": None}, "busy": False}), \
            mock.patch.object(d, "_net_read", side_effect=treg):
        t0 = time.time()
        v = d.net_info()
        assert time.time() - t0 < 0.5 and v["ip"] == ""
        d.net_info()   # bare én tråd om gangen
        ferdig.set()
        for _ in range(100):
            if d._net_cache["v"]["ip"] and not d._net_cache["busy"]:
                break
            time.sleep(0.02)
        assert d.net_info()["ssid"] == "Hjem" and d._net_read.call_count == 1


def test_uten_wifi_kjores_ikke_iwgetid():
    with mock.patch.object(d, "_har_wifi", return_value=False), mock.patch.object(d.subprocess, "run") as run:
        v = d._net_read()
    run.assert_not_called()
    assert v["ssid"] == "" and "ip" in v


def test_icy_spør_sjelden_når_strømmen_ikke_har_icy():
    """Kanaler uten ICY-data: ikke åpne en ny tilkobling til strømmen hvert 20. s."""
    class Svar:
        headers = {}
        def __enter__(self): return self
        def __exit__(self, *a): return False
    icy = d.Icy()
    with mock.patch.object(d.urllib.request, "urlopen", return_value=Svar()) as uo, \
            mock.patch.object(d.threading, "Thread", side_effect=lambda target, args, daemon: mock.Mock(start=lambda: target(*args))):
        icy.title("http://kanal/strøm")
        assert icy.wait == icy.NO_ICY_S
        icy.t -= 30   # 30 s senere
        icy.title("http://kanal/strøm")
        assert uo.call_count == 1
        icy.title("http://annen/strøm")   # ny kanal: prøv med en gang
        assert uo.call_count == 2


def test_subwave_meta_blokkerer_ikke_og_venter_etter_feil():
    kall = []

    class Treg:
        def call(self, tool, values=None, cache=False):
            kall.append(tool)
            time.sleep(0.3)
            raise OSError("stasjonen svarer ikke")

    cl = Treg()
    with mock.patch.object(d, "subwave", return_value=cl), mock.patch.object(d, "subwave_playing", return_value=True), \
            mock.patch.dict(d._swnp, {"cl": None, "t": 0.0, "np": None, "busy": False, "err": ""}):
        t0 = time.time()
        for _ in range(20):
            assert d.subwave_meta() is None
        assert time.time() - t0 < 0.2
        time.sleep(0.5)
        for _ in range(20):
            d.subwave_meta()
        assert len(kall) == 1

"""Samspill mellom Touch, S1 og Lyrion uten fysisk GPIO eller nett."""
import asyncio
import os
import sys
import time
from types import SimpleNamespace
from unittest.mock import Mock, patch

import pytest

sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))
import ki_amp_daemon as d
import skjold_touch as t


def test_fjernhjul_aldri_lokalt_ved_brudd(tmp_path):
    lokal, fjern = [], []
    x = t.Touch({"volume_step": lokal.append, "rom_step": lambda r, n: fjern.append((r, n)),
                 "changed": lambda: None}, str(tmp_path / "touch.json"))
    x.volum_steg(2)
    x.skjerm("s1")
    x.volum_steg(-2)
    x.skjerm_tid -= 25
    x.volum_steg(2)
    x.skjerm("")
    x.volum_steg(-2)
    assert lokal == [2, -2] and fjern == [("s1", -2)]


class Svar:
    status = 200

    async def __aenter__(self):
        return self

    async def __aexit__(self, *args):
        pass

    def raise_for_status(self):
        pass

    async def json(self, **kwargs):
        return {}


def test_hjul_samler_hakk_og_forkaster_gammelt_rom(monkeypatch):
    post = Mock(return_value=Svar())
    monkeypatch.setattr(d.sky, "lan", SimpleNamespace(peers={"s1": {"ip": "192.168.1.20", "port": d.PORT}}))
    monkeypatch.setattr(d.sky, "http", lambda: SimpleNamespace(post=post))
    monkeypatch.setattr(d.touch, "fjernrom", "s1")
    monkeypatch.setattr(d.touch, "skjerm_tid", time.monotonic())

    async def kjor():
        h = d.RomHjul()
        for delta in (2, 2, -2):
            h.legg_til("s1", delta)
        await h.task
        h.legg_til("s1", 2)
        d.touch.fjernrom = ""
        await h.task
    asyncio.run(kjor())
    post.assert_called_once()
    assert post.call_args.args[0] == f"http://192.168.1.20:{d.PORT}/api/volume"
    assert post.call_args.kwargs["json"] == {"delta": 2}
    assert not post.call_args.kwargs["allow_redirects"]


@pytest.mark.parametrize("verdi", [True, False])
def test_motsatt_av_333_uten_aa_endre_lagret_valg(monkeypatch, verdi):
    cfg = {"snu": verdi, "hjul_snu": verdi}
    monkeypatch.setattr(d, "stripe_cfg", lambda: cfg)
    assert d._touch_retning() == {"snu": not verdi, "hjul_snu": not verdi}
    assert cfg == {"snu": verdi, "hjul_snu": verdi}


def test_ipeng_overtar_fra_bibliotek():
    lp = {"t": time.time(), "url": "spor1", "lyr_url": "proxy1"}
    assert d._same_track(lp, {"url": "proxy1"})
    assert d._same_track(lp, {"url": "spor1"})
    assert not d._same_track(lp, {"url": "spor2"})
    assert not d._same_track(lp, {"title": "Neste"})


def test_lyrion_volum_begge_veier(monkeypatch):
    spiller = d.Lyrion()
    spiller.rpc = Mock(return_value={"_volume": 32})
    monkeypatch.setitem(d.state, "volume", 20)
    monkeypatch.setitem(d.state, "mute", False)
    monkeypatch.setitem(d.state, "headphones", False)
    monkeypatch.setattr(d, "set_volume", lambda n: d.state.update(volume=n))
    spiller._sync_volume({"mode": "play", "mixer volume": 20})
    spiller._sync_volume({"mode": "play"})
    assert d.state["volume"] == 32
    d.state["volume"] = 15
    spiller._sync_volume({"mode": "play", "mixer volume": 32})
    spiller.rpc.assert_called_with(["mixer", "volume", 15])


def test_sky_avviser_ufullstendig_svar_uten_aa_miste_hjem(tmp_path):
    sky = d.Sky(path=str(tmp_path / "sky.json"), info=lambda: {}, lan=False)
    sky.cfg = {"sted": "Test"}
    sky.http = lambda: SimpleNamespace(post=Mock(return_value=Svar()))
    with pytest.raises(d.SkyFeil, match="Ufullstendig"):
        asyncio.run(sky.kobl("ABCDEF"))
    assert sky.cfg == {"sted": "Test"}


def test_vakt_starter_bare_skjermen(monkeypatch):
    monkeypatch.setattr(d, "PRODUCT", "touch")
    monkeypatch.setattr(d.touch, "skjerm_tid", time.monotonic() - 120)
    monkeypatch.setenv("NOTIFY_SOCKET", "test")
    async def stopp(*args):
        raise asyncio.CancelledError()
    with patch.object(d, "_notify_watchdog") as ping, patch.object(d.subprocess, "run") as start, patch.object(asyncio, "sleep", stopp):
        with pytest.raises(asyncio.CancelledError):
            asyncio.run(d.enhetsvakt())
        ping.assert_called_once_with("test")
        assert start.call_args.args[0] == ["systemctl", "--no-block", "try-restart", "skjold-touch.service"]

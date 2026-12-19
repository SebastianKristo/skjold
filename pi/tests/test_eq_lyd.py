"""Lydkontroller skal påvirke CamillaDSP på begge kanaler og følge valgt kilde."""
import sys
from pathlib import Path
from unittest.mock import Mock

import pytest
import yaml

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))


@pytest.fixture
def lyd(monkeypatch):
    import ki_amp_daemon as d
    monkeypatch.setattr(d, "state", dict(d.state, settings={}, input="radio", headphones=False, volume=10))
    monkeypatch.setattr(d, "changed", lambda: None)
    monkeypatch.setattr(d.dsp, "update", Mock())
    monkeypatch.setattr(d, "roomeq_filters", lambda: [])
    monkeypatch.setattr(d, "speaker_filters", lambda _: [])
    monkeypatch.setattr(d, "plug_cfg", lambda _: {})
    return d


def kanaler(cfg):
    return [p["names"] for p in cfg["pipeline"] if p["type"] == "Filter"][:2]


def test_tone_og_eq_virker_sammen(lyd):
    for k, v in (("bass", 3), ("treb", -4), ("eq", {"radio": {"eq": [0, 0, 2, 0, 0]}})):
        assert k in lyd.SETTINGS_APPLIED
        lyd.update_settings({k: v})
        lyd.dsp.update.assert_called_once()
        lyd.dsp.update.reset_mock()
    cfg = yaml.safe_load(lyd.dsp_config())
    f = cfg["filters"]
    assert f["bass"]["parameters"]["gain"] == 3
    assert f["diskant"]["parameters"]["gain"] == -4
    assert f["pre"]["parameters"]["gain"] == -5
    venstre, hoyre = kanaler(cfg)
    assert venstre == hoyre == ["pre", "eq2", "bass", "diskant", "loud"]
    lyd.state["input"] = "airplay"
    assert kanaler(yaml.safe_load(lyd.dsp_config())) == [["pre", "bass", "diskant", "loud"]] * 2
    lyd.update_settings({"bass": 0, "treb": 0})
    assert kanaler(yaml.safe_load(lyd.dsp_config())) == [["pre", "loud"]] * 2


@pytest.mark.parametrize("bal,kanal", [(2, 0), (-2, 1)])
def test_balanse_demper_bare_motsatt_side(lyd, bal, kanal):
    lyd.update_settings({"bal": bal})
    lyd.dsp.update.assert_called_once()
    cfg = yaml.safe_load(lyd.dsp_config())
    assert cfg["filters"]["balanse"]["parameters"]["gain"] == -6
    assert "balanse" in kanaler(cfg)[kanal]
    assert "balanse" not in kanaler(cfg)[1-kanal]


def test_ugyldige_verdier_stopper_ikke_lyden(lyd):
    lyd.update_settings({"bass": 19, "treb": "nan", "bal": None,
                         "eq": {"radio": {"eq": ["x", -50, 0, 0, 0]}}})
    f = yaml.safe_load(lyd.dsp_config())["filters"]
    assert f["bass"]["parameters"]["gain"] == 6
    assert f["eq1"]["parameters"]["gain"] == -12
    assert not {"eq0", "diskant", "balanse"}.intersection(f)

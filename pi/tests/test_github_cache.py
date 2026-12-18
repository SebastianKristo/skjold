"""Oppdateringssjekken og endringsloggen deler én GitHub-cache: GitHub tåler 60 spørringer i timen per IP uten
innlogging, og flere Skjold-enheter i samme hus deler den grensen."""
import os
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
os.environ.setdefault("KI_AMP_SKY_FILE", os.path.join(tempfile.mkdtemp(), "sky.json"))
os.environ.setdefault("KI_AMP_LMS", "0")
import ki_amp_daemon as d  # noqa: E402
import skjold_programs as P  # noqa: E402

RELS = [
    {"tag_name": "skjold-v0.2.9", "prerelease": False},
    {"tag_name": "skjold-v0.2.10", "prerelease": False},
    {"tag_name": "skjold-v0.3.0", "prerelease": True},
    {"tag_name": "skjold-v0.4.0", "draft": True},
]


def _med_cache(tmp_path, fetch):
    old = d.CHANGELOG
    d.CHANGELOG = P.Changelog(str(tmp_path / "c.json"), fetch=fetch)
    return old


def test_latest_release_bruker_delt_cache(tmp_path, monkeypatch):
    calls = []
    old = _med_cache(tmp_path, lambda u: calls.append(u) or RELS)
    try:
        monkeypatch.setattr(d, "_beta", lambda: False)
        assert d._latest_release() == "skjold-v0.2.10"
        monkeypatch.setattr(d, "_beta", lambda: True)
        assert d._latest_release() == "skjold-v0.3.0"
        for _ in range(10):
            d._latest_release()
        d.CHANGELOG.payload("skjold-v0.2.10")   # endringsloggen gjenbruker svaret
        assert len(calls) == 2   # skjold og reserven pult-forsterker én gang hver
    finally:
        d.CHANGELOG = old


def test_latest_release_uten_nett_og_uten_cache_gir_feil(tmp_path):
    calls = []

    def boom(u):
        calls.append(u)
        raise OSError("offline")
    old = _med_cache(tmp_path, boom)
    try:
        for _ in range(3):
            info = d.update_info(True)
            assert info["latest"] is None and info["error"]
        assert len(calls) == 2   # skjold og reserven, så venter den før neste forsøk
    finally:
        d.CHANGELOG = old

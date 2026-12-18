"""Planlagte programopptak (episoder, behold N, RSS), NRK-programguide og endringslogg."""
import json
import os
import sys
import time
import xml.etree.ElementTree as ET

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
import skjold_programs as P  # noqa: E402


def _mp3(path, n=20000):
    with open(path, "wb") as fh:
        fh.write(b"\xff\xfb" + b"\0" * n)


def test_add_keep_and_smb_copy(tmp_path):
    progs = P.Programs(str(tmp_path / "prog"))
    smb = tmp_path / "smb" / "Programmer"
    t0 = time.mktime((2026, 11, 7, 9, 0, 0, 0, 0, -1))
    for w in range(4):
        src = tmp_path / f"r{w}.mp3"
        _mp3(src)
        progs.add(str(src), "Nitimen", t0 + w * 7 * 86400, 3 * 3600, "NRK P1", keep=2, extra_dirs=[str(smb)])
    lst = progs.listing()
    assert len(lst) == 1 and lst[0]["id"] == "nitimen"
    eps = lst[0]["episodes"]
    assert len(eps) == 2 and eps[0]["t"] > eps[1]["t"]
    assert sorted(os.listdir(tmp_path / "prog" / "nitimen")) == sorted(e["file"] for e in eps)
    assert len(os.listdir(smb / "Nitimen")) == 2           # eldste slettet på SMB også
    assert progs.path("nitimen", eps[0]["file"])
    assert progs.path("..", "x.mp3") is None and progs.path("nitimen", "../index.json") is None
    progs.remove_episode("nitimen", eps[1]["file"])
    assert len(progs.listing()[0]["episodes"]) == 1


def test_feed_is_valid_rss(tmp_path):
    progs = P.Programs(str(tmp_path))
    src = tmp_path / "a.mp3"
    _mp3(src)
    progs.add(str(src), "Søndagsåpent & co", time.time(), 3600, "NRK P1", image="https://x/y.jpg")
    xml = P.build_feed(progs.listing(), "http://10.0.0.5:8765")
    root = ET.fromstring(xml)
    items = root.findall("./channel/item")
    assert len(items) == 1
    enc = items[0].find("enclosure")
    assert enc.get("url").startswith("http://10.0.0.5:8765/api/recordings/prog/sondagsapent-co/") and enc.get("type") == "audio/mpeg"
    assert "Søndagsåpent & co" in items[0].find("title").text
    one = ET.fromstring(P.build_feed(progs.listing(), "http://h", only="annet"))
    assert not one.findall("./channel/item")


def test_parse_epg_and_schedule():
    res = {"entries": [
        {"title": "Nitimen", "plannedStart": "2026-11-07T09:03:00+01:00", "duration": "PT2H57M", "programId": "MDFP1"},
        {"programTitle": "Dagsnytt", "plannedStart": "/Date(1762502400000+0100)/", "plannedEnd": "/Date(1762503300000+0100)/"},
        {"title": "Nitimen", "plannedStart": "2026-11-07T09:03:00+01:00", "duration": "PT2H57M"},   # duplikat
    ]}
    shows = P.parse_epg(res)
    assert [s["title"] for s in shows].count("Nitimen") == 1
    nit = next(s for s in shows if s["title"] == "Nitimen")
    assert nit["dur"] == 2 * 3600 + 57 * 60
    dag = next(s for s in shows if s["title"] == "Dagsnytt")
    assert dag["dur"] == 900
    sc = P.schedule_from_show(nit, "p1", keep=5)
    assert sc["program"] == "Nitimen" and sc["minutes"] == 177 and sc["nrk"] == "p1" and sc["url"].startswith("https://lyd.nrk.no/")
    assert sc["days"] == [time.localtime(nit["start"]).tm_wday] and sc["keep"] == 5
    g = P.nrk_guide("p1", "2026-11-07", fetch=lambda url: res if "/epg/p1?date=2026-11-07" in url else None)
    assert len(g) == 2


def test_changelog_cache_and_offline(tmp_path):
    rels = [
        {"tag_name": "skjold-v0.1.9", "name": "Skjold skjold-v0.1.9", "body": "x", "prerelease": False, "published_at": "2026-01-01"},
        {"tag_name": "skjold-v0.1.10", "name": "Skjold skjold-v0.1.10", "prerelease": False, "published_at": "2026-01-02",
         "body": "## What's Changed\r\n* Radiologoer by @SebastianKristo in https://github.com/a/b/pull/114\r\n\r\n**Full Changelog**: https://x"},
        {"tag_name": "skjold-v0.1.11", "name": "beta", "body": "b", "prerelease": True},
        {"tag_name": "annet-v1", "body": ""},
    ]
    calls = []
    cl = P.Changelog(str(tmp_path / "c.json"), fetch=lambda u: calls.append(u) or rels)
    d = cl.payload("skjold-v0.1.10")
    assert d["notes"]["tag"] == "skjold-v0.1.10"
    assert d["notes"]["body"] == "## Endringer\n* Radiologoer"
    assert [r["tag"] for r in d["history"]] == ["skjold-v0.1.10", "skjold-v0.1.9"]   # versjonssortert, uten beta
    assert [r["tag"] for r in cl.payload("x", beta=True)["history"]][0] == "skjold-v0.1.11"
    assert len(calls) == 2                                    # skjold og pult-forsterker én gang hver, så cachet
    assert "repos/SebastianKristo/skjold/" in calls[0] and "repos/SebastianKristo/pult-forsterker/" in calls[1]
    def boom(u): raise OSError("offline")
    off = P.Changelog(str(tmp_path / "c.json"), fetch=boom)
    off.refresh(max_age=0)
    d2 = off.payload("skjold-v0.1.10")
    assert d2["notes"]["tag"] == "skjold-v0.1.10"


def test_changelog_venter_etter_feil_og_rate_limit(tmp_path):
    """GitHub uten innlogging: 60 spørringer i timen per IP, delt av alle enhetene. Etter en feil spør vi ikke igjen
    med en gang, og ved 403 venter vi til grensen nullstilles – også etter at daemonen har startet på nytt."""
    import urllib.error
    from email.message import Message
    calls = []
    now = time.time()

    def rate_limited(u):
        calls.append(u)
        h = Message()
        h["X-RateLimit-Remaining"] = "0"
        h["X-RateLimit-Reset"] = str(int(now + 1800))
        raise urllib.error.HTTPError(u, 403, "rate limit exceeded", h, None)

    cl = P.Changelog(str(tmp_path / "c.json"), fetch=rate_limited)
    d = cl.refresh(max_age=0)
    assert d["offline"] and len(calls) == 1
    for _ in range(5):
        cl.refresh(max_age=0)
    assert len(calls) == 1
    ny = P.Changelog(str(tmp_path / "c.json"), fetch=rate_limited)   # ny prosess: ventetiden ligger på disk
    ny.refresh(max_age=0)
    assert len(calls) == 1
    retry = json.load(open(tmp_path / "c.json"))["retry"]
    assert now + 1700 < retry < now + 1900


def test_changelog_vanlig_feil_venter_fail_wait(tmp_path):
    calls = []

    def boom(u):
        calls.append(u)
        raise OSError("offline")

    cl = P.Changelog(str(tmp_path / "c.json"), fetch=boom)
    cl.refresh(max_age=0)
    cl.refresh(max_age=0)
    assert len(calls) == 2   # skjold, så reserven pult-forsterker; deretter ingen nye forsøk før FAIL_WAIT
    retry = json.load(open(tmp_path / "c.json"))["retry"]
    assert abs(retry - (time.time() + P.Changelog.FAIL_WAIT)) < 5


def _rel(tag, pre=False):
    return {"tag_name": tag, "name": tag, "body": "", "prerelease": pre, "published_at": "2026-12-01"}


def test_changelog_skjold_forst_med_pult_forsterker_som_reserve(tmp_path):
    """Utgivelsene ligger i skjold, med pult-forsterker som reserve. Begge slås sammen, høyeste versjon vinner."""
    svar = {"skjold": [_rel("lab-v5.11.0"), _rel("skjold-v0.1.331")],
            "pult-forsterker": [_rel("skjold-v0.1.332"), _rel("skjold-v0.1.331"), _rel("app-v0.1.270")]}
    calls = []

    def fetch(u):
        calls.append(u)
        repo = u.split("/repos/SebastianKristo/", 1)[1].split("/", 1)[0]
        if isinstance(svar[repo], Exception):
            raise svar[repo]
        return svar[repo]
    cl = P.Changelog(str(tmp_path / "c.json"), fetch=fetch)
    d = cl.refresh(max_age=0)
    assert [r["tag"] for r in d["releases"]] == ["skjold-v0.1.332", "skjold-v0.1.331"]   # skjold henger etter: ikke bakover
    assert "per_page=100" in calls[0] and "per_page=30" in calls[1]
    # samme tagg begge steder: skjold sin vinner (lenken går dit)
    svar["skjold"] = [{**_rel("skjold-v0.1.332"), "html_url": "https://github.com/SebastianKristo/skjold/releases/tag/skjold-v0.1.332"}]
    n = len(calls)
    d = cl.refresh(max_age=0)
    assert len(calls) == n + 1            # reserven spørres høyst én gang i timen når skjold har utgivelser
    assert d["releases"][0]["url"].startswith("https://github.com/SebastianKristo/skjold/")
    # skjold svarer ikke: reserven spørres med en gang, og den nyeste fra reserven kommer med
    svar["skjold"] = OSError("nede")
    svar["pult-forsterker"] = [_rel("skjold-v0.1.333")]
    d = cl.refresh(max_age=0)
    assert not d["offline"] and d["releases"][0]["tag"] == "skjold-v0.1.333"


def test_changelog_skjold_uten_utgivelser_bruker_reserven(tmp_path):
    """Før speilingen er i gang har skjold ingen skjold-v*: reserven er hovedkilden, skjold spørres én gang i timen."""
    calls = []

    def fetch(u):
        calls.append(u)
        return [_rel("lab-v5.11.0")] if "/skjold/" in u else [_rel("skjold-v0.1.331")]
    cl = P.Changelog(str(tmp_path / "c.json"), fetch=fetch)
    assert cl.refresh(max_age=0)["releases"][0]["tag"] == "skjold-v0.1.331"
    calls.clear()
    cl.refresh(max_age=0)
    assert len(calls) == 1 and "/pult-forsterker/" in calls[0]


def test_changelog_gammel_cache_virker_uten_nett(tmp_path):
    """Cachen fra før skjold-repoet (bare «releases») brukes fortsatt når GitHub ikke svarer."""
    json.dump({"t": 0, "releases": [{"tag": "skjold-v0.1.300", "name": "x", "body": "", "date": "", "url": "",
                                     "prerelease": False}]}, open(tmp_path / "c.json", "w"))
    def boom(u): raise OSError("offline")
    d = P.Changelog(str(tmp_path / "c.json"), fetch=boom).refresh(max_age=0)
    assert d["offline"] and d["releases"][0]["tag"] == "skjold-v0.1.300"

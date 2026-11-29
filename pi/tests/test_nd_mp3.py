"""Navidrome-strømmer fra appene (uten format) skal omkodes til MP3 før de går til Lyrion som …/<id>.mp3."""
import os, sys
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
os.environ.setdefault("KI_AMP_MOCK", "1")
import ki_amp_daemon as d


def test_uten_format_blir_mp3():
    u = d.nd_mp3("http://nd:4533/rest/stream?u=a&t=b&s=c&v=1.16.1&c=Skjold&id=42")
    assert u.endswith("&format=mp3&maxBitRate=320&estimateContentLength=true") and "id=42" in u


def test_raw_blir_mp3():
    u = d.nd_mp3("http://nd:4533/rest/stream?id=42&format=raw&u=a")
    assert "format=raw" not in u and "format=mp3" in u and "u=a" in u


def test_format_fra_appen_beholdes():
    u = "http://nd:4533/rest/stream?id=42&format=mp3&maxBitRate=320"
    assert d.nd_mp3(u) == u


def test_andre_strommer_urort():
    u = "http://radio.example/live.aac"
    assert d.nd_mp3(u) == u


def test_proxy_henter_mp3():
    p = d.proxied_url("http://nd:4533/rest/stream?id=7&u=a")
    sid = p.rsplit("/", 1)[1].split(".")[0]
    assert p.endswith(".mp3") and "format=mp3" in d.PROXIED[sid]

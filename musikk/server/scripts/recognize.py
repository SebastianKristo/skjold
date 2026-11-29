#!/usr/bin/env python3
"""Gjenkjenn en sang fra et lydopptak (Android og web; iPhone bruker Apples ShazamKit direkte).

Bruk: recognize.py <lydfil>
Skriver JSON: {"match": {"title", "artist", "album", "cover", "isrc", "appleMusicUrl"}} eller {"match": null},
eller {"error": "..."}.

Lyden gjøres om til WAV med ffmpeg først (nettleseren tar opp WebM/Opus), og gjenkjennes så med shazamio,
som bruker samme database som Shazam-appen.
"""
import asyncio
import json
import os
import subprocess
import sys
import tempfile


def to_wav(src: str) -> str:
    out = tempfile.NamedTemporaryFile(suffix=".wav", delete=False).name
    subprocess.run(
        ["ffmpeg", "-loglevel", "error", "-y", "-i", src, "-ac", "1", "-ar", "16000", "-t", "15", out],
        check=True, timeout=30,
    )
    return out


async def main(path: str) -> dict:
    from shazamio import Shazam

    wav = to_wav(path)
    shazam = Shazam()
    try:
        res = await shazam.recognize(wav)
    finally:
        os.unlink(wav)
        close = getattr(shazam, "close", None)
        if close:
            try:
                await close()
            except Exception:  # noqa: BLE001
                pass
    track = (res or {}).get("track")
    if not track:
        return {"match": None}
    album = ""
    for section in track.get("sections", []):
        for m in section.get("metadata", []) or []:
            if m.get("title") in ("Album", "Albumet"):
                album = m.get("text", "")
    apple = ""
    for opt in (track.get("hub", {}) or {}).get("options", []) or []:
        for a in opt.get("actions", []) or []:
            if (a.get("uri") or "").startswith("https://music.apple.com"):
                apple = a["uri"]
    images = track.get("images", {}) or {}
    return {
        "match": {
            "title": track.get("title", ""),
            "artist": track.get("subtitle", ""),
            "album": album,
            "cover": images.get("coverarthq") or images.get("coverart") or "",
            "isrc": track.get("isrc", ""),
            "appleMusicUrl": apple,
        }
    }


if __name__ == "__main__":
    try:
        print(json.dumps(asyncio.run(main(sys.argv[1])), ensure_ascii=False))
    except Exception as e:  # noqa: BLE001
        print(json.dumps({"error": str(e) or e.__class__.__name__}, ensure_ascii=False))

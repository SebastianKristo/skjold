#!/usr/bin/env python3
"""Lager Chromium-utgaven av utvidelsen (Manifest V3) av den felles koden i nettleser/utvidelse/.

  python3 utvidelse.py <ut-mappe> <versjon>

Det samme skjer med koden som i Firefox. Bare dette er annerledes:
- manifestet (V3: service worker, action, side_panel, host_permissions, PNG-ikoner, fast id via «key»),
- lib/chrome.js lastes først overalt (browser.* → chrome.*),
- lib/utgave.js sier «chromium» og peker på utgivelsen nettleser-chromium-latest,
- teksten om hva Bifrost bygger på.
"""
import json
import pathlib
import re
import shutil
import sys

HER = pathlib.Path(__file__).resolve().parent
KILDE = HER.parent / "utvidelse"
MERKE = HER.parent / "merke" / "firefox"
MAPPER = ["lib", "popup", "start", "felles", "oppdater", "sidepanel", "faner"]
UTGIVELSE = "nettleser-chromium-latest"
DMG = "skjold-bifrost-chromium-mac.dmg"


def main(ut: pathlib.Path, versjon: str) -> None:
    if not re.fullmatch(r"\d{1,9}(\.\d{1,9}){0,3}", versjon):
        sys.exit(f"Ugyldig versjon: {versjon}")
    if ut.exists():
        shutil.rmtree(ut)
    ut.mkdir(parents=True)
    for m in MAPPER:
        shutil.copytree(KILDE / m, ut / m)
    shutil.copy(KILDE / "bakgrunn.js", ut / "bakgrunn.js")
    ikoner = ut / "felles" / "ikoner"
    ikoner.mkdir()
    for s in (16, 32, 48, 128):
        shutil.copy(MERKE / f"icon{s}.png", ikoner / f"ikon{s}.png")

    # Bakgrunnen er en service worker. Broen først, så den vanlige bakgrunnen.
    (ut / "bakgrunn-sw.js").write_text(
        'import "./lib/chrome.js";\n'
        'import "./bakgrunn.js";\n'
        "// Chromium legger bakgrunnen til hvile etter 30 sekunder uten noe å gjøre. Da stopper koblingen og synken\n"
        "// midt i. Et lite kall hvert 25. sekund holder den våken.\n"
        "setInterval(() => chrome.runtime.getPlatformInfo(), 25000);\n",
        encoding="utf-8",
    )
    (ut / "lib" / "utgave.js").write_text(
        "// Chromium-utgaven (skrevet av nettleser/chromium/utvidelse.py).\n"
        'export const UTGAVE = "chromium";\n'
        f'export const UTGIVELSE = "{UTGIVELSE}";\n'
        f'export const NEDLASTING_MAC = "https://github.com/SebastianKristo/skjold/releases/download/{UTGIVELSE}/{DMG}";\n',
        encoding="utf-8",
    )

    # Broen lastes før modulene på hver side.
    sider = 0
    for html in ut.glob("*/*.html"):
        t = html.read_text(encoding="utf-8")
        if "<script" not in t:
            continue
        t = t.replace("<script", '<script src="../lib/chrome.js"></script>\n  <script', 1)
        t = t.replace(
            "Skjold Bifrost bygger på Firefox ESR fra Mozilla. Den er ikke laget eller støttet av Mozilla.",
            "Skjold Bifrost bygger på Ungoogled Chromium og Chromium. Den er ikke laget eller støttet av Google.",
        )
        html.write_text(t, encoding="utf-8")
        sider += 1

    gammel = json.loads((KILDE / "manifest.json").read_text(encoding="utf-8"))
    api, verter = [], []
    for p in gammel["permissions"]:
        (verter if ("://" in p or p == "<all_urls>") else api).append(p)
    api += ["favicon", "sidePanel"]
    ikon = {str(s): f"felles/ikoner/ikon{s}.png" for s in (16, 32, 48, 128)}
    taster = gammel["commands"]
    manifest = {
        "manifest_version": 3,
        "name": gammel["name"],
        "short_name": gammel["short_name"],
        "version": versjon,
        "description": gammel["description"],
        "author": gammel["author"],
        "homepage_url": gammel["homepage_url"],
        "key": (HER / "nokkel.txt").read_text().strip(),
        "icons": ikon,
        "permissions": api,
        "host_permissions": verter,
        "background": {"service_worker": "bakgrunn-sw.js", "type": "module"},
        "action": {
            "default_title": gammel["browser_action"]["default_title"],
            "default_popup": gammel["browser_action"]["default_popup"],
            "default_icon": {"16": ikon["16"], "32": ikon["32"]},
        },
        "chrome_url_overrides": gammel["chrome_url_overrides"],
        "side_panel": {"default_path": gammel["sidebar_action"]["default_panel"]},
        "commands": {
            "sidepanel": {**taster["_execute_sidebar_action"], "description": "Vis sidepanelet"},
            "faneoversikt": taster["faneoversikt"],
        },
    }
    (ut / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Utvidelsen for Chromium: versjon {versjon}, {sider} sider med broen")


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    main(pathlib.Path(sys.argv[1]), sys.argv[2])

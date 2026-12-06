# Skjold Bifrost – Chromium-utgaven

Skjold Bifrost bygd på **Ungoogled Chromium** og **Chromium**. Den er ikke laget eller støttet av Google.
Den finnes ved siden av Firefox-utgaven, så vi kan sammenligne. Foreløpig bare for Mac med Apple-brikke.

Ingenting kompileres. `lag.sh` tar en ferdig Ungoogled Chromium og legger på:

- **Navn og ikon:** «Skjold Bifrost» i Info.plist, InfoPlist.strings og språkfilene (`merk_pak.py`), og vårt ikon.
- **Temaet** (`tema/`): de grønngrå fargene fra Firefox-utgaven.
- **Utvidelsen:** den samme koden som i `nettleser/utvidelse/` (ny fane, kontoboks, sidepanel, synk via Skjold Cloud).
  `utvidelse.py` lager et Manifest V3-manifest og legger inn broen `lib/chrome.js` (browser.* → chrome.*).
  Utvidelsen har fast id (`nokkel.txt` er den offentlige nøkkelen), så lagringen følger med når appen flyttes.
- **Innstillinger** (`innstillinger.json`): skrives første gang til `~/Library/Application Support/Skjold Bifrost`.

Oppstarteren (`Contents/MacOS/skjold-bifrost`) starter Chromium med egen datamappe, utvidelsen og temaet.

## Oppdatering

Arbeidsflyten `nettleser-chromium.yml` legger hvert bygg fra main i utgivelsen `nettleser-chromium-latest`
med `versjon.json`. Utvidelsen viser «Ny versjon», og «Oppdater nå» laster ned den nye .dmg-en.

## Lage selv

```bash
SKJOLD_VERSJON=1.1 bash nettleser/chromium/lag.sh
```

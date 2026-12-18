# Skjold Touch – alt på ett sted

Skjold Touch er høyttaleren med 7″ berøringsskjerm (Waveshare DSI, 800×480), volumhjul og LED-stripe.
Denne siden samler bildene, skjermbildene, dokumentasjonen og koden. Samme oppsett som [Skjold S1](../s1/README.md).

## Modeller og bilder

**Det finnes ingen printfiler (3MF/STL/STEP) for Touch-kabinettet i repoet.** Kabinett-mappene under
`kabinett/` gjelder S1 og Node. Lager du printfiler for Touch, legg dem i `kabinett/skjold-touch/` og lenk dem her.

Det som finnes:

| Fil | Hva |
|---|---|
| [skjold-touch.glb](../../skjold/nettside/assets/3d/skjold-touch.glb) | 3D-modell for visning (glTF, 2,1 MB), brukt på nettsiden. Ikke for print |
| [touch-front-foto.jpg](../../skjold/nettside/assets/img/touch-front-foto.jpg) | Foto forfra |
| [touch-side-foto.jpg](../../skjold/nettside/assets/img/touch-side-foto.jpg) | Foto fra siden |
| [touch-bak-foto.jpg](../../skjold/nettside/assets/img/touch-bak-foto.jpg) | Foto bakfra |
| [touch-skraa-bak-foto.jpg](../../skjold/nettside/assets/img/touch-skraa-bak-foto.jpg) | Foto skrått bakfra |
| [touch-studio.jpg](../../skjold/nettside/assets/img/touch-studio.jpg) | Studiobilde |
| [touch.mp4](../../skjold/nettside/assets/video/touch.mp4) | Video fra produktsiden |
| [oppstart.png](../../pi/touch/oppstart.png) | Oppstartsbildet (Plymouth), også `-90`, `-180`, `-270` for rotert skjerm |

Produktsiden: [skjold/nettside/touch/index.html](../../skjold/nettside/touch/index.html).

## Skjermbilder (800×480)

Tegnet fra den ekte Touch-appen (`skjold/app/src/touch/`) med testdata. Ingen ekte navn eller adresser.

| Fil | Skjerm |
|---|---|
| [01_spiller.png](skjermbilder/01_spiller.png) | Spiller (det som spilles nå) |
| [02_hjem.png](skjermbilder/02_hjem.png) | Hjem |
| [03_smarthus.png](skjermbilder/03_smarthus.png) | Smarthus (fliser og scener) |
| [04_alarm.png](skjermbilder/04_alarm.png) | Alarm |
| [05_bibliotek.png](skjermbilder/05_bibliotek.png) | Bibliotek (tom, ingen tjeneste koblet til i testen) |
| [06_rom.png](skjermbilder/06_rom.png) | Rom og grupper |
| [07_oppsett.png](skjermbilder/07_oppsett.png) | Oppsett |
| [08_led_og_volumhjul.png](skjermbilder/08_led_og_volumhjul.png) | Oppsett → LED-stripe og volumhjul (farge, effekt, snu hjul og stripe) |

![Spiller](skjermbilder/01_spiller.png)
![LED-stripe og volumhjul](skjermbilder/08_led_og_volumhjul.png)

Slik lager du dem på nytt:

```bash
cd skjold/app && npx vite build -c vite.touch.config.ts --outDir /tmp/touchdist --emptyOutDir
```

```bash
cd skjold/app && node tools/tegn_touch.mjs /tmp/touchdist ../../docs/touch/skjermbilder
```

Skriptet trenger Playwright med Chromium.

## Dokumentasjon

| Fil | Hva |
|---|---|
| [docs/SKJOLD_TOUCH.md](../SKJOLD_TOUCH.md) | Hovedveiledningen: maskinvare, kobling, installasjon |
| [pi/config/touch_pins.yaml](../../pi/config/touch_pins.yaml) | Pinner for volumhjul og LED-stripe. `encoder.invert` snur hjulet, `strip.snu` snur stripen. Begge kan også snus i appen |

## Kode

| Fil | Hva |
|---|---|
| [pi/skjold_touch.py](../../pi/skjold_touch.py) | Touch-tjenesten på enheten |
| [pi/skjold_touch_hw.py](../../pi/skjold_touch_hw.py) | Volumhjul og knapper |
| [pi/skjold_stripe.py](../../pi/skjold_stripe.py) | LED-stripen (farge, lysstyrke, effekter, volumsøyle) |
| [pi/install_touch.sh](../../pi/install_touch.sh) | Installerer Touch-oppsettet |
| [pi/tools/touch_hw_setup.sh](../../pi/tools/touch_hw_setup.sh) | Oppsett av maskinvaren |
| [pi/touch/](../../pi/touch/) | Oppstartsbildet og Plymouth-skriptet (`lag_oppstart.py`, `skjold.script`) |
| [pi/tests/test_touch.py](../../pi/tests/test_touch.py), [test_touch_hw.py](../../pi/tests/test_touch_hw.py), [test_touch_lyd.py](../../pi/tests/test_touch_lyd.py) | Tester |
| [skjold/app/src/touch/](../../skjold/app/src/touch/) | Touch-appen (Preact): `main.tsx`, `musikk.tsx`, `innstillinger.tsx`, `ui.tsx`, `lyd.ts`, `touch.css` |
| [skjold/app/touch.html](../../skjold/app/touch.html), [vite.touch.config.ts](../../skjold/app/vite.touch.config.ts) | Inngang og bygg for Touch-appen |
| [skjold/app/tools/tegn_touch.mjs](../../skjold/app/tools/tegn_touch.mjs) | Tegner skjermbildene over |
| [TouchModeActivity.kt](../../skjold/android/app/src/main/java/no/kristo/skjold/TouchModeActivity.kt) | Touch-modus i Android-appen |
| [homey/no.kristo.skjold/drivers/touch/](../../homey/no.kristo.skjold/drivers/touch/) | Homey-driveren for Touch |

Touch-appen når enheten via API-et på port 8765 (`/api/status`, `/api/rom`, `/api/touch/smart`, `/api/stripe` og flere).
Endringer når enhetene først etter en ny utgivelse («Ny release», `hva` = `enheter`).

# Skjold S1 – alt på ett sted

Denne siden samler det du trenger om **Skjold S1** (rev F): 3D-modellene som skal printes, bilder av delene, skjermbilder
av skjermen, dokumentasjonen og koden. Start her hvis du er en ny KI-assistent (for eksempel ChatGPT).

Lenke til denne siden: https://github.com/SebastianKristo/skjold/tree/main/docs/s1

## 1. Modellene som skal printes (rev F, de riktige)

De gjeldende printfilene ligger i
[`kabinett/skjold-s1/P3C_siste/`](../../kabinett/skjold-s1/P3C_siste/).
Det er 3MF-filer for Bambu Lab P3C, med fyll, vegger og støtte allerede satt.
Les [`LES_MEG_P3C.md`](../../kabinett/skjold-s1/P3C_siste/LES_MEG_P3C.md) først.

Filene i `print/`, `cnc/` og `platemetall/` er **eldre utgaver** (rev B og rev C). Ikke bruk dem til å printe S1.

| Nr. | Del | Fil | Bilde |
|---|---|---|---|
| 1 | Skinner (rev Q) | `1_skinner_revQ_P3C.3mf` | [bilde](modeller/1_skinner_revQ.png) |
| 2 | Bakpanel, én farge (rev X) | `2_bakpanel_revX_enfarge_P3C.3mf` | [bilde](modeller/2_bakpanel_revX_enfarge.png) |
| 2 | Bakpanel, to farger (rev X) | `2_bakpanel_tofarge_revX_P3C.3mf` | [bilde](modeller/2_bakpanel_tofarge_revX.png) |
| 3 | Front samlet, én farge (rev F) | `3_front_samlet_enfarge_revF_P3C.3mf` (og `_utenbrim`) | [bilde](modeller/3_front_samlet_enfarge_revF.png) |
| 3 | Front samlet, to farger (rev F) | `3_front_samlet_tofarge_revF_P3C.3mf` (og `_utenbrim`) | [bilde](modeller/3_front_samlet_tofarge_revF.png) |
| 4 | Skjermholder, bakplate (rev Q) | `4_skjermholder_bakplate_revQ_P3C.3mf` | [bilde](modeller/4_skjermholder_bakplate_revQ.png) |
| 6 | Bæreplate for Wondom-forsterker (rev AB) | `6_baereplate_revAB_wondom_P3C.3mf` | [bilde](modeller/6_baereplate_revAB_wondom.png) |
| 6 | Bæreplate for den gamle forsterkeren (rev AB) | `6_baereplate_revAB_gammel_forsterker_P3C.3mf` | [bilde](modeller/6_baereplate_revAB_gammel_forsterker.png) |
| 6b | USB-hylle (rev T) | `6b_usb_hylle_revT_P3C.3mf` | [bilde](modeller/6b_usb_hylle_revT.png) |
| 8 | Bunnplate SKJ-S1-0001 (rev P), med og uten sort støtte | `8_bunnplate_SKJ-S1-0001_revP*_P3C.3mf` | [bilde](modeller/8_bunnplate_SKJ-S1-0001_revP.png) |
| 8 | Bunnplate SKJ-S1-0002 (rev P), med og uten sort støtte | `8_bunnplate_SKJ-S1-0002_revP*_P3C.3mf` | [bilde](modeller/8_bunnplate_SKJ-S1-0002_revP.png) |
| 9 | Volumknapp (rev C) | `9_volumknapp_revC_P3C.3mf` | [bilde](modeller/9_volumknapp_revC.png) |
| 10 | Omslag, sider (rev P) | `10_omslag_sider_revP_P3C.3mf` | [bilde](modeller/10_omslag_sider_revP.png) |
| 10 | Omslag, tak (rev P) | `10_omslag_tak_revP_P3C.3mf` | [bilde](modeller/10_omslag_tak_revP.png) |
| 13 | Avstand for Pi-en (×4) | `13_pi_avstand_x4_P3C.3mf` | [bilde](modeller/13_pi_avstand_x4.png) |
| 14 | Avstandsringer M3 | `14_avstandsringer_m3_P3C.3mf` | [bilde](modeller/14_avstandsringer_m3.png) |
| 14b | Avstand for forsterkeren (×4) | `14b_forsterker_avstand_x4_P3C.3mf` | [bilde](modeller/14b_forsterker_avstand_x4.png) |
| 17 | Holder for koblingskortet (rev B) | `17_koblingskort_holder_revB_P3C.3mf` | [bilde](modeller/17_koblingskort_holder_revB.png) |
| 18 | Sikringslokk | `18_sikringslokk_P3C.3mf` | [bilde](modeller/18_sikringslokk.png) |
| 19 | Føtter med bly (×4) | `19_fot_bly_x4_P3C.3mf` | [bilde](modeller/19_fot_bly_x4.png) |

Bildene i [`modeller/`](modeller/) er laget fra 3MF-filene med `python3 scripts/tegn3mf.py <fil.3mf> <ut.png>`. Hvert bilde viser
delen skrått ovenfra og rett ovenfra, slik den ligger på printerplata. Fargene er filamentfargene i fila.

## 2. Skjermbilder av skjermen

Skjermen er et 4,58″ panel på 960 × 320. Den tegnes av `skjold-ui` (`pi/skjold_ui/`). Bildene i
[`skjermbilder/`](skjermbilder/) er tegnet av det samme programmet som kjører på S1, med demodata:

```bash
node pi/skjold_ui/test_render.js docs/s1/skjermbilder s1
```

| Bilde | Hva |
|---|---|
| [01_oppstart](skjermbilder/01_oppstart.png) | Oppstart |
| [02_airplay](skjermbilder/02_airplay.png) | Spiller fra AirPlay |
| [03_blatann](skjermbilder/03_blatann.png) | Spiller fra Blåtann |
| [04_radio](skjermbilder/04_radio.png) | Radio |
| [05_aux](skjermbilder/05_aux.png), [06_usb](skjermbilder/06_usb.png) | AUX og USB fra PC |
| [07_volum](skjermbilder/07_volum.png), [08_dempet](skjermbilder/08_dempet.png) | Volum og dempet |
| [09_bt_paring](skjermbilder/09_bt_paring.png) | Blåtann-paring |
| [10_hold_radio](skjermbilder/10_hold_radio.png) | Hold inne hjulet for å lagre radiokanal |
| [11_omstart](skjermbilder/11_omstart.png) | Omstart |
| [12_nattmodus](skjermbilder/12_nattmodus.png) | Nattmodus |
| [13_innstillinger](skjermbilder/13_innstillinger.png), [14_innst_kategori](skjermbilder/14_innst_kategori.png) | Innstillingene på skjermen |
| [15_hilsen](skjermbilder/15_hilsen.png), [15c_ferdig_installert](skjermbilder/15c_ferdig_installert.png) | Hilsen og «ferdig installert» |
| [16_feil_varme](skjermbilder/16_feil_varme.png) | Feil: for varm |
| [standby_00](skjermbilder/standby_00.png) … [standby_15](skjermbilder/standby_15.png) | De 16 klokkene i standby |

**Merk:** Skjermen på eierens S1 viser negativt etter et fall. `SKJOLD_UI_INVERTER=1` i `/etc/ki-amp.env` snur fargene.
Bildene her viser hvordan skjermen *skal* se ut.

## 3. Dokumentasjon

| Fil | Hva |
|---|---|
| [`pi/S1F.md`](../../pi/S1F.md) | Maskinvaren og logikken i rev F: lydbanen, strømmen, knappene, hjulet, reléet og USB-switchen |
| [`pi/config/s1f_pins.yaml`](../../pi/config/s1f_pins.yaml) | Pinnene på GPIO |
| [`pi/skjold_ui/README.md`](../../pi/skjold_ui/README.md), [`KONTRAKT.md`](../../pi/skjold_ui/KONTRAKT.md) | Skjermprogrammet |
| [`kabinett/skjold-s1/STROM_REV_F.md`](../../kabinett/skjold-s1/STROM_REV_F.md) | Strømmen i rev F, med skjema ([`strom_rev_f.png`](../../kabinett/skjold-s1/strom_rev_f.png)) |
| [`kabinett/skjold-s1/s1_gpio_knapper.png`](../../kabinett/skjold-s1/s1_gpio_knapper.png), [`s1_gpio_ledninger.png`](../../kabinett/skjold-s1/s1_gpio_ledninger.png) | Kobling av knapper og ledninger |
| [`kabinett/skjold-s1/README.md`](../../kabinett/skjold-s1/README.md), [`SPESIFIKASJON_KABINETT.md`](../../kabinett/skjold-s1/SPESIFIKASJON_KABINETT.md) | Kabinettet (skrevet for rev B og rev C, men målene er nyttige) |
| [`docs/`](../) | Veiledningene for hele lydsystemet og API-et (`docs/api/openapi.yaml`) |

## 4. Koden

| Fil | Hva |
|---|---|
| `pi/ki_amp_daemon.py` | Programmet på enheten (API på port 8765). S1 bruker `KI_AMP_BOARD=s1f` |
| `pi/skjold_s1f.py` | Knapper, volumhjul, LED-ringer, relé, USB-switch og hodetelefondetekt |
| `pi/skjold_ui/` | Skjermen: `web/s1_draw.js` (tegningen), `web/s1_meny.js` (menyen), `web/layout.js` og `__main__.py` (Chromium-kiosken) |
| `pi/install_splash.sh`, `pi/skjold_splash.py` | Oppstartsskjermen |
| `pi/skjold_setupnet.py` | Oppsett-nettet «Skjold-oppsett-XXXX» |
| `pi/update.sh`, `pi/install.sh` | Oppdatering og installasjon |
| `pi/tests/test_s1f*.py` | Testene for S1. Kjør `cd pi && python3 -m pytest -q tests` |

Les også [`AGENTS.md`](../../AGENTS.md) og [`CLAUDE.md`](../../CLAUDE.md). Reglene der gjelder for alle som jobber i repoet.

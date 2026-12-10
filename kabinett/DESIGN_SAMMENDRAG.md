# Skjold Labs – sammendrag for ny chat (10. desember 2026)

Lim inn dette i en ny chat for å fortsette arbeidet. Alle mål er i mm. Koordinater i S1: x mot høyre (sett forfra), y bakover (y negativ = foran), z opp fra bunnen. Ingen av de siste revisjonene er prøvd i print, med mindre det står noe annet.

## Faste regler
- Uttrykk: Sora og IBM Plex Mono, sort/varm hvit `#f6f3ee`, rav `#ffb547` som aksent. Norsk tekst først, engelsk som oversettelse.
- Skjold S1 bæreplate: lag alltid to utgaver av hver revisjon: `_wondom` (forsterker 91 × 68, hull 83,8 × 61,0) og `_gammel_forsterker` (hull 85,2 × 62,4). Alt annet likt.
- Omslaget på S1 er tredelt (tak + to sider). Utsiden skal være lik omslag rev D. Andre deler tilpasses omslaget, ikke omvendt.
- Mobilappen og web-UI skal være piksel-identiske med designfilene (`Skjold App v2`, `Skjold S1 Web v3`).
- Skrivestil i LES_MEG: kort, saklig, norsk, «Ikke prøvd i print» der det gjelder, og «Erstatter …» for hver ny revisjon.

---

# Skjold S1

Lydsenter/forsterker på skrivebordet: Raspberry Pi 4, skjerm foran, volumknapp, av/på-knapp, hodetelefonkontakt, USB-switch for to PC-er, to lydkort, DAC og forsterker. Finnes som **Helprint** (alt 3D-printet) og **Alu/metall** (omslag, bunnplate og frontplate i 1,5 mm aluminium, innmaten printet).

## Hovedmål
- Omslag utvendig: 224,8 (B) × 180 (D) × 50,0 (H). Innvendig 221,8 × 48,5.
- Frontplata (forsiden av fronten): ca. 221,5 bred, 48,35 høy, 3 mm tykk. Hjørnerunding senter x ±100,3, z 37,5 (R9,3 oppe) og z 13,9 (R11 nede).
- Fronten (samlet front) er 13,7 dyp.
- Skinnene står ved x ±98,5 og er 14,8 brede. Bunnplata: midtfelt 172,6 × 180.
- Høyde fra bæreplata til taket: 22,5. Bæreplata ligger ca. z 23,2.
- Skjermmodul: 117,90 × 40,37 × 2,08. Skjermspor 118,65 × 41,07, glasset 1,6 bak forsiden. Skjermvindu ca. 111 × 37.
- Volumknapp rev C: Ø27 × 17, 60 riller, aksel Ø6,05 trykkpasning (rund 6 mm aksel), lomme bak Ø13,4 × 3,0 for M7-mutter.
- Av/på-knapp: hull Ø16,4, lomme Ø24 bak frontplata. Potmeter: lomme Ø24.
- 3,5 mm-kontakter (foran og AUX bak): M6-gjenge skrus rett i Ø5,6-hull, bosse Ø10.
- Plastvekt med 100 % fyll: ca. 480 g PETG.

## Gjeldende revisjoner (siste)
| Del | Fil | Rev | Print |
|---|---|---|---|
| Omslag tak | `10_omslag_tak_revP` | P | ytterflaten ned, støtte av, brim 5 |
| Omslag sider | `10_omslag_sider_revP` | P | bunnen/flensen ned, tre-støtte fra plata |
| Skinner | `1_skinner_revQ` | Q | stående, 40 % gyroid, 0,24 lag, brim 5, ingen støtte |
| Bakpanel | `2_bakpanel_tofarge_revX` / `_revX_enfarge` | X | utsiden ned |
| Front (samlet) | `3_front_samlet_tofarge_revF` / `_enfarge_revF` (+ `_utenbrim`) | F | forsiden ned, ankerramme, 40 % gyroid |
| Skjermholder | `4_skjermholder_bakplate_revQ` | Q | forsiden ned |
| Bæreplate | `6_baereplate_revAB_wondom` / `_gammel_forsterker` | AB | oversiden ned |
| USB-hylle | `6b_usb_hylle_revT` | T | undersiden ned |
| Bunnplate | `8_bunnplate_SKJ-S1-000x_revP` (+ `_stotte_sort`) | P | undersiden ned, logo i gull (farge 2) |
| Volumknapp | `9_volumknapp_revC` | C | forsiden ned |
| Pi-avstand | `13_pi_avstand_x4` | – | 100 % |
| Avstandsringer | `14_avstandsringer_m3` | – | bare for gammel forsterker |
| Forsterkeravstand | `14b_forsterker_avstand_x4` (Ø7 × 3,6) | – | bare for Wondom |
| Koblingskortholder | `17_koblingskort_holder_revB` | B | |
| Sikringslokk | `18_sikringslokk` (29,7 × 15,7 × 1,6) | – | utsiden ned |
| Føtter med bly (valgfritt) | `19_fot_bly_x4` (kopp Ø24 × 12) | – | |

P3C-filene (Bambu Lab, 256 × 256 plate) ligger i `P3C_siste/`. Største del er taket, 224,8 × 180 × 42,5. Front med ankerramme: 245,5 × 70,6.

**Filament:** PETG (ikke PLA). Sort til kasse og innmat. Front tofarge: 1 bone white, 2 sort, 3 silke gull (midtstrek i logo). Textured PEI, plate 80 °C, kammer lukket, vifte av første 3 lag.

## Oppbygging og montering (rev C-innmat)
1. Press inn M3-innsatser 5,7 × Ø4,6 (hull Ø4,0) i skinner, front, bakpanel og stolpe. Innsatsene ved y ±60 i skinnene presses inn **fra innsiden**.
2. Skinnene skyves på svalehaletunger på bunnplata bakfra til de stopper (y −76).
3. Fronten og bakpanelet senkes ned i svalehalespor i skinnene, klikker ved z 40 (kule R0,8) og skrus nedenfra. Front: M3 ved x −82, 0, +82. Bak: x −75, −36, +21, +75.
4. Skjerm + skumpute (0,5–0,8) inn bakfra i fronten. Bakplata (skjermholder) skyves opp i sporet nedenfra, bunnplata holder den.
5. Raspberry Pi 4 skrus på 4 tapper i bunnplata (x −44/+5, y −2,5/+55,5) med 4 × M2,5 × 5. Blokk under SD-holderen.
6. USB-hylla skyves på bæreplata (svalehale) + 2 × M3 × 5. Bæreplata ligger på høyre skinne (fylt opp i rev Q) og en stolpe ved x −57, y +66 (M3 × 6 i innsats).
7. Sidene settes i skinnene. Taket senkes **4 mm bak** sluttposisjon, tungene ned i sporene i skinnene, skyves fram til 3 kroker (x −55, 0, +55) klikker under toppkanten på fronten.
8. 4 × M3 × 10 senk gjennom sideveggen og tunga på taket inn i skinna (y ±60, z 12,5).
9. 6 × M3 × 10 senk nedenfra gjennom sideflensene og bunnplata inn i skinnene (x ±98,5, y −65/0/+65).
10. Gummiføtter Ø8 i forsenkninger ved x ±72, y ±68 (eller blyføtter).

## Innmat og plassering
- **Raspberry Pi 4** dreid 90°, GPIO under en åpning 8 × 52 i bæreplata. Pinne 1 bakerst.
- **Forsterker:** Wondom 91,44 × 68,58 (hull 83,8 × 61,0) eller gammel XH-M543 (92 × 69, hull 85,2 × 62,4). Oppå bæreplata til høyre ved grillen, 4 × M3 × 10 senk nedenfra. Maks komponenthøyde ca. 17,9.
- **Strøm:** 12 V 5 A inn bak (XH-M543 gir mindre effekt på 12 V). Sikring 5 × 20 bak lokk i bakpanelet. Strømomformer under bæreplata.
- **USB-switch:** UGREEN US216 (92 mm), 4 porter c/c 23,0 i venstre side (y 40,25 / 17,25 / −5,75 / −28,75). Vinklede plugger S4B.
- **Lydkort:** 2 × Behringer UCA202 (81 × 49, hull 68 c/c). **DAC** til høyre for GPIO-åpningen (I²S).
- **USB-relé** (SRD-05VDC-SL-C), USB-plugg avloddet, kort kabel.
- **Bakpanel (sett bakfra):** USB-A PC 1/PC 2 panelkontakter (utsparing 17,9 × 9,9, x −82,5), 4 høyttalerklemmer (x −41,5/−22/−2,5/+17, c/c 19,5), RJ45, AUX 1/2 over strøm og bryter (x 32,5 og 51,0), strømkontakt, av/på-bryter, sikringslokk (x 66–93).
- **Skjermkort:** HDMI-RGB21 (50 × 47, 3 hull). Festes med tape (braketten er fjernet).
- Koblingskort bak fronten i holder 17 (se `koblingskort/LES_MEG.md`).

## Innkjøp skruer (helprint)
M3-innsatser 5,7 × Ø4,6 (ca. 22 stk), korte M3-innsatser 3 mm (front midt, USB-hylle), 6 × M3 × 10 senk (skinner + flens), 4 × M3 × 10 senk (tak/side), 6–7 × M3 × 8 senk (paneler), 1 × M3 × 5 senk (front midt), 2 × M3 × 5 sylinder (hylle), 1 × M3 × 6 (stolpe), 4 × M2,5 × 5 (Pi), 4 × M3 × 10 senk + mutter (forsterker).

## Siste endringer (5. desember 2026)
- Skinner rev Q: høyre skinne fylt opp til 0,1 under bæreplata, åpent over sidearmene (13,2 brede felt). Venstre lik rev P (lukket vegg R4 rundt fremre innsatshull).
- Front rev F: innsatshullene i klossene går helt gjennom; 0,6 mm løft over taklipsene (0,2 klaring).
- Kollisjonssjekk: skjermholder rev Q (spor mot kanten under vinduet), koblingskortholder rev B, bakpanel rev X (sikringsboks 1,2 dypere), bunnplate rev P (bosser over føttene med M3-innsats). Gjenstår under 0,1 mm i nedre hjørner (sider/paneler), trengs ikke rettes.

## Åpne saker S1
- 3D-visningen `Skjold S1 montert 3D.html` viste en eldre versjon på brukerens skjerm etter reload.
- En «rund del» stakk ut på skinnene i Bambu Studio. Ikke identifisert. Trenger filnavn og sted (foran/bak, oppe/nede).
- Skinner rev Q, front rev F, bakpanel rev X og bunnplate rev P må printes på nytt.

## Mapper
- `P3C_siste/` – bare siste revisjon for P3C.
- `Skjold_S1_printfiler_2026-11-23_P3C/`, `Skjold_S1_printfiler_2026-11-23/`, `Skjold_S1_ferdig/PRINT_revC/`
- `Skjold_S1_ferdig/A_metall_revC/` – metallversjon (`BESTILLING_METALL.md`).
- CAD-generatorer: `cad/` (`_tmp_*.json` er arbeidsfiler).

---

# Skjold Node

Liten kontrollenhet med Raspberry Pi 3 eller 4, skjerm, 4 taktile knapper med LED og volumknapp. Flat variant: **91 × 74 × 48**.

## Varianter
- **TFT:** 1,8″ ST7735S 128 × 160, SPI (8 pinner). Lokk for kort 53 × 35 eller 56 × 34.
- **OLED:** 0,91″ SSD1306 128 × 32, I2C.

## Gjeldende (TFT, v18 / v18.1, 5. desember 2026)
Mappe: `node/flat/Skjold_Node_Creality_TFT_knapper_LED_flat/`.
- **Ramme** (`1_ramme_v18_pi3` / `_pi4`): alle veggene i ett, fronten støpt inn. Porthullene er åpne nedover (U-utsparinger). Printes stående, åpningen ned. v18.1: USB/Ethernet-veggen har spor for sidekrokene på lokket.
- **Bunnplate** (`1_bunnplate_v18_pi3` / `_pi4`, med tekst): tenner fyller utsparingene opp til kortet (z 7,9). Pi-en skrus til bunnplata med 4 × M2,5 × 6 (standoffs Ø6 × 4, forhull Ø2,1). SD-blokk senket 0,4. Printes med teksten ned.
- **Feste:** 4 × M2,5 × 6 senk nedenfra under gummiføttene: foran x ±23,4 (y −25,8), bak x ±33 (y 37).
- **Lokk:** som før (flatt, magneter + 8 klikktapper). TFT-varianten: 6 magneter Ø6 × 3 (3 i bunn, 3 i lokk), lommer Ø6,2 × 3,15.
- **Knappeholder** (`5_knappeholder`, v16): klikkes på 3 tapper i lokket (Ø3,5, spalte 1,0, mothake Ø4,1; hull Ø3,7). Tree-støtte på plata.
- Andre deler: `3_volumknapp_B10K`, `4_skjermklemme_x2`, `6_knapphette_x4`.
- Må printes på nytt: ramme, bunnplate og knappeholder, for både Pi 3 og Pi 4.

## Komponenter
- 4 × taktil bryter 12 × 12 × 7,3 (RADIO, AIR/BT, ◀◀, ▶▶), 4 × 5 mm LED + 330 Ω
- Potmeter B10K (WH148, Ø16, M7, 6 mm riflet aksel 15 mm) + ADS1115
- 4 gummiføtter Ø10, neodymmagneter Ø6 × 3
- Filament: sort PETG + grønn PLA (lokk). 0,2 lag, 4 vegger, 20 % fyll, PEI 70 °C.

## Åpne saker Node
- OLED-utgaven av ramme og bunnplate er ikke oppdatert til v18 (står fortsatt på bunn v2 + frontpanel 1b, `Skjold_Node_flat_OLED_Pi3_khaki/`).
- Mål skjermen (avstand stiftrad–glass 4,6 antatt) før print.

---

# Skjold Brage (smartenheter)
- **Brage Vippe 5 rev J:** 5 × KN3C-101 vippebrytere, ESP32 (ESPHome → Home Assistant / Homey). Kasse 128 × 41 × 92, lokk med 4 klips, Brage Skinne 119 × 56 × 3,2 med låsearm. Brytere c/c 22, hull Ø12,3. Ca. 79 g PETG. 3,3 V signal, aldri nettspenning. GPIO 16, 17, 18, 19, 21. Ikke printet.
- Filer: `skjold_brage/vippe5/`. Nettside: `Skjold Nettside Brage.dc.html`, tekst i `site/skjold_site_data.js`.

---

# Denne chatten
1. Spurte om P3C-printfiler → lastet ned hele `Skjold_S1_printfiler_2026-11-23_P3C/`.
2. Ba om bare siste revisjon → laget `P3C_siste/` med 25 filer (listen over) + `LES_MEG_P3C.md`.
3. Ba om dette sammendraget.

Last ned hele prosjektet (eller minst `P3C_siste/`, `Skjold_S1_ferdig/`, `node/`, `skjold_brage/`, `cad/` og alle `LES_MEG*.md`) før Claude Design stenges. De fullstendige LES_MEG-filene har alle detaljer og hele revisjonshistorikken.

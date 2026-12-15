# Skjold Lab 3D – sortering rundt hovedskapet

Parametrisk OpenSCAD-modell av 3D-printet sortering som fyller hylla rundt hovedskapet
(Raaco 150-01-typen, 12 rader × 5 kolonner, 60 skuffer). Modellen startet som et
tilleggsskap på 27 cm ved siden av hovedskapet. Nå fyller den hele hylla: et sidetårn med
små og store skuffer, en topphylle over Raaco, valgfrie bakkasser og løse kasser.

| Fil | Innhold |
| --- | --- |
| `skjoldlab_tilleggsskap.scad` | Sorteringen uten LED: sidetårn, topphylle, bakkasser og kasser. Alle mål er parametre øverst i filen og kan også endres i Customizer. |
| `skjoldlab_ledvegg.scad` | **LED-skap** (prompt 78): skuffer i rader med en LED-kanal over hver rad. Standard er **hele hylla som ett sorteringsskap med LED** (`variant = "hele_hylla"`, uten Raaco: 103 skuffer, av dem 10 store 2 × 2 i en egen kolonne til venstre og 10 brede 2 × 1, alle med akrylfront; 143 like skuffer med `venstre_kolonner = 0`). `variant = "rundt_raaco"` gir LED-vegg rundt Raaco med LED-skinne og klips for Raaco. Elektronikkboks i begge. Se [LED-vegg](#led-vegg-lys-over-skuffen). |
| `skjoldlab_rutenett.scad` | **Rutenett for kjøpte Raaco-skuffer**: 16 × 9 rom (124 Raaco-plasser + 10 store printede skuffer 2 × 1), LED over hver rad, 12 moduler som boltes i høyden. Se [Rutenett for Raaco-skuffer](#rutenett-for-raaco-skuffer-fra-2026-12-03). |
| `eksporter.sh` | Eksporterer alle printdeler fra modellene til STL og 3MF med OpenSCAD CLI. `--rutenett` eksporterer rutenettet. |
| `sjekk_stl.py` | Sjekker STL-ene: mål mot byggevolumet, øyer, lange broer, regioner per lag og grov printtid på K2. |
| `pakk_rutenett.py` | Pakker rutenettet i printrekkefølge med oversikt og `LES-MEG.txt`. |
| `../skjoldlab-led/README.md` | Innkjøp, kobling, WLED og oppsett i Skjold Lab for LED-ene. |
| `.gitignore` | Holder STL/3MF/G-code/PNG utenfor git. Repoet skal ikke ha binærfiler. |

> **Viktig:** standardmålene er *typiske* mål og anslag fra brukerens beskrivelse.
> De er **ikke** målt. **Mål hylla, Raaco-skapet og én skuff** før du printer noe stort
> (se målekladden), og print først én skuff og den nederste modulen som prøve.

---

## Fyll hylla rundt Raaco

### Tolkning

Brukeren skrev 2026-11-09: «dette skapet var også 30 cm bredt og rundt 15 cm dypt. skapet er
ca 57 cm bredt og ca 70 cm høyt. lag 3d print sortering for plassen rundt. gjerne også noen
kasser som er litt større for større ting». Senere kom det at hylla er ca. 30 cm dyp.

**Oppdatert (prompt 78):** hylla er målt til **560 × 760 × 320 mm** (B × H × D). Raaco-skuffen er
55 B × 40 H mm (42 mm med leppen bak) og 153 mm lang med håndtak. Standardmålene i begge
modellene er oppdatert. De gamle målene var 570 × 700 × 300.

Modellen tolker det slik:

- **Raaco-skapet** (300 × 150 × 552 mm, B × D × H) står nederst i hylla, inntil én side og med fronten fremst.
- **Hylla** er 560 mm bred, 760 mm høy og 320 mm dyp, innvendig.
- **Ledig plass** finnes på fire steder:
  - **(a) Sidetårn:** ved siden av Raaco, (560 − 300) = 260 mm bredt og i full høyde.
  - **(b) Topphylle:** over Raaco, 300 mm bred og (760 − 552) = 208 mm høy.
  - **(c) Bak Raaco:** (320 − 150) = 170 mm dybde bak skapet.
  - **(d) Løse kasser** for større ting. De kan stå i hylla eller hvor som helst.
- Alt er parametrisk: `hylle_bredde`, `hylle_hoyde`, `hylle_dybde`, `raaco_bredde`, `raaco_hoyde`, `raaco_dybde`, `raaco_side` (`"venstre"`/`"hoyre"`) og `klaring` (luft mot hyllekanter og mellom seksjonene, 3 mm).

**Dybde og vekt:** rammene printes liggende på ryggen, så dybden er printhøyde. Standard er nå `dybde_maks = 165` mm. Da blir skuffene 153 mm dype (159 mm med håndtak), omtrent som Raaco-skuffene (153 mm), og det er ca. 150 mm ledig bak sidetårnet og topphylla. Vil du ha dypere skuffer, setter du `dybde_maks = 0` (= `byggehoyde − 10` = 240 mm, skuffer 228 mm). Det bruker ca. 1,5 ganger så mye filament i rammene og skuffene og tar tilsvarende lengre tid.

**Lett ramme (fra 2026-11-09):** den første utgaven hadde hele hyller, hel bakvegg og massive sidevegger, og en modul brukte 650–820 g. Nå har hver rad bare smale skinner langs dybden (L ytterst, T mellom kolonnene, midtskinner under brede skuffer), en frontlist med 45° fas foran og en tynn bakstopp. Sidene er rammer med store vinduer, ryggen er åpen med kryss, og stolpene bak er bare klosser der pinner, lasker og bolter sitter. Alt printes liggende på ryggen uten support. Fronten på alt står i flukt med Raaco-fronten (y = 0), så de små skuffene står på linje med Raaco-radene.

### Oppsett (standardmål, Raaco til venstre, sett forfra)

```
 x=0                          300 303                         557 560
 +-----------------------------------------------------------------+  z=760
 |  TOPPHYLLE (3D)  3 x 2        |  | SIDETÅRN STORE  3 x 2          |
 | +-------------+-------------+ |  | +-------------+-------------+ |  z=757
 | |   1-1       |   1-2       | |  | |   1-1       |   1-2       | |
 | +-------------+-------------+ |  | +-------------+-------------+ |
 | |   2-1  143x153x63  2-2    | |  | |   2-1  121x153x63  2-2    | |
 | +-------------+-------------+ |  | +-------------+-------------+ |
 | |   3-1       |   3-2       | |  | |   3-1       |   3-2       | |
 | +-------------+-------------+ |  | +-------------+-------------+ |  z=552
 +-------------------------------+  +-------------------------------+
 |                               |  | SIDETÅRN (3D)  12 x 4          |
 |   RAACO 150-01                |  | [1-1][1-2][1-3][1-4]  rad 1    |
 |   300 x 150 x 552             |  | [2-1][2-2][2-3][2-4]           |
 |   12 x 5 skuffer              |  |  ...   59,5 x 153 x 37         |
 |   (står foran; bak den:       |  |  ...   på linje med Raaco      |
 |    BAKKASSER 2 x 5, valgfritt)|  | [12-1]...........[12-4] rad 12 |
 +-------------------------------+--+-------------------------------+  z=0
                                         + LØSE KASSER: 3 S, 2 M, 1 L
```

Med `raaco_side = "hoyre"` speiles oppsettet. Sidetårnet står da til venstre (x = 3–257), og Raaco med topphylla til høyre.

### Mål per seksjon (standard)

| Seksjon | Rammemål (B × D × H) | Rader × kolonner | Skuff/kasse (B × D × H) | Moduler |
| --- | --- | --- | --- | --- |
| **Sidetårn, små skuffer** | 254 × 165 × 552 | 12 × 4 = 48 | 59,5 × 153 × 37 | 2 × 3 = 6 à 127 mm |
| **Sidetårn, store skuffer** (oppå) | 254 × 165 × 205 | 3 × 2 = 6 | 121,4 × 153 × 62,7 | 2 à 127 × 205 mm |
| **Topphylle** (oppå Raaco) | 297 × 165 × 205 | 3 × 2 = 6 | 142,9 × 153 × 62,7 | 2 à 148,5 × 205 mm |
| **Bakkasser** (bak Raaco, valgfritt) | 297 × 167 × 552 | 5 høyt × 2 = 10 | 147,5 × 162 × 110 | – |
| **Kasse S** | – | 3 stk | 98 × 241 × 70 | – |
| **Kasse M** | – | 2 stk | 147 × 241 × 100 | – |
| **Kasse L** | – | 1 stk | 296 × 241 × 120, printes i **2 deler** | – |

Slik regner modellen ut målene:

- **Sidetårnets bredde** er `hylle_bredde − raaco_bredde − 2 × klaring` = 254. Høyden er `raaco_hoyde`, og radene følger `rad_avstand` og `nederste_skuff_z`.
- **Store skuffer i tårnet** fyller `hylle_hoyde − klaring − raaco_hoyde` = 205 mm. Antall rader er det største antallet som gir skuffer på minst `stor_hoyde_onsket` (60 mm), her 3. Antall kolonner følger av `stor_bredde_onsket` (120 mm), her 1 per modul. Overstyr med `tarn_store_rader`/`tarn_store_kolonner`.
- **Topphylla** er `raaco_bredde − klaring` = 297 mm bred og deles i 2 moduler fordi byggeplaten er 256 mm. Den har `topp_rader = 3` (lavere og lettere skuffer enn med 2) og 1 kolonne per modul. Vil du ha 3 skuffer i bredden, setter du `topp_kolonner = 4`; det rundes opp til hele moduler. Vil du ha færre og høyere skuffer, setter du `topp_rader = 2` eller `1`.
- **Kassene** følger `kasse_s`/`kasse_m`/`kasse_l = [bredde, dybde, høyde]`, der dybde 0 betyr auto: `min(hylle_dybde − klaring, byggeplate − margin − grep)` = 241.
  - Over Raaco (297 mm) er det plass til 3 S, 2 M eller 1 L i bredden.
  - To S stablet er 136 mm høye, så de får plass under hyllekanten over Raaco hvis du heller vil ha kasser enn topphylle (`lag_topphylle = false`).
  - L er bredere enn byggeplaten, så den printes som `kasse_l_1` + `kasse_l_2` med skjøtflens og skrus sammen med 5 M3×12 og mutter.
- **Bakkasser** bruker plassen bak Raaco: `hylle_dybde − raaco_dybde − klaring − grep` = 162 mm dybde, med 2 i bredden og 5 stablet. Du når dem bare når Raaco trekkes ut, så de passer til reservedeler og ting du sjelden bruker. Slå dem av med `lag_bakkasser = false`. De blir borte av seg selv hvis hylla er for grunn.
- **Store skuffer generelt:** `del="skuff_stor"` med `skuff_stor_bredde`/`skuff_stor_hoyde`/`skuff_stor_dybde` gir en stor skuff i valgfritt mål. 0 betyr samme mål som i topphylla.

Modellen stopper med en tydelig norsk melding (`assert`) når målene ikke går opp. Det skjer for eksempel hvis Raaco er høyere enn hylla, det er for lite plass over Raaco til topphylle, en skuff eller modul ikke får plass på byggeplaten, eller en kasse er for lav til grep og etikettfelt. Konsollen viser linjer som starter med `SKJOLDLAB3D:` med rader, kolonner, mål og antall deler per seksjon, og en ferdig linje for Skjold Lab.

### Se hele hylla

```bash
openscad -o oversikt.png --imgsize=1600,1400 -D 'del="oversikt"' skjoldlab_tilleggsskap.scad
```

`del="oversikt"` viser hylla som gjennomsiktige plater, Raaco som en grå blokk og alle printede deler på plass, med bakkassene bak Raaco. De løse kassene står ved siden av hylla. Bare til visning, ikke for print.

### Skuffer og kasser

- **Store skuffer** har samme utforming som de små: håndtak nederst med 45° overside, etikettfelt øverst på fronten og spor for 1–3 skillevegger. Veggene og bunnen er 1,2 mm og fronten 1,6 mm (små skuffer: 1,2 mm vegger, 1,0 mm bunn, 1,6 mm front).
- **Løse kasser** har åpen front:
  - Fronten er lav, 40 % av høyden, og sidekantene er skrå, så du ser og når innholdet.
  - Grepsleppe på overkanten av fronten, med 45° underside.
  - Etikettfelt under grepet.
  - Stablefot: de nederste 4 mm er trukket inn og passer ned i kassen under, med 0,4 mm luft.
  - Kassene printes stående uten support.

### Antall deler, printtid og filament (anslag, 0,2 mm lag, PETG/PLA)

Dette er grove anslag regnet for hånd. **Sliceren gir fasit.**

- **Massivt anslag** er volumet × 1,27 g/cm³ (PETG). CI-en regner det ut for hver STL med `sjekk_stl.py` og feiler hvis en `*modul*`-fil er over 300 g.
- **Slicet forbruk** med 2 vegger og 15 % infill: regn med ca. **80 %** av det massive anslaget. Delene består nesten bare av 1,2–2 mm gods, som blir massivt uansett. (Den gamle modulen var 1041 g massivt og 842 g i sliceren.) Tykke deler som pinner og lasker ligger nærmere 50 %.
- **Tid** er for en Creality K2 med 0,4 mm dyse og 0,2 mm lag i PETG.

| Seksjon | Deler | Printtid | Filament, massivt → slicet (≈ 0,8) |
| --- | --- | --- | --- |
| Sidetårn, små skuffer | 48 skuffer (16 plater à 3), 6 rammemoduler, 4 lask, 2 lask4, 8 pinner | ca. 90 t (skuff ca. 1–1,5 t, modul ca. 4–6 t) | skuff ca. 36 g, modul ca. 95–125 g → ca. 2,4 kg → **ca. 1,9 kg** |
| Sidetårn, store skuffer | 6 skuffer, 2 rammemoduler, 2 lask, 1 lask4, 4 pinner | ca. 26 t (skuff 2,5–3 t, modul 4–5 t) | skuff ca. 80 g, modul ca. 95 g → ca. 0,7 kg → **ca. 0,55 kg** |
| Topphylle | 6 skuffer, 2 rammemoduler | ca. 27 t (skuff ca. 3 t, modul 4–5 t) | skuff ca. 95 g, modul ca. 100 g → ca. 0,75 kg → **ca. 0,6 kg** |
| Kasser 3 S + 2 M + 1 L | 7 printdeler (L i 2 deler) | ca. 35 t (S 4 t, M 6 t, L 11 t) | ca. 1,1 kg slicet (S 120 g, M 190 g, L 340 g) |
| Bakkasser (valgfritt) | 10 | ca. 45 t (4–5 t/stk) | ca. 1,4 kg slicet (140 g/stk) |
| **Totalt** | | **ca. 220 t** | **ca. 5,5 kg** (før: 13,8 kg) |

Med `dybde_maks = 0` (240 mm dype rammer og skuffer) blir skuffene og rammene ca. 1,5 ganger tyngre og tar tilsvarende lengre tid.

Skillevegger printes etter behov, ca. 5–15 min per stk.

**Innkjøp:**

- **M3×20 bolt med mutter og skive, 22 stk:** 12 til sidetårnet (én per rad), 6 til tårnets store skuffer og 4 til topphylla (2 per rad når radene er over 60 mm).
- **M3×10 selvgjengende skrue (PT-skrue), 24 stk:** 16 til sidetårnet og 8 til lasker mellom tårnet og de store skuffene.
- **M3×12 med mutter, 5 stk:** til kasse L.

**Rekkefølge:** begynn med de store skuffene i tårnet og topphylla. Det går raskest og gir mest plass til større ting. Ta deretter de små skuffene én etasje (4 rader) om gangen.

### Legg seksjonene inn i Skjold Lab

Hver seksjon blir et eget skap i **Skjold Lab → Skap → Legg til skap** (type **«3d»**). Nummereringen er den samme overalt: **rad 1 øverst og skuff 1 til venstre**, så «2-1» betyr rad 2, skuff 1. Tallene står også i konsollen på linjen `SKJOLDLAB3D: Skjold Lab: …`.

| Skap i Skjold Lab | Rader × kolonner | Merknad |
| --- | --- | --- |
| **Sidetårn (3D)** | 12 × 4 | Radene står på linje med Hovedskap, så rad 4 i begge skapene er samme høyde. |
| **Sidetårn store** | 3 × 2 | Øverst i tårnet. |
| **Topphylle (3D)** | 2 × 2 | Over Raaco. |
| **Kasser** | 1 × 6 | Én «skuff» per kasse. Gi dem navn som etikett per skuff, f.eks. «S1», «S2», «S3», «M1», «M2», «L», eller etter innholdet. |
| **Bak Raaco** (valgfritt) | 5 × 2 | Rad 1 er den øverste kassen i stabelen. |

Har du endret mål eller antall, bruker du tallene fra konsollen. Ta gjerne et bilde av hele hylla og legg det inn på hvert skap med hjørnene rundt den aktuelle seksjonen. Da vises uthevingen også på bildet.

---

## LED-vegg (lys over skuffen)

`skjoldlab_ledvegg.scad` lager sorte skuffer i rader, i stilen fra brukerens bilde, med en kanal over hver rad for en adresserbar LED-stripe. Når du søker etter en del i Skjold Lab, lyser LED-en over skuffen. Elektronikk, WLED og oppsett står i [`../skjoldlab-led/README.md`](../skjoldlab-led/README.md).

Modellen har to varianter (`variant`):

| Variant | Hva | Skuffer | LED-er |
| --- | --- | --- | --- |
| **`"hele_hylla"`** (standard) | Hele hylla (560 × 760 × 320) er **ett sorteringsskap med LED**, uten Raaco. | 13 rader × 11 kolonner, **103 skuffer** (143 uten store/brede) | 429 (ca. 7,2 m), av dem 60 blinde |
| `"rundt_raaco"` | Raaco står nederst inntil én side. LED-veggen fyller resten: en sidevegg i full høyde og en toppvegg over Raaco. Raaco får en egen LED-skinne over hver rad. | 65 + 15 = 80 (+ 60 i Raaco) | 456 (ca. 7,6 m) |

Alt printes i **sort PETG**. Det eneste unntaket er diffusoren, som bør være natur eller hvit PETG. Du kan også bruke bakepapir eller en opal plaststrimmel i sporet.

### Stabil utgave for Creality K2 i PETG (fra 2026-12-02)

Utgaven før ble printet på en Creality K1C i PETG og ble ikke brukbar: modulene ble skjeve etter at de var tatt av plata (de satt godt fast under printen), de holdt dårlig sammen, var ustabile, og det ble mye stringing og «spaghetti». Årsakene i geometrien, og hva som er endret:

| Problem | Årsak | Rettet med |
| --- | --- | --- |
| Skjev etter print | Bakstoppen var en massiv kile over hele bredden nederst i hver rad, og ryggkrysset var 9 mm brede lister. Massive bånd nederst krymper mer enn de tynne, åpne rammene over og drar modulen skjev. | Én kort kile (16 mm, `bakstopp_b`) midt bak hver skuff. Ryggen er lister og kryss på 7 × 2 mm, samme gods som resten (`bakvegg = 2`). Ingen hel ryggplate (`rygg_t = 0`): en massiv plate på printsiden ville krympet mer enn resten. Veggene er 1,6–2,0 mm overalt. |
| Spaghetti | LED-veggen hang 12 mm ut uten noe under, frontlista og tverrstagene i gulvet var broer på 34 mm, og vinduene i siderammene laget løse spisser. `sjekk_stl.py` fant 4 øyer og spenn på opptil 47 mm i en modul. | Taket over skuffene går i hele dybden (`tak_hel`, med ett vindu per skuff), og en skråplate i 45° bak LED-veggen står på det. Gulvet har sikksakk-stag i 45° i stedet for rette tverrstag, og en V under frontlista. Siderammene har bare vinduer under taket. Nå: 0 øyer og maks ca. 13 mm spenn. |
| Ustabil, holder ikke sammen | 1,6 mm sider, 1,2 mm lister og tak, én bolt per rad og små skruebosser. 20 moduler = mange skjøter. | Sider 2,0 mm, tak, lister og LED-vegg 1,6 mm. Taket i hver rad gjør rammen til en stiv kasse. To bolter per rad mellom moduler side om side (en bak, en foran over taket), skruebosser 9 mm og lasker 4 mm tykke, og lask også midt på brede moduler. Med K2 blir det 12 moduler (3 × 4) i stedet for 20. Toleranse 0,3 mm. Skuffveggene er 1,3 mm (3 hele perimetre). |

**Printer:** `printer = "k2"` (standard) bruker byggevolumet til en vanlig Creality K2: **260 × 260 × 260 mm** (antatt ut fra Creality sine spesifikasjoner; K2 Plus/Pro er større). `printer = "k1c"` gir 220 × 220 × 250 mm, og `printer = "egen"` bruker `byggeplate`/`byggehoyde`. Modulene blir så store som printeren tillater, med museører og 2 mm luft: K2 gir moduler på maks 4 skuffer × 4 rader (200 × 234 mm), K1C maks 4 × 3 (15 moduler).

**Skuffoppsettet er det samme:** hvor de store og brede skuffene står, bestemmes av `oppsett_kolonner`/`oppsett_rader` (3 × 3, som før), ikke av modulstørrelsen. Modulene er hele grupper fra oppsettet slått sammen. Derfor stemmer Skjold Lab-malen «Verksted-hylla» (4 og 5 etasjer) fortsatt, og en stor eller bred skuff deles aldri av en modulskjøt. Med K2 blir etasjene 3/3/3/4 rader nedenfra og kolonnene 4/3/4.

**Prøv først:** `prove_modul` er en modul på 1 skuff × 1 rad med alle detaljene. Print to og skru dem sammen side om side, sammen med én skuff, to lasker og `prove_maske`/`prove_diffusor`. Da ser du om rammen blir rett, om skuffen glir og om skjøten er stram, før du bruker 8–9 kg PETG.

**Kontroll:** `python3 sjekk_stl.py <mappe> k2` sjekker at hver del passer K2, at det ikke er øyer (steder der printen starter i lufta), at ingen broer eller utstikk er lengre enn 30 mm, og viser overhengsareal og vekt.

### Lett konstruksjon, printes uten support

Den første utgaven hadde hele hyller per rad, hel bakvegg, massive sidevegger og 240 mm dybde. En modul på 150 × 232 mm brukte 842 g og 20 t 45 min i sliceren (1041 g massivt), og sliceren varslet «floating cantilever». Årsakene var korte, flate utstikk som hang i lufta når modulen ligger på ryggen: ribbene for masken (1,5 mm), den loddrette innsiden av stoppkanten (2 mm) og LED-veggen i øverste rad (11 mm som bare hang i taket).

Nå er rammen bygd slik:

- **Skinner i stedet for hyller:** per rad to smale skinner per skuffkolonne langs hele dybden. Ytterst er det L-skinner der sideramma er styrekanten. Mellom kolonnene er det T-skinner med en 3,2 mm styrekant (2 × `vegg_t`, som en modulskjøt). Flensen er 4,5 mm bred og 1,6 mm tykk, og skuffen glir på den.
- **Tverrlist foran per rad:** frontlista (gulvet foran), taket med stoppkanten og LED-veggen danner en lukket boks over hver rad. Det er tverrlista som bærer LED-kanalen, og kanalen er sammenhengende foran.
- **Skråstag foran:** mellom kolonnene går et 2 mm stag i 45° fra T-skinna opp til bakkanten av taket. Det avstiver fronten og bærer taket i printen.
- **Tynn bakstopp:** en 1,6 mm tverrstang bak på hver rad. Skuffen stopper mot den med fronten i flukt.
- **Åpen rygg:** bare lister oppe og nede og et kryss, pluss puter rundt skruebossene til laskene.
- **Sidene er rammer:** to store vinduer per rad, med plass rundt boltehullene bak og der lister og tak sitter fast foran.
- **Dybde:** standard `dybde_maks = 165`. Skuffen blir 156 mm, eller 164 mm med grep, omtrent som Raaco (153 mm). `dybde_maks = 0` gir 240 mm som før, men da blir rammene og skuffene ca. 1,5 ganger tyngre.
- **Modulstørrelse:** `modul_kolonner_maks`/`modul_rader_maks` = 0 betyr så store som printeren tillater (K2: 4 × 4). Sett dem lavere for mindre moduler.

**Printretning:** rammene printes fortsatt **liggende på ryggen** (`modul_print`), med ryggen ned og fronten opp. Det er den beste retningen. Skinner, siderammer og skråstag står da loddrett og blir sterke langs lagene. Ryggen og enden av skinnene står på platen. Stående eller på siden ville gjort skinnene til lange broer. Alle flater som vender ned i denne retningen er laget for print uten support:

- Ribbene for masken har loddrett forside og 45° bakside.
- Stoppkanten er 45° både foran og bak (den bakre flaten hekter leppa på skuffen).
- Vinduene i siderammene har spiss foran, der taket på vinduet havner i printen. Taket heller 60° fra vannrett (`vindu_vinkel`). Med 45° hang skråkantene og spissene ble trådete i den tynne sideveggen i PETG (2026-11-23). Er et stykke for kort til hele taket, blir vinduet smalere. Med `vindu_vinkel = 45` blir modulene som før. 60° gir ca. 15 g mer per modul (massivt anslag).
- LED-veggen i øverste rad bæres av et 45° skråstag bak.
- Liggende hull er dråpeformede.
- **Stivere fra 2026-11-10:** modulene printes stående på ryggen og er 165 mm høye. Over bakstoppen bestod de nesten bare av tynne plater, så de ble skjøre høyt oppe. Nå er det to stag i hver sideramme, som deler vinduene i tre med 45° spiss. Tverrstag i gulvet binder skinnene sammen på de samme dybdene. Skinnene er 6 × 2 mm (før 4,5 × 1,6), midtskinnene 8 mm, skråstagene 3,2 × 6 mm (før 2 × 3), ryggkrysset 9 mm og kanten foran vinduene 6 mm.
- Bakstoppen er en kile med skrå bakside helt ned til ryggen, så den står på platen.
- Over doble skuffer bærer en finne takkanten midt på, så spennet ikke blir lengre enn ca. 48 mm.
- Det eneste som bygges som bro, er korte spenn: LED-veggen spenner 12,6 mm mellom taket og frontlista, og taket og frontlista spenner maks ca. 48 mm mellom skinner og skråstag.

**Slicer (Creality Print, Orca, Bambu Studio):** modulene skal printes **uten support**. Slå av «Enable support», eller la support stå på og slå på «Don't support bridges» (Ikke støtt broer). Med automatisk tre-support og broer som støttes, legger sliceren ca. 80 g support i hver modul under LED-veggene. Det trengs ikke; K2 bygger 12–50 mm broer fint. Skuffene har ingen overheng.

### Skuffavstanden er låst til LED-ene

Skuffavstanden er alltid et helt antall LED-er:

- `led_per_m = 60` gir en LED-avstand på 1000 / 60 = **16,667 mm**.
- `led_per_skuff = 3` (standard) gir en skuffavstand på **50 mm**. Med `4` blir den 66,7 mm.

Hver modul er et helt antall skuffer bred, og modulkanten er en halv styrekant (`vegg_t` = 1,6 mm). Derfor holder skuffavstanden seg også over modulskjøtene. Stripa kuttes mellom to LED-er, og da havner kuttet nøyaktig på kanten av veggen:

- **Oddetall** LED-er per skuff (3): LED nr. 0 sitter 8,333 mm fra venstre kant. Midt-LED-en står over midten av hver skuff (25, 75, 125 … mm).
- **Partall** LED-er per skuff (4): stripa starter én LED inn (`offsetMm` = 16,667 mm), og raden får én LED mindre. Det er fordi midten av skuffen ellers havner mellom to LED-er.

Det er et siktemerke over midten av hver skuff: et hakk i den fremre ribba og en strek på LED-veggen. Legg midten av en LED på streken når du limer stripa.

### Store og brede skuffer, og akrylfront (fra 2026-11-09)

- **`venstre_kolonner = 4`** gir en egen modulkolonne helt til venstre (200 mm bred) med de store skuffene. Resten av hylla (7 kolonner) er vanlige skuffer.
- **`store_skuffer = 10`** gir skuffer som er 2 brede og 2 høye (96 × 156 × 98 mm), to side om side. De står nederst i hver etasje i venstre kolonne.
- **`brede_skuffer = 10`** gir skuffer som er 2 brede og 1 høy (96 × 156 × 40 mm). Først fylles plassen over de store i venstre kolonne (6 stk). Resten (4) havner i de øverste radene til høyre.
- Under en dobbel skuff er det ingen T-skinne, bare en midtskinne. Skråstaget som bærer taket i printen, er byttet ut med en finne oppå taket. Den går helt bak til ryggen og står på printplata.
- **`akryl = true`** (standard) gir alle skuffene et vindu i fronten over grepet og et spor bak til en akrylplate på `akryl_t = 2` mm (f.eks. Clas Ohlson 34-1359, 300 × 200 × 2 mm). Platen skyves ned ovenfra, og vinduet er åpent oppover, så det trengs ingen bro i printen. Du kan legge en papiretikett bak platen eller la den være klar. `LES-MEG.md` i pakken har kutteliste (linjene `SKJOLDLAB-AKRYL`). Platene er 43 × 24 mm (1 × 1), 93 × 24 (2 × 1) og 93 × 82 (2 × 2), til sammen ca. 1 850 cm², altså 4–5 ark. `akryl = false` gir etikettfeltet som før.

Med standardverdiene blir det **103 skuffer**: 83 vanlige, 10 brede og 10 store. Modulene blir 4 × 5 = 20 (200/150/100/100 mm brede, etasjene 174/174/174/116/118 mm nedenfra).

```
 rad  kol 1–4 (venstre kolonne)   kol 5–11
  1   +-----------+-----------+   [ 2 ][1][ 2 ][ 2 ]   brede øverst til høyre
  2   |  stor     |  stor     |   [ 2 ][1][1][1][1][1]
  3   +-----------+-----------+   vanlige
  4   |  stor     |  stor     |   vanlige
  5   [ bred    ][ bred      ]    vanlige
  6   +-----------+-----------+   vanlige
  7   |  stor     |  stor     |   vanlige
  8   [ bred    ][ bred      ]    vanlige
  9   +-----------+-----------+   vanlige
 10   |  stor     |  stor     |   vanlige
 11   [ bred    ][ bred      ]    vanlige
 12   +-----------+-----------+   vanlige
 13   |  stor     |  stor     |   vanlige
```

**LED med store skuffer til venstre.** I radene 2, 4, 7, 10 og 13 har venstre kolonne ingen LED-kanal, fordi de går midt gjennom en stor skuff. Appen trenger likevel ingen endring:

- I Skjold Lab: skapet er **13 rader × 11 kolonner**, layout **«Samme retning»**, 33 LED-er per rad (auto), og WLED **Length 429**.
- Alle rader limes fra **venstre mot høyre**. Fra høyre ende av en rad går en tynn ledning (data) tilbake i kanalen til starten av neste rad. Strøm (5 V og GND) kan gå langs siden.
- I de fem radene uten kanal til venstre starter stripa ved kolonne 5. Rett før den, i kjeden, kommer **12 blinde LED-er**: en stripebit på 12 LED-er som du legger skjult langs hylleveggen på høyre side, med lysene inn mot veggen eller teipet over. Da stemmer nummereringen, og appen kan bruke vanlig oppsett.
- En stor skuff dekker to rader og to kolonner. Legg delene i **øverste venstre celle** (for eksempel 1-1 eller 1-3). LED-en over den lyser over skuffen. En bred skuff: bruk venstre celle.

Sett `venstre_kolonner = 0`, `store_skuffer = 0` og `brede_skuffer = 0` for 143 like skuffer som før.

**4 etasjer i stedet for 5:** `rader_hele = 11` gir 11 rader (4 etasjer, 640 mm høyt) med lokk på 4. etasje, 8 store og 10 brede skuffer. Det er en egen pakke på releasen: `skjoldlab3d-4-etasjer.zip`. Ikke bruk de nederste fire etasjene fra 5-etasjerspakken, for der mangler lokket øverst. Skjold Lab har forhåndsoppsettet «Skjold Lab-hylla (3D-print)» med valget 4 eller 5 etasjer, så tegningen og LED-ene stemmer.

### Oppsett, hele hylla (sett forfra, uten store skuffer)

```
 x=0 5     155      305      455     555 560
 +------------------------------------------+  z=760
 | +--------+--------+--------+------+      |  z=756
 | |  nr 17 |  nr 18 |  nr 19 | nr 20|      |  2 rader (lokk på toppen)
 | +--------+--------+--------+------+      |  z=638
 | |  nr 13 |  nr 14 |  nr 15 | nr 16|      |  2 rader
 | +--------+--------+--------+------+      |  z=522
 | |  nr 9  |  nr 10 |  nr 11 | nr 12|      |  3 rader
 | +--------+--------+--------+------+      |  z=348
 | |  nr 5  |  nr 6  |  nr 7  | nr 8 |      |  3 rader
 | +--------+--------+--------+------+      |  z=174
 | |  nr 1  |  nr 2  |  nr 3  | nr 4 |      |  3 rader
 | +--------+--------+--------+------+      |  z=0
 |  3 skuff  3 skuff  3 skuff  2 skuff      |
 +------------------------------------------+
   11 x 13 = 143 skuffer, 46 x 156 x 40 mm. Rad 1 er øverst, kolonne 1 til venstre.
   ELEKTRONIKKBOKS ved siden av eller på toppen av hylla.
```

Rekkefølgen (nr) er den samme som på linjene `SKJOLDLAB-MODUL` i konsollen: nederste rad først, fra venstre mot høyre. Det er også rekkefølgen du printer og monterer i.

### Mål (standard)

| | Hele hylla (standard) | Rundt Raaco: sidevegg | Rundt Raaco: toppvegg |
| --- | --- | --- | --- |
| **Vegg** (B × D × H) | 550 × 165 × 756, x = 5–555 | 250 × 165 × 756, x = 303–553 | 250 × 165 × 176, x = 25–275, oppå Raaco |
| **Rader × kolonner** | 13 × 11 = 143 | 13 × 5 = 65 | 3 × 5 = 15 |
| **Moduler** (B × H) | K2: 3 × 4 = 12: 200/150/200 mm brede, 3/3/3/4 rader (174/174/174/234 mm høye). K1C: 3 × 5 = 15 | 2 × 5 = 10: 150 og 100 mm brede, 3/3/3/2/2 rader | 2 × 1: 150 og 100 mm brede, 176 mm høye |
| **Skuff** | 46,0 × 156 × 40 (42 med leppe, 164 med grep) | samme | samme |

Slik regner modellen ut målene:

- **Radavstanden** er `rad_hoyde + kanal_h` = 45 + 13 = **58 mm**. Gulvnivået er 2 mm, skuffåpningen 43 mm og LED-kanalen 13 mm. `kanal_h = 0` betyr auto, altså `led_bredde + 3`, som gir 15 mm for 12 mm stripe.
- **Hele hylla:** bredden er 560 − 2 × 3 = 554 mm, som gir 11 skuffer à 50 mm (550 mm), midt i hylla. Høyden er 760 − 3 = 757 mm, som gir 13 rader: 13 × 58 + 2 = 756 mm. Overstyr med `kolonner_hele`/`rader_hele`.
- **Rundt Raaco:** sideveggen er 560 − 300 − 2 × 3 = 254 mm bred (5 skuffer). Toppveggen har 760 − 552 − 3 = 205 mm og får 3 rader (176 mm).
- **Moduler:** hele grupper fra skuffoppsettet, så store som byggeplaten tillater med museører (K2: 260 − 2 × 6 − 4 = 244 mm → maks 4 skuffer og 4 rader). Rammene printes liggende på ryggen, så dybden er printhøyde: 165 mm.
- **Skuffen** er `50 − 2 × 2,0 − 2 × 0,3` = 45,4 mm bred og `165 − 2 − 7` = 156 mm dyp. Høyden er 43 − 2 − 1 = 40 mm, og leppa bak gjør den 42 mm, akkurat som Raaco.

### Kanalen over hver rad (snitt fra siden)

```
   front                                  bak
     |  frontlist 1,2 (gulvet i raden over) ----- skinner -------
     |r|  |r|        LED  ->|█|\
     |i|M |i|        lys    |█| \  skråstag 45° (bare øverste rad
     |b|D |b|               |█|  \  i modulen: bærer LED-veggen)
     |/|  |/|               |█|   \
  ===+=+==+=+===============+=+====+=  tak 1,2 mm (14,6 mm dypt)
     \__/  stoppkant (45° foran og bak)        \ skråstag 45° ned til T-skinna
     [skuff 40 mm ........................ leppe 42 mm ]
  === skinner (L/T, 1,6 mm flens) ========== bakstopp ==
   M = maske (sort, vindu over hver skuff) + D = diffusor, i sporet (2,4 mm)
```

- **Masken** (`del="maske"`) er sort og har ett vindu per skuff, `vindu_b` = 14 mm bredt, altså omtrent én LED. Da lyser bare den skuffen.
- **Diffusoren** (`del="diffusor"`, 0,8 mm) printes i natur/hvit PETG og legges bak masken. Sporet er 2,4 mm ved roten av ribbene og har plass til begge. Masken og diffusoren er 12,2 mm høye.
- Masken og diffusoren skyves inn fra siden. Kanalen går gjennom siderammene, så stripa, masken og ledningene fortsetter til neste modul.
- Ribbene under frontlista stikker 1,5 mm ned i kanalen under. Ved en etasjeskjøt griper de ned i modulen under og låser fronten.

### Skuffen

- **Lett:** 1,2 mm vegger (3 linjer med 0,4 mm dyse), 1,0 mm bunn og 1,6 mm front. Ca. 28 cm³, altså ca. 36 g massivt og ca. 29 g slicet. Vil du ned mot 25 g, setter du `skuff_vegg = 0.8` og `skuff_bunn = 0.8`, men da blir skuffen mykere.
- **Avrundet grep** foran, som på bildet. Det er 30 mm bredt, stikker 8 mm ut og er et hult skall (1,2 mm) med 45° tak, så det printes uten support.
- **Etikettfelt** øverst på fronten, 10 mm høyt og 0,6 mm dypt.
- **Spor for skillevegger** ved 1/3, 1/2 og 2/3 (`del="skillevegg"`/`"skilleplate"`).
- **Stoppleppe bak**, som på Raaco, med 45° forside. Når du trekker ut skuffen, hekter leppa (42 mm) seg under den skrå stoppkanten (41 mm), og skuffen trekkes ned mot skinnene i stedet for å vippe ut. Vil du ta skuffen helt ut, løfter du fronten litt. Når du setter den inn, holder du bakkanten litt ned.

### LED-skinne for Raaco (bare rundt_raaco)

Raaco-skapet har ingen plass til en kanal. Skinna ligger derfor **flatt i spalten mellom radene, foran rammen**, med LED-ene ned mot skuffen under. Lyset faller på fronten og grepet til skuffen.

- **Skuffene kan trekkes ut:** skuffen under glir under skinna, fordi leppa bak er 42 mm og skinna starter på 42,5 mm. Skuffen over glir over. Rad-pitch er 552 / 12 = 46 mm, og da er spalten 46 − 42 = 4 mm. Skinna er 3,0 mm (1,0 mm plate + 2,0 mm stripe) med 0,5 mm luft over og under.
- **Mål spalten** (`raaco_spalte`) før du printer. Er den under 4 mm, stopper modellen med en melding. Da limer du stripa rett på rammen, eller du bruker en tynnere stripe (`led_tykk`).
- **Klipsene** (2 per rad) limes med VHB-tape på den synlige forkanten av Raaco-sideveggene (`raaco_sidevegg_b` = 8 mm). De går aldri inn foran skuffene.
  - Bakplata er `pitch − 0,4` = 45,6 mm høy. Klipsene kan derfor stables fra bunnen og opp, og da får radavstanden riktig mål av seg selv.
  - Skinna klikkes inn forfra. Det er 0,4 mm klikklepper oppe og nede.
  - Ytterst er det et ledningsspor (3 mm) gjennom kjevene, slik at ledningen fra én rad kan gå ned til neste.
- **Stripa** er 300 mm (18 LED-er) og limes under skinna fra Raacos venstre ytterkant. Skinna er 294 mm, så de ytterste 3 mm av stripa (loddepunktene) står fritt i klipsen. LED nr. 0 sitter 8,333 mm fra kanten. Det stemmer med standardoppsettet i Skjold Lab (`firstDrawerXmm` 30, `drawerPitchMm` 60, `offsetMm` 8,333). Skuffene er 60 mm brede og LED-ene står 16,667 mm fra hverandre, så LED-en treffer midten av skuffen med opptil ca. 8 mm avvik. Er du ikke fornøyd, overstyrer du med kalibreringen i Skjold Lab.

### Elektronikkboksen

`del="elboks"` + `del="elboks_lokk"`. Boksen er 110 × 80 × 38 mm innvendig.

- **Innhold:** et hullkort på 70 × 50 mm (4 avstandsstykker for M2/selvgjengende skrue) med ESP32-DevKit i hunnlister og 74AHCT125.
- **Venstre ende:** hull til DC-kontakt (11,5 mm, 5,5/2,1) og sikringsholder for panel (12,5 mm, 5 × 20).
- **Høyre ende:** 2 kabelhull (7 mm) til stripene, med bøyler til strips som strekkavlastning.
- **Forside:** USB-luke til ESP32 (`usb_luke`). Juster den etter hvor USB-kontakten havner.
- **Lufting:** spalter i langsidene og i lokket.
- **Lokket** skrus fast med 4 M3 × 10 selvgjengende skruer. Ørene har 4,2 mm hull for skruer.

Alle liggende hull er dråpeformede, så boksen printes stående uten support. Lokket printes med oversiden ned.


### Deler, innkjøp og forbruk (standard)

Konsollen skriver én linje per del (`SKJOLDLAB-DEL: navn=… del=… antall=… gruppe=…`) og én per modul (`SKJOLDLAB-MODUL: nr=… del=… modul_x=… modul_y=… x=… y=… b=… h=… rader=… kolonner=… seksjon=…`). Linjen `SKJOLDLAB-NETT: …` gir rader, kolonner, avstander, midten av skuff 1-1 (`x0`/`y0` i mm fra nedre venstre hjørne av hylla) og antall LED-er. `eksporter.sh` lager STL-filene ut fra disse linjene.

| Del | Hele hylla | Rundt Raaco | `del=` |
| --- | --- | --- | --- |
| Rammemoduler | 20 (4 × 5) | 10 side + 2 topp | `modul` med `modul_x`/`modul_y`, og `topp_modul` |
| Skuffer | 103: 83 vanlige (21 plater à 4; den første kan være prøveskuffen), 10 brede (5 plater à 2), 10 store (5 plater à 2). Uten store/brede: 143 | 80 | `skuff` / `skuffplate`, og `skuffplate_2x1`, `skuffplate_2x2` |
| Masker + diffusorer | 1 per LED-rad per modulkolonne (venstre kolonne har bare 8) | side 2 × 13, topp 2 × 3 | `maske` / `diffusor` med `seksjon` (`hele`/`side`/`topp`) og `modul_x` |
| Lasker bak | 8 `lask` + 12 `lask4` | 8 `lask` + 4 `lask4` | `lask` / `lask4` |
| Raaco-skinner og klips | – | 12 + 24 | `raaco_skinne` / `raaco_klipsplate` |
| Elektronikkboks | 1 + lokk | 1 + lokk | `elboks` / `elboks_lokk` |

**Innkjøp til hele hylla:**

- M3 × 10 bolt med mutter og skive: én per rad i hver sideskjøt, altså 3 × 13 = 39 stk. Rundt Raaco: 13 + 3 = 16 stk.
- M3 × 10 selvgjengende skrue til laskene: 2 per `lask` og 4 per `lask4`, altså 64 stk. Rundt Raaco: 32 stk.

**LED-er:** hele hylla har 13 × 33 = **429 LED-er**, ca. 7,2 m stripe, av dem 60 blinde bak store skuffer. Rundt Raaco: Raaco 216, toppvegg 45 og sidevegg 195, til sammen 456. Se innkjøpslisten i `../skjoldlab-led/README.md`.

**Grovt anslag for forbruk** (PETG, 0,2 mm lag, Creality K2 med 0,4 mm dyse). Massivt anslag = volum × 1,27 g/cm³, som CI regner ut per STL. Slicet med 2 vegger og 15 % infill blir det ca. **80 %** av dette, fordi delene nesten bare er 1,2–2 mm gods. **Sliceren gir fasit.**

| Del | Massivt (anslag) | Slicet (≈ 0,8) | Tid (anslag) |
| --- | --- | --- | --- |
| Modul 3 × 3 (150 × 174 × 165) | ca. 145 g | ca. 115 g | ca. 4–6 t |
| Modul 2 × 3 / 3 × 2 / 2 × 2 | ca. 80–110 g | ca. 65–90 g | ca. 3–4 t |
| Skuff (46 × 156 × 40) | ca. 37 g | ca. 30 g | ca. 1–1,5 t (skuffplate med 4: ca. 5 t) |
| Bred skuff 2 × 1 / stor 2 × 2 | ca. 55 / 93 g | ca. 44 / 75 g | ca. 2 / 3,5 t |
| Maske / diffusor | ca. 3 g / 2 g | | ca. 15 min |
| **Hele hylla** (20 moduler, 103 skuffer med 20 store og brede, masker, lasker, boks) | **ca. 7,0 kg** (moduler ca. 2,1 kg, skuffer ca. 4,6 kg) | **ca. 5,6 kg** | **ca. 250 t** |
| **Hele hylla, K2-utgaven** (12 moduler, stivere ramme, skuffvegg 1,3 mm; 4 vegger og 20–25 % gyroid ≈ 0,85) | ca. 10 kg | **ca. 8,6 kg** (moduler 3,7 kg, skuffer 4,6 kg) | **ca. 145 t** (60 g/t med 0,28 mm lag) |
| **Rundt Raaco** (12 moduler, 80 skuffer, Raaco-deler, boks) | ca. 4,5 kg | ca. 3,6 kg | ca. 160 t |

Den gamle modulen (150 × 232 × 240 mm) var 1041 g massivt og 842 g slicet. En modul er nå 6–8 ganger lettere. Det meste av filamentet går nå til skuffene. Med `dybde_maks = 0` (240 mm) blir både moduler og skuffer ca. 1,5 ganger tyngre, og 3 × 4-moduler (`modul_rader_maks = 4`) havner på ca. 190 g massivt.

Begynn med prøvedelene (gruppen `prove` i `SKJOLDLAB-DEL`): to `prove_modul`, én skuff, to lasker og maske/diffusor.

### Montering

1. **Prøv først:** print én skuff og `modul_x0_y0`. Sjekk at skuffen glir, stopper mot bakstoppen og hekter seg i stoppkanten, og at masken og diffusoren glir inn i sporet.
2. **Stripa:** lim stripa i hver rad på LED-veggen, med midten av LED-en på streken. Gjør det før modulene skrus sammen; det er lettest når modulen ligger på ryggen. Kanalen er åpen gjennom siderammene, så én stripe kan gå over alle modulene i en rad. Du kan også lodde den i skjøten.
3. **Side om side:** bolt modulene i hver etasje sammen, én M3 × 10 per rad, bak skuffene. Gjør dette før du stabler.
4. **Etasjer:** sett neste etasje oppå i nummerrekkefølgen. Ribbene under frontlista går ned i kanalen under. Skru lasker over skjøtene bak (16 mm mellom hullene, M3 × 10 selvgjengende i bossene): `lask` i ytterkantene og `lask4` der fire moduler møtes.
5. **Masker og diffusorer:** skyv dem inn fra siden i hver rad.
6. **Ledninger:** i enden av hver rad går ledningen ut gjennom kanalåpningen i sideramma og ned til neste rad, i klaringen mot hylleveggen. Stripa går i serpentine: rad 1 fra venstre mot høyre, rad 2 tilbake, og så videre.
7. **Rundt Raaco:** lim klipsene fra bunnen og opp, klikk inn skinnene og før ledningene gjennom sporene ytterst.

### Legg LED-skapet inn i Skjold Lab

**Hele hylla (standard):** ett skap.

| Skap i Skjold Lab | Rader × kolonner | LED-oppsett (start, LED-er per rad, `drawerPitchMm`, `firstDrawerXmm`, `offsetMm`) |
| --- | --- | --- |
| **Sorteringsskap (LED)** | 13 × 11 | start 0, 33 per rad, 50, 25, 8,333 |

**Rundt Raaco:**

| Skap i Skjold Lab | Rader × kolonner | LED-oppsett (start, LED-er per rad, `drawerPitchMm`, `firstDrawerXmm`, `offsetMm`) |
| --- | --- | --- |
| **Hovedskap** (Raaco) | 12 × 5 | start 0, 18 per rad, 60, 30, 8,333 (standard) |
| **LED-vegg topp** | 3 × 5 | start 216, 15 per rad, 50, 25, 8,333 |
| **LED-vegg side** | 13 × 5 | start 261, 15 per rad, 50, 25, 8,333 |

Konsollen skriver de samme tallene på linjen `SKJOLDLAB-LED: Skjold Lab: …`, og de følger parametrene dine. Fremgangsmåten står i `../skjoldlab-led/README.md`.

---

## Rutenett for Raaco-skuffer (fra 2026-12-03)

**Printere:** `printer = "felles"` (standard) gjør alle delene høyst 256 × 256 × 256 mm med brim, så de samme filene printes både på **Creality K2** (260 mm) og **Bambu Lab A1, P1S, P1P og X1C** (256 mm). A1 mini (180 mm) er for liten. `printer = "k2"` eller `"bambu"` sjekker mot bare den ene. Innstillinger for både Creality Print og Bambu Studio står i `LES-MEG.txt` i pakken.

`skjoldlab_rutenett.scad` er et skap for **kjøpte Raaco-skuffer**: hele hylla blir et rutenett
der skuffene glir rett inn, med en LED-stripe over hver rad. Skuffene tas fra to
Cocraft-sortimentskap med 60 skuffer (art. 31-2376 hos Clas Ohlson). Bare de 10 store
skuffene nederst printes. De andre modellene er uendret.

### Prinsipp

Konstruksjonen følger forholdene i et rutenett som virker i praksis (målt fra et skap brukeren
har printet, ikke kopiert): **hel, tynn bakvegg** på plata, **hel frontramme** de fremste
millimeterne og bare **korte kryss** i dybden mellom dem. Ingen gjennomgående vegger.
Kryssene er en liten hylle under hver skuff og en styring mellom skuffene. Hele modulen
printes liggende på ryggen, og nesten hvert lag har samme tverrsnitt. Det gir få regioner per
lag, ingen øyer og ingen support.

| Del | Tykkelse | Merknad |
| --- | --- | --- |
| Bakvegg | `bak_t` 1,6 mm | Med vinduer (`bak_vindu`, kant `bak_kant` 7 mm) mot vridning |
| Frontramme | ca. 17 mm dyp (minst `front_t` 6 mm) | Hele vegger, går over i kryssene med 45° gavler. LED-sporet ligger i den |
| Skillevegg mellom kolonner | `vegg_t` 3,2 mm i frontrammen, stag `stag_t` 2,0 mm i dybden | |
| Sidevegg i modul | `side_t` 1,6 mm | Halv skillevegg, så to moduler side om side gir én hel. Samme kolonneavstand over skjøten |
| Hylle (bånd) over hver rad | `band_t` 3,4 mm | Fremst: tak 1,2 mm + spor 2,2 mm til stripa |
| Gulv i modulen | `bunn_t` 3,2 mm | Senkede bolthoder |
| Hud øverst i hvert gulv | `hylle_hud` 0,8 mm | Flat flate for skinnene under Raaco-skuffene, se under |

**Rommet** er `rom_b` 57 × `rom_h` 43 mm (skuffen 55 × 40, 42 med leppa bak, pluss `luft_b`/`luft_h` 1 mm).
Leppa bak går fri under LED-sporet. Klar høyde under kantene på sporet er 43 mm, og 44,8 mm ellers.

**Flatt gulv:** Raaco-skuffene har to smale skinner (1–2 mm) under bunnen, og de er med i høyden foran (40 mm). Uten hud står skuffen bare på 6 mm brede skinner langs veggene, med et stort vindu med 45° spiss mellom dem. Der kan skinnene under skuffen falle ned og hekte seg i spissen og frontrammen når du trekker ut skuffen. Derfor har hvert gulv en hel, flat hud på 0,8 mm (`hylle_hud`, to linjer med 0,4 mm dyse). Den koster ca. 0,8 kg PETG og 25–30 timer. Står skinnene under skuffen mindre enn 5 mm fra kanten, glir de på veggskinnene, og da kan `hylle_hud = 0` brukes.
**Front (`skuff_i_flukt`):** standard (`true`, fra 15.12.2026) er at skuffronten står i flukt med fronten, og bare håndtaket stikker ut (`raaco_grep`, ca. 7 mm). LED-sporet ligger i båndet over hver rad, fremst i frontramma, kabelkanalen er bygd inn i ytterveggene, og modulene er 148,6 mm dype. Hele hylla printes i denne utgaven. Med `false` får du den første utgaven: LED-skjermen stikker 15 mm fram foran skuffene, stripa limes under den, kanalene er lister som limes på, og modulene er 163,6 mm dype. De to utgavene passer ikke sammen (bolter, dybde og front er ulike). Tabellen og avsnittene under om LED-sporet i båndet gjelder `skuff_i_flukt = true`.
Dybden er `z_d` **148,6 mm** med lukket bakvegg, og **155,6 mm** med håndtaket (krav 155–165).

### Oppsett og antall

- **16 rader × 9 kolonner = 144 rom.** Kolonneavstand 60,2 mm, radavstand 46,4 mm.
- **124 plasser for Raaco** (120 skuffer fra to skap + 4 ledige) og **10 store plasser 2 × 1** nederst (9 store printede skuffer + elskuffen i rad 16, kolonne 1):
  - rad 16, 15 og 14: kolonne 1, 4 og 7,
  - rad 13: kolonne 1.
- **Utvendig 551,8 × 755,2 × 148,6 mm** med de innebygde kabelkanalene (håndtakene stikker 7 mm ut). Den første utgaven (`skuff_i_flukt = false`) er 163,6 mm dyp.
  - Hylla har 554 × 754 innenfor `klaring` 3 mm.
  - Høyden er 755,2 av 757 mulige. Det er trangt, så **mål hylla**.
- **Kabelkanaler (`kabelkanal = true`):** uten `skuff_i_flukt` er kanalene egne lister (`kanal_list`, én per etasje på hver side, 8 i alt) som limes på utsiden av ytterveggene, så modulene som alt er printet kan brukes. Lista er lukket mot hylleveggen, bak og foran (der den dekker LED-sporene i sideveggen), og har en midtkant med gjennomganger. `kanal_list_bunn` (nederst til venstre) har et hakk bak der LED-kabelen fra elskuffen kommer inn. Med `skuff_i_flukt` er kanalen bygd inn: ytterveggen på venstre og høyre side er dobbel, med en lukket kanal på 4,2 × ca. 143 mm mellom (`kanal_b`, ytterst `kanal_vegg` 0,8 mm, to linjer med 0,4 mm dyse). All LED-kabling ligger inni skapet, og ingenting skal bores i hylla. Kanalen er lukket bak og forfra (45° underside) og åpen opp og ned, så kanalene i etasjene står i flukt og blir én kanal fra gulv til tak. LED-sporet i hver rad går gjennom sideveggen og inn i kanalen. Skapet står midt i hylla og er 551,8 mm bredt med kanalene, med ca. 4 mm luft mot hver hyllevegg.
- **Uten kanal** (`kabelkanal = false`): `kabel_side = "begge"` gir en åpen spalte på 6,1 mm på hver side, og `"venstre"`/`"hoyre"` gir hele spalten (12,2 mm) på den ene siden.
- **Elskuff (`elskuff = true`):** ESP32 og nivåskifter (hullkort 70 × 50) sitter i en egen skuff i den store plassen nederst til venstre (rad 16, kolonne 1). Fronten flukter som de andre skuffene. Bak har elskuffen et kabelhull, og LED-kabelen går ut gjennom vinduet i bakveggen og inn i hakket i `kanal_list_bunn`. Med `skuff_i_flukt` går den i stedet gjennom hakket bak i venstre side og et vindu i sideveggen, rett inn i venstre kanal. DC-kontakten (5,5/2,1) sitter bak, og strømledningen går ut gjennom vinduet i bakveggen og bak skapet. 9 store printede skuffer + elskuffen.
- **12 moduler, 3 × 4 etasjer, 4 rader hver.**
  - Bredde 180,6, 240,8 eller 120,4 mm og høyde 188,8 mm. Alle passer på K2 (260³).
  - Etasje 2 og 4 er forskjøvet én kolonne (murforband: 3+3+3 og 4+3+2). Ingen skuff deles av en skjøt.
- `del = "oversikt"` viser hele hylla. Se også `oversikt.svg` i pakken.

### Skjøter

Modulene boltes bare **i høyden**. Hver modul i etasjen over står på to moduler under (murforbandet),
så sidene trenger ingen bolter.

- Bolten er M3 × 4 linsehode (ISO 7380), senket i gulvet på modulen over.
- Mutteren er en M3-mutter presset inn i en sekskantlomme (s 5,8, 2,6 dyp) i båndet på modulen under.
- Det er to bolter per kolonne: én 12 mm fra skuffronten (26 mm med `skuff_i_flukt`, bak LED-sporet) og én 70 mm fra bakveggen.
- Det gir 18 per etasjeskjøt og **54 i alt**.

### LED

Stripa (WS2812B, 60/m, 10 mm, ca. 2 mm tykk) limes i et spor i båndet over hver rad, fremst ved fronten.

- Stripa ligger i et **spor** over hver rad, 10,4 mm bredt og 2,2 mm dypt (`led_b` + 0,4), rett over skuffronten. Taket i sporet er 1,2 mm, og stripa limes opp under det med LED-ene ned mot skuffen. Foran er leppa, bak er en kant på 1,2 mm (`spor_t`). Begge har 45° under, så de printes uten support.
- Leppa skjuler LED-ene forfra. Du ser derfor ikke sporet rett forfra, bare nedenfra.
- Sporet går gjennom sideveggene og skilleveggene, så stripa går gjennom hele raden.
- **Kobling som slange:** rad 1 går fra venstre mot høyre, rad 2 fra høyre mot venstre osv. Der en rad slutter, går et kort datahopp (5–8 cm) i kanalen ned til starten av neste rad.
  - **Venstre kanal:** 5 V og GND fra elskuffen, med en grein til venstre ende av hver rad (også radene som går baklengs, stripa har strømputer i begge ender). Data fra elskuffen opp til rad 1, og hoppene der radene snur til venstre.
  - **Høyre kanal:** bare datahoppene der radene snur til høyre.
  - Uten kanal ligger de samme ledningene i spaltene, og `kabelklemme` holder dem.
- **Legg alle stripene inntil venstre sidevegg**, også radene som går baklengs. Stripa (533 mm) er ca. 5 mm kortere enn raden (538,6 mm), og Skjold Lab regner LED-plassene fra venstre i hver rad.
- **Stripe:** 16 biter à 32 LED-er = ca. 8,5 m. Kjøp 2 ruller à 5 m (600 LED-er, 18 biter).
- **32 LED per rad, 512 i alt.** Skuffavstanden (60,2) er ikke låst til LED-avstanden (16,667). Nærmeste LED er maks 8,2 mm fra skuffmidten, og det tar kalibreringen i Skjold Lab.
- Elektronikken ligger i elskuffen (`del = "elskuff"`). Med `elskuff = false` brukes elboksen fra LED-skapet (`skjoldlab_ledvegg.scad`).

### Deler, vekt og tid (anslag)

| Del | Antall | Gram | Tid K2 (0,28 mm) |
| --- | --- | --- | --- |
| `prove_modul` (2 × 2 rom, én stor nederst) | 1 | 180 | 4,0 t |
| `prove_skjot` (2 × 1, boltes oppå) | 1 | 131 | 2,9 t |
| `modul` x 0–2, y 0–3 | 12 | 290–560, sum ca. 4,8 kg | 6,5–12 t hver, sum ca. 107 t |
| `stor_skuff_x2` (115 × 153 × 40 per skuff) | 5 | 129 | 1,8 t |
| `elboks` + `elboks_lokk` | 1 + 1 | 86 | 1,2 t |
| `kabelklemme_x6` | 3 | 3 | 0,1 t |
| **Alt** | | **ca. 5,9 kg** | **ca. 125 t** |

- Gram er massivt volum × 1,27 g/cm³ × 0,95, fordi delene nesten bare er hele vegger.
- Tida er et grovt anslag fra `sjekk_stl.py` med innstillingene i [Print på Creality K2 i PETG](#print-på-creality-k2-i-petg). Sliceren gir fasit.

### Eksport og pakke

```bash
R=skjoldlab_rutenett.scad
openscad -o prove_modul.stl -D 'del="prove_modul"' $R
openscad -o modul_x0_y0.stl -D 'del="modul"' -D modul_x=0 -D modul_y=0 $R   # x 0–2, y 0–3
openscad -o stor_skuff_x2.stl -D 'del="stor_skuff_x2"' $R
openscad -o snitt.png -D 'del="snitt"' $R                                   # snitt fra siden, bare visning

./eksporter.sh stl --rutenett                       # alt til stl/rutenett/ (+ 3MF, plan.log, oversikt.png)
python3 sjekk_stl.py stl/rutenett k2 600            # øyer, broer, regioner per lag og tid
python3 pakk_rutenett.py stl/rutenett/rutenett pakke skjoldlab3d-rutenett.zip
```

`pakk_rutenett.py` lager mappene `1-prove`, `2-moduler` (M01 … nederst først), `3-store-skuffer`,
`4-led` og `5-beslag`. Den lager også `oversikt.png`/`.svg` og `LES-MEG.txt` med innkjøp, gram, tid,
printinnstillinger og montering.

### Legg rutenettet inn i Skjold Lab

Det finnes ikke noe ferdig oppsett for rutenettet ennå. Forhåndsoppsettet «Verksted-hylla (3D-print)» er uendret. Inntil videre gjør du det for hånd:

1. Sett skapet til **16 rader × 9 kolonner**.
2. Slå sammen to og to skuffer (1 rad × 2 kolonner) til de store skuffene, med ankeret til venstre:
   - rad 16, 15 og 14: kolonne 1, 4 og 7,
   - rad 13: kolonne 1.
3. Sett opp LED med disse verdiene:
   - layout «Serpentine» (slange), start 0, 32 per rad,
   - `drawerPitchMm` 60,2, `firstDrawerXmm` 28,5, `offsetMm` 8,333,
   - WLED Length 512.
4. Rad 16, kolonne 1 (den store plassen nederst til venstre) er elskuffen. Ikke legg deler der.

### Risiko

- **Skuffmålene er ikke målt.** Det gjelder 55 × 40/42 × 153, leppa bak og håndtaket. Print prøvene først.
- **Høyden er trang.** Skapet er 755,2 mm av 757 mm.
- M3 × 4 er kort. Sjekk at bolten tar to hele gjenger i mutteren (prøve 1 + 2).
- Bakveggen kan vri seg på store moduler. Bruk brim og limstift, og la delen kjøles på plata.
- Rammen veier ca. 4,8 kg uten skuffer, og ca. 120 fylte Raaco-skuffer kommer i tillegg. Sjekk at hylla tåler det.

---

## Målekladd

Bruk skyvelære der du kan, og ellers en stållinjal eller et tommestokk. Skriv målene inn i parametrene øverst i `.scad`-filen.

| # | Hva du måler | Hvordan | Parameter | Standard |
| --- | --- | --- | --- | --- |
| 1 | **Hyllas bredde** | Innvendig, mellom sideveggene. | `hylle_bredde` | 560 |
| 2 | **Hyllas høyde** | Fra hyllegulvet til underkant av hylla over. | `hylle_hoyde` | 760 |
| 3 | **Hyllas dybde** | Fra forkant til bakvegg, innvendig. | `hylle_dybde` | 320 |
| 4 | **Raaco-skapets bredde** | Utvendig. | `raaco_bredde` | 300 |
| 5 | **Raaco-skapets høyde** | Fra underkant til overkant, utvendig. | `raaco_hoyde` | 552 |
| 6 | **Raaco-skapets dybde** | Fra front (uten håndtak) til bakvegg, utvendig. | `raaco_dybde` | 150 |
| 7 | **Plassering** | Står Raaco inntil venstre eller høyre side? | `raaco_side` | `"venstre"` |
| 8 | **Radavstand** | Fra overkant skuff i rad 1 til overkant skuff i rad 12, delt på 11. Det er mer nøyaktig enn å måle én rad. | `rad_avstand` | 44 |
| 9 | **Skuffhøyde** | Én skuff, utvendig høyde uten håndtak. | `skuff_hoyde` | 37 |
| 10 | **Høyde til nederste skuff** | Fra underkant av skapet (hyllegulvet) til underkant av skuffen i rad 12. | `nederste_skuff_z` | 14 |

```
Mål 1   hylle_bredde      = ______ mm
Mål 2   hylle_hoyde       = ______ mm
Mål 3   hylle_dybde       = ______ mm
Mål 4   raaco_bredde      = ______ mm
Mål 5   raaco_hoyde       = ______ mm
Mål 6   raaco_dybde       = ______ mm
Mål 7   raaco_side        = venstre / hoyre
Mål 8   rad_avstand       = (______ − ______) / 11 = ______ mm
Mål 9   skuff_hoyde       = ______ mm
Mål 10  nederste_skuff_z  = ______ mm
```

Hvis hylla ikke er helt rett, bruker du det minste målet. `klaring` (3 mm) trekkes fra mot hyllekantene. Modellen regner ut resten selv:

- **Antall kolonner** i sidetårnet følger av bredden og `skuff_bredde_onsket` (60 mm). Med 254 mm blir det 4. Vil du ha et annet antall, setter du `kolonner_tvunget`.
- **Skuffbredden** fyller kolonnen med `toleranse` (0,4 mm) luft på hver side.
- **Skuffdybden** er `rammedybde − bakvegg − bak_rom`, altså 165 − 2 − 10 = 153 mm. Bak skuffene er det 10 mm til stolpeklossene og boltene.
- **Sokkel og topp** blir slik at radene står på linje og tårnets små-skuff-del blir like høy som Raaco.
- **Delingen i moduler** følger `byggeplate` (256) minus `plate_margin` (10).

Den gamle måten fungerer fortsatt: `skap_bredde`, `skap_hoyde` og `skap_dybde` overstyrer tårnets bredde, høyde og dybde. 0 betyr at målet regnes ut fra hylla.

---

## Åpne og eksportere

Installer OpenSCAD (2021.01 eller nyere) fra <https://openscad.org>, eller med `brew install --cask openscad` eller `apt install openscad`.

**Med GUI:** åpne `skjoldlab_tilleggsskap.scad` og slå på *Window → Customizer*. Velg `del` og eventuelt `modul_x`/`modul_y`, og trykk F6 (render) og så F7 (eksporter STL). `del = "oversikt"` viser hele hylla, og `del = "samlet"` viser bare sidetårnets små-skuff-del. Begge er bare til visning.

**Med CLI, én del om gangen** (kjør fra denne mappen):

```bash
S=skjoldlab_tilleggsskap.scad
# Sidetårn, små skuffer (som før)
openscad -o skuff.stl        -D 'del="skuff"'        $S   # én skuff
openscad -o skuffplate.stl   -D 'del="skuffplate"'   $S   # så mange skuffer som får plass på platen (3 stk)
openscad -o skillevegg.stl   -D 'del="skillevegg"'   $S
openscad -o skilleplate.stl  -D 'del="skilleplate"'  $S   # en hel plate med skillevegger
openscad -o lask.stl         -D 'del="lask"'         $S   # lask med 2 hull (ytterkant)
openscad -o lask4.stl        -D 'del="lask4"'        $S   # lask med 4 hull (der to moduler møtes)
openscad -o pinne.stl        -D 'del="pinne"'        $S
openscad -o modul_x0_y0.stl  -D 'del="modul"' -D modul_x=0 -D modul_y=0 $S   # x 0/1, y 0/1/2
# Sidetårn, store skuffer
openscad -o tarn_stor_modul_x0.stl -D 'del="tarn_stor_modul"' -D modul_x=0 $S   # x 0/1
openscad -o skuff_tarn_stor.stl    -D 'del="skuff_tarn_stor"'      $S
openscad -o skillevegg_tarn_stor.stl -D 'del="skillevegg_tarn_stor"' $S
# Topphylle
openscad -o topp_modul_x0.stl -D 'del="topp_modul"' -D modul_x=0 $S   # x 0/1
openscad -o skuff_topp.stl    -D 'del="skuff_topp"'      $S
openscad -o skillevegg_topp.stl -D 'del="skillevegg_topp"' $S
# Stor skuff i eget mål
openscad -o skuff_stor.stl -D 'del="skuff_stor"' -D skuff_stor_bredde=100 -D skuff_stor_hoyde=80 $S
# Kasser
openscad -o kasse_s.stl   -D 'del="kasse_s"'   $S
openscad -o kasse_m.stl   -D 'del="kasse_m"'   $S
openscad -o kasse_l_1.stl -D 'del="kasse_l_1"' $S   # venstre halvdel
openscad -o kasse_l_2.stl -D 'del="kasse_l_2"' $S   # høyre halvdel
openscad -o bakkasse.stl  -D 'del="bakkasse"'  $S

# LED-skap (egen fil). Standard: hele hylla (variant="hele_hylla")
L=skjoldlab_ledvegg.scad
openscad -o modul_x0_y0.stl      -D 'del="modul"' -D modul_x=0 -D modul_y=0 $L   # hele hylla: x 0–3, y 0–4
openscad -o maske_hele_x0.stl    -D 'del="maske"' -D 'seksjon="hele"' -D modul_x=0 $L
# Rundt Raaco: legg til -D 'variant="rundt_raaco"'
openscad -o modul_x0_y0.stl      -D 'variant="rundt_raaco"' -D 'del="modul"' -D modul_x=0 -D modul_y=0 $L   # x 0/1, y 0–4
openscad -o topp_modul_x0.stl    -D 'variant="rundt_raaco"' -D 'del="topp_modul"' -D modul_x=0 $L           # x 0/1
openscad -o skuff.stl            -D 'del="skuff"'            $L
openscad -o skuffplate.stl       -D 'del="skuffplate"'       $L   # 4 skuffer
openscad -o skillevegg.stl       -D 'del="skillevegg"'       $L
openscad -o skilleplate.stl      -D 'del="skilleplate"'      $L
openscad -o diffusor_hele_x0.stl -D 'del="diffusor"' -D 'seksjon="hele"' -D modul_x=0 $L
openscad -o lask.stl             -D 'del="lask"'             $L
openscad -o lask4.stl            -D 'del="lask4"'            $L
openscad -o raaco_skinne.stl     -D 'del="raaco_skinne"'     $L   # diagonalt (bare rundt Raaco)
openscad -o raaco_klips.stl      -D 'del="raaco_klips"'      $L
openscad -o raaco_klipsplate.stl -D 'del="raaco_klipsplate"' $L   # 24 klips
openscad -o elboks.stl           -D 'del="elboks"'           $L
openscad -o elboks_lokk.stl      -D 'del="elboks_lokk"'      $L
openscad -o ledvegg.png --imgsize=1600,1400 -D 'del="oversikt"' $L   # bare visning
```

Dine egne mål kan legges på som ekstra `-D`, for eksempel `-D hylle_bredde=565 -D rad_avstand=44.2 -D 'raaco_side="hoyre"'`.

**Alt på én gang:** `./eksporter.sh stl -D hylle_bredde=565` legger alle printdelene i `stl/`. LED-skapet eksporteres til `stl/ledvegg/` med `./eksporter.sh stl --led` (bare LED-skapet) eller `--alle` (begge modellene). `--variant hele_hylla` (standard) eller `--variant rundt_raaco` velger LED-variant; hvilke moduler og deler som lages, leses fra linjene `SKJOLDLAB-MODUL` og `SKJOLDLAB-DEL`. Parametre etter flaggene gjelder modellen du eksporterer. Antall moduler leses fra modellen, og det samme gjør valget mellom hel og delt kasse L og om topphylle, store skuffer og bakkasser er med. Mappen `stl/` er ignorert av git.

Alle deler legges ut i riktig retning for print:

- **Skuffer og kasser** står på bunnen.
- **Rammemodulene** ligger på ryggen, med ryggen ned og fronten opp. Skinner, siderammer og stag står loddrett, og alle flater som vender ned er 45° eller korte broer (maks ca. 55 mm) mellom skinnene.
- **Skilleveggen, lasken og pinnen** ligger flatt.

---

## Print på Creality K2 i PETG

Gjelder LED-skapet (`skjoldlab_ledvegg.scad`, `printer = "k2"`). Ferdig pakke: `eksporter.sh <mappe> --led` og `pakk.py` (se workflowen), med `LES-MEG.txt` og mappene i printrekkefølge.

| Innstilling (Creality Print) | Verdi |
| --- | --- |
| Dyse / lag | 0,4 mm / **0,28 mm** (første lag 0,3 mm). Ca. 30 % kortere tid enn 0,2, og godt nok for et skap |
| Vegger | 3 (linjebredde 0,45, Arachne). Topp 4 lag, bunn 3 lag. Rammene er 1,6–2 mm tykke, så de blir hele vegger uansett |
| Fyll | 15 % gyroid (det er lite fyll i rammene) |
| Temperatur | Dyse 245–250 °C (første lag 245), plate 80 °C. Litt varmere dyse trengs for å smelte nok plast i høy fart |
| Kammer | Lokket på, men **ikke varmt**: kammervarme av (maks ca. 35 °C), gjerne lokket på glipp eller av. Varmt kammer gjør PETG mykt, gir mer stringing og mer krymping når delen kjøles |
| Kjøling | 30–50 %, 100 % på broer, av de første 3 lagene |
| Retraction | 0,8 mm ved 40 mm/s (direktedrift), z-hop 0,2 mm, «Wipe while retracting» på |
| Forflytning | Combing / «Avoid crossing walls»: «Not in skin» |
| Hastighet | Yttervegg 100 mm/s, indre vegger 200 mm/s, fyll 250 mm/s, forflytning 400 mm/s. Akselerasjon 5000 mm/s² (yttervegg 3000). **Maks volumetrisk hastighet 18 mm³/s** for PETG (dyse 245–250 °C), det er den som egentlig styrer farten, fordi rammene nesten bare er vegger. Minste lagtid 4 s |
| Support | **Ingen** («Enable support» av) |
| Brim | 5 mm bare på de største veggmodulene (museørene i hjørnene holder ellers). Ikke på skuffene |
| Plate | PEI med limstift (eller PETG-lim). PETG kan rive flak av PEI uten |

- **Tørk filamentet:** 65 °C i 4–6 timer, og print fra tørkeboks. Fuktig PETG er den vanligste årsaken til stringing og «spaghetti», selv med riktig geometri.
- **La delen kjøle ned på plata** (under ca. 35 °C) før du tar den av. Tar du av en varm modul, kan den vri seg mens den kjøles.
- **Tid:** modulene er nesten bare vegger, så tiden styres av hvor mye plast dysa klarer per sekund. Med disse innstillingene tar den største veggmodulen (ca. 455 g) ca. 7–8 timer i stedet for ca. 11, og de minste 3–4 timer. Blir veggene stygge eller får du stringing, senk ytterveggen til 80 mm/s og den volumetriske grensen til 15 mm³/s.
- Skuffplatene (5 skuffer per plate) gir mange forflytninger. Blir det tråder, print 2–3 skuffer per plate eller én og én.
- Sitter skuffene for trangt, sett `toleranse = 0.35` (eller 0.4) og eksporter på nytt. Slarker de, 0.25.

## Printinnstillinger

| | Skuffer, kasser og skillevegger | Rammemoduler | Lasker og pinner |
| --- | --- | --- | --- |
| Materiale | PETG (tåler mest, glatt glid) eller PLA. Transparent/natur PETG ligner originalen. | PLA eller PETG, svart eller mørk grå som hovedskapet | PETG eller PLA |
| Lagtykkelse | 0,2 mm (0,28 mm går fint for store skuffer og kasser) | 0,2–0,28 mm | 0,2 mm |
| Vegger/perimeter | 2–3 (1,2 mm vegg = 3 linjer à 0,4 mm; kasser 1,6 mm) | 2–3 (rammen er 1,2–2 mm gods og blir massiv uansett) | 4 |
| Infill | 15 % (gjelder bare bunnen) | 15–20 % gyroid | 40 % |
| Support | **Ingen.** Håndtak og grep har 45° flater. | **Ingen.** 45° fas på alt som vender ned, korte broer mellom skinnene, dråpeformede hull. | Ingen |
| Brim | Nei (gjerne 3 mm på kasse L-halvdelene) | **Ja, 5 mm.** Rammen står på smale lister og skinneender. | Nei |

- Dyse 0,4 mm. Toleransen er 0,4 mm. Sitter skuffene for trangt eller løst, endrer du `toleranse` og printer én skuff på nytt.
- PETG trekker seg litt mindre enn ABS. Rammen bør ikke printes i ABS uten kabinett, fordi så store flater kan vri seg.
- Etikettfeltet er en 0,6 mm forsenkning. Passer for P-touch-tape (12 mm) eller trykte etiketter fra Skjold Lab.

---

## Montering

1. **Prøv først:** print én skuff og `modul_x0_y0`. Sjekk at skuffen glir, at fronten flukter (bakstoppen tar imot), og at radene står på linje med Raaco.
2. **Side om side:** legg venstre og høyre modul i samme etasje inntil hverandre. Stikk en M3×20 gjennom boltehullene bak i hver rad (gjennom sideramme + kloss på begge moduler), og stram mutteren lett.
3. **Etasjer:** sett pinner i hullene på toppen av stolpeklossene og senk neste etasje ned. Tungene under kantskinnene glir ned innenfor siderammene og låser fronten.
4. **Store skuffer oppå tårnet:** øverste etasje har pinnehull på toppen. Sett i pinner, senk de to `tarn_stor_modul`-ene ned, bolt dem sammen (2 bolter per rad), og skru lasker bak over skjøten: 2-hulls lask i ytterkantene og en 4-hulls lask i midten.
5. **Lasker bak:** skru en 2-hulls lask over hver etasjeskjøt i ytterkantene og en 4-hulls lask der venstre og høyre modul møtes (M3×10 selvgjengende).
6. **Topphylla:** bolt de to `topp_modul`-ene sammen (2 bolter per rad) og sett dem oppå Raaco, med fronten i flukt. Topphylla er 165 mm dyp og stikker 15 mm bak Raaco. En filtbit eller et dobbeltsidig teip på Raaco-toppen hindrer at den sklir.
7. **Kasse L:** legg halvdelene inntil hverandre og skru sammen flensene med 5 M3×12 og mutter.
8. Sett inn skuffer og eventuelt skillevegger: 1 vegg i midtsporet gir 2 rom, og 2 vegger i 1/3- og 2/3-sporene gir 3 rom.

Merk: skuffene har ingen utfallssperre. De trekkes helt ut, så hold under når du tar dem ut. Det gjelder særlig de store skuffene.

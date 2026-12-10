# Skjold Node: 1,8″ TFT, taktile knapper og LED (Creality)

**Flat variant: 91 × 74 × 48 mm**, 14 mm høyere enn den vanlige. Det gir plass til dupont-kontakter og den stive knappeholderen. **Lokk, bunn, paneler og knappeholder må printes på nytt som et sett fra denne mappen.** Det gamle lokket på 42 mm passer ikke.

**Flat variant:** Lokket er flatt, og boksen er 48 mm høy rundt det hele. Ellers er alt likt den skrå varianten: magnetlokk, USB-panel, SD-blokk og stiv knappeholder. Generatorene er `cad/flat_*.js`.

Filament 1 er **sort PETG** og filament 2 er **grønn PLA**. Det er satt i 3MF-filene.

| Fil | Antall | Filament | Print |
|---|---|---|---|
| **1_bunn_v2_pi4 / 1_bunn_v2_pi3** | 1 (anbefalt) | PETG sort + PLA grønn tekst | Bunnen ned. Bare USB/Ethernet-veggen er et panel. 5 ribber støtter knappeholderen. Passer med lokket du har. |
| **1b_frontpanel_porter_pi4 / _pi3** | 1 | PETG sort | v17: legg utsiden ned, så tungene peker opp. |
| 1_bunn_pi4 / 1_bunn_pi3 | 1 (velg din Pi) | PETG sort + PLA grønn tekst | Bunnen ned. Teksten under er 35 % større og printes i grønt i de første 0,6 mm. Slå på prime tower. |
| 1_bunn_pi4_uten_tekst / 1_bunn_pi3_uten_tekst | 1 (i stedet for den over) | PETG sort | Helt glatt underside, én farge. |
| 2_lokk_PLA_gronn_tekst_PETG_sort | 1 | PLA grønn + PETG sort | Forsiden ned. |
| 3_volumknapp_B10K | 1 | PETG sort + PLA grønn strek | Toppen ned. Rundt hull Ø6,0 for riflet aksel. |
| 4_skjermklemme_x2 | 2 | PETG sort | Flat. Klikkes på plass, uten skruer. |
| 5_knappeholder | 1 | PETG sort | v16: klikkes på 3 tapper i lokket, uten skruer. v4: bjelken ned mot platen, **support på byggeplaten** (tree). Åpen under hver bryter for lodding. |
| 6_knapphette_x4 | 4 | PETG sort | Toppen ned, uten support. v3: festes ikke på bryteren, se under. |

**Innstillinger:**
- 0,2 mm lag, 4 vegger og 20 % infill.
- Teksturert PEI, plate 70 °C. Dyse: PETG 240 °C, PLA 215 °C.
- Prime tower på lokket.

## Innkjøp
- 1,8″ TFT ST7735S 128 × 160, SPI (8 pinner)
- 4 × taktil bryter 12 × 12 × 7,3 (hettene kan printes, se 6_knapphette)
- 4 × 5 mm LED + 4 × 330 Ω
- Potensiometer B10K (WH148, Ø16, M7-gjenge, 6 mm riflet aksel, 15 mm lang) + ADS1115
- 4 gummiføtter Ø10
- 6 × neodymmagnet Ø6 × 3 mm og sekundlim

**v13 frontpanel:** Det er nå frontveggen med USB-C, HDMI og lyd som er avtakbar (del 1b). USB/Ethernet-veggen er fast. Panelet går i spor i hjørnene, og slissene nedenfra holder portene nede. De faste krokene i frontveggen er fjernet.

**v12 klips:** Søylene i lokket er fjernet. Pi-en holdes nede av 2 faste kroker i frontveggen og 2 fjærklips bak med låsekile. Klipsarmen er 1,0 mm tykk og 7 mm lang, og kroken griper 1,1 mm inn over kanten på kortet. Kilen (5,6 × 1,1 mm) fyller spalten bak armen.

| Del | Antall | Materiale |
|---|---|---|
| 7_laasekile_x4_PETG_sort.stl | 4 (2 i bruk, 2 reserve) | PETG sort, 0,2 mm lag, uten support |

## Ramme og løs bunnplate (v18, 5. desember 2026)
Frontpanelet er borte. Fronten er nå støpt i ett med resten av veggene til en **ramme** (`1_ramme_v18_pi3/pi4`). Gulvet er en egen **bunnplate** (`1_bunnplate_v18_pi3/pi4`, med tekst). Raspberry Pi-en sitter på bunnplaten.

- Porthullene i fronten og i USB/Ethernet-veggen er åpne helt ned til underkanten. Bunnplaten har tenner som fyller utsparingene opp til kortet (z 7,9). Utenfra ser fronten derfor ut som før.
- Pi-en legges på de 2 pinnene og SD-blokken på bunnplaten. Hele plata føres rett opp i rammen nedenfra, så portene går opp i utsparingene.
- Den holdes av 4 × M2,5 × 6 senkskruer nedenfra. Skruene sitter under de 4 gummiføttene: foran på x ±23,4 (inn i tapper på frontveggen under kortet) og bak på x ±33 (inn i tapper på bakveggen). De fremre føttene er flyttet til y −25,8 og de bakre til y 37.
- Bunnplaten ligger innenfor veggene med 0,2 mm klaring. Skjøten synes bare under kassen.
- **Raspberry Pi-en skrus fast** til bunnplaten med 4 × M2,5 × 6 skruer i alle 4 hullene. De tar over for pinnene og låsekilene, som ble tatt bort. Standoffene er Ø6 × 4 mm, med Ø2,1 forhull og en liten fas på toppen. SD-blokken er senket 0,4 mm, så den ikke bøyer kortet når skruene strammes. Låsekilene og sporene for dem er fjernet.
- Lokket, knappeholderen og de andre små delene er uendret.
- Rammen printes stående, med åpningen ned. Tappene for skruene har et lite overheng (under 5 mm), og det går fint uten støtte. Bunnplaten printes med teksten ned.

**v18.1:** USB/Ethernet-veggen (+x) har fått de samme sporene for sidekrokene på lokket som veggen på motsatt side. Før traff krokene veggen.

Ikke prøvd i print.

## Frontpanel med tykk ytterhud (v17, 5. desember 2026, erstattet av v18)
Hjørnene bulte fortsatt ut når panelet ble trykt ned. Årsaken var sporet for tungen, som var skåret midt i den 2 mm tykke hjørneveggen. Da sto det bare 0,5 mm vegg igjen på hver side av sporet, og den tynne ytterhuden ble presset ut. Sporet er nå flyttet bakover, slik at det er 1,2 mm solid vegg foran det (y −31 til −29,8). Bak sporet er hjørnet fylt helt ut innvendig, så det ikke kan gi etter. Sporet er 1,2 × 1,25 mm og har innføringsfas øverst. Tungen på panelet er 1,0 × 1,2 mm og sitter på innsiden av panelet. Det gir 0,1 mm klaring på hver side. Krokene fra v16 er fjernet. Både bunnen og panelet må printes på nytt. Utsiden ser lik ut som før. Ikke prøvd i print.

## Frontpanel med kroker og knappeholder uten skruer (v16, 3. desember 2026, krokene er erstattet av v17)
**Frontpanelet** buet seg ut ved hjørnene, og skinnene var for slarkete. Nå har panelet en krok i hver ende, 11–43 mm over bunnen. Krokene står bak hjørnene i bunnen, med 0,2 mm klaring mot innsiden av rundingen. Da kan ikke endene bli presset ut. Tungene i sporene er 0,8 mm tykke (var 0,6), så det er 0,1 mm klaring til hver side. Bunnen er ikke endret, så du trenger bare å printe panelet på nytt. Skyv panelet rett ned som før, så går krokene ned bak hjørnene. Print panelet med utsiden ned.

**Knappeholderen** holdes nå av 3 klikktapper i lokket, uten skruer. Tappene sitter under de 3 søylene. De er Ø3,5 mm, har en spalte på 1,0 mm og en mothake på Ø4,1 mm. Hullene i holderen er Ø3,7 mm, og de har fas på oversiden. Trykk holderen rett opp til mothakene klikker under platen. Ta den av ved å klemme hver tapp sammen med en flat tang. Knappetrykket tas fortsatt opp av ribbene i bunnen, så tappene holder bare holderen når lokket er av. Lokket og knappeholderen må printes på nytt.

Ikke prøvd i print.

## Knappeholder med skruer (v14, erstattet av v16)
Knappeholderen klikkes ikke lenger på tapper. Den skrus fast i 3 massive søyler i lokket med **3 × M2 × 8 mm selvgjengende skruer** (AliExpress, «M2 self tapping screw pan head»). Skruene sitter inne i boksen og syns ikke utenfra.
- Platen i holderen er nå 3,5 mm tykk i stedet for 2 mm, så den bøyer seg ikke.
- Søylene har et Ø1,6 mm forhull. Skru forsiktig til hodet ligger an, uten å stramme hardt, ellers sprekker PLA-en.
- «NODE»-teksten på lokket er 15 % større, slik at den printes renere.

## Magnetlokk og sideklips (v15)
Lokket holdes av 8 klikktapper, 2 på hver side (venstre, høyre, foran og bak), **og** 3 neodymmagneter. Klipsene låser lokket, og magnetene trekker det ned, så lokket sitter fast selv om tappene slites litt. De 2 ytterste tappene for knappeholderen er fjernet, fordi de bakre magnetene sitter der.

**Innkjøp:** 6 × neodymmagnet N35, Ø6 × 3 mm, og sekundlim.

**Plassering:** Bak til venstre, bak til høyre og midt på venstre side. På TFT-varianten er det ikke plass til en magnet på høyre side, fordi skjermen og klemmen går helt ut til veggen. Lommene er Ø6,2 × 3,15 mm, og det er 0,2 mm luft mellom magnetene.

**Slik limer du dem (polariteten er viktig):**
1. Stable alle magnetene i én søyle, og sett en tusjstrek på toppen av søylen.
2. Ta magnetene av én og én fra toppen. Lim dem i bunnen med **streken opp**.
3. Lim magnetene i lokket med **streken ned**.
4. Bruk en liten dråpe sekundlim, trykk magneten helt ned, og la limet tørke i 10 minutter.

**Tappene foran og bak** er 7 mm lange med en krok på 0,45 mm. Foran klikker de inn i spor i frontpanelet (del 1b), og bak i spor i bunnen. Frontpanelet og bunnen må derfor printes på nytt sammen med lokket.

**Ta av lokket:** Lirk en plastkile inn i skjøten ved tappene på sidene, og løft.

## Montering
1. Legg TFT-en i rammen med glasset ned. Trykk skjermklemmene rett ned over tappene til de klikker. Vil du ta dem av, klem tappen sammen med en tang.
2. Legg hettene i hullene. Sett bryterne i knappeholderen, og trykk stammene inn i hettene. Trykk knappeholderen rett opp på de 3 tappene til den klikker. 
3. Skyv LED-ene opp gjennom kragene, og fest dem med en dråpe varmlim.
4. **B10K:** stikk gjengen opp gjennom Ø7,2-hullet fra undersiden. Låsepinnen på potensiometeret går inn i spalten ved siden av hullet. Sett på skiven og mutteren fra oversiden og stram. Vri akselen helt mot venstre, og trykk knotten på med streken mot kl. 7. Er akselen 20 mm eller lengre, kapp den til 15 mm over gjengen. Fest ADS1115 under lokket med dobbeltsidig tape.
5. Koble skjermen etter `OPPGAVE_KABLING_NODE.md` (SPI). Knappene, LED-ene og B10K kobles etter `Skjold Node Kabling OLED.dc.html`. Pinnene for knapper og LED er de samme.
6. Legg Pi-en på de 4 pinnene i bunnen. Pass på at kablene ikke ligger i klemme. Trykk lokket rett ned til tappene på sidene klikker. Magnetene trekker det helt ned. Pi-en holdes av klipsene i bunnen, ikke av lokket.

**Mål skjermen, bryterne og hettene før du printer.** Antatte mål står i `cad/generate_node_tft_taktil_lokk.js`.

## Tapper (skrufritt)
Hver tapp er delt i to med en spalte på 1,4 mm, og har en mothake på Ø5,2. Hullet i delen er Ø4,7 med avfasing. Tappene sitter på lokket, som er i PLA, og de bøyes bare ca. 0,3 mm. Ikke tving dem sidelengs. Brekker en tapp, kan du bruke en M2,5-skrue i hullet.


## Lodde knappene
Knappeholderen er åpen under hver bryter, så alle 4 beina er frie nedenfra. Bryteren hviler på en 2 mm kant i hver ende.
1. Trykk de 4 bryterne ned i lommene til de klikker. To fjærklips på hver lomme griper over kanten på bryteren, så den sitter fast når du snur holderen. Bryteren tas ut ved å bøye klipsene litt utover.
2. Legg en avisolert ledning (GND) i sporet langs raden, og lodd den til det ene beinet på hver bryter. Ledningen går ut i begge ender.
3. Lodd en signalledning på beinet på skrå motsatt side.
4. Prikkene ved hvert hull (1–4) viser hvilken knapp det er: 1 = RADIO, 2 = AIR/BT, 3 = ◀◀, 4 = ▶▶.
5. Klikk holderen på de 3 tappene i lokket.

## Bunn v7: slik får du Pi-en inn
Bare USB/Ethernet-veggen er avtagbar. Front- og SD-veggen er faste.
1. **Ta ut SD-kortet.** SD-veggen er fast.
2. Trekk frontpanelet (del 1b, med USB-C/HDMI/lyd) rett opp og ut av sporene i hjørnene.
3. Hold Pi-en på skrå med USB/Ethernet-enden lavest. Før USB- og Ethernet-portene inn i hullene i den faste veggen.
4. Senk resten av Pi-en ned på de 2 pinnene bak, og trykk ved festehullene til de 2 klipsene bak klikker over kanten.
5. Skyv en låsekile (del 7) ned i spalten bak hvert klips, med grepet opp.
6. Skyv frontpanelet ned i sporene. Slissene i underkanten går over USB-C, HDMI og lyd, og toppen av slissene holder portene nede, så forkanten av Pi-en ligger fast.
7. Sett SD-kortet inn gjennom hullet i SD-veggen, til det klikker.
8. Koble kablene og sett på lokket. Lokket holder frontpanelet på plass.

**SD-blokken:** Under SD-holderen står en solid blokk som går 0,25 mm høyere enn undersiden av holderen. Den presser holderen opp mot kortet så hardt det går uten å bøye kortet. Klipsene med låsekile holder Pi-en nede mot dette trykket.

**Knappeholderen (v4):** Den har en 4 mm dyp bjelke langs baksiden og 5 tverrvegger. Bjelken hviler på 5 ribber fra bunnen (0,15 mm klaring), så trykket på knappene går rett ned i bunnen. Den bøyer seg ikke, og klikktappene tar ingen last. Holderen har også fått utsparinger rundt de 2 søylene i lokket som presser på Pi-en; den gamle traff dem.

## Knapphetter v3
Hettene skal **ikke** trykkes eller klikkes fast på bryteren. De ligger løst i hullet i lokket. Kanten nederst (Ø13) hindrer dem i å gå ut gjennom hullet, og bryteren under holder dem oppe. Den firkantede lommen under hetten sentrerer den over stammen.
1. Legg lokket med forsiden ned og slipp de 4 hettene ned i hullene.
2. Klikk knappeholderen med bryterne på plass over dem. Stammene går rett inn i lommene.

**v12 knappeholder:** Holderen har fått 2 ekstra klikktapper ytterst i hver ende, bak sidetappene på lokket. De ytterste knappene (RADIO og ▶▶) gir ikke lenger etter når du trykker. Lokket og holderen må printes på nytt sammen.

## Fargekombinasjoner
| Navn | Lokk | Bunn | Tekst på lokket | Knott og hetter | Tekst under bunnen |
|---|---|---|---|---|---|
| Sort · grønn (standard) | Grønn PLA | Sort PETG | Sort | Sort | Grønn |
| Light Khaki · sort | Light Khaki | Sort | Sort | Sort | Light Khaki |
| Helsvart | Sort | Sort | Mørk grå | Sort | Mørk grå |
| Hvit · grå | Hvit | Hvit | Grå | Off-white | Grå |
| Skogsgrønn · sand | Skogsgrønn | Sort | Sand | Sand | Skogsgrønn |
| Terrakotta · krem | Terrakotta | Krem | Krem | Krem | Terrakotta |
| Marine · sølv | Marine | Marine | Sølv | Sølv | Sølv |
| Grå · oransje | Grå | Grå | Oransje | Oransje | Oransje |

Filament 1 er tekst, knott og hetter, og filament 2 er lokket. Bunnen printes i sin egen farge.

## Lokk for 1,8″ TFT på 56 × 34 mm (17. november 2026)
`2_lokk_TFT_56x34_PLA_gronn_tekst_PETG_sort.3mf` er for skjermmodulen med blått kort på 56 × 34 mm (1,8″ TFT 128 × 160, 8 pinner på kortsiden). Det vanlige lokket er for kortet på 53 × 35 mm.

- **Kortet** ligger fra x −15 til +41 mm. Det er 3 mm lenger mot volumknappen enn det gamle. Stiftraden står mot knappen, og kablene går ned derfra som før.
- **Glasset (45,8 × 34) og vinduet** er flyttet 5 mm mot knappen, slik at de står over glasset på det nye kortet.
- **Rammen** er 34,3 mm innvendig i stedet for 35,3, slik at kortet ikke glir sidelengs. Den gamle venstrekanten er fjernet.
- **Sort ramme rundt vinduet** som på OLED-lokket: 44,0 × 33,4 mm, 0,6 mm dyp, i samme farge som teksten. Kanten mot RADIO står i linje med R-en (x 36,3). Rammen er 5,6 mm bred på den siden og 2 mm på de andre, fordi skjermen ikke kan flyttes lenger mot veggen.
- **Skjermklemmene, knappene, LED-ene og teksten** er som før. Bruk de samme klemmene (`4_skjermklemme_x2`).
- **Mål før du printer:** Plasseringen av glasset på kortet er anslått fra produktbildet. Jeg har regnet med 4,6 mm fra kanten ved stiftraden til glasset. Mål dette på din skjerm. Er det mer enn 0,5 mm annerledes, må vinduet flyttes.
- Sjekk at skjermen har driveren ST7735 eller ST7735S. Da virker den med programvaren uten endringer.

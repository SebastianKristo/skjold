# Skjold Nøkkel

Et lite kabinett som gjør et **ESP32-S3-kort** om til en **FIDO2/passkey-sikkerhetsnøkkel** med fastvaren
[pico-fido](https://github.com/polhenarejos/pico-fido). Standard er kortet med **ESP32-S3-MINI-1**-modul og to USB-C
(merket «MINI-ANT-TYPEC», 25,4 × 62,74 mm, kontaktene «UART» og «USB»). Forvalget `kort = "devkitc"` gir målene for
et ESP32-S3-DevKitC-1-klonekort (WROOM-1, N16R8, YD-ESP32-S3).

Bare den innebygde USB-C-en («USB») er tilgjengelig i enden; UART-porten er dekket. Over BOOT-knappen er det en
**fjærtunge** i toppen med en gullring: trykk der for å bekrefte. Et **lysvindu** over RGB-LED-en viser når nøkkelen
ber om trykk, og RESET nås bare med en **binders** gjennom et lite hull. Kortet legges i kassa med 0,5 mm luft rundt
seg, og **bunnplata skyves inn** i svalehalespor under kortet fra antenneenden til **sidelåsene** klikker. Ingen
skruer. Øyet for nøkkelring sitter på kassa.

![Skjold Nøkkel, lys](render/01_skra_lys.png)

Bilder: [lys](render/01_skra_lys.png) · [mørk](render/02_skra_mork.png) · [USB-enden](render/03_usb_ende.png) ·
[eksplodert](render/04_eksplodert.png) · [inni](render/05_inni.png) · [undersiden](render/06_undersiden.png) ·
[snitt gjennom BOOT og RESET](render/07_snitt_boot.png) · [bunnplata halvveis ute](render/08_skyv.png) ·
[snitt gjennom sidelåsene](render/09_las.png) · [testrammen med kortet](render/10_testbit.png)

Status: **utgave 4, ikke printet ennå.** Utgave 3 ble printet: kortet traff delene som gikk ned langs sidene
(trolig: skinnene på bunnplata gikk rett under loddene på pinnehullene, og stopperne i antenneenden ga kortet bare 0,4 mm å gå
på), og bunnplata satt løst og låste ikke. I utgave 4:

- **Kortet har 0,5 mm luft på alle sider** langs hele høyden. Veggene ved kortet er glatte; svalehalesporene ligger
  under kortet. Det er ingen skinner eller stoppere langs kortkantene lenger. Kortet ligger på en **hylle i
  USB-enden** (på kassa) og på en **støtte under modulen** i antenneenden (på bunnplata), og putene i toppen holder
  det ned. Modellen har med **lodd under pinnehullene** (1 mm), og ingenting går nærmere dem enn 0,5 mm.
- **Bunnplata sitter stramt:** 0,2 mm klaring i sporene, **klemmer** som presser plata ned i sporet de siste 5 mm, og
  **to sidelåser** med rett låseflate. Knasten er forspent mot en rampe i vinduet, så plata trekkes mot låseflaten
  og ikke slarker i lengderetningen.

Modellen er sjekket med `lag_nokkel.py`: alle delene er tette, ingenting overlapper i montert stilling (kort, knapper
og USB-plugg er med), kortet ligger fast, **kortet kan senkes rett inn og skyves inn over hylla med 0,5 mm luft rundt
seg** (også i testrammen), **plata kan skyves hele veien med kortet på plass** uten å komme nærmere kortet enn 0,5 mm,
svalehalen overlapper 1,4 mm, klemmene tar de siste 5 mm, sidelåsene griper (også om knasten er trykket 0,8 mm inn)
og slipper når knastene trykkes 1,4 mm inn, armene har 2,1 % tøyning, BOOT har 0,2 mm luft til stempelet og tunga
treffer knappen selv om den står 1 mm feil, en binders når RESET også om den står 1 mm feil, USB-pluggen går helt
inn, UART er dekket, det er fri vei fra LED-en til vinduet, ingen overheng trenger støtte, og alt får plass på platene.
**Kortmålene er lest av en skisse, ikke målt på ditt kort.** Mål kortet før du printer (se under).

## Mål

| | |
|---|---|
| Kabinettet | 73,1 × 32,0 × 12,3 mm (l × b × h), 82,1 mm med øyet |
| Med stiftlister loddet på | 73,1 × 32,0 × 19,3 mm (`stift = true`) |
| Vekt | ca. 18 g PETG (kasse 11,6 g, bunnplate 6,4 g) |
| Luft rundt kortet | 0,5 mm til sideveggene og til støtta i antenneenden, 0,2 mm til USB-enden, 0,1 mm over |
| Under kortet | 2,2 mm (lodd under pinnene på 1 mm + 0,5 mm luft, og komponenter inntil 1,6 mm) |
| Plass foran modulen | modulen kan stikke opptil 6 mm ut over kortet (`modulUt` + `modulLuft`) |
| USB-hullet | 11,6 × 6,6 mm (plugg inntil 11 × 6 mm) |
| Trykkpunktet | fjærtunge 7 mm bred, stempel Ø4 mm, 11 mm fra roten, 0,2 mm luft til BOOT (knappehøyde 2,5 mm); treffer om BOOT står ±1 mm feil |
| RST-hullet | 3,4 × 3,4 mm (Ø1,4 mm ± 1 mm i x og y): en binders når RESET om den står ±1 mm feil, en finger kommer ikke inn |
| Sporene | svalehale 1,6 mm ut i veggen (45°) under kortet, 0,2 mm klaring på hver flate, 1,4 mm overlapp, innløp i antenneenden |
| Klemmene | en pute på plata og en kul i sporet på hver side, 0,1 mm overlapp, de siste 5 mm |
| Sidelåsene | knast 1,4 mm (flukt med veggen) på en 18 mm fjærarm på hver side (2,1 % tøyning), rett låseflate, 0,2 mm forspent |

Utgave 3 var 74,5 × 31,8 × 12,1 mm. Utgave 4 er litt bredere (mer luft rundt kortet) og høyere (mer plass under
kortet), og litt kortere (ingen krok).

## Deler

| Del | Antall | Merk |
|---|---|---|
| ESP32-S3-kort med MINI-1 og to USB-C (eller DevKitC-1-klone med `kort = "devkitc"`) | 1 | Helst uten stiftlister (da blir nøkkelen 7 mm tynnere) |
| USB-C-kabel | 1 | Pluggens plastkappe inntil 11 × 6 mm (endre `pluggB`/`pluggH` for større) |
| Nøkkelring | 1 | Valgfritt (`oye = false` fjerner øyet) |

## Mål kortet ditt

Kortene varierer, og et kabinett som er så tett som dette, passer ikke da. Alle kortmålene står øverst i
`skjold_nokkel.scad` under **MÅL DITT KORT**. Legg kortet med komponentene opp og USB-enden mot deg. Da er **x**
avstanden fra kortkanten ved USB-kontaktene innover mot antennen, og **y** avstanden sideveis fra midtlinja av kortet
(+ = venstre, − = høyre). Mål til **midten** av hver ting. Standardverdiene er lest av eierens målskisse.

| Parameter | Standard (`mini`) | `devkitc` | Hva du måler |
|---|---|---|---|
| `kortL`, `kortB`, `kortT` | 62,74 / 25,4 / 1,6 | 63,0 / 25,5 / 1,6 | Kretskortet: lengde (uten modulen som stikker ut), bredde, tykkelse |
| `modulUt` | **4,0** | 2,0 | Hvor langt modulen/antennen stikker ut over kortenden. **Mål dette.** Skissa viser 4–4,6 mm; kabinettet tåler opptil 1 mm mer |
| `modulL`, `modulB`, `modulH` | 20,5 / 15,4 / 2,6 | 25,5 / 18 / 3,2 | Modulen: lengde, bredde og høyde over kortet |
| `usbY`, `comY` | −6,7 / +6,8 | +6,6 / −6,6 | Midten av USB-C-kontakten merket **USB** og den merket **UART** (COM) |
| `kontUt` | 1,0 | 0,8 | Hvor langt kontaktene stikker ut over kortkanten |
| `bootX`, `bootY` | 15,2 / +5,2 | 31,0 / −7,5 | Midten av **BOOT** |
| `rstX`, `rstY` | 15,2 / −5,2 | 37,0 / −7,5 | Midten av **RESET** |
| `knappSlakk` | 1,0 | 1,0 | Hvor mye BOOT og RESET kan stå feil før stempelet eller binderset bommer. Med eksakte mål kan den settes ned (RST-hullet blir mindre) |
| `knappH` | **2,5** | 2,5 | Toppen av knappene over kortet. **Mål dette:** stempelet skal ha 0,2 mm luft |
| `rgbX`, `rgbY`, `rgbH` | 33,4 / +5,3 / 1,6 | 24,0 / −6,5 / 1,0 | Midten av **RGB**-LED-en (D6, «RGB@IO48») og høyden |
| `tungeRetning` | 0 | 90 | Retningen fjærtunga går fra BOOT (0 = innover mot antennen) |
| `pinneX0` | 8,0 | 3,8 | Midten av pinnehullet nærmest USB-enden |
| `stift` | `false` | `false` | `true` hvis kortet har stiftlister loddet på |
| `underKomp` | 1,6 | 1,6 | Det høyeste som stikker ut under kortet (komponenter), uten stiftlister |
| `loddUnder` | 1,0 | 1,0 | Hvor langt loddet (eller avklipte pinner) stikker ut under pinnehullene. 0 hvis hullene er helt flate |
| `pluggB`, `pluggH` | 11,0 / 6,0 | 11,0 / 6,0 | Plastkappa på USB-C-pluggen din |

**Stiftlister?** Kortet på skissa har ingen stiftlister, og modellen regner med at du **ikke** har loddet dem på
(`stift = false`). Har du stiftlister på kortet, sett `stift = true`: da blir kabinettet 7 mm høyere og plassen under
kortet stor nok til pinnene. Har du loddet dem på og klippet dem av, mål hvor langt restene stikker ut og sett
`loddUnder` til det (pluss litt).

Sjekk også at det ikke står høye komponenter der fjærtunga går (fra BOOT 11 mm innover mot antennen), at undersiden av
kortet er flat helt ytterst i USB-enden (der kortet ligger på hylla: midt mellom kontaktene og ved langkantene), og at
modulen stikker minst 3 mm ut (støtta under modulen er 2,5 mm lang og starter 0,5 mm fra kortenden). Kjør så
`python3 lag_nokkel.py`: den lager STL-ene på nytt og sier fra om noe kolliderer.

## Print

| Del | Plassering | Merk |
|---|---|---|
| `kasse.stl` | **toppen ned** | Ingen støtte. Gullet og lysvinduet er egne deler i de første lagene. Sporene har 45° skrå kanter |
| `gull.stl` | sammen med kassa | Filament 2 (gull). Ligger allerede riktig i 3MF-filene |
| `vindu.stl` | sammen med kassa | Filament 3 (hvit eller klar PETG). Lyslederen går gjennom toppen og ned mot LED-en |
| `bunn.stl` | flat | Endeveggen og støttene opp. 0,4 mm fas på underkantene (mot elefantfot) |
| `test_kasse.stl` | bøylene ned | Testrammen: den nederste delen av kassa (vegger, spor, klemmer, låsevinduer og hylla) med to tverrbøyler |

Ferdige plater, med delene midt på: `skjold-nokkel-k2.3mf` (Creality K2, 250 mm), `skjold-nokkel-bambu.3mf`
(Bambu Lab, 256 mm) og `skjold-nokkel-test.3mf` (testrammen og bunnplata, passer på begge). **PETG** anbefales: fjærtunga og
låsearmen skal bøye seg mange ganger, og PLA blir sprøtt. 0,2 mm lag (gjerne 0,12 mm for de første lagene, så blir
merket skarpere), 3 vegger, 20 % fyll. Mørk utgave: bytt filament 1 til mørk i sliceren. Uten flerfarge: print kassa
alene. Da blir lysvinduet et åpent hull (Ø3,4 mm), og merket blir bare et innfelt spor.

**Testrammen først** (ca. 12 g, under en time): legg kortet i rammen (se montering under) og sjekk at det går rett
inn uten å ta borti noe. Skyv bunnplata inn: den skal gå lett til de siste 5 mm, så stramme seg, og til slutt skal
sidelåsene klikke. Dra i plata (den skal sitte uten slark), trykk knastene inn og dra den ut. Bunnplata er den samme
som til hele nøkkelen. Går plata for tregt, øk `klarS` (0,2 → 0,25). Er klemmene for stramme, sett `klemH` ned (0,15 →
0,1). Klikker låsene for hardt, sett `lasPre` ned (0,2 → 0,1).

## Montering

1. **Flash fastvaren først** (se under), og sjekk at nøkkelen virker før du lukker kabinettet.
2. Legg kassa med toppen ned. Hold kortet med komponentene ned og USB-enden mot enden med hullet, ca. 2 mm fra
   USB-enden, og senk det rett ned i kassa. Skyv det så mot USB-enden, så kortkanten går inn over hylla og kontakten
   merket **USB** står i hullet (**UART** bak den tette veggen). Modulen (antennen) peker mot den åpne enden.
3. **Skyv bunnplata inn** fra den åpne enden, med endeveggen sist og støttene opp. Sporene vider seg ut i åpningen, så
   plata finner dem selv. De siste 5 mm tar klemmene, og plata går tyngre. Helt til slutt klikker knastene ut i
   vinduene på begge sider. Støtta under modulen holder kortet på plass i lengderetningen.
4. **Åpne:** trykk knastene på begge sider inn (med tommel og pekefinger, eller neglene), og dra plata ut mot
   antenneenden mens du holder dem inne. Øyet sitter på kassa, så et drag i nøkkelringen trekker ikke ut bunnen.
5. Trykk på gullringen: du skal kjenne klikket fra BOOT-knappen. Gjør du ikke det, er `knappH` for lav eller tunga
   står ikke over knappen; mål på nytt.

## Fastvaren: pico-fido

[pico-fido](https://github.com/polhenarejos/pico-fido) gjør kortet til en FIDO2/U2F-sikkerhetsnøkkel: passkeys,
WebAuthn-innlogging og tofaktor i nettlesere og operativsystemer, over **den innebygde USB-en** (som en vanlig
USB-HID-nøkkel, uten egne drivere). Prosjektet har ferdige bygg for ESP32-S3; README-en i prosjektet forklarer hvordan
du flasher et ESP32-S3-kort. Bruk USB-kontakten merket **USB** (hold BOOT inne mens du kobler til hvis kortet ikke
går i flashemodus av seg selv). Følg prosjektets egen dokumentasjon, den endres oftere enn denne fila.

- **BOOT er bekreftelsesknappen.** Når en nettside ber deg «berøre sikkerhetsnøkkelen», trykker du på gullringen.
- **Lyset:** ifølge pico-fido lyser LED-en nesten hele tiden (av 100 ms hvert sekund) når den venter på trykk. Lyser den
  ikke, sjekk LED-innstillingene i pico-fido sin dokumentasjon (kort har LED-en på ulike pinner).
- **Sett en PIN.** Da trengs både nøkkelen og PIN-en.

### Sikkerhet – les dette

ESP32-S3 er **ikke** en sikker brikke som i en YubiKey eller annen kommersiell nøkkel. Nøklene ligger i vanlig flash.
**Uten flash-kryptering og secure boot kan alle som får tak i nøkkelen lese ut de hemmelige nøklene** med en
USB-kabel. Derfor:

- **Skru på secure boot og flash-kryptering** slik pico-fido beskriver (prosjektet kaller det *Secure Boot* og
  *Secure Lock* for ESP32-S3, med hovednøkkelen i engangsprogrammerbart minne). Dette **kan ikke angres**: det brenner
  sikringer (eFuse) i brikka, og det som låses (for eksempel hvilken fastvare kortet godtar) er låst for godt.
  Gjør det på et kort du bare skal bruke som nøkkel.
- Selv da er beskyttelsen svakere enn i en sikker brikke (for eksempel mot noen som har kortet lenge og avansert
  utstyr). Bruk den til det den er god til: en billig ekstra nøkkel som er mye bedre enn bare passord.
- **Ha alltid en reservenøkkel eller gjenopprettingskoder** for hver konto. Mister du eller ødelegger du nøkkelen
  (eller låser deg ute under secure boot-oppsettet), er det den eneste veien inn igjen.

## Bygg selv

    python3 lag_nokkel.py            STL-er, kontroll og 3MF (K2, Bambu og testbiten)
    python3 lag_nokkel.py bilder     også bildene i render/

Andre mål øverst i `skjold_nokkel.scad`: `klarK` (klaring rundt kortet), `klarS` (skyveklaring per flate), `svD`
(hvor dypt sporet er), `klemH` (klemmene), `lasPre`/`lasL` (sidelåsene: forspenning og armlengde), `luft` (luft mellom stempelet og BOOT, 0,1–0,3 mm),
`overTrykk` (hvor langt forbi klikket tunga trykker), `tL`/`tT` (tungas lengde og tykkelse: lengre eller tynnere gir
lettere trykk), `vinduD` (lysvinduet), `rstHull`, `oye` og `pluggKlar`. Merket ved siden av SKJOLD er Skjold-merket fra
`branding/skjold/skjold_merke.svg`.

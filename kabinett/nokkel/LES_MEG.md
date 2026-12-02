# Skjold Nøkkel

Et lite kabinett som gjør et **ESP32-S3-kort** om til en **FIDO2/passkey-sikkerhetsnøkkel** med fastvaren
[pico-fido](https://github.com/polhenarejos/pico-fido). Standard er kortet med **ESP32-S3-MINI-1**-modul og to USB-C
(merket «MINI-ANT-TYPEC», 25,4 × 62,74 mm, kontaktene «UART» og «USB»). Forvalget `kort = "devkitc"` gir målene for
et ESP32-S3-DevKitC-1-klonekort (WROOM-1, N16R8, YD-ESP32-S3).

Bare den innebygde USB-C-en («USB») er tilgjengelig i enden; UART-porten er dekket. Over BOOT-knappen er det en
**fjærtunge** i toppen med en gullring: trykk der for å bekrefte. Et **lysvindu** over RGB-LED-en viser når nøkkelen
ber om trykk, og RESET nås bare med en **binders** gjennom et lite hull. Kortet legges i kassa, og **bunnplata skyves
inn** i svalehalespor fra antenneenden til sperra klikker. Ingen skruer. Øyet for nøkkelring sitter på kassa.

![Skjold Nøkkel, lys](render/01_skra_lys.png)

Bilder: [lys](render/01_skra_lys.png) · [mørk](render/02_skra_mork.png) · [USB-enden](render/03_usb_ende.png) ·
[eksplodert](render/04_eksplodert.png) · [inni](render/05_inni.png) · [undersiden](render/06_undersiden.png) ·
[snitt gjennom BOOT og RESET](render/07_snitt_boot.png) · [bunnplata halvveis ute](render/08_skyv.png)

Status: **første utgave passet ikke** (den var laget for DevKitC-1, og eierens kort er MINI-1-kortet). Denne utgaven er
laget etter målskissa av MINI-1-kortet, med mer klaring, og er **ikke printet ennå**. Modellen er sjekket med
`lag_nokkel.py`: alle delene er tette, ingenting overlapper i montert stilling (kort, knapper og USB-plugg er med),
kortet ligger fast, bunnplata kan skyves hele veien inn og ut uten å treffe kassa eller kortet, sperra griper og
bunnplata sitter i sporene, BOOT har 0,2 mm luft til stempelet og tunga kan trykke knappen 0,3 mm forbi klikket uten
å treffe noe annet, USB-pluggen går helt inn, UART er dekket, det er fri vei fra LED-en til vinduet og fra RST-hullet
til knappen, ingen overheng trenger støtte, og alt får plass på platene.
**Kortmålene er lest av en skisse, ikke målt på ditt kort.** Mål kortet før du printer (se under).

## Mål

| | |
|---|---|
| Kabinettet | 72,1 × 29,4 × 11,3 mm (l × b × h), 80,1 mm med øyet |
| Med stiftlister loddet på | 72,1 × 29,4 × 18,3 mm (`stift = true`) |
| Vekt | ca. 15 g PETG (kasse 9,6 g, bunnplate 4,9 g) |
| Klaring rundt kortet | 0,4 mm til sideveggene og stopperne i antenneenden, 0,2 mm til USB-enden, 0,1 mm over |
| Plass foran modulen | modulen kan stikke opptil 5 mm ut over kortet (`modulUt` + `modulLuft`) |
| USB-hullet | 11,6 × 6,6 mm (plugg inntil 11 × 6 mm) |
| Trykkpunktet | fjærtunge 5,6 mm bred, 11 mm fra roten til stempelet, 0,2 mm luft til BOOT (knappehøyde 2,5 mm) |
| RST-hullet | Ø1,4 mm (en binders er ca. 1 mm) |
| Skyveklaring | 0,2 mm mellom bunnplata og sporene; sperretunga bøyes 0,5 mm (1,0 % tøyning) |

Første utgave var 69,3 × 29,1 × 10,9 mm. Lengden, bredden og høyden er større nå (lengre modul, mer klaring, høyere
knapper og endeveggen på bunnplata).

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
| `knappH` | **2,5** | 2,5 | Toppen av knappene over kortet. **Mål dette:** stempelet skal ha 0,2 mm luft |
| `rgbX`, `rgbY`, `rgbH` | 33,4 / +5,3 / 1,6 | 24,0 / −6,5 / 1,0 | Midten av **RGB**-LED-en (D6, «RGB@IO48») og høyden |
| `tungeRetning` | 0 | 90 | Retningen fjærtunga går fra BOOT (0 = innover mot antennen) |
| `pinneX0` | 8,0 | 3,8 | Midten av pinnehullet nærmest USB-enden |
| `stift` | `false` | `false` | `true` hvis kortet har stiftlister loddet på |
| `underKomp` | 1,6 | 1,6 | Det høyeste som stikker ut under kortet (lodding), uten stiftlister |
| `pluggB`, `pluggH` | 11,0 / 6,0 | 11,0 / 6,0 | Plastkappa på USB-C-pluggen din |

Sjekk også at det ikke står høye komponenter der fjærtunga går (fra BOOT 11 mm innover mot antennen), og at
undersiden av kortet er flat der skinnene går (langs langkantene) og under BOOT og RESET (to små støtter). Kjør så
`python3 lag_nokkel.py`: den lager STL-ene på nytt og sier fra om noe kolliderer.

## Print

| Del | Plassering | Merk |
|---|---|---|
| `kasse.stl` | **toppen ned** | Ingen støtte. Gullet og lysvinduet er egne deler i de første lagene. Sporene for bunnplata har 45° skrå kanter |
| `gull.stl` | sammen med kassa | Filament 2 (gull). Ligger allerede riktig i 3MF-filene |
| `vindu.stl` | sammen med kassa | Filament 3 (hvit eller klar PETG). Lyslederen går gjennom toppen og ned mot LED-en |
| `bunn.stl` | flat | Endeveggen, skinnene og støttene opp. Grepet (sporene) under |

Ferdige plater, med delene midt på: `skjold-nokkel-k2.3mf` (Creality K2, 250 mm) og `skjold-nokkel-bambu.3mf`
(Bambu Lab, 256 mm). **PETG** anbefales: fjærtunga og sperra skal bøye seg mange ganger, og PLA blir sprøtt.
0,2 mm lag (gjerne 0,12 mm for de første lagene, så blir merket skarpere), 3 vegger, 20 % fyll. Mørk utgave: bytt
filament 1 til mørk i sliceren. Uten flerfarge: print kassa alene. Da blir lysvinduet et åpent hull (Ø3,4 mm), og
merket blir bare et innfelt spor.
Går bunnplata for tregt eller for lett, endre `klarS` (0,15–0,25 mm). Klikker sperra for hardt, gjør `kn` mindre.

## Montering

1. **Flash fastvaren først** (se under), og sjekk at nøkkelen virker før du lukker kabinettet.
2. Legg kassa med toppen ned. Legg kortet oppi med komponentene ned og USB-enden mot enden med hullet: kontakten
   merket **USB** skal stå i hullet, **UART** bak den tette veggen. Modulen (antennen) peker mot den åpne enden.
3. **Skyv bunnplata inn** fra den åpne enden, med endeveggen sist og skinnene opp mot kortet. Den glir i sporene
   langs begge sidene, under øyet. De siste millimeterne kjenner du at sperra går inn, og så klikker den. Skinnene
   holder kortet opp mot kanten i kassa, og stopperne og endeveggen holder det på plass i lengderetningen.
4. **Åpne:** sett tommelen på de riflede sporene under bunnplata ved øyet og skyv bunnplata mot antenneenden. Sperra
   gir etter med et lite rykk, og så glir bunnplata ut. Øyet sitter på kassa, så et drag i nøkkelringen trekker ikke
   ut bunnen.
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

    python3 lag_nokkel.py            STL-er, kontroll og 3MF (K2 og Bambu)
    python3 lag_nokkel.py bilder     også bildene i render/

Andre mål øverst i `skjold_nokkel.scad`: `klarK` (klaring rundt kortet), `klarS` (skyveklaring), `kn`/`sperreL`
(sperra: hvor langt knasten stikker ut og hvor lang tunga er), `luft` (luft mellom stempelet og BOOT, 0,1–0,3 mm),
`overTrykk` (hvor langt forbi klikket tunga trykker), `tL`/`tT` (tungas lengde og tykkelse: lengre eller tynnere gir
lettere trykk), `vinduD` (lysvinduet), `rstHull`, `oye` og `pluggKlar`. Merket ved siden av SKJOLD er Skjold-merket fra
`branding/skjold/skjold_merke.svg`.

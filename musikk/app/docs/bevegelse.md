# Bevegelse i Skjold Musikk-appen

Diskré, rask og fysisk. Verdiene ligger i `src/motion.ts` og brukes overalt. Appen bruker `Animated` fra
React Native med native driver og `PanResponder` (Reanimated og gesture-handler er ikke avhengigheter i appen).

## Verdier

| Navn | Verdi | Brukes til |
|---|---|---|
| `DUR.kort` | 120 ms | Trykk, små toninger, «Reduser bevegelse» |
| `DUR.toning` | 150 ms | Innhold som kommer (omslag) |
| `DUR.middels` | 220 ms | Menykort, faner, toast, rader som toner inn |
| `DUR.lang` | 340 ms | Ark og sider |
| `ut(ms)` | 70 % av inn | Alt som går ut |
| `KURVE.inn` | `cubic-bezier(.2,.8,.2,1)` | Det som kommer inn |
| `KURVE.ut` | `cubic-bezier(.4,0,1,1)` | Det som går ut |
| `FJAER.slipp` | stivhet 380, demping 36 | Det som følger fingeren og slippes (spilleren, sveip, køen) |
| `FJAER.ark` | stivhet 340, demping 34 | Ark og kort inn, fanepillen, omslaget ved pause |
| `FJAER.trykk` | stivhet 420, demping 30 | Tilbake etter trykk |
| `TRYKK` | 0,97 / 0,985 (store rader og kort) | Krymping mens fingeren ligger på |

Farten fra fingeren tas med i fjærene (`fart(vy)`), og `gummi()` gir motstand i endene.

## Hvor

- **Trykk** (`Trykk.tsx`): krymper med en gang (72 ms), fjærer tilbake uten sprett. Knapper som hadde et eget
  «hopp» (spill/pause) bruker nå det samme.
- **Spilleren** (`app/player.tsx`): på iPhone vokser den ut av minispilleren og krymper ned i den; dra ned følger
  fingeren, lukker ved 140 pt eller et kast, og fjærer ellers tilbake med farten. På Android og web følger den nå
  også fingeren (før sto den stille til du slapp) og glir videre ned når du slipper. Omslaget krymper mykt ved pause.
- **Trykk på omslaget** (`src/components/GlassRipple.tsx`): det store omslaget i spilleren (iPhone, Android, iPad og
  web/Mac) spiller av eller pauser. En glass-ripple brer seg ut fra der du trykket: en ring av hvitt glass
  (fyll 10 % hvitt, kant 55 % hvitt, 2 pt) og en gyllen kjerne (Skjold-gull `#FFC247` på 16 %, kant 35 %) som henger
  litt etter. Bølgen tar 620 ms (kjernen 80 %) med kurven `bezier(.25,.55,.3,1)`, og når alltid hjørnet lengst unna.
  Midt på omslaget, uansett hvor du trykker, toner en glassbrikke (64 pt, mørkt glass 38 %, lys kant) med spill- eller pauseikonet inn
  (`DUR.toning`), står 260 ms og toner ut (`DUR.middels`). Ikonet viser det som skjer: pause når musikken stoppes.
  Tastatur og skjermleser gir bølge fra midten. I stående Android-visning gjenkjenner Gesture Handler
  et sveip ned fra toppen før rullefeltet tar over. Spilleren følger fingeren. Et kort drag fjærer tilbake.
  Når du har rullet ned til sangtekst eller kø, ruller du først opp igjen. Neste sveip ned lukker spilleren.
  Kinomodus (telefon på tvers) beholder trykk = «bare omslaget».
- **Køen** (`src/components/Ko.tsx`): dra i håndtaket for å sortere (middels dunk ved start, valg-dunk for hver
  ny plass, naboene glir unna med fjær), sveip mot venstre for å fjerne (advarsels-dunk, raden glir ut og naboene
  lukker hullet). Bare når telefonen selv spiller; en Lyrion-enhet har sin egen kø.
- **Sveip på sanger** (`Sveip` i `Bevegelse.tsx`, brukt i `TrackRow`): mot høyre = spill neste, mot venstre =
  legg i kø. 1:1 til terskelen (84 pt), så motstand; lett dunk ved terskelen, suksess når det gjøres. Ikke på web.
- **Lister og rutenett**: de første 8 radene (og 5 radene i album-/artistrutenettet) toner inn og glir 8 pt opp med
  25 ms mellomrom når lista kommer. Ikke ved rulling eller senere tegninger.
- **Lasting**: skjeletter med myk felles puls for sanglister og rutenett (vises etter 120 ms). Den vanlige
  spinneren vises først etter 200 ms og toner inn.
- **Menyer** (`Menu.tsx`): arket kommer med `FJAER.ark` (før: sprett), går ut på 70 % av `DUR.lang` med ut-kurven,
  og dras ned med motstand opp og fart ved slipp. Glasskortet på iPhone vokser fra 0,96 ved trykkpunktet (før: 0,4).
- **Faner** (Android): pillen vokser uten sprett, og fanebytte gir valg-dunk.
- **Toast**: toner inn og glir 10 pt opp, toner ut igjen.

## Haptikk (`src/haptics.ts`)

`select` ved faner, valg og hver ny plass i køen; `thud` ved start av dra og langt trykk; `success` ved lagret/lagt
til; `warning` ved fjern. Aldri for hvert piksel.

## «Reduser bevegelse»

`useReduceMotion()` / `reduceMotion()` leser innstillingen (iOS, Android og `prefers-reduced-motion` på web). Da
krymper ingenting ved trykk, omslaget får bare et svakt glasslag og ikonet (ingen bølge), spilleren og menyene toner i stedet for å vokse eller gli, og radene toner uten å flytte seg.

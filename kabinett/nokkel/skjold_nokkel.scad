// Skjold Nøkkel – lite kabinett for et ESP32-S3-kort som FIDO2/passkey-sikkerhetsnøkkel med pico-fido.
// Standard er kortet med ESP32-S3-MINI-1-modul og to USB-C («MINI-ANT-TYPEC», 25,4 × 62,74 mm). Forvalget
// kort = "devkitc" gir målene for et ESP32-S3-DevKitC-1-klonekort (WROOM-1, N16R8, YD-ESP32-S3 o.l.).
// Bare den innebygde USB-C-en («USB») er tilgjengelig; UART/COM-porten er dekket.
// Brukerbekreftelse med en fjærtunge i toppen over BOOT, lysvindu over RGB-LED-en, RST bak et lite hull (binders).
// Ingen skruer: kortet legges i kassa, og bunnplata skyves inn i svalehalespor fra antenneenden til sperra klikker.
// Lisens: CC BY-NC-SA 4.0 (se LISENS-MASKINVARE.md).
//
// Koordinater (montert): legg kortet med komponentene opp og USB-enden mot deg. x går fra kortkanten ved
// USB-kontaktene (x = 0) innover mot antenneenden, y sideveis fra midtlinja av kortet (+y = venstre, −y = høyre),
// z opp fra undersiden av kabinettet (0).
//
// Deler:
//   kasse – topp, sider og USB-enden i ett, med et smalt bånd over åpningen i antenneenden og øyet for nøkkelring.
//           Fjærtunga med stempelet over BOOT, lysvinduet, RST-hullet, putene og kanten som holder kortet ned,
//           stopperne for kortenden og sporene for bunnplata. Printes med toppen ned (glatt topp med innfelt gull).
//   bunn  – bunnplata med endeveggen i antenneenden, skinnene under kortkantene, støtter under BOOT og RST, sperra
//           (en fjærende tunge med en knast på hver side) og grepet. Skyves inn fra antenneenden. Printes flat.
//   gull  – gullisten, Skjold-merket, SKJOLD og ringen rundt trykkpunktet (filament 2, samme utskrift som kassa).
//   vindu – lysvinduet/lyslederen over RGB-LED-en (hvit eller klar filament 3, samme utskrift som kassa).
//
// Bruk: openscad -D 'part="kasse"' -o kasse.stl skjold_nokkel.scad
// part: kasse | bunn | gull | vindu | samlet | eksplodert | skyv | inni | snitt | a_<del> (montert stilling, for sjekken)
use <../fonter/Inter-Bold.otf>

part = "samlet";
farge = "lys";        // lys | mork (bare for bildene)
oye = true;           // øye for nøkkelring i antenneenden (sitter på kassa)
skyvUt = 0;           // for sjekken: bunnplata trukket så langt ut (mm, mot antenneenden)
$fn = 48;

// =====================================================================================================
// MÅL DITT KORT – kortene varierer. Mål med skyvelære og rett tallene her før du printer (se LES_MEG.md).
// kort = "mini": ESP32-S3-MINI-1 med to USB-C (UART + USB), BOOT og RESET side om side, RGB@IO48 (standard)
// kort = "devkitc": ESP32-S3-DevKitC-1-klone med WROOM-1 (kortet det første kabinettet ble laget for)
// =====================================================================================================
kort = "mini";
M = kort != "devkitc";
kortL = M ? 62.74 : 63.0;   // kretskortets lengde, uten modulen som stikker ut i antenneenden
kortB = M ? 25.4 : 25.5;    // kretskortets bredde
kortT = 1.6;                // kretskortets tykkelse
modulUt = M ? 4.0 : 2.0;    // så langt modulen (antennen) stikker ut over kortenden. MÅL DETTE (MINI: ca. 4–5 mm)
modulL = M ? 20.5 : 25.5;   // modulens lengde (langs kortet); MINI-1: 15,4 × 20,5 × 2,4 mm, WROOM-1: 18 × 25,5 × 3,1 mm
modulB = M ? 15.4 : 18.0;   // modulens bredde
modulH = M ? 2.6 : 3.2;     // modulens høyde over kortet (blikklokket)
antL = M ? 5.0 : 6.5;       // antennedelen ytterst på modulen (uten blikklokk)
// USB-C-kontaktene i USB-enden (x = 0). y = midten av kontakten, målt fra midtlinja av kortet (+ = venstre).
usbY = M ? -6.7 : 6.6;      // «USB» – ESP32-S3 sin innebygde USB, den som brukes til FIDO (får hull)
comY = M ? 6.8 : -6.6;      // «UART»/«COM» – USB-seriebrikka (dekkes)
usbKB = 8.94;               // kontaktens bredde (USB-C: 8,94 mm)
usbKH = 3.2;                // kontaktens høyde over kortet
usbKL = 7.35;               // kontaktens lengde inn på kortet
kontUt = M ? 1.0 : 0.8;     // så langt kontaktene stikker ut over kortkanten
// knappene og lyset (midten av dem: x fra USB-kanten av kortet, y fra midtlinja, + = venstre, − = høyre)
bootX = M ? 15.2 : 31.0;  bootY = M ? 5.2 : -7.5;    // BOOT (GPIO0) – trykkes av fjærtunga
rstX = M ? 15.2 : 37.0;   rstY = M ? -5.2 : -7.5;    // RESET/RST – nås med en binders gjennom et hull
knappH = 2.5;               // knappenes topp over kortet (med stempelet sitt). MÅL DETTE
knappB = 3.4;               // knappehusets side
rgbX = M ? 33.4 : 24.0;   rgbY = M ? 5.3 : -6.5;     // RGB-LED-en (WS2812, GPIO48, merket «RGB»/«RGB@IO48»)
rgbH = M ? 1.6 : 1.0;       // LED-ens høyde over kortet
rgbB = M ? 3.5 : 2.2;       // LED-ens side
// fjærtunga: retning fra BOOT mot roten (grader: 0 = innover mot antenneenden, 90 = mot venstre, −90 = mot høyre).
// Velg en retning der tunga ikke går over RST-hullet, lysvinduet eller USB-putene.
tungeRetning = M ? 0 : 90;
// stiftlister og det som stikker ut under kortet
stift = false;              // true hvis det er loddet stiftlister på kortet (kabinettet blir ca. 7 mm høyere)
stiftUnder = 8.6;           // stiftlistene: plast + pinner under kortet
stiftOver = 3.0;            // pinneendene over kortet
underKomp = 1.6;            // uten stiftlister: lodding og komponenter under kortet
pinneX0 = M ? 8.0 : 3.8;    // midten av pinnehullet nærmest USB-enden; radene er 22 × 2,54 mm
pinneA = 22.86;             // avstanden mellom pinneradene (1,27 mm fra langkantene)
// USB-pluggen på kabelen din (plastkappa rundt metallet)
pluggB = 11.0; pluggH = 6.0;   // hullet blir 0,3 mm større på hver side
pluggKlar = 0.3;

// ---------- kabinettet ----------
klarK = 0.4;          // klaring kort ↔ sidevegger og kort ↔ stopperne i antenneenden
klarU = 0.2;          // klaring USB-kontaktene ↔ USB-enden
t = 1.6;              // sidevegger
tEnde = 1.6;          // endeveggene
tb = 1.6;             // bunnplata
lokkT = 1.6;          // toppen
R = 1.5;              // fas på de stående hjørnene (fas, ikke runding: toppen ligger på plata)
fas = 0.8;            // fas på ytterkantene oppe og nede
klarS = 0.2;          // skyveklaring bunnplate ↔ kasse (PETG/PLA på FDM: 0,15–0,25)
svD = 0.8;            // svalehalen: hvor langt sporet går inn i veggen (45°)
svZ = 0.4;            // svalehalen: rett del nederst
kantT = 0.7;          // kanten over kortet langs langsidene (holder kortet nede)
modulLuft = 1.0;      // ekstra plass foran modulen: modulUt kan være opptil 1 mm mer enn satt uten at noe kolliderer

ug = stift ? stiftUnder + 0.4 : underKomp + 0.4;   // rommet under kortet
kz0 = tb + ug; kz1 = kz0 + kortT;                   // kortets under- og overside
toppKomp = max(modulH, usbKH, knappH, stift ? stiftOver : 0);
usbZ = kz1 + usbKH/2;                               // midt i USB-kontakten
hullB = pluggB + 2*pluggKlar; hullH = pluggH + 2*pluggKlar;
H = max(kz1 + toppKomp + 0.5 + lokkT, usbZ + hullH/2 + 1.2);   // høyden
zL = H - lokkT;                                     // undersiden av toppen
modX1 = kortL + modulUt; modX0 = modX1 - modulL;    // modulen (x)
kanX0 = modX0 + 0.5; kanX1 = modX1 - antL;          // blikklokket (resten er antennen)
xi0 = -kontUt - klarU; xi1 = modX1 + modulLuft;     // innsiden av USB-enden og av endeveggen på bunnplata
xo0 = xi0 - tEnde; xo1 = xi1 + tEnde;
yi = kortB/2 + klarK; yo = yi + t; yA = yi - svD;   // innsiden av veggene; yA: kanten av sporet nederst
yiT = kortB/2 - kantT;                              // kanten over kortet
Lx = xo1 - xo0; W = 2*yo; cx = (xo0 + xo1)/2;
stoppX0 = kortL + klarK; stoppY = modulB/2 + 0.6;   // stopperne for kortenden (på hver side av modulen)
// øyet for nøkkelring (på kassa, over åpningen for bunnplata)
oyeL = 8; oyeB = 10; oyeT = 2.6; oyeHull = 4.2;
zE = min(H - oyeT, zL - 0.8);                       // toppen av åpningen i antenneenden

// fjærtunga over BOOT: roten i retning tungeRetning, trykkpunktet (og stempelet) over BOOT
tB = 5.6;             // tungas bredde
tS = 0.6;             // spalten rundt tunga
tT = 1.0;             // tungas tykkelse (tynnere enn toppen, så den bøyer seg i roten)
tL = 11.0;            // fra roten til trykkpunktet
tSpiss = 2.4;         // tunga fortsetter så langt forbi trykkpunktet
stempelD = 2.4;
luft = 0.2;           // luft mellom stempelet og BOOT-knappen (0,1–0,3 mm: ikke forspent)
knappVandring = 0.25; // knappens vandring til klikket
overTrykk = 0.3;      // tunga trykker knappen så langt forbi klikket
knappStift = 0.7;     // knappens stempel over huset (i modellen)
trykk = luft + knappVandring + overTrykk;
hengsel = 1.0;        // for sjekken: tunga dreies om en linje så langt ut fra roten (undersiden av tunga)
trykkVinkel = asin(trykk / (tL - hengsel));
// lysvinduet og RST
vinduD = 3.4;         // lysvinduet/lyslederen (Ø)
kragT = 1.0;          // kragen rundt lyslederen (skjermer lyset)
rstHull = 1.4;        // RST-hullet (en binders er ca. 0,9–1,0 mm)

// sperra: en fjærende tunge langs hver langside av bunnplata, med en knast som klikker i et hakk i sporet
sperreL = 12;         // tungas lengde
sperreS = 0.8;        // spalten innenfor tunga
sperreB = 1.2;        // tungas bredde nederst (1,2 + svalehalen = 2,0 mm øverst)
kn = 0.5;             // knasten stikker så langt ut (= så langt tunga bøyes når bunnplata skyves)
knInn = 1.6; knFlat = 1.4; knUt = 0.6;   // knasten: rampe inn (slak), flat, rampe ut (brattere: må skyves med vilje)
sxb1 = xi1 + klarS - 0.8;                // tuppen av sperretunga (tverrspalten 0,8 mm før endeveggen)
sxb0 = sxb1 - sperreL;                   // roten
sxd = sxb1 - 0.3; sxa = sxd - knUt - knFlat - knInn;   // knasten (x)
syS = yA - klarS - sperreB;              // innerkanten av tunga
sperreToyning = 3 * kn * (yi - klarS - syS) / (2 * sperreL * sperreL) * 100;   // største tøyning i tunga, %

// gull
gullT = 0.6; gullB = 1.0;
ringD = 4.6;
merkeH = 4.4; tekstS = 2.8;
blokkL = 22.4;                       // merke + SKJOLD (og gullisten under) er så lange
blokkX0 = (modX0 + xo1 - fas)/2 - blokkL/2 - 0.3;   // midt over modulen
tekstY = 2.0; listY = -4.4;

// ---------- hjelpere ----------
module crect(w, d, f) { offset(delta = f, chamfer = true) square([w - 2*f, d - 2*f], center = true); }
module rrect(w, d, r) { offset(r) offset(-r) square([w, d], center = true); }
module langs_x(x0, x1) { translate([x0, 0, 0]) rotate([90, 0, 90]) linear_extrude(x1 - x0) children(); }   // 2D (y, z) langs x
module begge_sider() { children(); mirror([0, 1, 0]) children(); }

// Skjold-merket: fem avrundede staver (branding/skjold/skjold_merke.svg), sentrert
module merke2d(sc) {
  scale(sc) for (b = [[1, 22], [9, 33], [18.7, 42], [28.4, 33], [36.4, 22]])
    translate([b[0] - 21, 21 - b[1]]) hull() for (y = [2.3, b[1] - 2.3]) translate([2.3, y]) circle(2.3, $fn = 24);
}

// ytterformen: fas på de stående hjørnene og på kantene oppe og nede
module ytre() {
  hull() {
    translate([cx, 0, fas]) linear_extrude(H - 2*fas) crect(Lx, W, R);
    translate([cx, 0, 0]) linear_extrude(H) crect(Lx - 2*fas, W - 2*fas, max(R - fas*0.6, 0.1));
  }
}
module oye_form() {
  f = 0.5;
  hull() {
    translate([0, 0, H - oyeT + f]) linear_extrude(oyeT - 2*f) oye2d(0);
    translate([0, 0, H - oyeT]) linear_extrude(oyeT) oye2d(-f);
  }
}
module oye2d(o) {
  offset(delta = o) hull() {
    translate([xo1 - 2, -oyeB/2]) square([1, oyeB]);
    translate([xo1 + oyeL - 2 - 0.005, 0]) offset(delta = 2, chamfer = true) square([0.01, oyeB - 4], center = true);
  }
}

// ---------- tverrsnittene (y, z) ----------
// hulrommet i kassa: svalehalesporet nederst, full bredde opp til kanten over kortet (trinn = true), så smalere
function hul_pkt(ztop, trinn) = concat([[yA, -1], [yA, svZ], [yi, svZ + svD]],
  trinn ? [[yi, kz1 + 0.1], [yiT, kz1 + 0.1], [yiT, ztop]] : [[yi, ztop]]);
module speil2d(p) { polygon(concat(p, [for (i = [len(p) - 1 : -1 : 0]) [-p[i][0], p[i][1]]])); }
module hul2d(ztop, trinn) { speil2d(hul_pkt(ztop, trinn)); }
// bunnplata: svalehalen med klaring klarS (vannrett) mot sporet
module plate2d() { speil2d([[yA - klarS, 0], [yA - klarS, svZ], [yi - klarS, svZ + svD], [yi - klarS, tb]]); }
// kanten av bunnplata (høyre side, +y), forskjøvet ut: sperretunga med knasten
module kant2d(ut) { polygon([[syS, 0], [yA - klarS + ut, 0], [yA - klarS + ut, svZ], [yi - klarS + ut, svZ + svD], [yi - klarS + ut, tb], [syS, tb]]); }
// hakket i sporet (høyre side): sporet forskjøvet ut
module hakk2d(ut) { polygon([[yA - 2, -1], [yA + ut, -1], [yA + ut, svZ], [yi + ut, svZ + svD], [yi + ut, tb + klarS], [yA - 2, tb + klarS]]); }
module knast_form(x0, x1) {   // rampe inn (−x), flat, rampe ut (+x)
  hull() {
    langs_x(x0, x1) children(0);
    langs_x(x0 + knInn, x1 - knUt) children(1);
  }
}

// tunga (2D-fotavtrykk og boksen som skilles ut for sjekken). Lokalt: u fra BOOT mot roten, v på tvers.
module lok() { translate([bootX, bootY, 0]) rotate([0, 0, tungeRetning]) children(); }
module tunge_fot(o = 0) { lok() translate([-tSpiss - o, -tB/2 - o]) square([tSpiss + o + tL, tB + 2*o]); }
module tunge_boks() {   // den bevegelige delen: fra tuppen til «hengsel» mm fra roten
  lok() translate([-tSpiss - 0.01, -tB/2 - 0.01, kz1 + 0.5]) cube([tSpiss + 0.01 + tL - hengsel, tB + 0.02, H]);
}

// ---------- gull ----------
module gull2d() {
  translate([bootX, bootY]) difference() { circle(d = ringD, $fn = 64); circle(d = ringD - 2*gullB, $fn = 64); }
  translate([blokkX0 + merkeH*0.48, tekstY]) merke2d(merkeH/42);
  translate([blokkX0 + merkeH*0.96 + 1.7, tekstY]) text("SKJOLD", size = tekstS, font = "Inter:style=Bold", halign = "left", valign = "center", spacing = 1.18);
  translate([blokkX0, listY - gullB/2]) square([blokkL, gullB]);
}
module gull(e = 0) { translate([0, 0, H - gullT]) linear_extrude(gullT + e) gull2d(); }

// ---------- vindu (lysleder) ----------
module vindu() { translate([rgbX, rgbY, kz1 + rgbH + 0.6]) cylinder(d = vinduD, h = H - (kz1 + rgbH + 0.6), $fn = 32); }

// ---------- kasse ----------
module kasse_skall() {
  difference() {
    union() {
      difference() {
        union() { ytre(); if (oye) oye_form(); }
        langs_x(xi0, xi1) hul2d(zL, true);                    // hulrommet over kortet
        langs_x(xi1 - 0.01, xo1 + 0.01) hul2d(zE, false);     // åpningen i antenneenden (bunnplata med endeveggen)
      }
      // puter som klemmer kortet ned: på USB-kontaktene og på blikklokket på modulen (0,1 mm luft)
      for (y = [usbY, comY]) translate([0.6, y - 2.5, kz1 + usbKH + 0.1]) cube([usbKL - 1.4, 5, zL - kz1 - usbKH - 0.1 + 0.01]);
      for (y = [-5.5, 5.5]) translate([kanX0 + 2, y - 1, kz1 + modulH + 0.1]) cube([kanX1 - kanX0 - 4, 2, zL - kz1 - modulH - 0.1 + 0.01]);
      // stopperne for kortenden, på hver side av modulen (ned forbi oversiden av kortet)
      begge_sider() translate([stoppX0, stoppY, kz0 + 0.3]) cube([1.2, yi - stoppY + 0.01, zL - kz0 - 0.3 + 0.01]);
      // kragen rundt lyslederen og rundt RST-hullet
      translate([rgbX, rgbY, kz1 + rgbH + 0.6]) cylinder(d = vinduD + 2*kragT, h = zL - (kz1 + rgbH + 0.6) + 0.01, $fn = 32);
      translate([rstX, rstY, kz1 + knappH + 0.6]) cylinder(d = rstHull + 2, h = zL - (kz1 + knappH + 0.6) + 0.01, $fn = 32);
    }
    // hakkene for sperra (knasten på bunnplata klikker i her)
    begge_sider() knast_form(sxa - klarS, sxd + klarS) { hakk2d(0); hakk2d(kn); }
    // USB-hullet: tilpasset pluggen, gjennom endeveggen og 0,3 mm inn forbi kontakten; 0,3 mm fas utover
    translate([xo0 - 1, usbY, usbZ]) rotate([0, 90, 0]) linear_extrude(-kontUt + 0.3 - xo0 + 1) rrect(hullH, hullB, 1.5);
    translate([xo0 - 0.01, usbY, usbZ]) rotate([0, 90, 0]) linear_extrude(0.31, scale = [hullH/(hullH + 0.6), hullB/(hullB + 0.6)]) rrect(hullH + 0.6, hullB + 0.6, 1.8);
    // fjærtunga: spalte rundt (gjennom toppen) og tynnere enn toppen
    difference() {
      translate([0, 0, zL - 1]) linear_extrude(lokkT + 2) tunge_fot(tS);
      translate([0, 0, zL - 2]) linear_extrude(lokkT + 4) offset(delta = 0.001) tunge_fot(0);
    }
    translate([0, 0, zL - 1]) linear_extrude(1 + lokkT - tT) tunge_fot(0);
    // lysvinduet (lyslederen fyller det) og RST-hullet med liten fas oppe
    translate([rgbX, rgbY, kz1]) cylinder(d = vinduD, h = H, $fn = 32);
    translate([rstX, rstY, kz1]) cylinder(d = rstHull, h = H, $fn = 24);
    translate([rstX, rstY, H - 0.4]) cylinder(d1 = rstHull, d2 = rstHull + 0.8, h = 0.41, $fn = 24);
    // øyet
    if (oye) translate([xo1 + oyeL - oyeB/2 + 0.6, 0, H - oyeT - 1]) {
      cylinder(d = oyeHull, h = oyeT + 2);
      translate([0, 0, oyeT + 1 - 0.4]) cylinder(d1 = oyeHull, d2 = oyeHull + 0.8, h = 0.41);
    }
    // gullet
    gull(0.01);
  }
}
module stempel() { translate([bootX, bootY, kz1 + knappH + luft]) cylinder(d = stempelD, h = H - tT - (kz1 + knappH + luft) + 0.01, $fn = 32); }
module kasse() { kasse_skall(); stempel(); }
module kasse_fast() { difference() { kasse_skall(); tunge_boks(); } }
module tunge() { intersection() { union() { kasse_skall(); stempel(); } tunge_boks(); } }
module tunge_trykt() {   // tunga trykket ned så stempelet går «trykk» mm under knappens topp (dreid om roten)
  uh = tL - hengsel;
  lok() translate([uh, 0, H - tT]) rotate([0, -trykkVinkel, 0]) translate([-uh, 0, -(H - tT)])
    rotate([0, 0, -tungeRetning]) translate([-bootX, -bootY, 0]) tunge();
}

// ---------- bunn ----------
skinneTopp = stift ? kz0 - 2.5 : kz0;   // skinnene under kortkantene (med stiftlister: under plasten på listene)
skX0 = xi0 + klarS + 0.5; skX1 = sxb0 - 1;
module bunn(knast = true) {
  intersection() {
    ytre();
    difference() {
      union() {
        langs_x(xi0 + klarS, xo1 + 1) plate2d();
        // endeveggen i antenneenden: under båndet på kassa, fyller åpningen
        translate([xi1 + klarS, -(yi - klarS), tb - 0.01]) cube([xo1 - xi1, 2*(yi - klarS), zE - klarS - tb + 0.01]);
        // skinnene under kortkantene (fra USB-enden til sperra), med skrå forkant
        begge_sider() hull() {
          translate([skX0, yiT, tb - 0.01]) cube([skX1 - skX0, yi - klarS - yiT, 0.3]);
          translate([skX0 + skinneTopp - tb, yiT, tb - 0.01]) cube([skX1 - skX0 - (skinneTopp - tb), yi - klarS - yiT, skinneTopp - tb + 0.01]);
        }
        // støtter under BOOT og RST (0,1 mm luft, så de ikke skraper under kortet når bunnplata skyves inn)
        for (p = [[bootX, bootY], [rstX, rstY]]) translate([p[0], p[1], tb - 0.01]) {
          cylinder(d = 3.6, h = kz0 - 0.1 - tb - 0.4 + 0.01, $fn = 32);
          translate([0, 0, kz0 - 0.1 - tb - 0.4]) cylinder(d1 = 3.6, d2 = 2.8, h = 0.41, $fn = 32);
        }
        // knastene på sperretungene
        if (knast) begge_sider() knast_form(sxa, sxd) { kant2d(0); kant2d(kn); }
      }
      // spaltene rundt sperretungene (langs innsiden og på tvers ved tuppen)
      begge_sider() {
        translate([sxb0, syS - sperreS, -1]) cube([sxb1 + 0.8 - sxb0, sperreS, tb + 2]);
        translate([sxb1, syS - sperreS, -1]) cube([0.8, yi + 1 - (syS - sperreS), tb + 2]);
      }
      // grepet: V-spor under bunnplata ved endeveggen (skyv med tommelen mot antenneenden for å åpne)
      for (i = [0 : 3]) translate([xi1 - 3 - i*2.2, 0, 0]) rotate([90, 0, 0]) linear_extrude(14, center = true)
        polygon([[-0.6, -0.1], [0.6, -0.1], [0, 0.6]]);
    }
  }
}

// ---------- kjøpte deler (bildene og sjekken) ----------
module knapp(x, y, stiften = true) {
  color("#d8d8d8") translate([x - knappB/2, y - knappB/2, kz1]) cube([knappB, knappB, knappH - knappStift]);
  if (stiften) color("#222") translate([x, y, kz1 + knappH - knappStift - 0.01]) cylinder(d = 1.6, h = knappStift + 0.01, $fn = 24);
}
module usb_kontakt(y) {
  color("silver") translate([-kontUt, y, kz1 + usbKH/2]) rotate([0, 90, 0]) linear_extrude(usbKL) rrect(usbKH, usbKB, 1.2);
}
module kortet(bootStift = true) {
  color("#16181c") translate([0, -kortB/2, kz0]) cube([kortL, kortB, kortT]);
  // pinnehullene (bare for bildene)
  color("#c9a227") for (s = [-1, 1], i = [0 : 21]) translate([pinneX0 + i*2.54, s*pinneA/2, kz1]) cylinder(d = 1.6, h = 0.05, $fn = 12);
  // modulen: kretskort med antenne og blikklokk
  color("#1f3b2a") translate([modX0, -modulB/2, kz1]) cube([modulL, modulB, 0.8]);
  color("#c8ccd0") translate([kanX0, -modulB/2 + 0.6, kz1 + 0.79]) cube([kanX1 - kanX0, modulB - 1.2, modulH - 0.79]);
  usb_kontakt(usbY); usb_kontakt(comY);
  knapp(bootX, bootY, bootStift); knapp(rstX, rstY);
  color("#f4f4f4") translate([rgbX - rgbB/2, rgbY - rgbB/2, kz1]) cube([rgbB, rgbB, rgbH]);
  if (stift) {
    color("#111") for (s = [-1, 1]) translate([pinneX0 - 1.27, s*pinneA/2 - 1.27, kz0 - 2.5]) cube([22*2.54, 2.54, 2.5]);
    color("#c9a227") for (s = [-1, 1], i = [0 : 21]) translate([pinneX0 + i*2.54 - 0.32, s*pinneA/2 - 0.32, kz0 - stiftUnder]) cube([0.64, 0.64, stiftUnder + kortT + stiftOver]);
  }
}
module boot_stift() { translate([bootX, bootY, kz1 + knappH - knappStift - 0.01]) cylinder(d = 1.6, h = knappStift + 0.01, $fn = 24); }
module plugg(y, l = 22) {   // plastkappa på USB-C-pluggen, helt inne (kappa mot kontakten)
  color("#2a2a2a") translate([-kontUt - 0.05, y, usbZ]) rotate([0, -90, 0]) linear_extrude(l) rrect(pluggH, pluggB, 1.5);
  color("#2a2a2a") translate([-kontUt - 0.05 - l, y, usbZ]) rotate([0, -90, 0]) cylinder(d = 3.8, h = 25);
}

// ---------- utskrift og visning ----------
lys = farge == "lys";
kfarge = lys ? "#efeee9" : "#2b2b2d";
gfarge = "#d9a441";
bfarge = lys ? "#d6d3cc" : "#1f1f21";
vfarge = "#f6f8fa";
module snu() { translate([0, 0, H]) rotate([180, 0, 0]) children(); }   // toppen ned

if (part == "kasse") snu() kasse();
else if (part == "gull") snu() gull();
else if (part == "vindu") snu() vindu();
else if (part == "bunn") bunn();
else if (part == "a_kasse") kasse();
else if (part == "a_kasse_fast") kasse_fast();
else if (part == "a_tunge") tunge();
else if (part == "a_tunge_trykt") tunge_trykt();
else if (part == "a_bunn") translate([skyvUt, 0, 0]) bunn();
else if (part == "a_bunn_glatt") bunn(false);
else if (part == "a_gull") gull();
else if (part == "a_vindu") vindu();
else if (part == "a_kort") kortet();
else if (part == "a_kort_u") kortet(false);
else if (part == "a_stift") boot_stift();
else if (part == "a_plugg") plugg(usbY);
else if (part == "a_plugg_com") plugg(comY);
else if (part == "a_lys") translate([rgbX, rgbY, kz1 + rgbH]) cylinder(d = 2.0, h = zL - kz1 - rgbH, $fn = 24);   // lyset opp til toppen
else if (part == "a_binders") translate([rstX, rstY, kz1 + knappH]) cylinder(d = 1.0, h = 20, $fn = 16);
else if (part == "samlet" || part == "eksplodert" || part == "skyv") {
  e = part == "eksplodert" ? 14 : 0;
  s = part == "skyv" ? 40 : part == "eksplodert" ? 30 : 0;
  translate([0, 0, e]) { color(kfarge) kasse(); color(gfarge) gull(); color(vfarge, 0.9) vindu(); }
  translate([s, 0, -e]) color(bfarge) bunn();
  kortet();
  translate([-e, 0, 0]) plugg(usbY);
}
else if (part == "inni") {   // toppen fjernet: kortet på skinnene, veggene rundt
  color(kfarge) intersection() { kasse(); translate([xo0 - 1, -W, -1]) cube([Lx + 20, 2*W, kz1 + 1.6]); }
  color(bfarge) bunn(); kortet();
}
else if (part == "snitt") {   // snitt gjennom BOOT og RST (stempelet, knappene, kanten over kortet og svalehalen)
  intersection() {
    union() { color(kfarge) kasse(); color(gfarge) gull(); color(vfarge) vindu(); color(bfarge) bunn(); kortet(); }
    translate([bootX - 40, -W, -1]) cube([40, 2*W, H + 2]);
  }
}

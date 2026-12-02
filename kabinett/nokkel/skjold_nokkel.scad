// Skjold Nøkkel – lite kabinett for et ESP32-S3-kort som FIDO2/passkey-sikkerhetsnøkkel med pico-fido.
// Standard er kortet med ESP32-S3-MINI-1-modul og to USB-C («MINI-ANT-TYPEC», 25,4 × 62,74 mm). Forvalget
// kort = "devkitc" gir målene for et ESP32-S3-DevKitC-1-klonekort (WROOM-1, N16R8, YD-ESP32-S3 o.l.).
// Bare den innebygde USB-C-en («USB») er tilgjengelig; UART/COM-porten er dekket.
// Brukerbekreftelse med en fjærtunge i toppen over BOOT, lysvindu over RGB-LED-en, RST bak et lite hull (binders).
// Ingen skruer: kortet legges i kassa (USB-enden inn under hylla), og bunnplata skyves inn i svalehalespor under
// kortet fra antenneenden til sidelåsene klikker. Veggene ved kortet er glatte, med 0,5 mm luft til kortet.
// Lisens: CC BY-NC-SA 4.0 (se LISENS-MASKINVARE.md).
//
// Koordinater (montert): legg kortet med komponentene opp og USB-enden mot deg. x går fra kortkanten ved
// USB-kontaktene (x = 0) innover mot antenneenden, y sideveis fra midtlinja av kortet (+y = venstre, −y = høyre),
// z opp fra undersiden av kabinettet (0).
//
// Deler:
//   kasse – topp, sider og USB-enden i ett, med et smalt bånd over åpningen i antenneenden og øyet for nøkkelring.
//           Fjærtunga med stempelet over BOOT, lysvinduet, RST-hullet, putene som holder kortet ned, hylla under
//           kortet i USB-enden, sporene for bunnplata (under kortet) med klemmer og vinduene for sidelåsene.
//           Printes med toppen ned (glatt topp med innfelt gull).
//   bunn  – bunnplata med endeveggen i antenneenden, støtta under modulen (holder kortenden), støtter under BOOT og
//           RST og to sidelåser: en fjærarm langs hver langside med en knast som klikker ut i et vindu i veggen.
//           Trykk knastene inn fra sidene for å åpne. Skyves inn fra antenneenden. Printes flat.
//   test  – en lav ramme (den nederste delen av kassa: veggene, sporene, hylla og låsevinduene, med to tverrbøyler)
//           og den vanlige bunnplata: prøv at kortet går inn og at plata går inn, sitter stramt og låser
//           (part="test_kasse" i utskriftsstilling, part="test" montert med kortet).
//   gull  – gullisten, Skjold-merket, SKJOLD og ringen rundt trykkpunktet (filament 2, samme utskrift som kassa).
//   vindu – lysvinduet/lyslederen over RGB-LED-en (hvit eller klar filament 3, samme utskrift som kassa).
//
// Bruk: openscad -D 'part="kasse"' -o kasse.stl skjold_nokkel.scad
// part: kasse | bunn | gull | vindu | test_kasse | samlet | eksplodert | skyv | inni | snitt | las | test |
//       a_<del> (montert stilling, for sjekken)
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
knappSlakk = 1.0;           // stempelet og RST-hullet treffer selv om knappen står så mye feil (mm, i x og y)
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
loddUnder = 1.0;            // lodd under pinnehullene (rester av lodding, avklipte pinner); 0 = helt flate hull
loddD = 2.0;                // loddets diameter
pinneX0 = M ? 8.0 : 3.8;    // midten av pinnehullet nærmest USB-enden; radene er 22 × 2,54 mm
pinneA = 22.86;             // avstanden mellom pinneradene (1,27 mm fra langkantene)
// USB-pluggen på kabelen din (plastkappa rundt metallet)
pluggB = 11.0; pluggH = 6.0;   // hullet blir 0,3 mm større på hver side
pluggKlar = 0.3;

// ---------- kabinettet ----------
klarK = 0.5;          // luft mellom kortet og sideveggene (hele høyden, også forbi sporene)
klarU = 0.2;          // klaring USB-kontaktene ↔ USB-enden
klarE = 0.5;          // luft mellom kortenden og støtta under modulen (plata går aldri nærmere kortet enn dette)
tEnde = 1.6;          // endeveggene
tb = 2.4;             // bunnplata
lokkT = 1.6;          // toppen
R = 1.5;              // fas på de stående hjørnene (fas, ikke runding: toppen ligger på plata)
fas = 0.8;            // fas på ytterkantene oppe og nede
klarS = 0.2;          // skyveklaring bunnplate ↔ kasse, vinkelrett på hver flate
svD = 1.6;            // svalehalen: hvor langt sporet går ut i veggen (45°); overlappen er svD − klarS
svZ = 0.5;            // svalehalen: rett del nederst (kanten under sporet)
svVegg = 1.2;         // veggen utenfor sporet
elefant = 0.4;        // fas på underkantene av bunnplata (elefantfot på førstelaget)
innlop = 0.8;         // sporene vider seg ut så mye i åpningen i antenneenden, så plata finner dem
kantT = 0.4;          // kanten over kortet langs langsidene (utenfor pinnehullene)
modulLuft = 2.0;      // plass foran modulen: modulUt kan være litt mer enn satt, og kortet kan legges inn 1,6 mm fra USB-enden
// hylla under kortet i USB-enden (på kassa): kortet legges inn litt fra USB-enden og skyves inn over hylla
hylleX = 1.0;         // hylla går så langt inn under kortet
hylleT = 1.2;         // hyllas tykkelse
innskyv = 1.6;        // kortet senkes inn så langt fra USB-enden, og skyves så inn over hylla
// klemmene: en pute på bunnplata og en kul i sporet møtes de siste 5 mm og presser plata ned mot sporet
klemH = 0.15;         // putens og kulens høyde (sammen 0,1 mm mer enn klaringen)
klemL = 5.0;          // lengden (de siste 5 mm)
// sidelåsene: en fjærarm langs hver langside av bunnplata, med en knast som klikker ut i et vindu i veggen
lasL = 18;            // armens lengde
lasB = 1.6;           // armens bredde nederst (øverst blir den bredere: svalehalen)
lasS = 0.8;           // spalten innenfor armen
knRampe = 2.4;        // knastens rampe inn (ca. 30°)
knFlat = 2.4;         // knastens flate del (her trykker du)
lasPre = 0.2;         // knasten er forspent så mye mot vinduets rampe: plata trekkes mot låseflaten, uten slark

ug = stift ? stiftUnder + 0.6 : max(underKomp, loddUnder) + 0.6;   // rommet under kortet
kz0 = tb + ug; kz1 = kz0 + kortT;                   // kortets under- og overside
toppKomp = max(modulH, usbKH, knappH, stift ? stiftOver : 0);
usbZ = kz1 + usbKH/2;                               // midt i USB-kontakten
hullB = pluggB + 2*pluggKlar; hullH = pluggH + 2*pluggKlar;
H = max(kz1 + toppKomp + 0.5 + lokkT, usbZ + hullH/2 + 1.2);   // høyden
zL = H - lokkT;                                     // undersiden av toppen
modX1 = kortL + modulUt; modX0 = modX1 - modulL;    // modulen (x)
kanX0 = modX0 + 0.5; kanX1 = modX1 - antL;          // blikklokket (resten er antennen)
xi0 = -kontUt - klarU; xi1 = modX1 + modulLuft;     // innsiden av USB-enden og av båndet over endeveggen
xo0 = xi0 - tEnde; xo1 = xi1 + tEnde;
yi = kortB/2 + klarK; yo = yi + svD + svVegg;       // innsiden av veggene (og av kanten under sporet), utsiden
t = yo - yi;                                        // sideveggene ved kortet
yiT = kortB/2 - kantT;                              // kanten over kortet
Lx = xo1 - xo0; W = 2*yo; cx = (xo0 + xo1)/2;
msX0 = kortL + klarE; msL = 2.5; msB = 10;           // støtta under modulen (på bunnplata)
// øyet for nøkkelring (på kassa, over åpningen for bunnplata)
oyeL = 9; oyeB = 10; oyeT = 2.6; oyeHull = 4.2;
oyeHullX = xo1 + oyeL - oyeB/2 + 0.6;               // midten av hullet i øyet
zE = zL - 1.6;                                      // toppen av åpningen i antenneenden (båndet er 1,6 mm under toppen)
// sidelåsene: plassering og mål
yP = yi + svD - klarS;                              // ytterkanten av bunnplata øverst
kn = yo - yP;                                       // knasten stikker så langt ut: flukt med utsiden av veggen
kx1 = xi1 - 4.0; kx0 = kx1 - knFlat - knRampe;      // knasten (x); låseflaten ved kx1
sxb1 = kx1 + 0.3; sxb0 = sxb1 - lasL;               // armens tupp og rot
syS = yi - klarS - lasB;                            // innerkanten av armen
knS = kn / knRampe;                                 // rampens stigning
vx0 = kx0 + (lasPre + klarS) / knS;                 // vinduet: rampen starter her (forspenning lasPre)
vxR = vx0 + (yo + 0.01 - (yi + svD)) / knS;         // ... og når gjennom veggen her
lasToyning = 3 * kn * (yP - syS) / (2 * lasL * lasL) * 100;   // største tøyning i armen når knasten trykkes inn, %
klemX0 = xi1 - 0.3 - klemL;                         // klemmene (x, montert)
// testrammen: den nederste delen av kassa, med to tverrbøyler over kortet
testZ = kz1 + 2.0; testBoyle = [23.0, 43.0];

// fjærtunga over BOOT: roten i retning tungeRetning, trykkpunktet (og stempelet) over BOOT
tB = 7.0;             // tungas bredde (bred, så stempelet treffer selv om BOOT står litt feil)
tS = 0.6;             // spalten rundt tunga
tT = 1.0;             // tungas tykkelse (tynnere enn toppen, så den bøyer seg i roten)
tL = 11.0;            // fra roten til trykkpunktet
tSpiss = 2.4;         // tunga fortsetter så langt forbi trykkpunktet
stempelD = 4.0;       // stempelet (knappens stempel er ca. 1,6 mm: treffer innenfor ±knappSlakk)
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
rstHull = 1.4;        // RST-hullet (en binders er ca. 0,9–1,0 mm); det blir avlangt ±knappSlakk i x og y

// gull
gullT = 0.6; gullB = 1.0;
ringD = 5.6;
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
// hulrommet i kassa: kanten under sporet (yi), svalehalesporet ut i veggen, så full bredde opp til kanten over
// kortet (trinn = true) og smalere over den. Åpningen nederst er like bred som kortrommet, så kortet går inn nedenfra.
function hul_pkt(ztop, trinn) = concat([[yi, -1], [yi, svZ], [yi + svD, svZ + svD], [yi + svD, tb + klarS], [yi, tb + klarS]],
  trinn ? [[yi, kz1 + 0.1], [yiT, kz1 + 0.1], [yiT, ztop]] : [[yi, ztop]]);
module speil2d(p) { polygon(concat(p, [for (i = [len(p) - 1 : -1 : 0]) [-p[i][0], p[i][1]]])); }
module hul2d(ztop, trinn) { speil2d(hul_pkt(ztop, trinn)); }
// bunnplata: sporet krympet klarS vinkelrett på hver flate, med fas mot elefantfot nederst
module plate2d() {
  difference() {
    intersection() { offset(delta = -klarS) hul2d(tb + 1, false); translate([-50, 0]) square([100, tb]); }
    for (m = [0, 1]) mirror([m, 0]) polygon([[yi - klarS - elefant, -0.01], [yi, -0.01], [yi, 0.01], [yi - klarS + 0.01, elefant + 0.01]]);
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
        // innløpet: sporene og åpningen vider seg ut de siste 1,6 mm, så plata finner sporet
        for (i = [0 : 7]) langs_x(xo1 - 1.6 + i*0.2, xo1 + 0.01) offset(delta = innlop*(i + 1)/8) hul2d(zE, false);
      }
      // puter som klemmer kortet ned: på USB-kontaktene og på blikklokket på modulen (0,1 mm luft)
      for (y = [usbY, comY]) translate([0.6, y - 2.5, kz1 + usbKH + 0.1]) cube([usbKL - 1.4, 5, zL - kz1 - usbKH - 0.1 + 0.01]);
      for (y = [-5.5, 5.5]) translate([kanX0 + 2, y - 1, kz1 + modulH + 0.1]) cube([kanX1 - kanX0 - 4, 2, zL - kz1 - modulH - 0.1 + 0.01]);
      // hylla under kortet i USB-enden: midt mellom kontaktene og ved begge langkantene, skrå forkant
      for (yy = [[-1.5, 1.5], [kortB/2 - 0.7, yi + 0.01], [-yi - 0.01, -kortB/2 + 0.7]]) hull() {
        translate([xi0 - 0.01, yy[0], kz0 - hylleT]) cube([hylleX - xi0 + 0.01 - 0.4, yy[1] - yy[0], hylleT]);
        translate([xi0 - 0.01, yy[0], kz0 - 0.4]) cube([hylleX - xi0 + 0.01, yy[1] - yy[0], 0.4]);
      }
      // kulene i sporene: presser bunnplata ned de siste 5 mm (møter putene på plata)
      begge_sider() klem(tb + klarS, -1);
      // kragen rundt lyslederen og rundt RST-hullet
      translate([rgbX, rgbY, kz1 + rgbH + 0.6]) cylinder(d = vinduD + 2*kragT, h = zL - (kz1 + rgbH + 0.6) + 0.01, $fn = 32);
      translate([0, 0, kz1 + knappH + 0.6]) linear_extrude(zL - (kz1 + knappH + 0.6) + 0.01) offset(delta = 1) rst2d();
    }
    // vinduene for sidelåsene: knasten klikker ut her (rampe inn, rett låseflate ved kx1)
    begge_sider() hull() {
      translate([vx0, yi - 0.5, -1]) cube([kx1 - vx0, svD + 0.5, tb + klarS + 1]);
      translate([vxR, yi - 0.5, -1]) cube([kx1 - vxR, yo + 0.01 - yi + 0.5, tb + klarS + 1]);
    }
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
    translate([0, 0, kz1]) linear_extrude(H) rst2d();
    hull() { translate([0, 0, H - 0.4]) linear_extrude(0.01) rst2d(); translate([0, 0, H]) linear_extrude(0.01) offset(delta = 0.4) rst2d(); }
    // øyet
    if (oye) translate([oyeHullX, 0, H - oyeT - 1]) {
      cylinder(d = oyeHull, h = oyeT + 2);
      translate([0, 0, oyeT + 1 - 0.4]) cylinder(d1 = oyeHull, d2 = oyeHull + 0.8, h = 0.41);
    }
    // gullet
    gull(0.01);
  }
}
// klemmene: en kul på sporets tak (fortegn −1, kassa) eller en pute på bunnplata (fortegn +1), med ramper
module klem(z, fortegn) {   // z: flaten den sitter på; fortegn −1 = henger ned (kassa), +1 = står opp (bunnplata)
  y0 = yi + 0.2; y1 = yP - 0.2;
  hull() {
    translate([klemX0, y0, fortegn < 0 ? z - 0.01 : z - 0.01]) cube([klemL, y1 - y0, 0.02]);
    translate([klemX0 + 0.6, y0, fortegn < 0 ? z - klemH : z]) cube([klemL - 1.2, y1 - y0, klemH]);
  }
}
module rst2d() { hull() for (dx = [-knappSlakk, knappSlakk], dy = [-knappSlakk, knappSlakk]) translate([rstX + dx, rstY + dy]) circle(d = rstHull, $fn = 24); }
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
// kanten av bunnplata (høyre side, +y) fra innerkanten av låsearmen, forskjøvet ut: til knasten
module kant2d(ut) { translate([ut, 0]) intersection() { plate2d(); translate([syS, -1]) square([20, tb + 2]); } }
module knast() {   // høyre side; rampe inn (−x), flat del, rett låseflate ved kx1
  hull() {
    langs_x(kx0, kx1) kant2d(0);
    langs_x(kx0 + knRampe, kx1) kant2d(kn);
  }
}
module bunn(knastMed = true, puteMed = true, fx = xi0 + klarS) {
  intersection() {
    ytre();
    difference() {
      union() {
        // plata, smalere i forkant (innløp) de første 2,5 mm
        hull() {
          langs_x(fx, fx + 0.01) scale([0.93, 1]) plate2d();
          langs_x(fx + 2.5, fx + 2.51) plate2d();
        }
        langs_x(fx + 2.5, xo1 + 1) plate2d();
        // endeveggen i antenneenden: under båndet på kassa
        translate([xi1 + klarS, -(yi - klarS), tb - 0.01]) cube([xo1 - xi1, 2*(yi - klarS), zE - klarS - tb + 0.01]);
        // støtta under modulen (antennen som stikker ut): holder kortenden oppe og stopper kortet mot antenneenden
        translate([msX0, -msB/2, tb - 0.01]) cube([msL, msB, kz1 - tb + 0.01]);
        // støtter under BOOT og RST (0,6 mm luft: rører aldri kortet når plata skyves, tar imot om kortet bøyes)
        for (p = [[bootX, bootY], [rstX, rstY]]) translate([p[0], p[1], tb - 0.01]) {
          cylinder(d = 3.6, h = kz0 - 0.6 - tb - 0.4 + 0.01, $fn = 32);
          translate([0, 0, kz0 - 0.6 - tb - 0.4]) cylinder(d1 = 3.6, d2 = 2.8, h = 0.41, $fn = 32);
        }
        if (knastMed) begge_sider() knast();
        if (puteMed) begge_sider() klem(tb, 1);
      }
      // spaltene rundt låsearmene (langs innsiden og på tvers ved tuppen)
      begge_sider() {
        translate([sxb0, syS - lasS, -1]) cube([sxb1 + 0.8 - sxb0, lasS, tb + 2]);
        translate([sxb1, syS - lasS, -1]) cube([0.8, yo + 2 - (syS - lasS), tb + 2]);
      }
    }
  }
}
// testrammen: den nederste delen av kassa (til testZ) med to tverrbøyler over kortet
module test_kasse() {
  difference() {
    intersection() { kasse_skall(); translate([xo0 - 1, -50, -1]) cube([Lx + 20, 100, testZ + 1.2 + 1]); }
    translate([xi0, -yiT, kz1 + 0.1]) cube([xi1 - xi0, 2*yiT, H]);   // alt inni over kortet (puter, krager)
  }
  for (x = testBoyle) intersection() { ytre(); translate([x, -50, testZ]) cube([1.6, 100, 1.2]); }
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
  // pinnehullene, med lodd under (loddUnder)
  color("#c9a227") for (s = [-1, 1], i = [0 : 21]) translate([pinneX0 + i*2.54, s*pinneA/2, kz1]) cylinder(d = 1.6, h = 0.05, $fn = 12);
  if (loddUnder > 0 && !stift) color("#b8b8b8") for (s = [-1, 1], i = [0 : 21]) translate([pinneX0 + i*2.54, s*pinneA/2, kz0 - loddUnder]) cylinder(d = loddD, h = loddUnder + 0.01, $fn = 16);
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
// kortet med 0,5 mm luft rundt kretskortet og loddene (for sjekken: ingenting skal røre dette når kortet settes inn
// eller plata skyves), og komponentene som de er
module kort_luft() {
  translate([-0.5, -kortB/2 - 0.5, kz0 - 0.5]) cube([kortL + 1.0, kortB + 1.0, kortT + 0.5]);
  if (loddUnder > 0 && !stift) for (s = [-1, 1], i = [0 : 21]) translate([pinneX0 + i*2.54, s*pinneA/2, kz0 - loddUnder - 0.5]) cylinder(d = loddD + 1.0, h = loddUnder + 0.51, $fn = 16);
  if (stift) for (s = [-1, 1]) translate([pinneX0 - 1.27 - 0.5, s*pinneA/2 - 1.77, kz0 - stiftUnder - 0.5]) cube([22*2.54 + 1, 3.54, stiftUnder + 0.51]);
  kortet();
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
else if (part == "test_kasse") translate([0, 0, testZ + 1.2]) rotate([180, 0, 0]) test_kasse();   // bøylene ned
else if (part == "test") { color(kfarge) test_kasse(); color(bfarge) bunn(); kortet(); }
else if (part == "a_test_kasse") test_kasse();
else if (part == "a_knast") knast();
else if (part == "a_pute") begge_sider() klem(tb, 1);
else if (part == "a_kort_luft") kort_luft();
else if (part == "a_kasse") kasse();
else if (part == "a_kasse_fast") kasse_fast();
else if (part == "a_tunge") tunge();
else if (part == "a_tunge_trykt") tunge_trykt();
else if (part == "a_bunn") translate([skyvUt, 0, 0]) bunn();
else if (part == "a_bunn_glatt") bunn(false, false);
else if (part == "a_gull") gull();
else if (part == "a_vindu") vindu();
else if (part == "a_kort") kortet();
else if (part == "a_kort_u") kortet(false);
else if (part == "a_stift") boot_stift();
else if (part == "a_plugg") plugg(usbY);
else if (part == "a_plugg_com") plugg(comY);
else if (part == "a_lys") translate([rgbX, rgbY, kz1 + rgbH]) cylinder(d = 2.0, h = zL - kz1 - rgbH, $fn = 24);   // lyset opp til toppen
else if (part == "a_binders") translate([rstX, rstY, kz1 + knappH]) cylinder(d = 1.0, h = 20, $fn = 16);
else if (part == "a_binders_slakk") for (dx = [-1, 1], dy = [-1, 1]) translate([rstX + dx*knappSlakk, rstY + dy*knappSlakk, kz1 + knappH]) cylinder(d = 1.0, h = 20, $fn = 16);
else if (part == "samlet" || part == "eksplodert" || part == "skyv") {
  e = part == "eksplodert" ? 14 : 0;
  s = part == "skyv" ? 40 : part == "eksplodert" ? 30 : 0;
  translate([0, 0, e]) { color(kfarge) kasse(); color(gfarge) gull(); color(vfarge, 0.9) vindu(); }
  translate([s, 0, -e]) color(bfarge) bunn();
  kortet();
  translate([-e, 0, 0]) plugg(usbY);
}
else if (part == "inni") {   // toppen fjernet: kortet på hylla og støtta, veggene rundt
  color(kfarge) intersection() { kasse(); translate([xo0 - 1, -W, -1]) cube([Lx + 20, 2*W, kz1 + 1.6]); }
  color(bfarge) bunn(); kortet();
}
else if (part == "las") {   // snitt på tvers gjennom sidelåsene: knastene i vinduene
  intersection() {
    union() { color(kfarge) kasse(); color(gfarge) gull(); color(bfarge) bunn(); kortet(); }
    translate([kx0 + knRampe + knFlat/2 - 40, -W, -3]) cube([40, 2*W, H + 6]);
  }
}
else if (part == "snitt") {   // snitt gjennom BOOT og RST (stempelet, knappene, kanten over kortet og svalehalen)
  intersection() {
    union() { color(kfarge) kasse(); color(gfarge) gull(); color(vfarge) vindu(); color(bfarge) bunn(); kortet(); }
    translate([bootX - 40, -W, -1]) cube([40, 2*W, H + 2]);
  }
}

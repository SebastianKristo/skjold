// Skjold Jord for LOLIN32 – trådløs jordfuktsensor på batteri. Parametrisk OpenSCAD. Lisens: CC BY-NC-SA 4.0.
// Et stående hus over bakken med et LOLIN32 Lite-kort (ESP32, 49 × 25,5 mm), LiPo 603450 (1200 mAh) og toppen av en
// kapasitiv jordfuktsensor (v1.2/v2.0, 98 × 23 mm). Samme idé som Skjold Jord, men lokket sitter på toppen:
//  - Kroppen printes stående, uten støtte. Kortet, batteriet og sensoren settes ned ovenfra.
//  - Sensoren går ned gjennom en TPU-mansjett i bunnen. Bare stikkdelen står i jorda.
//  - Lokket printes stående, uten støtte. Det har avrundet topp, et spor under med en TPU-pakning, og en fjær (tunge)
//    på kroppen går opp i sporet. Skruene (4 × M2) står utenfor tetningen, så vann langs en skrue når ikke inn.
//  - USB (lading) og batteripluggen peker ned. USB tettes med en TPU-plugg i bunnen.
//  - RST nås med en binders gjennom et hull foran, tettet med en liten TPU-propp.
//  - Spydet printes liggende og trykkes opp i en lomme bak til høyre.
//
// Koordinater: x = bredde (venstre → høyre sett forfra), y = dybde (0 = forsiden), z = høyde (0 = undersiden).
// Bruk: openscad -D 'part="kropp"' -o stl/kropp.stl skjold_jord_lolin32.scad
// part: kropp | logo | lokk | pakning | mansjett | plugg | propp | spyd | samlet | eksplodert | inni
//       A_<del> (montert, for sjekk_jord_lolin32.py)
use <../fonter/Inter-Bold.otf>

part = "samlet";
$fn = 48;

// ================= MÅL DITT KORT =================
// LOLIN32 Lite-klone («LOLIN32 REV1 CH340»). Mål med skyvelære og endre her. Sett kortet foran deg med
// komponentsiden opp og USB-enden mot deg: «venstre/høyre» under er sett slik.
kortB = 25.5;        // bredde
kortL = 49.0;        // lengde
kortT = 1.6;         // tykkelse
modB = 18.0; modL = 25.5; modH = 3.2;   // ESP32-modulen (WROOM) i enden borte fra USB
usbB = 9.0; usbH = 3.3; usbL = 7.4;     // USB-kontakten (USB-C; micro-USB er mindre og passer også)
usbDX = 0;           // USB-midten fra kortmidten (+ = mot høyre)
usbUt = 0.6;         // hvor langt USB-kontakten stikker ut forbi kortkanten
phB = 6.0; phH = 6.0; phL = 7.6;        // batterikontakten (JST PH2.0, liggende, pluggen inn fra kortenden)
phDX = -9.5;         // midten av batterikontakten fra kortmidten (− = mot venstre)
rstDX = 9.0;         // RST-knappen: midten fra kortmidten
rstDZ = 3.0;         // … og fra USB-kanten
rstH = 1.8;          // … og høyden over kortet (toppen av knappen)
stifter = false;     // true: stiftlistene er loddet på (plasten bak, pinnene peker bakover). Gjør huset 7 mm dypere
stiftL = 8.5;        // stiftlister: plast + pinner bak kortet
// =================================================

// batteriet (LiPo 603450) og sensoren (samme mål som Skjold Jord)
bat = [34, 6.0, 50];
senB = 23.0; senT = 1.6; senInn = 30;

// ---------- huset ----------
t = 3.0;             // vegger (tykke nok til sporet i lokket)
tf = 2.4;            // bunnen
R = 6;               // hjørneradius sett forfra
Lh = 7;              // lokket
Rl = 4;              // lokkets hjørneradius sett forfra (skruehodene går fri av rundingen)
// innvendig x: sensoren til venstre, kortet til høyre
bossR = 4; bossInn = 3;                  // skruetårn Ø8, midten 3 mm inn fra veggene
senX0 = t + bossInn + bossR + 0.3;       // sensorens venstre kant (går fri av tårnet foran til venstre)
x0 = senX0 + senB + 3.7;                 // kortets venstre kant
kortX = x0 + kortB/2;                    // kortmidten
// tårnet foran til høyre går fri av det som står fram på kortet når det skyves ned: modulen, RST (og stiftene)
kortFri = max(kortB/2 + modB/2, kortB/2 + rstDX + 1.75, stifter ? kortB : 0) + 0.5;
Wi = x0 + kortFri + bossInn + bossR - t;
W = Wi + 2*t;
// innvendig y: sensoren og kortet foran (komponentene fram), batteriet bak
senY0 = t + 5.0;                         // forsiden av sensorkortet (JST-kontakten står 4,5 mm fram)
yB = t + phH + 1.2;                      // forsiden av LOLIN32-kortet
batY0 = yB + kortT + (stifter ? stiftL + 0.3 : 2.6);   // 2,6 mm bak kortet: plass til lodding og ledninger.
                                                        // Med stiftlister holder batteriet kortet bakfra
Di = batY0 + bat[1] + 0.6 - t;
D = Di + 2*t;
// høyde: batteripluggen og USB-pluggen trenger plass under kortet
z0 = tf + 10;                            // kortets nedre kant (USB-enden)
Hb = z0 + kortL + 0.2;                   // kroppen (lokket starter her, 0,2 mm over kortet: holder det nede)
H = Hb + Lh;
batX0 = t + 15; batZ0 = tf;

// lokket: tunge på kroppen, spor i lokket, pakning i sporet
tungeH = 1.5;        // tungen over kroppen
sporD = 2.8;         // sporet i lokket
pakFot = 0.5; pakLeppe = 0.5;            // pakningen: fot i bunnen av sporet + én tynn leppe (bøyes 0,4 mm av tungen)
// skruer M2 × 12 selvgjengende med senkhode, i tårn i hjørnene
SKRUER = [[t + bossInn, t + bossInn], [t + Wi - bossInn, t + bossInn], [t + bossInn, t + Di - bossInn], [t + Wi - bossInn, t + Di - bossInn]];
bossL = 16;          // tårnene henger fra toppen (45° under), så det er fri plass nede
pilot = 1.7; klar = 2.4; hodeD = 4.2;

// åpninger i bunnen
mOpn = [26.0, 5.0];                      // mansjetten (sensoren)
senX = senX0 + senB/2;
kragH = 1.2; kragO = 1.2; mansH = tf + kragH;
skinneZ0 = tf + 3.4;
usbX = kortX + usbDX;
usbOpn = [13.0, 7.5];                    // USB-pluggen (med støpt hette)
usbOpnY = yB - usbH/2;
// RST
rstX = kortX + rstDX; rstZ = z0 + rstDZ;
rstHull = 1.6;
// spydet: lomme bak til høyre
spydS = 5.2; lommeS = 5.4; lommeH = 12; spydL = 45;
lommeX = t + Wi - lommeS; lommeY = t + Di - lommeS;

// ---------- hjelpere ----------
module rrect(w, h, r) { translate([r, r]) offset(r) square([w - 2*r, h - 2*r]); }
module i_y(y0, h) { translate([0, y0 + h, 0]) rotate([90, 0, 0]) linear_extrude(h) children(); }   // 2D i x–z → y0 … y0+h
module profil_kropp() {   // sett forfra: runde hjørner nede, men 45° helt nederst (printes uten støtte)
  hull() {
    for (x = [R, W - R]) translate([x, R]) circle(R);
    for (x = [R*(2 - sqrt(2)), W - R*(2 - sqrt(2)) - 0.01]) translate([x, 0]) square(0.01);
    translate([0, Hb - 0.01]) square([W, 0.01]);
  }
}
module profil_lokk() {
  intersection() {
    hull() { translate([0, Hb]) square([W, 0.01]); for (x = [Rl, W - Rl]) translate([x, H - Rl]) circle(Rl); }
    translate([0, Hb]) square([W, Lh]);
  }
}
// hulrommet sett ovenfra, uten skruetårnene: tetningen følger kanten av dette
module rom2d() {
  difference() {
    translate([t, t]) rrect(Wi, Di, 1);
    for (s = SKRUER) translate(s) circle(bossR);
  }
}
module ring2d(a, b) { difference() { offset(r = b) rom2d(); if (a < 0) offset(delta = a) rom2d(); else offset(r = a) rom2d(); } }
module drape(s = 1) { scale(s) union() { circle(d = 4, $fn = 32); polygon([[-1.73, 1.0], [0, 4.2], [1.73, 1.0]]); } }
module logo2d() {
  translate([W/2, Hb - 12]) text("SKJOLD", size = 4.2, font = "Inter:style=Bold", halign = "center", valign = "center", spacing = 1.25);
  translate([W/2, Hb - 23]) drape(1.6);
}

// ---------- kroppen (printes stående) ----------
module kropp() {
  difference() {
    union() {
      difference() {
        i_y(0, D) profil_kropp();
        translate([0, 0, tf]) linear_extrude(Hb) translate([t, t]) rrect(Wi, Di, 1);
      }
      // tungen rundt kanten (går opp i sporet i lokket)
      translate([0, 0, Hb - 0.01]) linear_extrude(tungeH + 0.01) ring2d(0.4, 1.4);
      // skruetårn: henger fra toppen, 45° under
      for (s = SKRUER) translate([s[0], s[1], Hb - bossL]) {
        cylinder(r = bossR, h = bossL);
        translate([0, 0, -bossR]) cylinder(r1 = 0.01, r2 = bossR, h = bossR + 0.01);
      }
      skinner_sensor();
      skinner_kort();
      // ribber som holder batteriet sideveis
      for (x = [batX0 - 1.6, batX0 + bat[0] + 0.2]) translate([x, batY0 - 0.2, tf - 0.01]) cube([1.4, t + Di - batY0 + 0.21, 25]);
      // RST: føring for bindersen (dråpeform, printes uten støtte)
      translate([rstX, t - 0.01, rstZ]) rotate([-90, 0, 0]) linear_extrude(rstFor()) draape_hull(2.0);
      // lomme for spydet (lukket oppe)
      translate([lommeX - 1.2, lommeY - 1.2, 0]) cube([lommeS + 1.2 + 0.01, lommeS + 1.2 + 0.01, lommeH + 1.2]);
    }
    // skruehull (bare i tårnene)
    for (s = SKRUER) translate([s[0], s[1], Hb - 10]) cylinder(d = pilot, h = 12, $fn = 16);
    // mansjettåpningen og USB-åpningen i bunnen
    translate([senX, senY0 + senT/2, -1]) linear_extrude(tf + 2) offset(1) square([mOpn[0] - 2, mOpn[1] - 2], center = true);
    translate([usbX, usbOpnY, -1]) linear_extrude(tf + 2) offset(1.5) square([usbOpn[0] - 3, usbOpn[1] - 3], center = true);
    // RST-hullet
    translate([rstX, -1, rstZ]) rotate([-90, 0, 0]) cylinder(d = rstHull, h = 1 + t + rstFor() + 0.5, $fn = 20);
    // lommen for spydet
    translate([lommeX, lommeY, -1]) cube([lommeS, lommeS, lommeH + 1]);
    // SKJOLD og dråpen felt 0,5 mm inn i forsiden (gull)
    translate([0, 0.5, 0]) rotate([90, 0, 0]) linear_extrude(1) logo2d();
  }
}
function rstFor() = yB - rstH - 0.8 - t;   // føringen slutter 0,8 mm foran knappen
module draape_hull(r) {   // sirkel med spiss nedover (sett forfra): 45°
  // etter rotate([-90,0,0]) peker lokal +y nedover (−z), så spissen tegnes mot +y
  hull() { circle(r); translate([0, r*sqrt(2)]) square(0.01, center = true); }
}
module logo() { translate([0, 0.5, 0]) rotate([90, 0, 0]) linear_extrude(0.5) logo2d(); }

// skinner for sensorkortet (kanten går 1,0 mm inn i hver skinne), 45° under så de printes uten støtte
module skinner_sensor() {
  dyp = senY0 + senT + 1.2 - t;
  for (k = [[senX0 - 2.0, 0], [senX0 + senB - 1.0, 1]]) translate([k[0], t - 0.01, 0])
    difference() {
      hull() {
        translate([0, 0, skinneZ0]) cube([3.0, 0.01, tf + senInn - 2 - skinneZ0]);
        translate([0, 0, skinneZ0 + dyp]) cube([3.0, dyp, tf + senInn - 2 - skinneZ0 - dyp]);
      }
      translate([k[1] ? -0.01 : 1.8, senY0 - t - 0.2, 0]) cube([k[1] ? 1.21 : 2.21, senT + 0.4, 50]);
    }
}
// skinner for LOLIN32-kortet: kortet skyves ned ovenfra og står på bakkjeften. Framkjeften starter over
// batterikontakten. Med stiftlister er kjeftene smalere (pinnene står 1,27 mm inn fra kanten).
// Framkjeften til venstre må gå fri av batterikontakten når kortet skyves ned (den står nær kanten): den blir
// smalere, eller bare en føring. Fest gjerne kortet med en dråpe varmlim i tillegg.
kjeft = stifter ? 0.5 : 0.8;
kjeftV = max(0, min(kjeft, kortB/2 + phDX - phB/2 - 0.3));
module skinner_kort() {
  for (s = [0, 1]) {
    xa = s ? x0 + kortB + 0.2 : x0 - 1.5;   // ryggen (fra frontveggen)
    xj = s ? x0 + kortB - kjeft : x0 - 1.5; // kjeftene
    jb = 1.5 + kjeft;
    translate([xa, t - 0.01, tf - 0.01]) cube([1.3, yB + kortT + 1.3 - t + 0.01, kortL + z0 - tf - 1]);
    // framkjeften
    translate([xj, yB - 1.2, z0 + phL + 1]) cube([s ? jb : 1.5 + kjeftV, 1.2, kortL - phL - 2]);
    // bakkjeften (ikke med stiftlister: der holder batteriet kortet)
    if (!stifter) translate([xj, yB + kortT + 0.3, tf - 0.01]) cube([jb, 1.0, kortL + z0 - tf - 1]);
    // stopp under kortet
    translate([xj, yB, tf - 0.01]) cube([jb, kortT + 0.31, z0 - tf + 0.01]);
  }
}

// ---------- lokket (printes stående: undersiden ned) ----------
module lokk() {
  difference() {
    i_y(0, D) profil_lokk();
    // sporet for tungen og pakningen
    translate([0, 0, Hb - 0.01]) linear_extrude(sporD + 0.01) ring2d(-0.2, 2.0);
    // skruehull med forsenkning
    for (s = SKRUER) translate([s[0], s[1], Hb - 1]) {
      cylinder(d = klar, h = Lh + 2, $fn = 16);
      translate([0, 0, 1 + Lh - 1.4]) cylinder(d1 = klar, d2 = hodeD + 0.4, h = 1.41, $fn = 24);
    }
  }
}
// pakningen (TPU 95A): fot i bunnen av sporet (øverst) + en leppe 0,5 mm som tungen bøyer 0,4 mm
module pakning() {
  translate([0, 0, Hb + sporD - pakFot]) linear_extrude(pakFot) ring2d(-0.1, 1.9);
  translate([0, 0, Hb + tungeH - 0.4]) linear_extrude(sporD - pakFot - tungeH + 0.4 + 0.01) ring2d(0.9 - pakLeppe/2, 0.9 + pakLeppe/2);
}

// ---------- TPU-mansjett rundt sensoren (som i Skjold Jord) ----------
module mansjett() {
  translate([senX, senY0 + senT/2, 0]) difference() {
    union() {
      linear_extrude(mansH) offset(1) square([mOpn[0] + 0.3 - 2, mOpn[1] + 0.3 - 2], center = true);
      translate([0, 0, tf + 0.01]) linear_extrude(kragH) offset(1) square([mOpn[0] + 2*kragO - 2, mOpn[1] + 2*kragO - 2], center = true);
    }
    translate([0, 0, -1]) linear_extrude(mansH + 5) square([senB - 0.2, senT - 0.2], center = true);
  }
}

// ---------- TPU-plugg for USB (som i Skjold Jord) ----------
module plugg() {
  translate([usbX, usbOpnY, 0]) {
    translate([0, 0, 0.3]) linear_extrude(tf - 0.3) offset(1.5) square([usbOpn[0] + 0.3 - 3, usbOpn[1] + 0.3 - 3], center = true);
    translate([0, 0, -0.8]) linear_extrude(1.1) offset(1.5) square([usbOpn[0] + 2 - 3, usbOpn[1] + 2 - 3], center = true);
    translate([-usbOpn[0]/2 - 9.5, -2, -0.8]) cube([9, 4, 0.8]);   // fliken du drar i (mot venstre, unna spydet)
  }
}

// ---------- TPU-propp for RST-hullet ----------
module propp() {
  translate([rstX, 0, rstZ]) rotate([-90, 0, 0]) {
    translate([0, 0, -0.8]) cylinder(d = 5, h = 0.8);
    cylinder(d = rstHull + 0.3, h = t - 0.4, $fn = 20);
  }
}

// ---------- spydet (printes liggende) ----------
module spyd() {   // montert: opp i lommen, spissen ned. Venstre side (x) er flat (den ligger på plata)
  translate([lommeX + (lommeS - spydS)/2, lommeY + (lommeS - spydS)/2, lommeH - 0.3])
    mirror([0, 0, 1]) hull() {
      cube([spydS, spydS, lommeH - 0.3 + spydL - 8]);
      translate([0, spydS/2 - 0.4, lommeH - 0.3 + spydL - 0.8]) cube([0.8, 0.8, 0.8]);
    }
}

// ---------- referansedeler (for sjekken og bildene) ----------
// sv: hvor langt delen trekkes opp (sjekker at den kan settes ned ovenfra)
module sensorkort(sv = 0) {
  translate([senX0, senY0, tf + 1.4 - 68]) cube([senB, senT, 98 + sv]);
  translate([senX0 + 6, senY0 - 3.0, tf + senInn - 18]) cube([11, 3.0, 14 + sv]);          // komponentene (555, motstander)
  translate([senX - 5, senY0 - 4.5 + 0.01, tf + senInn - 6.0]) cube([10, 4.5, 6.0 + sv]);  // JST-PH 3 p, stående (forsiden)
  translate([senX - 4, senY0 - 4.0, tf + senInn]) cube([8, 3.5, 8 + sv]);                  // pluggen og ledningene opp
}
module kort(sv = 0) {
  translate([x0, yB, z0]) cube([kortB, kortT, kortL + sv]);
  translate([kortX - modB/2, yB - modH, z0 + kortL - modL]) cube([modB, modH, modL + sv]);       // ESP32-modulen
  translate([usbX - usbB/2, yB - usbH, z0 - usbUt]) cube([usbB, usbH, usbL + sv]);              // USB
  translate([kortX + phDX - phB/2, yB - phH, z0]) cube([phB, phH, phL + sv]);                   // batterikontakten
  translate([rstX - 1.75, yB - rstH, rstZ - 2]) cube([3.5, rstH, 4 + sv]);                       // RST
  translate([kortX - 5, yB - 1.5, z0 + 12]) cube([10, 1.5, 8 + sv]);                             // CH340 og regulatoren
  translate([x0 + 2.6, yB + kortT, z0]) cube([kortB - 5.2, 0.8, kortL + sv]);                    // loddepunkter bak (ikke langs kantene)
  if (stifter) for (x = [x0, x0 + kortB - 2.54]) {
    translate([x, yB + kortT, z0 + 2]) cube([2.54, stiftL, 33 + sv]);                           // plast og lange pinner bak
    translate([x + 0.95, yB - 2.5, z0 + 2]) cube([0.64, 2.5, 33 + sv]);                         // korte pinner fram
  }
}
module batteri(sv = 0) { translate([batX0, batY0, batZ0]) cube([bat[0], bat[1], bat[2] + sv]); }
// pluggene i bruk: batteripluggen (med ledninger som bøyes) og en USB-kabel med støpt hette (12 × 6,5 mm)
module phplugg() { translate([kortX + phDX - phB/2, yB - phH + 1.0, z0 - 8]) cube([phB, phH - 1.0, 8]); }
module usbkabel() {
  translate([usbX - 6, usbOpnY - 3.25, -25]) cube([12, 6.5, 25 + z0 - usbUt - 0.01]);
}
module binders() { translate([rstX, -10, rstZ]) rotate([-90, 0, 0]) cylinder(d = 1.0, h = 10 + yB - rstH - 0.01, $fn = 12); }

// ---------- utskrift ----------
module legg(z) { translate([0, 0, -z]) children(); }
if (part == "kropp") kropp();
else if (part == "logo") logo();
else if (part == "lokk") legg(Hb) lokk();
else if (part == "pakning") translate([0, 0, Hb + sporD]) mirror([0, 0, 1]) pakning();   // foten ned
else if (part == "mansjett") translate([0, 0, mansH]) mirror([0, 0, 1]) mansjett();     // kragen ned
else if (part == "plugg") translate([0, 0, 0.8]) plugg();
else if (part == "propp") translate([0, 0, 0.8]) rotate([90, 0, 0]) translate([0, 0, 0]) propp();   // hodet ned
else if (part == "spyd") rotate([0, -90, 0]) translate([-lommeX - (lommeS - spydS)/2, 0, 0]) spyd();   // flat side ned
else if (part == "A_kropp") kropp();
else if (part == "A_logo") logo();
else if (part == "A_lokk") lokk();
else if (part == "A_pakning") pakning();
else if (part == "A_mansjett") mansjett();
else if (part == "A_plugg") plugg();
else if (part == "A_propp") propp();
else if (part == "A_spyd") spyd();
else if (part == "A_sensor") sensorkort();
else if (part == "A_kort") kort();
else if (part == "A_batteri") batteri();
else if (part == "A_phplugg") phplugg();
else if (part == "A_usbkabel") usbkabel();
else if (part == "A_binders") binders();
else if (part == "A_sensor_sveip") sensorkort(80);
else if (part == "A_kort_sveip") kort(80);
else if (part == "A_batteri_sveip") batteri(80);
else if (part == "samlet" || part == "eksplodert" || part == "inni") {
  e = part == "eksplodert" ? 14 : 0;
  color([0.18, 0.18, 0.19]) kropp(); color([0.85, 0.62, 0.25]) logo();
  if (part != "inni") {
    color([0.24, 0.24, 0.25]) translate([0, 0, 2.2*e]) lokk();
    color([0.29, 0.50, 0.72]) translate([0, 0, 1.3*e]) pakning();
  }
  color([0.29, 0.50, 0.72]) { translate([0, 0, e/2]) mansjett(); translate([0, 0, -e]) plugg(); translate([0, -e, 0]) propp(); }
  color([0.22, 0.22, 0.23]) translate([0, 0, -e]) spyd();
  color([0.08, 0.3, 0.12]) translate([0, 0, -e]) sensorkort();
  color([0.08, 0.15, 0.35]) translate([0, 0, e]) kort();
  color([0.65, 0.68, 0.72]) translate([0, 0, 1.6*e]) batteri();
}
echo(str("MÅL: ", W, " × ", D, " × ", H, " mm (b × d × h), innvendig ", Wi, " × ", Di));

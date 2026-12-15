// =====================================================================
// Skjold Lab – rutenett-skap for kjøpte Raaco-skuffer, med LED over hver rad
// =====================================================================
// Kjøp skuffene (Cocraft/Raaco sortimentskap med 60 skuffer, Raaco 150-01-typen)
// og print bare rammen. Bare skuffene brukes, ikke metallskapet.
//
// PRINSIPP (som en ferdig testet skuffmodell brukeren har printet):
// Hver modul printes LIGGENDE PÅ RYGGEN med åpningene opp. Dybden er
// printhøyden, og tverrsnittet er det samme i nesten hvert lag:
//   - en hel, tynn bakvegg nederst på plata (flat og stabil start),
//   - en hel ytterramme (sider, bunn og topp) i hele dybden,
//     sidene er halvparten av en skillevegg, så kolonnene står likt over
//     modulskjøtene og etasjene kan forskyves som murstein,
//   - inni: bare korte «kryss» der veggene møtes. Den vannrette armen er
//     skinna skuffen glir på, den loddrette styrer skuffen i siden,
//   - en hel frontramme ytterst, som går over i kryssene med 45°
//     (ingen broer, ingen overheng over 45°),
//   - foran den (standard): en LED-skjerm over hver rad med stripa limt under,
//     eller med skuff_i_flukt: et spor for LED-stripa i båndet over hver rad, så
//     skuffronten står i flukt med fronten og bare håndtaket stikker ut.
// Ingen øyer, ingen support, få og store sammenhengende flater per lag.
//
// Koordinater i hver modul (= printretning):
//   x = bredde (venstre -> høyre), y = høyde i skapet (gulv -> tak),
//   z = dybde fra bakveggen (z = 0 på plata) mot fronten (opp i printen).
// Rad 1 er øverst og kolonne 1 til venstre, som i Skjold Lab.
//
//   openscad -o modul_x0_y0.stl -D 'del="modul"' -D modul_x=0 -D modul_y=0 skjoldlab_rutenett.scad
//   openscad -o stor_skuff.stl  -D 'del="stor_skuff"' skjoldlab_rutenett.scad
//   openscad -o oversikt.png    -D 'del="oversikt"' skjoldlab_rutenett.scad
// Konsollen skriver SKJOLDLAB-MODUL / -DEL / -NETT / -LED / -RUTENETT;
// eksporter.sh --rutenett og pakk_rutenett.py leser dem.
//
// VIKTIG: Skuffmålene er fra README (ikke målt på en ekte skuff ennå).
// Mål én Raaco-skuff og hylla, og print prøvedelene (del="prove_modul",
// "prove_skjot" og én "stor_skuff") før du printer alt.
// =====================================================================

/* [Del] */
del = "oversikt"; // [oversikt, modul, prove_modul, prove_skjot, stor_skuff, stor_skuff_x2, elskuff, kanal_list, kanal_list_bunn, kabelklemme, kabelklemme_x6, snitt]
// Kolonne av moduler (0 = venstre)
modul_x = 0;
// Etasje av moduler (0 = nederst)
modul_y = 0;
// Vis skuffer i oversikten
vis_skuffer = true;

/* [Hylla (mål selv!)] */
hylle_bredde = 560;
hylle_hoyde = 760;
hylle_dybde = 320;
// Luft mot hyllekantene
klaring = 3;

/* [Raaco-skuffen (mål selv!)] */
// Bredde på skuffen
raaco_b = 55;
// Høyde på skuffen foran
raaco_h = 40;
// Høyde over leppa bak (den høyeste delen av skuffen)
raaco_lepp_h = 42;
// Lengde med håndtak
raaco_l = 153;
// Hvor langt håndtaket stikker ut foran skuffkroppen (anslag)
raaco_grep = 7;
// Luft på hver side av skuffen
luft_b = 1.0;
// Luft over leppa (under LED-stripa)
luft_h = 1.0;
// Luft bak skuffen
luft_d = 1.0;

/* [Front] */
// true (standard fra 15.12.2026): skuffronten flukter med fronten, LED-sporet ligger i båndet og kabelkanalen
// er bygd inn i ytterveggene (148,6 mm). Hele hylla printes slik.
// false: den første utgaven, der LED-skjermen stikker 15 mm fram (163,6 mm) og kanalene er lister som limes på.
// De to utgavene passer ikke sammen (bolter, dybde og front).
skuff_i_flukt = true;

/* [Oppsett] */
kolonner = 9;
rader = 16;
// Forskyv modulskjøtene i annenhver etasje (murforband): hver modul boltes til to moduler under,
// så skapet henger sammen uten bolter mellom moduler side om side
forskyv = true;
// Hvor mange kolonner skjøtene flyttes i annenhver etasje
forskyv_kol = 1;
// Store printede skuffer 2 x 1 (like brede som to rom + veggen), nederst, fra venstre
store_skuffer = 10;
// Kolonner og rader per modul (0 = så mange som får plass på printeren)
modul_kolonner = 3;
modul_rader = 4;
// Kabelkanal på utsiden av ytterveggen på begge sider: all LED-kabling går inni skapet (lukket mot hylleveggen
// og forfra), og skapet står midt i hylla. Ingen hull i hylla. Uten kanal gjelder kabel_side under.
// Med skuff_i_flukt er kanalen bygd inn i modulene. Ellers er den egne lister (kanal_list) som limes på
// utsiden av modulene, så moduler som alt er printet kan brukes.
kabelkanal = true;
// Fri bredde i kanalen og ytterveggen utenfor den
kanal_b = 4.2;
kanal_vegg = 0.8;
// Elektronikken (ESP32, nivåskifter, DC-inntak) i en egen skuff i den nederste store plassen til venstre.
// Strømledningen går ut bak. LED-kabelen går gjennom et vindu i sideveggen inn i kanalen (skuff_i_flukt),
// eller ut bak og inn nederst i venstre kanalliste bakfra (standard).
elskuff = true;
// Uten kabelkanal: hvor ledningene går (spalten mot hylleveggen). «begge»: skapet står midt i hylla med en spalte på hver side,
// og LED-radene kobles som en slange (annenhver rad baklengs), så hvert datahopp mellom radene blir bare noen cm.
kabel_side = "begge"; // [begge, venstre, hoyre]
// Minste spalte for ledninger mellom skapet og hylleveggen (per side med spalte)
kabelrom_min = 6;

/* [Rutenettet] */
// Skinna skuffen glir på
hylle_t = 1.6;
// Sideveggene i hver modul. To moduler inntil hverandre = én skillevegg (2 x side_t)
side_t = 1.6;
// Bunnen i hver modul (skinnene), her sitter bolthodene til etasjeskjøten
bunn_t = 3.2;
// Tynn hel hud i bunnen og toppen av modulen (lukker ramma). 0 = auto: 1,0 mm (som M01/M02),
// eller 0,8 mm med skuff_i_flukt (der den innebygde kanalen gjør modulene tyngre)
hud_mm = 0;
hud_t = hud_mm > 0 ? hud_mm : skuff_i_flukt ? 0.8 : 1.0;
// Bakvegg (første lag på plata)
bak_t = 1.6;
// Lettende vindu i bakveggen bak hver skuff (kanten er skuffstopp)
bak_vindu = true;
bak_kant = 7;
// Hel frontramme ytterst (med skuff_i_flukt blir den dypere, så LED-sporet ligger i den)
front_t = 6;
// Skinne under skuffkanten, målt fra veggen
skinne_b = 6;
// Skinnene i bunnen og toppen av modulen, der boltene sitter
bolt_skinne_b = 10;
// Styring i siden: høyden på de loddrette armene i kryssene
stag_h = 8;
// Tykkelse på de loddrette armene (frontramma har hele vegg_t)
stag_t = 2.0;
// Tynn hel hud øverst i hvert gulv, så skinnene under Raaco-skuffene (1–2 mm) glir på en flat
// flate og ikke hekter seg i vinduene mellom skinnene. 0 = bare skinner som i originalen
hylle_hud = 0.8;

/* [LED-stripe] */
// LED-er per meter (60 -> 16,667 mm, som resten av Skjold Lab)
led_per_m = 60;
// Stripebredde
led_b = 10; // [10, 12]
// Tykkelse med LED (bar IP30-stripe ca. 2 mm)
led_tykk = 2.0;
// Skjermen (eller taket i sporet) stripa limes under
led_plate_t = 1.2;
// Lepp foran som skjermer LED-ene mot øynene
led_lepp = true;
lepp_t = 1.2;
// Bakkanten på LED-sporet (sporet er led_b + 0,4 mm bredt mellom denne og leppa)
spor_t = 1.2;

/* [Etasjeskjøter (M3 x 4 linsehode + M3-mutter)] */
bolt_d = 3.4;
hode_d = 6.4;
hode_dybde = 2.0;
// Mutter M3: 5,5 mm nøkkelvidde + toleranse (presses inn)
mutter_s = 5.8;
mutter_dybde = 2.6;
// Bolter i hver kolonne: én midt i dybden (så langt fra bakveggen) og én foran (så langt inn fra skuffronten).
// 0 = auto: 12 mm (som M01/M02), eller 26 mm med skuff_i_flukt (bak LED-sporet)
bolt_z_bak = 70;
bolt_z_front_mm = 0;
bolt_z_front = bolt_z_front_mm > 0 ? bolt_z_front_mm : skuff_i_flukt ? 26 : 12;

/* [Printer] */
// Hvilken printer delene skal passe på. «felles» = 256 x 256 x 256, som passer både Creality K2 (260)
// og Bambu Lab A1 / P1S / X1C (256), så de samme filene kan printes på begge.
printer = "felles"; // [felles, k2, bambu, egen]
// Bare med printer = "egen": byggeplate og byggehøyde (mm)
egen_byggeplate = 256;
egen_byggehoyde = 256;
byggeplate = printer == "k2" ? 260 : printer == "bambu" || printer == "felles" ? 256 : egen_byggeplate;
byggehoyde = printer == "k2" ? 260 : printer == "bambu" || printer == "felles" ? 256 : egen_byggehoyde;
assert(printer == "felles" || printer == "k2" || printer == "bambu" || printer == "egen", "printer må være \"felles\", \"k2\", \"bambu\" eller \"egen\".");
// Luft rundt delen på plata (brim)
margin = 5;

/* [Store skuffer] */
stor_vegg = 1.6;
stor_bunn = 1.2;
// Høyde (0 = samme som Raaco)
stor_h = 0;
grep_b = 46;
etikett_b = 70;
etikett_h = 12;

/* [Skjult] */
$fn = 40;
e = 0.01;

// ---------------------------------------------------------------------
// Utledede mål
// ---------------------------------------------------------------------
vegg_t = 2 * side_t;                                // skilleveggene (kryssene)
rom_b = raaco_b + 2 * luft_b;                       // 57
kol_p = rom_b + vegg_t;                             // kolonneavstand, lik over modulskjøtene
rom_h = raaco_lepp_h + luft_h;                      // 43: fri høyde under LED-stripa
lomme_h = led_tykk + 0.2;                           // plass til stripa under skjermen
band_t = max(hylle_t, led_plate_t + lomme_h);       // båndet over hver rad (3,4)
rad_p = rom_h + band_t;                             // radavstand (46,4)
skuff_l = raaco_l - raaco_grep;                     // skuffkroppen
z_d = bak_t + luft_d + skuff_l;                     // fronten av skuffkroppen
led_d = led_b + 1 + (led_lepp ? lepp_t + lomme_h : 0) + 0.6; // LED-skjermen/-sporet med kant og lepp
// Standard: skjermen foran skuffene. Flukt: sporet fremst i båndet, og modulen slutter ved skuffronten.
z_led = skuff_i_flukt ? z_d - led_d : z_d;          // bakkant av LED-sporet
dybde = skuff_i_flukt ? z_d : z_d + led_d;          // printhøyde
// Frontramma er hel herfra. Med flukt ligger LED-sporet i den: 0,3 mm under skråkanten bak sporet, så spissen
// på vinduene i båndet ikke treffer den kanten nøyaktig (to kanter som berører hverandre får CGAL til å krasje).
zf = skuff_i_flukt ? min(z_d - front_t, z_led - (band_t - hylle_t) - 0.3) : z_d - front_t;
kanal_inne = skuff_i_flukt;                         // kanalen bygd inn i modulene (ellers egne lister)
rom2_b = 2 * rom_b + vegg_t;                        // stort rom 2 x 1
led_p = 1000 / led_per_m;

function deling(n, m, i) = floor(n / m) + (i < n % m ? 1 : 0);
function sum_til(v, i) = i <= 0 ? 0 : v[i - 1] + sum_til(v, i - 1);

modul_b_maks = byggeplate - 2 * margin;
mk_auto = floor(modul_b_maks / kol_p);
mr_auto = floor((modul_b_maks - bunn_t) / rad_p);
mk = modul_kolonner > 0 ? modul_kolonner : mk_auto;
mr = modul_rader > 0 ? modul_rader : mr_auto;
nmx = ceil(kolonner / mk);
nmy = ceil(rader / mr);
nr = [for (j = [0:nmy - 1]) deling(rader, nmy, j)];      // rader per etasje (nedenfra)
// Kolonner per modul i etasje j. Annenhver etasje har skjøtene flyttet forskyv_kol kolonner mot høyre.
nk_a = [for (i = [0:nmx - 1]) deling(kolonner, nmx, i)];
grenser_a = [for (i = [1:nmx - 1]) sum_til(nk_a, i)];
grenser_b = [for (g = grenser_a) g + forskyv_kol];
nk_b = nmx < 2 ? nk_a : [for (i = [0:nmx - 1]) (i == nmx - 1 ? kolonner : grenser_b[i]) - (i == 0 ? 0 : grenser_b[i - 1])];
function nkv(j) = (forskyv && j % 2 == 1) ? nk_b : nk_a;
function kol0(j, i) = sum_til(nkv(j), i);                // første kolonne i modul (i, j)
function rad0(j) = sum_til(nr, j);                       // første rad (nedenfra) i etasje j
function etasje_av(u, j = 0) = u < sum_til(nr, j + 1) || j >= nmy - 1 ? j : etasje_av(u, j + 1);
function mb(k) = k * kol_p;
function mh(r) = bunn_t + r * rad_p;
mhv = [for (j = [0:nmy - 1]) mh(nr[j])];
total_b = kolonner * kol_p;
total_h = sum_til(mhv, nmy);
maks_k = max(concat(nk_a, nk_b));
begge = kabelkanal || kabel_side == "begge";
kanal_t = kabelkanal ? kanal_b + kanal_vegg : 0;    // kanalen utenfor sideveggen, på hver side
skap_ut = total_b + 2 * kanal_t;                    // utvendig bredde med kanalene
// Spalten mot hylleveggen, per side med spalte (med kanal: bare luft, ledningene ligger i kanalen)
kabelrom = (hylle_bredde - 2 * klaring - skap_ut) / (begge ? 2 : 1);
// «begge» og kanal: skapet står midt i hylla. Ellers skyves det mot siden uten kabler, og spalten blir på kabelsiden.
// skap_x er venstre kant av rutenettet (innenfor venstre kanal).
skap_x = begge ? (hylle_bredde - total_b) / 2 : kabel_side == "venstre" ? hylle_bredde - klaring - total_b : klaring;

// Store skuffer: par av kolonner (0-1, 2-3 …) i hver modul, fylles nedenfra og fra venstre
function par_v(j) = [for (k = nkv(j)) floor(k / 2)];
function par_i_rad(u) = sum_til(par_v(etasje_av(u)), nmx);
function par_under(u) = u <= 0 ? 0 : par_i_rad(u - 1) + par_under(u - 1);
store_maks = par_under(rader);
function stor(j, i, u, lc) = lc % 2 == 0 && lc + 1 < nkv(j)[i] && par_under(u) + sum_til(par_v(j), i) + lc / 2 < store_skuffer;
store_n = min(store_skuffer, store_maks);
// Elskuffen tar den første store plassen (nederst til venstre, inntil venstre kanal)
el_paa = elskuff && store_n > 0 && stor(0, 0, 0, 0);
store_print = store_n - (el_paa ? 1 : 0);
raaco_plasser = kolonner * rader - 2 * store_n;

// ---------------------------------------------------------------------
// Kontroll av målene
// ---------------------------------------------------------------------
assert(rom_h > raaco_lepp_h, "Rommet må være høyere enn leppa bak på skuffen, ellers låses skuffen.");
assert(band_t >= led_plate_t + led_tykk, "Båndet over raden er for tynt til LED-stripa.");
assert(2 * skinne_b < rom_b - 10, "skinne_b er for bred for rommet.");
assert(hylle_hud <= hylle_t && hylle_hud <= bunn_t - hud_t, "hylle_hud må være tynnere enn båndet og gulvet.");
assert(store_skuffer <= store_maks, str("For mange store skuffer: maks ", store_maks, " med dette oppsettet."));
assert(begge || kabel_side == "venstre" || kabel_side == "hoyre", "kabel_side må være \"begge\", \"venstre\" eller \"hoyre\".");
assert(!elskuff || el_paa, "elskuff trenger en stor skuff nederst til venstre (store_skuffer > 0).");
assert(skap_ut + (kabelkanal ? 0 : (begge ? 2 : 1) * kabelrom_min) <= hylle_bredde - 2 * klaring,
       str("Skapet er for bredt: ", skap_ut, " mm + kabelrom ", kabelkanal ? 0 : (begge ? 2 : 1) * kabelrom_min, " > ", hylle_bredde - 2 * klaring, " mm. Færre kolonner, tynnere vegger eller mindre luft_b."));
assert(total_h <= hylle_hoyde - klaring,
       str("Skapet er for høyt: ", total_h, " mm > ", hylle_hoyde - klaring, " mm. Færre rader eller mindre luft_h/band."));
assert(dybde <= hylle_dybde - klaring, "Skapet er dypere enn hylla.");
assert(dybde <= byggehoyde, str("Modulene er ", dybde, " mm høye i printen, mer enn byggehøyden."));
// Modulene ytterst får kanalen i tillegg
kt_inne = kanal_inne ? kanal_t : 0;
mod_b_maks = max([for (j = [0:nmy - 1], i = [0:nmx - 1]) mb(nkv(j)[i]) + (i == 0 ? kt_inne : 0) + (i == nmx - 1 ? kt_inne : 0)]);
assert(mod_b_maks <= modul_b_maks && max(mhv) <= modul_b_maks,
       str("En modul (", mod_b_maks, " x ", max(mhv), ") er større enn byggeplaten minus margin (", modul_b_maks, "). Sett forskyv_kol = 0, færre kolonner per modul eller smalere kanal."));
assert(min(nk_b) >= 1, "forskyv_kol er for stor: en modul i de forskjøvne etasjene blir tom.");
assert(z_d - bolt_z_front > bolt_z_bak + 20, "Boltene foran havner bak de midterste.");
assert(!skuff_i_flukt || z_d - bolt_z_front + 6 <= z_led - (band_t - hylle_t), "Boltene foran treffer LED-sporet. Øk bolt_z_front_mm.");
assert(bolt_skinne_b >= mutter_s / sqrt(3) * 2 + 1, "bolt_skinne_b er for smal til mutteren.");
assert(stag_t <= vegg_t, "stag_t kan ikke være tykkere enn vegg_t (2 x side_t).");

// ---------------------------------------------------------------------
// Konsoll: plan for eksport og pakke
// ---------------------------------------------------------------------
// LED: stripa går hele raden, fra innsiden av den ene ytterveggen til den andre. Med «begge»/kanal er
// koblingen en slange: rad 1 fra venstre, rad 2 fra høyre osv., og datahoppet tas i kanalen (spalten) der raden slutter.
// Kolonnene står med lik avstand (kol_p) over hele skapet, også over modulskjøtene.
stripe_start = skap_x + side_t;
stripe_len = total_b - 2 * side_t;
leds_per_rad = floor(stripe_len / led_p);
function kol_midt(c) = skap_x + c * kol_p + side_t + rom_b / 2;
forste_x = kol_midt(0) - stripe_start;   // = rom_b / 2
// LED-en nærmest midten av hver skuff (Skjold Lab: offsetMm = halv LED-avstand)
leds_avvik = max([for (c = [0:kolonner - 1]) let(x = kol_midt(c) - stripe_start, n = round((x - led_p / 2) / led_p)) abs(led_p / 2 + n * led_p - x)]);

echo(str("SKJOLDLAB-RUTENETT: rader=", rader, " kolonner=", kolonner, " rom=", kolonner * rader,
         " raaco=", raaco_plasser, " store=", store_n, " moduler=", nmx * nmy, " (", nmx, " x ", nmy, ")",
         " skap=", skap_ut, "x", total_h, "x", dybde, " kabelrom=", kabelrom, " kabel_side=", kabelkanal ? "kanal" : kabel_side, " flukt=", skuff_i_flukt ? 1 : 0,
         " rom_b=", rom_b, " rom_h=", rom_h, " kolonneavstand=", kol_p, " radavstand=", rad_p,
         " etasjeskjot_ekstra=", bunn_t, " moduler_a=", nk_a, " moduler_b=", nk_b));
echo(str("SKJOLDLAB-NETT: rader=", rader, " kolonner=", kolonner, " skuffavstand=", kol_p, " radavstand=", rad_p,
         " x0=", kol_midt(0), " leds=", leds_per_rad * rader, " seksjon=rutenett"));
echo(str("SKJOLDLAB-LED: Skjold Lab: ", rader, " rader x ", kolonner, " kolonner, layout ", begge ? "Serpentine" : "Samme retning", ", start 0, ", leds_per_rad,
         " per rad, drawerPitchMm ", kol_p, ", firstDrawerXmm ", forste_x,
         ", offsetMm ", round(led_p / 2 * 1000) / 1000, ", maks avvik LED-skuffmidte ", round(leds_avvik * 10) / 10, " mm, WLED Length ", leds_per_rad * rader));
for (j = [0:nmy - 1], i = [0:nmx - 1])
  echo(str("SKJOLDLAB-MODUL: nr=", j * nmx + i + 1, " del=modul modul_x=", i, " modul_y=", j,
           " x=", skap_x + kol0(j, i) * kol_p, " y=", sum_til(mhv, j), " b=", mb(nkv(j)[i]), " h=", mhv[j],
           " rader=", nr[j], " kolonner=", nkv(j)[i], " kol0=", kol0(j, i) + 1, " rad0=", rader - rad0(j) - nr[j] + 1,
           " store=", len([for (rr = [0:nr[j] - 1], lc = [0:nkv(j)[i] - 1]) if (stor(j, i, rad0(j) + rr, lc)) 1]),
           " seksjon=rutenett"));
// Store skuffer for Skjold Lab (rad 1 øverst): anker øverst til venstre, 1 rad x 2 kolonner
for (j = [0:nmy - 1], i = [0:nmx - 1], rr = [0:nr[j] - 1], lc = [0:nkv(j)[i] - 1]) if (stor(j, i, rad0(j) + rr, lc))
  echo(str("SKJOLDLAB-STOR: rad=", rader - (rad0(j) + rr), " kol=", kol0(j, i) + lc + 1, " spanR=1 spanC=2"));
echo(str("SKJOLDLAB-DEL: navn=prove_modul del=prove_modul antall=1 gruppe=prove"));
echo(str("SKJOLDLAB-DEL: navn=prove_skjot del=prove_skjot antall=1 gruppe=prove"));
echo(str("SKJOLDLAB-DEL: navn=stor_skuff del=stor_skuff antall=", store_print % 2, " gruppe=skuffer"));
echo(str("SKJOLDLAB-DEL: navn=stor_skuff_x2 del=stor_skuff_x2 antall=", floor(store_print / 2), " gruppe=skuffer"));
if (el_paa) echo(str("SKJOLDLAB-DEL: navn=elskuff del=elskuff antall=1 gruppe=led"));
if (el_paa) echo(str("SKJOLDLAB-ELSKUFF: rad=", rader, " kol=1"));
// Kanallister (uten skuff_i_flukt): én per etasje på hver side. Den nederst til venstre har hakk bak for elskuffen.
if (kabelkanal && !kanal_inne) echo(str("SKJOLDLAB-DEL: navn=kanal_list del=kanal_list antall=", 2 * nmy - (el_paa ? 1 : 0), " gruppe=beslag"));
if (kabelkanal && !kanal_inne && el_paa) echo(str("SKJOLDLAB-DEL: navn=kanal_list_bunn del=kanal_list_bunn antall=1 gruppe=beslag"));
echo(str("SKJOLDLAB-DEL: navn=kabelklemme_x6 del=kabelklemme_x6 antall=", kabelkanal ? 0 : ceil(rader / 6), " gruppe=beslag"));
bolter = (nmy - 1) * kolonner * 2;
echo(str("SKJOLDLAB-BOLTER: etasjeskjoter=", nmy - 1, " per_skjot=", kolonner * 2, " sum=", bolter,
         " (M3 x 4 linsehode ISO 7380 + M3-mutter DIN 934)"));

// ---------------------------------------------------------------------
// Hjelpere
// ---------------------------------------------------------------------
// Vindu med 45° spiss mot +z i en plate i xz-planet (tykkelse i y)
module vindu_xz(x0, x1, z0, ztopp, y0, y1) {
  w = x1 - x0;
  zs = max(z0, ztopp - w / 2);
  translate([0, y1 + e, 0]) rotate([90, 0, 0]) linear_extrude(y1 - y0 + 2 * e)
    polygon([[x0, z0 - e], [x1, z0 - e], [x1, zs], [(x0 + x1) / 2, zs + w / 2], [x0, zs]]);
}
// Vindu med 45° spiss mot +z i en plate i yz-planet (tykkelse i x)
module vindu_yz(y0, y1, z0, ztopp, x0, x1) {
  w = y1 - y0;
  zs = max(z0, ztopp - w / 2);
  translate([x0 - e, 0, 0]) rotate([90, 0, 90]) linear_extrude(x1 - x0 + 2 * e)
    polygon([[y0, z0 - e], [y1, z0 - e], [y1, zs], [(y0 + y1) / 2, zs + w / 2], [y0, zs]]);
}
// Dråpe (rundt hull med 45° tak mot +z), 2D i planet (a, z)
module drape(d) {
  r = d / 2;
  union() { circle(r = r); polygon([[-r * cos(45), r * sin(45)], [0, r * sqrt(2)], [r * cos(45), r * sin(45)]]); }
}
// Sekskant med spissen mot +z (60° tak), nøkkelvidde s
module sekskant(s) { rotate(90) circle(r = s / sqrt(3), $fn = 6); }
// Hull langs y (gjennom en plate i xz-planet) i punktet (x, z), fra y0 til y1
module hull_y(x, z, y0, y1, d) {
  translate([0, y1 + e, 0]) rotate([90, 0, 0]) linear_extrude(y1 - y0 + 2 * e) translate([x, z]) drape(d);
}
module mutter_y(x, z, y0, y1) {
  translate([0, y1 + e, 0]) rotate([90, 0, 0]) linear_extrude(y1 - y0 + 2 * e) translate([x, z]) sekskant(mutter_s);
}
// Hull langs x (gjennom en plate i yz-planet) i punktet (y, z)
module hull_x(y, z, x0, x1, d) {
  translate([x0 - e, 0, 0]) rotate([90, 0, 90]) linear_extrude(x1 - x0 + 2 * e) translate([y, z]) drape(d);
}
module mutter_x(y, z, x0, x1) {
  translate([x0 - e, 0, 0]) rotate([90, 0, 90]) linear_extrude(x1 - x0 + 2 * e) translate([y, z]) sekskant(mutter_s);
}

// ---------------------------------------------------------------------
// Én modul: k kolonner × r rader. stor_rom = [[rad, kol], …] for store 2 × 1 (venstre kolonne i paret).
// u_skjot: bolthoder i bunnen (modulen står på en annen), o_skjot: mutre i toppen (en modul står oppå).
// v_ytre/h_ytre: siden er ytterside på skapet (hel vegg). Sider mot en nabomodul får kryss og vinduer
// som skilleveggene, og en modul med en annen oppå trenger ingen hud i toppen (gulvet over lukker den).
// ---------------------------------------------------------------------
// kanal_v/kanal_h: kabelkanal utenfor venstre/høyre sidevegg. el_vindu: vindu fra elskuffen (nederst til venstre) inn i kanalen.
module modul(k, r, stor_rom = [], u_skjot = false, o_skjot = false, v_ytre = true, h_ytre = true,
             kanal_v = false, kanal_h = false, el_vindu = false) {
  W = mb(k);
  H = mh(r);
  function cx(lc) = side_t + lc * kol_p;                 // venstre kant av rom lc
  function yf(rr) = bunn_t + rr * rad_p;                 // gulvet i rad rr (overkant skinne)
  function bt(rr) = yf(rr) + rad_p;                      // overkant båndet over rad rr
  function er_stor(rr, lc) = len([for (s = stor_rom) if (s[0] == rr && s[1] == lc) 1]) > 0;
  bz = [bolt_z_bak, z_d - bolt_z_front];                 // bolter i etasjeskjøten
  bx = [for (lc = [0:k - 1]) cx(lc) + bolt_skinne_b / 2]; // én per kolonne, i venstre skinne

  difference() {
    union() {
      // Bakvegg (første lag), med vindu bak hver skuff. Kanten rundt er skuffstopp.
      difference() {
        cube([W, H, bak_t]);
        if (bak_vindu)
          for (rr = [0:r - 1], lc = [0:k - 1]) if (!(lc > 0 && er_stor(rr, lc - 1))) {
            x0 = cx(lc) + bak_kant;
            x1 = cx(lc) + (er_stor(rr, lc) ? rom2_b : rom_b) - bak_kant;
            y0 = yf(rr) + bak_kant;
            y1 = bt(rr) - hylle_t - bak_kant;
            if (x1 - x0 > 8 && y1 - y0 > 8)
              translate([x0 + 4, y0 + 4, -e]) linear_extrude(bak_t + 2 * e) offset(r = 4) square([x1 - x0 - 8, y1 - y0 - 8]);
          }
      }
      // Sidevegger i hele dybden. Standard: spor for LED-stripa i hver rad foran (under skjermen).
      // Med flukt skjæres LED-sporet gjennom dem lenger ned. Begge deler: stripa går hele raden.
      // Mot en nabomodul: vindu mellom armene, som i skilleveggene (de to sidene blir til sammen én skillevegg).
      for (x = [0, W - side_t]) difference() {
        translate([x, 0, 0]) cube([side_t, H, dybde]);
        if (!skuff_i_flukt) for (rr = [0:r - 1]) translate([x - e, yf(rr) + rom_h - e, z_d]) cube([side_t + 2 * e, lomme_h + e, dybde]);
        if (!(x == 0 ? v_ytre : h_ytre))
          for (rr = [0:r - 1]) vindu_yz(yf(rr) + stag_h, bt(rr) - hylle_t - stag_h, bak_t, zf, x, x + side_t);
      }
      // Kabelkanal utenfor sideveggen: yttervegg, bunn i bakveggen og lukket foran med 45° underside.
      // Åpen i toppen og bunnen, så kanalene i etasjene står i flukt og blir én kanal fra gulv til tak.
      for (s = [0:1]) if (s == 0 ? kanal_v : kanal_h) {
        xu = s == 0 ? -kanal_t : W + kanal_b;              // ytterveggen
        xk = s == 0 ? -kanal_b : W;                        // kanalens innside mot sideveggen
        translate([xu, 0, 0]) cube([kanal_vegg, H, z_d]);
        translate([s == 0 ? -kanal_t : W - e, 0, 0]) cube([kanal_t + e, H, bak_t]);
        translate([0, H, 0]) rotate([90, 0, 0]) linear_extrude(H)
          polygon(s == 0
            ? [[-kanal_b - e, z_d - 1.2 - kanal_b], [-kanal_b - e, z_d], [e, z_d], [e, z_d - 1.2]]
            : [[W - e, z_d - 1.2], [W - e, z_d], [W + kanal_b + e, z_d], [W + kanal_b + e, z_d - 1.2 - kanal_b]]);
      }
      // Bunn: tynn hel hud + skinner (bunn_t) under skuffkantene og veggene
      cube([W, hud_t, dybde]);
      // Skinner i hele dybden og hel frontramme, med 45° overgang mellom dem
      difference() {
        cube([W, bunn_t, z_d]);
        for (lc = [0:k - 1]) vindu_xz(cx(lc) + bolt_skinne_b, cx(lc) + rom_b - bolt_skinne_b, -1, zf, hud_t, bunn_t + e);
      }
      // Gulvet i nederste rad får samme flate hud som båndene (hylle_hud)
      if (!skuff_i_flukt) translate([0, 0, z_d - e]) cube([W, bunn_t, dybde - z_d + e]);   // terskel under LED-skjermen
      if (hylle_hud > 0) translate([0, bunn_t - hylle_hud, 0]) cube([W, hylle_hud, z_d]);
      // Bånd over hver rad: skinner (kryss) bak, hel frontramme, LED-skjerm foran
      for (rr = [0:r - 1]) {
        y1 = bt(rr);
        topp = rr == r - 1;
        sk = topp ? bolt_skinne_b : skinne_b;
        difference() {
          translate([side_t - e, y1 - hylle_t, 0]) cube([W - 2 * side_t + 2 * e, hylle_t, z_d]);
          for (lc = [0:k - 1]) vindu_xz(cx(lc) + sk, cx(lc) + rom_b - sk, bak_t, zf, y1 - hylle_t - e, y1 + e);
        }
        // Toppen av øverste etasje er lukket med en tynn hud (de andre lukkes av gulvet i etasjen over)
        // Gulvet i raden over får en flat hud (hylle_hud). Øverst i en modul med en annen oppå er gulvet i den modulen nok.
        if ((!topp && hylle_hud > 0) || (topp && !o_skjot)) translate([side_t - e, y1 - (topp ? hud_t : hylle_hud), 0]) cube([W - 2 * side_t + 2 * e, topp ? hud_t : hylle_hud, z_d]);
        // LED-skjerm foran skuffene (standard): plate under overkanten, stripa limes under den
        if (!skuff_i_flukt) translate([side_t - e, y1 - led_plate_t, z_d - e]) cube([W - 2 * side_t + 2 * e, led_plate_t, led_d + e]);
        // Bakkant på LED-sporet: stripa ligger i et spor mellom denne og leppa foran (45° under, uten support).
        // Med flukt ligger sporet i båndet over raden, fremst i frontramma, så skuffen kan stå helt fram.
        translate([side_t - e, 0, 0]) rotate([90, 0, 90]) linear_extrude(W - 2 * side_t + 2 * e)
          polygon([[y1 - led_plate_t + e, z_led - (band_t - hylle_t)], [y1 - hylle_t, z_led - (band_t - hylle_t)], [y1 - band_t, z_led],
                   [y1 - band_t, z_led + spor_t], [y1 - led_plate_t + e, z_led + spor_t]]);
        // Lepp foran som skjermer LED-ene, 45° under
        if (led_lepp) {
          translate([side_t - e, y1 - band_t, dybde - lepp_t]) cube([W - 2 * side_t + 2 * e, band_t, lepp_t]);
          translate([side_t - e, 0, 0]) rotate([90, 0, 90]) linear_extrude(W - 2 * side_t + 2 * e)
            polygon([[y1 - led_plate_t + e, dybde - lepp_t - (band_t - led_plate_t)], [y1 - led_plate_t + e, dybde - lepp_t + e],
                     [y1 - band_t, dybde - lepp_t + e]]);
        }
        // Puter rundt mutrene i toppen (der en modul står oppå), 45° under
        if (topp && o_skjot) for (x = bx, z = bz)
          translate([x - bolt_skinne_b / 2, 0, 0]) rotate([90, 0, 90]) linear_extrude(bolt_skinne_b)
            polygon([[y1 - hylle_t + e, z - 6 - (band_t - hylle_t)], [y1 - hylle_t + e, z + 6], [y1 - band_t, z + 6], [y1 - band_t, z - 6]]);
      }
      // Skillevegger: kryss bak (stag_h opp og ned fra skinna, stag_t tykke), hel vegg_t i frontramma
      for (d = [0:k - 2], rr = [0:r - 1]) if (!er_stor(rr, d)) {
        x0 = cx(d) + rom_b;
        y0 = yf(rr);
        y1 = bt(rr) - hylle_t;
        difference() {
          translate([x0, y0 - e, bak_t]) cube([vegg_t, y1 - y0 + 2 * e, z_d - bak_t]);
          vindu_yz(y0 - 1, y1 + 1, -1, zf, x0 - e, x0 + vegg_t + e);
        }
        // Armene i krysset (vinduet mellom dem har 45° spiss inn i frontramma)
        difference() {
          translate([x0 + (vegg_t - stag_t) / 2, y0 - e, 0]) cube([stag_t, y1 - y0 + 2 * e, z_d]);
          vindu_yz(y0 + stag_h, y1 - stag_h, bak_t, zf, x0, x0 + vegg_t);
        }
      }
    }
    // LED-sporet: lomme_h dypt under taket (led_plate_t), gjennom skilleveggene, så stripa går hele raden.
    // Fremst følger det 45° undersiden av leppa, så det blir ingen flate tak i printen.
    if (skuff_i_flukt) for (rr = [0:r - 1]) {
      ya = yf(rr) + rom_h - e;
      yp = bt(rr) - led_plate_t;
      // 0,3 mm under skråkanten på leppa: to nesten like skråflater får CGAL til å krasje.
      zl = dybde - lepp_t - (band_t - led_plate_t) - 0.3;
      translate([-e, 0, 0]) rotate([90, 0, 90]) linear_extrude(W + 2 * e)
        polygon([[ya, z_led + spor_t], [yp, z_led + spor_t], [yp, zl], [ya, zl + (yp - ya)]]);
    }
    // Vindu fra elskuffen inn i venstre kanal (bak i rommet, der kabelhullet i skuffen er)
    if (el_vindu) vindu_yz(yf(0) + 6, yf(0) + rom_h - 6, bak_t + 6, bak_t + 56, 0, side_t);
    // Etasjeskjøt: bolthoder forsenket i gulvet, mutre presset inn i taket på modulen under
    if (u_skjot) for (x = bx, z = bz) {
      hull_y(x, z, 0, bunn_t, bolt_d);
      hull_y(x, z, bunn_t - hode_dybde, bunn_t, hode_d);
    }
    if (o_skjot) for (x = bx, z = bz) {
      hull_y(x, z, H - band_t, H, bolt_d);
      mutter_y(x, z, H - band_t, H - band_t + mutter_dybde);
    }
  }
}

// Modul nr. (i, j) i skapet
function stor_liste(i, j) = [for (rr = [0:nr[j] - 1], lc = [0:nkv(j)[i] - 1]) if (stor(j, i, rad0(j) + rr, lc)) [rr, lc]];
module skapmodul(i, j) {
  modul(nkv(j)[i], nr[j], stor_liste(i, j), u_skjot = j > 0, o_skjot = j < nmy - 1, v_ytre = i == 0, h_ytre = i == nmx - 1,
        kanal_v = kabelkanal && kanal_inne && i == 0, kanal_h = kabelkanal && kanal_inne && i == nmx - 1,
        el_vindu = el_paa && kanal_inne && i == 0 && j == 0);
}

// ---------------------------------------------------------------------
// Stor skuff 2 × 1 (åpen boks, printes med åpningen opp)
// ---------------------------------------------------------------------
sb = rom2_b - 2 * luft_b;            // bredde
sh = stor_h > 0 ? stor_h : raaco_h;  // høyde
sl = skuff_l;                        // lengde uten grep
module stor_skuff() {
  // y = 0 er fronten, skuffen går bakover (+y). Grepet stikker ut foran (-y).
  difference() {
    union() {
      translate([0, 0, 0]) cube([sb, sl, sh]);
      // Grep øverst foran: stikker raaco_grep ut, 45° under
      translate([(sb - grep_b) / 2, 0, 0]) rotate([90, 0, 90]) linear_extrude(grep_b)
        polygon([[0, sh], [-raaco_grep, sh], [-raaco_grep, sh - 2.4], [0, sh - 2.4 - raaco_grep]]);
    }
    // Innvendig
    translate([stor_vegg, stor_vegg, stor_bunn]) cube([sb - 2 * stor_vegg, sl - 2 * stor_vegg, sh]);
    // Etikettfelt foran (0,6 mm forsenkning)
    translate([(sb - etikett_b) / 2, -e, sh - 6 - etikett_h - 4]) cube([etikett_b, 0.6 + e, etikett_h]);
  }
}
module stor_skuff_print() { translate([0, raaco_grep, 0]) stor_skuff(); }

// ---------------------------------------------------------------------
// Elskuff: stor skuff med ESP32 + 74AHCT125 på hullkort (70 × 50), DC-inntak og kabelhull bak, og kabelhakk
// i venstre side bak (rett mot vinduet inn i kanalen med skuff_i_flukt). Fronten står som de andre skuffene.
// Strømledningen og LED-kabelen går ut gjennom vinduet i bakveggen på skapet. WLED oppdateres over WiFi.
// ---------------------------------------------------------------------
el_pcb = [70, 50];
el_pcb_hull = [66, 46];
el_dc_d = 11.5;
module elskuff() {
  pcx = sb / 2; pcy = sl * 0.45;
  difference() {
    stor_skuff();
    // DC-kontakt (5,5/2,1 panel) i bakveggen
    hull_y(sb * 0.3, sh * 0.45, sl - stor_vegg, sl, el_dc_d);
    // Kabelhull bak for LED-kabelen (5 V, GND, data) til venstre kanalliste
    hull_y(sb * 0.12, sh * 0.45, sl - stor_vegg, sl, 9);
    // Kabelhakk i venstre side bak, åpent opp (LED: 5 V, GND, data)
    translate([-e, sl - 46, 12]) cube([stor_vegg + 2 * e, 36, sh]);
    // Lufting i bunnen
    for (x = [sb * 0.2 : 6 : sb * 0.8]) translate([x, sl * 0.75, -e]) cube([2.4, sl * 0.15, stor_bunn + 2 * e]);
    // Etikettfeltet trengs ikke, men får stå (skriv «Elektronikk»)
  }
  // Avstandsstykker til hullkortet (M2-skruer eller selvgjengende)
  for (dx = [-1, 1], dy = [-1, 1]) translate([pcx + dx * el_pcb_hull[0] / 2, pcy + dy * el_pcb_hull[1] / 2, 0]) difference() {
    cylinder(d = 6, h = stor_bunn + 5);
    translate([0, 0, stor_bunn]) cylinder(d = 2.2, h = 6);
  }
}
module elskuff_print() { translate([0, raaco_grep, 0]) elskuff(); }

// ---------------------------------------------------------------------
// Kanalliste: limes (eller festes med dobbeltsidig tape) på utsiden av ytterveggen, én per etasje på hver side.
// Lukket mot hylleveggen, bak og foran (der den dekker LED-sporene i sideveggen), åpen opp og ned, så listene
// blir én kanal fra gulv til tak. Printes liggende på ytterveggen: plata ned, kantene står rett opp.
// x = dybde (0 = bak), y = høyde, z = ut fra sideveggen (kantene står mot sideveggen).
// bunn: hakk bak nederst, der LED-kabelen fra elskuffen kommer inn bakfra.
// ---------------------------------------------------------------------
module kanal_list(h = mhv[0], bunn = false) {
  difference() {
    union() {
      cube([dybde, h, kanal_vegg]);                                   // ytterveggen (mot hylla)
      cube([bak_t + 0.4, h, kanal_t]);                                // kant bak (mot bakveggen)
      translate([dybde - 1.2, 0, 0]) cube([1.2, h, kanal_t]);         // kant foran (dekker LED-sporene)
      translate([dybde * 0.45, 0, 0]) cube([1.2, h, kanal_t]);        // midtkant: limflate og avstiver
    }
    // Midtkanten har gjennomgang for ledningene hver 30 mm
    for (y = [8 : 30 : h - 12]) translate([dybde * 0.45 - e, y, kanal_vegg]) cube([1.2 + 2 * e, 18, kanal_t]);
    if (bunn) translate([-e, -e, kanal_vegg]) cube([bak_t + 0.4 + 2 * e, 30, kanal_t]);
  }
}

// ---------------------------------------------------------------------
// Kabelklemme: skyves på ytterveggen foran, holder ledningene i spalten mot hylleveggen
// ---------------------------------------------------------------------
module kabelklemme() {
  g = side_t + 0.3;    // klemmer om ytterveggen (presspasning)
  k = max(3, min(5, kabelrom - 4));  // kanal for ledningene i spalten
  linear_extrude(8) {
    translate([g, 0]) square([1.6, 11.6]);                 // innerbein (inn mot skjermen)
    translate([-1.6, 0]) square([1.6, 11.6]);              // ytterbein
    translate([-1.6 - k - 1.2, 10]) square([g + 3.2 + k + 1.2, 1.6]);   // rygg
    translate([-1.6 - k - 1.2, 4]) square([1.2, 7.6]);     // krok: holder ledningene
  }
}

// ---------------------------------------------------------------------
// Oversikt (skapet i hylla, sett skrått forfra)
// ---------------------------------------------------------------------
module plassert(i, j) {
  // fra printkoordinater til hylla: X = x, Y = dybde fra fronten, Z = høyde
  translate([skap_x + kol0(j, i) * kol_p, dybde, sum_til(mhv, j)]) rotate([90, 0, 0]) skapmodul(i, j);
}
module oversikt() {
  color([0.85, 0.8, 0.7, 0.25]) difference() {
    translate([-18, -2, -18]) cube([hylle_bredde + 36, hylle_dybde + 2, hylle_hoyde + 36]);
    translate([0, -5, 0]) cube([hylle_bredde, hylle_dybde + 1, hylle_hoyde]);
  }
  for (j = [0:nmy - 1], i = [0:nmx - 1]) color((i + j) % 2 == 0 ? [0.16, 0.16, 0.17] : [0.3, 0.3, 0.32]) plassert(i, j);
  // Kanallister på utsiden av ytterveggene (uten skuff_i_flukt)
  if (kabelkanal && !kanal_inne) for (j = [0:nmy - 1], x = [skap_x - kanal_t, skap_x + total_b])
    color([0.1, 0.1, 0.11]) translate([x, 0, sum_til(mhv, j)]) cube([kanal_t, dybde, mhv[j]]);
  if (vis_skuffer) for (j = [0:nmy - 1], i = [0:nmx - 1], rr = [0:nr[j] - 1], lc = [0:nkv(j)[i] - 1]) {
    u = rad0(j) + rr;
    x = skap_x + (kol0(j, i) + lc) * kol_p + side_t + luft_b;
    z = sum_til(mhv, j) + bunn_t + rr * rad_p;
    yd = dybde - z_d;
    // Skuffronten flukter med skapet (yd = 0), håndtaket stikker raaco_grep ut foran
    if (stor(j, i, u, lc)) color(el_paa && j == 0 && i == 0 && rr == 0 && lc == 0 ? [0.4, 0.4, 0.42] : [0.85, 0.45, 0.15]) { translate([x, yd, z]) cube([sb, sl, sh]); translate([x + (sb - grep_b) / 2, yd - raaco_grep, z + sh - 2.4]) cube([grep_b, raaco_grep, 2.4]); }
    else if (!(lc > 0 && stor(j, i, u, lc - 1))) color([0.2, 0.45, 0.85]) { translate([x, yd, z]) cube([raaco_b, sl, raaco_h]); translate([x + raaco_b * 0.2, yd - raaco_grep, z + raaco_h * 0.35]) cube([raaco_b * 0.6, raaco_grep, 3]); }
  }
  // LED-stripe under hver skjerm
  for (j = [0:nmy - 1], rr = [0:nr[j] - 1])
    color([1, 0.9, 0.3]) translate([stripe_start, 1.5 + lepp_t + lomme_h, sum_til(mhv, j) + bunn_t + rr * rad_p + rom_h + 0.2]) cube([stripe_len, led_b, led_tykk]);
}

// Snitt sett fra siden gjennom midten av en kolonne (rader nedenfra, front opp)
module snitt() {
  projection(cut = true) rotate([0, 90, 0]) translate([-(side_t + rom_b * 0.3), 0, 0]) modul(2, 2, [], true, true);
}

// ---------------------------------------------------------------------
// Velg del
// ---------------------------------------------------------------------
if (del == "oversikt") oversikt();
else if (del == "modul") skapmodul(modul_x, modul_y);
else if (del == "prove_modul") modul(2, 2, [[0, 0]], u_skjot = false, o_skjot = true, kanal_v = kabelkanal && kanal_inne, el_vindu = el_paa && kanal_inne);
else if (del == "prove_skjot") modul(2, 1, [], u_skjot = true, o_skjot = false);
else if (del == "stor_skuff") stor_skuff_print();
else if (del == "elskuff") elskuff_print();
else if (del == "stor_skuff_x2") for (n = [0:1]) translate([n * (sb + 8), 0, 0]) stor_skuff_print();
else if (del == "kanal_list") kanal_list();
else if (del == "kanal_list_bunn") kanal_list(bunn = true);
else if (del == "kabelklemme") kabelklemme();
else if (del == "kabelklemme_x6") for (n = [0:5]) translate([(n % 3) * 26, floor(n / 3) * 20, 0]) kabelklemme();
else if (del == "snitt") snitt();

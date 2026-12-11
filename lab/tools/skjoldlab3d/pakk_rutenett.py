#!/usr/bin/env python3
"""Skjold Lab: pakker rutenett-skapet (skjoldlab_rutenett.scad) i printrekkefølge, med oversikt og LES-MEG.txt.

Bruk: python3 pakk_rutenett.py <eksportmappe> <utmappe> [zip-fil]
  eksportmappe – <mappe>/rutenett fra «eksporter.sh <mappe> --rutenett» (STL, 3MF, plan.log, oversikt.png)
  utmappe      – lages: 1-prove/, 2-moduler/, 3-store-skuffer/, 4-led/, 5-beslag/, oversikt.png/.svg, LES-MEG.txt
  zip-fil      – valgfri: pakker utmappa i en zip
Bare standardbiblioteket. Gram = volum × 1,27 g/cm³ × 0,95 (delene er nesten bare hele vegger).
Tid = grovt anslag fra sjekk_stl.lagregioner (K2, 0,28 mm lag). Sliceren gir fasit.
"""
import re
import shutil
import sys
import zipfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from sjekk_stl import lagregioner  # noqa: E402
from stl2_3mf import read_stl  # noqa: E402

FAKTOR = 0.95


def har_elskuff(plan):
    return any(d.get('navn') == 'elskuff' and int(float(d.get('antall', 0))) > 0 for d in plan['deler'])


def spalte_tekst(r, desimaler=0):
    """Hvor ledningsspalten er, fra kabel_side og kabelrom (per side) i SKJOLDLAB-RUTENETT."""
    mm = f'{float(r.get("kabelrom", 0)):.{desimaler}f}'.replace('.', ',')
    side = r.get('kabel_side', 'begge')
    if side == 'kanal':
        if str(r.get('flukt', '0')) == '1':
            return 'i kabelkanalene inni ytterveggene på begge sider (lukket mot hylla og forfra)'
        return 'i kanallistene på utsiden av ytterveggene på begge sider (lukket mot hylla og forfra)'
    if side == 'begge':
        return f'på begge sider (ca. {mm} mm hver)'
    return f'på {"høyre" if side == "hoyre" else "venstre"} side ({mm} mm)'


def kv(tekst):
    return dict(re.findall(r'(\w+)=("[^"]*"|\[[^\]]*\]|\S+)', tekst))


def les_plan(logg):
    plan = {'moduler': [], 'deler': [], 'store': [], 'rutenett': {}, 'led': '', 'bolter': {}}
    sett = set()
    for linje in logg.splitlines():
        m = re.search(r'(SKJOLDLAB-[A-Z]+): ([^"]*)', linje)
        if not m or m.group(0) in sett:
            continue
        sett.add(m.group(0))
        tag, rest = m.groups()
        if tag == 'SKJOLDLAB-MODUL':
            plan['moduler'].append(kv(rest))
        elif tag == 'SKJOLDLAB-DEL':
            plan['deler'].append(kv(rest))
        elif tag == 'SKJOLDLAB-STOR':
            plan['store'].append(kv(rest))
        elif tag == 'SKJOLDLAB-RUTENETT':
            plan['rutenett'] = kv(rest)
        elif tag == 'SKJOLDLAB-LED':
            plan['led'] = rest.replace('Skjold Lab: ', '')
        elif tag == 'SKJOLDLAB-BOLTER':
            plan['bolter'] = kv(rest)
    plan['moduler'].sort(key=lambda d: int(d['nr']))
    return plan


def mal(stl):
    tris = read_stl(stl.read_bytes())
    vol = abs(sum((a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6.0
                  for a, b, c in tris)) / 1000.0
    _, regioner, _, timer = lagregioner(tris)
    return vol * 1.27 * FAKTOR, timer, regioner


def kopier(src, mappe, nytt):
    mappe.mkdir(parents=True, exist_ok=True)
    for ext in ('.stl', '.3mf'):
        s = src.with_suffix(ext)
        if s.exists():
            shutil.copy2(s, mappe / f'{nytt}{ext}')


def svg(plan, ut):
    r = plan['rutenett']
    W, H = float(r['skap'].split('x')[0]), float(r['skap'].split('x')[1])
    rader, kol = int(r['rader']), int(r['kolonner'])
    kp, rp = float(r['kolonneavstand']), float(r['radavstand'])
    m = 50
    x0 = min(float(mo['x']) for mo in plan['moduler'])
    Y = lambda y, h: m + (H - y - h)  # y fra gulvet → svg-y
    o = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W + 2 * m} {H + 2 * m + 70}" font-family="Helvetica, Arial, sans-serif">',
         '<rect width="100%" height="100%" fill="#FBF8F1"/>',
         f'<text x="{m}" y="28" font-size="18" font-weight="700" fill="#1b1a17">Skjold Lab – rutenett for Raaco-skuffer, sett forfra ({W:.0f} × {H:.0f} mm)</text>']
    store = {(int(s['rad']), int(s['kol'])) for s in plan['store']}
    for mo in plan['moduler']:
        mx, my, b, h = float(mo['x']) - x0, float(mo['y']), float(mo['b']), float(mo['h'])
        rr, kk = int(mo['rader']), int(mo['kolonner'])
        rad_ovst = int(mo['rad0'])           # Skjold Lab-rad (1 øverst) for øverste rad i modulen
        kol0 = int(mo['kol0'])
        o.append(f'<rect x="{m + mx:.1f}" y="{Y(my, h):.1f}" width="{b:.1f}" height="{h:.1f}" fill="#2b2b2e" stroke="#1b1a17" stroke-width="2"/>')
        for i in range(rr):              # i = 0 nederst i modulen
            srad = rad_ovst + rr - 1 - i
            yy = my + 3.2 + i * rp
            o.append(f'<line x1="{m + mx + 2:.1f}" y1="{Y(yy + rp - 3, 0):.1f}" x2="{m + mx + b - 2:.1f}" y2="{Y(yy + rp - 3, 0):.1f}" stroke="#FFD34D" stroke-width="2"/>')
            c = 0
            while c < kk:
                skol = kol0 + c
                stor = (srad, skol) in store
                w = (2 if stor else 1) * kp - 3.2
                o.append(f'<rect x="{m + mx + 1.6 + c * kp + 1:.1f}" y="{Y(yy, rp - 4.4):.1f}" width="{w - 2:.1f}" height="{rp - 4.4:.1f}" rx="3" '
                         f'fill="{"#D9822B" if stor else "#3A6FD8"}"/>')
                c += 2 if stor else 1
        cx, cy = m + mx + b / 2, Y(my, h) + h / 2
        o.append(f'<circle cx="{cx:.1f}" cy="{cy:.1f}" r="24" fill="#FBF8F1" opacity=".92"/><text x="{cx:.1f}" y="{cy + 7:.1f}" font-size="19" '
                 f'font-weight="700" text-anchor="middle" fill="#1b1a17">M{int(mo["nr"]):02d}</text>')
    for c in range(kol):
        o.append(f'<text x="{m + 1.6 + (c + 0.5) * kp:.1f}" y="{m - 8}" font-size="12" text-anchor="middle" fill="#8f897c">{c + 1}</text>')
    o.append(f'<text x="{m}" y="{H + m + 26}" font-size="13" fill="#1b1a17">M01 … = printrekkefølge (nederst først). Blått = Raaco-skuff, oransje = stor printet skuff 2 × 1. '
             'Gul linje = LED-stripe.</text>')
    o.append(f'<text x="{m}" y="{H + m + 46}" font-size="13" fill="#1b1a17">Kolonne 1 til venstre, rad 1 øverst (som i Skjold Lab). Ledningene går i spalten '
             f'mot hylleveggen {spalte_tekst(r)}.</text>')
    o.append('</svg>')
    (ut / 'oversikt.svg').write_text('\n'.join(o), encoding='utf-8')


def main():
    if len(sys.argv) < 3:
        print(__doc__, file=sys.stderr)
        return 2
    src, ut = Path(sys.argv[1]), Path(sys.argv[2])
    logg = (src / 'plan.log').read_text(encoding='utf-8', errors='replace')
    plan = les_plan(logg)
    if not plan['moduler']:
        print('Fant ingen SKJOLDLAB-MODUL-linjer i plan.log', file=sys.stderr)
        return 1
    if ut.exists():
        shutil.rmtree(ut)
    ut.mkdir(parents=True)
    rader, mangler = [], []

    def legg(gruppe, fil, nytt, antall, merknad):
        stl = src / f'{fil}.stl'
        if not stl.exists():
            mangler.append(fil)
            return
        g, t, reg = mal(stl)
        kopier(stl, ut / gruppe, nytt)
        rader.append((gruppe, nytt, antall, g, t, reg, merknad))

    legg('1-prove', 'prove_modul', '1_prove_modul', 1, '2 × 2 rom: én stor skuff nederst og to Raaco-rom, mutre i toppen')
    legg('1-prove', 'prove_skjot', '2_prove_skjot', 1, '2 × 1 rom som boltes oppå prøvemodulen (etasjeskjøten)')
    legg('1-prove', 'stor_skuff', '3_stor_skuff', 1, 'én stor skuff 2 × 1 til prøve (blir reserve)')
    for mo in plan['moduler']:
        nr = int(mo['nr'])
        k0, kk = int(mo['kol0']), int(mo['kolonner'])
        r_ovst, rr = int(mo['rad0']), int(mo['rader'])
        navn = f'M{nr:02d}_etasje{int(mo["modul_y"]) + 1}_kol{k0}-{k0 + kk - 1}'
        st = int(mo.get('store', 0))
        legg('2-moduler', f'modul_x{mo["modul_x"]}_y{mo["modul_y"]}', navn, 1,
             f'{float(mo["b"]):.0f} × {float(mo["h"]):.0f} mm, rad {r_ovst}–{r_ovst + rr - 1}, kolonne {k0}–{k0 + kk - 1}'
             + (f', {st} store' if st else ''))
    antall = {d['navn']: int(float(d.get('antall', 1))) for d in plan['deler']}
    if antall.get('stor_skuff_x2', 0):
        legg('3-store-skuffer', 'stor_skuff_x2', 'stor_skuff_x2', antall['stor_skuff_x2'], 'to store skuffer per plate')
    if antall.get('stor_skuff', 0):
        legg('3-store-skuffer', 'stor_skuff', 'stor_skuff', antall['stor_skuff'], 'én stor skuff')
    if antall.get('elskuff', 0):
        legg('4-led', 'elskuff', 'elskuff', 1, 'ESP32 + nivåskifter i den store plassen nederst til venstre, DC-inntak bak')
    else:
        legg('4-led', 'elboks', 'elboks', 1, 'ESP32 + nivåskifter + sikring (fra skjoldlab_ledvegg.scad)')
        legg('4-led', 'elboks_lokk', 'elboks_lokk', 1, 'lokk til elboksen')
    if antall.get('kanal_list', 0):
        legg('5-beslag', 'kanal_list', 'kanal_list', antall['kanal_list'],
             'kabelkanal, limes på utsiden av ytterveggen (én per etasje på hver side)')
    if antall.get('kanal_list_bunn', 0):
        legg('5-beslag', 'kanal_list_bunn', 'kanal_list_bunn', antall['kanal_list_bunn'],
             'nederst til venstre, med hakk bak der LED-kabelen fra elskuffen kommer inn')
    if antall.get('kabelklemme_x6', 0):
        legg('5-beslag', 'kabelklemme_x6', 'kabelklemme_x6', antall['kabelklemme_x6'], '6 klemmer per plate, holder ledningene i spalten')
    for f in ('oversikt.png',):
        if (src / f).exists():
            shutil.copy2(src / f, ut / f)
    svg(plan, ut)

    # Prøveskuffen telles ikke i summen (de 10 store ligger i 3-store-skuffer)
    r = plan['rutenett']
    store_n = int(r.get('store', 0))
    sum_g = sum(g * a for gr, _, a, g, *_ in rader if gr != '1-prove') + sum(g for gr, n, a, g, *_ in rader if gr == '1-prove' and 'skuff' not in n)
    sum_t = sum(t * a for gr, _, a, g, t, *_ in rader if gr != '1-prove') + sum(t for gr, n, a, g, t, *_ in rader if gr == '1-prove' and 'skuff' not in n)
    mod_g = sum(g for gr, _, a, g, *_ in rader if gr == '2-moduler')
    mod_t = sum(t for gr, _, a, g, t, *_ in rader if gr == '2-moduler')
    bolter = plan['bolter']

    L = []
    w = L.append
    w('SKJOLD LAB – RUTENETT FOR RAACO-SKUFFER (skjoldlab_rutenett.scad)')
    w('=' * 66)
    w('')
    w('Du kjøper skuffene og printer bare rammen. Rammen er et rutenett av tynne vegger')
    w('som printes liggende på ryggen med åpningene opp, samme tverrsnitt i nesten hvert')
    w('lag: hel bakvegg på plata, korte kryss inni (skinner og styringer) og hel frontramme')
    el = har_elskuff(plan)
    flukt = str(r.get('flukt', '0')) == '1'   # skuff_i_flukt: LED-spor i båndet, ellers skjerm foran
    if flukt:
        w('foran, med et LED-spor over hver rad. Skuffronten flukter med fronten, bare håndtaket')
        w('stikker ut. Ingen support, ingen øyer, ingen lange broer.')
    else:
        w('foran, og en LED-skjerm over hver rad som stikker 15 mm fram foran skuffene.')
        w('Ingen support, ingen øyer, ingen lange broer.')
    w('')
    w(f'Skapet: {r.get("rader")} rader × {r.get("kolonner")} kolonner = {r.get("rom")} rom')
    w(f'  {r.get("raaco")} plasser for Raaco-skuffer + {store_n} store plasser (2 × 1) nederst'
      + (f': {store_n - 1} store printede skuffer og elskuffen med elektronikken (rad {r.get("rader")}, kolonne 1).' if el else ' til store printede skuffer.'))
    w(f'  Utvendig {r.get("skap", "").replace("x", " × ")} mm (B × H × D). Rom {r.get("rom_b")} × {r.get("rom_h")} mm '
      f'(skuff 55 × 40/42), kolonneavstand {r.get("kolonneavstand")} mm, radavstand {r.get("radavstand")} mm.')
    w(f'  {r.get("moduler")} moduler. Ledningene går {spalte_tekst(r, 1)}.')
    w('  Se oversikt.png og oversikt.svg.')
    w('')
    w('MÅL FØRST! Skuffmålene er fra beskrivelsen, ikke målt på en ekte skuff. Mål bredde, høyde')
    w('foran, høyde over leppa bak og lengden med håndtak på én Cocraft-skuff, og hylla.')
    w('Er noe annerledes: endre raaco_*/hylle_* i skjoldlab_rutenett.scad og eksporter på nytt.')
    w('')
    w('INNKJØP')
    w('-------')
    w('- 2 × Cocraft sortimentskap 60 skuffer, art. 31-2376 (Clas Ohlson). Bare skuffene brukes:')
    w(f'  120 skuffer, {int(r.get("raaco", 0)) - 120 if r.get("raaco") else 0} ledige plasser til flere.')
    w(f'- {bolter.get("sum", "?")} stk. M3 × 4 linsehodeskrue (ISO 7380, 2 mm unbrako) + {bolter.get("sum", "?")} stk. M3-mutter (DIN 934),')
    w('  gjerne 10 ekstra. Én skrutrekker med 2 mm unbrako, minst 100 mm lang (boltene midt i dybden).')
    w('- LED: WS2812B, 5 V, 60 LED/m, 10 mm, IP30 (uten silikon, ca. 2 mm tykk): 2 × 5 m.')
    w(f'  {plan["led"]}')
    w('  Resten (ESP32, 74AHCT125, 5 V-forsyning, sikring, kondensator, ledning): se')
    w('  tools/skjoldlab-led/README.md. ' + ('Elskuffen (ESP32 + nivåskifter på hullkort 70 × 50) ligger i 4-led.' if el else 'Elboksen ligger i 4-led.'))
    if el:
        w('- DC-kontakt for panel 5,5/2,1 mm (sitter bak i elskuffen) og en 5 V / 4 A-adapter med samme plugg.')
        w('  Sikring T3,15 A i en sikringsholder på ledningen inni elskuffen.')
    w('- PETG (sort), ca. %.1f kg med prøvene (se tabellen), limstift til PEI-plata.' % (sum_g / 1000 + 0.3))
    w('')
    w('PRINTREKKEFØLGE')
    w('---------------')
    w('Mappene er i rekkefølge. Samme filer som .stl og .3mf. Alle delene passer både Creality K2 og Bambu Lab A1/P1S/X1C (256 mm).')
    w('Gram er massivt anslag × 0,95, tid er et grovt anslag for K2 med innstillingene under.')
    w('')
    forrige = None
    for gr, navn, a, g, t, reg, mer in rader:
        if gr != forrige:
            w(f'{gr}')
            forrige = gr
        w(f'  {navn:<34} {a:>2} stk  {g:>5.0f} g  {t:>4.1f} t  ({reg} regioner/lag)  {mer}')
    w('')
    w(f'Sum moduler: ca. {mod_g / 1000:.1f} kg, ca. {mod_t:.0f} timer. Alt (moduler, store skuffer, LED og beslag, prøver uten den store'
      f' skuffen): ca. {sum_g / 1000:.1f} kg, ca. {sum_t:.0f} timer.')
    w('')
    w('1. Prøv først: print 1_prove_modul, 2_prove_skjot og 3_stor_skuff. Sjekk at')
    w('   - en Raaco-skuff glir inn og ut uten å hekte (leppa bak skal gå fri under LED-stripa),')
    w('   - den store skuffen glir, og at fronten flukter med Raaco-skuffene,')
    w('   - mutrene går inn i lommene og boltene trekker prøvene sammen,')
    if flukt:
        w('   - skuffronten flukter med fronten på modulen, og bare håndtaket stikker ut,')
        w('   - LED-stripa (10 mm) passer i sporet over skuffen, mellom leppa foran og kanten bak.')
    else:
        w('   - LED-stripa (10 mm) passer under skjermen foran skuffen, mellom leppa og skuffronten.')
    w('   Sitter skuffene trangt: øk luft_b / luft_h litt. Slarker de: senk luft_b.')
    w('2. Moduler: M01, M02, … (nederst først, fra venstre). Etasje 2 og 4 er forskjøvet én kolonne')
    w('   (murforband), så hver modul boltes fast i to moduler under. Da trengs ingen bolter mellom')
    w('   moduler side om side.')
    if el:
        w(f'3. Store skuffer og elskuffen (elskuffen tar én av de {store_n} store plassene). Prøveskuffen blir reserve.')
    else:
        w('3. Store skuffer: 5 plater med 2 = 10. Prøveskuffen blir reserve (eller print bare 4 plater og bruk den).')
    w('4. LED og beslag.')
    w('')
    w('CREALITY PRINT (K2, 0,4-dyse, PETG) – innstillingene som virket')
    w('-----------------------------------------------------------------')
    w('- Lag 0,28 mm. 3 vegger, Arachne. 15 % gyroid.')
    w('- Dyse 245–250 °C, plate 80 °C. Kammervarme av.')
    w('- Hastighet: yttervegg 100, innervegg 200, fyll 250, forflytning 500 mm/s.')
    w('- Akselerasjon 5000 mm/s² (yttervegg 3000, forflytning 10000).')
    w('- Maks volumetrisk hastighet 18 mm³/s.')
    w('- «Avoid crossing walls» av, z-hop 0, wipe av,')
    w('  «Slow printing down for better layer cooling» av.')
    w('- Support: AV. Brim bare på de store delene (modulene, 3–5 mm). Ikke på skuffene.')
    w('- Limstift på PEI-plata. Tørket filament (65 °C i 4–6 timer).')
    w('- Modulene printes liggende på ryggen (bakveggen på plata), som de ligger i filen.')
    w('  La dem kjøle seg ned på plata før du tar dem av.')
    w('')
    w('BAMBU STUDIO (Bambu Lab A1 / P1S / X1C, 0,4-dyse, PETG)')
    w('-------------------------------------------------------')
    w('Delene passer på 256 × 256 mm (ikke A1 mini). Åpne 3MF- eller STL-filene i Bambu Studio.')
    w('- Filament: «Bambu PETG HF» eller «Generic PETG». Maks volumetrisk 18 mm³/s (HF) / 12 (vanlig PETG).')
    w('- Prosess: «0.28mm Extra Draft @BBL». 3 vegger, Arachne, 15 % gyroid.')
    w('- Dyse 245–255 °C, plate 70–80 °C. P1S/X1C: lokket litt opp eller toppglasset av, ikke varmt kammer.')
    w('- Hastighet: bruk standard for profilen. «Avoid crossing walls» av, z-hop 0 eller «Slope».')
    w('- «Slow printing down for better layer cooling» av for modulene.')
    w('- Support: AV. Brim 3–5 mm på modulene. Textured PEI: limstift eller lim fra Bambu.')
    w('- Tørket filament (65 °C i 4–6 timer). La delene kjøle seg ned på plata.')
    w('')
    w('MONTERING')
    w('---------')
    w('1. Press en M3-mutter inn i hver lomme i toppen av modulene (taket i øverste rad).')
    if r.get('kabel_side') == 'kanal' and flukt:
        w('2. Sett M01–M03 midt i hylla. Kabelkanalene i ytterveggene står i flukt fra etasje til etasje.')
        w('   Legg ledningene i kanalene etter hvert som du bygger (kanalen er åpen oppover til neste etasje settes på).')
    elif r.get('kabel_side') == 'kanal':
        w('2. Lim en kanalliste på utsiden av ytterveggen på hver side av etasjen (PETG-lim eller dobbeltsidig')
        w('   tape på de tre kantene), bakkant mot bakkant og forkant mot forkant. kanal_list_bunn nederst til venstre.')
        w('   Sett M01–M03 midt i hylla. Listene står i flukt fra etasje til etasje og blir én kanal.')
        w('   Legg ledningene i kanalene etter hvert som du bygger (kanalen er åpen oppover til neste etasje settes på).')
    elif r.get('kabel_side', 'begge') == 'begge':
        w(f'2. Sett M01–M03 midt i hylla, med en spalte på ca. {float(r.get("kabelrom", 0)):.0f} mm mot hylleveggen på hver side.')
    else:
        w(f'2. Sett M01–M03 i hylla, inntil den andre siden. Spalten til ledningene blir {spalte_tekst(r)}.')
    w('3. Sett modulene i etasje 2 oppå. Stikk en M3 × 4 linsehode ned i hver forsenkning i gulvet')
    w('   (to per kolonne: én foran og én midt i dybden) og skru den i mutteren under.')
    w('4. Fortsett etasje for etasje.')
    if flukt:
        w('5. LED: lim en stripe på 32 LED-er i sporet over hver rad (rett over skuffronten), med LED-ene ned.')
    else:
        w('5. LED: lim en stripe på 32 LED-er under skjermen over hver rad (foran skuffene), med LED-ene ned.')
    w('   Stripa går gjennom skilleveggene og ut gjennom sideveggene i begge ender.')
    w('   Stripa (533 mm) er ca. 5 mm kortere enn raden. Legg ALLE stripene helt inntil venstre sidevegg,')
    w('   også radene som går baklengs, så LED-ene står likt over skuffene i hver rad.')
    if r.get('kabel_side') == 'kanal':
        w('   Slange: rad 1 (øverst) går fra venstre mot høyre, rad 2 fra høyre mot venstre, rad 3 fra venstre')
        w('   igjen osv. (pila på stripa peker dit dataen går). Alle ledningene ligger i kanalene ' + ('inni' if flukt else 'utenpå') + ' ytterveggene:')
        w('   - Venstre kanal: 5 V og GND (0,5–0,75 mm²) fra elskuffen og opp til rad 1, med en grein til')
        w('     venstre ende av hver rad (strømmen tas i venstre ende, også i radene som går baklengs).')
        w('     Data fra elskuffen opp til starten av rad 1, og de korte hoppene for radene som snur til venstre.')
        w('   - Høyre kanal: bare de korte datahoppene (5–8 cm) for radene som snur til høyre.')
        if flukt:
            w('   Elskuffen står i den store plassen nederst til venstre. Ledningene går fra hakket bak i elskuffen,')
            w('   gjennom vinduet i sideveggen og inn i venstre kanal. Strømledningen går ut bak, gjennom vinduet i')
            w('   bakveggen, og videre bak skapet ut av hylla (ingen hull i hylla).')
        else:
            w('   Elskuffen står i den store plassen nederst til venstre. LED-ledningene går ut gjennom hullet bak i')
            w('   elskuffen og vinduet i bakveggen, langs baksiden av skapet og inn i hakket nederst bak i')
            w('   kanal_list_bunn. Strømledningen går også ut bak og videre bak skapet ut av hylla (ingen hull i hylla).')
            w('   La 15–20 cm slakk, så elskuffen kan trekkes ut.')
        w('   WLED oppdateres over WiFi, så ESP32-en flashes før elskuffen settes inn.')
        w('   I Skjold Lab: huk av «Serpentine» under «Fyll ut», og ikke legg deler i elskuffens plass.')
    elif r.get('kabel_side', 'begge') == 'begge':
        w('   Slange: rad 1 (øverst) går fra venstre mot høyre, rad 2 fra høyre mot venstre, rad 3 fra venstre')
        w('   igjen osv. (pila på stripa peker dit dataen går). ESP32-en kobles til starten av rad 1 i')
        w('   venstre spalte. Der en rad slutter, går et kort hopp (5–8 cm tynn 3-leder) ned i spalten til')
        w('   starten av neste rad. 5 V og GND går som to tykkere ledere (0,75–1 mm²) ned i begge spaltene,')
        w('   og hver rad får 5 V og GND ved hoppet. I Skjold Lab: huk av «Serpentine» under «Fyll ut».')
    else:
        w(f'   Alle radene går samme vei, og data, 5 V og GND går ut i spalten {spalte_tekst(r)}. Fra den andre enden')
        w('   må en tynn dataledning tilbake til spalten (rundt baksiden av skapet) og ned til neste rad.')
    if r.get('kabel_side') != 'kanal':
        w('   Kabelklemmene holder ledningene i spaltene.')
    w('6. Sett i skuffene. De store skuffene står nederst.')
    w('')
    w('SKJOLD LAB')
    w('----------')
    w(f'Skap: {r.get("rader")} rader × {r.get("kolonner")} kolonner. Store skuffer (1 rad × 2 kolonner, anker til venstre):')
    w('  ' + ', '.join(f'{s["rad"]}-{s["kol"]}' for s in sorted(plan['store'], key=lambda s: (int(s['rad']), int(s['kol'])))))
    w(f'LED: {plan["led"]}')
    w('')
    if mangler:
        w('MANGLER: ' + ', '.join(mangler))
    (ut / 'LES-MEG.txt').write_text('\n'.join(L) + '\n', encoding='utf-8')
    print(f'Pakket {len(rader)} filer i {ut} · ca. {sum_g / 1000:.1f} kg · ca. {sum_t:.0f} t' + (f' · MANGLER: {", ".join(mangler)}' if mangler else ''))
    if len(sys.argv) > 3:
        z = Path(sys.argv[3])
        z.parent.mkdir(parents=True, exist_ok=True)
        with zipfile.ZipFile(z, 'w', zipfile.ZIP_DEFLATED) as zf:
            for f in sorted(ut.rglob('*')):
                if f.is_file():
                    zf.write(f, Path(ut.name) / f.relative_to(ut))
        print(f'Zip: {z}')
    return 1 if mangler else 0


if __name__ == '__main__':
    sys.exit(main())

#!/usr/bin/env python3
"""Skjold Lab: pakker eksporterte deler i printrekkefølge, med diagram og LES-MEG.

Bruk: python3 pakk.py <eksportmappe> <eksportlogg> <utmappe>
  eksportmappe – der eksporter.sh la STL/3MF (LED-veggen i <eksportmappe>/ledvegg/)
  eksportlogg  – konsollen fra eksporter.sh (linjene SKJOLDLAB-MODUL/-DEL/-NETT fra modellen)
  utmappe      – lages: LES-MEG.md, oversikt.svg, stl/<n-gruppe>/…, 3mf/<n-gruppe>/…
Bare standardbiblioteket.
"""
import re
import shutil
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from stl2_3mf import read_stl  # noqa: E402

GRUPPER = [  # (mappe, tittel, forklaring) i printrekkefølge
    ('1-prove', 'Prøvedeler', 'Print disse først: to små prøvemoduler (1 skuff × 1 rad) skrudd sammen side om side, én skuff, lasker, maske og diffusor. '
     'Sjekk at modulen er rett, at skuffen glir lett uten å slarke, at LED-stripa passer i kanalen og at bolten og laskene drar modulene stramt sammen.'),
    ('2-veggmoduler', 'Veggmoduler', 'Print i nummerrekkefølge (M01, M02 …). Nederste rad først, fra venstre. Se oversikt.svg for hvor hver modul står.'),
    ('3-skuffer', 'Skuffer', 'Skuffplate gir flere skuffer per print. Skillevegger er valgfrie.'),
    ('4-led', 'LED (maske og diffusor)', 'Ett sett per modulkolonne, monteres etter at stripa er limt i kanalen.'),
    ('5-beslag', 'Beslag', 'Lasker og pinner som holder modulene sammen.'),
    ('6-elektronikk', 'Elektronikk', 'Boks og lokk for ESP32 og strøm.'),
]
GRUPPE_AV = {'prove': '1-prove', 'skuffer': '3-skuffer', 'led': '4-led', 'beslag': '5-beslag', 'elektronikk': '6-elektronikk', 'moduler': '2-veggmoduler'}
FAKTOR = 0.85  # slicer (4 vegger, 20–25 % gyroid) ≈ 85 % av massivt for tynnveggede deler som rammene og skuffene
G_PER_TIME = 60.0  # PETG på K2 med 0,4-dyse, 0,28 mm lag og maks 18 mm³/s: ca. 60 g i timen (brukerens 455 g-modul tok 11 t med 0,2 mm lag; sliceren gir fasit)
PROVE = [  # (fil i eksporten, nytt navn, antall) – i printrekkefølge
    ('prove_modul', '1_provemodul', 2), ('skuff', '2_skuff', 1), ('lask', '3_lask', 2),
    ('prove_maske', '4_maske', 2), ('prove_diffusor', '5_diffusor', 2)]


def kv(line):
    return dict(re.findall(r'(\w+)=("[^"]*"|\S+)', line))


def les_plan(logg):
    moduler, deler, nett = [], [], {}
    sett = set()
    ekstra = {'rader': [], 'skuffer': {}, 'akryl': []}
    for line in logg.splitlines():
        for tag, felt in (('SKJOLDLAB-RAD:', 'rader'), ('SKJOLDLAB-AKRYL:', 'akryl')):
            if tag in line:
                d = kv(line.split(tag, 1)[1].rstrip('"'))
                if d not in ekstra[felt]:
                    ekstra[felt].append(d)
        if 'SKJOLDLAB-SKUFFER:' in line and not ekstra['skuffer']:
            ekstra['skuffer'] = kv(line.split('SKJOLDLAB-SKUFFER:', 1)[1].rstrip('"'))
        if 'SKJOLDLAB-MODUL:' in line:
            d = kv(line.split('SKJOLDLAB-MODUL:', 1)[1].rstrip('"'))
            k = (d.get('del'), d.get('modul_x'), d.get('modul_y'), d.get('nr'))
            if k not in sett:
                sett.add(k)
                moduler.append(d)
        elif 'SKJOLDLAB-DEL:' in line:
            d = kv(line.split('SKJOLDLAB-DEL:', 1)[1].rstrip('"'))
            k = ('del', d.get('del'), d.get('navn'))
            if k not in sett:
                sett.add(k)
                deler.append(d)
        elif 'SKJOLDLAB-NETT:' in line and not nett:
            nett = kv(line.split('SKJOLDLAB-NETT:', 1)[1].rstrip('"'))
    moduler.sort(key=lambda m: int(m.get('nr', 0)))
    return moduler, deler, nett, ekstra


def finn(src, navn_liste):
    """Første STL som finnes blant kandidatnavnene (i src og src/ledvegg)."""
    for n in navn_liste:
        for d in (src / 'ledvegg', src):
            p = d / f'{n}.stl'
            if p.exists():
                return p
    return None


def gram(stl):
    tris = read_stl(stl.read_bytes())
    vol = abs(sum((a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6.0 for a, b, c in tris)) / 1000.0
    return vol * 1.27 * FAKTOR


def kopier(stl, ut, gruppe, nytt):
    for ext, rot in (('.stl', 'stl'), ('.3mf', '3mf')):
        s = stl.with_suffix(ext)
        if s.exists():
            d = ut / rot / gruppe
            d.mkdir(parents=True, exist_ok=True)
            shutil.copy2(s, d / f'{nytt}{ext}')


def svg(moduler, nett, ut, rader_info=(), hylle=(560, 760)):
    W, H = hylle
    m, s = 40, 1.0  # marg og skala (1 mm = 1 px)
    farger = ['#E8D9B5', '#CFE3D0', '#D6DDF0', '#F0D6D6', '#E6D6F0', '#D6F0EE', '#F0E6D6']
    out = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W + 2 * m} {H + 2 * m + 60}" font-family="Helvetica, Arial, sans-serif">',
           f'<rect width="100%" height="100%" fill="#FBF8F1"/>',
           f'<text x="{m}" y="24" font-size="18" font-weight="700" fill="#1b1a17">Skjold Lab – hele hylla sett forfra ({W} × {H} mm)</text>',
           f'<rect x="{m}" y="{m}" width="{W}" height="{H}" fill="none" stroke="#1b1a17" stroke-width="2"/>']
    Y = lambda y, h: m + (H - y - h) * s  # y fra gulvet → svg-y
    rader = {}
    for mo in moduler:
        rader.setdefault(mo.get('y', '0'), len(rader))
    for mo in moduler:
        x, y, b, h = (float(mo.get(k, 0)) for k in ('x', 'y', 'b', 'h'))
        f = farger[rader[mo.get('y', '0')] % len(farger)]
        out.append(f'<rect x="{m + x * s:.1f}" y="{Y(y, h):.1f}" width="{b * s:.1f}" height="{h * s:.1f}" fill="{f}" stroke="#1b1a17" stroke-width="1.5"/>')
    # Skuffer og LED-kanal: fra SKJOLDLAB-RAD (doble skuffer og rader med ulik høyde), ellers et jevnt nett
    if rader_info:
        sett_rad, hoyre = set(), 0.0
        x_min = min(float(ri['x0']) for ri in rader_info)
        for ri in rader_info:
            x0, y, h, ly, P = (float(ri[k]) for k in ('x0', 'y', 'h', 'led_y', 'skuffavstand'))
            bredder = [int(b) for b in ri['skuffer'].split(',')]
            hoyre = max(hoyre, x0 + sum(bredder) * P)
            out.append(f'<line x1="{m + x0 * s:.1f}" y1="{Y(ly, 0):.1f}" x2="{m + (x0 + sum(bredder) * P) * s:.1f}" y2="{Y(ly, 0):.1f}" stroke="#2F6BFF" stroke-width="2" opacity=".55"/>')
            if ri['rad'] not in sett_rad and h < 60:
                sett_rad.add(ri['rad'])
                out.append(f'<text x="{m - 8}" y="{Y(y + h / 2, 0) + 4:.1f}" font-size="11" text-anchor="end" fill="#8f897c">{ri["rad"]}</text>')
            c = 0
            for b in bredder:
                out.append(f'<rect x="{m + (x0 + c * P + 4) * s:.1f}" y="{Y(y, h):.1f}" width="{(b * P - 8) * s:.1f}" height="{h * s:.1f}" rx="4" fill="#2a2a2a" opacity=".18"/>')
                c += b
        P = float(rader_info[0]['skuffavstand'])
        for c in range(round((hoyre - x_min) / P)):
            out.append(f'<text x="{m + (x_min + (c + 0.5) * P) * s:.1f}" y="{m - 6}" font-size="11" text-anchor="middle" fill="#8f897c">{c + 1}</text>')
        rader_info = None
    try:
        if rader_info is None:
            raise KeyError('rader tegnet')
        K, R = int(nett['kolonner']), int(nett['rader'])
        P, RP = float(nett['skuffavstand']), float(nett['radavstand'])
        x0, y0 = float(nett['x0']), float(nett['y0'])
        for r in range(R):
            yc = y0 - r * RP
            out.append(f'<line x1="{m + (x0 - P / 2) * s:.1f}" y1="{Y(yc + 24, 0):.1f}" x2="{m + (x0 + (K - 0.5) * P) * s:.1f}" y2="{Y(yc + 24, 0):.1f}" stroke="#2F6BFF" stroke-width="2" opacity=".55"/>')
            out.append(f'<text x="{m - 8}" y="{Y(yc, 0) + 4:.1f}" font-size="11" text-anchor="end" fill="#8f897c">{r + 1}</text>')
            for c in range(K):
                xc = x0 + c * P
                out.append(f'<rect x="{m + (xc - 21) * s:.1f}" y="{Y(yc - 18, 36):.1f}" width="{42 * s:.1f}" height="{36 * s:.1f}" rx="4" fill="#2a2a2a" opacity=".18"/>')
        for c in range(K):
            out.append(f'<text x="{m + (x0 + c * P) * s:.1f}" y="{m - 6}" font-size="11" text-anchor="middle" fill="#8f897c">{c + 1}</text>')
    except (KeyError, ValueError):
        pass
    for mo in moduler:
        x, y, b, h = (float(mo.get(k, 0)) for k in ('x', 'y', 'b', 'h'))
        nr = int(mo.get('nr', 0))
        cx, cy = m + (x + b / 2) * s, Y(y, h) + h * s / 2
        out.append(f'<circle cx="{cx:.1f}" cy="{cy:.1f}" r="20" fill="#1b1a17"/><text x="{cx:.1f}" y="{cy + 6:.1f}" font-size="16" font-weight="700" text-anchor="middle" fill="#fff">M{nr:02d}</text>')
    out.append(f'<text x="{m}" y="{H + 2 * m + 20}" font-size="13" fill="#1b1a17">Tall = printrekkefølge (M01 først). Blå linje = LED-stripe over hver rad. Rad 1 er øverst, kolonne 1 til venstre (som i Skjold Lab). Brede skuffer dekker to kolonner.</text>')
    out.append('</svg>')
    (ut / 'oversikt.svg').write_text('\n'.join(out), encoding='utf-8')


INNSTILLINGER = '''Innstillinger i Creality Print (Creality K2, PETG, dyse 0,4)
- Lag 0,28 mm (første lag 0,3), 3 vegger (linjebredde 0,45, Arachne), 4 topp- og 3 bunnlag, fyll 15 % gyroid.
- Hastighet: yttervegg 100 mm/s, indre vegger 200, fyll 250, forflytning 400 mm/s. Akselerasjon 5000 (yttervegg 3000).
  Maks volumetrisk hastighet 18 mm³/s for PETG med dyse 245-250 °C (den styrer farten). Minste lagtid 4 s.
  Den største veggmodulen (ca. 455 g) tar da ca. 7-8 timer, de minste 3-4. Blir veggene stygge: yttervegg 80 mm/s og 15 mm³/s.
- Dyse 245-250 °C (første lag 245), plate 80 °C. Lukk kabinettet, men ikke varm det opp: ta av lokket eller
  sett kammeret av / maks 35 °C. Varmt kammer gjør PETG mykt og gir mer krymping og stringing.
- Kjøling 30-50 % (100 % på broer), ingen kjøling de første 3 lagene.
- Retraction 0,8 mm ved 40 mm/s (K2 har direktedrift), z-hop 0,2 mm, «Wipe while retracting» på,
  combing/avoid crossing «Not in skin», minst mulig travel.
- Ingen support. Brim 5 mm bare på de største veggmodulene (museørene i hjørnene holder ellers).
- Plate: PEI med limstift (eller Magigoo/PETG-lim). PETG kan rive flak av PEI uten.
- La delen kjøle helt ned på plata (under 35 °C) før du tar den av. Tar du den av varm, kan den vri seg.
- TØRK FILAMENTET: 65 °C i 4-6 timer før print, og print fra tørkeboks. Fuktig PETG er den vanligste årsaken
  til stringing og «spaghetti».
'''


def les_meg_txt(rader, prove, total, prove_g):
    L = ['SKJOLD LAB - LED-SKAPET (hele hylla) - printet på Creality K2 i PETG', '',
         f'Alt: ca. {total / 1000:.1f} kg PETG og {total / G_PER_TIME:.0f} timer (anslag, sliceren gir fasit).', '',
         'PRINTREKKEFØLGE (mappene i stl/ og 3mf/ - 3MF anbefales for Creality Print)', '',
         f'1-prove  - PRINT FØRST (ca. {prove_g:.0f} g, {prove_g / G_PER_TIME:.1f} t):']
    L += [f'          {n}  x {a}  ({g:.0f} g)' for _, n, a, g in prove]
    L += ['          Skru de to prøvemodulene sammen side om side (bolt M3 x 12 + mutter, to stk), sett i skuffen',
          '          og LED-stripa. Er alt rett og stramt, print resten. Går skuffen tregt: toleranse 0.35 i modellen.', '']
    for mappe, tittel, _ in GRUPPER[1:]:
        r = [x for x in rader if x[0] == mappe]
        if not r:
            continue
        g = sum(a * gg for _, _, a, gg, mer in r if 'alternativ' not in mer)
        L.append(f'{mappe:<16} {tittel} (ca. {g / 1000:.2f} kg, {g / G_PER_TIME:.0f} t):')
        L += [f'          {n}  x {a}  ({gg:.0f} g)' + ('  - alternativ' if 'alternativ' in mer else '') for _, n, a, gg, mer in r]
        L.append('')
    L += ['Se oversikt.png / oversikt.svg for hvor hver modul (M01 ...) står, og LES-MEG.md for akryl og montering.', '', INNSTILLINGER]
    return '\n'.join(L)


def oversikt_png(ut):
    """oversikt.png fra oversikt.svg med ImageMagick eller rsvg-convert hvis de finnes (ellers bare SVG)."""
    import shutil as sh
    import subprocess
    svgf, png = ut / 'oversikt.svg', ut / 'oversikt.png'
    for cmd in (['rsvg-convert', '-o', str(png), str(svgf)], ['convert', '-density', '120', str(svgf), str(png)]):
        if sh.which(cmd[0]):
            try:
                subprocess.run(cmd, check=True, capture_output=True, timeout=120)
                return
            except (subprocess.SubprocessError, OSError):
                pass
    try:  # reserve: tegn SVG-en (bare rect/line/circle/text) med Pillow hvis den finnes
        from PIL import Image, ImageDraw, ImageFont
    except ImportError:
        return
    txt = svgf.read_text(encoding='utf-8')
    vb = [float(v) for v in re.search(r'viewBox="([^"]+)"', txt).group(1).split()]
    k = 2.0
    img = Image.new('RGB', (int(vb[2] * k), int(vb[3] * k)), '#FBF8F1')
    d = ImageDraw.Draw(img, 'RGBA')
    def font(sz):
        b = '-Bold' if sz >= 16 else ''
        for f in (f'DejaVuSans{b}.ttf', f'/usr/share/fonts/truetype/dejavu/DejaVuSans{b}.ttf'):
            try:
                return ImageFont.truetype(f, int(sz * k))
            except OSError:
                pass
        return ImageFont.load_default()
    def a(el, n, std=None):
        m = re.search(rf' {n}="([^"]*)"', el)
        return m.group(1) if m else std
    def farge(el, n):
        c = a(el, n)
        if not c or c == 'none':
            return None
        op = float(a(el, 'opacity', 1))
        return c + format(int(255 * op), '02x') if c.startswith('#') and len(c) == 7 else c
    for el in re.findall(r'<(?:rect|line|circle|text)[^>]*>(?:[^<]*</text>)?', txt):
        if el.startswith('<rect') and a(el, 'width') != '100%':
            x, y, w, h = (float(a(el, n)) * k for n in ('x', 'y', 'width', 'height'))
            d.rounded_rectangle([x, y, x + w, y + h], radius=float(a(el, 'rx', 0)) * k, fill=farge(el, 'fill'),
                                outline=farge(el, 'stroke'), width=max(1, int(float(a(el, 'stroke-width', 1)) * k)) if a(el, 'stroke') else 0)
        elif el.startswith('<line'):
            d.line([float(a(el, n)) * k for n in ('x1', 'y1', 'x2', 'y2')], fill=farge(el, 'stroke'), width=int(float(a(el, 'stroke-width', 1)) * k))
        elif el.startswith('<circle'):
            cx, cy, r = (float(a(el, n)) * k for n in ('cx', 'cy', 'r'))
            d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=farge(el, 'fill'))
        elif el.startswith('<text'):
            t = re.search(r'>([^<]*)</text>', el).group(1)
            anc = {'middle': 'ms', 'end': 'rs'}.get(a(el, 'text-anchor'), 'ls')
            d.text((float(a(el, 'x')) * k, float(a(el, 'y')) * k), t, fill=a(el, 'fill', '#000'), font=font(float(a(el, 'font-size', 12))), anchor=anc)
    img.save(png)


def main():
    src, logg, ut = Path(sys.argv[1]), Path(sys.argv[2]).read_text(encoding='utf-8', errors='replace'), Path(sys.argv[3])
    moduler, deler, nett, ekstra = les_plan(logg)
    if not moduler:
        print('Fant ingen SKJOLDLAB-MODUL-linjer i loggen', file=sys.stderr)
        return 1
    ut.mkdir(parents=True, exist_ok=True)
    rader, mangler, total = [], [], 0.0
    # Veggmoduler i nummerrekkefølge
    for mo in moduler:
        d, mx, my = mo.get('del', 'modul'), mo.get('modul_x', '0'), mo.get('modul_y', '0')
        stl = finn(src, [f'{d}_x{mx}_y{my}', f'{d}_x{mx}', f'modul_x{mx}_y{my}'])
        nr = int(mo.get('nr', 0))
        navn = f'M{nr:02d}_{mo.get("seksjon", "vegg")}_etasje{int(my) + 1}_kol{int(mx) + 1}'  # etasje nedenfra (ikke Skjold Lab-rad)
        if not stl:
            mangler.append(navn)
            continue
        g = gram(stl)
        total += g
        kopier(stl, ut, '2-veggmoduler', navn)
        rader.append(('2-veggmoduler', navn, 1, g, f'{mo.get("b")} × {mo.get("h")} mm, {mo.get("rader")} rader × {mo.get("kolonner")} kolonner'))
    # Øvrige deler. Filer søkes i ledvegg/ først (LED-veggen), ellers i rotmappa; «maske» treffer maske, maske_hele_x0 …
    har_plate = any(d.get('del') == 'skuffplate' for d in deler)
    def treff(dn):
        for mappe in (src / 'ledvegg', src):
            h = [p for p in sorted(mappe.glob(f'{dn}*.stl')) if p.stem == dn or p.stem.startswith(f'{dn}_')
                 and not any(p.stem.startswith(f'{x.get("del")}') for x in deler if x.get('del') != dn and len(x.get('del', '')) > len(dn))]
            if h:
                return h
        return []
    for d in deler:
        grp = GRUPPE_AV.get(d.get('gruppe', ''), '5-beslag')
        n = int(float(d.get('antall', 1)))
        eget = finn(src, [d['navn']]) if d.get('navn') else None  # fila heter som regel det samme som delen i planen (maske_hele_x0 …)
        hits = [eget] if eget else treff(d.get('del', ''))
        if not hits:
            mangler.append(d.get('navn', d.get('del')))
            continue
        if grp == '1-prove':
            continue  # prøvedelene pakkes for seg under
        for stl in hits:
            g = gram(stl)
            per = n if len(hits) == 1 else max(1, round(n / len(hits)))
            alternativ = d.get('del') == 'skuff' and har_plate  # enkeltskuff er et alternativ til skuffplate – telles ikke dobbelt
            if not alternativ:
                total += g * per
            kopier(stl, ut, grp, stl.stem)
            rader.append((grp, stl.stem, per, g, 'enkeltvis – alternativ til skuffplate' if alternativ else d.get('navn', '')))
    # Prøvedeler: to små prøvemoduler (skjøten), én skuff, lasker, maske og diffusor
    prove, prove_g = [], 0.0
    for fil, navn, ant in PROVE:
        stl = finn(src, [fil])
        if not stl:
            continue
        g = gram(stl)
        prove_g += g * ant
        prove.append((stl, navn, ant, g))
        kopier(stl, ut, '1-prove', navn)
    svg(moduler, nett, ut, [r for r in ekstra['rader'] if r.get('seksjon') == nett.get('seksjon')])
    # LES-MEG
    L = ['# Skjold Lab – hele hylla som sorteringsskap', '',
         'Print i mappe-rekkefølge. Samme filer finnes som **stl/** og **3mf/** (3MF anbefales for Creality Print).', '',
         f'**Anslag filament (alt): ca. {total / 1000:.1f} kg PETG** (massivt × {FAKTOR}, sliceren gir fasit) · ca. {total / G_PER_TIME:.0f} timer på K2'
         f' · prøvedelene i tillegg ca. {prove_g:.0f} g / {prove_g / G_PER_TIME:.1f} t.', '',
         '![Oversikt](oversikt.svg)', '']
    sk = ekstra['skuffer']
    if sk:
        typer = [('1x1', 'vanlige 1 × 1'), ('2x1', 'brede 2 × 1'), ('1x2', 'høye 1 × 2'), ('2x2', 'store 2 × 2')]
        L += [f'Skuffer: {sk.get("sum")} – ' + ', '.join(f'{sk[t]} {navn}' for t, navn in typer if int(sk.get(t, 0)) > 0)
              + f'. LED-rader: {nett.get("rader", "?")} × {nett.get("kolonner", "?")} kolonner · LED-er: {nett.get("leds", "?")}.', '']
    elif nett:
        L += [f'Skuffer: {nett.get("kolonner")} kolonner × {nett.get("rader")} rader = {int(nett.get("kolonner", 0)) * int(nett.get("rader", 0))} skuffer · LED-er: {nett.get("leds", "?")}.', '']
    ak = [a for a in ekstra['akryl'] if 'type' in a]
    if ak:
        tykk = next((a.get('tykkelse') for a in ekstra['akryl'] if 'tykkelse' in a), '2')
        areal = next((a.get('areal_cm2') for a in ekstra['akryl'] if 'areal_cm2' in a), '?')
        L += ['## Akrylfront', '',
              f'Alle skuffene har et spor bak fronten til en akrylplate på {tykk} mm (f.eks. Clas Ohlson 34-1359, 300 × 200 × 2 mm). '
              'Platen skyves ned ovenfra. Du kan legge en papiretikett bak den, eller la den være klar så du ser innholdet. '
              'Rip 2 mm akryl med kniv eller ripekniv langs en linjal og knekk den over en bordkant.', '',
              '| Skuff | Antall | Plate (B × H mm) | Per ark 300 × 200 | Ark |', '|---|---:|---|---:|---:|']
        L += [f'| {a["type"].replace("x", " × ")} | {a["antall"]} | {a["mm"].replace("x", " × ")} | {a["per_ark"]} | {a["ark"]} |' for a in ak]
        L += ['', f'Sum ca. {areal} cm² ({int(areal) / 600:.1f} ark på 300 × 200 mm uten svinn; arkene i tabellen er hvis du kutter hver størrelse for seg).' if str(areal).isdigit() else '', '']
    for mappe, tittel, tekst in GRUPPER:
        r = [x for x in rader if x[0] == mappe]
        if mappe == '1-prove':
            L += [f'## {mappe} – {tittel}', '', tekst, ''] + [f'- `{n}` × {a} ({g:.0f} g per stk)' for _, n, a, g in prove] + ['']
            continue
        if not r:
            continue
        L += [f'## {mappe} – {tittel}', '', tekst, '', '| Fil | Antall | Gram per stk | Merknad |', '|---|---:|---:|---|']
        L += [f'| `{n}` | {a} | {g:.0f} | {mer} |' for _, n, a, g, mer in r] + ['']
    L += ['## Montering', '',
          '1. Print prøvedelene og sjekk passform. Juster `toleranse` i modellen hvis skuffen går tregt.',
          '2. Bygg veggen nedenfra: modulene i nummerrekkefølge. Side om side: 2 bolter M3 × 12 med mutter per rad (en bak i skuffhøyden, en foran over taket). '
          'Mellom etasjene: lasker bak med skruer M3 × 10 (selvgjengende i PETG) – lask i ytterkantene og midt på brede moduler, lask4 der fire moduler møtes.',
          '3. Lim LED-stripa i kanalen over hver rad, og sett på maske og diffusor. Med store skuffer til venstre: alle rader fra venstre mot høyre med en tynn dataledning tilbake, og 12 blinde LED-er skjult på høyre side før radene uten kanal til venstre (se tools/skjoldlab3d/README.md). Ellers serpentine: annenhver rad motsatt vei.',
          '4. Koble til ESP32 i elektronikkboksen (se tools/skjoldlab-led/README.md), installer WLED.',
          '5. Skjold Lab → Skap-oppsett: «Sorteringsskap (LED)» med rader × kolonner over (13 × 11), LED-oppsett («Samme retning» med store skuffer til venstre), kalibrer. En stor skuff bruker øverste venstre celle.', '']
    if mangler:
        L += ['## Mangler', '', 'Disse delene var i planen, men fantes ikke som fil: ' + ', '.join(mangler), '']
    (ut / 'LES-MEG.md').write_text('\n'.join(L), encoding='utf-8')
    (ut / 'LES-MEG.txt').write_text(les_meg_txt(rader, prove, total, prove_g), encoding='utf-8')
    oversikt_png(ut)
    print(f'Pakket {len(rader)} filer + {len(prove)} prøvedeler i {ut} · ca. {total / 1000:.1f} kg · ca. {total / G_PER_TIME:.0f} t' + (f' · MANGLER: {", ".join(mangler)}' if mangler else ''))
    return 1 if mangler else 0


if __name__ == '__main__':
    sys.exit(main())

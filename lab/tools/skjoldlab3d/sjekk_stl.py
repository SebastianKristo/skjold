#!/usr/bin/env python3
"""Skjold Lab: kontroll av eksporterte STL-filer – passer printeren, printbarhet og volum/vekt.

Bruk: python3 sjekk_stl.py <mappe> [printer|byggevolum_mm=k2] [maks_gram_per_modul=0] [--bare-mal]  → tabell i markdown; exit 1 hvis noe feiler.
  --bare-mal: øyer og broer vises, men feiler ikke (for den eldre sorteringsmodellen uten LED).
  printer: k2 (260 × 260 × 260, standard), bambu / felles (256 × 256 × 256, Bambu Lab A1/P1S/X1C og K2), k1c (220 × 220 × 250), eller et tall (kubisk byggevolum i mm, som før).

Hver del sjekkes slik den ligger i fila (filene er ferdig orientert for print, z = opp):
- Mål: innenfor byggevolumet (X/Y mot platen, Z mot byggehøyden).
- Øyer: steder der printen starter i lufta (et lokalt bunnpunkt over platen). Det er de som blir «spaghetti» i PETG. Skal være 0.
- Lengste bro: lengste frie spenn av en nedovervendt, vannrett flate som ikke står på noe (bro, eller 2 × utstikket). Maks 30 mm i PETG.
- Overheng: areal som henger mer enn 50° fra loddrett (vannrette broer medregnet), i cm². Bare til informasjon.
- Regioner per lag: hvor mange adskilte flater et lag har (typisk og maks, målt i 24 snitt). Hver region er en
  forflytning med retraksjon, og det er der stringing kommer fra. Få og lange sammenhengende vegger printer
  raskest og renest. Bare til informasjon.
- Tid: grovt anslag for Creality K2 med 0,4-dyse, 0,28 mm lag, 3 vegger, 15 % gyroid, yttervegg 100 / innervegg
  200 / fyll 250 mm/s og maks 18 mm³/s, pluss forflytning per region. Sliceren gir fasit.
Vekt = volum × 1,27 g/cm³ (PETG, massivt) – et øvre anslag; slicer med 4 vegger og 20 % gyroid gir ca. 85 % for
tynnveggede deler som rammene og skuffene, og nærmere 55 % for tykke deler.
Med maks_gram_per_modul > 0 feiler filer som heter *modul* og er tyngre enn grensen (massivt anslag).
"""
import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from stl2_3mf import read_stl  # noqa: E402

PRINTERE = {  # byggevolum X, Y, Z i mm (Creality: K2 260³ – vanlig K2, ikke Plus/Pro; K1C 220 × 220 × 250)
    'k2': (260.0, 260.0, 260.0),
    'bambu': (256.0, 256.0, 256.0),  # Bambu Lab A1, P1S, P1P, X1C (ikke A1 mini, 180)
    'felles': (256.0, 256.0, 256.0),  # passer både Creality K2 og Bambu Lab A1/P1S/X1C
    'k1c': (220.0, 220.0, 250.0),
}
MAKS_BRO = 30.0      # mm, lengre broer/utstikk henger og trekker tråder i PETG
OVERHENG = 50.0      # grader fra loddrett
EPS = 1e-3


def byggevolum(arg):
    if arg in PRINTERE:
        return PRINTERE[arg]
    v = float(arg)
    return (v, v, v)


def _avstand(p, a, b):
    """Avstand i XY fra punktet p til linjestykket a–b."""
    dx, dy = b[0] - a[0], b[1] - a[1]
    l2 = dx * dx + dy * dy
    t = 0.0 if l2 == 0 else max(0.0, min(1.0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2))
    return math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy)


def analyser(tris):
    """→ (øyer [(x, y, z)], lengste bro i mm, overheng i mm²). Trekantene må dele hjørner (som i OpenSCAD-STL)."""
    key = lambda v: (round(v[0], 3), round(v[1], 3), round(v[2], 3))
    idx, pts, faces = {}, [], []
    for t in tris:
        f = []
        for v in t:
            k = key(v)
            if k not in idx:
                idx[k] = len(pts)
                pts.append(k)
            f.append(idx[k])
        faces.append(f)
    zmin = min(p[2] for p in pts)
    nb = [set() for _ in pts]
    # Et bunnpunkt er en øy bare hvis det har nedovervendte flater og ingen oppovervendte
    # (ellers er det gulvet i en lomme eller en innvendig kant der en skrå flate møter et gulv)
    ned_v, opp_v = [False] * len(pts), [False] * len(pts)
    for a, b, c in faces:
        nb[a].update((b, c)); nb[b].update((a, c)); nb[c].update((a, b))
        A, B, C = pts[a], pts[b], pts[c]
        u = (B[0] - A[0], B[1] - A[1], B[2] - A[2]); w = (C[0] - A[0], C[1] - A[1], C[2] - A[2])
        n = (u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0])
        ln = math.sqrt(n[0] ** 2 + n[1] ** 2 + n[2] ** 2)
        if ln > 1e-12 and n[2] / ln < -0.05:
            ned_v[a] = ned_v[b] = ned_v[c] = True
        if ln > 1e-12 and n[2] / ln > 0.05:
            opp_v[a] = opp_v[b] = opp_v[c] = True
    # Øyer: sammenhengende grupper av hjørner på samme høyde der ingen nabo ligger lavere (lokalt bunnpunkt), over platen
    seen, oyer = [False] * len(pts), []
    for s in range(len(pts)):
        if seen[s] or pts[s][2] <= zmin + 0.05:
            continue
        z, stack, comp, lavere, ned, opp = pts[s][2], [s], [], False, False, False
        seen[s] = True
        while stack:
            v = stack.pop()
            comp.append(v)
            ned = ned or ned_v[v]
            opp = opp or opp_v[v]
            for w in nb[v]:
                dz = pts[w][2] - z
                if dz < -EPS:
                    lavere = True
                elif abs(dz) <= EPS and not seen[w]:
                    seen[w] = True
                    stack.append(w)
        if not lavere and ned and not opp:
            xs = [pts[v][0] for v in comp]; ys = [pts[v][1] for v in comp]
            oyer.append(((min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2, z))
    # Overheng og broer: nedovervendte flater over platen
    sin_o = math.sin(math.radians(OVERHENG))
    areal, ned = 0.0, {}
    for i, (a, b, c) in enumerate(faces):
        A, B, C = pts[a], pts[b], pts[c]
        u = (B[0] - A[0], B[1] - A[1], B[2] - A[2]); w = (C[0] - A[0], C[1] - A[1], C[2] - A[2])
        n = (u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0])
        ln = math.sqrt(n[0] ** 2 + n[1] ** 2 + n[2] ** 2)
        if ln < 1e-12 or min(A[2], B[2], C[2]) <= zmin + 0.05:
            continue
        nz = n[2] / ln
        if -nz > sin_o:
            areal += ln / 2
        if -nz > 0.999:
            ned[i] = faces[i]
    # Sammenhengende vannrette nedoverflater (deler kant). En kant er «båret» når flaten på den andre siden går nedover
    # (en vegg eller et stag under). Fritt spenn ≈ 2 × lengste avstand fra et punkt i flaten til nærmeste bårne kant
    # (en bro mellom to vegger gir spennet, et utstikk gir dobbel lengde).
    kant = {}
    for i, f in enumerate(faces):
        for p, q in ((f[0], f[1]), (f[1], f[2]), (f[2], f[0])):
            kant.setdefault((min(p, q), max(p, q)), []).append(i)
    besokt, bro = set(), 0.0
    for s in ned:
        if s in besokt:
            continue
        stack, comp = [s], []
        besokt.add(s)
        while stack:
            i = stack.pop()
            comp.append(i)
            f = ned[i]
            for p, q in ((f[0], f[1]), (f[1], f[2]), (f[2], f[0])):
                for j in kant[(min(p, q), max(p, q))]:
                    if j in ned and j not in besokt:
                        besokt.add(j)
                        stack.append(j)
        z = pts[ned[comp[0]][0]][2]
        cs = set(comp)
        baret = []
        for i in comp:
            f = ned[i]
            for p, q in ((f[0], f[1]), (f[1], f[2]), (f[2], f[0])):
                andre = [j for j in kant[(min(p, q), max(p, q))] if j not in cs]
                if any(min(pts[v][2] for v in faces[j]) < z - EPS for j in andre):
                    baret.append((pts[p][:2], pts[q][:2]))
        if not baret:
            continue  # en øy (telles over) eller bunnen av et hull som er båret rundt (sjelden)
        maks = 0.0
        for i in comp:
            A, B, C = (pts[v][:2] for v in ned[i])
            n = max(1, int(max(math.dist(A, B), math.dist(B, C), math.dist(C, A)) / 2))
            for a_ in range(n + 1):
                for b_ in range(n + 1 - a_):
                    u, w = a_ / n, b_ / n
                    P_ = (A[0] + u * (B[0] - A[0]) + w * (C[0] - A[0]), A[1] + u * (B[1] - A[1]) + w * (C[1] - A[1]))
                    maks = max(maks, min(_avstand(P_, e0, e1) for e0, e1 in baret))
        bro = max(bro, 2 * maks)
    return oyer, bro, areal


def lagsnitt(tris, z):
    """Snitt gjennom delen i høyden z → lukkede løkker [(punkter, areal)], areal > 0 = ytterkant (mot klokka), < 0 = hull."""
    seg = []
    for a, b, c in tris:
        pts = []
        for p, q in ((a, b), (b, c), (c, a)):
            if (p[2] - z) * (q[2] - z) < 0:
                t = (z - p[2]) / (q[2] - p[2])
                pts.append((p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])))
        if len(pts) != 2:
            continue
        u = (b[0] - a[0], b[1] - a[1], b[2] - a[2]); w = (c[0] - a[0], c[1] - a[1], c[2] - a[2])
        nx, ny = u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2]
        p, q = pts
        # materialet til venstre for retningen p → q: (q - p) × z peker utover = normalen
        if (q[1] - p[1]) * nx - (q[0] - p[0]) * ny < 0:
            p, q = q, p
        seg.append((p, q))
    k = lambda v: (round(v[0], 2), round(v[1], 2))
    nxt = {}
    for p, q in seg:
        nxt.setdefault(k(p), []).append(q)
    loops, brukt = [], set()
    for p0, q0 in seg:
        if (k(p0), k(q0)) in brukt:
            continue
        loop, p, q = [p0], p0, q0
        brukt.add((k(p), k(q)))
        for _ in range(len(seg) + 1):
            loop.append(q)
            if k(q) == k(p0):
                break
            kand = [r for r in nxt.get(k(q), []) if (k(q), k(r)) not in brukt]
            if not kand:
                break
            p, q = q, kand[0]
            brukt.add((k(p), k(q)))
        areal = sum(loop[i][0] * loop[i + 1][1] - loop[i + 1][0] * loop[i][1] for i in range(len(loop) - 1)) / 2
        lengde = sum(math.dist(loop[i], loop[i + 1]) for i in range(len(loop) - 1))
        if abs(areal) > 1.0:  # bort med degenererte bitløkker
            loops.append((loop, areal, lengde))
    return loops


def lagregioner(tris, lag=0.28, prover=24):
    """Hvor mange adskilte flater (regioner) hvert lag har, og et grovt tidsanslag for K2 (0,28 mm lag, 3 vegger).
    → (min, typisk, maks regioner, timer). Mange regioner per lag = mange forflytninger og retraksjoner = stringing."""
    zs = [v[2] for t in tris for v in t]
    z0, z1 = min(zs), max(zs)
    n_lag = max(1, int((z1 - z0) / lag))
    tall, tid = [], 0.0
    for i in range(prover):
        z = z0 + lag * 0.5 + (z1 - z0 - lag) * (i + 0.5) / prover
        loops = lagsnitt(tris, z)
        ytre = [l for l in loops if l[1] > 0]
        tall.append(len(ytre))
        L = sum(l[2] for l in loops)                # kantlengde i laget (alle løkker)
        A = sum(l[1] for l in loops)                # netto areal
        bredde = 0.45
        vegg_lengde = L * 3                           # 3 vegger (Arachne fyller tynne vegger med færre)
        vegg_vol = min(A, vegg_lengde * bredde) * lag
        fyll_areal = max(0.0, A - vegg_lengde * bredde)
        fyll_lengde = fyll_areal * 0.15 / bredde       # 15 % gyroid
        t_vegg = L / 100 + 2 * L / 200                 # yttervegg 100 mm/s, 2 innervegger 200 mm/s
        t_fyll = fyll_lengde / 250
        t_flyt = (vegg_vol + fyll_areal * 0.15 * lag) / 18   # maks 18 mm³/s
        t = max(t_vegg + t_fyll, t_flyt) + len(loops) * 0.35 + 0.3   # forflytning/retraksjon per løkke + lagskifte
        tid += t
    tid *= n_lag / prover
    tall.sort()
    return tall[0], tall[len(tall) // 2], tall[-1], tid / 3600


def main():
    bare_mal = '--bare-mal' in sys.argv
    args = [a for a in sys.argv[1:] if a != '--bare-mal']
    root = Path(args[0] if args else 'stl')
    vol_maks = byggevolum(args[1] if len(args) > 1 else 'k2')
    maks_g = float(args[2]) if len(args) > 2 else 0.0
    rows, bad, total_g, total_t = [], [], 0.0, 0.0
    for f in sorted(root.rglob('*.stl')):
        tris = read_stl(f.read_bytes())
        if not tris:
            rows.append((str(f.relative_to(root)), 0, '-', '-', '-', '-', 'TOM'))
            bad.append(f.name)
            continue
        xs = [v[0] for t in tris for v in t]
        ys = [v[1] for t in tris for v in t]
        zs = [v[2] for t in tris for v in t]
        dim = (max(xs) - min(xs), max(ys) - min(ys), max(zs) - min(zs))
        # Volum via signerte tetraedre (lukket mesh) → cm³ → gram PETG (massivt)
        vol = abs(sum((a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6.0 for a, b, c in tris)) / 1000.0
        g = vol * 1.27
        total_g += g
        oyer, bro, areal = analyser(tris)
        feil = []
        if not all(d <= m + 0.01 for d, m in zip(dim, vol_maks)):
            feil.append(f'FOR STOR (> {vol_maks[0]:g} × {vol_maks[1]:g} × {vol_maks[2]:g} mm)')
        if maks_g > 0 and 'modul' in f.stem and g > maks_g:
            feil.append(f'FOR TUNG (> {maks_g:g} g)')
        if oyer and not bare_mal:
            feil.append(f'{len(oyer)} ØYER (' + ', '.join(f'z={o[2]:.1f}' for o in oyer[:4]) + ('…' if len(oyer) > 4 else '') + ')')
        if bro > MAKS_BRO and not bare_mal:
            feil.append(f'BRO {bro:.0f} mm (> {MAKS_BRO:g})')
        status = '; '.join(feil) or 'ok'
        rmin, rtyp, rmaks, timer = lagregioner(tris)
        total_t += timer
        rows.append((str(f.relative_to(root)), len(tris), ' × '.join(f'{d:.1f}' for d in dim), f'{vol:.0f} cm³ · {g:.0f} g',
                     f'{len(oyer)} · {bro:.0f} mm · {areal / 100:.1f} cm²', f'{rtyp} / {rmaks} · {timer:.1f} t', status))
        if feil:
            bad.append(f.name)
    print('| Del | Trekanter | Mål (mm) | Volum · vekt (massiv PETG) | Øyer · lengste bro · overheng > 50° | Regioner per lag (typisk / maks) · tid K2 | Status |\n|---|---:|---|---:|---|---|---|')
    for r in rows:
        print('| ' + ' | '.join(str(x) for x in r) + ' |')
    print(f'\n{len(rows)} filer, {len(bad)} med feil' + (f': {", ".join(bad)}' if bad else '') + f'. Sum én av hver: {total_g / 1000:.2f} kg massivt, ca. {total_t:.0f} t på K2 (grovt).')
    return 1 if bad else 0


if __name__ == '__main__':
    sys.exit(main())

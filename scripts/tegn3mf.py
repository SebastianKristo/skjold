"""Tegner en 3MF-fil som et skyggelagt PNG-bilde (isometrisk og forfra), uten andre avhengigheter enn numpy og Pillow.
Bruk: python3 tegn3mf.py <fil.3mf> <ut.png>"""
import re, sys, zipfile
import xml.etree.ElementTree as ET
import numpy as np
from PIL import Image, ImageDraw, ImageFont

NS = '{http://schemas.microsoft.com/3dmanufacturing/core/2015/02}'


def matrise(t):
    if not t:
        return np.eye(4)
    v = [float(x) for x in t.split()]
    m = np.eye(4)
    m[:3, :3] = np.array(v[:9]).reshape(3, 3)   # 3MF: radvektorer
    m[3, :3] = v[9:12]
    return m


def les(fil):
    z = zipfile.ZipFile(fil)
    navn = [n for n in z.namelist() if n.lower().endswith('.model')]
    rot = ET.fromstring(z.read('3D/3dmodel.model' if '3D/3dmodel.model' in navn else navn[0]))
    farger = {}
    for bm in rot.iter(NS + 'basematerials'):
        farger[bm.get('id')] = [b.get('displaycolor', '#CCCCCCFF') for b in bm.findall(NS + 'base')]
    obj = {o.get('id'): o for o in rot.iter(NS + 'object')}
    deler = []

    def legg(oid, m, arvfarge):
        o = obj[oid]
        farge = arvfarge
        if o.get('pid') in farger:
            farge = farger[o.get('pid')][int(o.get('pindex', 0))]
        mesh = o.find(NS + 'mesh')
        if mesh is not None:
            v = np.array([[float(x.get('x')), float(x.get('y')), float(x.get('z'))] for x in mesh.iter(NS + 'vertex')])
            t = np.array([[int(x.get('v1')), int(x.get('v2')), int(x.get('v3'))] for x in mesh.iter(NS + 'triangle')])
            if len(t):
                vh = np.c_[v, np.ones(len(v))] @ m
                deler.append((vh[:, :3], t, farge))
        comps = o.find(NS + 'components')
        if comps is not None:
            for c in comps.findall(NS + 'component'):
                legg(c.get('objectid'), matrise(c.get('transform')) @ m, farge)

    for item in rot.find(NS + 'build').findall(NS + 'item'):
        legg(item.get('objectid'), matrise(item.get('transform')), '#D9A441FF')
    tittel = ''
    for md in rot.findall(NS + 'metadata'):
        if md.get('name') == 'Title':
            tittel = md.text or ''
    return deler, tittel


def hex2rgb(h):
    h = h.lstrip('#')
    return np.array([int(h[i:i + 2], 16) for i in (0, 2, 4)], float)


def tegn(deler, rot, w, h):
    V, F, C = [], [], []
    off = 0
    for v, t, farge in deler:
        V.append(v); F.append(t + off); C.append(np.repeat(hex2rgb(farge)[None], len(t), 0)); off += len(v)
    V = np.vstack(V); F = np.vstack(F); C = np.vstack(C)
    V = V - (V.min(0) + V.max(0)) / 2
    P = V @ rot.T
    tri = P[F]
    n = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0])
    ln = np.linalg.norm(n, axis=1); ok = ln > 1e-12
    tri, n, C = tri[ok], n[ok] / ln[ok, None], C[ok]
    lys = np.array([-0.4, 0.5, 0.75]); lys /= np.linalg.norm(lys)
    shade = 0.35 + 0.65 * np.abs(n @ lys)
    farger = np.clip(C * shade[:, None], 0, 255).astype(int)
    xy = tri[:, :, :2]
    mn, mx = xy.reshape(-1, 2).min(0), xy.reshape(-1, 2).max(0)
    s = min((w - 40) / (mx[0] - mn[0] + 1e-9), (h - 40) / (mx[1] - mn[1] + 1e-9))
    xy = (xy - (mn + mx) / 2) * s
    xy[:, :, 0] += w / 2; xy[:, :, 1] = h / 2 - xy[:, :, 1]
    orden = np.argsort(tri[:, :, 2].mean(1))   # bakerst først
    img = Image.new('RGB', (w, h), (11, 11, 12))
    d = ImageDraw.Draw(img)
    for i in orden:
        p = [tuple(q) for q in xy[i]]
        d.polygon(p, fill=tuple(farger[i]))
    return img


def rotasjon(ax, ay):
    ax, ay = np.radians(ax), np.radians(ay)
    rx = np.array([[1, 0, 0], [0, np.cos(ax), -np.sin(ax)], [0, np.sin(ax), np.cos(ax)]])
    rz = np.array([[np.cos(ay), -np.sin(ay), 0], [np.sin(ay), np.cos(ay), 0], [0, 0, 1]])
    return rx @ rz


def main():
    fil, ut = sys.argv[1], sys.argv[2]
    deler, tittel = les(fil)
    a = tegn(deler, rotasjon(-55, 30), 640, 480)   # skrått ovenfra
    b = tegn(deler, rotasjon(0, 0), 640, 480)      # rett ovenfra (slik den ligger på plata)
    img = Image.new('RGB', (1280, 520), (11, 11, 12))
    img.paste(a, (0, 40)); img.paste(b, (640, 40))
    d = ImageDraw.Draw(img)
    navn = fil.split('/')[-1]
    try:
        f = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 18)
    except OSError:
        f = ImageFont.load_default()
    d.text((16, 10), f'{navn}  ·  {tittel}', fill=(240, 196, 106), font=f)
    d.text((16, 495), 'Venstre: skrått ovenfra. Høyre: rett ovenfra, slik delen ligger på printerplata.', fill=(160, 160, 155), font=f)
    img.save(ut, optimize=True)


if __name__ == '__main__':
    main()

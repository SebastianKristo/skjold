#!/usr/bin/env python3
"""Gir Firefox ESR Skjold Bifrost-merket: navn, logoer og ikoner inne i omni.ja.

    python3 merk.py <mappe med Firefox-programfilene> <mappe med merkefilene>

Firefox selv endres ikke. Vi bytter bare merkevare-filene (brand.ftl, brand.properties og bildene i
chrome://branding), slik Mozilla ber om for endrede utgaver. Navnet «Firefox» vises da ikke i menyer,
dialoger og om-sider. Kun standardbiblioteket.
"""
import os
import re
import struct
import sys
import zlib
import zipfile

NAVN = "Skjold Bifrost"
KORT = "Bifrost"

# Verdiene i brand.ftl (Fluent). Alt annet i filen står urørt.
FTL = {
    "-brand-shorter-name": KORT,
    "-brand-short-name": NAVN,
    "-brand-shortcut-name": NAVN,
    "-brand-full-name": NAVN,
    "-brand-product-name": NAVN,
}
# I brandings.ftl (toolkit): bare navnene på Firefox sine egne sider.
FTL_SIDER = {
    "-firefoxview-brand-name": KORT + " oversikt",
}
PROPS = {
    "brandShorterName": KORT,
    "brandShortName": NAVN,
    "brandFullName": NAVN,
    "brandProductName": NAVN,
}
DTD = {
    "brandShorterName": KORT,
    "brandShortName": NAVN,
    "brandFullName": NAVN,
    "brandProductName": NAVN,
}


def les_jar(sti):
    """Leser en jar. Mozilla «optimerer» omni.ja (sentralkatalogen først), så vi leser den selv
    med absolutte posisjoner i stedet for zipfile, som regner feil på slike filer."""
    data = open(sti, "rb").read()
    eocd = data.rfind(b"PK\x05\x06")
    if eocd < 0:
        raise SystemExit(f"{sti}: ikke en zip")
    antall, cd_str, cd_pos = struct.unpack("<HII", data[eocd + 10:eocd + 20])
    # Optimerte jarer: posisjonen er regnet fra etter et 4-bytes hode. Finn katalogen der den faktisk er.
    if data[cd_pos:cd_pos + 4] != b"PK\x01\x02":
        cd_pos = data.find(b"PK\x01\x02")
    filer = []
    p = cd_pos
    for _ in range(antall):
        if data[p:p + 4] != b"PK\x01\x02":
            raise SystemExit(f"{sti}: ødelagt sentralkatalog")
        (metode, _t, _d, crc, csize, usize, nlen, elen, klen) = struct.unpack("<HHHIIIHHH", data[p + 10:p + 34])
        lok = struct.unpack("<I", data[p + 42:p + 46])[0]
        navn = data[p + 46:p + 46 + nlen].decode("utf-8")
        p += 46 + nlen + elen + klen
        if data[lok:lok + 4] != b"PK\x03\x04":
            raise SystemExit(f"{sti}: fant ikke {navn}")
        lnlen, lelen = struct.unpack("<HH", data[lok + 26:lok + 30])
        start = lok + 30 + lnlen + lelen
        raa = data[start:start + csize]
        if metode == 0:
            innhold = raa
        elif metode == 8:
            innhold = zlib.decompress(raa, -15)
        else:
            raise SystemExit(f"{sti}: ukjent komprimering for {navn}")
        if len(innhold) != usize or (zlib.crc32(innhold) & 0xFFFFFFFF) != crc:
            raise SystemExit(f"{sti}: feil innhold i {navn}")
        filer.append((navn, innhold))
    return filer


def skriv_jar(sti, filer):
    tmp = sti + ".ny"
    with zipfile.ZipFile(tmp, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as z:
        for navn, innhold in filer:
            info = zipfile.ZipInfo(navn, date_time=(2010, 1, 1, 0, 0, 0))
            info.compress_type = zipfile.ZIP_STORED if navn.endswith("/") else zipfile.ZIP_DEFLATED
            info.external_attr = 0o644 << 16
            z.writestr(info, innhold)
    os.replace(tmp, sti)


def bytt_ftl(tekst, verdier):
    n = 0
    for nokkel, verdi in verdier.items():
        tekst, k = re.subn(rf"^{re.escape(nokkel)}\s*=.*$", f"{nokkel} = {verdi}", tekst, flags=re.M)
        n += k
    return tekst, n


def bytt_props(tekst, verdier):
    n = 0
    for nokkel, verdi in verdier.items():
        tekst, k = re.subn(rf"^{re.escape(nokkel)}\s*=.*$", f"{nokkel}={verdi}", tekst, flags=re.M)
        n += k
    return tekst, n


def bytt_dtd(tekst, verdier):
    n = 0
    for nokkel, verdi in verdier.items():
        tekst, k = re.subn(rf'<!ENTITY\s+{re.escape(nokkel)}\s+"[^"]*"\s*>', f'<!ENTITY {nokkel} "{verdi}">', tekst)
        n += k
    return tekst, n


def merk_jar(sti, bilder):
    filer = les_jar(sti)
    endret = {"tekst": 0, "bilder": 0}
    ny = []
    for navn, innhold in filer:
        base = navn.rsplit("/", 1)[-1]
        if "/branding/" in navn or navn.startswith("branding/"):
            if base == "brand.ftl":
                t, k = bytt_ftl(innhold.decode("utf-8"), FTL)
                innhold, endret["tekst"] = t.encode("utf-8"), endret["tekst"] + k
            elif base == "brandings.ftl":
                t, k = bytt_ftl(innhold.decode("utf-8"), FTL_SIDER)
                innhold, endret["tekst"] = t.encode("utf-8"), endret["tekst"] + k
            elif base == "brand.properties":
                t, k = bytt_props(innhold.decode("utf-8"), PROPS)
                innhold, endret["tekst"] = t.encode("utf-8"), endret["tekst"] + k
            elif base == "brand.dtd":
                t, k = bytt_dtd(innhold.decode("utf-8"), DTD)
                innhold, endret["tekst"] = t.encode("utf-8"), endret["tekst"] + k
            elif "/content/branding/" in "/" + navn and base in bilder:
                innhold = bilder[base]
                endret["bilder"] += 1
        ny.append((navn, innhold))
    if endret["tekst"] or endret["bilder"]:
        skriv_jar(sti, ny)
    return endret


def main():
    if len(sys.argv) != 3:
        raise SystemExit(__doc__)
    gred, merke = sys.argv[1], sys.argv[2]
    bilder = {f: open(os.path.join(merke, f), "rb").read() for f in os.listdir(merke)
              if f.endswith((".png", ".svg"))}
    sum_tekst = 0
    for jar in (os.path.join(gred, "omni.ja"), os.path.join(gred, "browser", "omni.ja")):
        if not os.path.isfile(jar):
            print(f"merk: finner ikke {jar}")
            continue
        e = merk_jar(jar, bilder)
        sum_tekst += e["tekst"]
        print(f"merk: {os.path.relpath(jar, gred)}: {e['tekst']} navn og {e['bilder']} bilder byttet")
    # Vindusikonet på Linux og Windows ligger utenfor omni.ja.
    standard = os.path.join(gred, "browser", "chrome", "icons", "default")
    if os.path.isdir(standard):
        for f in os.listdir(standard):
            m = re.fullmatch(r"default(\d+)\.png", f)
            if m and f"icon{m.group(1)}.png" in bilder:
                open(os.path.join(standard, f), "wb").write(bilder[f"icon{m.group(1)}.png"])
                print(f"merk: vindusikon {f} byttet")
    if sum_tekst == 0:
        raise SystemExit("merk: fant ingen merkevare-tekst å bytte (har Firefox endret filene?)")


if __name__ == "__main__":
    main()

#!/usr/bin/env python3
"""Kjerneparametrene for oppstartsskjermen (cmdline.txt): ingen tekst fra Linux på skjermen.

    python3 pi/tools/kjerne_cmdline.py /boot/firmware/cmdline.txt     (skriver «endret» når fila ble endret)

Legger bare til det som mangler, og rører ikke parametre som allerede står der (heller ikke med en annen verdi).
console=tty1 flyttes til tty3, så kjernemeldinger havner der i stedet for på skjermen. Trygg å kjøre flere ganger.
Trenger bare Python (ikke Pillow), så den virker også når bildene ikke kan lages.
"""
import os
import sys

# rekkefølgen de legges til i
PARAMETRE = ("quiet", "splash", "plymouth.ignore-serial-consoles", "logo.nologo", "vt.global_cursor_default=0",
             "loglevel=3", "rd.udev.log_level=3", "systemd.show_status=false", "consoleblank=0")


def oppdater(tekst: str) -> str:
    """Returner den nye cmdline-teksten (én linje, med linjeskift hvis originalen hadde det)."""
    linjer = tekst.splitlines()
    forste = linjer[0] if linjer else ""
    deler = forste.split()
    deler = ["console=tty3" if d == "console=tty1" else d for d in deler]
    if deler.count("console=tty3") > 1:   # console=tty1 og console=tty3 sto der begge
        i = deler.index("console=tty3")
        deler = deler[:i + 1] + [d for d in deler[i + 1:] if d != "console=tty3"]
    nokler = {d.split("=", 1)[0] for d in deler}
    for p in PARAMETRE:
        nokkel = p.split("=", 1)[0]
        if nokkel in nokler:
            continue
        if p == "splash" and ("nosplash" in nokler or "plymouth.enable" in nokler):
            continue   # noen har slått av oppstartsskjermen med vilje
        deler.append(p)
        nokler.add(nokkel)
    ny = " ".join(deler)
    if ny == " ".join(forste.split()):
        return tekst   # ingenting å gjøre: behold fila nøyaktig som den var
    return "\n".join([ny] + linjer[1:]) + ("\n" if tekst.endswith("\n") or not tekst else "")


def main() -> int:
    if len(sys.argv) != 2:
        print(__doc__.strip(), file=sys.stderr)
        return 2
    fil = sys.argv[1]
    gammel = open(fil, encoding="utf-8").read()
    ny = oppdater(gammel)
    if ny != gammel:
        if not os.path.exists(fil + ".skjold-bak"):   # første gang: ta vare på originalen
            with open(fil + ".skjold-bak", "w", encoding="utf-8") as fh:
                fh.write(gammel)
        tmp = fil + ".ny"
        with open(tmp, "w", encoding="utf-8") as fh:
            fh.write(ny)
            fh.flush()
            os.fsync(fh.fileno())
        os.replace(tmp, fil)
        print("endret")
    return 0


if __name__ == "__main__":
    sys.exit(main())

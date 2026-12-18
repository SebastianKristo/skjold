"""Oppstartsskjermen: kjerneparametrene (pi/tools/kjerne_cmdline.py) og det animerte Plymouth-temaet (pi/skjold_splash.py).

Kjør:  cd pi && python3 -m pytest -q tests/test_oppstart.py
"""
import os
import re
import subprocess
import sys
import tempfile
import unittest

HER = os.path.dirname(os.path.abspath(__file__))
PI = os.path.dirname(HER)
sys.path.insert(0, PI)
sys.path.insert(0, os.path.join(PI, "tools"))
import kjerne_cmdline as kc  # noqa: E402

PI_OS = "console=serial0,115200 console=tty1 root=PARTUUID=1234abcd-02 rootfstype=ext4 fsck.repair=yes rootwait cfg80211.ieee80211_regdom=NO\n"


class Cmdline(unittest.TestCase):
    def test_legger_til_det_som_mangler(self):
        ny = kc.oppdater(PI_OS)
        d = ny.split()
        self.assertTrue(ny.endswith("\n") and ny.count("\n") == 1)
        self.assertIn("console=tty3", d)
        self.assertNotIn("console=tty1", d)
        for p in ("quiet", "splash", "plymouth.ignore-serial-consoles", "logo.nologo", "vt.global_cursor_default=0",
                  "loglevel=3", "rd.udev.log_level=3"):
            self.assertIn(p, d)
        # det som sto der fra før, står fortsatt der, i samme rekkefølge
        self.assertEqual(d[:7], ["console=serial0,115200", "console=tty3", "root=PARTUUID=1234abcd-02", "rootfstype=ext4",
                                 "fsck.repair=yes", "rootwait", "cfg80211.ieee80211_regdom=NO"])

    def test_idempotent(self):
        en = kc.oppdater(PI_OS)
        self.assertEqual(kc.oppdater(en), en)
        self.assertEqual(kc.oppdater(kc.oppdater(en)), en)

    def test_rorer_ikke_eksisterende_verdier(self):
        ny = kc.oppdater("root=/dev/mmcblk0p2 loglevel=7 quiet splash rootwait\n").split()
        self.assertIn("loglevel=7", ny)
        self.assertNotIn("loglevel=3", ny)
        self.assertEqual(ny.count("quiet"), 1)
        self.assertEqual(ny.count("splash"), 1)

    def test_ingen_dobbel_tty3(self):
        ny = kc.oppdater("console=tty1 console=tty3 root=/dev/sda2\n").split()
        self.assertEqual(ny.count("console=tty3"), 1)

    def test_nosplash_respekteres(self):
        self.assertNotIn("splash", kc.oppdater("root=/dev/sda2 nosplash\n").split())

    def test_uendret_fil_er_byte_for_byte_lik(self):
        ferdig = kc.oppdater(PI_OS)
        med_mellomrom = ferdig.replace(" ", "  ", 1)
        self.assertEqual(kc.oppdater(med_mellomrom), med_mellomrom)

    def test_kommandolinje(self):
        with tempfile.TemporaryDirectory() as d:
            f = os.path.join(d, "cmdline.txt")
            open(f, "w").write(PI_OS)
            kjor = lambda: subprocess.run([sys.executable, os.path.join(PI, "tools", "kjerne_cmdline.py"), f],
                                          capture_output=True, text=True, check=True).stdout.strip()
            self.assertEqual(kjor(), "endret")
            self.assertEqual(open(f + ".skjold-bak").read(), PI_OS)
            etter = open(f).read()
            self.assertEqual(kjor(), "")
            self.assertEqual(open(f).read(), etter)


try:
    import PIL  # noqa: F401
    import skjold_splash as sp
except ImportError:   # uten Pillow: bare cmdline-testene
    sp = None


@unittest.skipIf(sp is None, "trenger Pillow")
class Tema(unittest.TestCase):
    KILDE = os.path.join(PI, "touch", "oppstart")

    def test_bildene_finnes(self):
        for f in ("glod.png", "halo.png", "ordmerke.png", "prikk.png", "stolpe-22.png", "stolpe-33.png", "stolpe-42.png",
                  "stolpe-gull.png", *sp.MODUS_TEKST):
            self.assertTrue(os.path.isfile(os.path.join(self.KILDE, f)), f)

    def test_lag_tema_dreid_og_skalert(self):
        from PIL import Image
        with tempfile.TemporaryDirectory() as d:
            # S1: panelet melder 400 × 960 og er dreid 90°: logisk 960 × 400
            s = sp.lag_tema(self.KILDE, d, 90, "Skjold S1", (400, 960))
            self.assertAlmostEqual(s, round(min(960 / 1024, 400 / 600), 3))
            st = Image.open(os.path.join(d, "stolpe-42.png"))
            self.assertGreater(st.width, st.height)   # dreid: stolpen ligger
            self.assertTrue(os.path.isfile(os.path.join(d, "navn.png")))
            script = open(os.path.join(d, "skjold.script"), encoding="utf-8").read()
            self.assertIn("ROT = 90;", script)
            self.assertIn(f"SKALA = {s!r};", script)
            self.assertNotIn("@", script)
            # samme resultat to ganger (installasjonen sammenligner filene og oppdaterer initramfs bare ved endring)
            with tempfile.TemporaryDirectory() as d2:
                sp.lag_tema(self.KILDE, d2, 90, "Skjold S1", (400, 960))
                for f in os.listdir(d):
                    self.assertEqual(open(os.path.join(d, f), "rb").read(), open(os.path.join(d2, f), "rb").read(), f)

    def test_uten_navn_og_ukjent_skjerm(self):
        with tempfile.TemporaryDirectory() as d:
            self.assertEqual(sp.lag_tema(self.KILDE, d, 0, "  ", None), 1.0)
            self.assertFalse(os.path.exists(os.path.join(d, "navn.png")))

    def test_scriptet_har_samme_maal_som_python(self):
        """skjold.script og skjold_splash.py (forhåndsvisningen) må ha samme plassering og tider."""
        s = open(os.path.join(PI, "touch", "skjold.script"), encoding="utf-8").read()
        self.assertIn(f"TOPP = LH / 2 - {-sp.LOGO_TOPP} * s;", s)
        self.assertIn(f"ORD_Y = LH / 2 + {sp.ORD_Y} * s;", s)
        self.assertIn(f"NAVN_Y = LH / 2 + {sp.NAVN_Y} * s;", s)
        self.assertIn(f"GLOD_Y = LH / 2 - {-sp.GLOD_Y} * s;", s)
        self.assertIn(f"U = {sp.ENHET:g} * s;", s)
        self.assertIn(f"({sp.STOLPE_B} + {sp.MELLOM}) * U", s)
        self.assertIn(f"* {sp.PRIKK_AVSTAND} * s, PRIKK_Y", s)
        start = {int(i): float(v) for i, v in re.findall(r"START\[(\d)\] = ([\d.]+);", s)}
        self.assertEqual(tuple(start[i] for i in range(5)), sp.START)

    def test_tidslinje(self):
        t0, ferdig = sp.tidslinje(0), sp.tidslinje(4)
        self.assertEqual(t0["stolper"], [0, 0, 0, 0, 0])
        self.assertEqual((t0["ord"], t0["tekst"], t0["gull"]), (0, 0, 0))
        self.assertEqual(ferdig["stolper"], [1, 1, 1, 1, 1])
        self.assertEqual(ferdig["gull"], 1)
        self.assertAlmostEqual(ferdig["tekst"], 0.5)
        # midtstolpen vokser sist, og lyser gull først når den er ferdig
        self.assertEqual(max(range(5), key=lambda i: sp.START[i]), 2)
        self.assertEqual(sp.tidslinje(1.3)["gull"], 0)
        # omstart/avslutning: alt vises med en gang (etter en kort inntoning)
        r = sp.tidslinje(0.6, "reboot")
        self.assertEqual(r["stolper"], [1, 1, 1, 1, 1])
        self.assertGreater(r["tekst"], 0.7)

    def test_ramme(self):
        with tempfile.TemporaryDirectory() as d:
            s = sp.lag_tema(self.KILDE, d, 0, "Skjold Touch", (1024, 600))
            im = sp.ramme(d, 1024, 600, 3.0, "boot", s)
            self.assertEqual(im.size, (1024, 600))
            self.assertEqual(im.getpixel((5, 5)), sp.BAKGRUNN)
            # midtstolpen er gull midt i logoen
            r, g, b = im.getpixel((512, round(300 + (sp.LOGO_TOPP + 30) * s)))
            self.assertTrue(r > 180 and 120 < g < 190 and b < 110, (r, g, b))


class SnuOppstart(unittest.TestCase):
    """SKJOLD_UI_INVERTER=1: pi/tools/snu_splash.py snur bakgrunnen og bildene i temaet."""

    def test_snur_bakgrunnen_i_scriptet(self):
        import snu_splash
        inn = "Window.SetBackgroundTopColor(0.043, 0.043, 0.047);\nWindow.SetBackgroundBottomColor(0.043, 0.043, 0.047);\n"
        ut = snu_splash.snu_script(inn)
        self.assertEqual(ut.count("(0.957, 0.957, 0.953)"), 2)
        self.assertEqual(snu_splash.snu_script(ut), inn)

    def test_snur_fargene_men_ikke_gjennomsiktigheten(self):
        try:
            from PIL import Image
        except ImportError:
            self.skipTest("mangler Pillow")
        import snu_splash
        with tempfile.TemporaryDirectory() as d:
            Image.new("RGBA", (4, 4), (217, 164, 65, 128)).save(os.path.join(d, "stolpe-gull.png"))
            with open(os.path.join(d, "skjold.script"), "w") as fh:
                fh.write("Window.SetBackgroundTopColor(0.043, 0.043, 0.047);")
            self.assertTrue(snu_splash.snu_tema(d))
            self.assertEqual(Image.open(os.path.join(d, "stolpe-gull.png")).getpixel((1, 1)), (38, 91, 190, 128))
            self.assertIn("0.957", open(os.path.join(d, "skjold.script")).read())


if __name__ == "__main__":
    unittest.main()

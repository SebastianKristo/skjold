"""mDNS-søkene bruker én felles Zeroconf, så de ikke lekker en event loop hver gang (S1: «Too many open files»)."""
import os
import sys
import types
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))


class FalskZeroconf:
    laget = 0

    def __init__(self):
        FalskZeroconf.laget += 1
        self.lukket = False

    def close(self):
        self.lukket = True

    def get_service_info(self, t, n, ms):
        return None


class FalskBrowser:
    stoppet = 0

    def __init__(self, zc, typ, lytter):
        lytter.add_service(zc, typ, "skjold-kassett-1." + typ)

    def cancel(self):
        FalskBrowser.stoppet += 1


class FellesZeroconf(unittest.TestCase):
    def setUp(self):
        self.modul = types.SimpleNamespace(Zeroconf=FalskZeroconf, ServiceBrowser=FalskBrowser)
        self.p = mock.patch.dict(sys.modules, {"zeroconf": self.modul})
        self.p.start()
        import skjold_mdns
        skjold_mdns._zc = None
        FalskZeroconf.laget = FalskBrowser.stoppet = 0
        self.mdns = skjold_mdns

    def tearDown(self):
        self.mdns._zc = None
        self.p.stop()

    def test_mange_sok_en_instans(self):
        import skjold_esphome
        import skjold_ha
        import skjold_ma
        with mock.patch("time.sleep"):
            for _ in range(50):
                skjold_esphome.discover(timeout=0)
            skjold_ha.discover(0)
            skjold_ma.discover(0)
        self.assertEqual(FalskZeroconf.laget, 1)          # før: én ny Zeroconf (og en lekket loop) per søk
        self.assertFalse(self.mdns.felles().lukket)       # den felles instansen skal ikke lukkes
        self.assertEqual(FalskBrowser.stoppet, 52)        # hvert søk stopper sin egen ServiceBrowser


class FdVakt(unittest.TestCase):
    def test_teller_typer(self):
        import ki_amp_daemon as d
        t = d.fd_typer()
        self.assertTrue(t)
        self.assertTrue(all(isinstance(v, int) for v in t.values()))

    def test_starter_paa_nytt_ved_grensen(self):
        import ki_amp_daemon as d
        with mock.patch.object(d, "FD_GRENSE", 1), mock.patch("os._exit") as ut, mock.patch("builtins.print"):
            d._fd_vakt()
            ut.assert_called_once_with(3)


if __name__ == "__main__":
    unittest.main()

"""Rettelser fra gjennomgangen før lansering: opphav (Origin), hemmeligheter i status, maks volum, atomisk lagring,
AirPlay som spiller bak en annen kilde, og standby på AUX/USB.

Kjør:  python3 -m unittest pi.tests.test_herding -v
"""
import json
import os
import sys
import tempfile
import unittest
from unittest import mock

HER = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HER))
import ki_amp_daemon as d  # noqa: E402


class Req:
    def __init__(self, origin=None, host="skjold-stue.local:8765", method="POST"):
        self.headers = {"Origin": origin} if origin else {}
        self.host, self.method = host, method


class Origin(unittest.TestCase):
    def test_tillatt(self):
        for o in (None, "http://skjold-stue.local:8765", "capacitor://localhost", "https://localhost", "http://localhost:4173",
                  "http://192.168.1.97:8765", "http://192.168.1.20", "http://homeassistant.local:8123", "http://homeassistant:8123",
                  "http://[fe80::1]:8765"):
            self.assertTrue(d._origin_ok(Req(o)), o)

    def test_fremmed_nettside_avvises(self):
        for o in ("https://ond.example.com", "http://8.8.8.8", "https://skjold-stue.local.example.com", "null"):
            self.assertFalse(d._origin_ok(Req(o)), o)

    def test_egen_liste(self):
        with mock.patch.object(d, "CORS_EXTRA", {"https://ha.mitt-domene.no"}):
            self.assertTrue(d._origin_ok(Req("https://ha.mitt-domene.no")))


class Hemmeligheter(unittest.TestCase):
    def test_status_uten_passord_og_tokens(self):
        s = {"vmax": 1, "ndUrl": "http://nas:4533", "ndUser": "per", "ndPass": "hemmelig", "plexToken": "t", "ytmCookie": "c",
             "maToken": "m", "plugins": {"mqtt": {"password": "p"}}}
        with mock.patch.dict(d.state, {"settings": s}):
            pub = d.public_settings()
            st = json.dumps(d.read_status())
        self.assertEqual(pub, {"vmax": 1, "ndUrl": "http://nas:4533", "ndUser": "per"})
        for hem in ("hemmelig", "plexToken", "ytmCookie", "maToken"):
            self.assertNotIn(hem, st)


class Volum(unittest.TestCase):
    def test_maks_volum_gjelder_alle_veier(self):
        with mock.patch.dict(d.state, {"settings": {**d.state.get("settings", {}), "vmax": 3}, "volume": 20}), \
                mock.patch.object(d, "apply_volume"), mock.patch.object(d, "changed"):
            d.set_volume(100)
            self.assertEqual(d.state["volume"], 70)


class Lagring(unittest.TestCase):
    def test_atomisk_og_bare_ved_endring(self):
        t = tempfile.mkdtemp(prefix="ki-st-")
        fil = os.path.join(t, "state.json")
        with mock.patch.object(d, "STATE_FILE", fil), mock.patch.object(d, "_saved_state", [""]), mock.patch.object(d, "_state_loaded", [True]):
            d.save_state()
            self.assertTrue(json.load(open(fil))["input"])
            self.assertFalse(os.path.exists(fil + ".tmp"))
            m = os.stat(fil).st_mtime_ns
            with mock.patch.object(d.os, "replace") as rep:
                d.save_state()          # ingen endring → ingen skriving (sparer SD-kortet)
                rep.assert_not_called()
            self.assertEqual(os.stat(fil).st_mtime_ns, m)


class LagringFraFlereTraader(unittest.TestCase):
    def test_samtidig_lagring_gir_hel_fil(self):
        """changed() kalles fra mange tråder. Før delte de .tmp-fila, og en halvskrevet fil kunne byttes inn."""
        import threading
        t = tempfile.mkdtemp(prefix="ki-st-")
        fil = os.path.join(t, "state.json")
        feil = []
        with mock.patch.object(d, "STATE_FILE", fil), mock.patch.object(d, "_saved_state", [""]), \
                mock.patch.object(d, "_state_loaded", [True]), mock.patch.dict(d.state, {"volume": 0}), \
                mock.patch("builtins.print", side_effect=lambda *a, **k: feil.append(a)):
            def lagre(n):
                for i in range(40):
                    d.state["volume"] = n * 100 + i
                    d.save_state()
            tr = [threading.Thread(target=lagre, args=(n,)) for n in range(6)]
            for x in tr:
                x.start()
            for x in tr:
                x.join()
            self.assertEqual(feil, [])
            self.assertIn("volume", json.load(open(fil)))
            self.assertFalse(os.path.exists(fil + ".tmp"))


class LagringForLasting(unittest.TestCase):
    def test_lagrer_ikke_for_fila_er_lest(self):
        t = tempfile.mkdtemp(prefix="ki-st-")
        fil = os.path.join(t, "state.json")
        json.dump({"settings": {"ndEn": True}}, open(fil, "w"))
        with mock.patch.object(d, "STATE_FILE", fil), mock.patch.object(d, "_saved_state", [""]), mock.patch.object(d, "_state_loaded", [False]):
            d.save_state()   # f.eks. en tråd som kaller changed() før main() – skal ikke overskrive
            self.assertEqual(json.load(open(fil))["settings"], {"ndEn": True})


class Kildebytte(unittest.TestCase):
    def test_airplay_bak_radio_pauses(self):
        kall = []
        with mock.patch.object(d, "read_raw", return_value={"playing": True, "source": "airplay"}), \
                mock.patch.object(d, "read_status", return_value={"playing": False, "source": "radio"}), \
                mock.patch.object(d, "_busctl", side_effect=lambda *a: kall.append(a)), \
                mock.patch.object(d.threading, "Thread"), \
                mock.patch.dict(d.lyr.info, {"mode": "stop"}), mock.patch.dict(d.spotify, {"playing": False}), \
                mock.patch.dict(d.plex, {"playing": False}):
            d._pause_others("radio")
        self.assertTrue(any(a[-1] == "Pause" and a[1] == d.SPS[0] for a in kall), kall)

    def test_airplay_valgt_pauses_ikke(self):
        kall = []
        with mock.patch.object(d, "read_raw", return_value={"playing": True, "source": "airplay"}), \
                mock.patch.object(d, "read_status", return_value={"playing": True, "source": "airplay"}), \
                mock.patch.object(d, "_busctl", side_effect=lambda *a: kall.append(a)), \
                mock.patch.dict(d.lyr.info, {"mode": "stop"}), mock.patch.dict(d.spotify, {"playing": False}), \
                mock.patch.dict(d.plex, {"playing": False}):
            d._pause_others("airplay")
        self.assertEqual(kall, [])



class UgyldigKropp(unittest.TestCase):
    """Ødelagt eller uventet innhold i en forespørsel gir 400 med forklaring, ikke 500."""

    def kjor(self, handler, method="POST"):
        import asyncio

        class R:
            path, headers, host = "/api/x", {}, "skjold.local:8765"
        R.method = method
        return asyncio.run(d.cors_mw(R(), handler))

    def test_odelagt_json(self):
        async def h(_r):
            return json.loads("{ikke json")
        resp = self.kjor(h)
        self.assertEqual(resp.status, 400)
        self.assertIn("ugyldig JSON", resp.text)

    def test_manglende_felt_og_feil_type(self):
        async def mangler(_r):
            return {}["volume"]

        async def liste(_r):
            return [].get("x")
        self.assertEqual(self.kjor(mangler).status, 400)
        self.assertIn("mangler", self.kjor(mangler).text)
        self.assertEqual(self.kjor(liste).status, 400)

    def test_lesing_skjuler_ikke_feil(self):
        async def h(_r):
            return {}["x"]
        with self.assertRaises(KeyError):          # en feil i en GET er vår egen, og skal synes i loggen som før
            self.kjor(h, "GET")


class VaakneVedSignal(unittest.TestCase):
    """«Slå på ved signal»: noe som begynner å spille i standby slår forsterkeren på."""

    def test_vaakner_naar_noe_begynner(self):
        v, q = d.wake_decision(False, False, None, False, True, 60)
        self.assertEqual((v, q), (False, True))                      # stille i standby: klar til å våkne
        self.assertEqual(d.wake_decision(False, True, "airplay", q, True, 60), (True, False))
        self.assertEqual(d.wake_decision(False, True, "bt", True, True, 60)[0], True)

    def test_spretter_ikke_paa_igjen(self):
        # telefonen overser «pause» og spiller videre etter at du slo av: ikke våkn før det har vært stille
        self.assertEqual(d.wake_decision(False, True, "airplay", False, True, 60), (False, False))
        self.assertEqual(d.wake_decision(False, True, "airplay", True, True, 3)[0], False)     # rett etter «av»

    def test_av_i_innstillingene_og_andre_kilder(self):
        self.assertFalse(d.wake_decision(False, True, "airplay", True, False, 60)[0])
        self.assertFalse(d.wake_decision(False, True, "radio", True, True, 60)[0])
        self.assertEqual(d.wake_decision(True, True, "airplay", True, True, 60), (False, False))   # allerede på

    def test_mottakerne_staar_i_standby(self):
        kall = []
        with mock.patch.object(d.subprocess, "run", side_effect=lambda a, **k: kall.append(a) or mock.Mock(returncode=0)), \
                mock.patch.object(d, "read_raw", return_value={"playing": True, "source": "airplay"}), \
                mock.patch.object(d, "_pause_others"), mock.patch.object(d, "apply_volume"), mock.patch.object(d, "HW", False), \
                mock.patch.dict(d.state, {"power": False}):
            with mock.patch.object(d, "settings", return_value={"wake": True}):
                d.apply_power()
                stopp = [a for a in kall if a[:2] == ["systemctl", "stop"]][-1]
                self.assertNotIn("shairport-sync", stopp)
                self.assertNotIn("ki-spotify", stopp)
                self.assertIn("ki-squeezelite", stopp)
                self.assertIn(["systemctl", "try-restart", "shairport-sync"], kall)     # avsenderen kobles fra
            kall.clear()
            with mock.patch.object(d, "settings", return_value={"wake": False}):
                d.apply_power()
                self.assertIn("shairport-sync", [a for a in kall if a[:2] == ["systemctl", "stop"]][-1])


class Varmevern(unittest.TestCase):
    """Uten egen temperaturføler: CPU-temperaturen holder volumet nede når kassen blir for varm."""

    def test_terskler(self):
        self.assertTrue(d.warm_decision(86, False))
        self.assertFalse(d.warm_decision(82, False))          # 78–82 °C er vanlig for en Pi i kassen
        self.assertTrue(d.warm_decision(82, True))            # slipper ikke før den er under 80
        self.assertFalse(d.warm_decision(80, True))
        self.assertTrue(d.warm_decision(None, True))          # ingen måling: behold tilstanden

    def setUp(self):
        d._warm_maal.clear()

    def test_volumtak_og_nedskruing(self):
        with mock.patch.dict(d.state, {"warm": False, "volume": 85}), mock.patch.object(d, "settings", return_value={"vmax": 0}), \
                mock.patch.object(d, "changed"), mock.patch.object(d, "set_volume") as sv, mock.patch.object(d, "cpu_temp", return_value=86.0):
            self.assertEqual(d.volume_cap(), 100)
            for _ in range(d.WARM_SNITT - 1):
                d._warm_tick()
            self.assertFalse(d.state["warm"])                 # ikke før et helt minutt med målinger
            d._warm_tick()
            self.assertTrue(d.state["warm"])
            sv.assert_called_once_with(75)
            self.assertEqual(d.volume_cap(), 75)
            with mock.patch.object(d, "settings", return_value={"vmax": 3}):
                self.assertEqual(d.volume_cap(), 70)          # 70 fra innstillingene er strengere enn varmevernet

    def test_kort_topp_laaser_ikke(self):
        """En topp over 85 °C (f.eks. under en oppdatering) skal ikke holde volumet nede når Pi-en ligger på 78–82 °C."""
        temp = iter([95.0, 95.0] + [80.5] * 40)
        with mock.patch.dict(d.state, {"warm": False, "volume": 85}), mock.patch.object(d, "settings", return_value={"vmax": 0}), \
                mock.patch.object(d, "changed"), mock.patch.object(d, "set_volume") as sv, mock.patch.object(d, "cpu_temp", side_effect=lambda: next(temp)):
            for _ in range(30):
                d._warm_tick()
            self.assertFalse(d.state["warm"])
            sv.assert_not_called()

    def test_slipper_under_80(self):
        with mock.patch.dict(d.state, {"warm": True, "volume": 75}), mock.patch.object(d, "changed"), \
                mock.patch.object(d, "cpu_temp", return_value=79.0):
            d._warm_tick()
            self.assertFalse(d.state["warm"])

    def test_av_paa_pc(self):
        """PC/Proxmox: thermal_zone0 er vertens CPU – en travel server skal ikke skru ned volumet."""
        with mock.patch.dict(d.state, {"warm": False, "volume": 85}), mock.patch.object(d, "WARM_GUARD", False), \
                mock.patch.object(d, "changed"), mock.patch.object(d, "set_volume") as sv, mock.patch.object(d, "cpu_temp", return_value=95.0):
            d._warm_tick()
            self.assertFalse(d.state["warm"])
            sv.assert_not_called()

    def test_leser_temperatur(self):
        with tempfile.TemporaryDirectory() as tmp:
            p = os.path.join(tmp, "temp"); open(p, "w").write("71234\n")
            self.assertAlmostEqual(d.cpu_temp(p), 71.234)
            self.assertIsNone(d.cpu_temp(os.path.join(tmp, "mangler")))

if __name__ == "__main__":
    unittest.main()


class DnsRebinding(unittest.TestCase):
    """En fremmed nettside som lar sitt eget navn peke til enheten, får ikke bruke API-et fra nettleseren."""

    def req(self, host, origin=None, site=None, remote="192.168.1.50"):
        r = Req(origin, host=host)
        if site:
            r.headers["Sec-Fetch-Site"] = site
        r.remote = remote
        return r

    def test_kjente_vertsnavn(self):
        for h in ("192.168.1.20:8765", "[fe80::1]:8765", "localhost:8765", "skjold-stue.local:8765", "skjold-stue:8765",
                  "skjold.lan:8765", "skjold.home.arpa", "skjold.tail1234.ts.net", "skjold-stue.local.:8765"):
            self.assertTrue(d._host_ok(self.req(h)), h)

    def test_fremmed_vertsnavn(self):
        for h in ("ond.example.com:8765", "rebind.eksempel.no", "skjold.local.example.com", ""):
            self.assertFalse(d._host_ok(self.req(h)), h)

    def test_egne_navn_og_tunnelen(self):
        with mock.patch.object(d, "HOSTS_EXTRA", {"skjold.mitt-domene.no"}):
            self.assertTrue(d._host_ok(self.req("skjold.mitt-domene.no")))
        with mock.patch.object(d, "_remote_cfg", return_value={"host": "stue.mitt-domene.no"}):
            self.assertTrue(d._host_ok(self.req("stue.mitt-domene.no")))
        self.assertTrue(d._host_ok(self.req("stue.mitt-domene.no", remote="127.0.0.1")))   # via cloudflared på enheten

    def test_mellomvaren(self):
        import asyncio

        async def h(_r):
            return d.web.json_response({"ok": True})

        def kjor(r):
            r.path = "/api/power"
            return asyncio.run(d.cors_mw(r, h))
        # Rebinding: Origin og Host er like, men navnet er fremmed
        self.assertEqual(kjor(self.req("ond.example.com:8765", origin="http://ond.example.com:8765")).status, 403)
        self.assertEqual(kjor(self.req("ond.example.com:8765", site="same-origin")).status, 403)
        # Appene, Home Assistant, Homey og curl (ingen Origin eller Sec-Fetch-Site) berøres ikke
        self.assertEqual(kjor(self.req("ond.example.com:8765")).status, 200)
        # Web-UI-et på enheten
        self.assertEqual(kjor(self.req("192.168.1.20:8765", origin="http://192.168.1.20:8765", site="same-origin")).status, 200)

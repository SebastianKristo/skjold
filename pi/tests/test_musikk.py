"""Delt oppsett med Skjold Musikk (pi/skjold_musikk.py): Cloud-oppdagelse, manuell innlogging, Podme-lån – uten nett."""
import json
import os
import stat
import sys
import tempfile
import unittest

HER = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HER))
import skjold_musikk as M  # noqa: E402
import skjold_pod as P  # noqa: E402
import skjold_podme as PM  # noqa: E402

SKY = {"url": "https://sky.eksempel.no", "id": "s1-stue", "sted": "st_abc", "noekkel": "st_abc." + "a" * 64}


class FalskNett:
    """Skjold Cloud + Musikk. Husker kallene (uten å lese tokens ut av dem i testene)."""

    def __init__(self):
        self.kall = []
        self.tokennr = 0
        self.oppe = {"http://192.168.1.20:4747"}
        self.podme = {"configured": True, "access_token": "podme-tilgang", "expiration_time": 2_000_000_000}
        self.avvis = set()   # tokens Musikk svarer 401 på

    def __call__(self, metode, url, headers, body):
        self.kall.append((metode, url, dict(headers or {}), body))
        auth = (headers or {}).get("Authorization", "")
        if url == "https://sky.eksempel.no/enhet/musikk":
            assert auth == f"Bearer {SKY['id']}.{SKY['noekkel']}"
            self.tokennr += 1
            return 200, {"servers": [{"server_id": "srv_1", "kind": "skjold-musikk", "navn": "Musikk", "expires_in": 300,
                                      "urls": {"remote": "https://musikk.eksempel.no", "local": ["http://192.168.1.21:4747", "http://192.168.1.20:4747"], "tailscale": []},
                                      "token": f"tt.{self.tokennr}.sig"}]}
        base = url.split("/api/")[0]
        if url.endswith("/api/health"):
            return (200, {"ok": True}) if base in self.oppe else (0, {})
        if auth.split(" ", 1)[-1] in self.avvis:
            return 401, {"error": "Ugyldig tjenestetoken"}
        if url.endswith("/api/skjold/enhet"):
            return 200, {"server": "skjold-musikk", "version": "0.2.0", "bruker": "Ola", "podme": {"configured": bool(self.podme.get("configured"))},
                         "lyrion": "http://192.168.1.20:9000", "fylt": ["lyrion"]}
        if url.endswith("/api/skjold/enhet/podme"):
            return 200, dict(self.podme)
        if url.endswith("/api/skjold/enhet/innlogging"):
            return 200, {"token": "musikk-bruker", "url": "https://musikk.eksempel.no"}
        return 404, {}


class MusikkTest(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.mkdtemp()
        self.nett = FalskNett()
        self.tid = [1000.0]
        self.sky = dict(SKY)
        self.endringer = []
        self.m = M.Musikk(os.path.join(self.dir, "musikk.json"), sky=lambda: self.sky, http=self.nett, clock=lambda: self.tid[0],
                          info=lambda: {"navn": "Stue", "base": "http://192.168.1.30:8765", "lyrion": "192.168.1.20:9000", "hemmelig": "x"},
                          endret=lambda: self.endringer.append(1))

    def test_gammel_server_sperrer_ikke_for_cloud(self):
        self.m.sett("gammel.local", "gammel")
        def nett(metode, url, headers, body):
            if url.startswith("http://gammel.local"):
                return 0, {}
            return self.nett(metode, url, headers, body)
        self.m.http = nett
        st = self.m.hei()
        self.assertTrue(st["koblet"])
        self.assertEqual(st["kilde"], "skjold-cloud")
        self.assertEqual(self.m._bib()[0], "http://192.168.1.20:4747")
        self.assertTrue(self.m.delt_les()["url"].startswith("http://gammel.local"))
        self.sky = {}
        self.assertFalse(self.m.status()["koblet"])
        self.assertFalse(self.m._bibtoken)

    def test_nettlogin_kun_enheten_henter_innloggingen(self):
        self.sky = {}
        svar = [{"id": "a" * 24, "kode": "234567", "key": "privat"},
                {"status": "pending"}, {"status": "approved", "token": "innlogging"}]
        def nett(metode, url, headers, body):
            if url.endswith("/api/auth/public/enhet"):
                if body:
                    self.assertEqual(body["key"], "privat")
                return 200, svar.pop(0)
            return self.nett(metode, url, headers, body)
        self.m.http = nett
        r = self.m.nettlogin("musikk.eksempel.no")
        self.assertEqual(set(r), {"id", "login", "kode"})
        with self.assertRaises(M.MusikkFeil):
            self.m.nettlogin(id_="feil")
        self.assertTrue(self.m.nettlogin(id_=r["id"])["venter"])
        st = self.m.nettlogin(id_=r["id"])
        self.assertTrue(st["koblet"])
        self.assertNotIn("token", st)
        self.assertEqual(self.m.delt_les()["token"], "innlogging")
        with self.assertRaises(M.MusikkFeil):
            self.m.nettlogin(id_=r["id"])

    def test_normaliser(self):
        self.assertEqual(M.normaliser("192.168.1.20"), "http://192.168.1.20:4747")
        self.assertEqual(M.normaliser("musikk.eksempel.no/"), "https://musikk.eksempel.no")
        self.assertEqual(M.normaliser("http://musikk.local:4747"), "http://musikk.local:4747")
        self.assertEqual(M.normaliser(""), "")

    def test_finner_musikk_via_skjold_cloud_uten_oppsett(self):
        st = self.m.hei()
        self.assertTrue(st["koblet"])
        self.assertEqual((st["kilde"], st["url"], st["navn"], st["podme"]), ("skjold-cloud", "https://musikk.eksempel.no", "Musikk", True))
        # første LAN-adresse svarer ikke, den andre gjør det
        hei = [k for k in self.nett.kall if k[1].endswith("/api/skjold/enhet")][0]
        self.assertEqual(hei[1], "http://192.168.1.20:4747/api/skjold/enhet")
        self.assertEqual(hei[2]["Authorization"], "Bearer tt.1.sig")
        self.assertEqual(hei[3], {"navn": "Stue", "base": "http://192.168.1.30:8765", "lyrion": "192.168.1.20:9000"})   # bare det Musikk trenger
        self.assertNotIn("token", json.dumps(st))
        self.assertNotIn("tt.1", json.dumps(st))

    def test_token_fra_cloud_gjenbrukes_og_fornyes_ved_401(self):
        self.m.hei(); self.m.hei()
        self.assertEqual(self.nett.tokennr, 1)                 # mellomlagret til det nesten går ut
        self.nett.avvis.add("tt.1.sig")
        self.m.hei()
        self.assertEqual(self.nett.tokennr, 2)                 # 401 ⇒ nytt token og ett nytt forsøk
        self.assertTrue(self.m.status()["koblet"])
        self.tid[0] += 300
        self.m.hei()
        self.assertEqual(self.nett.tokennr, 3)                 # utløpt ⇒ nytt

    def test_uten_hjem_og_uten_innlogging(self):
        self.sky = {}
        st = self.m.hei()
        self.assertFalse(st["koblet"]); self.assertEqual(st["kilde"], "")
        self.assertIsNone(self.m.podme_tilgang())
        with self.assertRaises(M.MusikkFeil):
            self.m.app_innlogging()

    def test_manuell_innlogging_vinner_lagres_privat_og_deles(self):
        self.m.sett("192.168.1.20", "bruker-token")
        self.assertEqual(self.endringer, [1])
        f = os.path.join(self.dir, "musikk.json")
        self.assertEqual(stat.S_IMODE(os.stat(f).st_mode), 0o600)
        st = self.m.hei()
        self.assertEqual((st["kilde"], st["url"], st["manuell"]), ("innlogging", "http://192.168.1.20:4747", True))
        self.assertEqual(self.nett.tokennr, 0)                 # Cloud trengs ikke
        self.assertEqual(self.m.delt_les(), {"url": "http://192.168.1.20:4747", "token": "bruker-token"})
        self.assertEqual(self.m.app_innlogging(), {"url": "http://192.168.1.20:4747", "token": "bruker-token", "kilde": "innlogging", "navn": ""})
        with self.assertRaises(M.MusikkFeil):
            self.m.sett("192.168.1.20", "")
        self.m.sett("", "")                                    # glem: tilbake til Cloud
        self.assertEqual(self.m.hei()["kilde"], "skjold-cloud")

    def test_mottatt_fra_en_annen_enhet_deles_ikke_videre(self):
        self.m.delt_skriv({"url": "192.168.1.20", "token": "t"})
        self.assertEqual(self.endringer, [])
        self.assertEqual(self.m.status()["fra"], "deling")
        self.m.delt_skriv({"url": "", "token": ""})
        self.assertEqual(self.m.delt_les(), {"url": "", "token": ""})

    def test_appen_far_innlogging_via_cloud(self):
        out = self.m.app_innlogging("Olas iPhone")
        self.assertEqual(out["kilde"], "skjold-cloud"); self.assertEqual(out["token"], "musikk-bruker")
        self.assertEqual(out["url"], "https://musikk.eksempel.no"); self.assertEqual(out["lan"], "http://192.168.1.20:4747")
        kall = [k for k in self.nett.kall if k[1].endswith("/innlogging")][0]
        self.assertEqual(kall[3], {"navn": "Olas iPhone"})

    def test_podme_lanes_og_mellomlagres(self):
        self.m.hei()
        self.assertTrue(self.m.har_podme())
        p = self.m.podme_tilgang()
        self.assertEqual(p["access_token"], "podme-tilgang")
        n = len(self.nett.kall)
        self.m.podme_tilgang()
        self.assertEqual(len(self.nett.kall), n)               # ingen nye kall før den går ut
        self.nett.podme = {"configured": False}
        self.m._podme = {}
        self.assertIsNone(self.m.podme_tilgang())
        self.assertFalse(self.m.har_podme())

    def test_ingen_token_i_adresser(self):
        self.m.hei(); self.m.podme_tilgang(); self.m.app_innlogging()
        for _, url, _, _ in self.nett.kall:
            self.assertNotIn("tt.", url); self.assertNotIn("token", url)


class PodmeLaan(unittest.TestCase):
    def test_lant_nokkel_brukes_og_egen_innlogging_er_reserve(self):
        d = tempfile.mkdtemp()
        lan = [{"access_token": "lant", "expiration_time": 9_999_999_999}]
        pm = PM.Podme("", "", os.path.join(d, "t.json"), laan=lambda: lan[0])
        self.assertEqual(pm._token(), "lant")
        lan[0] = None
        pm._lant = None
        with self.assertRaises(PM.PodmeError):
            pm._token()                                        # ingen reserve
        egen = PM.Podme("a@eksempel.no", "x", os.path.join(d, "t2.json"), laan=lambda: None)
        egen._refresh = lambda: None
        egen._login = lambda: {"access_token": "egen", "expiration_time": 9_999_999_999}
        self.assertEqual(egen._token(), "egen")
        self.assertFalse(os.path.exists(os.path.join(d, "t.json")))   # den lånte lagres ikke

    def test_401_med_samme_lante_nokkel_gir_reserve(self):
        d = tempfile.mkdtemp()
        pm = PM.Podme("a@eksempel.no", "x", os.path.join(d, "t.json"), laan=lambda: {"access_token": "lant", "expiration_time": 9_999_999_999})
        pm._refresh = lambda: None
        pm._login = lambda: {"access_token": "egen", "expiration_time": 9_999_999_999}
        self.assertEqual(pm._token(), "lant")
        self.assertEqual(pm._token(force=True), "egen")


class PodMedMusikk(unittest.TestCase):
    class FalskMusikk:
        def __init__(self, har):
            self.har = har

        def har_podme(self):
            return self.har

        def podme_tilgang(self):
            return {"access_token": "lant", "expiration_time": 9_999_999_999}

    def test_podme_uten_egen_innlogging_nar_musikk_har_den(self):
        mus = self.FalskMusikk(True)
        pod = P.Pod(tempfile.mkdtemp(), fetch=lambda u: b"{}", settings=lambda: {}, musikk=mus)
        pm = pod.podme()
        self.assertIsNotNone(pm)
        self.assertEqual(pm._token(), "lant")
        mus.har = False
        self.assertIsNone(pod.podme())                          # uten Musikk og uten egen innlogging: ingen Podme

    def test_egen_innlogging_nar_musikk_mangler_podme(self):
        pod = P.Pod(tempfile.mkdtemp(), fetch=lambda u: b"{}", settings=lambda: {"podmeEmail": "a@eksempel.no", "podmePass": "x"},
                    musikk=self.FalskMusikk(False))
        self.assertIsNone(pod.podme().laan)


if __name__ == "__main__":
    unittest.main()

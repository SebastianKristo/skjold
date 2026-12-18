"""Skjold Musikk som musikktjeneste på skjermen: enheten er mellomledd for biblioteket, omslag og lyd (pi/skjold_musikk.py)."""
import asyncio
import json
import os
import sys
import tempfile
import unittest

HER = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HER))
import skjold_musikk as M  # noqa: E402

SKY = {"url": "https://sky.eksempel.no", "id": "s1-stue", "sted": "st_abc", "noekkel": "st_abc." + "a" * 64}
LAN = "http://192.168.1.20:4747"


class FalskMusikk:
    """Skjold Cloud + Musikk med bibliotek. Tjenestetokenet (tt.*) gjelder bare /api/skjold/enhet*, som i serveren."""

    def __init__(self):
        self.kall, self.bilder = [], []
        self.nr = 0
        self.brukere = {"bruker-1"}      # gyldige brukertokens
        self.login = {"ola": "hemmelig"}
        self.tofaktor = False

    def __call__(self, metode, url, headers, body):
        self.kall.append((metode, url, dict(headers or {}), body))
        auth = (headers or {}).get("Authorization", "").split(" ", 1)[-1]
        if url == "https://sky.eksempel.no/enhet/musikk":
            return 200, {"servers": [{"server_id": "srv_1", "navn": "Musikk", "expires_in": 300, "token": "tt.1",
                                      "urls": {"remote": "https://musikk.eksempel.no", "local": [LAN]}}]}
        if url.endswith("/api/health"):
            return 200, {"ok": True}
        if url == LAN + "/api/auth/login":
            if self.login.get(body.get("username")) != body.get("password"):
                return 401, {"error": "Feil brukernavn eller passord"}
            if self.tofaktor and not body.get("code"):
                return 200, {"twoFactor": True}
            self.brukere.add("bruker-login")
            return 200, {"token": "bruker-login", "user": {"username": "ola"}}
        if url.endswith("/api/skjold/enhet/innlogging"):
            assert auth.startswith("tt."), "innloggingen hentes med tjenestetokenet"
            self.nr += 1
            tok = f"bruker-{self.nr}"
            self.brukere.add(tok)
            return 200, {"token": tok}
        if url.endswith("/api/skjold/enhet"):
            return 200, {"version": "1"}
        if auth not in self.brukere:
            return 401, {"error": "Ikke logget inn"}
        if url.startswith(LAN + "/api/home"):
            return 200, {"quickTracks": [{"id": "nd:1", "title": "Sang", "artist": "Artist", "coverId": "nd:al-1"}], "playlists": []}
        if url.startswith(LAN + "/api/search?"):
            return 200, {"tracks": [], "albums": [], "artists": [], "q": url.split("q=")[1]}
        if url == LAN + "/api/outputs/lydadresser":
            return 200, {"items": [{"url": "https://musikk.eksempel.no/api/stream/" + t["id"] + "?t=lyd", "path": "/api/stream/" + t["id"] + "?t=lyd",
                                    "title": t["title"] + " – " + t.get("artist", "")} for t in body["tracks"]]}
        return 404, {"error": "finnes ikke"}

    def raa(self, url, headers):
        self.bilder.append((url, dict(headers)))
        if headers.get("Authorization", "").split(" ", 1)[-1] not in self.brukere:
            return 401, "", b""
        return 200, "image/webp", b"BILDE"


class Tjeneste(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.mkdtemp()
        self.n = FalskMusikk()
        self.sky = dict(SKY)
        self.m = M.Musikk(os.path.join(self.dir, "musikk.json"), sky=lambda: self.sky, http=self.n, http_raa=self.n.raa,
                          info=lambda: {"navn": "Stue"})

    def test_bibliotek_via_cloud_med_egen_brukerinnlogging(self):
        j = self.m.les("/api/home")
        self.assertEqual(j["quickTracks"][0]["id"], "nd:1")
        hjem = [k for k in self.n.kall if k[1].startswith(LAN + "/api/home")][0]
        self.assertEqual(hjem[2]["Authorization"], "Bearer bruker-1")   # ikke tjenestetokenet
        self.m.les("/api/home")
        self.assertEqual(self.n.nr, 1)                                    # innloggingen huskes

    def test_ny_innlogging_naar_musikk_avviser_den(self):
        self.m.les("/api/home")
        self.n.brukere.discard("bruker-1")
        self.m.les("/api/home")
        self.assertEqual(self.n.nr, 2)

    def test_bare_kjente_sider(self):
        for sti in ("/api/users", "/api/outputs", "/api/auth/login", "/api/home/../users", "/api/settings", "/api/albums/.."):
            with self.assertRaises(M.MusikkFeil) as e:
                self.m.les(sti)
            self.assertEqual(e.exception.status, 404)
        self.assertEqual(self.m.les("/api/search", "q=abba&remote=false")["q"], "abba&remote=false")

    def test_uten_musikk(self):
        self.sky = {}
        with self.assertRaises(M.MusikkFeil) as e:
            self.m.les("/api/home")
        self.assertEqual(e.exception.status, 404)

    def test_omslag(self):
        typ, data = self.m.bilde("nd:al-1", 300)
        self.assertEqual((typ, data), ("image/webp", b"BILDE"))
        self.assertEqual(self.n.bilder[-1][0], LAN + "/api/cover/nd%3Aal-1?size=300")
        self.assertNotIn("t=", self.n.bilder[-1][0])                         # tokenet går i headeren
        self.m.bilde("https://is1-ssl.mzstatic.com/a.jpg", 9999)
        self.assertTrue(self.n.bilder[-1][0].startswith(LAN + "/api/img?u=https%3A%2F%2Fis1-ssl.mzstatic.com"))
        self.assertTrue(self.n.bilder[-1][0].endswith("&s=1200"))
        with self.assertRaises(M.MusikkFeil):
            self.m.bilde("http://192.168.1.1/admin", 300)                     # ikke en åpen mellomtjener

    def test_lydadresser_paa_hjemmenettet(self):
        ut = self.m.lyd([{"id": "nd:1", "title": "Sang", "artist": "Artist", "coverId": "x"}, {"title": "uten id"}])
        self.assertEqual(ut, [{"id": "nd:1", "url": LAN + "/api/stream/nd:1?t=lyd", "title": "Sang – Artist"}])
        send = [k for k in self.n.kall if k[1].endswith("/lydadresser")][0][3]
        self.assertEqual(send, {"tracks": [{"id": "nd:1", "title": "Sang", "artist": "Artist"}]})
        with self.assertRaises(M.MusikkFeil):
            self.m.lyd([])

    def test_episode(self):
        self.assertEqual(self.m.episode("https://pod.eksempel.no/a.mp3"), "https://pod.eksempel.no/a.mp3")
        self.assertEqual(self.m.episode("/api/podcasts/nrk/audio/ep/1"), LAN + "/api/podcasts/nrk/audio/ep/1?t=bruker-1")
        with self.assertRaises(M.MusikkFeil):
            self.m.episode("file:///etc/passwd")

    def test_koble_til_med_adresse_og_innlogging(self):
        self.sky = {}
        with self.assertRaises(M.MusikkFeil) as e:
            self.m.logg_inn("192.168.1.20", "ola", "feil")
        self.assertEqual(e.exception.status, 401)
        self.n.tofaktor = True
        self.assertEqual(self.m.logg_inn("192.168.1.20", "ola", "hemmelig"), {"tofaktor": True})
        self.assertEqual(self.m.logg_inn("192.168.1.20", "ola", "hemmelig", "123456"), {"tofaktor": False})
        st = self.m.status()
        self.assertEqual((st["kilde"], st["url"], st["manuell"]), ("innlogging", LAN, True))
        self.assertNotIn("hemmelig", open(os.path.join(self.dir, "musikk.json")).read())   # passordet lagres ikke
        self.m.les("/api/home")
        hjem = [k for k in self.n.kall if k[1].startswith(LAN + "/api/home")][-1]
        self.assertEqual(hjem[2]["Authorization"], "Bearer bruker-login")


class Ruter(unittest.TestCase):
    def test_daemonen_som_mellomledd(self):
        os.environ.setdefault("KI_AMP_SKY_FILE", os.path.join(tempfile.mkdtemp(), "sky.json"))
        import ki_amp_daemon as d
        from aiohttp import web
        from aiohttp.test_utils import TestClient, TestServer
        n = FalskMusikk()
        m = M.Musikk(os.path.join(tempfile.mkdtemp(), "musikk.json"), sky=lambda: SKY, http=n, http_raa=n.raa, info=lambda: {"navn": "Stue"})
        gammel = d.musikk_link
        d.musikk_link = m
        app = web.Application()
        app.add_routes([web.get("/api/musikk/bib/{sti:.+}", d.h_musikk_bib), web.get("/api/musikk/omslag", d.h_musikk_omslag),
                        web.post("/api/musikk/lyd", d.h_musikk_lyd), web.post("/api/musikk/episode", d.h_musikk_episode)])

        async def go():
            async with TestClient(TestServer(app)) as c:
                r = await c.get("/api/musikk/bib/home")
                self.assertEqual(r.status, 200)
                self.assertNotIn("bruker-", json.dumps(await r.json()))
                self.assertEqual((await c.get("/api/musikk/bib/users")).status, 404)
                r = await c.get("/api/musikk/omslag", params={"id": "nd:al-1", "s": "300"})
                self.assertEqual((r.status, r.content_type, await r.read()), (200, "image/webp", b"BILDE"))
                r = await c.post("/api/musikk/lyd", json={"tracks": [{"id": "nd:1", "title": "Sang", "coverId": "nd:al-1"}]})
                it = (await r.json())["items"][0]
                self.assertEqual(it["url"], LAN + "/api/stream/nd:1?t=lyd")
                self.assertTrue(it["bilde"].endswith(f":{d.PORT}/api/musikk/omslag?id=nd%3Aal-1&s=600"))
                self.assertEqual((await c.post("/api/musikk/lyd", json={"tracks": "x"})).status, 400)
                self.assertEqual((await c.post("/api/musikk/episode", json={"url": "x"})).status, 400)
        try:
            asyncio.run(go())
        finally:
            d.musikk_link = gammel
        # tokens i svaret: bare på hjemmenettet
        self.assertIsNotNone(d.Sky._sjekk_sti("POST", "/api/musikk/episode"))
        self.assertIsNotNone(d.Sky._sjekk_sti("POST", "/api/musikk/logginn"))
        self.assertIsNone(d.Sky._sjekk_sti("GET", "/api/musikk/bib/home"))


if __name__ == "__main__":
    unittest.main()

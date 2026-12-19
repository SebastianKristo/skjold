"""Skjold Musikk for Skjold-enhetene: finn serveren og bruk den uten eget oppsett.

Målet er at du setter opp ting én gang. Enheten finner Musikk på to måter (den første som virker, brukes):
  1. Innlogging du (eller Skjold-appen) har gitt enheten: adressen og et Musikk-token. Lagres i musikk.json (0600)
     og deles med de andre Skjold-enhetene på nettet (pi/skjold_innlogging.py, tjenesten «musikk»).
  2. Skjold Cloud: enheten er i et hjem på kontoen. GET <sky>/enhet/musikk gir Musikk-serverne til eieren av hjemmet,
     hver med et tjenestetoken (scope musikk.enhet, 5 min). Ingenting å skrive inn.

Det enheten bruker Musikk til:
  * Podme: enheten låner tilgangsnøkkelen fra Musikk (GET /api/skjold/enhet/podme), så Podme-innloggingen bor ett
    sted. Egen innlogging (podmeEmail/podmePass) brukes bare som reserve.
  * Musikk får vite om enheten og Lyrion-serveren (POST /api/skjold/enhet), så du slipper oppsett der også.
  * Skjold-appen henter adressen og en innlogging herfra (POST /api/musikk/app) i stedet for å be deg logge inn.
  * Musikktjenesten på skjermen (Skjold Touch og web-appen på enheten): enheten er mellomledd for biblioteket
    (bib), omslagene (bilde) og lydadressene til Lyrion (lyd), så nettleseren aldri ser et token.
    Tjenestetokenet fra Cloud gjelder bare enhetsoppsettet, så enheten ber Musikk om en vanlig innlogging til
    biblioteket (POST /api/skjold/enhet/innlogging) og holder den i minnet.

Tokens logges aldri, står aldri i en adresse og sendes bare i Authorization-headeren.
"""
from __future__ import annotations

import json
import os
import re
import threading
import time
import urllib.error
import urllib.parse
import urllib.request

HEI_INTERVALL_S = 600
ADRESSE_TTL_S = 600
MAKS_BILDE = 8_000_000
# Det skjermen kan lese fra Musikk via enheten (bare GET). Alt annet avvises.
BIB_STIER = re.compile(r"^/api/(home|albums|playlists|playlists/[^/?#]+|albums/[^/?#]+|artists/[^/?#]+|search|favorites|"
                       r"podcasts|podcasts/feed|podcasts/top|podcasts/search)$")
# Bilder fra nettet som Musikk skalerer og husker (som i Skjold-appen).
IMG_VERTER = re.compile(r"(mzstatic\.com|googleusercontent\.com|ggpht\.com|ytimg\.com)$", re.I)


class MusikkFeil(RuntimeError):
    def __init__(self, msg, status=502):
        super().__init__(msg)
        self.status = status


def normaliser(url: str) -> str:
    """«musikk.eksempel.no» → https://musikk.eksempel.no, «192.168.1.20» → http://192.168.1.20:4747."""
    u = str(url or "").strip().rstrip("/")
    if not u:
        return ""
    if not u.lower().startswith(("http://", "https://")):
        vert = u.split("/")[0]
        lan = vert[:1].isdigit() or vert.endswith(".local") or "." not in vert.split(":")[0]
        u = ("http://" if lan else "https://") + u
        if lan and ":" not in vert:
            u += ":4747"
    return u


def _http(metode, url, headers=None, body=None, timeout=8.0):
    """(status, json-svar). Feil i nettet gir (0, {})."""
    data = json.dumps(body).encode() if body is not None else None
    h = {"Accept": "application/json", **(headers or {})}
    if data is not None:
        h["Content-Type"] = "application/json"
    req = urllib.request.Request(url, data=data, headers=h, method=metode)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            txt = r.read(2_000_000)
            return r.status, (json.loads(txt) if txt else {})
    except urllib.error.HTTPError as e:
        try:
            return e.code, json.loads(e.read(100_000) or b"{}")
        except Exception:
            return e.code, {}
    except Exception:
        return 0, {}


def _http_raa(url, headers=None, timeout=10.0):
    """(status, innholdstype, bytes) for bilder. Feil i nettet gir (0, "", b"")."""
    req = urllib.request.Request(url, headers=headers or {}, method="GET")
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.status, r.headers.get("Content-Type", ""), r.read(MAKS_BILDE)
    except urllib.error.HTTPError as e:
        return e.code, "", b""
    except Exception:
        return 0, "", b""


class Musikk:
    def __init__(self, fil: str, sky=None, info=None, http=None, clock=time.time, endret=None, http_raa=None):
        """fil: musikk.json (adresse og token). sky() → {url, id, noekkel} eller {} (enheten er ikke i et hjem).
        info() → {navn, base, lyrion} om denne enheten. http(metode, url, headers, body) → (status, json) (tester).
        endret() kalles når adressen/innloggingen endres her (så den deles med de andre enhetene)."""
        self.fil, self.sky, self.info = fil, sky or (lambda: {}), info or (lambda: {})
        self.http, self.clock, self.endret = http or _http, clock, endret or (lambda: None)
        self.http_raa = http_raa or _http_raa
        self._bibtoken = ""                              # innlogging til biblioteket fra Cloud-tokenet (bare i minnet)
        self.lock = threading.RLock()
        self._lagret = self._les()
        self._vekk = threading.Event()
        self._hei_lock = threading.Lock()
        self._venter = None
        self._hjem = dict(self.sky() or {})
        self._bibserver = ""
        self._sky: dict = {"t": 0.0, "servere": []}     # svaret fra Skjold Cloud (med tokens), mellomlagret til de går ut
        self._adresse: dict = {}                         # server_id → (tid, adressen som svarte)
        self._podme: dict = {}                           # lånt Podme-nøkkel (bare i minnet)
        self.siste: dict = {}                            # siste svar fra Musikk på «hei» (ingen hemmeligheter)
        self.sist_feil = ""

    # ---------- lagring (manuelt / fra appen) ----------
    def _les(self) -> dict:
        try:
            with open(self.fil) as fh:
                d = json.load(fh) or {}
            return {"url": normaliser(d.get("url")), "token": str(d.get("token") or ""), "fra": str(d.get("fra") or "")}
        except Exception:
            return {"url": "", "token": "", "fra": ""}

    def _skriv(self, d):
        try:
            os.makedirs(os.path.dirname(self.fil) or ".", exist_ok=True)
            tmp = self.fil + ".tmp"
            with open(os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "w") as fh:
                json.dump(d, fh)
            os.replace(tmp, self.fil)
        except OSError as e:
            print("Skjold Musikk: fikk ikke lagret innloggingen:", e, flush=True)

    def delt_les(self) -> dict:
        """For pi/skjold_innlogging.py (tjenesten «musikk»)."""
        with self.lock:
            return {"url": self._lagret["url"], "token": self._lagret["token"]}

    def delt_skriv(self, data: dict):
        """Mottatt fra en annen Skjold-enhet: bruk den uten å dele den videre."""
        with self.lock:
            d = {"url": normaliser((data or {}).get("url")), "token": str((data or {}).get("token") or ""), "fra": "deling"}
            self._lagret = d if d["url"] and d["token"] else {"url": "", "token": "", "fra": ""}
            self._skriv(self._lagret)
            self.siste, self._bibtoken, self._podme, self._venter = {}, "", {}, None

    def sett(self, url: str, token: str, fra: str = "app"):
        """POST /api/musikk {url, token}: fra Skjold-appen eller web-UI-et. Tom adresse glemmer innloggingen."""
        url, token = normaliser(url), str(token or "").strip()
        if url and not token:
            raise MusikkFeil("Mangler innlogging til Skjold Musikk", 400)
        if url and not url.lower().startswith(("http://", "https://")):
            raise MusikkFeil("Ugyldig adresse", 400)
        with self.lock:
            self._venter = None
            self._lagret = {"url": url, "token": token, "fra": fra} if url else {"url": "", "token": "", "fra": ""}
            self._skriv(self._lagret)
            self.siste, self._podme, self._bibtoken = {}, {}, ""
        self.endret()

    # ---------- Skjold Cloud ----------
    def sky_endret(self):
        """Vekk bakgrunnstråden straks ved innmelding, flytting eller frakobling."""
        self._vekk.set()

    def _sjekk_hjem(self):
        sky = self.sky() or {}
        with self.lock:
            if self._hjem != sky:
                self._hjem = dict(sky)
                self._sky = {"t": 0.0, "servere": []}
                self._adresse.clear()
                self._venter = None
                self._podme, self._bibtoken, self.siste, self.sist_feil = {}, "", {}, ""
        return sky

    def _sky_servere(self, tving=False) -> list:
        """Musikk-serverne fra Skjold Cloud, med gyldige tokens. Tom liste uten hjem eller når Cloud ikke svarer."""
        sky = self._sjekk_hjem()
        if not all(sky.get(k) for k in ("url", "id", "noekkel")):
            return []
        with self.lock:
            nå = self.clock()
            if not tving and self._sky["servere"] and nå < self._sky["t"]:
                return self._sky["servere"]
            st, j = self.http("GET", sky["url"].rstrip("/") + "/enhet/musikk",
                              {"Authorization": f"Bearer {sky['id']}.{sky['noekkel']}"}, None)
            if st != 200 or not isinstance(j, dict):
                self.sist_feil = f"Skjold Cloud svarte {st}" if st else "fikk ikke kontakt med Skjold Cloud"
                self._sky = {"t": nå + 60, "servere": []}   # prøv igjen om et minutt
                return []
            servere = [s for s in (j.get("servers") or []) if isinstance(s, dict) and s.get("token")]
            levetid = min([int(s.get("expires_in") or 300) for s in servere] or [300])
            self._sky = {"t": nå + max(30, levetid - 60), "servere": servere}
            return servere

    def _nar(self, s: dict) -> str | None:
        """Adressen til en Musikk-server fra Cloud som svarer herfra: LAN først, så Tailscale, så den offentlige."""
        sid = str(s.get("server_id") or s.get("id") or "")
        hit = self._adresse.get(sid)
        if hit and self.clock() - hit[0] < ADRESSE_TTL_S:
            return hit[1]
        u = s.get("urls") or {}
        for kand in [*(u.get("local") or []), *(u.get("tailscale") or []), *([u["remote"]] if u.get("remote") else [])]:
            kand = normaliser(kand)
            if kand and self.http("GET", kand + "/api/health", {}, None)[0] == 200:
                self._adresse[sid] = (self.clock(), kand)
                return kand
        return None

    # ---------- kobling ----------
    def kobling(self, tving=False, bare_sky=False) -> dict | None:
        """{url, auth, kilde, navn, offentlig} for kallene, eller None. Innloggingen du har gitt enheten vinner."""
        self._sjekk_hjem()
        with self.lock:
            lagret = dict(self._lagret)
        if not bare_sky and self.siste.get("kilde") != "skjold-cloud" and lagret["url"] and lagret["token"]:
            return {"url": lagret["url"], "auth": "Bearer " + lagret["token"], "kilde": "innlogging", "navn": "", "offentlig": lagret["url"],
                    "fra": lagret.get("fra") or "app"}
        for s in self._sky_servere(tving):
            url = self._nar(s)
            if url:
                return {"url": url, "auth": "Bearer " + s["token"], "kilde": "skjold-cloud", "navn": str(s.get("navn") or s.get("name") or ""),
                        "offentlig": normaliser((s.get("urls") or {}).get("remote")) or url, "fra": "skjold-cloud"}
        return None

    def kall(self, metode, sti, body=None, bare_sky=False):
        """Kall Musikk. 401 med token fra Cloud: hent et nytt og prøv én gang til."""
        for forsok in range(2):
            k = self.kobling(tving=forsok > 0, bare_sky=bare_sky)
            if not k:
                raise MusikkFeil("Fant ikke Skjold Musikk", 404)
            st, j = self.http(metode, k["url"] + sti, {"Authorization": k["auth"]}, body)
            if st == 401 and k["kilde"] == "skjold-cloud" and forsok == 0:
                continue
            if st == 0:
                with self.lock:
                    self._adresse.clear()
                raise MusikkFeil("Fikk ikke kontakt med Skjold Musikk")
            if st >= 300:
                raise MusikkFeil((j or {}).get("error") or f"Skjold Musikk svarte {st}", st)
            return j, k
        raise MusikkFeil("Skjold Musikk godtok ikke innloggingen", 401)

    # ---------- bruk ----------
    def hei(self) -> dict:
        """Meld enheten til Musikk (Lyrion og enheten fylles inn der når de mangler). Gir statusen."""
        with self._hei_lock:
            return self._hei()

    def _hei(self):
        hjem = self._sjekk_hjem()
        data = {n: v for n, v in (self.info() or {}).items() if n in ("navn", "base", "lyrion")}
        manuell = self._lagret["url"] and self.siste.get("kilde") != "skjold-cloud"
        try:
            try:
                j, k = self.kall("POST", "/api/skjold/enhet", data)
            except MusikkFeil:
                if not manuell or not hjem:
                    raise
                # En gammel adresse skal ikke sperre for automatisk oppsett. Behold innloggingen på disk.
                j, k = self.kall("POST", "/api/skjold/enhet", data, bare_sky=True)
                self._podme, self._bibtoken = {}, ""
            if hjem != (self.sky() or {}):
                return self.status()
        except MusikkFeil as e:
            self.sist_feil = str(e)
            self.siste = {}
            return self.status()
        self.sist_feil = ""
        self.siste = {"versjon": str(j.get("version") or ""), "bruker": str(j.get("bruker") or ""), "kilde": k["kilde"], "fra": k.get("fra"),
                      "navn": k.get("navn") or "", "url": k["offentlig"], "podme": bool((j.get("podme") or {}).get("configured")),
                      "lyrion": j.get("lyrion") or "", "fylt": [x for x in (j.get("fylt") or []) if isinstance(x, str)], "t": self.clock()}
        if self.siste["fylt"]:
            print("Skjold Musikk: fylte inn", ", ".join(self.siste["fylt"]), "der", flush=True)
        return self.status()

    def har_podme(self) -> bool:
        """Har Musikk Podme? Fra siste «hei» (ingen nettkall her)."""
        return bool(self.siste.get("podme"))

    def podme_tilgang(self) -> dict | None:
        """Lånt Podme-tilgangsnøkkel {access_token, expiration_time}, eller None. Mellomlagret til den går ut."""
        self._sjekk_hjem()
        with self.lock:
            p = self._podme
            if p and p.get("expiration_time", 0) - 60 > self.clock():
                return dict(p)
        try:
            j, _ = self.kall("GET", "/api/skjold/enhet/podme")
        except MusikkFeil:
            return None
        if not j.get("configured"):
            self.siste["podme"] = False
            return None
        if not j.get("access_token"):
            return None
        p = {"access_token": str(j["access_token"]), "expiration_time": int(j.get("expiration_time") or self.clock() + 300)}
        with self.lock:
            self._podme = p
        return dict(p)

    def app_innlogging(self, navn="") -> dict:
        """For Skjold-appen (bare på hjemmenettet): {url, token, kilde, navn}. Med Cloud lager Musikk en ny innlogging."""
        k = self.kobling()
        if not k:
            raise MusikkFeil("Fant ikke Skjold Musikk. Logg inn i Skjold-appen, eller koble enheten til Skjold Cloud.", 404)
        if k["kilde"] == "innlogging":
            with self.lock:
                return {"url": self._lagret["url"], "token": self._lagret["token"], "kilde": "innlogging", "navn": ""}
        j, k = self.kall("POST", "/api/skjold/enhet/innlogging", {"navn": navn})
        if not j.get("token"):
            raise MusikkFeil("Skjold Musikk ga ingen innlogging")
        return {"url": normaliser(j.get("url")) or k["offentlig"], "lan": k["url"], "token": str(j["token"]), "kilde": "skjold-cloud", "navn": k.get("navn") or ""}

    # ---------- musikktjenesten på skjermen (biblioteket, omslag, lyd) ----------
    def nettlogin(self, url="", id_=""):
        """Musikk-nettsiden godkjenner. Bare denne enheten får hente innloggingen."""
        hjem = self._sjekk_hjem()
        if not id_:
            url = normaliser(url)
            if not re.fullmatch(r"https?://[a-zA-Z0-9.-]+(:[0-9]{1,5})?", url):
                raise MusikkFeil("Skriv inn serveradressen til Skjold Musikk", 400)
            st, j = self.http("POST", url + "/api/auth/public/enhet", {}, {})
            if st != 200 or not isinstance(j, dict) or not j.get("key") or not re.fullmatch(
                    r"[a-zA-Z0-9_-]{24}", str(j.get("id"))) or not re.fullmatch(r"[0-9]{6}", str(j.get("kode"))):
                raise MusikkFeil("Kunne ikke starte innloggingen. Sjekk adressen og at Musikk er oppdatert.")
            with self.lock:
                self._venter = (j["id"], url, j["key"], self.clock() + 300, hjem)
            return {"id": j["id"], "kode": j["kode"], "login": url + "/login?enhet=" + j["id"]}
        with self.lock:
            v = self._venter
        if not v or v[0] != id_ or self.clock() >= v[3] or v[4] != hjem:
            raise MusikkFeil("Start innloggingen på nytt.", 410)
        st, j = self.http("POST", v[1] + "/api/auth/public/enhet", {}, {"id": id_, "key": v[2]})
        if not isinstance(j, dict):
            raise MusikkFeil("Ugyldig svar fra Musikk.")
        if st == 200 and j.get("status") == "pending":
            return {"venter": True}
        if st != 200 or j.get("status") != "approved" or not j.get("token"):
            raise MusikkFeil("Start innloggingen på nytt.", 410)
        with self.lock:
            if self._venter is not v or v[4] != (self.sky() or {}) or self.clock() >= v[3]:
                raise MusikkFeil("Start innloggingen på nytt.", 410)
            self.sett(v[1], j["token"], "enhet")
        return self.hei()

    def logg_inn(self, url: str, bruker: str, passord: str, kode: str = "") -> dict:
        """«Koble til Skjold Musikk» på enheten: adresse og innlogging. Gir {tofaktor: True} når koden trengs."""
        url = normaliser(url)
        if not url or not url.lower().startswith(("http://", "https://")):
            raise MusikkFeil("Skriv inn adressen til Skjold Musikk", 400)
        if not passord:
            raise MusikkFeil("Skriv inn passordet", 400)
        body = {"password": passord, "device": "Skjold-enhet " + str((self.info() or {}).get("navn") or "")[:30]}
        if str(bruker or "").strip():
            body["username"] = str(bruker).strip()
        if str(kode or "").strip():
            body["code"] = str(kode).strip()
        st, j = self.http("POST", url + "/api/auth/login", {}, body)
        if st == 0:
            raise MusikkFeil(f"Fikk ikke kontakt med {url}. Sjekk adressen og at Skjold Musikk kjører.")
        if st >= 300:
            raise MusikkFeil((j or {}).get("error") or f"Innloggingen feilet ({st})", 401 if st in (400, 401, 403) else 502)
        if (j or {}).get("twoFactor"):
            return {"tofaktor": True}
        token = str((j or {}).get("token") or "")
        if not token:
            raise MusikkFeil("Skjold Musikk ga ingen innlogging tilbake")
        self.sett(url, token, "enhet")
        return {"tofaktor": False}

    def _bib(self, tving=False) -> tuple:
        """(adresse, Authorization) til biblioteket. Innloggingen du har gitt enheten, ellers en innlogging Musikk
        lager for enheten via tjenestetokenet fra Cloud (huskes i minnet til Musikk avviser den)."""
        k = self.kobling(tving=tving)
        if not k:
            raise MusikkFeil("Fant ikke Skjold Musikk", 404)
        if k["kilde"] == "innlogging":
            return k["url"], k["auth"]
        with self.lock:
            t = "" if tving or self._bibserver != k["url"] else self._bibtoken
        if not t:
            navn = str((self.info() or {}).get("navn") or "")[:30]
            j, k = self.kall("POST", "/api/skjold/enhet/innlogging", {"navn": ("Skjold Touch " + navn).strip()})
            t = str(j.get("token") or "")
            if not t:
                raise MusikkFeil("Skjold Musikk ga ingen innlogging")
            with self.lock:
                self._bibtoken, self._bibserver = t, k["url"]
        return k["url"], "Bearer " + t

    def bib(self, metode: str, sti: str, body=None):
        """Kall biblioteket i Musikk som brukeren (ikke enhetsoppsettet). 401: ny innlogging og ett forsøk til."""
        for forsok in range(2):
            url, auth = self._bib(tving=forsok > 0)
            st, j = self.http(metode, url + sti, {"Authorization": auth}, body)
            if st == 401 and forsok == 0:
                with self.lock:
                    self._bibtoken = ""
                continue
            if st == 0:
                with self.lock:
                    self._adresse.clear()
                raise MusikkFeil("Fikk ikke kontakt med Skjold Musikk")
            if st >= 300:
                raise MusikkFeil((j or {}).get("error") or f"Skjold Musikk svarte {st}", st)
            return j
        raise MusikkFeil("Skjold Musikk godtok ikke innloggingen. Logg inn på nytt.", 401)

    def les(self, sti: str, query: str = ""):
        """GET /api/musikk/bib/<sti>: bare stiene i BIB_STIER."""
        if not BIB_STIER.match(sti) or any(d in (".", "..") for d in sti.split("/")):
            raise MusikkFeil("Ukjent side i Skjold Musikk", 404)
        sti = "/".join(urllib.parse.quote(d, safe=":@!$&'()*+,;=-._~") for d in sti.split("/"))   # id-er med mellomrom o.l.
        return self.bib("GET", sti + ("?" + query if query else ""))

    def bilde(self, cover: str, storrelse: int = 300) -> tuple:
        """(innholdstype, bytes) for et omslag fra Musikk (cover-id eller bilde fra nettet Musikk skalerer)."""
        storrelse = max(64, min(1200, int(storrelse or 300)))
        cover = str(cover or "")
        if not cover or len(cover) > 2000:
            raise MusikkFeil("Mangler omslag", 400)
        if cover.lower().startswith(("http://", "https://")):
            vert = urllib.parse.urlsplit(cover).hostname or ""
            if not (cover.lower().startswith("https://") and IMG_VERTER.search(vert)):
                raise MusikkFeil("Ukjent bildeadresse", 400)
            sti = "/api/img?u=" + urllib.parse.quote(cover, safe="") + f"&s={storrelse}"
        else:
            sti = "/api/cover/" + urllib.parse.quote(cover, safe="") + f"?size={storrelse}"
        for forsok in range(2):
            url, auth = self._bib(tving=forsok > 0)
            st, typ, data = self.http_raa(url + sti, {"Authorization": auth})
            if st == 401 and forsok == 0:
                with self.lock:
                    self._bibtoken = ""
                continue
            if st != 200 or not data:
                raise MusikkFeil("Fant ikke omslaget", 404 if st in (0, 404) else 502)
            return (typ if typ.startswith("image/") else "image/jpeg"), data
        raise MusikkFeil("Skjold Musikk godtok ikke innloggingen", 401)

    def lyd(self, spor: list) -> list:
        """Lydadresser Lyrion kan hente (lydtoken: bare lyd, aldri resten av kontoen), i samme rekkefølge.
        Adressen enheten bruker til Musikk settes foran, så de virker på hjemmenettet."""
        rene = []
        for t in (spor or [])[:300]:
            if isinstance(t, dict) and str(t.get("id") or "") and str(t.get("title") or ""):
                rene.append({k: str(t[k])[:500] for k in ("id", "title", "artist", "url") if t.get(k)})
        if not rene:
            raise MusikkFeil("Ingen sanger", 400)
        j = self.bib("POST", "/api/outputs/lydadresser", {"tracks": rene})
        url, _ = self._bib()
        ut = []
        for t, it in zip(rene, (j or {}).get("items") or []):
            sti = str((it or {}).get("path") or "")
            ut.append({"id": t["id"], "url": url + sti if sti.startswith("/api/") else str((it or {}).get("url") or ""),
                       "title": str((it or {}).get("title") or t["title"])})
        return ut

    def episode(self, lyd: str) -> str:
        """Podkastlyd fra Musikk: adresser på nettet brukes som de er. Podme og NRK ligger på Musikk-serveren
        (relativ adresse) og trenger innloggingen i adressen, som i Skjold-appen."""
        lyd = str(lyd or "")
        if lyd.lower().startswith(("http://", "https://")):
            return lyd
        if not lyd.startswith("/api/"):
            raise MusikkFeil("Episoden mangler lydadresse", 400)
        url, auth = self._bib()
        return url + lyd + ("&" if "?" in lyd else "?") + "t=" + urllib.parse.quote(auth.split(" ", 1)[-1], safe="")

    def status(self) -> dict:
        """GET /api/musikk: uten tokens."""
        with self.lock:
            lagret = dict(self._lagret)
        sky = self._sjekk_hjem()
        return {"koblet": bool(self.siste), "kilde": self.siste.get("kilde") or ("innlogging" if lagret["url"] else ("skjold-cloud" if sky.get("id") else "")),
                "fra": self.siste.get("fra") or lagret.get("fra") or "", "url": self.siste.get("url") or lagret["url"], "navn": self.siste.get("navn", ""),
                "bruker": self.siste.get("bruker", ""), "versjon": self.siste.get("versjon", ""), "podme": self.har_podme(),
                "lyrion": self.siste.get("lyrion", ""), "manuell": bool(lagret["url"]), "i_hjem": bool(sky.get("id")), "feil": self.sist_feil}

    def lokke(self, forste=0):
        """Bakgrunnstråd: «hei» til Musikk hvert 10. minutt (oppdager Musikk, holder Podme-statusen fersk)."""
        pause = forste
        while True:
            self._vekk.wait(pause)
            self._vekk.clear()
            pause = 60
            try:
                self._sjekk_hjem()
                if self.hei()["koblet"]:
                    pause = HEI_INTERVALL_S
            except Exception as e:
                print("Skjold Musikk:", type(e).__name__, flush=True)

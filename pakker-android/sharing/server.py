"""Skjold Pakker sharing. Serve the web build and API behind HTTPS in production."""
import hashlib, json, os, re, secrets, smtplib, sqlite3, ssl, time
from contextlib import closing
from email.message import EmailMessage
from email.headerregistry import Address
from functools import partial
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
from urllib.parse import urlsplit

if __package__:
    from . import cloud_store
else:
    import cloud_store
env = os.environ
cloud = env.get("PAKKER_CLOUD") == "1"
preview = env.get("PAKKER_PREVIEW") == "1"
origin = "http://127.0.0.1:48703" if preview else env.get("PAKKER_URL","").rstrip("/")
allowed = {origin}
if preview:
    allowed.update(["http://127.0.0.1:48627","http://127.0.0.1:48702"])
database = env.get("PAKKER_DB","/data/shares.db")
root = Path(__file__).resolve().parents[1] / "dist" / "pakker"
ttl = 7 * 86400
def setup():
    with closing(sqlite3.connect(database)) as db:
        db.executescript("""
        CREATE TABLE IF NOT EXISTS libraries (subject TEXT PRIMARY KEY, revision INTEGER, items TEXT);
        CREATE TABLE IF NOT EXISTS sessions (key TEXT PRIMARY KEY, account TEXT, expires INTEGER);
        CREATE TABLE IF NOT EXISTS codes (account TEXT PRIMARY KEY, code TEXT, expires INTEGER, attempts INTEGER);
        CREATE TABLE IF NOT EXISTS rates (key TEXT PRIMARY KEY, hits INTEGER, expires INTEGER);
        CREATE TABLE IF NOT EXISTS shares (token TEXT PRIMARY KEY, owner TEXT, recipient TEXT, kind TEXT, parcel TEXT, expires INTEGER);
        """)
def digest(text):
    return hashlib.sha256(text.encode()).hexdigest()
def email(value):
    v=value.strip().lower()
    if len(v)>254 or not re.fullmatch(r"[a-z0-9_+.-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+",v):
        raise ValueError("Sjekk e-postadressen.")
    Address(addr_spec=v)
    return v
def mail(to,subject,text):
    if preview: return
    msg=EmailMessage()
    msg["From"]=Address("Skjold Pakker",addr_spec=env["SKJOLD_EPOST_FRA"])
    msg["To"]=to
    msg["Subject"]=subject
    msg.set_content(text)
    port=int(env.get("SMTP_PORT","465"))
    ctx=ssl.create_default_context()
    client=smtplib.SMTP_SSL if port==465 else smtplib.SMTP
    opts={"context":ctx} if port==465 else {}
    with client(env["SMTP_HOST"],port,timeout=12,**opts) as smtp:
        if port!=465: smtp.starttls(context=ctx)
        smtp.login(env["SMTP_USER"],env["SMTP_PASS"])
        smtp.send_message(msg)

def limit(db,key,maximum,seconds):
    db.execute("INSERT INTO rates VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET hits=hits+1",(digest(key),int(time.time())+seconds))
    if db.execute("SELECT hits FROM rates WHERE key=?",(digest(key),)).fetchone()[0]>maximum:
        raise ValueError("For mange forsøk. Prøv igjen senere.")

def request(db,action,data,session,ip,identity=None):
    now=int(time.time())
    for table in ("sessions","codes","rates","shares"):
        db.execute("DELETE FROM "+table+" WHERE expires<=?",(now,))
    row=db.execute("SELECT account FROM sessions WHERE key=?",(digest(session),)).fetchone()
    user=row[0] if row else ""
    if action=="open":
        r=db.execute("SELECT parcel,expires FROM shares WHERE token=? AND kind IN ('email','link')",(data.get("token"),)).fetchone()
        if not r: raise ValueError("Lenken er utløpt eller delingen er stoppet.")
        return dict(parcel=json.loads(r[0]),expires=r[1])
    if cloud:
        if not identity:
            raise ValueError("Logg inn med Skjold.")
        subject,user=identity
        if action in ("code","verify","logout"):
            raise ValueError("Bruk Skjold Cloud for å administrere økten.")
        if action=="library":
            return cloud_store.library(db,subject)
        if action=="save":
            if data["account"] != subject:
                raise ValueError("Kontoen er endret. Last inn på nytt.")
            return cloud_store.write(db,subject,data)
    if action=="status":return dict(user=user,preview=preview,cloud=cloud)
    if action=="logout":
        db.execute("DELETE FROM sessions WHERE key=?",(digest(session),))
        return dict(session="")
    if action in ("code","verify"):
        account=email(data["email"])
        if action=="code":
            limit(db,"code"+ip,20,3600)
            limit(db,"email"+account,5,900)
            code=str(secrets.randbelow(100000000)).zfill(8)
            db.execute("INSERT OR REPLACE INTO codes VALUES(?,?,?,0)",(account,digest(code),now+600))
            mail(account,"Bekreft e-postadressen din i Skjold Pakker",f"Din engangskode er {code}. Den er gyldig i ti minutter. Ikke del den med andre.")
            return dict(testCode=code if preview else None)
        token=secrets.token_urlsafe(32)
        result=db.execute("DELETE FROM codes WHERE account=? AND code=? AND attempts<5",(account,digest(data["code"])))
        if not result.rowcount:
            db.execute("UPDATE codes SET attempts=attempts+1 WHERE account=?",(account,))
            raise ValueError("Feil eller utløpt kode. Be om en ny kode ved behov.")
        db.execute("INSERT INTO sessions VALUES(?,?,?)",(digest(token),account,now+86400*14))
        return dict(session=token,user=account)
    if not user:raise ValueError("Bekreft e-postadressen din først.")
    if action=="list":
        rows=db.execute("SELECT token,owner,recipient,kind,parcel,expires FROM shares WHERE owner=? OR (recipient=? AND kind='app') ORDER BY rowid DESC",(user,user))
        return dict(items=[dict(token=t,owner=o,recipient=r,kind=k,parcel=json.loads(p),expires=e) for t,o,r,k,p,e in rows])
    if action=="stop":
        db.execute("DELETE FROM shares WHERE owner=? AND token=?",(user,data["token"]))
        return {}
    if action!="create":raise ValueError("Ukjent handling.")
    kind=data["kind"]
    if kind not in ("link","email","app"):raise ValueError("Velg delingsmåte.")
    recipient="" if kind=="link" else email(data["recipient"])
    if kind=="app" and recipient==user:raise ValueError("Velg en annen bruker.")
    raw=data["parcel"]
    parcel={k:raw[k] for k in ("id","carrier","status","demo")}
    if not re.fullmatch("[a-zA-Z0-9-]{5,40}",parcel["id"]) or type(parcel["demo"])!=bool or not all(isinstance(parcel[k],str) and 0<len(parcel[k])<=140 for k in ("carrier","status")):
        raise ValueError("Kontroller pakkedataene.")
    limit(db,"send"+user,40,3600)
    if kind=="email":
        limit(db,"recipient"+recipient,6,3600)
        limit(db,"outbound",200,3600)
    token=secrets.token_urlsafe(32)
    db.execute("INSERT INTO shares VALUES(?,?,?,?,?,?)",(token,user,recipient,kind,json.dumps(parcel),now+ttl))
    url=origin+"/deling.html#delt="+token
    if kind=="email":
        try:
            mail(recipient,"En pakke er delt med deg i Skjold Pakker",f"{user} har delt en pakke med deg.\n\nÅpne pakken i Skjold Pakker\n{url}\n\nLenken er gyldig i sju dager. Alle med lenken kan se sporingsnummeret. Ikke videresend den.\n\nSkjold Pakker")
        except Exception:
            db.execute("DELETE FROM shares WHERE token=?",(token,))
            raise
    return dict(url=url if kind!="app" else None,preview=preview)

class Handler(SimpleHTTPRequestHandler):
    def log_message(self,*args):pass
    def list_directory(self,path):self.send_error(403)
    def end_headers(self):
        self.send_header("Referrer-Policy","no-referrer")
        self.send_header("Cache-Control","no-store")
        self.send_header("X-Content-Type-Options","nosniff")
        sender=self.headers.get("Origin")
        if sender in allowed:
            self.send_header("Access-Control-Allow-Origin",sender)
            self.send_header("Access-Control-Allow-Credentials","true")
            self.send_header("Access-Control-Allow-Headers","Content-Type")
            self.send_header("Access-Control-Allow-Methods","POST")
        super().end_headers()
    def identity(self):
        # Only oauth2-proxy is connected to the private application listener.
        if not cloud:return None
        who=self.headers.get_all("X-Forwarded-User",[])
        mails=self.headers.get_all("X-Forwarded-Email",[])
        if len(who)!=1 or len(mails)!=1 or not who[0].strip():return None
        return digest(who[0]),email(mails[0])
    def do_GET(self):
        if not cloud:return super().do_GET()
        path=urlsplit(self.path).path
        if path=="/healthz":
            self.send_response(204);self.end_headers();return
        if path not in ("/","/index.html"):return super().do_GET()
        try:identity=self.identity()
        except ValueError:identity=None
        if not identity:return self.send_error(401)
        with closing(sqlite3.connect(database)) as db:
            payload=dict(cloud_store.library(db,identity[0]),account=identity[0],email=identity[1])
        raw=json.dumps(payload).replace("<",r"\u003c")
        body=(root/"index.html").read_text().replace("<body>",'<body><script type="application/json" id="cloud-library">'+raw+'</script>',1).encode()
        self.send_response(200)
        self.send_header("Content-Type","text/html; charset=utf-8")
        self.send_header("Content-Length",str(len(body)))
        self.end_headers()
        self.wfile.write(body)
    def do_OPTIONS(self):
        self.send_response(204)
        self.end_headers()
    def do_POST(self):
        if not self.path.startswith("/api/share/") or self.headers.get("Origin",origin) not in allowed or self.headers.get_content_type()!="application/json":
            return self.send_error(403)
        try:
            n=int(self.headers.get("Content-Length","0"))
            if cloud and self.headers.get("Origin")!=origin:return self.send_error(403)
            if not 0<n<(2000000 if cloud and self.path=="/api/share/save" else 4096):return self.send_error(400)
            data=json.loads(self.rfile.read(n))
            cookie="pakker_preview" if preview else "__Host-pakker"
            session=dict(s.strip().partition("=")[::2] for s in self.headers.get("Cookie","").split(";")).get(cookie,"")
            with closing(sqlite3.connect(database,isolation_level=None)) as db:
                result=request(db,self.path[11:],data,session,self.client_address[0],self.identity())
            self.send_response(200)
            if "session" in result:
                token=result.pop("session")
                self.send_header("Set-Cookie",f"{cookie}={token}; Path=/; HttpOnly; SameSite=Strict; Max-Age={1209600 if token else 0}"+("" if preview else "; Secure"))
        except (smtplib.SMTPException,OSError):
            self.send_response(502)
            result={"error":"Skjold kunne ikke sende e-posten. Prøv igjen senere."}
        except (KeyError,AttributeError,TypeError,ValueError,sqlite3.Error) as e:
            self.send_response(400)
            result={"error":str(e) if type(e)==ValueError else "Kunne ikke behandle forespørselen."}
        self.send_header("Content-Type","application/json")
        self.end_headers()
        self.wfile.write(json.dumps(result).encode())
if __name__=="__main__":
    if cloud and preview:raise SystemExit("Velg enten Cloud eller lokal demo.")
    if not preview:
        if not all(env.get(k) for k in ["SMTP_HOST","SMTP_USER","SMTP_PASS","SKJOLD_EPOST_FRA"]) or not re.fullmatch(r"https://[a-zA-Z0-9.-]+(:\d+)?",origin):
            raise SystemExit("Sett PAKKER_URL til HTTPS-adressen og konfigurer SMTP.")
    os.umask(0o077)
    setup()
    ThreadingHTTPServer(("127.0.0.1" if preview else "0.0.0.0",48703 if preview else 8080),partial(Handler,directory=str(root))).serve_forever()

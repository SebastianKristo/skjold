//! Klienten for Skjold Drive-API-et (kontrakten v1). Blokkerende (ureq); motoren kjører i egen tråd.

use std::fs::File;
use std::io::{Read, Seek, SeekFrom, Write};
use std::path::Path;
use std::sync::{Arc, RwLock};
use std::time::Duration;

use serde_json::{json, Value};
use sha2::{Digest, Sha256};

use crate::modell::{Endringer, Entry, SkjoldOppsett};
use crate::strupe::{Strupe, StrupetLeser};

/// Filer over denne størrelsen lastes opp i biter (`POST /api/uploads`).
pub const STOR_FIL: u64 = 50 * 1024 * 1024;

#[derive(thiserror::Error, Debug)]
pub enum ApiFeil {
    #[error("Du er ikke logget inn lenger. Logg inn på nytt.")]
    Uautorisert,
    #[error("Filen er endret på serveren siden forrige synk.")]
    Konflikt,
    #[error("Finnes ikke på serveren.")]
    IkkeFunnet,
    #[error("Serveren svarte {0}: {1}")]
    Status(u16, String),
    #[error("Fikk ikke kontakt med serveren: {0}")]
    Nett(String),
    #[error("Feil på disken: {0}")]
    Io(#[from] std::io::Error),
    #[error("Uventet svar fra serveren: {0}")]
    Format(String),
    /// Riktig passord, men serveren vil ha koden fra autentiseringsappen (tofaktor). Meldingen er serverens.
    #[error("{0}")]
    Tofaktor(String),
}

impl ApiFeil {
    /// Nettfeil og serverfeil (5xx) er forbigående; da prøver motoren igjen senere.
    pub fn forbigaende(&self) -> bool {
        matches!(self, ApiFeil::Nett(_)) || matches!(self, ApiFeil::Status(s, _) if *s >= 500 || *s == 429)
    }
}

pub type Svar<T> = Result<T, ApiFeil>;

fn feil(e: ureq::Error) -> ApiFeil {
    match e {
        ureq::Error::Status(401, svar) => {
            // Tofaktor: `{error, two_factor: true}`. Ellers er det en vanlig 401.
            let v = svar.into_string().ok().and_then(|t| serde_json::from_str::<Value>(&t).ok());
            match v {
                Some(v) if v.get("two_factor").and_then(|b| b.as_bool()) == Some(true) => ApiFeil::Tofaktor(
                    v.get("error").and_then(|m| m.as_str()).unwrap_or("Skriv inn koden fra autentiseringsappen").to_string(),
                ),
                _ => ApiFeil::Uautorisert,
            }
        }
        ureq::Error::Status(412, _) => ApiFeil::Konflikt,
        ureq::Error::Status(404, _) => ApiFeil::IkkeFunnet,
        ureq::Error::Status(kode, svar) => {
            let tekst = svar.into_string().unwrap_or_default();
            let melding = serde_json::from_str::<Value>(&tekst)
                .ok()
                .and_then(|v| v.get("error").or_else(|| v.get("message")).and_then(|m| m.as_str()).map(String::from))
                .unwrap_or_else(|| tekst.chars().take(200).collect());
            ApiFeil::Status(kode, melding)
        }
        ureq::Error::Transport(t) => ApiFeil::Nett(t.to_string()),
    }
}

/// Fjerner skråstrek på slutten og legger til https:// når skjemaet mangler.
pub fn normaliser_adresse(adresse: &str) -> String {
    let a = adresse.trim().trim_end_matches('/');
    if a.starts_with("http://") || a.starts_with("https://") {
        a.to_string()
    } else if a.starts_with("localhost") || a.starts_with("127.") || a.starts_with("192.168.") || a.starts_with("10.") {
        format!("http://{a}")
    } else {
        format!("https://{a}")
    }
}

#[derive(Clone)]
pub struct Api {
    pub base: String,
    token: Arc<RwLock<String>>,
    agent: ureq::Agent,
    /// Long-poll trenger lengre tidsavbrudd enn resten.
    agent_lang: ureq::Agent,
    pub opp: Arc<Strupe>,
    pub ned: Arc<Strupe>,
}

impl Api {
    pub fn ny(base: &str, token: &str) -> Self {
        let lag = |les: u64| {
            ureq::AgentBuilder::new()
                .timeout_connect(Duration::from_secs(15))
                .timeout_read(Duration::from_secs(les))
                .timeout_write(Duration::from_secs(120))
                // Systemet står med, så «Påloggede enheter» i Drive kan vise «Skjold Drive for Mac».
                .user_agent(&format!("SkjoldDrive-desktop/{} ({})", env!("CARGO_PKG_VERSION"), std::env::consts::OS))
                .build()
        };
        Self {
            base: normaliser_adresse(base),
            token: Arc::new(RwLock::new(token.to_string())),
            agent: lag(120),
            agent_lang: lag(75),
            opp: Strupe::ny(0),
            ned: Strupe::ny(0),
        }
    }

    pub fn sett_token(&self, token: &str) {
        *self.token.write().unwrap() = token.to_string();
    }

    fn url(&self, sti: &str) -> String {
        format!("{}{}", self.base, sti)
    }

    fn req(&self, metode: &str, sti: &str) -> ureq::Request {
        let r = self.agent.request(metode, &self.url(sti));
        let t = self.token.read().unwrap();
        if t.is_empty() { r } else { r.set("Authorization", &format!("Bearer {t}")) }
    }

    fn json(r: ureq::Response) -> Svar<Value> {
        r.into_json::<Value>().map_err(|e| ApiFeil::Format(e.to_string()))
    }

    fn entry(r: ureq::Response) -> Svar<Entry> {
        let v = Self::json(r)?;
        // Noen svar pakker inn: {entry: {...}}.
        let v = v.get("entry").cloned().unwrap_or(v);
        serde_json::from_value(v).map_err(|e| ApiFeil::Format(e.to_string()))
    }

    // ---------- innlogging og konto ----------

    pub fn system_info(&self) -> Svar<Value> {
        Self::json(self.req("GET", "/api/system/info").call().map_err(feil)?)
    }

    /// `POST /api/auth/login` → `{token, user}`. Tokenet settes på klienten.
    /// `kode` er koden fra autentiseringsappen (eller en reservekode) når brukeren har tofaktor.
    /// Uten den gir serveren `ApiFeil::Tofaktor`.
    pub fn logg_inn(&self, bruker: &str, passord: &str, enhet: &str, kode: Option<&str>) -> Svar<Value> {
        let mut body = json!({ "password": passord, "device_name": enhet });
        body[if bruker.contains('@') { "email" } else { "username" }] = json!(bruker);
        if let Some(k) = kode.map(str::trim).filter(|k| !k.is_empty()) {
            body["code"] = json!(k);
        }
        let v = Self::json(self.req("POST", "/api/auth/login").send_json(body).map_err(feil)?)?;
        self.ta_token(&v)?;
        Ok(v)
    }

    /// Oppsettet for «Logg inn med Skjold» (samme mønster som Skjold Bilder: `GET /api/auth/skjold/config`).
    pub fn skjold_oppsett(&self) -> Svar<SkjoldOppsett> {
        let v = Self::json(self.req("GET", "/api/auth/skjold/config").call().map_err(feil)?)?;
        serde_json::from_value(v).map_err(|e| ApiFeil::Format(e.to_string()))
    }

    /// `POST /api/auth/skjold/app {code, code_verifier, redirect_uri}` → `{token, user}`.
    pub fn skjold_app(&self, kode: &str, verifier: &str, redirect_uri: &str, enhet: &str) -> Svar<Value> {
        let body = json!({ "code": kode, "code_verifier": verifier, "redirect_uri": redirect_uri, "device": enhet, "device_name": enhet });
        let v = Self::json(self.req("POST", "/api/auth/skjold/app").send_json(body).map_err(feil)?)?;
        self.ta_token(&v)?;
        Ok(v)
    }

    fn ta_token(&self, v: &Value) -> Svar<()> {
        let t = v.get("token").and_then(|t| t.as_str()).ok_or_else(|| ApiFeil::Format("mangler token".into()))?;
        self.sett_token(t);
        Ok(())
    }

    pub fn logg_ut(&self) -> Svar<()> {
        self.req("POST", "/api/auth/logout").send_json(json!({})).map_err(feil)?;
        Ok(())
    }

    pub fn meg(&self) -> Svar<Value> {
        Self::json(self.req("GET", "/api/me").call().map_err(feil)?)
    }

    pub fn bruk(&self) -> Svar<Value> {
        Self::json(self.req("GET", "/api/usage").call().map_err(feil)?)
    }

    /// Henter bytes fra en adresse på serveren (profilbilde). Relative adresser gjelder serveren.
    pub fn hent_bytes(&self, adresse: &str) -> Svar<(Vec<u8>, String)> {
        let r = if adresse.starts_with("http://") || adresse.starts_with("https://") {
            let r = self.agent.get(adresse);
            if adresse.starts_with(&self.base) {
                r.set("Authorization", &format!("Bearer {}", self.token.read().unwrap()))
            } else {
                r
            }
        } else {
            self.req("GET", adresse)
        };
        let svar = r.call().map_err(feil)?;
        let typ = svar.content_type().to_string();
        let mut ut = Vec::new();
        svar.into_reader().take(8 * 1024 * 1024).read_to_end(&mut ut)?;
        Ok((ut, typ))
    }

    // ---------- filer ----------

    pub fn liste(&self, sti: &str) -> Svar<Vec<Entry>> {
        let v = Self::json(self.req("GET", "/api/files").query("path", sti).call().map_err(feil)?)?;
        serde_json::from_value(v.get("entries").cloned().unwrap_or(Value::Array(vec![]))).map_err(|e| ApiFeil::Format(e.to_string()))
    }

    pub fn endringer(&self, cursor: i64) -> Svar<Endringer> {
        let r = self.req("GET", "/api/changes").query("cursor", &cursor.to_string()).query("limit", "1000").call().map_err(feil)?;
        r.into_json::<Endringer>().map_err(|e| ApiFeil::Format(e.to_string()))
    }

    /// Long-poll (`GET /api/changes/wait?cursor=&timeout=`): kommer tilbake når noe er endret etter `cursor`, eller etter
    /// `timeout` sekunder (serveren venter høyst 55 s). Gir `(changed, cursor)`. `cursor = -1` gir bare gjeldende cursor.
    pub fn vent_pa_endringer(&self, cursor: i64, timeout: u64) -> Svar<(bool, i64)> {
        let t = self.token.read().unwrap().clone();
        let v = Self::json(
            self.agent_lang
                .get(&self.url("/api/changes/wait"))
                .set("Authorization", &format!("Bearer {t}"))
                .query("cursor", &cursor.to_string())
                .query("timeout", &timeout.to_string())
                .call()
                .map_err(feil)?,
        )?;
        let endret = v.get("changed").and_then(|c| c.as_bool()).unwrap_or(true);
        Ok((endret, v.get("cursor").and_then(|c| c.as_i64()).unwrap_or(cursor)))
    }

    /// Laster ned til `ut`. Gir antall byte.
    pub fn last_ned(&self, sti: &str, ut: &mut impl Write) -> Svar<u64> {
        let r = self.req("GET", "/api/files/download").query("path", sti).call().map_err(feil)?;
        let mut les = StrupetLeser::ny(r.into_reader(), self.ned.clone());
        Ok(std::io::copy(&mut les, ut)?)
    }

    /// Les bare området Windows ber om. Server-ID tåler flytting og nytt navn.
    /// Avvis gamle plassholdere før noen byte leveres til filsystemet.
    pub fn les_omrade(&self, id: &str, etag: &str, storrelse: u64, start: u64, lengde: u64,
                      mut lever: impl FnMut(u64, &[u8]) -> std::io::Result<()>) -> Svar<()> {
        let slutt = start.checked_add(lengde).filter(|&n| n <= storrelse && n > start)
            .ok_or_else(|| ApiFeil::Format("Ugyldig filområde".into()))? - 1;
        if id.is_empty() || etag.is_empty() { return Err(ApiFeil::Konflikt); }
        let r = self.req("GET", "/api/files/download").query("id", id)
            .set("Range", &format!("bytes={start}-{slutt}"))
            .set("Accept-Encoding", "identity").call().map_err(feil)?;
        if r.header("ETag").map(|v| v.trim_matches('"')) != Some(etag) {
            return Err(ApiFeil::Konflikt);
        }
        let forventet = format!("bytes {start}-{slutt}/{storrelse}");
        if r.status() != 206 || r.header("Content-Range") != Some(forventet.as_str()) {
            return Err(ApiFeil::Format("Serveren returnerte feil filområde".into()));
        }
        let mut les = StrupetLeser::ny(r.into_reader(), self.ned.clone());
        let mut buf = vec![0; 1024 * 1024];
        let mut pos = start;
        while pos <= slutt {
            let n = (slutt - pos + 1).min(buf.len() as u64) as usize;
            les.read_exact(&mut buf[..n])?;
            lever(pos, &buf[..n])?;
            pos += n as u64;
        }
        Ok(())
    }

    /// Laster opp en fil. Store filer går i biter. `if_match` gir 412 (Konflikt) når filen er endret på serveren.
    pub fn last_opp(&self, sti: &str, fil: &Path, mtime: i64, if_match: Option<&str>) -> Svar<Entry> {
        let storrelse = std::fs::metadata(fil)?.len();
        if storrelse > STOR_FIL {
            return self.last_opp_i_biter(sti, fil, storrelse, mtime, if_match);
        }
        let mut r = self
            .req("PUT", "/api/files/upload")
            .query("path", sti)
            .query("mtime", &mtime.to_string())
            .set("Content-Type", "application/octet-stream")
            .set("Content-Length", &storrelse.to_string());
        if let Some(e) = if_match {
            r = r.set("If-Match", e);
        }
        let les = StrupetLeser::ny(File::open(fil)?, self.opp.clone());
        Self::entry(r.send(les).map_err(feil)?)
    }

    fn last_opp_i_biter(&self, sti: &str, fil: &Path, storrelse: u64, mtime: i64, if_match: Option<&str>) -> Svar<Entry> {
        let mut r = self.req("POST", "/api/uploads");
        if let Some(e) = if_match {
            r = r.set("If-Match", e);
        }
        let v = Self::json(r.send_json(json!({ "path": sti, "size": storrelse, "mtime": mtime })).map_err(feil)?)?;
        let id = match v.get("id") {
            Some(Value::String(s)) => s.clone(),
            Some(n) => n.to_string(),
            None => return Err(ApiFeil::Format("mangler id for opplastingen".into())),
        };
        let bit = v.get("chunk_size").and_then(|c| c.as_u64()).filter(|c| *c > 0).unwrap_or(8 * 1024 * 1024);

        let mut f = File::open(fil)?;
        let mut hash = Sha256::new();
        let mut offset = 0u64;
        let mut buf = vec![0u8; bit as usize];
        let mut forsok = 0;
        while offset < storrelse {
            let n = ((storrelse - offset).min(bit)) as usize;
            f.seek(SeekFrom::Start(offset))?;
            f.read_exact(&mut buf[..n])?;
            let svar = self
                .req("PUT", &format!("/api/uploads/{id}"))
                .query("offset", &offset.to_string())
                .set("Content-Type", "application/octet-stream")
                .set("Content-Length", &n.to_string())
                .send(StrupetLeser::ny(&buf[..n], self.opp.clone()));
            match svar {
                Ok(_) => {
                    hash.update(&buf[..n]);
                    offset += n as u64;
                    forsok = 0;
                }
                Err(e) => {
                    let e = feil(e);
                    if !e.forbigaende() || forsok >= 3 {
                        return Err(e);
                    }
                    forsok += 1;
                    std::thread::sleep(Duration::from_secs(2 * forsok));
                    // Fortsett der serveren er (etter brudd).
                    if let Ok(r) = self.req("GET", &format!("/api/uploads/{id}")).call() {
                        if let Some(o) = Self::json(r)?.get("offset").and_then(|o| o.as_u64()) {
                            if o != offset {
                                // Hashen må regnes på nytt fra starten.
                                hash = Sha256::new();
                                let mut f2 = File::open(fil)?;
                                std::io::copy(&mut (&mut f2).take(o), &mut HashSkriver(&mut hash))?;
                                offset = o;
                            }
                        }
                    }
                }
            }
        }
        let sum = hex(&hash.finalize());
        let mut r = self.req("POST", &format!("/api/uploads/{id}/finish"));
        if let Some(e) = if_match {
            r = r.set("If-Match", e);
        }
        Self::entry(r.send_json(json!({ "sha256": sum })).map_err(feil)?)
    }

    pub fn lag_mappe(&self, sti: &str) -> Svar<Option<Entry>> {
        match self.req("POST", "/api/files/folder").send_json(json!({ "path": sti })) {
            Ok(r) => Ok(Self::entry(r).ok()),
            // Finnes allerede.
            Err(ureq::Error::Status(409, _)) => Ok(None),
            Err(e) => Err(feil(e)),
        }
    }

    /// Flytt eller gi nytt navn. 409 når navnet er tatt (motoren sender aldri `overwrite`).
    pub fn flytt(&self, fra: &str, til: &str) -> Svar<Option<Entry>> {
        let r = self.req("POST", "/api/files/move").send_json(json!({ "from": fra, "to": til })).map_err(feil)?;
        Ok(Self::entry(r).ok())
    }

    /// `POST /api/files/rename {path, name}` (v1.1): nytt navn i samme mappe.
    pub fn gi_nytt_navn(&self, sti: &str, navn: &str) -> Svar<Option<Entry>> {
        let r = self.req("POST", "/api/files/rename").send_json(json!({ "path": sti, "name": navn })).map_err(feil)?;
        Ok(Self::entry(r).ok())
    }

    /// Til serverens papirkurv. Finnes den ikke, er den allerede borte.
    pub fn slett(&self, sti: &str) -> Svar<()> {
        match self.req("DELETE", "/api/files").query("path", sti).call() {
            Ok(_) | Err(ureq::Error::Status(404, _)) => Ok(()),
            Err(e) => Err(feil(e)),
        }
    }
}

struct HashSkriver<'a>(&'a mut Sha256);
impl Write for HashSkriver<'_> {
    fn write(&mut self, b: &[u8]) -> std::io::Result<usize> {
        self.0.update(b);
        Ok(b.len())
    }
    fn flush(&mut self) -> std::io::Result<()> {
        Ok(())
    }
}

pub fn hex(b: &[u8]) -> String {
    b.iter().map(|x| format!("{x:02x}")).collect()
}

/// sha256 av en fil (samme som serverens etag for filer).
pub fn sha256_fil(fil: &Path) -> std::io::Result<String> {
    let mut h = Sha256::new();
    std::io::copy(&mut File::open(fil)?, &mut HashSkriver(&mut h))?;
    Ok(hex(&h.finalize()))
}

#[cfg(test)]
mod tester {
    use super::*;

    #[test]
    fn adresser_normaliseres() {
        assert_eq!(normaliser_adresse("drive.eksempel.no/"), "https://drive.eksempel.no");
        assert_eq!(normaliser_adresse("192.168.1.20:8484"), "http://192.168.1.20:8484");
        assert_eq!(normaliser_adresse(" http://192.168.1.20:8484/ "), "http://192.168.1.20:8484");
    }
}

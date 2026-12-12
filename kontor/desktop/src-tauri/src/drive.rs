//! Klienten mot Skjold Drive. Skjold Kontor for Mac og Windows snakker bare med Drive (filer, maler og
//! engangslenker), aldri med motoren. Blokkerende (ureq); kommandoene kjører i egne tråder.
//!
//! Hvorfor ikke synk-motoren i drive/desktop/synk? Den er bygget for toveis synk (SQLite, filovervåking) og har
//! Drive sin adresse tilbake fra Skjold fast i PKCE-delen. Her trengs bare noen få kall, så klienten er liten og egen.

use std::path::Path;
use std::time::Duration;

use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use base64::Engine;
use rand::RngCore;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};

/// Alle filtypene de fire programmene åpner (hvert program har sine i variant.rs og tauri.<app>.conf.json).
pub const KONTOR_TYPER: &[&str] = &["docx", "xlsx", "pptx", "odt", "ods", "odp", "doc", "xls", "ppt", "rtf", "csv", "txt"];

/// Mappa i Drive der filer fra maskinen havner.
pub const STANDARD_MAPPE: &str = "/Skjold Kontor";

pub fn er_kontorfil(navn: &str) -> bool {
    navn.rsplit_once('.').map(|(s, e)| !s.is_empty() && KONTOR_TYPER.contains(&e.to_lowercase().as_str())).unwrap_or(false)
}

/// «drive.eksempel.no» → «https://drive.eksempel.no». Lokale adresser får http. Uten «/» på slutten.
pub fn normaliser_adresse(adresse: &str) -> String {
    let a = adresse.trim().trim_end_matches('/');
    if a.is_empty() || a.starts_with("http://") || a.starts_with("https://") {
        return a.to_string();
    }
    let lokal = a.starts_with("localhost") || a.starts_with("127.") || a.starts_with("192.168.") || a.starts_with("10.") || a.ends_with(".local")
        || a.rsplit_once(':').map(|(_, p)| p.chars().all(|c| c.is_ascii_digit())).unwrap_or(false);
    format!("{}://{a}", if lokal { "http" } else { "https" })
}

pub fn prosentkod(s: &str) -> String {
    let mut ut = String::with_capacity(s.len());
    for b in s.bytes() {
        if b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.' | b'~') {
            ut.push(b as char);
        } else {
            ut.push_str(&format!("%{b:02X}"));
        }
    }
    ut
}

fn prosentdekod(s: &str) -> String {
    let b = s.as_bytes();
    let mut ut = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        match b[i] {
            b'+' => ut.push(b' '),
            b'%' if i + 2 < b.len() => match u8::from_str_radix(std::str::from_utf8(&b[i + 1..i + 3]).unwrap_or("zz"), 16) {
                Ok(v) => {
                    ut.push(v);
                    i += 2;
                }
                Err(_) => ut.push(b'%'),
            },
            x => ut.push(x),
        }
        i += 1;
    }
    String::from_utf8_lossy(&ut).into_owned()
}

/// Bare disse lesekallene kan startvinduet be om (kommandoen `hent`).
pub fn tillatt_lesing(sti: &str) -> bool {
    let ren = sti.split('?').next().unwrap_or("");
    // /api/files er lista over en mappe (navn og typer, ikke innholdet i filene), til lagre-dialogen.
    !ren.contains("..") && ["/api/kontor/maler", "/api/kontor/nylige", "/api/kontor", "/api/starred", "/api/shared-with-me", "/api/me", "/api/files"].contains(&ren)
}

/// Stien til opplastingen: `PUT /api/kontor/last-opp?navn=…&mappe=…`.
pub fn last_opp_sti(navn: &str, mappe: &str) -> String {
    format!("/api/kontor/last-opp?navn={}&mappe={}", prosentkod(navn), prosentkod(mappe))
}

// ---------- «Logg inn med Skjold» (PKCE, S256) ----------

#[derive(Debug, Clone)]
pub struct Pkce {
    pub verifier: String,
    pub challenge: String,
    pub state: String,
}

fn tilfeldig(n: usize) -> String {
    let mut b = vec![0u8; n];
    rand::thread_rng().fill_bytes(&mut b);
    URL_SAFE_NO_PAD.encode(b)
}

pub fn challenge_for(verifier: &str) -> String {
    URL_SAFE_NO_PAD.encode(Sha256::digest(verifier.as_bytes()))
}

impl Pkce {
    pub fn ny() -> Self {
        let verifier = tilfeldig(32);
        Self { challenge: challenge_for(&verifier), verifier, state: tilfeldig(16) }
    }
}

/// Adressen til innloggingen hos Skjold. `redirect` er programmets egen (`skjolddokument-desktop://auth` …).
pub fn innloggingsadresse(endepunkt: &str, client_id: &str, scope: &str, redirect: &str, p: &Pkce) -> String {
    let deler = [
        ("response_type", "code"),
        ("client_id", client_id),
        ("redirect_uri", redirect),
        ("scope", if scope.is_empty() { "openid profile email" } else { scope }),
        ("state", &p.state),
        ("code_challenge", &p.challenge),
        ("code_challenge_method", "S256"),
    ];
    let qs: Vec<String> = deler.iter().map(|(k, v)| format!("{k}={}", prosentkod(v))).collect();
    format!("{endepunkt}{}{}", if endepunkt.contains('?') { '&' } else { '?' }, qs.join("&"))
}

#[derive(Debug, PartialEq)]
pub enum Tilbake {
    Kode(String),
    Feil(String),
}

/// Leser `<skjema>://auth?code=…&state=…` (f.eks. `skjolddokument-desktop://auth`). Sjekker at state stemmer.
pub fn les_tilbake(adresse: &str, skjema: &str, forventet_state: &str) -> Option<Tilbake> {
    if !adresse.strip_prefix(skjema).is_some_and(|r| r.starts_with(':')) {
        return None;
    }
    let q = adresse.split_once('?').map(|(_, q)| q).unwrap_or("").split('#').next().unwrap_or("");
    let (mut kode, mut state, mut feil) = (None, None, None);
    for par in q.split('&') {
        let (k, v) = par.split_once('=').unwrap_or((par, ""));
        let v = prosentdekod(v);
        match k {
            "code" => kode = Some(v),
            "state" => state = Some(v),
            "error_description" => feil = Some(v),
            "error" if feil.is_none() => feil = Some(v),
            _ => {}
        }
    }
    if let Some(f) = feil {
        return Some(Tilbake::Feil(f));
    }
    if state.as_deref() != Some(forventet_state) {
        return Some(Tilbake::Feil("Innloggingen ble avbrutt (feil state). Prøv igjen.".into()));
    }
    match kode {
        Some(k) if !k.is_empty() => Some(Tilbake::Kode(k)),
        _ => Some(Tilbake::Feil("Fikk ingen kode fra Skjold.".into())),
    }
}

// ---------- klienten ----------

pub struct Drive {
    pub base: String,
    token: String,
    agent: ureq::Agent,
}

fn feil(e: ureq::Error) -> String {
    match e {
        ureq::Error::Status(401, _) => "Du er ikke logget inn lenger. Logg inn på nytt.".into(),
        ureq::Error::Status(kode, svar) => {
            let tekst = svar.into_string().unwrap_or_default();
            serde_json::from_str::<Value>(&tekst)
                .ok()
                .and_then(|v| v.get("error").or_else(|| v.get("message")).and_then(|m| m.as_str()).map(String::from))
                .unwrap_or_else(|| format!("Serveren svarte {kode}."))
        }
        ureq::Error::Transport(t) => format!("Får ikke kontakt med Skjold Drive: {t}"),
    }
}

impl Drive {
    pub fn ny(base: &str, token: &str) -> Self {
        let agent = ureq::AgentBuilder::new()
            .timeout_connect(Duration::from_secs(15))
            .timeout_read(Duration::from_secs(120))
            .timeout_write(Duration::from_secs(300))
            .user_agent(concat!("SkjoldKontor-desktop/", env!("CARGO_PKG_VERSION")))
            .build();
        Self { base: normaliser_adresse(base), token: token.to_string(), agent }
    }

    fn req(&self, metode: &str, sti: &str) -> ureq::Request {
        let r = self.agent.request(metode, &format!("{}{sti}", self.base));
        if self.token.is_empty() { r } else { r.set("Authorization", &format!("Bearer {}", self.token)) }
    }

    fn json(r: Result<ureq::Response, ureq::Error>) -> Result<Value, String> {
        r.map_err(feil)?.into_json::<Value>().map_err(|e| format!("Uventet svar fra serveren: {e}"))
    }

    pub fn hent(&self, sti: &str) -> Result<Value, String> {
        Self::json(self.req("GET", sti).call())
    }

    pub fn send(&self, sti: &str, body: Value) -> Result<Value, String> {
        Self::json(self.req("POST", sti).send_json(body))
    }

    pub fn logg_inn(&self, bruker: &str, passord: &str, enhet: &str) -> Result<Value, String> {
        let mut body = json!({ "password": passord, "device_name": enhet });
        body[if bruker.contains('@') { "email" } else { "username" }] = json!(bruker);
        Self::json(self.req("POST", "/api/auth/login").send_json(body)).map_err(|e| if e.contains("401") { "Feil brukernavn eller passord.".into() } else { e })
    }

    pub fn skjold_app(&self, kode: &str, verifier: &str, redirect: &str, enhet: &str) -> Result<Value, String> {
        self.send("/api/auth/skjold/app", json!({ "code": kode, "code_verifier": verifier, "redirect_uri": redirect, "device_name": enhet }))
    }

    /// Engangslenken til redigeringen (2 minutter, bare én gang): `<drive>/kontor/<id>?start=…`.
    pub fn lenke(&self, id: &str) -> Result<String, String> {
        let v = self.send("/api/kontor/lenke", json!({ "id": id }))?;
        v.get("url").and_then(|u| u.as_str()).map(String::from).ok_or_else(|| "Serveren ga ingen lenke.".into())
    }

    /// Last opp en fil fra maskinen til Drive. Gir oppføringen (id, name, path …).
    pub fn last_opp(&self, fil: &Path, mappe: &str) -> Result<Value, String> {
        let navn = fil.file_name().and_then(|n| n.to_str()).ok_or("Filen har et ugyldig navn.")?;
        if !er_kontorfil(navn) {
            return Err(format!("Skjold Kontor åpner ikke «{navn}»."));
        }
        let f = std::fs::File::open(fil).map_err(|e| format!("Kan ikke lese «{navn}»: {e}"))?;
        let lengde = f.metadata().map(|m| m.len()).unwrap_or(0);
        let r = self.req("PUT", &last_opp_sti(navn, mappe)).set("Content-Type", "application/octet-stream").set("Content-Length", &lengde.to_string()).send(f);
        Self::json(r)
    }

    /// «Lagre en kopi» i Drive: fila fra motoren til `mappe`, med et ledig navn (ingenting blir skrevet over).
    pub fn last_opp_data(&self, mappe: &str, navn: &str, data: &[u8]) -> Result<Value, String> {
        let mappe = if mappe.starts_with('/') && !mappe.contains("..") { mappe.trim_end_matches('/') } else { return Err("Ugyldig mappe.".into()) };
        let liste = self.hent(&format!("/api/files?path={}", prosentkod(if mappe.is_empty() { "/" } else { mappe })))?;
        let finnes: Vec<String> = liste
            .get("entries")
            .and_then(|e| e.as_array())
            .map(|a| a.iter().filter_map(|e| e.get("name").and_then(|n| n.as_str()).map(String::from)).collect())
            .unwrap_or_default();
        let navn = crate::dokvindu::ledig_navn(navn, &finnes);
        let r = self.req("PUT", &opplasting_sti(mappe, &navn)).set("Content-Type", "application/octet-stream").send_bytes(data);
        Self::json(r)
    }
}

/// `PUT /api/files/upload?path=/Mappe/Navn.pdf` (alle filtyper, i motsetning til /api/kontor/last-opp).
pub fn opplasting_sti(mappe: &str, navn: &str) -> String {
    format!("/api/files/upload?path={}", prosentkod(&format!("{}/{navn}", mappe.trim_end_matches('/'))))
}

#[cfg(test)]
mod tester {
    use super::*;

    #[test]
    fn adressene() {
        assert_eq!(normaliser_adresse("drive.eksempel.no/"), "https://drive.eksempel.no");
        assert_eq!(normaliser_adresse("192.168.1.20:8484"), "http://192.168.1.20:8484");
        assert_eq!(normaliser_adresse("nas.local"), "http://nas.local");
        assert_eq!(normaliser_adresse(" https://drive.eksempel.no// "), "https://drive.eksempel.no");
        assert_eq!(normaliser_adresse(""), "");
    }

    #[test]
    fn filtypene() {
        for n in ["a.docx", "B.XLSX", "c.pptx", "d.odt", "e.ods", "f.odp", "g.doc", "h.xls", "i.ppt", "j.rtf", "k.csv", "notat.txt"] {
            assert!(er_kontorfil(n), "{n}");
        }
        for n in ["bilde.png", ".docx", "docx", "rapport.pdf"] {
            assert!(!er_kontorfil(n), "{n}");
        }
    }

    #[test]
    fn opplastingsstien() {
        assert_eq!(last_opp_sti("Møte & plan.docx", STANDARD_MAPPE), "/api/kontor/last-opp?navn=M%C3%B8te%20%26%20plan.docx&mappe=%2FSkjold%20Kontor");
    }

    #[test]
    fn opplasting_av_kopi() {
        assert_eq!(opplasting_sti("/", "Rapport.pdf"), "/api/files/upload?path=%2FRapport.pdf");
        assert_eq!(opplasting_sti("/Jobb/", "Møte.odt"), "/api/files/upload?path=%2FJobb%2FM%C3%B8te.odt");
    }

    #[test]
    fn bare_noen_lesekall() {
        assert!(tillatt_lesing("/api/kontor/nylige"));
        assert!(tillatt_lesing("/api/kontor/maler?slag=dokument"));
        assert!(tillatt_lesing("/api/shared-with-me"));
        assert!(!tillatt_lesing("/api/admin/users"));
        assert!(!tillatt_lesing("/api/files/download?id=1"));
        assert!(tillatt_lesing("/api/files?path=%2FJobb"));
        assert!(!tillatt_lesing("/api/files/upload?path=%2Fa.docx"));
        assert!(!tillatt_lesing("/api/kontor/../admin"));
        assert!(!tillatt_lesing("https://annen.eksempel.no/api/me"));
    }

    #[test]
    fn pkce_som_i_rfc_7636() {
        // Eksempelet i RFC 7636, vedlegg B.
        assert_eq!(challenge_for("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"), "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
        let p = Pkce::ny();
        assert_eq!(p.challenge, challenge_for(&p.verifier));
        let a = innloggingsadresse("https://hjem.skjold-lab.com/oauth/authorize", "abc", "", "skjolddokument-desktop://auth", &p);
        assert!(a.contains("redirect_uri=skjolddokument-desktop%3A%2F%2Fauth"));
        assert!(a.contains("code_challenge_method=S256"));
        assert!(a.contains("scope=openid%20profile%20email"));
    }

    #[test]
    fn svaret_fra_skjold() {
        let s = "skjoldkontor-desktop";
        assert_eq!(les_tilbake("skjoldkontor-desktop://auth?code=k%C3%B8de&state=s1", s, "s1"), Some(Tilbake::Kode("køde".into())));
        assert!(matches!(les_tilbake("skjoldkontor-desktop://auth?code=k&state=annen", s, "s1"), Some(Tilbake::Feil(_))));
        assert_eq!(les_tilbake("skjoldkontor-desktop://auth?error=access_denied&error_description=Avbrutt", s, "s1"), Some(Tilbake::Feil("Avbrutt".into())));
        assert_eq!(les_tilbake("skjolddrive-desktop://auth?code=k&state=s1", s, "s1"), None);
        // Hvert program tar bare imot sitt eget skjema.
        assert_eq!(les_tilbake("skjoldregneark-desktop://auth?code=k&state=s1", "skjoldregneark-desktop", "s1"), Some(Tilbake::Kode("k".into())));
        assert_eq!(les_tilbake("skjoldregneark-desktop://auth?code=k&state=s1", "skjoldregneark", "s1"), None);
        assert_eq!(les_tilbake("skjoldregneark-desktop://auth?code=k&state=s1", s, "s1"), None);
        assert_eq!(prosentdekod("100%"), "100%");
    }
}

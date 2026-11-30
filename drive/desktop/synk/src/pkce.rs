//! «Logg inn med Skjold»: PKCE (S256), innloggingsadressen og svaret tilbake til `skjolddrive-desktop://auth`.

use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use base64::Engine;
use rand::RngCore;
use sha2::{Digest, Sha256};

pub const REDIRECT_URI: &str = "skjolddrive-desktop://auth";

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

pub fn prosentdekod(s: &str) -> String {
    let b = s.as_bytes();
    let mut ut = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        match b[i] {
            b'+' => ut.push(b' '),
            b'%' if i + 2 < b.len() => {
                match std::str::from_utf8(&b[i + 1..i + 3]).ok().and_then(|h| u8::from_str_radix(h, 16).ok()).ok_or(()) {
                    Ok(v) => {
                        ut.push(v);
                        i += 2;
                    }
                    Err(_) => ut.push(b'%'),
                }
            }
            x => ut.push(x),
        }
        i += 1;
    }
    String::from_utf8_lossy(&ut).into_owned()
}

/// Innloggingsadressen hos Skjold-ID ut fra serverens oppsett (`authorization_endpoint`, `client_id`, `scope`).
pub fn innloggingsadresse(authorization_endpoint: &str, client_id: &str, scope: &str, p: &Pkce) -> String {
    let deler = [
        ("response_type", "code"),
        ("client_id", client_id),
        ("redirect_uri", REDIRECT_URI),
        ("scope", if scope.is_empty() { "openid profile email" } else { scope }),
        ("state", &p.state),
        ("code_challenge", &p.challenge),
        ("code_challenge_method", "S256"),
    ];
    let qs: Vec<String> = deler.iter().map(|(k, v)| format!("{k}={}", prosentkod(v))).collect();
    let skille = if authorization_endpoint.contains('?') { '&' } else { '?' };
    format!("{authorization_endpoint}{skille}{}", qs.join("&"))
}

#[derive(Debug, PartialEq)]
pub enum Tilbake {
    Kode(String),
    Feil(String),
}

/// Leser `skjolddrive-desktop://auth?code=…&state=…`. Sjekker at state stemmer.
pub fn les_tilbake(adresse: &str, forventet_state: &str) -> Option<Tilbake> {
    if !adresse.starts_with("skjolddrive-desktop:") {
        return None;
    }
    let q = adresse.split_once('?').map(|(_, q)| q).unwrap_or("");
    let q = q.split('#').next().unwrap_or("");
    let mut kode = None;
    let mut state = None;
    let mut feil = None;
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
        _ => Some(Tilbake::Feil("Fikk ingen kode fra Skjold-ID.".into())),
    }
}

#[cfg(test)]
mod tester {
    use super::*;

    #[test]
    fn challenge_etter_rfc7636() {
        // Eksempelet i RFC 7636, vedlegg B.
        assert_eq!(challenge_for("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"), "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
    }

    #[test]
    fn adresse_og_svar() {
        let p = Pkce { verifier: "v".into(), challenge: "c".into(), state: "s1".into() };
        let a = innloggingsadresse("https://id.eksempel.no/authorize", "drive", "openid profile", &p);
        assert_eq!(
            a,
            "https://id.eksempel.no/authorize?response_type=code&client_id=drive&redirect_uri=skjolddrive-desktop%3A%2F%2Fauth&scope=openid%20profile&state=s1&code_challenge=c&code_challenge_method=S256"
        );
        assert_eq!(les_tilbake("skjolddrive-desktop://auth?code=ab%2Fc&state=s1", "s1"), Some(Tilbake::Kode("ab/c".into())));
        assert!(matches!(les_tilbake("skjolddrive-desktop://auth?code=x&state=feil", "s1"), Some(Tilbake::Feil(_))));
        assert_eq!(les_tilbake("skjolddrive-desktop://auth?error=access_denied&state=s1", "s1"), Some(Tilbake::Feil("access_denied".into())));
        assert_eq!(les_tilbake("https://eksempel.no", "s1"), None);
    }

    #[test]
    fn ny_pkce_er_gyldig() {
        let p = Pkce::ny();
        assert_eq!(p.challenge, challenge_for(&p.verifier));
        assert!(p.verifier.len() >= 43);
    }
}

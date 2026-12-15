//! Det som er eget for Skjold Musikk. Resten (lib.rs) er likt i bilder/desktop og musikk/desktop.
use serde_json::Value;

/// Cast til enhetene på nettet Mac-en er på (Skjold, Lyrion og DLNA). Bare i Musikk.
#[path = "lan.rs"]
pub mod lan;

/// Det programmet legger til i byggeren (lib.rs): skjemaet `skjoldlan` som web-appen leter på nettet med.
pub fn utvid(b: tauri::Builder<tauri::Wry>) -> tauri::Builder<tauri::Wry> {
    lan::registrer(b)
}

/// Mer skript i hovedrammen (lib.rs): `window.__skjoldMac.lan` (se lan.rs).
pub fn ekstra_skript() -> String {
    lan::skript()
}

pub const ID: &str = "musikk";
pub const NAVN: &str = "Skjold Musikk";
/// Oppsettsiden i utvikling (npm run dev:web, samme port som devUrl i tauri.conf.json).
pub const UTVIKLING: &str = "http://localhost:5182/";
pub const EKSEMPEL: &str = "https://musikk.eksempel.no";
pub const OM: &str = "Skjold Musikk for Mac: web-appen fra din egen Skjold Musikk-server. Biblioteket bruker Navidrome.";
pub const HJELP: &str = "https://github.com/SebastianKristo/skjold/blob/main/docs/produkter/musikk.md";
pub const UTEN_WEB: &str = "Serveren svarer, men viser ikke web-appen. Sett KLANG_WEB_DIR til web-utgaven av appen (Docker-imaget har den).";
/// Lyden og køen skal gå videre når vinduet er skjult eller i bakgrunnen.
pub const SPILLER_LYD: bool = true;

/// Avspilling-menyen. Web-appen (expo-audio) gir knappene sine til Media Session API (navigator.mediaSession), som også
/// gir medietastene og «Spilles nå» i macOS. Skriptet husker knappene, så menyen kan trykke på de samme. Finnes ingen
/// knapp, styres lyden som spilte sist direkte.
pub const MEDIA_SKRIPT: &str = r#"
  const ms = navigator.mediaSession;
  const knapper = {};
  if (ms && typeof ms.setActionHandler === 'function') {
    const opprinnelig = ms.setActionHandler.bind(ms);
    ms.setActionHandler = (handling, f) => { knapper[handling] = f; return opprinnelig(handling, f); };
  }
  let siste = null;
  const spill = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function (...a) { siste = this; return spill.apply(this, a); };
  window.__skjoldMedia = (handling) => {
    if (handling === 'spill-pause') {
      const spiller = (ms && ms.playbackState === 'playing') || (siste && !siste.paused);
      handling = spiller ? 'pause' : 'play';
    }
    const f = knapper[handling];
    if (typeof f === 'function') { try { f({ action: handling }); } catch (e) { console.warn(e); } return; }
    if (!siste) return;
    if (handling === 'play') siste.play().catch(() => {});
    else if (handling === 'pause') siste.pause();
  };
"#;

/// `/api/health` i Skjold Musikk svarer `{ ok: true, name: "Skjold Klang Server", … }` (musikk/server/src/app.ts).
pub fn er_tjenesten(helse: &Value) -> Result<(), String> {
    let navn = helse.get("name").and_then(|n| n.as_str()).unwrap_or("");
    let n = navn.to_lowercase();
    if n.contains("klang") || n.contains("musikk") {
        return Ok(());
    }
    if navn.is_empty() {
        return Err(format!("Dette er ikke {NAVN}. Skriv adressen til Skjold Musikk."));
    }
    Err(format!("Dette er {navn}, ikke {NAVN}. Skriv adressen til Skjold Musikk."))
}

#[cfg(test)]
mod tester {
    use super::*;
    use serde_json::json;

    #[test]
    fn kjenner_igjen_serveren() {
        assert!(er_tjenesten(&json!({ "ok": true, "name": "Skjold Klang Server", "version": "1" })).is_ok());
        assert!(er_tjenesten(&json!({ "ok": true, "version": "1.0.0", "server_id": "abc" })).is_err());
        assert!(er_tjenesten(&json!({ "ok": true, "name": "Skjold Drive" })).is_err());
    }
}

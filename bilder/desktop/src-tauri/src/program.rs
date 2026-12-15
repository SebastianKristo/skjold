//! Det som er eget for Skjold Bilder. Resten (lib.rs) er likt i bilder/desktop og musikk/desktop.
use serde_json::Value;

/// Det programmet legger til i byggeren (lib.rs). Bilder trenger ingenting (Musikk legger til cast på nettet).
pub fn utvid(b: tauri::Builder<tauri::Wry>) -> tauri::Builder<tauri::Wry> {
    b
}

/// Mer skript i hovedrammen (lib.rs). Ingenting i Bilder.
pub fn ekstra_skript() -> String {
    String::new()
}

pub const ID: &str = "bilder";
pub const NAVN: &str = "Skjold Bilder";
/// Oppsettsiden i utvikling (npm run dev:web, samme port som devUrl i tauri.conf.json).
pub const UTVIKLING: &str = "http://localhost:5181/";
pub const EKSEMPEL: &str = "https://bilder.eksempel.no";
pub const OM: &str = "Skjold Bilder for Mac: web-appen fra din egen Skjold Bilder-server. Bygger på Immich (AGPL-3.0).";
pub const HJELP: &str = "https://github.com/SebastianKristo/skjold/blob/main/docs/produkter/bilder.md";
pub const UTEN_WEB: &str = "Serveren svarer, men viser ikke web-appen. Sjekk at WEB_DIR peker på web-utgaven (Docker-imaget har den).";
/// Bilder spiller ikke lyd i bakgrunnen, så vinduet kan strupes som vanlig når det er skjult.
pub const SPILLER_LYD: bool = false;
/// Ingen Avspilling-meny i Bilder.
pub const MEDIA_SKRIPT: &str = "";

/// `/api/health` i Skjold Bilder svarer `{ ok: true, version, server_id }` (bilder/server/src/app.ts).
pub fn er_tjenesten(helse: &Value) -> Result<(), String> {
    if let Some(navn) = helse.get("name").and_then(|n| n.as_str()) {
        if !navn.to_lowercase().contains("bilder") {
            return Err(format!("Dette er {navn}, ikke {NAVN}. Skriv adressen til Skjold Bilder."));
        }
    }
    if helse.get("ok").and_then(|o| o.as_bool()) != Some(true) || helse.get("server_id").is_none() {
        return Err(format!("Dette er ikke {NAVN}. Skriv adressen til Skjold Bilder."));
    }
    Ok(())
}

#[cfg(test)]
mod tester {
    use super::*;
    use serde_json::json;

    #[test]
    fn kjenner_igjen_serveren() {
        assert!(er_tjenesten(&json!({ "ok": true, "version": "1.0.0", "server_id": "abc" })).is_ok());
        assert!(er_tjenesten(&json!({ "ok": true, "name": "Skjold Klang Server", "version": "1" })).is_err());
        assert!(er_tjenesten(&json!({ "status": "ok" })).is_err());
    }
}

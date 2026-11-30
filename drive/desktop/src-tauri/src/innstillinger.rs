//! Innstillingene i `innstillinger.json` i programmets konfigurasjonsmappe. Tokenet ligger ikke her,
//! men i nøkkelringen (se `nokkelring.rs`).

use std::path::PathBuf;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager};

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct Innstillinger {
    /// Serveradressen, f.eks. https://drive.eksempel.no eller http://192.168.1.20:8484.
    pub server: String,
    pub bruker: String,
    /// Tom = standard (~/Skjold Drive eller %USERPROFILE%\Skjold Drive).
    pub mappe: String,
    /// Mapper som ikke synkes (selektiv synk).
    pub utelatt: Vec<String>,
    pub pause: bool,
    /// Navnet på maskinen (i konfliktnavn og øktlisten på serveren).
    pub enhet: String,
    /// Båndbreddegrense i KB/s. 0 = ingen grense.
    pub opp_kbps: u64,
    pub ned_kbps: u64,
    /// Autostart er satt opp første gang.
    pub autostart_satt: bool,
}

fn fil(app: &AppHandle) -> PathBuf {
    app.path().app_config_dir().unwrap_or_else(|_| PathBuf::from(".")).join("innstillinger.json")
}

impl Innstillinger {
    pub fn last(app: &AppHandle) -> Self {
        std::fs::read(fil(app)).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default()
    }

    pub fn lagre(&self, app: &AppHandle) -> std::io::Result<()> {
        let f = fil(app);
        if let Some(m) = f.parent() {
            std::fs::create_dir_all(m)?;
        }
        let tmp = f.with_extension("json.tmp");
        std::fs::write(&tmp, serde_json::to_vec_pretty(self).unwrap_or_default())?;
        std::fs::rename(tmp, f)
    }
}

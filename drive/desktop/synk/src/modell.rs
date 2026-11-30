//! Typene fra API-et (kontrakten v1) og den lokale tilstanden.

use serde::{Deserialize, Deserializer, Serialize};

/// En fil eller mappe på serveren (`Entry` i kontrakten).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Default)]
pub struct Entry {
    #[serde(default, deserialize_with = "tekst_eller_tall")]
    pub id: String,
    #[serde(default)]
    pub name: String,
    pub path: String,
    #[serde(rename = "type", default = "fil")]
    pub kind: String,
    #[serde(default, deserialize_with = "tall_eller_null")]
    pub size: u64,
    #[serde(default)]
    pub mime: Option<String>,
    /// Endringstid i millisekunder siden 1970.
    #[serde(default, deserialize_with = "ms_eller_dato")]
    pub mtime: i64,
    #[serde(default)]
    pub etag: String,
}

fn fil() -> String {
    "file".into()
}

impl Entry {
    pub fn er_mappe(&self) -> bool {
        self.kind == "folder"
    }
}

/// Én endring fra `GET /api/changes`. `entry` er `null` for `delete`, og for linjer der filen er borte senere (v1.1).
/// `entry` er alltid filen slik den er nå, så `entry.path` kan være nyere enn `path`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Endring {
    #[serde(default)]
    pub seq: i64,
    pub op: String,
    pub path: String,
    #[serde(default)]
    pub from_path: Option<String>,
    #[serde(default)]
    pub entry: Option<Entry>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct Endringer {
    pub cursor: i64,
    #[serde(default)]
    pub more: bool,
    /// Serveren kjente ikke cursoren (f.eks. etter gjenoppretting av databasen): `changes` er hele treet (v1.1).
    #[serde(default)]
    pub reset: bool,
    #[serde(default)]
    pub changes: Vec<Endring>,
}

/// `GET /api/auth/skjold/config` (v1.1). Bare `enabled` er med når «Logg inn med Skjold» er slått av.
#[derive(Debug, Clone, Default, Deserialize)]
pub struct SkjoldOppsett {
    #[serde(default)]
    pub enabled: bool,
    #[serde(default)]
    pub issuer: String,
    #[serde(default)]
    pub client_id: String,
    #[serde(default)]
    pub authorization_endpoint: String,
    #[serde(default)]
    pub scope: String,
    #[serde(default)]
    pub app_redirect_uris: Vec<String>,
}

/// Det vi vet om en sti etter forrige vellykkede synk (rad i SQLite).
#[derive(Debug, Clone, PartialEq)]
pub struct Grunnlag {
    pub sti: String,
    pub mappe: bool,
    /// Serverens etag (sha256 av innholdet) ved forrige synk.
    pub etag: String,
    /// Lokal endringstid (ms) ved forrige synk.
    pub mtime: i64,
    pub storrelse: u64,
}

/// En fil eller mappe slik den ligger på disken nå.
#[derive(Debug, Clone, PartialEq)]
pub struct Lokal {
    pub sti: String,
    pub mappe: bool,
    pub mtime: i64,
    pub storrelse: u64,
}

fn tekst_eller_tall<'de, D: Deserializer<'de>>(d: D) -> Result<String, D::Error> {
    Ok(match serde_json::Value::deserialize(d)? {
        serde_json::Value::String(s) => s,
        serde_json::Value::Null => String::new(),
        v => v.to_string(),
    })
}

fn tall_eller_null<'de, D: Deserializer<'de>>(d: D) -> Result<u64, D::Error> {
    Ok(match serde_json::Value::deserialize(d)? {
        serde_json::Value::Number(n) => n.as_u64().or_else(|| n.as_f64().map(|f| f.max(0.0) as u64)).unwrap_or(0),
        serde_json::Value::String(s) => s.parse().unwrap_or(0),
        _ => 0,
    })
}

/// Tåler både millisekunder og ISO-dato, så klienten ikke knekker om serveren velger annerledes.
fn ms_eller_dato<'de, D: Deserializer<'de>>(d: D) -> Result<i64, D::Error> {
    Ok(match serde_json::Value::deserialize(d)? {
        serde_json::Value::Number(n) => n.as_i64().or_else(|| n.as_f64().map(|f| f as i64)).unwrap_or(0),
        serde_json::Value::String(s) => s
            .parse::<i64>()
            .ok()
            .or_else(|| chrono::DateTime::parse_from_rfc3339(&s).ok().map(|t| t.timestamp_millis()))
            .unwrap_or(0),
        _ => 0,
    })
}

#[cfg(test)]
mod tester {
    use super::*;

    #[test]
    fn leser_entry_med_ulike_typer() {
        let e: Entry = serde_json::from_str(r#"{"id":12,"name":"a.txt","path":"/a.txt","type":"file","size":"3","mtime":"2026-11-30T10:00:00Z","etag":"x"}"#).unwrap();
        assert_eq!(e.id, "12");
        assert_eq!(e.size, 3);
        assert_eq!(e.mtime, 1_796_032_800_000);
        let m: Entry = serde_json::from_str(r#"{"id":"m1","path":"/M","type":"folder","size":null,"mtime":1700000000000}"#).unwrap();
        assert!(m.er_mappe());
        assert_eq!(m.mtime, 1_700_000_000_000);
    }
}

//! Dokumentvinduet på Mac og Windows: tittellinja i motoren, dra i vinduet, Hjem, «Lagre en kopi», eksport og
//! utskrift.
//!
//! Vinduet viser Drive sin Kontor-side, og redigeringsmotoren ligger i en ramme der (`iframe[name="kontor-ramme"]`).
//! Motoren tegner tittellinja, båndet og statuslinja selv (kontor/tema/branding.js), også i nettleseren.
//! Programmet legger to små skript inn i vinduet:
//!   - i alle rammer: `window.__skjoldSkrivebord = {os, app}`, så motoren vet at den er i programmet (og på Mac legger
//!     plass til trafikklysene);
//!   - i Drive-siden (bare hovedrammen): tar imot `{skjoldVindu: …}` fra motorrammen og sender det videre hit som
//!     hendelsen `skjold-dok`, og `window.__skjoldTilMotor(...)`, som programmet bruker for å sende kommandoer til
//!     motoren (menylinja, lagre-dialogen).
//!
//! Drive-siden er en nettside på serveren, ikke en del av programmet. Den får bare tre ting: flytte vinduet, zoome
//! vinduet og sende hendelser (lagt til mens programmet kjører, for akkurat den serveren og bare dokumentvinduene).
//! Den kan ikke kalle programmets kommandoer. En fil fra motoren skrives bare dit brukeren selv valgte i
//! lagre-dialogen (en ventende lagring med en tilfeldig id), og en utskrift må være en PDF.

use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::Mutex;

use base64::engine::general_purpose::STANDARD;
use base64::Engine;
use rand::RngCore;
use serde_json::{json, Value};
use tauri::ipc::CapabilityBuilder;
use tauri::{AppHandle, Manager, WebviewWindow};

/// Hvor en fil fra motoren skal: en fil på maskinen eller en mappe i Drive.
#[derive(Debug, Clone, PartialEq)]
pub enum Mal {
    Lokal(PathBuf),
    Drive { mappe: String, navn: String },
}

/// Lagringer som venter på fila fra motoren (id → mål). Bare én om gangen per vindu er vanlig.
#[derive(Default)]
pub struct Ventende(pub Mutex<HashMap<String, (String, Mal)>>);

pub fn ny_id() -> String {
    let mut b = [0u8; 12];
    rand::thread_rng().fill_bytes(&mut b);
    b.iter().map(|x| format!("{x:02x}")).collect()
}

/// Skriptet i alle rammer (også motorens).
pub fn skript_alle_rammer(app_id: &str) -> String {
    let os = if cfg!(target_os = "macos") { "mac" } else if cfg!(windows) { "windows" } else { "linux" };
    format!(
        "try{{Object.defineProperty(window,'__skjoldSkrivebord',{{value:Object.freeze({{os:{},app:{}}}),configurable:false}});}}catch(e){{}}",
        json!(os),
        json!(app_id)
    )
}

/// Skriptet i Drive-siden (bare hovedrammen).
pub fn skript_hovedramme(label: &str) -> String {
    let label = json!(label);
    format!(
        r#"(function(){{
if (window.top !== window || window.__skjoldTilMotor) return;
var label = {label};
function inv(cmd, args) {{
  try {{ var i = window.__TAURI_INTERNALS__; if (i) return i.invoke(cmd, args).catch(function(){{}}); }} catch (e) {{}}
}}
function ramme() {{ return document.querySelector('iframe[name="kontor-ramme"]'); }}
function b64(buf) {{
  var u = new Uint8Array(buf), s = '', n = 0x8000;
  for (var i = 0; i < u.length; i += n) s += String.fromCharCode.apply(null, u.subarray(i, i + n));
  return btoa(s);
}}
window.addEventListener('message', function (e) {{
  var f = ramme();
  if (!f || e.source !== f.contentWindow) return;
  var d = e.data;
  if (!d || typeof d !== 'object' || typeof d.skjoldVindu !== 'string') return;
  if (d.skjoldVindu === 'dra') return inv('plugin:window|start_dragging', {{ label: label }});
  if (d.skjoldVindu === 'zoom') return inv('plugin:window|toggle_maximize', {{ label: label }});
  var p = {{ vindu: label, type: d.skjoldVindu }};
  for (var k in d) if (k !== 'skjoldVindu' && k !== 'data' && k !== 'vindu' && k !== 'type') p[k] = d[k];
  if (d.data instanceof ArrayBuffer) p.data = b64(d.data);
  inv('plugin:event|emit', {{ event: 'skjold-dok', payload: p }});
}});
Object.defineProperty(window, '__skjoldTilMotor', {{ configurable: false, value: function (v) {{
  var f = ramme();
  if (!f || !f.contentWindow) return false;
  var mål;
  try {{ mål = new URL(f.src, location.href).origin; }} catch (e) {{ return false; }}
  f.contentWindow.postMessage(JSON.stringify({{ MessageId: 'Skjold_Skrivebord', Values: v }}), mål);
  return true;
}} }});
}})();"#
    )
}

/// Tillatelsene Drive-siden får i dokumentvinduene (bare for denne serveren).
pub fn gi_tillatelser(app: &AppHandle, server: &str) {
    if server.is_empty() {
        return;
    }
    let id: String = format!("dokvindu-{}", server.chars().map(|c| if c.is_ascii_alphanumeric() { c } else { '-' }).collect::<String>());
    let c = CapabilityBuilder::new(id)
        .remote(format!("{server}/*"))
        .local(false)
        .windows(["dok-*"])
        .permission("core:window:allow-start-dragging")
        .permission("core:window:allow-toggle-maximize")
        .permission("core:event:allow-emit");
    // Finnes den fra før (samme server), er det bare en feil vi kan se bort fra.
    let _ = app.add_capability(c);
}

/// Send en kommando til motoren i et dokumentvindu.
pub fn til_motor(w: &WebviewWindow, verdier: Value) {
    let _ = w.eval(&format!("window.__skjoldTilMotor && window.__skjoldTilMotor({verdier})"));
}

pub fn melding_i(app: &AppHandle, vindu: &str, tekst: &str) {
    if let Some(w) = app.get_webview_window(vindu) {
        til_motor(&w, json!({ "handling": "melding", "tekst": tekst }));
    }
}

/// Dokumentvinduet som har fokus (menylinja virker på det).
pub fn aktivt(app: &AppHandle) -> Option<WebviewWindow> {
    let alle = app.webview_windows();
    alle.iter().find(|(l, w)| l.starts_with("dok-") && w.is_focused().unwrap_or(false)).map(|(_, w)| w.clone()).or_else(|| {
        // Lagre-dialogen har fokus: dokumentet den hører til.
        alle.iter()
            .find(|(l, w)| l.starts_with("lagre-") && w.is_focused().unwrap_or(false))
            .and_then(|(l, _)| app.get_webview_window(&format!("dok-{}", l.trim_start_matches("lagre-dok-"))))
    })
}

/// Formatene motoren kan lagre en kopi i, etter filtypen dokumentet har nå.
pub fn formater(navn: &str) -> &'static [(&'static str, &'static str)] {
    let ext = navn.rsplit_once('.').map(|(_, e)| e.to_lowercase()).unwrap_or_default();
    match ext.as_str() {
        "xlsx" | "xls" | "ods" | "csv" => &[("xlsx", "Excel-arbeidsbok (.xlsx)"), ("ods", "OpenDocument-regneark (.ods)"), ("pdf", "PDF (.pdf)"), ("csv", "Kommadelt tekst (.csv)")],
        "pptx" | "ppt" | "odp" => &[("pptx", "PowerPoint-presentasjon (.pptx)"), ("odp", "OpenDocument-presentasjon (.odp)"), ("pdf", "PDF (.pdf)")],
        _ => &[
            ("docx", "Word-dokument (.docx)"),
            ("odt", "OpenDocument-tekst (.odt)"),
            ("pdf", "PDF (.pdf)"),
            ("rtf", "Rik tekst (.rtf)"),
            ("txt", "Ren tekst (.txt)"),
            ("html", "Nettside (.html)"),
            ("epub", "E-bok (.epub)"),
        ],
    }
}

pub fn er_format(navn: &str, format: &str) -> bool {
    formater(navn).iter().any(|(f, _)| *f == format)
}

/// Filnavnet uten mappe og uten tegn som ikke er lov i filnavn, med riktig filtype.
pub fn rent_navn(navn: &str, format: &str) -> String {
    let n: String = navn.chars().filter(|c| !matches!(c, '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|') && !c.is_control()).collect();
    let n = n.trim().trim_start_matches('.');
    let base = n.rsplit_once('.').map(|(b, _)| b).filter(|b| !b.is_empty()).unwrap_or(n);
    let base = if base.is_empty() { "Dokument" } else { base };
    format!("{base}.{format}")
}

/// Et ledig navn i mappa: «Rapport.docx», «Rapport (2).docx» …
pub fn ledig_navn(navn: &str, finnes: &[String]) -> String {
    let lik = |a: &str| finnes.iter().any(|f| f.eq_ignore_ascii_case(a));
    if !lik(navn) {
        return navn.to_string();
    }
    let (base, ext) = navn.rsplit_once('.').map(|(b, e)| (b.to_string(), format!(".{e}"))).unwrap_or((navn.to_string(), String::new()));
    (2..1000).map(|i| format!("{base} ({i}){ext}")).find(|n| !lik(n)).unwrap_or_else(|| format!("{base} (kopi){ext}"))
}

pub fn dekod(data: &str) -> Result<Vec<u8>, String> {
    STANDARD.decode(data).map_err(|_| "Fila fra motoren var ødelagt.".to_string())
}

#[cfg(test)]
mod tester {
    use super::*;

    #[test]
    fn navnene() {
        assert_eq!(rent_navn("Møte/plan.docx", "pdf"), "Møteplan.pdf");
        assert_eq!(rent_navn("Budsjett 2027.xlsx", "csv"), "Budsjett 2027.csv");
        assert_eq!(rent_navn("", "docx"), "Dokument.docx");
        assert_eq!(rent_navn("..skjult", "txt"), "skjult.txt");
    }

    #[test]
    fn ledige_navn() {
        let f = vec!["Rapport.docx".to_string(), "rapport (2).docx".to_string()];
        assert_eq!(ledig_navn("Ny.docx", &f), "Ny.docx");
        assert_eq!(ledig_navn("Rapport.docx", &f), "Rapport (3).docx");
    }

    #[test]
    fn formatene_per_program() {
        assert!(er_format("a.docx", "odt"));
        assert!(!er_format("a.docx", "xlsx"));
        assert!(er_format("b.xlsx", "csv"));
        assert!(er_format("c.pptx", "pdf"));
        assert!(!er_format("c.pptx", "exe"));
    }

    #[test]
    fn skriptene() {
        assert!(skript_alle_rammer("dokument").contains("\"dokument\""));
        let s = skript_hovedramme("dok-a\"b");
        assert!(s.contains("\"dok-a\\\"b\""));
        assert!(s.contains("kontor-ramme"));
    }
}

//! Skjold Bilder og Skjold Musikk for Mac: serverens egen web-app i et Mac-vindu.
//!
//! Den samme fila ligger i `bilder/desktop` og `musikk/desktop`. Det eneste som skiller dem, er `program.rs` (navn,
//! eksempeladresse, hvordan serveren kjennes igjen og om appen spiller lyd). Endrer du noe her, endre begge.
//!
//! - Første gang viser vinduet oppsettet (index.html, lokal side): skriv adressen til serveren. Programmet sjekker at
//!   det er riktig tjeneste (`/api/health`) og at den viser web-appen, lagrer adressen og går dit.
//! - Senere starter vinduet på den lokale siden, som kobler til den lagrede adressen med en gang (eller viser
//!   oppsettet med feilen hvis serveren ikke svarer).
//! - «Bytt server …» (⌘,) viser oppsettet igjen.
//! - Nettsiden fra serveren får ingen tilgang til programmets kommandoer (capabilities gjelder bare den lokale siden).
//! - `program::utvid` og `program::ekstra_skript` er det hver app legger til selv (Musikk: cast på nettet, se lan.rs).

mod program;

use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Mutex;
use std::time::Duration;

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use tauri::menu::{AboutMetadata, Menu, MenuItem, PredefinedMenuItem, Submenu};
use tauri::webview::{DownloadEvent, NewWindowResponse};
use tauri::{AppHandle, Manager, Url, WebviewUrl, WebviewWindow, WebviewWindowBuilder};
use tauri_plugin_opener::OpenerExt;

const HOVED: &str = "hoved";

// ---------- innstillingene (bare serveradressen; innloggingen er nettsidens egen) ----------

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
struct Innstillinger {
    server: String,
}

fn innstillingsfil(app: &AppHandle) -> PathBuf {
    app.path().app_config_dir().unwrap_or_else(|_| PathBuf::from(".")).join("innstillinger.json")
}

impl Innstillinger {
    fn last(app: &AppHandle) -> Self {
        std::fs::read(innstillingsfil(app)).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default()
    }
    fn lagre(&self, app: &AppHandle) -> Result<(), String> {
        let f = innstillingsfil(app);
        if let Some(m) = f.parent() {
            std::fs::create_dir_all(m).map_err(|e| e.to_string())?;
        }
        std::fs::write(&f, serde_json::to_vec_pretty(self).unwrap_or_default()).map_err(|e| format!("Kunne ikke lagre adressen: {e}"))
    }
}

#[derive(Default)]
struct Tilstand {
    innst: Mutex<Innstillinger>,
    /// Zoom per vindu (etikett → faktor).
    zoom: Mutex<HashMap<String, f64>>,
    /// Nedlastinger som pågår: adresse → hvor fila havner.
    nedlastinger: Mutex<HashMap<String, PathBuf>>,
}

static TELLER: AtomicUsize = AtomicUsize::new(1);

fn server(app: &AppHandle) -> String {
    app.state::<Tilstand>().innst.lock().unwrap().server.clone()
}

// ---------- adressen ----------

/// Adressene vi prøver for det brukeren skrev: med https:// og http:// foran hvis det mangler. Ingen skråstrek til slutt.
fn kandidater(adresse: &str) -> Vec<String> {
    let a = adresse.trim().trim_end_matches('/');
    if a.is_empty() {
        return vec![];
    }
    if a.starts_with("https://") || a.starts_with("http://") {
        return vec![a.to_string()];
    }
    vec![format!("https://{a}"), format!("http://{a}")]
}

fn hent_json(url: &str) -> Result<Value, String> {
    let svar = ureq::get(url).timeout(Duration::from_secs(6)).call().map_err(|e| match e {
        ureq::Error::Status(kode, _) => format!("Serveren svarte {kode}."),
        ureq::Error::Transport(t) => t.to_string(),
    })?;
    svar.into_json::<Value>().map_err(|_| "Serveren svarte ikke som en Skjold-tjeneste.".to_string())
}

/// Sjekker at `base` er riktig tjeneste og viser web-appen. Svarer med en norsk feil ellers.
fn sjekk(base: &str) -> Result<(), String> {
    let helse = hent_json(&format!("{base}/api/health"))?;
    program::er_tjenesten(&helse)?;
    let side = ureq::get(&format!("{base}/")).timeout(Duration::from_secs(6)).call().map_err(|e| e.to_string())?;
    if !side.content_type().contains("html") {
        return Err(program::UTEN_WEB.into());
    }
    Ok(())
}

/// Finner serveren for det brukeren skrev (https først, så http). Svarer med adressen som virket.
fn finn_server(adresse: &str) -> Result<String, String> {
    let alle = kandidater(adresse);
    if alle.is_empty() {
        return Err(format!("Skriv adressen til {}.", program::NAVN));
    }
    let mut feil = Vec::new();
    for k in &alle {
        match sjekk(k) {
            Ok(()) => return Ok(k.clone()),
            // Riktig server, men noe er galt (feil tjeneste, mangler web-appen): si det med en gang.
            Err(f) if f.starts_with("Dette er") || f == program::UTEN_WEB => return Err(f),
            Err(f) => feil.push(f),
        }
    }
    log::warn!("Fant ikke serveren på {adresse}: {feil:?}");
    Err(format!("Fant ingen {} på «{}». Sjekk adressen, og at serveren kjører og kan nås herfra.", program::NAVN, adresse.trim()))
}

/// Samme opphav (skjema, vert og port) som serveren?
fn samme_opphav(url: &Url, server: &str) -> bool {
    Url::parse(server).map(|s| s.origin() == url.origin()).unwrap_or(false)
}

/// Den lokale oppsettsiden (index.html i programmet).
fn lokal_side(sporring: &str) -> Url {
    #[cfg(debug_assertions)]
    let rot = program::UTVIKLING;
    #[cfg(all(not(debug_assertions), any(windows, target_os = "android")))]
    let rot = "http://tauri.localhost/";
    #[cfg(all(not(debug_assertions), not(any(windows, target_os = "android"))))]
    let rot = "tauri://localhost/";
    Url::parse(&format!("{rot}index.html{sporring}")).expect("gyldig adresse")
}

// ---------- vinduene ----------

/// Skript i hovedrammen på alle sider (også serverens): lenker til andre nettsteder åpnes i nettleseren, en melding
/// nederst (nedlastinger), og for Musikk: knappene i Avspilling-menyen (se program::MEDIA_SKRIPT).
fn skript() -> String {
    format!(
        r#"(() => {{
  if (window.__skjoldMac) return;
  window.__skjoldMac = {{ app: {app:?} }};
  // Lenker til andre nettsteder (uten target) åpnes i nettleseren: window.open går til on_new_window i programmet.
  document.addEventListener('click', (e) => {{
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = e.target instanceof Element ? e.target.closest('a[href]') : null;
    if (!a || a.hasAttribute('download')) return;
    let u; try {{ u = new URL(a.href, location.href); }} catch {{ return; }}
    if (u.origin === location.origin) return;
    if (!/^(https?|mailto|tel):$/.test(u.protocol)) return;
    e.preventDefault();
    window.open(u.href, '_blank');
  }});
  // En kort melding nederst i vinduet (Skjold-stil).
  window.__skjoldMelding = (tekst) => {{
    let m = document.getElementById('skjold-mac-melding');
    if (!m) {{
      m = document.createElement('div');
      m.id = 'skjold-mac-melding';
      m.setAttribute('role', 'status');
      m.style.cssText = 'position:fixed;left:50%;bottom:28px;transform:translateX(-50%);z-index:2147483647;max-width:80vw;padding:10px 16px;border-radius:12px;background:#232327;color:#f2f2ee;border:1px solid #333336;font:500 13px/1.4 Sora,-apple-system,system-ui,sans-serif;box-shadow:0 8px 30px rgba(0,0,0,.35);transition:opacity .2s;pointer-events:none';
      (document.body || document.documentElement).appendChild(m);
    }}
    m.textContent = tekst;
    m.style.opacity = '1';
    clearTimeout(m.__t);
    m.__t = setTimeout(() => {{ m.style.opacity = '0'; }}, 4000);
  }};
  {media}
  {ekstra}
}})();"#,
        app = program::ID,
        media = program::MEDIA_SKRIPT,
        ekstra = program::ekstra_skript()
    )
}

fn js_streng(s: &str) -> String {
    serde_json::to_string(s).unwrap_or_else(|_| "\"\"".into())
}

/// Lager et vindu med Mac-utseendet: mørk tittellinje (gjennomsiktig over mørk bakgrunn) og trafikklysene.
/// Størrelse og plassering huskes av tauri-plugin-window-state.
fn lag_vindu(app: &AppHandle, label: &str, url: WebviewUrl) -> tauri::Result<WebviewWindow> {
    let a_nav = app.clone();
    let a_ny = app.clone();
    let a_ned = app.clone();
    let b = WebviewWindowBuilder::new(app, label, url)
        .title(program::NAVN)
        .inner_size(1280.0, 820.0)
        .min_inner_size(720.0, 520.0)
        .center()
        .theme(Some(tauri::Theme::Dark))
        .background_color(tauri::window::Color(11, 11, 12, 255))
        // Filer som dras inn, går til nettsiden (opplasting med dra og slipp), ikke til Tauri.
        .disable_drag_drop_handler()
        .initialization_script(skript())
        .on_navigation(move |u| navigering(&a_nav, u))
        .on_new_window(move |u, _| {
            nytt_vindu(&a_ny, u);
            NewWindowResponse::Deny
        })
        .on_download(move |w, ev| nedlasting(&a_ned, &w, ev));
    #[cfg(target_os = "macos")]
    let b = b.title_bar_style(tauri::TitleBarStyle::Transparent).hidden_title(true);
    // Musikk: lyden og køen skal gå videre når vinduet er skjult eller i bakgrunnen.
    let b = if program::SPILLER_LYD { b.background_throttling(tauri::utils::config::BackgroundThrottlingPolicy::Disabled) } else { b };
    b.build()
}

/// Lov i vinduet: programmets egne sider, serveren og det nettleseren trenger selv (blob:, data:, about:).
/// Alt annet med http(s), mailto: og tel: åpnes i systemet. Gjelder også rammer i siden, så andre nettsteder i en
/// ramme slippes inn (bare toppnivået sendes til nettleseren, via skriptet over og on_new_window).
fn navigering(app: &AppHandle, url: &Url) -> bool {
    match url.scheme() {
        "http" | "https" | "tauri" | "about" | "blob" | "data" | "asset" | "ipc" => true,
        "mailto" | "tel" | "sms" => {
            let _ = app.opener().open_url(url.as_str(), None::<&str>);
            false
        }
        _ => false,
    }
}

/// window.open og target="_blank": serverens egne sider i et nytt vindu her (samme innlogging), alt annet i nettleseren.
fn nytt_vindu(app: &AppHandle, url: Url) {
    let s = server(app);
    if !s.is_empty() && samme_opphav(&url, &s) {
        let label = format!("vindu-{}", TELLER.fetch_add(1, Ordering::Relaxed));
        let app2 = app.clone();
        let _ = app.run_on_main_thread(move || {
            if let Err(e) = lag_vindu(&app2, &label, WebviewUrl::External(url)) {
                log::warn!("Kunne ikke åpne vinduet: {e}");
            }
        });
    } else if matches!(url.scheme(), "http" | "https" | "mailto" | "tel") {
        let _ = app.opener().open_url(url.as_str(), None::<&str>);
    }
}

/// Ekte nedlastinger til Nedlastinger-mappa (sandkassen gir tilgang til den). Navnet blir ledig: «bilde (1).jpg».
fn nedlasting(app: &AppHandle, w: &tauri::Webview, ev: DownloadEvent<'_>) -> bool {
    match ev {
        DownloadEvent::Requested { url, destination } => {
            if let (Ok(mappe), Some(navn)) = (app.path().download_dir(), destination.file_name().map(|n| n.to_owned())) {
                let mut mal = mappe.join(&navn);
                let (stamme, ending) = {
                    let p = std::path::Path::new(&navn);
                    (
                        p.file_stem().map(|s| s.to_string_lossy().into_owned()).unwrap_or_default(),
                        p.extension().map(|e| format!(".{}", e.to_string_lossy())).unwrap_or_default(),
                    )
                };
                let mut n = 1;
                while mal.exists() {
                    mal = mappe.join(format!("{stamme} ({n}){ending}"));
                    n += 1;
                }
                *destination = mal;
            }
            app.state::<Tilstand>().nedlastinger.lock().unwrap().insert(url.to_string(), destination.clone());
            let _ = w.eval(format!("window.__skjoldMelding && window.__skjoldMelding({})", js_streng("Laster ned …")));
            true
        }
        DownloadEvent::Finished { url, success, .. } => {
            let sti = app.state::<Tilstand>().nedlastinger.lock().unwrap().remove(url.as_str());
            let navn = sti.as_ref().and_then(|p| p.file_name()).map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
            let tekst = if success {
                if navn.is_empty() { "Lastet ned til Nedlastinger.".to_string() } else { format!("Lastet ned «{navn}» til Nedlastinger.") }
            } else {
                "Nedlastingen ble ikke fullført.".to_string()
            };
            let _ = w.eval(format!("window.__skjoldMelding && window.__skjoldMelding({})", js_streng(&tekst)));
            true
        }
        _ => true,
    }
}

/// Vinduet som har fokus (eller hovedvinduet).
fn aktivt(app: &AppHandle) -> Option<WebviewWindow> {
    app.webview_windows().into_values().find(|w| w.is_focused().unwrap_or(false)).or_else(|| app.get_webview_window(HOVED))
}

fn vis_hoved(app: &AppHandle) {
    if let Some(w) = app.get_webview_window(HOVED) {
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.set_focus();
    } else if let Err(e) = lag_vindu(app, HOVED, WebviewUrl::App("index.html".into())) {
        log::warn!("Kunne ikke åpne vinduet: {e}");
    }
}

/// «Bytt server …»: oppsettet i hovedvinduet, med adressen som er i bruk.
fn bytt_server(app: &AppHandle) {
    vis_hoved(app);
    if let Some(w) = app.get_webview_window(HOVED) {
        let _ = w.navigate(lokal_side("?bytt=1"));
    }
}

// ---------- kommandoer fra oppsettsiden ----------

#[tauri::command]
fn tilstand(app: AppHandle) -> Value {
    json!({ "id": program::ID, "navn": program::NAVN, "eksempel": program::EKSEMPEL, "server": server(&app) })
}

/// Kobler til adressen: sjekker serveren, lagrer adressen og viser web-appen i vinduet.
#[tauri::command(async)]
fn koble_til(app: AppHandle, window: WebviewWindow, adresse: String) -> Result<(), String> {
    let base = finn_server(&adresse)?;
    let ny = Innstillinger { server: base.clone() };
    ny.lagre(&app)?;
    *app.state::<Tilstand>().innst.lock().unwrap() = ny;
    let url = Url::parse(&base).map_err(|e| format!("Ugyldig adresse: {e}"))?;
    window.navigate(url).map_err(|e| e.to_string())
}

/// «Avbryt» i «Bytt server»: tilbake til serveren som var i bruk.
#[tauri::command]
fn avbryt(app: AppHandle, window: WebviewWindow) -> Result<(), String> {
    let s = server(&app);
    let url = Url::parse(&s).map_err(|_| "Ingen server er valgt ennå.".to_string())?;
    window.navigate(url).map_err(|e| e.to_string())
}

// ---------- menyene ----------

fn punkt(app: &AppHandle, id: &str, tekst: &str, tast: Option<&str>) -> tauri::Result<MenuItem<tauri::Wry>> {
    MenuItem::with_id(app, id, tekst, true, tast)
}

/// Menylinja på norsk: programmenyen (Mac), Fil, Rediger, Vis, Avspilling (Musikk), Vindu og Hjelp.
fn lag_meny(app: &AppHandle) -> tauri::Result<Menu<tauri::Wry>> {
    let navn = program::NAVN;
    let om = AboutMetadata {
        name: Some(navn.into()),
        version: Some(app.package_info().version.to_string()),
        copyright: Some("Skjold Lab. Programvaren er MIT-lisensiert.".into()),
        comments: Some(program::OM.into()),
        ..Default::default()
    };
    let bytt = punkt(app, "bytt-server", "Bytt server …", Some("CmdOrCtrl+,"))?;

    let fil = Submenu::with_items(app, "Fil", true, &[
        &punkt(app, "nytt-vindu", "Nytt vindu", Some("CmdOrCtrl+N"))?,
        &PredefinedMenuItem::close_window(app, Some("Lukk vindu"))?,
        &PredefinedMenuItem::separator(app)?,
        &punkt(app, "nettleser", "Åpne i nettleseren", Some("CmdOrCtrl+Shift+B"))?,
        &punkt(app, "nedlastinger", "Vis nedlastinger", Some("CmdOrCtrl+Alt+L"))?,
    ])?;
    let rediger = Submenu::with_items(app, "Rediger", true, &[
        &PredefinedMenuItem::undo(app, Some("Angre"))?,
        &PredefinedMenuItem::redo(app, Some("Gjør om"))?,
        &PredefinedMenuItem::separator(app)?,
        &PredefinedMenuItem::cut(app, Some("Klipp ut"))?,
        &PredefinedMenuItem::copy(app, Some("Kopier"))?,
        &PredefinedMenuItem::paste(app, Some("Lim inn"))?,
        &PredefinedMenuItem::select_all(app, Some("Merk alt"))?,
    ])?;
    let vis = Submenu::with_items(app, "Vis", true, &[
        &punkt(app, "tilbake", "Tilbake", Some("CmdOrCtrl+["))?,
        &punkt(app, "fram", "Fram", Some("CmdOrCtrl+]"))?,
        &punkt(app, "last-inn", "Last inn på nytt", Some("CmdOrCtrl+R"))?,
        &PredefinedMenuItem::separator(app)?,
        &punkt(app, "zoom-inn", "Zoom inn", Some("CmdOrCtrl+="))?,
        &punkt(app, "zoom-ut", "Zoom ut", Some("CmdOrCtrl+-"))?,
        &punkt(app, "zoom-null", "Faktisk størrelse", Some("CmdOrCtrl+0"))?,
        &PredefinedMenuItem::separator(app)?,
        &PredefinedMenuItem::fullscreen(app, Some("Fullskjerm"))?,
    ])?;
    let vindu = Submenu::with_items(app, "Vindu", true, &[
        &PredefinedMenuItem::minimize(app, Some("Minimer"))?,
        &PredefinedMenuItem::maximize(app, Some("Zoom"))?,
        &PredefinedMenuItem::separator(app)?,
        &punkt(app, "hovedvindu", navn, Some("CmdOrCtrl+1"))?,
    ])?;
    let hjelp = Submenu::with_items(app, "Hjelp", true, &[&punkt(app, "hjelp", &format!("Om {navn} på nett"), None)?])?;

    let mut menyer: Vec<Submenu<tauri::Wry>> = vec![fil, rediger, vis];
    if program::SPILLER_LYD {
        menyer.push(Submenu::with_items(app, "Avspilling", true, &[
            &punkt(app, "media:spill-pause", "Spill / pause", Some("CmdOrCtrl+P"))?,
            &punkt(app, "media:nexttrack", "Neste", Some("CmdOrCtrl+Alt+Right"))?,
            &punkt(app, "media:previoustrack", "Forrige", Some("CmdOrCtrl+Alt+Left"))?,
        ])?);
    }
    menyer.push(vindu);
    menyer.push(hjelp);

    #[cfg(target_os = "macos")]
    {
        let programmeny = Submenu::with_items(app, navn, true, &[
            &PredefinedMenuItem::about(app, Some(&format!("Om {navn}")), Some(om))?,
            &PredefinedMenuItem::separator(app)?,
            &bytt,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::hide(app, Some(&format!("Skjul {navn}")))?,
            &PredefinedMenuItem::hide_others(app, Some("Skjul andre"))?,
            &PredefinedMenuItem::show_all(app, Some("Vis alle"))?,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::quit(app, Some(&format!("Avslutt {navn}")))?,
        ])?;
        menyer.insert(0, programmeny);
    }
    #[cfg(not(target_os = "macos"))]
    {
        menyer[0].append_items(&[&PredefinedMenuItem::separator(app)?, &bytt, &PredefinedMenuItem::quit(app, Some("Avslutt"))?])?;
        if let Some(h) = menyer.last() {
            h.append(&PredefinedMenuItem::about(app, Some(&format!("Om {navn}")), Some(om))?)?;
        }
    }
    let refs: Vec<&dyn tauri::menu::IsMenuItem<tauri::Wry>> = menyer.iter().map(|m| m as &dyn tauri::menu::IsMenuItem<tauri::Wry>).collect();
    Menu::with_items(app, &refs)
}

fn sett_zoom(app: &AppHandle, w: &WebviewWindow, endring: i32) {
    let tilstand = app.state::<Tilstand>();
    let mut z = tilstand.zoom.lock().unwrap();
    let na = *z.get(w.label()).unwrap_or(&1.0);
    let ny = match endring {
        0 => 1.0,
        e => (na + 0.1 * e as f64).clamp(0.5, 3.0),
    };
    z.insert(w.label().to_string(), ny);
    let _ = w.set_zoom(ny);
}

fn menyvalg(app: &AppHandle, id: &str) {
    if let Some(handling) = id.strip_prefix("media:") {
        // Til hovedvinduet, der lyden spiller (se program::MEDIA_SKRIPT).
        if let Some(w) = app.get_webview_window(HOVED) {
            let _ = w.eval(format!("window.__skjoldMedia && window.__skjoldMedia({})", js_streng(handling)));
        }
        return;
    }
    match id {
        "bytt-server" => bytt_server(app),
        "hovedvindu" => vis_hoved(app),
        "nytt-vindu" => {
            let s = server(app);
            match Url::parse(&s) {
                Ok(u) => nytt_vindu(app, u),
                Err(_) => vis_hoved(app),
            }
        }
        "nettleser" => {
            // Siden i vinduet hvis den er på serveren, ellers forsiden.
            let s = server(app);
            let her = aktivt(app).and_then(|w| w.url().ok()).filter(|u| samme_opphav(u, &s)).map(|u| u.to_string());
            if let Some(u) = her.or(if s.is_empty() { None } else { Some(s) }) {
                let _ = app.opener().open_url(u, None::<&str>);
            }
        }
        "nedlastinger" => {
            if let Ok(d) = app.path().download_dir() {
                let _ = app.opener().open_path(d.to_string_lossy(), None::<&str>);
            }
        }
        "hjelp" => {
            let _ = app.opener().open_url(program::HJELP, None::<&str>);
        }
        "tilbake" | "fram" | "last-inn" => {
            if let Some(w) = aktivt(app) {
                let js = match id {
                    "tilbake" => "history.back()",
                    "fram" => "history.forward()",
                    _ => "location.reload()",
                };
                let _ = w.eval(js);
            }
        }
        "zoom-inn" | "zoom-ut" | "zoom-null" => {
            if let Some(w) = aktivt(app) {
                sett_zoom(app, &w, match id { "zoom-inn" => 1, "zoom-ut" => -1, _ => 0 });
            }
        }
        _ => {}
    }
}

pub fn run() {
    use tauri_plugin_window_state::StateFlags;
    // Størrelse, plassering, maksimert og fullskjerm huskes. Ikke «synlig»: vinduet skjules når det lukkes (Mac).
    let flagg = StateFlags::SIZE | StateFlags::POSITION | StateFlags::MAXIMIZED | StateFlags::FULLSCREEN;
    let app = program::utvid(tauri::Builder::default())
        // En ny start viser vinduet som finnes.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| vis_hoved(app)))
        .plugin(tauri_plugin_window_state::Builder::default().with_state_flags(flagg).build())
        .plugin(tauri_plugin_opener::init())
        .manage(Tilstand::default())
        .menu(|app| lag_meny(app))
        .on_menu_event(|app, ev| menyvalg(app, ev.id().as_ref()))
        .setup(|app| {
            let h = app.handle().clone();
            *app.state::<Tilstand>().innst.lock().unwrap() = Innstillinger::last(&h);
            // Vinduet starter alltid på den lokale siden: den kobler til den lagrede serveren, eller viser oppsettet.
            lag_vindu(&h, HOVED, WebviewUrl::App("index.html".into()))?;
            Ok(())
        })
        .on_window_event(move |w, ev| {
            // Mac: lukker du hovedvinduet, skjules det (og musikken spiller videre). ⌘Q avslutter.
            #[cfg(target_os = "macos")]
            if let tauri::WindowEvent::CloseRequested { api, .. } = ev {
                if w.label() == HOVED {
                    use tauri_plugin_window_state::AppHandleExt;
                    let _ = w.app_handle().save_window_state(flagg);
                    api.prevent_close();
                    let _ = w.hide();
                }
            }
            #[cfg(not(target_os = "macos"))]
            let _ = (w, ev);
        })
        .invoke_handler(tauri::generate_handler![tilstand, koble_til, avbryt])
        .build(tauri::generate_context!())
        .expect("kunne ikke starte programmet");

    app.run(|app, ev| match ev {
        // Mac: klikk på ikonet i Dock uten synlige vinduer viser hovedvinduet.
        #[cfg(target_os = "macos")]
        tauri::RunEvent::Reopen { has_visible_windows, .. } => {
            if !has_visible_windows {
                vis_hoved(app);
            }
        }
        tauri::RunEvent::WindowEvent { label, event: tauri::WindowEvent::Destroyed, .. } => {
            app.state::<Tilstand>().zoom.lock().unwrap().remove(&label);
        }
        _ => {}
    });
}

#[cfg(test)]
mod tester {
    use super::*;

    #[test]
    fn adressene_vi_prover() {
        assert_eq!(kandidater("  "), Vec::<String>::new());
        assert_eq!(kandidater("server.eksempel.no/"), vec!["https://server.eksempel.no", "http://server.eksempel.no"]);
        assert_eq!(kandidater("http://192.168.1.20:4747/"), vec!["http://192.168.1.20:4747"]);
        assert_eq!(kandidater("https://server.eksempel.no/sti"), vec!["https://server.eksempel.no/sti"]);
    }

    #[test]
    fn samme_opphav_som_serveren() {
        let s = "https://server.eksempel.no";
        assert!(samme_opphav(&Url::parse("https://server.eksempel.no/album/1").unwrap(), s));
        assert!(!samme_opphav(&Url::parse("http://server.eksempel.no/").unwrap(), s));
        assert!(!samme_opphav(&Url::parse("https://annen.eksempel.no/").unwrap(), s));
    }

    #[test]
    fn den_lokale_siden() {
        assert!(lokal_side("?bytt=1").as_str().ends_with("index.html?bytt=1"));
    }
}

//! Skjold Drive for Mac og Windows: menylinje/systemstatusfelt, innstillingsvindu, innlogging og synk-motoren.

mod innstillinger;
mod nokkelring;
mod oppdatering;
#[cfg(windows)]
mod utforsker;

use std::path::PathBuf;
use std::sync::{Arc, Mutex};

use base64::Engine;
use serde::Serialize;
use serde_json::{json, Value};
use skjold_drive_synk::api::{normaliser_adresse, Api};
use skjold_drive_synk::motor::{self, Hendelser, Kjorer, Motor, Oppsett, Status};
use skjold_drive_synk::pkce::{self, Pkce, Tilbake};
use skjold_drive_synk::strupe::Strupe;
use skjold_drive_synk::tilstand::Tilstand;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::TrayIconBuilder;
use tauri::{AppHandle, Emitter, Manager, State, WindowEvent};
use tauri_plugin_autostart::ManagerExt as _;
use tauri_plugin_deep_link::DeepLinkExt;
use tauri_plugin_notification::NotificationExt;
use tauri_plugin_opener::OpenerExt;

use innstillinger::Innstillinger;

const VINDU: &str = "innstillinger";

struct Meny {
    status: MenuItem<tauri::Wry>,
    pause: MenuItem<tauri::Wry>,
}

#[derive(Default)]
struct Tilstander {
    innst: Mutex<Innstillinger>,
    kjorer: Mutex<Option<Kjorer>>,
    status: Mutex<Option<Status>>,
    pkce: Mutex<Option<(Pkce, String)>>,
    meny: Mutex<Option<Meny>>,
    opp: Mutex<Option<Arc<Strupe>>>,
    ned: Mutex<Option<Arc<Strupe>>>,
}

type Felles<'a> = State<'a, Tilstander>;

fn enhetsnavn() -> String {
    let n = gethostname::gethostname().to_string_lossy().into_owned();
    let n = n.trim_end_matches(".local").to_string();
    if n.is_empty() { "Datamaskin".into() } else { n }
}

fn standard_mappe(app: &AppHandle) -> PathBuf {
    app.path().home_dir().unwrap_or_else(|_| PathBuf::from(".")).join("Skjold Drive")
}

fn tilstandsfil(app: &AppHandle) -> PathBuf {
    app.path().app_data_dir().unwrap_or_else(|_| PathBuf::from(".")).join("tilstand.db")
}

fn strupe(slot: &Mutex<Option<Arc<Strupe>>>, kbps: u64) -> Arc<Strupe> {
    let mut s = slot.lock().unwrap();
    let s = s.get_or_insert_with(|| Strupe::ny(0));
    s.sett(kbps * 1024);
    s.clone()
}

// ---------- motoren ----------

struct AppHendelser(AppHandle);

impl Hendelser for AppHendelser {
    fn status(&self, s: &Status) {
        let app = &self.0;
        let t = app.state::<Tilstander>();
        *t.status.lock().unwrap() = Some(s.clone());
        if let Some(m) = t.meny.lock().unwrap().as_ref() {
            let _ = m.status.set_text(s.tekst());
        }
        if let Some(tray) = app.tray_by_id("hoved") {
            let _ = tray.set_tooltip(Some(format!("Skjold Drive – {}", s.tekst())));
        }
        let _ = app.emit("status", json!({ "status": s, "tekst": s.tekst() }));
    }

    fn konflikt(&self, sti: &str, kopi: &str) {
        let navn = kopi.rsplit('/').next().unwrap_or(kopi);
        let _ = self
            .0
            .notification()
            .builder()
            .title("Konflikt i Skjold Drive")
            .body(format!("{sti} ble endret både her og på serveren. Din versjon er lagret som «{navn}»."))
            .show();
    }
}

fn api_for(app: &AppHandle, i: &Innstillinger) -> Option<Api> {
    let token = nokkelring::hent(&i.server, &i.bruker)?;
    let mut api = Api::ny(&i.server, &token);
    let t = app.state::<Tilstander>();
    api.opp = strupe(&t.opp, i.opp_kbps);
    api.ned = strupe(&t.ned, i.ned_kbps);
    Some(api)
}

fn stopp_motor(app: &AppHandle) {
    let k = app.state::<Tilstander>().kjorer.lock().unwrap().take();
    if let Some(k) = k {
        k.stopp();
    }
}

/// Starter (eller starter på nytt) synken med innstillingene slik de er nå.
fn start_motor(app: &AppHandle) -> Result<(), String> {
    stopp_motor(app);
    let i = app.state::<Tilstander>().innst.lock().unwrap().clone();
    if i.server.is_empty() {
        return Ok(());
    }
    let api = api_for(app, &i).ok_or("Ikke logget inn")?;
    let db = Tilstand::apne(&tilstandsfil(app)).map_err(|e| format!("Kan ikke åpne den lokale databasen: {e}"))?;
    let rot = if i.mappe.is_empty() { standard_mappe(app) } else { PathBuf::from(&i.mappe) };
    #[cfg(windows)]
    if let Err(e) = utforsker::registrer(Some(&rot)) {
        log::warn!("Kunne ikke registrere Filutforsker-menyene: {e}");
    }
    let oppsett = Oppsett { rot, enhet: i.enhet.clone(), utelatt: i.utelatt.clone() };
    let m = Motor::ny(api, db, oppsett, Arc::new(AppHendelser(app.clone())));
    #[cfg(windows)]
    let m = m.med_skyfiler(i.bruker.clone());
    let k = motor::start(m, i.pause);
    *app.state::<Tilstander>().kjorer.lock().unwrap() = Some(k);
    oppdater_pause_meny(app, i.pause);
    Ok(())
}

fn oppdater_pause_meny(app: &AppHandle, pause: bool) {
    if let Some(m) = app.state::<Tilstander>().meny.lock().unwrap().as_ref() {
        let _ = m.pause.set_text(if pause { "Fortsett synken" } else { "Sett synken på pause" });
    }
}

fn lagre(app: &AppHandle, endre: impl FnOnce(&mut Innstillinger)) -> Result<Innstillinger, String> {
    let t = app.state::<Tilstander>();
    let mut i = t.innst.lock().unwrap();
    endre(&mut i);
    i.lagre(app).map_err(|e| format!("Kunne ikke lagre innstillingene: {e}"))?;
    Ok(i.clone())
}

fn vis_vindu(app: &AppHandle) {
    if let Some(w) = app.get_webview_window(VINDU) {
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.set_focus();
    }
}

// ---------- kommandoer fra innstillingsvinduet ----------

#[derive(Serialize)]
struct Visning {
    innlogget: bool,
    server: String,
    bruker: String,
    mappe: String,
    utelatt: Vec<String>,
    pause: bool,
    enhet: String,
    opp_kbps: u64,
    ned_kbps: u64,
    autostart: bool,
    status: Option<Status>,
    status_tekst: String,
}

#[tauri::command]
fn hent_tilstand(app: AppHandle, t: Felles) -> Visning {
    let i = t.innst.lock().unwrap().clone();
    let status = t.status.lock().unwrap().clone();
    let innlogget = !i.server.is_empty() && nokkelring::hent(&i.server, &i.bruker).is_some();
    Visning {
        innlogget,
        mappe: if i.mappe.is_empty() { standard_mappe(&app).to_string_lossy().into_owned() } else { i.mappe.clone() },
        server: i.server,
        bruker: i.bruker,
        utelatt: i.utelatt,
        pause: i.pause,
        enhet: i.enhet,
        opp_kbps: i.opp_kbps,
        ned_kbps: i.ned_kbps,
        autostart: app.autolaunch().is_enabled().unwrap_or(false),
        status_tekst: status.as_ref().map(|s| s.tekst()).unwrap_or_default(),
        status,
    }
}

/// Sjekker at adressen svarer som en Skjold Drive-server.
#[tauri::command(async)]
fn sjekk_server(server: String) -> Result<Value, String> {
    let api = Api::ny(&server, "");
    let info = api.system_info().map_err(|e| e.to_string())?;
    let skjold = api.skjold_oppsett().map(|c| c.enabled).unwrap_or(false)
        || info.pointer("/skjold/login").and_then(|v| v.as_bool()).unwrap_or(false);
    Ok(json!({ "server": api.base, "info": info, "skjold": skjold }))
}

fn etter_innlogging(app: &AppHandle, server: &str, svar: &Value, token: &str) -> Result<(), String> {
    let u = svar.get("user").cloned().unwrap_or(Value::Null);
    let bruker = u.get("username").or_else(|| u.get("email")).and_then(|v| v.as_str()).unwrap_or("").to_string();
    nokkelring::lagre(server, &bruker, token)?;
    let forrige = app.state::<Tilstander>().innst.lock().unwrap().clone();
    // Ny server eller ny bruker: start synken fra bunnen av.
    if forrige.server != server || forrige.bruker != bruker {
        if let Ok(db) = Tilstand::apne(&tilstandsfil(app)) {
            let _ = db.tom();
        }
    }
    lagre(app, |i| {
        i.server = server.to_string();
        i.bruker = bruker;
    })?;
    start_motor(app)?;
    let _ = app.emit("innlogget", ());
    Ok(())
}

#[tauri::command(async)]
fn logg_inn(app: AppHandle, server: String, bruker: String, passord: String, kode: Option<String>) -> Result<(), String> {
    let server = normaliser_adresse(&server);
    let api = Api::ny(&server, "");
    let enhet = app.state::<Tilstander>().innst.lock().unwrap().enhet.clone();
    let svar = api.logg_inn(&bruker, &passord, &format!("Skjold Drive på {enhet}"), kode.as_deref()).map_err(|e| match e {
        skjold_drive_synk::api::ApiFeil::Uautorisert => "Feil brukernavn eller passord.".to_string(),
        // Vinduet ser etter «tofaktor:» og viser feltet for koden.
        skjold_drive_synk::api::ApiFeil::Tofaktor(m) => format!("tofaktor:{m}"),
        e => e.to_string(),
    })?;
    let token = svar["token"].as_str().unwrap_or_default().to_string();
    etter_innlogging(&app, &server, &svar, &token)
}

/// «Logg inn med Skjold»: åpner nettleseren. Svaret kommer tilbake til `skjolddrive-desktop://auth`.
#[tauri::command(async)]
fn logg_inn_skjold(app: AppHandle, server: String, metode: Option<String>) -> Result<(), String> {
    let server = normaliser_adresse(&server);
    let api = Api::ny(&server, "");
    let cfg = api.skjold_oppsett().map_err(|e| e.to_string())?;
    if !cfg.enabled || cfg.authorization_endpoint.is_empty() || cfg.client_id.is_empty() {
        return Err("«Logg inn med Skjold» er ikke slått på på serveren. Koble serveren til Skjold Cloud først.".into());
    }
    // Serveren sier hvilke app-adresser den har registrert hos Skjold Cloud.
    if !cfg.app_redirect_uris.is_empty() && !cfg.app_redirect_uris.iter().any(|u| u == pkce::REDIRECT_URI) {
        return Err("Serveren har ikke registrert Skjold Drive for Mac og Windows hos Skjold. Oppdater serveren og koble den til Skjold Cloud på nytt.".into());
    }
    let p = Pkce::ny();
    let adresse = pkce::innloggingsadresse(&cfg.authorization_endpoint, &cfg.client_id, &cfg.scope, &p);
    let adresse = match metode.as_deref() {
        Some(m @ ("passkey" | "qr" | "passord" | "reset" | "meny")) => format!("{adresse}&login_hint={m}"),
        _ => adresse,
    };
    *app.state::<Tilstander>().pkce.lock().unwrap() = Some((p, server));
    app.opener().open_url(adresse, None::<&str>).map_err(|e| e.to_string())
}

fn ta_imot_lenke(app: &AppHandle, adresse: &str) {
    let ventende = app.state::<Tilstander>().pkce.lock().unwrap().clone();
    let Some((p, server)) = ventende else { return };
    let Some(svar) = pkce::les_tilbake(adresse, &p.state) else { return };
    *app.state::<Tilstander>().pkce.lock().unwrap() = None;
    vis_vindu(app);
    let app = app.clone();
    std::thread::spawn(move || {
        let resultat = match svar {
            Tilbake::Feil(f) => Err(f),
            Tilbake::Kode(kode) => {
                let api = Api::ny(&server, "");
                let enhet = app.state::<Tilstander>().innst.lock().unwrap().enhet.clone();
                api.skjold_app(&kode, &p.verifier, pkce::REDIRECT_URI, &format!("Skjold Drive på {enhet}"))
                    .map_err(|e| e.to_string())
                    .and_then(|v| {
                        let token = v["token"].as_str().unwrap_or_default().to_string();
                        etter_innlogging(&app, &server, &v, &token)
                    })
            }
        };
        if let Err(f) = resultat {
            let _ = app.emit("innlogging_feil", f);
        }
    });
}

#[tauri::command(async)]
fn logg_ut(app: AppHandle) -> Result<(), String> {
    stopp_motor(&app);
    let i = app.state::<Tilstander>().innst.lock().unwrap().clone();
    if let Some(api) = api_for(&app, &i) {
        let _ = api.logg_ut();
    }
    #[cfg(windows)]
    let _ = utforsker::registrer(None);
    nokkelring::slett(&i.server, &i.bruker);
    if let Ok(db) = Tilstand::apne(&tilstandsfil(&app)) {
        let _ = db.tom();
    }
    *app.state::<Tilstander>().status.lock().unwrap() = None;
    lagre(&app, |i| i.bruker.clear())?;
    Ok(())
}

/// Kontoen: `/api/me` med profilbildet som data-adresse (bildet kan kreve innlogging).
#[tauri::command(async)]
fn konto(app: AppHandle) -> Result<Value, String> {
    let i = app.state::<Tilstander>().innst.lock().unwrap().clone();
    let api = api_for(&app, &i).ok_or("Ikke logget inn")?;
    let mut meg = api.meg().map_err(|e| e.to_string())?;
    if meg.get("used_bytes").is_none() {
        if let Ok(b) = api.bruk() {
            meg["used_bytes"] = b["used_bytes"].clone();
            meg["quota_bytes"] = b["quota_bytes"].clone();
        }
    }
    if let Some(url) = meg.get("avatar_url").and_then(|v| v.as_str()).filter(|s| !s.is_empty()).map(String::from) {
        if let Ok((bytes, typ)) = api.hent_bytes(&url) {
            let typ = if typ.starts_with("image/") { typ } else { "image/png".into() };
            meg["avatar_data"] = json!(format!("data:{typ};base64,{}", base64::engine::general_purpose::STANDARD.encode(bytes)));
        }
    }
    Ok(meg)
}

/// Mappene øverst på serveren, til selektiv synk.
#[tauri::command(async)]
fn mapper(app: AppHandle, sti: Option<String>) -> Result<Vec<Value>, String> {
    let i = app.state::<Tilstander>().innst.lock().unwrap().clone();
    let api = api_for(&app, &i).ok_or("Ikke logget inn")?;
    let liste = api.liste(sti.as_deref().unwrap_or("/")).map_err(|e| e.to_string())?;
    Ok(liste.into_iter().filter(|e| e.er_mappe()).map(|e| json!({ "path": e.path, "name": e.name, "size": e.size })).collect())
}

#[tauri::command(async)]
fn sett_utvalg(app: AppHandle, utelatt: Vec<String>) -> Result<(), String> {
    lagre(&app, |i| i.utelatt = utelatt)?;
    stopp_motor(&app);
    // Full synk, så mapper som er valgt inn igjen hentes.
    if let Ok(db) = Tilstand::apne(&tilstandsfil(&app)) {
        let _ = db.sett_cursor(0);
    }
    start_motor(&app)
}

#[tauri::command(async)]
fn sett_mappe(app: AppHandle, mappe: String) -> Result<(), String> {
    let ny = PathBuf::from(&mappe);
    if !ny.is_dir() {
        return Err("Velg en eksisterende mappe på en tilkoblet disk.".into());
    }
    stopp_motor(&app);
    // Grunnlaget gjelder den gamle mappen.
    if let Ok(db) = Tilstand::apne(&tilstandsfil(&app)) {
        let _ = db.tom();
    }
    lagre(&app, |i| i.mappe = mappe)?;
    start_motor(&app)
}

fn bytt_pause(app: &AppHandle, pause: bool) -> Result<(), String> {
    lagre(app, |i| i.pause = pause)?;
    if let Some(k) = app.state::<Tilstander>().kjorer.lock().unwrap().as_ref() {
        k.pause(pause);
    }
    oppdater_pause_meny(app, pause);
    Ok(())
}

#[tauri::command]
fn sett_pause(app: AppHandle, pause: bool) -> Result<(), String> {
    bytt_pause(&app, pause)
}

#[tauri::command]
fn sett_bandbredde(app: AppHandle, t: Felles, opp_kbps: u64, ned_kbps: u64) -> Result<(), String> {
    strupe(&t.opp, opp_kbps);
    strupe(&t.ned, ned_kbps);
    lagre(&app, |i| {
        i.opp_kbps = opp_kbps;
        i.ned_kbps = ned_kbps;
    })?;
    Ok(())
}

#[tauri::command]
fn sett_autostart(app: AppHandle, pa: bool) -> Result<(), String> {
    let a = app.autolaunch();
    if pa { a.enable() } else { a.disable() }.map_err(|e| e.to_string())
}

#[tauri::command]
fn synk_na(t: Felles) {
    if let Some(k) = t.kjorer.lock().unwrap().as_ref() {
        k.synk_na();
    }
}

fn apne_mappe_inner(app: &AppHandle) -> Result<(), String> {
    let i = app.state::<Tilstander>().innst.lock().unwrap().clone();
    let p = if i.mappe.is_empty() { standard_mappe(app) } else { PathBuf::from(i.mappe) };
    if !p.is_dir() {
        return Err("Finner ikke synkmappen. Koble til disken og velg «Synk nå».".into());
    }
    app.opener().open_path(p.to_string_lossy(), None::<&str>)
        .map_err(|e| format!("Kunne ikke åpne synkmappen: {e}"))
}

#[tauri::command]
fn apne_mappe(app: AppHandle) -> Result<(), String> {
    apne_mappe_inner(&app)
}

#[tauri::command]
fn apne_nett(app: AppHandle) {
    let s = app.state::<Tilstander>().innst.lock().unwrap().server.clone();
    if !s.is_empty() {
        let _ = app.opener().open_url(s, None::<&str>);
    }
}

// ---------- menylinjen / systemstatusfeltet ----------

fn lag_meny(app: &AppHandle) -> tauri::Result<()> {
    let status = MenuItem::with_id(app, "status", "Starter …", false, None::<&str>)?;
    let apne = MenuItem::with_id(app, "apne_mappe", "Åpne Skjold Drive-mappen", true, None::<&str>)?;
    let nett = MenuItem::with_id(app, "apne_nett", "Åpne Drive på nett", true, None::<&str>)?;
    let synk = MenuItem::with_id(app, "synk_na", "Synk nå", true, None::<&str>)?;
    let pause = MenuItem::with_id(app, "pause", "Sett synken på pause", true, None::<&str>)?;
    let innst = MenuItem::with_id(app, "innstillinger", "Innstillinger …", true, None::<&str>)?;
    let avslutt = MenuItem::with_id(app, "avslutt", "Avslutt Skjold Drive", true, None::<&str>)?;
    let skille1 = PredefinedMenuItem::separator(app)?;
    let skille2 = PredefinedMenuItem::separator(app)?;
    let meny = Menu::with_items(app, &[&status, &skille1, &apne, &nett, &synk, &pause, &skille2, &innst, &avslutt])?;

    let mut b = TrayIconBuilder::with_id("hoved").menu(&meny).tooltip("Skjold Drive").show_menu_on_left_click(true);
    // Mac: det flate motivet som malbilde (macOS farger det selv i lys og mørk menylinje). Ellers programikonet.
    #[cfg(target_os = "macos")]
    {
        b = b.icon(tauri::image::Image::from_bytes(include_bytes!("../icons/meny-mal.png"))?).icon_as_template(true);
    }
    #[cfg(not(target_os = "macos"))]
    if let Some(ikon) = app.default_window_icon() {
        b = b.icon(ikon.clone());
    }
    b.on_menu_event(|app, ev| match ev.id().as_ref() {
        "apne_mappe" => {
            if let Err(feil) = apne_mappe_inner(app) {
                vis_vindu(app);
                let _ = app.notification().builder().title("Skjold Drive").body(feil).show();
            }
        }
        "apne_nett" => apne_nett(app.clone()),
        "synk_na" => {
            if let Some(k) = app.state::<Tilstander>().kjorer.lock().unwrap().as_ref() {
                k.synk_na();
            }
        }
        "pause" => {
            let p = !app.state::<Tilstander>().innst.lock().unwrap().pause;
            let _ = bytt_pause(app, p);
        }
        "innstillinger" => vis_vindu(app),
        "avslutt" => {
            stopp_motor(app);
            app.exit(0);
        }
        _ => {}
    })
    .build(app)?;

    *app.state::<Tilstander>().meny.lock().unwrap() = Some(Meny { status, pause });
    Ok(())
}

pub fn run() {
    tauri::Builder::default()
        // Må komme først: en ny start (eller en skjolddrive-desktop://-lenke på Windows) går til den som kjører.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            #[cfg(windows)]
            if utforsker::behandle(app, &_args) { return; }
            vis_vindu(app)
        }))
        .plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_autostart::init(tauri_plugin_autostart::MacosLauncher::LaunchAgent, Some(vec!["--skjult"])))
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .manage(Tilstander::default())
        .setup(|app| {
            let h = app.handle().clone();
            #[cfg(windows)]
            app.handle().plugin(tauri_plugin_updater::Builder::new().build())?;
            // Bare i menylinjen på Mac, ikke i Dock.
            #[cfg(target_os = "macos")]
            app.set_activation_policy(tauri::ActivationPolicy::Accessory);

            let mut i = Innstillinger::last(&h);
            if i.enhet.is_empty() {
                i.enhet = enhetsnavn();
            }
            let forste_gang = !i.autostart_satt;
            if forste_gang {
                // Starter ved innlogging som standard; kan slås av i innstillingene.
                let _ = h.autolaunch().enable();
                i.autostart_satt = true;
            }
            let _ = i.lagre(&h);
            let innlogget = !i.server.is_empty() && nokkelring::hent(&i.server, &i.bruker).is_some();
            *app.state::<Tilstander>().innst.lock().unwrap() = i;
            strupe(&app.state::<Tilstander>().opp, 0);
            strupe(&app.state::<Tilstander>().ned, 0);

            lag_meny(&h)?;

            #[cfg(any(windows, target_os = "linux"))]
            {
                let _ = app.deep_link().register_all();
            }
            let h2 = h.clone();
            app.deep_link().on_open_url(move |ev| {
                for u in ev.urls() {
                    ta_imot_lenke(&h2, u.as_str());
                }
            });

            if innlogget {
                if let Err(e) = start_motor(&h) {
                    log::warn!("{e}");
                }
            } else {
                AppHendelser(h.clone()).status(&Status::Utlogget);
                vis_vindu(&h);
            }
            #[cfg(windows)]
            if utforsker::behandle(&h, &std::env::args().collect::<Vec<_>>()) { return Ok(()); }
            let skjult = std::env::args().any(|a| a == "--skjult");
            if innlogget && !skjult && forste_gang {
                vis_vindu(&h);
            }
            Ok(())
        })
        .on_window_event(|w, ev| {
            // Lukk = skjul; programmet lever videre i menylinjen.
            if let WindowEvent::CloseRequested { api, .. } = ev {
                api.prevent_close();
                let _ = w.hide();
            }
        })
        .invoke_handler(tauri::generate_handler![
            oppdatering::oppdater,
            hent_tilstand,
            sjekk_server,
            logg_inn,
            logg_inn_skjold,
            logg_ut,
            konto,
            mapper,
            sett_utvalg,
            sett_mappe,
            sett_pause,
            sett_bandbredde,
            sett_autostart,
            synk_na,
            apne_mappe,
            apne_nett
        ])
        .build(tauri::generate_context!())
        .expect("kunne ikke starte Skjold Drive")
        .run(|_app, ev| {
            // Ikke avslutt når innstillingsvinduet lukkes.
            if let tauri::RunEvent::ExitRequested { api, code, .. } = ev {
                if code.is_none() {
                    api.prevent_exit();
                }
            }
        });
}

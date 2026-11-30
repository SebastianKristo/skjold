//! Skjold Dokument, Regneark, Presentasjon og Kontor for Mac og Windows: startvinduet, ett vindu per dokument,
//! menyene og hurtigtastene, filtilknytningene (dobbeltklikk på .docx, .xlsx, .pptx …) og «Logg inn med Skjold».
//! Alle fire er den samme koden; hvilket program det er, følger av `identifier` (se variant.rs).
//!
//! Et dokumentvindu viser Drive sin Kontor-side (`/kontor/<id>?start=…`) med en engangslenke fra Drive. Vinduet er en
//! vanlig nettside uten tilgang til programmets kommandoer; tokenet blir i nøkkelringen og i denne prosessen.

mod drive;
mod nokkelring;
mod variant;

use std::path::PathBuf;
use std::sync::Mutex;

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use tauri::menu::{AboutMetadata, Menu, MenuItem, PredefinedMenuItem, Submenu};
use tauri::{AppHandle, Emitter, Manager, State, WebviewUrl, WebviewWindowBuilder};
use tauri_plugin_deep_link::DeepLinkExt;
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_opener::OpenerExt;

use drive::{Drive, Pkce, Tilbake, STANDARD_MAPPE};
use variant::Variant;

const START: &str = "start";

/// Hvilket program dette er (Skjold Dokument, Regneark, Presentasjon eller Kontor), ut fra `identifier`.
fn program(app: &AppHandle) -> &'static Variant {
    variant::for_identifier(&app.config().identifier)
}

/// Tjenesten i nøkkelringen: programmets identifier, så hvert program har sin egen innlogging.
fn tjeneste(app: &AppHandle) -> &'static str {
    program(app).identifier
}

// ---------- innstillingene (server og bruker; tokenet ligger i nøkkelringen) ----------

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
struct Innstillinger {
    server: String,
    bruker: String,
    navn: String,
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
        std::fs::write(&f, serde_json::to_vec_pretty(self).unwrap_or_default()).map_err(|e| format!("Kunne ikke lagre innstillingene: {e}"))
    }
}

#[derive(Default)]
struct Tilstand {
    innst: Mutex<Innstillinger>,
    pkce: Mutex<Option<(Pkce, String)>>,
    /// Filer fra Finder/Utforsker som kom før innloggingen.
    ventende: Mutex<Vec<PathBuf>>,
}

fn enhet(app: &AppHandle) -> String {
    let n = gethostname::gethostname().to_string_lossy().trim_end_matches(".local").to_string();
    format!("{} på {}", program(app).navn, if n.is_empty() { "datamaskinen" } else { &n })
}

fn drive_for(app: &AppHandle) -> Result<Drive, String> {
    let i = app.state::<Tilstand>().innst.lock().unwrap().clone();
    let token = nokkelring::hent(tjeneste(app), &i.server, &i.bruker).ok_or("Du er ikke logget inn.")?;
    Ok(Drive::ny(&i.server, &token))
}

fn innlogget(app: &AppHandle) -> bool {
    let i = app.state::<Tilstand>().innst.lock().unwrap().clone();
    !i.server.is_empty() && nokkelring::hent(tjeneste(app), &i.server, &i.bruker).is_some()
}

fn melding(app: &AppHandle, tekst: impl Into<String>) {
    let tekst = tekst.into();
    log::warn!("{tekst}");
    let _ = app.emit("melding", tekst);
}

// ---------- vinduene ----------

/// Startvinduet (Hjem, Ny fra mal, Nylig, Delt, Åpne). Finnes det, vises det og bytter til riktig program.
/// I Skjold Dokument, Regneark og Presentasjon er det bare ett program, og bare malene og filene til det.
fn vis_start(app: &AppHandle, slag: Option<&str>) {
    let p = program(app);
    let slag = slag.filter(|s| p.har_slag(s)).unwrap_or(p.hovedslag());
    let side = format!("index.html?app={}&slag={slag}", p.id);
    if let Some(w) = app.get_webview_window(START) {
        let _ = w.eval(&format!("if (!location.search.includes('slag={slag}')) location.replace('{side}')"));
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.set_focus();
        return;
    }
    let b = WebviewWindowBuilder::new(app, START, WebviewUrl::App(side.into()))
        .title(p.navn)
        .inner_size(1180.0, 780.0)
        .min_inner_size(760.0, 540.0)
        .center();
    #[cfg(target_os = "macos")]
    let b = b.title_bar_style(tauri::TitleBarStyle::Overlay).hidden_title(true);
    if let Err(e) = b.build() {
        log::warn!("Kunne ikke åpne startvinduet: {e}");
    }
}

/// Vindu-etiketten for et dokument (bare bokstaver, tall, - og _ er lov i etiketter).
fn etikett(id: &str) -> String {
    format!("dok-{}", id.chars().map(|c| if c.is_ascii_alphanumeric() || c == '-' { c } else { '_' }).collect::<String>())
}

/// Ett vindu per dokument. Er dokumentet åpent fra før, kommer vinduet fram.
fn apne_dokument(app: &AppHandle, id: &str, navn: &str) -> Result<(), String> {
    let label = etikett(id);
    if let Some(w) = app.get_webview_window(&label) {
        let _ = w.unminimize();
        let _ = w.set_focus();
        return Ok(());
    }
    let url = drive_for(app)?.lenke(id)?;
    let url: tauri::Url = url.parse().map_err(|e| format!("Ugyldig lenke fra Drive: {e}"))?;
    let app2 = app.clone();
    let tittel = format!("{navn} – {}", program(app).navn);
    // Vinduer må lages utenfor hovedtråden når vi kommer fra en kommando; run_on_main_thread gjør det trygt overalt.
    app.run_on_main_thread(move || {
        let r = WebviewWindowBuilder::new(&app2, &label, WebviewUrl::External(url))
            .title(&tittel)
            .inner_size(1320.0, 880.0)
            .min_inner_size(720.0, 520.0)
            .build();
        if let Err(e) = r {
            melding(&app2, format!("Kunne ikke åpne vinduet: {e}"));
        } else if let Some(s) = app2.get_webview_window(START) {
            let _ = s.hide();
        }
    })
    .map_err(|e| e.to_string())
}

/// Last opp filer fra maskinen til «Skjold Kontor» i Drive og åpne dem (dobbeltklikk, «Åpne», dra til Dock).
/// Bare filtypene programmet har (Skjold Regneark åpner ikke en .docx).
fn apne_filer(app: &AppHandle, filer: Vec<PathBuf>) {
    let p = program(app);
    let (filer, andre): (Vec<PathBuf>, Vec<PathBuf>) = filer.into_iter().partition(|f| f.file_name().and_then(|n| n.to_str()).map(|n| p.er_min_fil(n)).unwrap_or(false));
    if let Some(f) = andre.first() {
        let navn = f.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
        melding(app, format!("{} åpner ikke «{navn}».", p.navn));
    }
    if filer.is_empty() {
        return;
    }
    if !innlogget(app) {
        app.state::<Tilstand>().ventende.lock().unwrap().extend(filer);
        vis_start(app, None);
        melding(app, "Logg inn, så åpnes filen.");
        return;
    }
    let app = app.clone();
    std::thread::spawn(move || {
        for f in filer {
            let navn = f.file_name().and_then(|n| n.to_str()).unwrap_or("").to_string();
            let r = drive_for(&app).and_then(|d| d.last_opp(&f, STANDARD_MAPPE)).and_then(|e| {
                let id = e.get("id").and_then(|v| v.as_str()).ok_or("Serveren svarte uten id.")?.to_string();
                let navn = e.get("name").and_then(|v| v.as_str()).unwrap_or(&navn).to_string();
                apne_dokument(&app, &id, &navn)
            });
            if let Err(e) = r {
                vis_start(&app, None);
                melding(&app, format!("«{navn}»: {e}"));
            }
        }
    });
}

/// Filer i argumentene (Windows og Linux: dobbeltklikk starter programmet med filen som argument).
fn filer_i_argumenter(args: &[String]) -> Vec<PathBuf> {
    args.iter().skip(1).filter(|a| !a.starts_with('-') && !a.contains("://")).map(PathBuf::from).filter(|p| p.is_file()).collect()
}

// ---------- kommandoer fra startvinduet ----------

#[tauri::command]
fn tilstand(app: AppHandle, t: State<Tilstand>) -> Value {
    let i = t.innst.lock().unwrap().clone();
    let p = program(&app);
    json!({ "innlogget": innlogget(&app), "server": i.server, "navn": if i.navn.is_empty() { i.bruker.clone() } else { i.navn.clone() }, "bilde": Value::Null, "app": p.id, "programnavn": p.navn })
}

fn etter_innlogging(app: &AppHandle, server: &str, svar: &Value) -> Result<(), String> {
    let token = svar.get("token").and_then(|t| t.as_str()).ok_or("Serveren sendte ikke noe token.")?;
    let u = svar.get("user").cloned().unwrap_or(Value::Null);
    let bruker = u.get("username").or_else(|| u.get("email")).and_then(|v| v.as_str()).unwrap_or("").to_string();
    let navn = u.get("name").and_then(|v| v.as_str()).unwrap_or(&bruker).to_string();
    nokkelring::lagre(tjeneste(app), server, &bruker, token)?;
    let ny = Innstillinger { server: server.to_string(), bruker, navn };
    ny.lagre(app)?;
    *app.state::<Tilstand>().innst.lock().unwrap() = ny;
    let _ = app.emit("innlogget", ());
    let ventende: Vec<PathBuf> = std::mem::take(&mut *app.state::<Tilstand>().ventende.lock().unwrap());
    apne_filer(app, ventende);
    Ok(())
}

/// Sjekker at adressen er Skjold Drive (og ikke en annen Skjold-tjeneste).
fn sjekk_drive(app: &AppHandle, server: &str) -> Result<Drive, String> {
    let d = Drive::ny(server, "");
    if d.base.is_empty() {
        return Err("Skriv adressen til Skjold Drive.".into());
    }
    let info = d.hent("/api/system/info")?;
    let navn = info.get("name").and_then(|n| n.as_str()).unwrap_or("");
    if !navn.is_empty() && !navn.to_lowercase().contains("drive") {
        return Err(format!("Dette er {navn}. {} logger inn via Skjold Drive.", program(app).navn));
    }
    Ok(d)
}

#[tauri::command(async)]
fn logg_inn(app: AppHandle, server: String, bruker: String, passord: String) -> Result<(), String> {
    let d = sjekk_drive(&app, &server)?;
    let svar = d.logg_inn(&bruker, &passord, &enhet(&app))?;
    etter_innlogging(&app, &d.base, &svar)
}

/// «Logg inn med Skjold»: åpner nettleseren. Svaret kommer tilbake til programmets egen adresse
/// (`skjolddokument-desktop://auth`, `skjoldregneark-desktop://auth` … eller `skjoldkontor-desktop://auth`).
#[tauri::command(async)]
fn logg_inn_skjold(app: AppHandle, server: String) -> Result<(), String> {
    let p = program(&app);
    let d = sjekk_drive(&app, &server)?;
    let cfg = d.hent("/api/auth/skjold/config")?;
    let s = |k: &str| cfg.get(k).and_then(|v| v.as_str()).unwrap_or("").to_string();
    if !cfg.get("enabled").and_then(|v| v.as_bool()).unwrap_or(false) || s("authorization_endpoint").is_empty() || s("client_id").is_empty() {
        return Err("«Logg inn med Skjold» er ikke slått på i Skjold Drive. Koble Drive til Skjold Cloud først.".into());
    }
    let tillatt: Vec<String> = cfg.get("app_redirect_uris").and_then(|v| v.as_array()).map(|a| a.iter().filter_map(|x| x.as_str().map(String::from)).collect()).unwrap_or_default();
    if !tillatt.is_empty() && !tillatt.iter().any(|u| *u == p.redirect_uri()) {
        return Err(format!("Skjold Drive har ikke registrert {} hos Skjold. Oppdater Drive og koble den til Skjold Cloud på nytt.", p.navn));
    }
    let pkce = Pkce::ny();
    let adresse = drive::innloggingsadresse(&s("authorization_endpoint"), &s("client_id"), &s("scope"), &p.redirect_uri(), &pkce);
    *app.state::<Tilstand>().pkce.lock().unwrap() = Some((pkce, d.base.clone()));
    app.opener().open_url(adresse, None::<&str>).map_err(|e| e.to_string())
}

fn ta_imot_lenke(app: &AppHandle, adresse: &str) {
    let ventende = app.state::<Tilstand>().pkce.lock().unwrap().clone();
    let Some((p, server)) = ventende else { return };
    let Some(svar) = drive::les_tilbake(adresse, program(app).skjema, &p.state) else { return };
    *app.state::<Tilstand>().pkce.lock().unwrap() = None;
    vis_start(app, None);
    let app = app.clone();
    std::thread::spawn(move || {
        let r = match svar {
            Tilbake::Feil(f) => Err(f),
            Tilbake::Kode(kode) => {
                Drive::ny(&server, "").skjold_app(&kode, &p.verifier, &program(&app).redirect_uri(), &enhet(&app)).and_then(|v| etter_innlogging(&app, &server, &v))
            }
        };
        if let Err(f) = r {
            let _ = app.emit("innlogging_feil", f);
        }
    });
}

fn logg_ut_inner(app: &AppHandle) {
    let i = app.state::<Tilstand>().innst.lock().unwrap().clone();
    if let Ok(d) = drive_for(app) {
        let _ = d.send("/api/auth/logout", json!({}));
    }
    nokkelring::slett(tjeneste(app), &i.server, &i.bruker);
    let ny = Innstillinger { server: i.server, ..Default::default() };
    let _ = ny.lagre(app);
    *app.state::<Tilstand>().innst.lock().unwrap() = ny;
    for (label, w) in app.webview_windows() {
        if label.starts_with("dok-") {
            let _ = w.close();
        }
    }
    vis_start(app, None);
    let _ = app.emit("logget_ut", ());
}

/// Lesekall fra startvinduet (maler, nylige, favoritter, delt med meg). Bare noen få stier er lov.
#[tauri::command(async)]
fn hent(app: AppHandle, sti: String) -> Result<Value, String> {
    if !drive::tillatt_lesing(&sti) {
        return Err("Ikke tillatt.".into());
    }
    drive_for(&app)?.hent(&sti)
}

#[tauri::command(async)]
fn apne(app: AppHandle, id: String, navn: String) -> Result<(), String> {
    apne_dokument(&app, &id, &navn)
}

/// «Opprett»: ny fil fra malen i Min Drive, og åpne den. Bare programmene dette programmet har.
#[tauri::command(async)]
fn opprett(app: AppHandle, slag: String, mal: Option<String>) -> Result<(), String> {
    if !program(&app).har_slag(&slag) {
        return Err(format!("{} lager ikke {slag}.", program(&app).navn));
    }
    let d = drive_for(&app)?;
    let tom = mal.as_deref().map(|m| m.ends_with("-tom")).unwrap_or(true);
    let body = if tom { json!({ "slag": slag, "mappe": "/" }) } else { json!({ "slag": slag, "mappe": "/", "mal": mal }) };
    let e = d.send("/api/kontor/ny", body)?;
    let id = e.get("id").and_then(|v| v.as_str()).ok_or("Serveren svarte uten id.")?;
    apne_dokument(&app, id, e.get("name").and_then(|v| v.as_str()).unwrap_or(""))
}

fn velg_fil(app: &AppHandle) {
    let app2 = app.clone();
    let p = program(app);
    app.dialog().file().set_title(format!("Åpne i {}", p.navn)).add_filter(p.filtekst(), p.typer).pick_file(move |f| {
        if let Some(p) = f.and_then(|f| f.into_path().ok()) {
            apne_filer(&app2, vec![p]);
        }
    });
}

#[tauri::command]
fn apne_fra_maskin(app: AppHandle) {
    velg_fil(&app);
}

#[tauri::command(async)]
fn stjerne(app: AppHandle, id: String, pa: bool) -> Result<(), String> {
    drive_for(&app)?.send("/api/files/star", json!({ "id": id, "starred": pa }))?;
    Ok(())
}

/// Avbryt: skjul startvinduet når dokumenter er åpne, ellers bare minimer det.
#[tauri::command]
fn lukk_start(app: AppHandle) {
    let andre = app.webview_windows().keys().any(|l| l.starts_with("dok-"));
    if let Some(w) = app.get_webview_window(START) {
        let _ = if andre { w.hide() } else { w.minimize() };
    }
}

// ---------- menyene ----------

fn lag_meny(app: &AppHandle) -> tauri::Result<Menu<tauri::Wry>> {
    let p = program(app);
    let navn = p.navn;
    let om = AboutMetadata {
        name: Some(navn.into()),
        version: Some(env!("CARGO_PKG_VERSION").into()),
        copyright: Some("Skjold Lab. Programvaren er MIT-lisensiert.".into()),
        comments: Some(format!("{navn} i Skjold Drive. Bygger på Skjold Kontor, med Collabora Online og LibreOffice (MPL-2.0).")),
        ..Default::default()
    };
    // «Nytt dokument» osv. for programmene dette programmet har. Med ett program er det ⌘/Ctrl+N.
    let ny: Vec<MenuItem<tauri::Wry>> = p
        .slag
        .iter()
        .map(|s| {
            let (tekst, tast) = match (*s, p.slag.len()) {
                ("dokument", _) => ("Nytt dokument", "CmdOrCtrl+N"),
                ("regneark", 1) => ("Nytt regneark", "CmdOrCtrl+N"),
                ("regneark", _) => ("Nytt regneark", "CmdOrCtrl+Alt+N"),
                (_, 1) => ("Ny presentasjon", "CmdOrCtrl+N"),
                _ => ("Ny presentasjon", "CmdOrCtrl+Alt+Shift+N"),
            };
            MenuItem::with_id(app, format!("ny-{s}"), tekst, true, Some(tast))
        })
        .collect::<tauri::Result<_>>()?;
    let fil = Submenu::with_items(app, "Fil", true, &ny.iter().map(|m| m as &dyn tauri::menu::IsMenuItem<tauri::Wry>).collect::<Vec<_>>())?;
    fil.append_items(&[
        &MenuItem::with_id(app, "ny-fra-mal", "Ny fra mal …", true, Some("CmdOrCtrl+Shift+N"))?,
        &PredefinedMenuItem::separator(app)?,
        &MenuItem::with_id(app, "apne", "Åpne fra maskinen …", true, Some("CmdOrCtrl+O"))?,
        &MenuItem::with_id(app, "start", "Startvindu", true, Some("CmdOrCtrl+Shift+O"))?,
        &PredefinedMenuItem::separator(app)?,
        &PredefinedMenuItem::close_window(app, Some("Lukk vindu"))?,
    ])?;
    let rediger = Submenu::with_items(app, "Rediger", true, &[
        &PredefinedMenuItem::undo(app, Some("Angre"))?,
        &PredefinedMenuItem::redo(app, Some("Gjenta"))?,
        &PredefinedMenuItem::separator(app)?,
        &PredefinedMenuItem::cut(app, Some("Klipp ut"))?,
        &PredefinedMenuItem::copy(app, Some("Kopier"))?,
        &PredefinedMenuItem::paste(app, Some("Lim inn"))?,
        &PredefinedMenuItem::select_all(app, Some("Merk alt"))?,
    ])?;
    let vindu = Submenu::with_items(app, "Vindu", true, &[
        &PredefinedMenuItem::minimize(app, Some("Minimer"))?,
        &PredefinedMenuItem::maximize(app, Some("Zoom"))?,
        &PredefinedMenuItem::fullscreen(app, Some("Fullskjerm"))?,
    ])?;
    let hjelp = Submenu::with_items(app, "Hjelp", true, &[
        &MenuItem::with_id(app, "drive", "Åpne Skjold Drive i nettleseren", true, None::<&str>)?,
        &MenuItem::with_id(app, "hjelp", &format!("Om {navn} på nett"), true, None::<&str>)?,
    ])?;
    let konto = MenuItem::with_id(app, "logg-ut", "Logg ut", true, None::<&str>)?;
    #[cfg(target_os = "macos")]
    {
        let programmeny = Submenu::with_items(app, navn, true, &[
            &PredefinedMenuItem::about(app, Some(&format!("Om {navn}")), Some(om))?,
            &PredefinedMenuItem::separator(app)?,
            &konto,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::hide(app, Some(&format!("Skjul {navn}")))?,
            &PredefinedMenuItem::hide_others(app, Some("Skjul andre"))?,
            &PredefinedMenuItem::show_all(app, Some("Vis alle"))?,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::quit(app, Some(&format!("Avslutt {navn}")))?,
        ])?;
        Menu::with_items(app, &[&programmeny, &fil, &rediger, &vindu, &hjelp])
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = fil.append_items(&[&PredefinedMenuItem::separator(app)?, &konto, &PredefinedMenuItem::quit(app, Some("Avslutt"))?]);
        let _ = hjelp.append(&PredefinedMenuItem::about(app, Some(&format!("Om {navn}")), Some(om))?);
        Menu::with_items(app, &[&fil, &rediger, &vindu, &hjelp])
    }
}

fn menyvalg(app: &AppHandle, id: &str) {
    match id {
        "ny-dokument" | "ny-regneark" | "ny-presentasjon" => {
            let slag = id.trim_start_matches("ny-").to_string();
            if !program(app).har_slag(&slag) {
                return;
            }
            if !innlogget(app) {
                return vis_start(app, Some(&slag));
            }
            let app = app.clone();
            std::thread::spawn(move || {
                if let Err(e) = opprett(app.clone(), slag, None) {
                    vis_start(&app, None);
                    melding(&app, e);
                }
            });
        }
        "ny-fra-mal" => vis_start(app, None),
        "apne" => velg_fil(app),
        "start" => vis_start(app, None),
        "logg-ut" => logg_ut_inner(app),
        "drive" => {
            let s = app.state::<Tilstand>().innst.lock().unwrap().server.clone();
            if !s.is_empty() {
                let _ = app.opener().open_url(s, None::<&str>);
            }
        }
        "hjelp" => {
            let _ = app.opener().open_url("https://github.com/SebastianKristo/skjold/blob/main/docs/produkter/skjold-kontor.md", None::<&str>);
        }
        _ => {}
    }
}

pub fn run() {
    let app = tauri::Builder::default()
        // Må komme først: en ny start (dobbeltklikk på en fil, eller en skjoldkontor-desktop://-lenke) går til den som kjører.
        .plugin(tauri_plugin_single_instance::init(|app, args, _cwd| {
            let filer = filer_i_argumenter(&args);
            if filer.is_empty() { vis_start(app, None) } else { apne_filer(app, filer) }
        }))
        .plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .manage(Tilstand::default())
        .menu(|app| lag_meny(app))
        .on_menu_event(|app, ev| menyvalg(app, ev.id().as_ref()))
        .setup(|app| {
            let h = app.handle().clone();
            *app.state::<Tilstand>().innst.lock().unwrap() = Innstillinger::last(&h);
            #[cfg(any(windows, target_os = "linux"))]
            {
                let _ = app.deep_link().register_all();
            }
            let h2 = h.clone();
            app.deep_link().on_open_url(move |ev| {
                for u in ev.urls() {
                    if u.scheme() == "file" {
                        if let Ok(p) = u.to_file_path() {
                            apne_filer(&h2, vec![p]);
                        }
                    } else {
                        ta_imot_lenke(&h2, u.as_str());
                    }
                }
            });
            let args: Vec<String> = std::env::args().collect();
            let filer = filer_i_argumenter(&args);
            if filer.is_empty() { vis_start(&h, None) } else { apne_filer(&h, filer) }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![tilstand, logg_inn, logg_inn_skjold, hent, apne, opprett, apne_fra_maskin, stjerne, lukk_start])
        .build(tauri::generate_context!())
        .expect("kunne ikke starte programmet");

    app.run(|app, ev| match ev {
        // Mac: dobbeltklikk i Finder, «Åpne med» og filer dratt til ikonet i Dock.
        #[cfg(target_os = "macos")]
        tauri::RunEvent::Opened { urls } => {
            let filer: Vec<PathBuf> = urls.iter().filter_map(|u| u.to_file_path().ok()).collect();
            apne_filer(app, filer);
        }
        // Mac: klikk på ikonet i Dock uten åpne vinduer viser startvinduet.
        #[cfg(target_os = "macos")]
        tauri::RunEvent::Reopen { has_visible_windows, .. } => {
            if !has_visible_windows {
                vis_start(app, None);
            }
        }
        _ => {
            let _ = app;
        }
    });
}

#[cfg(test)]
mod tester {
    use super::*;

    #[test]
    fn etiketter_for_vinduene() {
        assert_eq!(etikett("69338c84-00da-4c90"), "dok-69338c84-00da-4c90");
        assert_eq!(etikett("a/b c"), "dok-a_b_c");
    }

    #[test]
    fn filer_fra_argumentene() {
        let dir = std::env::temp_dir().join(format!("skjold-kontor-test-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let f = dir.join("Rapport.docx");
        std::fs::write(&f, b"PK").unwrap();
        let args = vec!["skjold-kontor".to_string(), "--flagg".into(), f.to_string_lossy().into_owned(), "skjoldkontor-desktop://auth?code=x".into(), dir.join("borte.docx").to_string_lossy().into_owned()];
        assert_eq!(filer_i_argumenter(&args), vec![f]);
        let _ = std::fs::remove_dir_all(dir);
    }
}

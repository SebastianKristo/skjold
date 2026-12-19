//! Skjold Dokument, Regneark, Presentasjon og Kontor for Mac og Windows: startvinduet, ett vindu per dokument,
//! menyene og hurtigtastene, filtilknytningene (dobbeltklikk på .docx, .xlsx, .pptx …) og «Logg inn med Skjold».
//! Alle fire er den samme koden; hvilket program det er, følger av `identifier` (se variant.rs).
//!
//! Et dokumentvindu viser Drive sin Kontor-side (`/kontor/<id>?start=…`) med en engangslenke fra Drive. Vinduet er en
//! vanlig nettside uten tilgang til programmets kommandoer; tokenet blir i nøkkelringen og i denne prosessen.
//! Tittellinja, båndet og statuslinja tegnes av motoren (kontor/tema). Programmet gir vinduet Mac-utseendet (skjult
//! tittellinje, trafikklysene i motorens tittellinje), menylinja, lagre-dialogen og utskriften (se dokvindu.rs).

mod dokvindu;
mod drive;
mod nokkelring;
mod variant;

use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::Mutex;

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use tauri::menu::{AboutMetadata, Menu, MenuItem, PredefinedMenuItem, Submenu};
use tauri::{AppHandle, Emitter, Listener, Manager, State, WebviewUrl, WebviewWindowBuilder};
use tauri_plugin_deep_link::DeepLinkExt;
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_opener::OpenerExt;

use dokvindu::{Mal, Ventende};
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
    /// Dokumentvinduene: etikett → filnavnet (til lagre-dialogen).
    dokumenter: Mutex<HashMap<String, String>>,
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
    // Mac: vinduet har glass bak seg (se glass_bak), og siden får vite det, så tittellinja og skinnen blir gjennomsiktige.
    let effekt = if cfg!(target_os = "macos") { "&effekt=1" } else { "" };
    let side = format!("index.html?app={}&slag={slag}{effekt}", p.id);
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
    // Mac: trafikklysene står loddrett midt i tittellinja (46 px høy, startvindu.css), med plass til venstre (84 px).
    #[cfg(target_os = "macos")]
    let b = glass_bak(
        b.title_bar_style(tauri::TitleBarStyle::Overlay)
            .hidden_title(true)
            .traffic_light_position(tauri::Position::Logical(tauri::LogicalPosition::new(16.0, 16.0))),
    );
    if let Err(e) = b.build() {
        log::warn!("Kunne ikke åpne startvinduet: {e}");
    }
}

/// Mac: ekte Liquid Glass bak vinduet på macOS 26 (NSGlassEffectView gjennom Tauri og window-vibrancy), og
/// sidestolpe-materialet (NSVisualEffectView) som reserve på eldre macOS. Vinduet og nettsiden blir gjennomsiktige, og
/// siden (med `effekt=1` i adressen) lar bare tittellinja, skinnen og lagrevinduet være uten tett bakgrunn. Innholdet
/// (listene, malene og dokumentet) har fortsatt tett flate. Windows har ikke dette: der er vinduene tette som før.
#[cfg(target_os = "macos")]
fn glass_bak<'a, R: tauri::Runtime, M: Manager<R>>(b: WebviewWindowBuilder<'a, R, M>) -> WebviewWindowBuilder<'a, R, M> {
    use tauri::window::{Effect, EffectState, EffectsBuilder};
    b.transparent(true).effects(
        EffectsBuilder::new()
            .effects([Effect::LiquidGlassRegular, Effect::Sidebar])
            .state(EffectState::FollowsWindowActiveState)
            .build(),
    )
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
    let d = drive_for(app)?;
    let url = d.lenke(id)?;
    // Drive-siden får flytte vinduet og sende hendelser hit (bare denne serveren, bare dokumentvinduene). Drive kan gi
    // lenken med sin offentlige adresse (bak en proxy), som ikke er den brukeren skrev inn. Da gjelder tillatelsene
    // også den, ellers kan ikke siden flytte vinduet.
    dokvindu::gi_tillatelser(app, &d.base);
    if let Some(o) = dokvindu::opprinnelse(&url).filter(|o| *o != d.base) {
        dokvindu::gi_tillatelser(app, &o);
    }
    let url: tauri::Url = url.parse().map_err(|e| format!("Ugyldig lenke fra Drive: {e}"))?;
    app.state::<Tilstand>().dokumenter.lock().unwrap().insert(label.clone(), navn.to_string());
    let app2 = app.clone();
    let tittel = format!("{navn} – {}", program(app).navn);
    let alle = dokvindu::skript_alle_rammer(program(app).id);
    let hoved = dokvindu::skript_hovedramme(&label);
    // Vinduer må lages utenfor hovedtråden når vi kommer fra en kommando; run_on_main_thread gjør det trygt overalt.
    app.run_on_main_thread(move || {
        let b = WebviewWindowBuilder::new(&app2, &label, WebviewUrl::External(url))
            .title(&tittel)
            .inner_size(1320.0, 880.0)
            .min_inner_size(720.0, 520.0)
            .background_color(tauri::window::Color(27, 27, 29, 255))
            .initialization_script_for_all_frames(&alle)
            .initialization_script(&hoved);
        // Mac: ingen egen tittellinje. Trafikklysene står loddrett midt i motorens tittellinje (44 px). Plassen til
        // dem og dra-flaten legges på av programmet selv (dokvindu::MAC_TITTELLINJE), så det virker med alle motorer.
        #[cfg(target_os = "macos")]
        let b = b
            .title_bar_style(tauri::TitleBarStyle::Overlay)
            .hidden_title(true)
            .traffic_light_position(tauri::Position::Logical(tauri::LogicalPosition::new(16.0, 15.0)));
        let r = b.build();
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
fn logg_inn_skjold(app: AppHandle, server: String, metode: Option<String>) -> Result<(), String> {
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
    let adresse = match metode.as_deref() {
        Some(m @ ("passkey" | "qr" | "passord" | "reset" | "meny")) => format!("{adresse}&login_hint={m}"),
        _ => adresse,
    };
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

// ---------- dokumentvinduene: lagre en kopi, eksport og utskrift ----------

/// «Lagre en kopi …»: et lite vindu over dokumentet (lagre.html).
fn apne_lagre(app: &AppHandle, vindu: &str) {
    let Some(dok) = app.get_webview_window(vindu) else { return };
    let label = format!("lagre-{vindu}");
    if let Some(w) = app.get_webview_window(&label) {
        let _ = w.set_focus();
        return;
    }
    let effekt = if cfg!(target_os = "macos") { "&effekt=1" } else { "" };
    let mut b = WebviewWindowBuilder::new(app, &label, WebviewUrl::App(format!("lagre.html?vindu={vindu}{effekt}").into()))
        .title("Lagre en kopi")
        .inner_size(520.0, 480.0)
        .resizable(false)
        .minimizable(false)
        .maximizable(false);
    // Mac: arket er glass (glass_bak). Windows: tett flate.
    #[cfg(target_os = "macos")]
    {
        b = glass_bak(b.title_bar_style(tauri::TitleBarStyle::Overlay).hidden_title(true));
    }
    #[cfg(not(target_os = "macos"))]
    {
        b = b.background_color(tauri::window::Color(27, 27, 29, 255));
    }
    // Midt over dokumentet, litt ned fra toppen (som et ark fra tittellinja).
    if let (Ok(pos), Ok(storrelse), Ok(skala)) = (dok.outer_position(), dok.outer_size(), dok.scale_factor()) {
        let x = pos.x as f64 / skala + (storrelse.width as f64 / skala - 520.0) / 2.0;
        let y = pos.y as f64 / skala + 60.0;
        b = b.position(x.max(0.0), y.max(0.0));
    } else {
        b = b.center();
    }
    // Følger dokumentvinduet (flytter seg med det og ligger over det).
    let b = match b.parent(&dok) {
        Ok(b) => b,
        Err(e) => return melding(app, format!("Kunne ikke åpne lagre-vinduet: {e}")),
    };
    if let Err(e) = b.build() {
        melding(app, format!("Kunne ikke åpne lagre-vinduet: {e}"));
    }
}

/// Be motoren i `vindu` om fila i `format`. Den kommer tilbake som hendelsen `skjold-dok` (type «fil») med samme id.
fn eksporter_til(app: &AppHandle, vindu: &str, format: &str, mal: Mal) -> Result<(), String> {
    let w = app.get_webview_window(vindu).ok_or("Dokumentet er lukket.")?;
    let id = dokvindu::ny_id();
    let navn = match &mal {
        Mal::Drive { navn, .. } => navn.clone(),
        Mal::Lokal(p) => p.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default(),
    };
    app.state::<Ventende>().0.lock().unwrap().insert(id.clone(), (vindu.to_string(), mal));
    dokvindu::til_motor(&w, json!({ "handling": "eksporter", "format": format, "id": id, "navn": navn }));
    Ok(())
}

/// Systemets lagre-dialog (På min Mac / På denne PC-en) for en kopi i `format`.
fn lagre_pa_maskinen(app: &AppHandle, vindu: &str, navn: &str, format: &str) {
    let app2 = app.clone();
    let vindu = vindu.to_string();
    let format = format.to_string();
    let filnavn = dokvindu::rent_navn(navn, &format);
    let mut d = app.dialog().file().set_title("Lagre en kopi").set_file_name(&filnavn).add_filter(format.to_uppercase(), &[format.as_str()]);
    if let Some(w) = app.get_webview_window(&vindu) {
        d = d.set_parent(&w);
    }
    d.save_file(move |f| {
        let Some(sti) = f.and_then(|f| f.into_path().ok()) else { return };
        if let Err(e) = eksporter_til(&app2, &vindu, &format, Mal::Lokal(sti)) {
            melding(&app2, e);
        }
    });
}

#[tauri::command]
fn lagre_info(app: AppHandle, vindu: String) -> Value {
    let navn = app.state::<Tilstand>().dokumenter.lock().unwrap().get(&vindu).cloned().unwrap_or_default();
    let os = if cfg!(target_os = "macos") { "mac" } else { "windows" };
    json!({ "navn": navn, "formater": dokvindu::formater(&navn), "os": os })
}

#[tauri::command]
fn lagre_kopi(app: AppHandle, vindu: String, navn: String, format: String, sted: String, mappe: String) -> Result<(), String> {
    let dok = app.state::<Tilstand>().dokumenter.lock().unwrap().get(&vindu).cloned().ok_or("Dokumentet er lukket.")?;
    if !dokvindu::er_format(&dok, &format) {
        return Err("Velg et filformat.".into());
    }
    let filnavn = dokvindu::rent_navn(&navn, &format);
    if let Some(w) = app.get_webview_window(&format!("lagre-{vindu}")) {
        let _ = w.close();
    }
    if sted == "maskin" {
        lagre_pa_maskinen(&app, &vindu, &navn, &format);
        return Ok(());
    }
    dokvindu::melding_i(&app, &vindu, "Lagrer en kopi …");
    eksporter_til(&app, &vindu, &format, Mal::Drive { mappe, navn: filnavn })
}

#[tauri::command]
fn lukk_lagre(app: AppHandle, vindu: String) {
    if let Some(w) = app.get_webview_window(&format!("lagre-{vindu}")) {
        let _ = w.close();
    }
    if let Some(w) = app.get_webview_window(&vindu) {
        let _ = w.set_focus();
    }
}

/// Hendelser fra Drive-siden i et dokumentvindu (se dokvindu.rs).
fn dok_hendelse(app: &AppHandle, v: Value) {
    let s = |k: &str| v.get(k).and_then(|x| x.as_str()).unwrap_or("").to_string();
    let vindu = s("vindu");
    if !vindu.starts_with("dok-") || app.get_webview_window(&vindu).is_none() {
        return;
    }
    match s("type").as_str() {
        "hjem" => {
            let a = app.clone();
            let _ = app.run_on_main_thread(move || vis_start(&a, None));
        }
        "lagre-dialog" => {
            let a = app.clone();
            let _ = app.run_on_main_thread(move || apne_lagre(&a, &vindu));
        }
        "fil" => {
            let app = app.clone();
            std::thread::spawn(move || {
                let r = ta_imot_fil(&app, &vindu, &v);
                match r {
                    Ok(Some(t)) => dokvindu::melding_i(&app, &vindu, &t),
                    Ok(None) => {}
                    Err(e) => dokvindu::melding_i(&app, &vindu, &e),
                }
            });
        }
        _ => {}
    }
}

fn ta_imot_fil(app: &AppHandle, vindu: &str, v: &Value) -> Result<Option<String>, String> {
    let data = dokvindu::dekod(v.get("data").and_then(|d| d.as_str()).unwrap_or(""))?;
    // Skriv ut: motoren har laget en PDF. Den åpnes i systemets PDF-visning, som skriver ut.
    if v.get("formål").and_then(|f| f.as_str()) == Some("skriv-ut") {
        if !data.starts_with(b"%PDF") {
            return Err("Utskriften ble ikke en PDF.".into());
        }
        let f = std::env::temp_dir().join(format!("Skjold-utskrift-{}.pdf", dokvindu::ny_id()));
        std::fs::write(&f, &data).map_err(|e| format!("Kunne ikke lage utskriften: {e}"))?;
        app.opener().open_path(f.to_string_lossy(), None::<&str>).map_err(|e| e.to_string())?;
        return Ok(Some(if cfg!(target_os = "macos") { "Utskriften er åpnet i Forhåndsvisning. Trykk ⌘P der.".into() } else { "Utskriften er åpnet. Skriv ut derfra.".into() }));
    }
    // Ellers bare fila brukeren ba om (en ventende lagring med samme id fra samme vindu).
    let id = v.get("id").and_then(|i| i.as_str()).unwrap_or("");
    let ventende = app.state::<Ventende>();
    let mal = {
        let mut l = ventende.0.lock().unwrap();
        match l.get(id) {
            Some((eier, _)) if eier == vindu => l.remove(id).map(|(_, m)| m),
            _ => None,
        }
    };
    let Some(mal) = mal else { return Ok(None) };
    match mal {
        Mal::Lokal(sti) => {
            std::fs::write(&sti, &data).map_err(|e| format!("Kunne ikke lagre: {e}"))?;
            let navn = sti.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
            Ok(Some(format!("Lagret «{navn}» på maskinen.")))
        }
        Mal::Drive { mappe, navn } => {
            let e = drive_for(app)?.last_opp_data(&mappe, &navn, &data)?;
            let navn = e.get("name").and_then(|n| n.as_str()).unwrap_or(&navn).to_string();
            let sted = if mappe == "/" { "Min Drive".to_string() } else { mappe.rsplit('/').next().unwrap_or("").to_string() };
            Ok(Some(format!("Lagret «{navn}» i {sted}.")))
        }
    }
}

// ---------- menyene ----------

type Punkt = MenuItem<tauri::Wry>;

/// Et valg i menyen. `id` sier hva det gjør (se menyvalg): «uno:.uno:Bold», «kjor:showruler», «h:søk» …
fn punkt(app: &AppHandle, id: &str, tekst: &str, tast: Option<&str>) -> tauri::Result<Punkt> {
    MenuItem::with_id(app, id, tekst, true, tast)
}

/// Lager en undermeny av en liste. `None` er en skillelinje.
fn undermeny(app: &AppHandle, navn: &str, valg: &[Option<(&str, &str, Option<&str>)>]) -> tauri::Result<Submenu<tauri::Wry>> {
    let s = Submenu::new(app, navn, true)?;
    for v in valg {
        match v {
            Some((id, tekst, tast)) => s.append(&punkt(app, id, tekst, *tast)?)?,
            None => s.append(&PredefinedMenuItem::separator(app)?)?,
        }
    }
    Ok(s)
}

/// Formatene i Fil › Eksporter, for programmene dette programmet har.
fn eksportformater(p: &Variant) -> Vec<(&'static str, &'static str)> {
    let mut ut = vec![("pdf", "PDF …")];
    for s in p.slag {
        match *s {
            "dokument" => ut.extend([("docx", "Word-dokument (.docx) …"), ("odt", "OpenDocument-tekst (.odt) …"), ("rtf", "Rik tekst (.rtf) …"), ("txt", "Ren tekst (.txt) …")]),
            "regneark" => ut.extend([("xlsx", "Excel-arbeidsbok (.xlsx) …"), ("ods", "OpenDocument-regneark (.ods) …"), ("csv", "Kommadelt tekst (.csv) …")]),
            _ => ut.extend([("pptx", "PowerPoint-presentasjon (.pptx) …"), ("odp", "OpenDocument-presentasjon (.odp) …")]),
        }
    }
    ut
}

/// Menylinja på norsk: Fil, Rediger, Vis, Sett inn, Format, Verktøy, Vindu og Hjelp (og programmenyen på Mac).
/// Valgene for dokumentet går til vinduet som har fokus. Hurtigtastene er de vanlige; motoren tar dem selv først
/// når dokumentet har fokus, så ingenting kjøres to ganger.
fn lag_meny(app: &AppHandle) -> tauri::Result<Menu<tauri::Wry>> {
    let p = program(app);
    let navn = p.navn;
    let dok = p.har_slag("dokument");
    let ark = p.har_slag("regneark");
    let pres = p.har_slag("presentasjon");
    let om = AboutMetadata {
        name: Some(navn.into()),
        version: Some(env!("CARGO_PKG_VERSION").into()),
        copyright: Some("Skjold Lab. Programvaren er MIT-lisensiert.".into()),
        comments: Some(format!("{navn} i Skjold Drive. Bygger på Skjold Kontor, med Collabora Online og LibreOffice (MPL-2.0).")),
        ..Default::default()
    };
    let maskin = if cfg!(target_os = "macos") { "Åpne fra Mac …" } else { "Åpne fra PC-en …" };

    // Fil
    let fil = Submenu::new(app, "Fil", true)?;
    for s in p.slag {
        let (tekst, tast) = match (*s, p.slag.len()) {
            ("dokument", _) => ("Nytt dokument", "CmdOrCtrl+N"),
            ("regneark", 1) => ("Nytt regneark", "CmdOrCtrl+N"),
            ("regneark", _) => ("Nytt regneark", "CmdOrCtrl+Alt+N"),
            (_, 1) => ("Ny presentasjon", "CmdOrCtrl+N"),
            _ => ("Ny presentasjon", "CmdOrCtrl+Alt+Shift+N"),
        };
        fil.append(&punkt(app, &format!("ny-{s}"), tekst, Some(tast))?)?;
    }
    let eksporter = Submenu::new(app, "Eksporter", true)?;
    for (f, t) in eksportformater(p) {
        eksporter.append(&punkt(app, &format!("eksporter-{f}"), t, None)?)?;
    }
    fil.append_items(&[
        &punkt(app, "ny-fra-mal", "Ny fra mal …", Some("CmdOrCtrl+Shift+N"))?,
        &PredefinedMenuItem::separator(app)?,
        &punkt(app, "start", "Åpne fra Skjold Drive …", Some("CmdOrCtrl+Shift+O"))?,
        &punkt(app, "apne", maskin, Some("CmdOrCtrl+O"))?,
        &PredefinedMenuItem::separator(app)?,
        &PredefinedMenuItem::close_window(app, Some("Lukk"))?,
        &punkt(app, "lagre", "Lagre", Some("CmdOrCtrl+S"))?,
        &punkt(app, "lagre-kopi", "Lagre en kopi …", Some("CmdOrCtrl+Shift+S"))?,
        &eksporter,
        &PredefinedMenuItem::separator(app)?,
        &punkt(app, "h:lagre-automatisk", "Lagre automatisk av/på", None)?,
        &PredefinedMenuItem::separator(app)?,
        &punkt(app, "skriv-ut", "Skriv ut …", Some("CmdOrCtrl+P"))?,
    ])?;

    // Rediger
    let rediger = Submenu::with_items(app, "Rediger", true, &[
        &punkt(app, "uno:.uno:Undo", "Angre", Some("CmdOrCtrl+Z"))?,
        &punkt(app, "uno:.uno:Redo", "Gjør om", Some("CmdOrCtrl+Shift+Z"))?,
        &PredefinedMenuItem::separator(app)?,
        &PredefinedMenuItem::cut(app, Some("Klipp ut"))?,
        &PredefinedMenuItem::copy(app, Some("Kopier"))?,
        &PredefinedMenuItem::paste(app, Some("Lim inn"))?,
        &punkt(app, "uno:.uno:PasteUnformatted", "Lim inn uten formatering", Some("CmdOrCtrl+Alt+Shift+V"))?,
        &PredefinedMenuItem::select_all(app, Some("Merk alt"))?,
        &PredefinedMenuItem::separator(app)?,
        &punkt(app, "h:søk", "Søk", Some("CmdOrCtrl+F"))?,
        &punkt(app, "uno:.uno:SearchDialog", "Søk og erstatt …", Some("CmdOrCtrl+Alt+F"))?,
    ])?;

    // Vis
    let mut vis: Vec<Option<(&str, &str, Option<&str>)>> = Vec::new();
    if dok {
        vis.extend([Some(("visning:utskrift", "Utskriftsoppsett", None)), Some(("visning:web", "Weboppsett", None)), Some(("visning:disposisjon", "Navigator", None)), None]);
    }
    if ark {
        vis.extend([Some(("uno:.uno:NormalViewMode", "Normal", None)), Some(("uno:.uno:PagebreakMode", "Forhåndsvisning av sideskift", None)), None]);
    }
    vis.extend([
        Some(("kjor:showruler", "Linjal", None)),
        Some(("kjor:showstatusbar", "Statuslinje", None)),
        Some(("h:fokus", "Fokus", Some("CmdOrCtrl+Alt+Shift+F"))),
        None,
        Some(("zoom:1", "Zoom inn", Some("CmdOrCtrl+="))),
        Some(("zoom:-1", "Zoom ut", Some("CmdOrCtrl+-"))),
        Some(("zoom:0", "Faktisk størrelse", Some("CmdOrCtrl+0"))),
        None,
        Some(("kjor:toggledarktheme", "Mørkt tema av/på", None)),
    ]);
    let vis = undermeny(app, "Vis", &vis)?;

    // Sett inn
    let mut inn: Vec<Option<(&str, &str, Option<&str>)>> = Vec::new();
    if dok {
        inn.extend([
            Some(("uno:.uno:InsertPagebreak", "Sideskift", None)),
            Some(("uno:.uno:InsertSection", "Inndeling …", None)),
            None,
            Some(("uno:.uno:InsertFootnote", "Fotnote", None)),
            Some(("uno:.uno:InsertEndnote", "Sluttnote", None)),
            Some(("uno:.uno:InsertPageNumberField", "Sidetall", None)),
            Some(("uno:.uno:InsertMultiIndex", "Innholdsfortegnelse …", None)),
            None,
        ]);
    }
    if ark {
        inn.extend([
            Some(("uno:.uno:InsertRowsBefore", "Rader over", None)),
            Some(("uno:.uno:InsertColumnsBefore", "Kolonner til venstre", None)),
            Some(("uno:.uno:Insert", "Ark …", None)),
            Some(("uno:.uno:FunctionDialog", "Funksjon …", None)),
            Some(("uno:.uno:DataDataPilotRun", "Pivottabell …", None)),
            None,
        ]);
    }
    if pres {
        inn.extend([Some(("uno:.uno:InsertPage", "Nytt lysbilde", None)), Some(("uno:.uno:DuplicatePage", "Dupliser lysbildet", None)), None]);
    }
    inn.extend([
        Some(("uno:.uno:InsertTable", "Tabell …", None)),
        Some(("uno:.uno:InsertGraphic", "Bilde …", None)),
        Some(("uno:.uno:InsertObjectChart", "Diagram", None)),
        Some(("uno:.uno:HyperlinkDialog", "Lenke …", Some("CmdOrCtrl+K"))),
        Some(("uno:.uno:InsertAnnotation", "Kommentar", Some("CmdOrCtrl+Alt+M"))),
        Some(("uno:.uno:CharmapControl", "Spesialtegn …", None)),
    ]);
    let sett_inn = undermeny(app, "Sett inn", &inn)?;

    // Format
    let mut fmt: Vec<Option<(&str, &str, Option<&str>)>> = vec![
        Some(("uno:.uno:Bold", "Fet", Some("CmdOrCtrl+B"))),
        Some(("uno:.uno:Italic", "Kursiv", Some("CmdOrCtrl+I"))),
        Some(("uno:.uno:Underline", "Understreket", Some("CmdOrCtrl+U"))),
        Some(("uno:.uno:Strikeout", "Gjennomstreket", None)),
        Some(("uno:.uno:SuperScript", "Hevet skrift", None)),
        Some(("uno:.uno:SubScript", "Senket skrift", None)),
        None,
        Some(("uno:.uno:FontDialog", "Skrift …", Some("CmdOrCtrl+D"))),
    ];
    if dok || pres {
        fmt.extend([
            Some(("uno:.uno:ParagraphDialog", "Avsnitt …", None)),
            Some(("uno:.uno:DefaultBullet", "Punktliste", None)),
            Some(("uno:.uno:DefaultNumbering", "Nummerert liste", None)),
        ]);
    }
    if dok {
        fmt.extend([Some(("uno:.uno:PageDialog", "Dokumentet (sideoppsett) …", None)), Some(("uno:.uno:FormatColumns", "Spalter …", None))]);
    }
    if ark {
        fmt.extend([Some(("uno:.uno:FormatCellDialog", "Celler …", Some("CmdOrCtrl+1"))), Some(("uno:.uno:ConditionalFormatMenu", "Betinget formatering …", None))]);
    }
    fmt.extend([None, Some(("uno:.uno:ResetAttributes", "Fjern formatering", None))]);
    let format = undermeny(app, "Format", &fmt)?;

    // Verktøy
    let mut verk: Vec<Option<(&str, &str, Option<&str>)>> = vec![
        Some(("uno:.uno:SpellingAndGrammarDialog", "Stavekontroll …", Some("CmdOrCtrl+Alt+L"))),
        Some(("uno:.uno:ThesaurusDialog", "Synonymer …", None)),
    ];
    if dok {
        verk.extend([Some(("uno:.uno:WordCountDialog", "Ordtelling …", None)), Some(("uno:.uno:TrackChanges", "Spor endringer", None))]);
    }
    if ark {
        verk.extend([Some(("uno:.uno:GoalSeekDialog", "Målsøking …", None)), Some(("uno:.uno:DataSort", "Sorter …", None)), Some(("uno:.uno:DataFilterAutoFilter", "Autofilter", None))]);
    }
    verk.extend([None, Some(("uno:.uno:AccessibilityCheck", "Kontroller tilgjengelighet", None))]);
    let verktoy = undermeny(app, "Verktøy", &verk)?;

    let vindu = Submenu::with_items(app, "Vindu", true, &[
        &PredefinedMenuItem::minimize(app, Some("Minimer"))?,
        &PredefinedMenuItem::maximize(app, Some("Zoom"))?,
        &PredefinedMenuItem::fullscreen(app, Some("Fullskjerm"))?,
        &PredefinedMenuItem::separator(app)?,
        &punkt(app, "start", "Startvindu", None)?,
    ])?;
    let hjelp = Submenu::with_items(app, "Hjelp", true, &[
        &punkt(app, "drive", "Åpne Skjold Drive i nettleseren", None)?,
        &punkt(app, "hjelp", &format!("Om {navn} på nett"), None)?,
    ])?;
    let konto = punkt(app, "logg-ut", "Logg ut", None)?;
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
        Menu::with_items(app, &[&programmeny, &fil, &rediger, &vis, &sett_inn, &format, &verktoy, &vindu, &hjelp])
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = fil.append_items(&[&PredefinedMenuItem::separator(app)?, &konto, &PredefinedMenuItem::quit(app, Some("Avslutt"))?]);
        let _ = hjelp.append(&PredefinedMenuItem::about(app, Some(&format!("Om {navn}")), Some(om))?);
        Menu::with_items(app, &[&fil, &rediger, &vis, &sett_inn, &format, &verktoy, &vindu, &hjelp])
    }
}

/// Valg som virker på dokumentet som har fokus. Uten et dokument skjer ingenting.
fn dokumentvalg(app: &AppHandle, id: &str) -> bool {
    let verdier = if let Some(k) = id.strip_prefix("uno:") {
        json!({ "handling": "uno", "kommando": k })
    } else if let Some(n) = id.strip_prefix("kjor:") {
        json!({ "handling": "kjør", "navn": n })
    } else if let Some(n) = id.strip_prefix("visning:") {
        json!({ "handling": "visning", "navn": n })
    } else if let Some(r) = id.strip_prefix("zoom:") {
        json!({ "handling": "zoom", "retning": r.parse::<i32>().unwrap_or(0) })
    } else if let Some(h) = id.strip_prefix("h:") {
        json!({ "handling": h })
    } else if id == "lagre" || id == "skriv-ut" {
        json!({ "handling": id })
    } else if id == "lagre-kopi" {
        if let Some(w) = dokvindu::aktivt(app) {
            apne_lagre(app, w.label());
        }
        return true;
    } else if let Some(f) = id.strip_prefix("eksporter-") {
        if let Some(w) = dokvindu::aktivt(app) {
            let navn = app.state::<Tilstand>().dokumenter.lock().unwrap().get(w.label()).cloned().unwrap_or_default();
            if dokvindu::er_format(&navn, f) {
                lagre_pa_maskinen(app, w.label(), &navn, f);
            } else {
                dokvindu::til_motor(&w, json!({ "handling": "melding", "tekst": format!("Dette dokumentet kan ikke lagres som {}.", f.to_uppercase()) }));
            }
        }
        return true;
    } else {
        return false;
    };
    if let Some(w) = dokvindu::aktivt(app) {
        dokvindu::til_motor(&w, verdier);
    }
    true
}

fn menyvalg(app: &AppHandle, id: &str) {
    if dokumentvalg(app, id) {
        return;
    }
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
        .manage(Ventende::default())
        .menu(|app| lag_meny(app))
        .on_menu_event(|app, ev| menyvalg(app, ev.id().as_ref()))
        .setup(|app| {
            let h = app.handle().clone();
            *app.state::<Tilstand>().innst.lock().unwrap() = Innstillinger::last(&h);
            // Dokumentvinduene: Hjem, «Lagre en kopi», filer fra motoren (eksport og utskrift).
            let h3 = h.clone();
            app.listen_any("skjold-dok", move |ev| {
                if let Ok(v) = serde_json::from_str::<Value>(ev.payload()) {
                    dok_hendelse(&h3, v);
                }
            });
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
        .invoke_handler(tauri::generate_handler![tilstand, logg_inn, logg_inn_skjold, hent, apne, opprett, apne_fra_maskin, stjerne, lukk_start, lagre_info, lagre_kopi, lukk_lagre])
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
        // Et dokumentvindu er lukket: glem navnet og lagringene som ventet på det.
        tauri::RunEvent::WindowEvent { label, event: tauri::WindowEvent::Destroyed, .. } if label.starts_with("dok-") => {
            app.state::<Tilstand>().dokumenter.lock().unwrap().remove(&label);
            app.state::<Ventende>().0.lock().unwrap().retain(|_, (v, _)| *v != label);
        }
        _ => {}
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

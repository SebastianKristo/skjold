#[cfg(target_os = "macos")]
mod meny {
    //! Menylinjen på Mac, på norsk. Valgene sendes til web-appen som
    //! `skjold-meny`-hendelser (se apps/web/src/App.js, `menyValg`).
    use tauri::menu::{AboutMetadata, Menu, MenuItemBuilder, PredefinedMenuItem, SubmenuBuilder};
    use tauri::{AppHandle, Manager, Runtime};

    fn valg<R: Runtime>(app: &AppHandle<R>, id: &str, tekst: &str, tast: Option<&str>) -> tauri::Result<tauri::menu::MenuItem<R>> {
        let b = MenuItemBuilder::with_id(id, tekst);
        match tast {
            Some(t) => b.accelerator(t).build(app),
            None => b.build(app),
        }
    }

    pub fn lag<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<Menu<R>> {
        let skille = || PredefinedMenuItem::separator(app);
        let om = AboutMetadata {
            name: Some("Skjold Skriv".into()),
            copyright: Some("Skjold Lab. Programvaren er MIT-lisensiert.".into()),
            ..Default::default()
        };
        let app_meny = SubmenuBuilder::new(app, "Skjold Skriv")
            .item(&PredefinedMenuItem::about(app, Some("Om Skjold Skriv"), Some(om))?)
            .item(&skille()?)
            .item(&valg(app, "innstillinger", "Innstillinger …", Some("CmdOrCtrl+,"))?)
            .item(&skille()?)
            .item(&PredefinedMenuItem::services(app, Some("Tjenester"))?)
            .item(&skille()?)
            .item(&PredefinedMenuItem::hide(app, Some("Skjul Skjold Skriv"))?)
            .item(&PredefinedMenuItem::hide_others(app, Some("Skjul andre"))?)
            .item(&PredefinedMenuItem::show_all(app, Some("Vis alle"))?)
            .item(&skille()?)
            .item(&PredefinedMenuItem::quit(app, Some("Avslutt Skjold Skriv"))?)
            .build()?;
        let fil = SubmenuBuilder::new(app, "Fil")
            .item(&valg(app, "ny", "Nytt dokument …", Some("CmdOrCtrl+N"))?)
            .item(&valg(app, "apne", "Åpne …", Some("CmdOrCtrl+O"))?)
            .item(&valg(app, "prosjekter", "Alle prosjekter", Some("CmdOrCtrl+Shift+O"))?)
            .item(&skille()?)
            .item(&valg(app, "kompiler", "Kompiler", Some("CmdOrCtrl+S"))?)
            .item(&valg(app, "pdf", "Skriv ut eller lagre PDF …", Some("CmdOrCtrl+P"))?)
            .item(&skille()?)
            .item(&valg(app, "del", "Del …", None)?)
            .item(&skille()?)
            .item(&PredefinedMenuItem::close_window(app, Some("Lukk vindu"))?)
            .build()?;
        let rediger = SubmenuBuilder::new(app, "Rediger")
            .item(&PredefinedMenuItem::undo(app, Some("Angre"))?)
            .item(&PredefinedMenuItem::redo(app, Some("Gjør om"))?)
            .item(&skille()?)
            .item(&PredefinedMenuItem::cut(app, Some("Klipp ut"))?)
            .item(&PredefinedMenuItem::copy(app, Some("Kopier"))?)
            .item(&PredefinedMenuItem::paste(app, Some("Lim inn"))?)
            .item(&PredefinedMenuItem::select_all(app, Some("Merk alt"))?)
            .item(&skille()?)
            .item(&valg(app, "sok", "Søk og erstatt …", Some("CmdOrCtrl+F"))?)
            .build()?;
        let sett_inn = SubmenuBuilder::new(app, "Sett inn")
            .item(&valg(app, "palett", "Kommandopalett …", Some("CmdOrCtrl+K"))?)
            .item(&valg(app, "verktoymeny", "Alle verktøy …", None)?)
            .item(&skille()?)
            .item(&valg(app, "verktoy:sannhet", "Sannhetstabell", None)?)
            .item(&valg(app, "verktoy:karnaugh", "Karnaugh-diagram", None)?)
            .item(&valg(app, "verktoy:krets", "Logisk krets", None)?)
            .item(&valg(app, "verktoy:diagram", "Diagram", None)?)
            .item(&valg(app, "verktoy:plott", "Funksjonsplott", None)?)
            .item(&valg(app, "verktoy:tabell", "Tabell", None)?)
            .item(&skille()?)
            .item(&valg(app, "verktoy:formel", "Formel", None)?)
            .item(&valg(app, "verktoy:kjemi", "Kjemisk formel", None)?)
            .item(&valg(app, "verktoy:enhet", "Størrelse med enhet", None)?)
            .build()?;
        let vis = SubmenuBuilder::new(app, "Vis")
            .item(&valg(app, "modus:visual", "Visuell", Some("CmdOrCtrl+1"))?)
            .item(&valg(app, "modus:code", "Kode", Some("CmdOrCtrl+2"))?)
            .item(&valg(app, "modus:split", "Delt", Some("CmdOrCtrl+3"))?)
            .item(&skille()?)
            .item(&valg(app, "sidestolpe", "Vis eller skjul sidestolpen", Some("CmdOrCtrl+\\"))?)
            .item(&skille()?)
            .item(&PredefinedMenuItem::fullscreen(app, Some("Fullskjerm"))?)
            .build()?;
        let vindu = SubmenuBuilder::new(app, "Vindu")
            .item(&PredefinedMenuItem::minimize(app, Some("Minimer"))?)
            .item(&PredefinedMenuItem::maximize(app, Some("Zoom"))?)
            .build()?;
        let hjelp = SubmenuBuilder::new(app, "Hjelp")
            .item(&valg(app, "hjelp:palett", "Søk i kommandoer …", None)?)
            .build()?;
        Menu::with_items(app, &[&app_meny, &fil, &rediger, &sett_inn, &vis, &vindu, &hjelp])
    }

    /// Sender valget til web-appen.
    pub fn valgt<R: Runtime>(app: &AppHandle<R>, id: &str) {
        if let Some(w) = app.get_webview_window("main") {
            let id = id.replace(['\\', '\''], "");
            let _ = w.eval(&format!(
                "window.dispatchEvent(new CustomEvent('skjold-meny',{{detail:'{id}'}}))"
            ));
        }
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default();
    // Mac: norsk menylinje.
    #[cfg(target_os = "macos")]
    let builder = builder
        .menu(|app| meny::lag(app))
        .on_menu_event(|app, hendelse| meny::valgt(app, hendelse.id().as_ref()));
    // Windows: egen tittellinje med ─ ☐ ✕ tegnes av web-klienten.
    #[cfg(target_os = "windows")]
    let builder = builder.setup(|app| {
        use tauri::Manager;
        if let Some(w) = app.get_webview_window("main") {
            w.set_decorations(false)?;
        }
        Ok(())
    });
    builder
        .run(tauri::generate_context!())
        .expect("kunne ikke starte Skjold Skriv");
}

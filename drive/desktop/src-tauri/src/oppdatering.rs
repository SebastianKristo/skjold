use super::*;

#[tauri::command]
pub async fn oppdater(app: AppHandle, installer: Option<String>) -> Result<Option<String>, String> {
    #[cfg(not(windows))]
    {
        let _ = (app, installer);
        Ok(None)
    }
    #[cfg(windows)]
    {
        use tauri_plugin_updater::UpdaterExt;
        let oppdaterer = app
            .updater_builder()
            .timeout(std::time::Duration::from_secs(120))
            .build()
            .map_err(|e| e.to_string())?;
        let Some(ny) = oppdaterer
            .check()
            .await
            .map_err(|e| format!("Kunne ikke sjekke oppdateringer: {e}"))?
        else {
            return Ok(None);
        };
        let Some(valgt) = installer else {
            return Ok(Some(ny.version));
        };
        if valgt != ny.version
            || !ny.download_url.as_str().starts_with(
                "https://github.com/SebastianKristo/skjold/releases/download/drive-windows-latest/",
            )
        {
            return Err("Oppdateringen er endret. Sjekk på nytt.".into());
        }
        // Tauri validerer signatur og versjon før motoren stanses.
        let data = ny
            .download(|_, _| {}, || {})
            .await
            .map_err(|e| format!("Kunne ikke laste ned og kontrollere oppdateringen: {e}"))?;
        stopp_motor(&app);
        if let Err(e) = ny.install(data) {
            let _ = start_motor(&app);
            return Err(format!("Kunne ikke starte installasjonen: {e}"));
        }
        Ok(Some(valgt))
    }
}

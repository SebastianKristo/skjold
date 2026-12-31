//! To klassiske Explorer-verb per bruker. Avgrens både menyen og handlingen til aktiv synkrot.
use super::*;
use std::{io, path::Path};
use winreg::{enums::HKEY_CURRENT_USER, RegKey};

const VALG: [(&str, &str); 2] = [
    ("behold", "Behold alltid på denne enheten"),
    ("frigjor", "Frigjør plass"),
];

pub fn registrer(rot: Option<&Path>) -> io::Result<()> {
    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    let exe = std::env::current_exe()?;
    for (navn, tekst) in VALG {
        let sti = format!(r"Software\Classes\AllFilesystemObjects\shell\SkjoldDrive.{navn}");
        let Some(rot) = rot else {
            match hkcu.delete_subkey_all(&sti) {
                Err(e) if e.kind() != io::ErrorKind::NotFound => return Err(e),
                _ => continue,
            }
        };
        let (verb, _) = hkcu.create_subkey(sti)?;
        verb.set_value("MUIVerb", &tekst)?;
        verb.set_value("Icon", &format!(r#""{}",0"#, exe.display()))?;
        verb.set_value("MultiSelectModel", &"Document")?;
        verb.set_value(
            "AppliesTo",
            &format!(r#"System.ItemPathDisplay:~<"{}\""#, rot.display()),
        )?;
        let (cmd, _) = verb.create_subkey("command")?;
        cmd.set_value("", &format!(r#""{}" --drive-{navn} "%1""#, exe.display()))?;
    }
    Ok(())
}

pub fn behandle(app: &AppHandle, args: &[String]) -> bool {
    let [_, kommando, fil] = args else {
        return false;
    };
    let behold = match kommando.as_str() {
        "--drive-behold" => true,
        "--drive-frigjor" => false,
        _ => return false,
    };
    let app = app.clone();
    let svar = app
        .state::<Tilstander>()
        .kjorer
        .lock()
        .unwrap()
        .as_ref()
        .map(|k| k.lagring(fil.into(), behold));
    std::thread::spawn(move || {
        let melding = match svar.and_then(|rx| rx.recv().ok()) {
            Some(Ok(())) if behold => "Tilgjengelig uten nett.".to_string(),
            Some(Ok(())) => {
                "Lokal plass frigjort. Filene ligger fortsatt i Skjold Drive.".to_string()
            }
            Some(Err(e)) => e,
            None => "Åpne Skjold Drive og logg inn før du endrer lokal lagring.".to_string(),
        };
        let _ = app
            .notification()
            .builder()
            .title("Skjold Drive")
            .body(melding)
            .show();
    });
    true
}

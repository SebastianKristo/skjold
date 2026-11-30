//! Kopi av drive/desktop/src-tauri/src/nokkelring.rs, med Kontor sin tjeneste i nøkkelringen.
//! Tokenet lagres i systemets nøkkelring (Nøkkelring på Mac, Legitimasjonsbehandling på Windows), aldri i klartekst.

const TJENESTE: &str = "no.kristo.skjold.kontor";

fn konto(server: &str, bruker: &str) -> String {
    format!("{bruker}@{server}")
}

fn oppforing(server: &str, bruker: &str) -> Option<keyring::Entry> {
    keyring::Entry::new(TJENESTE, &konto(server, bruker)).ok()
}

pub fn hent(server: &str, bruker: &str) -> Option<String> {
    if server.is_empty() {
        return None;
    }
    oppforing(server, bruker)?.get_password().ok().filter(|t| !t.is_empty())
}

pub fn lagre(server: &str, bruker: &str, token: &str) -> Result<(), String> {
    oppforing(server, bruker)
        .ok_or("Fant ikke nøkkelringen")?
        .set_password(token)
        .map_err(|e| format!("Kunne ikke lagre innloggingen i nøkkelringen: {e}"))
}

pub fn slett(server: &str, bruker: &str) {
    if let Some(e) = oppforing(server, bruker) {
        let _ = e.delete_credential();
    }
}

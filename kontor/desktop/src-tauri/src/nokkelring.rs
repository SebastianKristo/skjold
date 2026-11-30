//! Kopi av drive/desktop/src-tauri/src/nokkelring.rs. Tjenesten i nøkkelringen er programmets identifier
//! (no.kristo.skjold.dokument …), så Skjold Dokument, Regneark, Presentasjon og Kontor har hver sin innlogging.
//! Tokenet lagres i systemets nøkkelring (Nøkkelring på Mac, Legitimasjonsbehandling på Windows), aldri i klartekst.

fn konto(server: &str, bruker: &str) -> String {
    format!("{bruker}@{server}")
}

fn oppforing(tjeneste: &str, server: &str, bruker: &str) -> Option<keyring::Entry> {
    keyring::Entry::new(tjeneste, &konto(server, bruker)).ok()
}

pub fn hent(tjeneste: &str, server: &str, bruker: &str) -> Option<String> {
    if server.is_empty() {
        return None;
    }
    oppforing(tjeneste, server, bruker)?.get_password().ok().filter(|t| !t.is_empty())
}

pub fn lagre(tjeneste: &str, server: &str, bruker: &str, token: &str) -> Result<(), String> {
    oppforing(tjeneste, server, bruker)
        .ok_or("Fant ikke nøkkelringen")?
        .set_password(token)
        .map_err(|e| format!("Kunne ikke lagre innloggingen i nøkkelringen: {e}"))
}

pub fn slett(tjeneste: &str, server: &str, bruker: &str) {
    if let Some(e) = oppforing(tjeneste, server, bruker) {
        let _ = e.delete_credential();
    }
}

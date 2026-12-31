//! Kjøres på synktråden, aldri parallelt med en synkrunde.
use crate::{
    api::{sha256_fil, ApiFeil},
    motor::Motor,
    plan::under,
    skann::{mtime_ms, relativ},
    sky,
};
use std::{
    collections::HashMap,
    io,
    path::{Path, PathBuf},
};

#[derive(Debug)]
pub struct Valg {
    pub fil: PathBuf,
    pub behold: bool,
}

impl Motor {
    pub(crate) fn lagringsvalg(&mut self, valg: Valg) -> Result<(), ApiFeil> {
        let rot = self.oppsett.rot.canonicalize()?;
        let valgt = valg.fil.canonicalize()?;
        let sti = relativ(&rot, &valgt)
            .filter(|s| s != "/")
            .ok_or_else(|| io::Error::other("Velg en fil eller undermappe i Skjold Drive."))?;
        if !self.synk_en_gang()?.feil.is_empty() {
            return Err(
                io::Error::other("Vent til endringene er synkronisert og prøv igjen.").into(),
            );
        }
        let alle = self.db.alle().map_err(io::Error::other)?;
        if !alle.contains_key(&sti) {
            return Err(io::Error::other("Elementet er ikke synkronisert.").into());
        }
        let mut mapper = HashMap::new();
        let mut antall = 0;
        for (navn, g) in alle.iter().filter(|(n, _)| under(n, &sti)) {
            let p = crate::skann::disksti(&rot, navn);
            if !p.canonicalize()?.starts_with(&valgt) || p.symlink_metadata()?.is_symlink() {
                return Err(io::Error::other("Ugyldig mål i synkmappen.").into());
            }
            let m = p.metadata()?;
            if g.mappe != m.is_dir()
                || (!g.mappe && (m.len() != g.storrelse || mtime_ms(&m) != g.mtime))
            {
                return Err(
                    io::Error::other("Filen er endret. Vent til neste synkronisering.").into(),
                );
            }
            if !g.mappe && !sky::kun_sky(&m) {
                // Støtter også ordinære lokale filer fra før oppgraderingen.
                let forelder = Path::new(navn)
                    .parent()
                    .and_then(Path::to_str)
                    .unwrap_or("/");
                if !mapper.contains_key(forelder) {
                    mapper.insert(forelder.to_string(), self.api.liste(forelder)?);
                }
                let e = mapper[forelder]
                    .iter()
                    .find(|e| e.path == *navn && e.etag == g.etag && e.size == m.len())
                    .ok_or(ApiFeil::Konflikt)?;
                if sha256_fil(&p)? != g.etag || p.metadata()?.modified()? != m.modified()? {
                    return Err(ApiFeil::Konflikt);
                }
                if !sky::plassholder_finnes(&m) {
                    sky::lastet_opp(&p, e)?;
                }
            }
            sky::lagring(&p, valg.behold, g.mappe, &g.etag)?;
            antall += 1;
        }
        log::info!("Endret lokal lagring for {antall} elementer");
        Ok(())
    }
}

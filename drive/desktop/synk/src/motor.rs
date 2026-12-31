//! Synk-motoren: henter endringer fra serveren, skanner disken, planlegger og utfører. Kjører i egen tråd, vekkes
//! av long-poll mot `/api/changes/wait`, av `notify` (lokale endringer, med debounce) og av en fast klokke.

use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicI64, Ordering};
use std::sync::mpsc::{channel, Receiver, RecvTimeoutError, Sender};
use std::sync::Arc;
use std::thread::JoinHandle;
use std::time::{Duration, Instant};

use serde::Serialize;

use crate::api::{sha256_fil, Api, ApiFeil};
use crate::ignorer::{ignorer_sti, ignorer_navn, TEMP_PREFIKS};
use crate::konflikt::{dagens_dato, konfliktsti};
use crate::modell::{Endring, Entry, Grunnlag};
use crate::plan::{planlegg, Handling, Inndata};
use crate::skann::{disksti, lokal_fra, mtime_ms, relativ, skann};
use crate::tilstand::Tilstand;

#[derive(Debug, Clone)]
pub struct Oppsett {
    /// Skjold Drive-mappen på disken.
    pub rot: PathBuf,
    /// Navnet på denne maskinen (står i konfliktnavn).
    pub enhet: String,
    /// Mapper som er valgt bort (selektiv synk), f.eks. «/Film».
    pub utelatt: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(tag = "tilstand", rename_all = "snake_case")]
pub enum Status {
    Starter,
    Synkronisert,
    Synker { filer: usize },
    Pause,
    Frakoblet { melding: String },
    Feil { melding: String },
    Utlogget,
}

impl Status {
    /// Teksten i menylinjen.
    pub fn tekst(&self) -> String {
        match self {
            Status::Starter => "Starter …".into(),
            Status::Synkronisert => "Synkronisert".into(),
            Status::Synker { filer: 1 } => "Synker 1 fil".into(),
            Status::Synker { filer } => format!("Synker {filer} filer"),
            Status::Pause => "Synken er satt på pause".into(),
            Status::Frakoblet { .. } => "Frakoblet – prøver igjen".into(),
            Status::Feil { melding } => format!("Feil: {melding}"),
            Status::Utlogget => "Logget ut – logg inn på nytt".into(),
        }
    }
}

/// Det motoren forteller programmet.
pub trait Hendelser: Send + Sync {
    fn status(&self, s: &Status);
    /// En konfliktkopi er laget (`kopi` er stien til den lokale versjonen).
    fn konflikt(&self, _sti: &str, _kopi: &str) {}
}

#[derive(Debug, Default, Clone, PartialEq)]
pub struct Oppsummering {
    pub lastet_ned: usize,
    pub lastet_opp: usize,
    pub slettet: usize,
    pub konflikter: usize,
    pub feil: Vec<String>,
}

pub struct Motor {
    #[cfg(windows)]
    sky: Option<crate::sky::Sky>,
    #[cfg(windows)]
    skykonto: Option<String>,
    #[cfg(windows)]
    frigjort: std::collections::HashSet<String>,
    pub api: Api,
    pub db: Tilstand,
    pub oppsett: Oppsett,
    hendelser: Arc<dyn Hendelser>,
    /// Siste lagrede cursor, delt med long-poll-tråden.
    pub cursor: Arc<AtomicI64>,
}

impl Motor {
    pub fn ny(api: Api, db: Tilstand, oppsett: Oppsett, hendelser: Arc<dyn Hendelser>) -> Self {
        let c = db.cursor();
        Self {
            #[cfg(windows)]
            sky: None,
            #[cfg(windows)]
            skykonto: None,
            #[cfg(windows)]
            frigjort: Default::default(),
            api, db, oppsett, hendelser, cursor: Arc::new(AtomicI64::new(c)) }
    }

    #[cfg(windows)]
    pub fn med_skyfiler(mut self, bruker: String) -> Self {
        self.skykonto = Some(bruker);
        self
    }

    fn disk(&self, sti: &str) -> PathBuf {
        disksti(&self.oppsett.rot, sti)
    }

    /// Én hel runde. Feiler bare på feil som stopper hele runden (nett, innlogging, manglende mappe).
    pub fn synk_en_gang(&mut self) -> Result<Oppsummering, ApiFeil> {
        let mut sum = Oppsummering::default();
        for _ in 0..2 {
            let full_igjen = self.runde(&mut sum)?;
            if !full_igjen {
                break;
            }
            self.db.sett_cursor(0).ok();
        }
        Ok(sum)
    }

    fn runde(&mut self, sum: &mut Oppsummering) -> Result<bool, ApiFeil> {
        let rot = self.oppsett.rot.clone();
        let grunnlag = self.db.alle().map_err(db_feil)?;
        if !rot.is_dir() {
            #[cfg(windows)]
            { self.sky = None; }
            if grunnlag.is_empty() {
                std::fs::create_dir_all(&rot)?;
            } else {
                // Aldri tolk en manglende mappe (f.eks. en frakoblet disk) som at alt er slettet.
                return Err(ApiFeil::Io(std::io::Error::new(std::io::ErrorKind::NotFound, format!("Finner ikke mappen {}", rot.display()))));
            }
        }

        // Stopp ved registreringsfeil. Aldri fall tilbake til å hente hele kontoen.
        #[cfg(windows)]
        if let (Some(bruker), None) = (&self.skykonto, &self.sky) {
            self.sky = Some(crate::sky::Sky::koble(&rot, bruker, &self.api)?);
        }

        // 1. Endringer fra serveren.
        let start = self.db.cursor();
        let mut full = start == 0;
        let mut cursor = start;
        let mut endringer: Vec<Endring> = Vec::new();
        loop {
            let r = self.api.endringer(cursor)?;
            if r.reset {
                // Serveren kjente ikke cursoren vår (f.eks. databasen er gjenopprettet): svaret er hele treet.
                log::info!("serveren kjente ikke cursor {cursor}; full synk");
                full = true;
                endringer.clear();
            }
            endringer.extend(r.changes);
            let ferdig = !r.more || r.cursor == cursor;
            cursor = r.cursor;
            if ferdig {
                break;
            }
        }

        // 2. Disken nå, og planen.
        // Bortvalgte mapper skannes også, så planen kan fjerne lokale kopier av dem.
        #[cfg(not(windows))]
        let lokalt = skann(&rot, &[])?;
        #[cfg(windows)]
        let mut valg = crate::sky::Filvalg::default();
        #[cfg(windows)]
        let lokalt = crate::skann::skann_med(&rot, &[], |p| std::fs::read_dir(p), |sti, m| {
            if self.sky.is_some() && grunnlag.contains_key(sti) {
                valg.observer(sti, m, &self.frigjort);
            }
        })?;
        let plan = planlegg(Inndata { grunnlag: &grunnlag, lokalt: &lokalt, endringer: &endringer, utelatt: &self.oppsett.utelatt, full });
        let mut igjen = plan.iter().filter(|h| h.er_overforing()).count();
        self.hendelser.status(&if igjen > 0 { Status::Synker { filer: igjen } } else { Status::Synkronisert });

        // 3. Utfør.
        let mut full_igjen = false;
        let mut alt_ok = true;
        for h in plan {
            if matches!(h, Handling::FullSynk) {
                full_igjen = true;
                continue;
            }
            let overforing = h.er_overforing();
            match self.utfor(&h, sum) {
                Ok(()) => {}
                Err(e) if matches!(e, ApiFeil::Uautorisert) || e.forbigaende() => return Err(e),
                Err(e) => {
                    log::warn!("{}: {e}", h.sti());
                    sum.feil.push(format!("{}: {e}", h.sti()));
                    alt_ok = false;
                }
            }
            if overforing {
                igjen = igjen.saturating_sub(1);
                if igjen > 0 {
                    self.hendelser.status(&Status::Synker { filer: igjen });
                }
            }
        }

        #[cfg(windows)]
        if alt_ok && !full_igjen && self.sky.is_some() {
            // Explorer endrer PINNED/UNPINNED. Vent til opplastinger er fullført.
            for (sti, behold) in valg.oppgaver {
                let p = self.disk(&sti);
                let Some(g) = self.db.hent(&sti).map_err(db_feil)? else { continue };
                if !self.uendret_lokalt(&sti)? { continue; }
                if let Err(e) = crate::sky::utfor_valg(&p, behold, &g.etag) {
                    valg.frigjort.remove(&sti);
                    sum.feil.push(format!("{sti}: {e}"));
                }
            }
            self.frigjort = valg.frigjort;
            for sti in valg.mapper {
                if let Err(e) = crate::sky::klargjor_mappe(&self.disk(&sti)) {
                    log::warn!("Kunne ikke klargjøre mappe i Filutforsker: {e}");
                }
            }
        }

        // 4. Lagre cursor bare når alt gikk bra, så det som feilet prøves igjen neste runde.
        if alt_ok && !full_igjen {
            self.db.sett_cursor(cursor).map_err(db_feil)?;
            self.cursor.store(cursor, Ordering::Relaxed);
        }
        Ok(full_igjen)
    }

    fn utfor(&mut self, h: &Handling, sum: &mut Oppsummering) -> Result<(), ApiFeil> {
        match h {
            Handling::FlyttLokal { fra, til } => {
                let (a, b) = (self.disk(fra), self.disk(til));
                if let Some(p) = b.parent() {
                    std::fs::create_dir_all(p)?;
                }
                std::fs::rename(&a, &b)?;
                self.db.flytt(fra, til).map_err(db_feil)?;
            }
            Handling::LagLokalMappe { sti, etag } => {
                std::fs::create_dir_all(self.disk(sti))?;
                self.lagre_mappe(sti, etag)?;
                #[cfg(windows)]
                if self.sky.is_some() { crate::sky::klargjor_mappe(&self.disk(sti))?; }
                #[cfg(windows)]
                if self.sky.is_some() && self.disk(sti).parent().is_some_and(crate::sky::festet) {
                    crate::sky::lagring(&self.disk(sti), true, true, "")?;
                }
            }
            Handling::LagMappeServer { sti } => {
                let e = self.api.lag_mappe(sti)?;
                self.lagre_mappe(sti, &e.map(|e| e.etag).unwrap_or_default())?;
            }
            Handling::FlyttServer { fra, til } => match self.flytt_pa_server(fra, til) {
                Ok(e) => {
                    self.db.flytt(fra, til).map_err(db_feil)?;
                    let m = std::fs::metadata(self.disk(til))?;
                    let gammel = self.db.hent(til).map_err(db_feil)?;
                    let etag = e.map(|e| e.etag).filter(|t| !t.is_empty()).or(gammel.map(|g| g.etag)).unwrap_or_default();
                    self.db.lagre(&Grunnlag { sti: til.clone(), mappe: false, etag, mtime: mtime_ms(&m), storrelse: m.len() }).map_err(db_feil)?;
                }
                Err(ApiFeil::IkkeFunnet) => {
                    self.db.glem(fra).map_err(db_feil)?;
                    self.last_opp(til, None, sum)?;
                }
                Err(e) => return Err(e),
            },
            Handling::LastNed { sti, entry } => self.last_ned(sti, Some(entry), sum)?,
            Handling::LastOpp { sti, if_match } => self.last_opp(sti, if_match.as_deref(), sum)?,
            Handling::Konflikt { sti, entry } => self.konflikt(sti, entry, sum)?,
            Handling::Registrer { sti, entry } => {
                let m = std::fs::metadata(self.disk(sti))?;
                let l = lokal_fra(sti, &m);
                self.db.lagre(&Grunnlag { sti: sti.clone(), mappe: l.mappe, etag: entry.etag.clone(), mtime: l.mtime, storrelse: l.storrelse }).map_err(db_feil)?;
            }
            Handling::SlettServer { sti, .. } => {
                self.api.slett(sti)?;
                self.db.glem(sti).map_err(db_feil)?;
                sum.slettet += 1;
            }
            Handling::SlettLokal { sti, mappe } => {
                if self.fjern_lokalt(sti, *mappe)? {
                    sum.slettet += 1;
                }
                self.db.glem(sti).map_err(db_feil)?;
            }
            Handling::FjernLokalKopi { sti, mappe } => {
                self.fjern_lokalt(sti, *mappe)?;
                self.db.glem(sti).map_err(db_feil)?;
            }
            Handling::Glem { sti } => self.db.glem(sti).map_err(db_feil)?,
            Handling::FullSynk => {}
        }
        Ok(())
    }

    /// Nytt navn i samme mappe går med `POST /api/files/rename`, ellers `POST /api/files/move`.
    fn flytt_pa_server(&self, fra: &str, til: &str) -> Result<Option<Entry>, ApiFeil> {
        let mappe = |s: &str| s.rsplit_once('/').map(|x| x.0.to_string()).unwrap_or_default();
        match til.rsplit_once('/') {
            Some((_, navn)) if mappe(fra) == mappe(til) && !navn.is_empty() => self.api.gi_nytt_navn(fra, navn),
            _ => self.api.flytt(fra, til),
        }
    }

    fn lagre_mappe(&self, sti: &str, etag: &str) -> Result<(), ApiFeil> {
        self.db.lagre(&Grunnlag { sti: sti.to_string(), mappe: true, etag: etag.to_string(), mtime: 0, storrelse: 0 }).map_err(db_feil)
    }

    /// Sant når filen på disken er slik den var ved forrige synk (eller fortsatt mangler når den manglet).
    fn uendret_lokalt(&self, sti: &str) -> Result<bool, ApiFeil> {
        let g = self.db.hent(sti).map_err(db_feil)?;
        let m = std::fs::metadata(self.disk(sti)).ok();
        Ok(match (g, m) {
            (None, None) => true,
            (Some(g), Some(m)) => g.mappe == m.is_dir() && (m.is_dir() || (g.mtime == mtime_ms(&m) && g.storrelse == m.len())),
            _ => false,
        })
    }

    /// Fjerner en fil (eller en tom mappe) lokalt. Endrede filer røres ikke: de lastes opp som nye neste runde.
    fn fjern_lokalt(&self, sti: &str, mappe: bool) -> Result<bool, ApiFeil> {
        let p = self.disk(sti);
        if mappe {
            // Bare systemfiler igjen? Da kan mappen fjernes.
            if let Ok(les) = std::fs::read_dir(&p) {
                let mut tom = true;
                for e in les.flatten() {
                    if ignorer_navn(&e.file_name().to_string_lossy()) && e.file_type().map(|t| t.is_file()).unwrap_or(false) {
                        let _ = std::fs::remove_file(e.path());
                    } else {
                        tom = false;
                    }
                }
                if tom {
                    std::fs::remove_dir(&p)?;
                    return Ok(true);
                }
            }
            return Ok(false);
        }
        if !self.uendret_lokalt(sti)? {
            return Ok(false);
        }
        match std::fs::remove_file(&p) {
            Ok(()) => Ok(true),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(false),
            Err(e) => Err(e.into()),
        }
    }

    /// Laster ned til en midlertidig fil i samme mappe og flytter den på plass (atomisk).
    fn last_ned(&mut self, sti: &str, entry: Option<&Entry>, sum: &mut Oppsummering) -> Result<(), ApiFeil> {
        let mal = self.disk(sti);
        let mappe = mal.parent().map(Path::to_path_buf).unwrap_or_else(|| self.oppsett.rot.clone());
        std::fs::create_dir_all(&mappe)?;
        #[cfg(windows)]
        if let (Some(_), Some(e)) = (&self.sky, entry) {
            let finnes = match std::fs::metadata(&mal) {
                Ok(m) => Some(m),
                Err(err) if err.kind() == std::io::ErrorKind::NotFound => None,
                Err(err) => return Err(err.into()),
            };
            // Oppdater bare skyfiler her. Eksisterende lokale kopier skal fortsatt virke uten nett.
            if finnes.as_ref().is_none_or(crate::sky::kun_sky) {
                let fest = finnes.is_none() && crate::sky::festet(&mappe);
                crate::sky::plassholder(&mal, e, finnes.is_some())?;
                if fest { crate::sky::lagring(&mal, true, false, &e.etag)?; }
                let m = std::fs::metadata(&mal)?;
                self.db.lagre(&Grunnlag { sti: sti.into(), mappe: false, etag: e.etag.clone(),
                    mtime: mtime_ms(&m), storrelse: m.len() }).map_err(db_feil)?;
                return Ok(());
            }
        }
        let tmp = mappe.join(format!("{TEMP_PREFIKS}{}.nedlasting", tilfeldig_navn()));
        let resultat = (|| -> Result<(), ApiFeil> {
            let mut f = std::fs::File::create(&tmp)?;
            self.api.last_ned(sti, &mut f)?;
            f.sync_all()?;
            Ok(())
        })();
        if let Err(e) = resultat {
            let _ = std::fs::remove_file(&tmp);
            return Err(e);
        }
        // Ble filen endret lokalt mens vi lastet ned? Da tas den vare på som konfliktkopi.
        if !self.uendret_lokalt(sti)? && mal.is_file() {
            self.lag_konfliktkopi(sti, sum)?;
        }
        if let Some(e) = entry {
            if e.mtime > 0 {
                let _ = filetime::set_file_mtime(&tmp, filetime::FileTime::from_unix_time(e.mtime.div_euclid(1000), (e.mtime.rem_euclid(1000) * 1_000_000) as u32));
            }
        }
        if mal.is_dir() {
            let _ = std::fs::remove_file(&tmp);
            return Err(ApiFeil::Io(std::io::Error::new(std::io::ErrorKind::AlreadyExists, "en mappe har samme navn")));
        }
        #[cfg(windows)]
        let fest = self.sky.is_some() && crate::sky::festet(&mal);
        std::fs::rename(&tmp, &mal)?;
        #[cfg(windows)]
        if let (Some(_), Some(e)) = (&self.sky, entry) {
            crate::sky::lastet_opp(&mal, e)?;
            if fest { crate::sky::lagring(&mal, true, false, &e.etag)?; }
        }
        let m = std::fs::metadata(&mal)?;
        let etag = match entry.map(|e| e.etag.clone()).filter(|t| !t.is_empty()) {
            Some(t) => t,
            None => sha256_fil(&mal)?,
        };
        self.db.lagre(&Grunnlag { sti: sti.to_string(), mappe: false, etag, mtime: mtime_ms(&m), storrelse: m.len() }).map_err(db_feil)?;
        sum.lastet_ned += 1;
        Ok(())
    }

    fn last_opp(&mut self, sti: &str, if_match: Option<&str>, sum: &mut Oppsummering) -> Result<(), ApiFeil> {
        let p = self.disk(sti);
        let m = match std::fs::metadata(&p) {
            Ok(m) => m,
            // Borte siden skanningen; tas neste runde.
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(()),
            Err(e) => return Err(e.into()),
        };
        #[cfg(windows)]
        if self.sky.is_some() && crate::sky::kun_sky(&m) {
            return Err(ApiFeil::Format("Skyfilen må synkroniseres før opplasting".into()));
        }
        let mtime = mtime_ms(&m);
        let mut svar = self.api.last_opp(sti, &p, mtime, if_match);
        if matches!(&svar, Err(ApiFeil::IkkeFunnet) | Err(ApiFeil::Status(409, _))) {
            // Mappen mangler på serveren: lag den og prøv igjen.
            self.lag_foreldre_pa_server(sti)?;
            svar = self.api.last_opp(sti, &p, mtime, if_match);
        }
        match svar {
            Ok(e) => {
                #[cfg(windows)]
                if self.sky.is_some() {
                    let etter = p.metadata()?;
                    if etter.len() == m.len() && etter.modified()? == m.modified()? {
                        if let Err(err) = crate::sky::lastet_opp(&p, &e) {
                            log::warn!("Filen er lastet opp, men Windows kunne ikke sette skystatus: {err}");
                        }
                    }
                }
                let etag = if e.etag.is_empty() { sha256_fil(&p)? } else { e.etag };
                self.db.lagre(&Grunnlag { sti: sti.to_string(), mappe: false, etag, mtime, storrelse: m.len() }).map_err(db_feil)?;
                sum.lastet_opp += 1;
                Ok(())
            }
            Err(ApiFeil::Konflikt) => {
                // Endret på serveren siden forrige synk: vår versjon blir konfliktkopi, serverens får navnet.
                self.lag_konfliktkopi(sti, sum)?;
                self.last_ned(sti, None, sum)
            }
            Err(e) => Err(e),
        }
    }

    fn lag_foreldre_pa_server(&self, sti: &str) -> Result<(), ApiFeil> {
        let deler: Vec<&str> = sti.split('/').filter(|d| !d.is_empty()).collect();
        let mut s = String::new();
        for d in &deler[..deler.len().saturating_sub(1)] {
            s.push('/');
            s.push_str(d);
            self.api.lag_mappe(&s)?;
        }
        Ok(())
    }

    fn konflikt(&mut self, sti: &str, entry: &Entry, sum: &mut Oppsummering) -> Result<(), ApiFeil> {
        let p = self.disk(sti);
        let m = std::fs::metadata(&p)?;
        #[cfg(windows)]
        if self.sky.is_some() && crate::sky::kun_sky(&m) && !entry.er_mappe() {
            return self.last_ned(sti, Some(entry), sum);
        }
        if m.is_file() && !entry.er_mappe() && sha256_fil(&p)? == entry.etag {
            // Samme innhold begge steder: ingen konflikt.
            self.db.lagre(&Grunnlag { sti: sti.to_string(), mappe: false, etag: entry.etag.clone(), mtime: mtime_ms(&m), storrelse: m.len() }).map_err(db_feil)?;
            return Ok(());
        }
        self.lag_konfliktkopi(sti, sum)?;
        if entry.er_mappe() {
            std::fs::create_dir_all(&p)?;
            self.lagre_mappe(sti, &entry.etag)
        } else {
            self.last_ned(sti, Some(entry), sum)
        }
    }

    /// Gir den lokale versjonen konfliktnavnet og laster den opp som ny fil. Mapper lastes opp neste runde.
    fn lag_konfliktkopi(&mut self, sti: &str, sum: &mut Oppsummering) -> Result<String, ApiFeil> {
        let dato = dagens_dato();
        let rot = self.oppsett.rot.clone();
        let kopi = konfliktsti(sti, &self.oppsett.enhet, &dato, |k| disksti(&rot, k).exists() || self.db.hent(k).ok().flatten().is_some());
        let (a, b) = (self.disk(sti), self.disk(&kopi));
        std::fs::rename(&a, &b)?;
        self.db.glem(sti).map_err(db_feil)?;
        sum.konflikter += 1;
        if b.is_file() {
            self.last_opp(&kopi, None, sum)?;
        }
        self.hendelser.konflikt(sti, &kopi);
        Ok(kopi)
    }
}

fn db_feil(e: rusqlite::Error) -> ApiFeil {
    ApiFeil::Io(std::io::Error::other(format!("lokal database: {e}")))
}

fn tilfeldig_navn() -> String {
    use rand::Rng;
    let n: u64 = rand::thread_rng().gen();
    format!("{n:016x}")
}

// ---------- kjøring i bakgrunnen ----------

#[derive(Debug)]
pub enum Signal {
    Lokal,
    Fjern,
    SynkNa,
    #[cfg(windows)]
    Lagring(crate::lagring::Valg, Sender<Result<(), String>>),
    Pause(bool),
    Stopp,
}

/// Håndtaket programmet holder på: styr motoren som kjører i egen tråd.
pub struct Kjorer {
    tx: Sender<Signal>,
    stopp: Arc<AtomicBool>,
    pause: Arc<AtomicBool>,
    trad: Option<JoinHandle<()>>,
}

impl Kjorer {
    pub fn pause(&self, p: bool) {
        self.pause.store(p, Ordering::Relaxed);
        let _ = self.tx.send(Signal::Pause(p));
    }
    pub fn er_pauset(&self) -> bool {
        self.pause.load(Ordering::Relaxed)
    }
    pub fn synk_na(&self) {
        let _ = self.tx.send(Signal::SynkNa);
    }
    #[cfg(windows)]
    pub fn lagring(&self, fil: PathBuf, behold: bool) -> Receiver<Result<(), String>> {
        let (tx, rx) = channel();
        let _ = self.tx.send(Signal::Lagring(crate::lagring::Valg { fil, behold }, tx));
        rx
    }
    pub fn stopp(mut self) {
        self.stopp.store(true, Ordering::Relaxed);
        let _ = self.tx.send(Signal::Stopp);
        if let Some(t) = self.trad.take() {
            // Long-poll-tråden kan henge i opptil et minutt; vi venter bare på motoren.
            let _ = t.join();
        }
    }
}

/// Hvor lenge det må være stille på disken før en runde starter.
const DEBOUNCE: Duration = Duration::from_millis(1500);
/// Hvor lenge serveren skal holde long-poll-kallet åpent (serveren venter høyst 55 s; klienten venter 75 s).
const LONG_POLL_S: u64 = 50;
/// Full runde med jevne mellomrom, også når ingenting har sagt fra.
const KLOKKE: Duration = Duration::from_secs(10 * 60);

pub fn start(mut motor: Motor, pauset: bool) -> Kjorer {
    let (tx, rx) = channel::<Signal>();
    let stopp = Arc::new(AtomicBool::new(false));
    let pause = Arc::new(AtomicBool::new(pauset));

    // Long-poll mot serveren.
    {
        let (api, tx, stopp, pause, cursor) = (motor.api.clone(), tx.clone(), stopp.clone(), pause.clone(), motor.cursor.clone());
        std::thread::Builder::new()
            .name("skjold-drive-longpoll".into())
            .spawn(move || {
                let mut vent = Duration::from_secs(2);
                while !stopp.load(Ordering::Relaxed) {
                    if pause.load(Ordering::Relaxed) {
                        std::thread::sleep(Duration::from_secs(2));
                        continue;
                    }
                    let t0 = Instant::now();
                    match api.vent_pa_endringer(cursor.load(Ordering::Relaxed), LONG_POLL_S) {
                        Ok((false, _)) => vent = Duration::from_secs(2),
                        Ok((true, _)) => {
                            vent = Duration::from_secs(2);
                            if tx.send(Signal::Fjern).is_err() {
                                break;
                            }
                            // Aldri oftere enn hvert andre sekund.
                            if let Some(rest) = Duration::from_secs(2).checked_sub(t0.elapsed()) {
                                std::thread::sleep(rest);
                            }
                        }
                        Err(_) => {
                            std::thread::sleep(vent);
                            vent = (vent * 2).min(Duration::from_secs(60));
                        }
                    }
                }
            })
            .ok();
    }

    let trad = {
        let (tx, stopp, pause) = (tx.clone(), stopp.clone(), pause.clone());
        std::thread::Builder::new()
            .name("skjold-drive-synk".into())
            .spawn(move || kjor(&mut motor, rx, tx, stopp, pause))
            .ok()
    };
    Kjorer { tx, stopp, pause, trad }
}

fn kjor(motor: &mut Motor, rx: Receiver<Signal>, tx: Sender<Signal>, stopp: Arc<AtomicBool>, pause: Arc<AtomicBool>) {
    // Opprett bare en ny synkmappe uten tidligere filer. En frakoblet disk
    // må aldri bli erstattet med en tom mappe før runde() ser den.
    if !motor.oppsett.rot.is_dir() && motor.db.alle().is_ok_and(|r| r.is_empty()) {
        let _ = std::fs::create_dir_all(&motor.oppsett.rot);
    }
    // Lokale endringer. Watcheren må leve like lenge som løkka.
    let rot = motor.oppsett.rot.clone();
    let overvåk = || {
        use notify::{RecursiveMode, Watcher};
        let tx = tx.clone();
        let rot2 = rot.clone();
        let w = notify::recommended_watcher(move |res: notify::Result<notify::Event>| {
            if let Ok(ev) = res {
                let relevant = ev.paths.iter().any(|p| relativ(&rot2, p).map(|s| !ignorer_sti(&s)).unwrap_or(false));
                if relevant {
                    let _ = tx.send(Signal::Lokal);
                }
            }
        });
        match w {
            Ok(mut w) => {
                if let Err(e) = w.watch(&rot, RecursiveMode::Recursive) {
                    log::warn!("kan ikke følge med på {}: {e}", rot.display());
                    return None;
                }
                Some(w)
            }
            Err(e) => {
                log::warn!("ingen filovervåking: {e}");
                None
            }
        }
    };

    let mut watcher = overvåk();
    let hendelser = motor.hendelser.clone();
    #[cfg(windows)]
    let mut valg = std::collections::VecDeque::<(crate::lagring::Valg, Sender<Result<(), String>>)>::new();
    let mut skitten = true;
    let mut neste_forsok = Duration::from_secs(5);
    let mut vent = KLOKKE;
    if pause.load(Ordering::Relaxed) {
        hendelser.status(&Status::Pause);
    }
    loop {
        if stopp.load(Ordering::Relaxed) {
            return;
        }
        #[cfg(windows)]
        if let Some((v, svar)) = valg.pop_front() {
            let resultat = if pause.load(Ordering::Relaxed) {
                Err("Fortsett synkroniseringen før du endrer lokal lagring.".to_string())
            } else {
                motor.lagringsvalg(v).map_err(|e| e.to_string())
            };
            let _ = svar.send(resultat);
            skitten = true;
            continue;
        }
        if skitten && !pause.load(Ordering::Relaxed) {
            skitten = false;
            if !rot.is_dir() {
                watcher = None;
            } else if watcher.is_none() {
                watcher = overvåk();
            }
            match motor.synk_en_gang() {
                Ok(sum) => {
                    neste_forsok = Duration::from_secs(5);
                    vent = KLOKKE;
                    hendelser.status(&if sum.feil.is_empty() {
                        Status::Synkronisert
                    } else {
                        Status::Feil { melding: format!("{} filer kunne ikke synkes. Prøver igjen.", sum.feil.len()) }
                    });
                    if !sum.feil.is_empty() {
                        vent = Duration::from_secs(60);
                    }
                }
                Err(ApiFeil::Uautorisert) => {
                    hendelser.status(&Status::Utlogget);
                    vent = Duration::from_secs(3600);
                }
                Err(e) if e.forbigaende() => {
                    hendelser.status(&Status::Frakoblet { melding: e.to_string() });
                    vent = neste_forsok;
                    neste_forsok = (neste_forsok * 2).min(Duration::from_secs(300));
                }
                Err(e) => {
                    hendelser.status(&Status::Feil { melding: e.to_string() });
                    vent = Duration::from_secs(60);
                }
            }
        }
        match rx.recv_timeout(vent) {
            Ok(Signal::Stopp) => return,
            #[cfg(windows)]
            Ok(Signal::Lagring(v, svar)) => valg.push_back((v, svar)),
            Ok(Signal::Pause(p)) => {
                if p {
                    hendelser.status(&Status::Pause);
                } else {
                    skitten = true;
                }
            }
            Ok(Signal::Lokal) => {
                // Debounce: vent til det har vært stille en stund.
                let mut siste = Instant::now();
                while siste.elapsed() < DEBOUNCE {
                    match rx.recv_timeout(DEBOUNCE.saturating_sub(siste.elapsed())) {
                        Ok(Signal::Lokal) | Ok(Signal::Fjern) => siste = Instant::now(),
                        Ok(Signal::Stopp) => return,
                        Ok(Signal::Pause(p)) => {
                            pause.store(p, Ordering::Relaxed);
                            if p {
                                hendelser.status(&Status::Pause);
                            }
                        }
                        Ok(Signal::SynkNa) => break,
                        #[cfg(windows)]
                        Ok(Signal::Lagring(v, svar)) => { valg.push_back((v, svar)); break; }
                        Err(RecvTimeoutError::Timeout) => break,
                        Err(RecvTimeoutError::Disconnected) => return,
                    }
                }
                skitten = true;
            }
            Ok(Signal::Fjern) | Ok(Signal::SynkNa) => {
                // Slå sammen signaler som har hopet seg opp.
                while let Ok(s) = rx.try_recv() {
                    match s {
                        Signal::Stopp => return,
                        #[cfg(windows)]
                        Signal::Lagring(v, svar) => valg.push_back((v, svar)),
                        Signal::Pause(true) => hendelser.status(&Status::Pause),
                        _ => {}
                    }
                }
                skitten = true;
            }
            Err(RecvTimeoutError::Timeout) => skitten = true,
            Err(RecvTimeoutError::Disconnected) => return,
        }
    }
}

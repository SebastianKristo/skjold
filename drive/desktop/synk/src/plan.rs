//! Planleggingen: ut fra grunnlaget (forrige synk), disken nå og endringene fra serveren bestemmes hva som skal
//! gjøres. Ren logikk uten nett eller disk, så den kan testes grundig.
//!
//! Reglene per sti (G = grunnlag, L = lokalt nå, S = endring fra serveren):
//!
//! | G | L | S | Handling |
//! |---|---|---|---|
//! | – | – | ny/endret | last ned (eller lag mappe) |
//! | – | finnes | ingen/slettet | last opp (eller lag mappe på serveren) |
//! | – | finnes | ny | konflikt (motoren sjekker først om innholdet er likt) |
//! | finnes | uendret | endret | last ned |
//! | finnes | endret | ingen | last opp med `If-Match` |
//! | finnes | endret | endret | konflikt |
//! | finnes | borte | ingen | slett på serveren (til papirkurven) |
//! | finnes | borte | endret | last ned igjen (endringen på serveren vinner over slettingen) |
//! | finnes | uendret | slettet | slett lokalt |
//! | finnes | endret | slettet | last opp på nytt |
//! | finnes | borte | slettet | glem |

use std::collections::{BTreeMap, BTreeSet, HashMap};

use crate::ignorer::ignorer_sti;
use crate::modell::{Endring, Entry, Grunnlag, Lokal};

#[derive(Debug, Clone, PartialEq)]
pub enum Handling {
    /// Flytt/gi nytt navn lokalt fordi det ble gjort på serveren (sparer en ny nedlasting).
    FlyttLokal { fra: String, til: String },
    /// Lag mappen lokalt.
    LagLokalMappe { sti: String, etag: String },
    /// Lag mappen på serveren.
    LagMappeServer { sti: String },
    /// Flytt/gi nytt navn på serveren fordi det ble gjort lokalt.
    FlyttServer { fra: String, til: String },
    LastNed { sti: String, entry: Entry },
    /// `if_match` er etagen fra forrige synk. 412 fra serveren betyr konflikt.
    LastOpp { sti: String, if_match: Option<String> },
    /// Endret begge steder. Motoren sammenligner innholdet (sha256 = etag) før den lager en konfliktkopi.
    Konflikt { sti: String, entry: Entry },
    /// Likt begge steder (mapper); bare lagre grunnlaget.
    Registrer { sti: String, entry: Entry },
    /// Til serverens papirkurv.
    SlettServer { sti: String, mappe: bool },
    SlettLokal { sti: String, mappe: bool },
    /// Selektiv synk: fjern den lokale kopien, men behold filen på serveren.
    FjernLokalKopi { sti: String, mappe: bool },
    Glem { sti: String },
    /// Noe kunne ikke avgjøres ut fra endringene alene; hent hele treet på nytt (cursor=0).
    FullSynk,
}

impl Handling {
    pub fn sti(&self) -> &str {
        match self {
            Handling::FlyttLokal { til, .. } | Handling::FlyttServer { til, .. } => til,
            Handling::LagLokalMappe { sti, .. }
            | Handling::LagMappeServer { sti }
            | Handling::LastNed { sti, .. }
            | Handling::LastOpp { sti, .. }
            | Handling::Konflikt { sti, .. }
            | Handling::Registrer { sti, .. }
            | Handling::SlettServer { sti, .. }
            | Handling::SlettLokal { sti, .. }
            | Handling::FjernLokalKopi { sti, .. }
            | Handling::Glem { sti } => sti,
            Handling::FullSynk => "",
        }
    }

    /// Rekkefølgen handlingene utføres i: flytting, mapper, overføringer, sletting, opprydding.
    fn fase(&self) -> u8 {
        match self {
            Handling::FlyttLokal { .. } => 0,
            Handling::LagLokalMappe { .. } | Handling::LagMappeServer { .. } => 1,
            Handling::FlyttServer { .. } => 2,
            Handling::LastNed { .. } | Handling::LastOpp { .. } | Handling::Konflikt { .. } | Handling::Registrer { .. } => 3,
            Handling::SlettServer { .. } => 4,
            Handling::SlettLokal { .. } | Handling::FjernLokalKopi { .. } => 5,
            Handling::Glem { .. } => 6,
            Handling::FullSynk => 7,
        }
    }

    /// Teller som en filoverføring i statusen («synker n filer»).
    pub fn er_overforing(&self) -> bool {
        matches!(self, Handling::LastNed { .. } | Handling::LastOpp { .. } | Handling::Konflikt { .. })
    }
}

#[derive(Debug, Clone, PartialEq)]
enum Fjern {
    Oppdatert(Entry),
    Slettet,
}

/// Sant når `sti` er `mappe` eller ligger under den.
pub fn under(sti: &str, mappe: &str) -> bool {
    sti == mappe || (sti.len() > mappe.len() && sti.starts_with(mappe) && sti.as_bytes()[mappe.len()] == b'/')
}

fn strengt_under(sti: &str, mappe: &str) -> bool {
    sti != mappe && under(sti, mappe)
}

fn dybde(sti: &str) -> usize {
    sti.matches('/').count()
}

/// Sant når stien er valgt bort i selektiv synk.
pub fn er_utelatt(sti: &str, utelatt: &[String]) -> bool {
    utelatt.iter().any(|u| under(sti, u.trim_end_matches('/')))
}

fn flytt_prefiks<V>(kart: &mut BTreeMap<String, V>, fra: &str, til: &str) {
    let nokler: Vec<String> = kart.keys().filter(|k| under(k, fra)).cloned().collect();
    for k in nokler {
        if let Some(v) = kart.remove(&k) {
            kart.insert(format!("{til}{}", &k[fra.len()..]), v);
        }
    }
}

pub struct Inndata<'a> {
    pub grunnlag: &'a BTreeMap<String, Grunnlag>,
    pub lokalt: &'a BTreeMap<String, Lokal>,
    pub endringer: &'a [Endring],
    pub utelatt: &'a [String],
    /// Endringene er hele treet (cursor=0): det som ikke er med, finnes ikke lenger på serveren.
    pub full: bool,
}

pub fn planlegg(inn: Inndata) -> Vec<Handling> {
    let mut g = inn.grunnlag.clone();
    let mut l = inn.lokalt.clone();
    let mut fjern: BTreeMap<String, Fjern> = BTreeMap::new();
    let mut ut: Vec<Handling> = Vec::new();
    let mut full_synk = false;

    // 1. Slå sammen endringene fra serveren til én tilstand per sti (siste vinner).
    for e in inn.endringer {
        match e.op.as_str() {
            "delete" => slett_fjern(&mut fjern, &g, &e.path),
            "move" => {
                let til = e.path.clone();
                match &e.from_path {
                    Some(fra) if fra != &til => {
                        let kan_flytte_lokalt = g.contains_key(fra) && l.contains_key(fra) && !l.contains_key(&til) && !er_utelatt(fra, inn.utelatt) && !er_utelatt(&til, inn.utelatt);
                        if kan_flytte_lokalt {
                            ut.push(Handling::FlyttLokal { fra: fra.clone(), til: til.clone() });
                            flytt_prefiks(&mut g, fra, &til);
                            flytt_prefiks(&mut l, fra, &til);
                            flytt_prefiks(&mut fjern, fra, &til);
                        } else {
                            let hadde_barn = g.keys().any(|k| strengt_under(k, fra));
                            slett_fjern(&mut fjern, &g, fra);
                            if hadde_barn && e.entry.as_ref().map(|x| x.er_mappe()).unwrap_or(true) {
                                full_synk = true;
                            }
                        }
                    }
                    _ => {}
                }
                // `entry` er null når den er borte senere; da kommer en `delete` lenger ut i lista (v1.1).
                if let Some(entry) = &e.entry {
                    fjern.insert(til, Fjern::Oppdatert(entry.clone()));
                }
            }
            // upsert. `entry` er filen slik den er nå (v1.1), så den føres på stien den har nå: er den flyttet
            // senere (også sammen med en mappe over), stemmer stien, og en senere `delete` på den gamle stien
            // rører den ikke. Null betyr at den er borte senere, og at en `delete` kommer etterpå.
            _ => {
                if let Some(entry) = &e.entry {
                    let sti = if entry.path.is_empty() { e.path.clone() } else { entry.path.clone() };
                    fjern.insert(sti, Fjern::Oppdatert(entry.clone()));
                }
            }
        }
    }

    if inn.full {
        let mangler: Vec<String> = g.keys().filter(|k| !fjern.contains_key(*k)).cloned().collect();
        for k in mangler {
            fjern.insert(k, Fjern::Slettet);
        }
    }

    // 2. Avgjør hver sti.
    let mut stier: BTreeSet<String> = BTreeSet::new();
    stier.extend(g.keys().cloned());
    stier.extend(l.keys().cloned());
    stier.extend(fjern.keys().cloned());

    for sti in &stier {
        if sti == "/" || sti.is_empty() || ignorer_sti(sti) {
            continue;
        }
        let b = g.get(sti);
        let lo = l.get(sti);
        let r = fjern.get(sti);

        if er_utelatt(sti, inn.utelatt) {
            if let Some(b) = b {
                if let Some(lo) = lo {
                    ut.push(Handling::FjernLokalKopi { sti: sti.clone(), mappe: lo.mappe });
                }
                let _ = b;
                ut.push(Handling::Glem { sti: sti.clone() });
            }
            continue;
        }

        let lokal_endret = match (b, lo) {
            (Some(b), Some(lo)) => b.mappe != lo.mappe || (!lo.mappe && (b.mtime != lo.mtime || b.storrelse != lo.storrelse)),
            _ => false,
        };

        match (b, lo, r) {
            (None, None, None) | (None, None, Some(Fjern::Slettet)) => {}
            (None, None, Some(Fjern::Oppdatert(e))) => ut.push(ny_fra_server(sti, e)),
            (None, Some(lo), None) | (None, Some(lo), Some(Fjern::Slettet)) => ut.push(ny_lokalt(sti, lo)),
            (None, Some(lo), Some(Fjern::Oppdatert(e))) => {
                if lo.mappe && e.er_mappe() {
                    ut.push(Handling::Registrer { sti: sti.clone(), entry: e.clone() });
                } else {
                    ut.push(Handling::Konflikt { sti: sti.clone(), entry: e.clone() });
                }
            }
            (Some(b), None, None) => ut.push(Handling::SlettServer { sti: sti.clone(), mappe: b.mappe }),
            (Some(_), None, Some(Fjern::Slettet)) => ut.push(Handling::Glem { sti: sti.clone() }),
            (Some(b), None, Some(Fjern::Oppdatert(e))) => {
                if !e.er_mappe() && e.etag != b.etag {
                    ut.push(Handling::LastNed { sti: sti.clone(), entry: e.clone() });
                } else {
                    // Uendret på serveren (f.eks. ved full synk): slettingen lokalt gjelder.
                    ut.push(Handling::SlettServer { sti: sti.clone(), mappe: b.mappe });
                }
            }
            (Some(b), Some(lo), None) => {
                if lokal_endret {
                    if lo.mappe {
                        ut.push(Handling::LagMappeServer { sti: sti.clone() });
                    } else {
                        let if_match = if b.mappe { None } else { Some(b.etag.clone()) };
                        ut.push(Handling::LastOpp { sti: sti.clone(), if_match });
                    }
                }
            }
            (Some(_), Some(lo), Some(Fjern::Slettet)) => {
                if lokal_endret && !lo.mappe {
                    ut.push(Handling::LastOpp { sti: sti.clone(), if_match: None });
                } else {
                    ut.push(Handling::SlettLokal { sti: sti.clone(), mappe: lo.mappe });
                }
            }
            (Some(b), Some(lo), Some(Fjern::Oppdatert(e))) => {
                if lo.mappe && e.er_mappe() {
                    if e.etag != b.etag || !b.mappe {
                        ut.push(Handling::Registrer { sti: sti.clone(), entry: e.clone() });
                    }
                    continue;
                }
                let fjern_endret = e.etag != b.etag || e.er_mappe() != b.mappe;
                match (lokal_endret, fjern_endret) {
                    (false, false) => {}
                    (false, true) => ut.push(ny_fra_server(sti, e)),
                    (true, false) => ut.push(Handling::LastOpp { sti: sti.clone(), if_match: Some(b.etag.clone()) }),
                    (true, true) => ut.push(Handling::Konflikt { sti: sti.clone(), entry: e.clone() }),
                }
            }
        }
    }

    // 3. Navnebytte lokalt: én ny fil og én slettet fil med samme størrelse og endringstid blir en flytting.
    finn_navnebytter(&mut ut, &g, &l, &fjern);

    // 4. Mapper: ikke slett en mappe som får nytt innhold, og ikke slett barn av en mappe som slettes.
    rydd_mapper(&mut ut);

    if full_synk {
        ut.push(Handling::FullSynk);
    }

    // Stabil sortering: fase, så dybde (mapper ovenfra og ned; sletting nedenfra og opp).
    ut.sort_by(|a, b| {
        a.fase().cmp(&b.fase()).then_with(|| {
            let (da, db) = (dybde(a.sti()), dybde(b.sti()));
            match a.fase() {
                0 | 2 => std::cmp::Ordering::Equal,
                5 => db.cmp(&da),
                _ => da.cmp(&db),
            }
        })
    });
    ut
}

fn ny_fra_server(sti: &str, e: &Entry) -> Handling {
    if e.er_mappe() {
        Handling::LagLokalMappe { sti: sti.to_string(), etag: e.etag.clone() }
    } else {
        Handling::LastNed { sti: sti.to_string(), entry: e.clone() }
    }
}

fn ny_lokalt(sti: &str, lo: &Lokal) -> Handling {
    if lo.mappe {
        Handling::LagMappeServer { sti: sti.to_string() }
    } else {
        Handling::LastOpp { sti: sti.to_string(), if_match: None }
    }
}

fn slett_fjern(fjern: &mut BTreeMap<String, Fjern>, g: &BTreeMap<String, Grunnlag>, sti: &str) {
    for k in g.keys().filter(|k| under(k, sti)) {
        fjern.insert(k.clone(), Fjern::Slettet);
    }
    for v in fjern.iter_mut().filter(|(k, _)| under(k, sti)).map(|(_, v)| v) {
        *v = Fjern::Slettet;
    }
    fjern.insert(sti.to_string(), Fjern::Slettet);
}

fn finn_navnebytter(ut: &mut Vec<Handling>, g: &BTreeMap<String, Grunnlag>, l: &BTreeMap<String, Lokal>, fjern: &BTreeMap<String, Fjern>) {
    let mut nye: HashMap<(u64, i64), Vec<usize>> = HashMap::new();
    let mut borte: HashMap<(u64, i64), Vec<usize>> = HashMap::new();
    for (i, h) in ut.iter().enumerate() {
        match h {
            Handling::LastOpp { sti, if_match: None } if !g.contains_key(sti) && !fjern.contains_key(sti) => {
                if let Some(lo) = l.get(sti) {
                    if lo.storrelse > 0 {
                        nye.entry((lo.storrelse, lo.mtime)).or_default().push(i);
                    }
                }
            }
            Handling::SlettServer { sti, mappe: false } if !fjern.contains_key(sti) => {
                if let Some(b) = g.get(sti) {
                    if b.storrelse > 0 {
                        borte.entry((b.storrelse, b.mtime)).or_default().push(i);
                    }
                }
            }
            _ => {}
        }
    }
    let mut fjernes: Vec<usize> = Vec::new();
    for (nokkel, ny) in &nye {
        if let Some(gammel) = borte.get(nokkel) {
            if ny.len() == 1 && gammel.len() == 1 {
                let til = ut[ny[0]].sti().to_string();
                let fra = ut[gammel[0]].sti().to_string();
                ut[ny[0]] = Handling::FlyttServer { fra, til };
                fjernes.push(gammel[0]);
            }
        }
    }
    fjernes.sort_unstable_by(|a, b| b.cmp(a));
    for i in fjernes {
        ut.remove(i);
    }
}

fn rydd_mapper(ut: &mut Vec<Handling>) {
    let ned: Vec<String> = ut
        .iter()
        .filter(|h| matches!(h, Handling::LastNed { .. } | Handling::Konflikt { .. } | Handling::LagLokalMappe { .. } | Handling::FlyttLokal { .. }))
        .map(|h| h.sti().to_string())
        .collect();
    let opp: Vec<String> = ut
        .iter()
        .filter(|h| matches!(h, Handling::LastOpp { .. } | Handling::Konflikt { .. } | Handling::LagMappeServer { .. } | Handling::FlyttServer { .. }))
        .map(|h| h.sti().to_string())
        .collect();
    let slettes_server: Vec<String> = ut
        .iter()
        .filter_map(|h| match h {
            Handling::SlettServer { sti, mappe: true } => Some(sti.clone()),
            _ => None,
        })
        .collect();

    let mut ny: Vec<Handling> = Vec::with_capacity(ut.len());
    for h in ut.drain(..) {
        match &h {
            Handling::SlettServer { sti, mappe: true } if ned.iter().any(|n| strengt_under(n, sti)) => {
                ny.push(Handling::LagLokalMappe { sti: sti.clone(), etag: String::new() });
            }
            Handling::SlettServer { sti, .. } if slettes_server.iter().any(|m| strengt_under(sti, m) && !ned.iter().any(|n| strengt_under(n, m))) => {
                // Serveren legger hele mappen i papirkurven.
            }
            Handling::SlettLokal { sti, mappe: true } if opp.iter().any(|o| strengt_under(o, sti)) => {
                ny.push(Handling::LagMappeServer { sti: sti.clone() });
            }
            _ => ny.push(h),
        }
    }
    *ut = ny;
}

#[cfg(test)]
mod tester {
    use super::*;

    fn g(sti: &str, etag: &str, mtime: i64, storrelse: u64) -> (String, Grunnlag) {
        (sti.into(), Grunnlag { sti: sti.into(), mappe: false, etag: etag.into(), mtime, storrelse })
    }
    fn gm(sti: &str) -> (String, Grunnlag) {
        (sti.into(), Grunnlag { sti: sti.into(), mappe: true, etag: "m".into(), mtime: 0, storrelse: 0 })
    }
    fn l(sti: &str, mtime: i64, storrelse: u64) -> (String, Lokal) {
        (sti.into(), Lokal { sti: sti.into(), mappe: false, mtime, storrelse })
    }
    fn lm(sti: &str) -> (String, Lokal) {
        (sti.into(), Lokal { sti: sti.into(), mappe: true, mtime: 0, storrelse: 0 })
    }
    fn entry(sti: &str, etag: &str) -> Entry {
        Entry { id: sti.into(), name: sti.rsplit('/').next().unwrap().into(), path: sti.into(), kind: "file".into(), size: 3, mime: None, mtime: 5, etag: etag.into() }
    }
    fn mappe_entry(sti: &str) -> Entry {
        Entry { kind: "folder".into(), etag: "m2".into(), ..entry(sti, "") }
    }
    fn upsert(sti: &str, etag: &str) -> Endring {
        Endring { seq: 1, op: "upsert".into(), path: sti.into(), from_path: None, entry: Some(entry(sti, etag)) }
    }
    fn slett(sti: &str) -> Endring {
        Endring { seq: 1, op: "delete".into(), path: sti.into(), from_path: None, entry: None }
    }
    fn flytt(fra: &str, til: &str, e: Entry) -> Endring {
        Endring { seq: 1, op: "move".into(), path: til.into(), from_path: Some(fra.into()), entry: Some(e) }
    }

    fn kjor(gr: Vec<(String, Grunnlag)>, lo: Vec<(String, Lokal)>, endr: Vec<Endring>) -> Vec<Handling> {
        kjor_utelatt(gr, lo, endr, &[])
    }
    fn kjor_utelatt(gr: Vec<(String, Grunnlag)>, lo: Vec<(String, Lokal)>, endr: Vec<Endring>, utelatt: &[&str]) -> Vec<Handling> {
        let gr: BTreeMap<_, _> = gr.into_iter().collect();
        let lo: BTreeMap<_, _> = lo.into_iter().collect();
        let utelatt: Vec<String> = utelatt.iter().map(|s| s.to_string()).collect();
        planlegg(Inndata { grunnlag: &gr, lokalt: &lo, endringer: &endr, utelatt: &utelatt, full: false })
    }

    #[test]
    fn full_synk_sletter_det_som_mangler_pa_serveren() {
        let gr: BTreeMap<_, _> = vec![g("/a.txt", "e1", 10, 3), g("/b.txt", "e2", 10, 3)].into_iter().collect();
        let lo: BTreeMap<_, _> = vec![l("/a.txt", 10, 3), l("/b.txt", 10, 3)].into_iter().collect();
        let endr = vec![upsert("/a.txt", "e1")];
        let p = planlegg(Inndata { grunnlag: &gr, lokalt: &lo, endringer: &endr, utelatt: &[], full: true });
        assert_eq!(p, vec![Handling::SlettLokal { sti: "/b.txt".into(), mappe: false }]);
    }

    #[test]
    fn ingenting_endret_gir_ingenting() {
        assert!(kjor(vec![g("/a.txt", "e1", 10, 3)], vec![l("/a.txt", 10, 3)], vec![]).is_empty());
    }

    #[test]
    fn ny_fil_pa_serveren_lastes_ned() {
        assert_eq!(kjor(vec![], vec![], vec![upsert("/a.txt", "e1")]), vec![Handling::LastNed { sti: "/a.txt".into(), entry: entry("/a.txt", "e1") }]);
    }

    #[test]
    fn ny_mappe_pa_serveren_lages_lokalt() {
        let e = Endring { entry: Some(mappe_entry("/M")), ..upsert("/M", "") };
        assert_eq!(kjor(vec![], vec![], vec![e]), vec![Handling::LagLokalMappe { sti: "/M".into(), etag: "m2".into() }]);
    }

    #[test]
    fn ny_lokal_fil_lastes_opp_uten_if_match() {
        assert_eq!(kjor(vec![], vec![l("/a.txt", 10, 3)], vec![]), vec![Handling::LastOpp { sti: "/a.txt".into(), if_match: None }]);
    }

    #[test]
    fn endret_lokalt_lastes_opp_med_if_match() {
        let p = kjor(vec![g("/a.txt", "e1", 10, 3)], vec![l("/a.txt", 20, 3)], vec![]);
        assert_eq!(p, vec![Handling::LastOpp { sti: "/a.txt".into(), if_match: Some("e1".into()) }]);
    }

    #[test]
    fn endret_pa_serveren_lastes_ned() {
        let p = kjor(vec![g("/a.txt", "e1", 10, 3)], vec![l("/a.txt", 10, 3)], vec![upsert("/a.txt", "e2")]);
        assert_eq!(p, vec![Handling::LastNed { sti: "/a.txt".into(), entry: entry("/a.txt", "e2") }]);
    }

    #[test]
    fn samme_etag_fra_serveren_gir_ingenting() {
        // F.eks. vår egen opplasting som kommer tilbake i endringsloggen.
        assert!(kjor(vec![g("/a.txt", "e1", 10, 3)], vec![l("/a.txt", 10, 3)], vec![upsert("/a.txt", "e1")]).is_empty());
    }

    #[test]
    fn endret_begge_steder_er_konflikt() {
        let p = kjor(vec![g("/a.txt", "e1", 10, 3)], vec![l("/a.txt", 20, 4)], vec![upsert("/a.txt", "e2")]);
        assert_eq!(p, vec![Handling::Konflikt { sti: "/a.txt".into(), entry: entry("/a.txt", "e2") }]);
    }

    #[test]
    fn ny_begge_steder_er_konflikt() {
        let p = kjor(vec![], vec![l("/a.txt", 20, 4)], vec![upsert("/a.txt", "e2")]);
        assert_eq!(p, vec![Handling::Konflikt { sti: "/a.txt".into(), entry: entry("/a.txt", "e2") }]);
    }

    #[test]
    fn slettet_lokalt_slettes_pa_serveren() {
        assert_eq!(kjor(vec![g("/a.txt", "e1", 10, 3)], vec![], vec![]), vec![Handling::SlettServer { sti: "/a.txt".into(), mappe: false }]);
    }

    #[test]
    fn slettet_pa_serveren_slettes_lokalt() {
        let p = kjor(vec![g("/a.txt", "e1", 10, 3)], vec![l("/a.txt", 10, 3)], vec![slett("/a.txt")]);
        assert_eq!(p, vec![Handling::SlettLokal { sti: "/a.txt".into(), mappe: false }]);
    }

    #[test]
    fn slettet_pa_serveren_men_endret_lokalt_lastes_opp_igjen() {
        let p = kjor(vec![g("/a.txt", "e1", 10, 3)], vec![l("/a.txt", 99, 3)], vec![slett("/a.txt")]);
        assert_eq!(p, vec![Handling::LastOpp { sti: "/a.txt".into(), if_match: None }]);
    }

    #[test]
    fn slettet_lokalt_men_endret_pa_serveren_lastes_ned() {
        let p = kjor(vec![g("/a.txt", "e1", 10, 3)], vec![], vec![upsert("/a.txt", "e2")]);
        assert_eq!(p, vec![Handling::LastNed { sti: "/a.txt".into(), entry: entry("/a.txt", "e2") }]);
    }

    #[test]
    fn slettet_begge_steder_glemmes() {
        assert_eq!(kjor(vec![g("/a.txt", "e1", 10, 3)], vec![], vec![slett("/a.txt")]), vec![Handling::Glem { sti: "/a.txt".into() }]);
    }

    #[test]
    fn slettet_mappe_pa_serveren_tar_med_barna() {
        let p = kjor(
            vec![gm("/M"), g("/M/a.txt", "e1", 10, 3), g("/M/b.txt", "e2", 10, 3)],
            vec![lm("/M"), l("/M/a.txt", 10, 3), l("/M/b.txt", 10, 3)],
            vec![slett("/M")],
        );
        assert_eq!(
            p,
            vec![
                Handling::SlettLokal { sti: "/M/a.txt".into(), mappe: false },
                Handling::SlettLokal { sti: "/M/b.txt".into(), mappe: false },
                Handling::SlettLokal { sti: "/M".into(), mappe: true },
            ]
        );
    }

    #[test]
    fn slettet_mappe_pa_serveren_beholdes_med_ny_lokal_fil() {
        let p = kjor(vec![gm("/M"), g("/M/a.txt", "e1", 10, 3)], vec![lm("/M"), l("/M/a.txt", 10, 3), l("/M/ny.txt", 1, 1)], vec![slett("/M")]);
        assert!(p.contains(&Handling::LagMappeServer { sti: "/M".into() }));
        assert!(p.contains(&Handling::LastOpp { sti: "/M/ny.txt".into(), if_match: None }));
        assert!(p.contains(&Handling::SlettLokal { sti: "/M/a.txt".into(), mappe: false }));
        assert!(!p.contains(&Handling::SlettLokal { sti: "/M".into(), mappe: true }));
    }

    #[test]
    fn slettet_mappe_lokalt_slettes_bare_som_mappe_pa_serveren() {
        let p = kjor(vec![gm("/M"), g("/M/a.txt", "e1", 10, 3), g("/M/U/b.txt", "e2", 10, 3), gm("/M/U")], vec![], vec![]);
        assert_eq!(p, vec![Handling::SlettServer { sti: "/M".into(), mappe: true }]);
    }

    #[test]
    fn slettet_mappe_lokalt_med_ny_fil_pa_serveren_lages_pa_nytt() {
        let p = kjor(vec![gm("/M"), g("/M/a.txt", "e1", 10, 3)], vec![], vec![upsert("/M/a.txt", "e9")]);
        assert_eq!(p[0], Handling::LagLokalMappe { sti: "/M".into(), etag: String::new() });
        assert!(p.contains(&Handling::LastNed { sti: "/M/a.txt".into(), entry: entry("/M/a.txt", "e9") }));
        assert!(!p.iter().any(|h| matches!(h, Handling::SlettServer { .. })));
    }

    #[test]
    fn flytting_pa_serveren_flyttes_lokalt() {
        let p = kjor(vec![g("/a.txt", "e1", 10, 3)], vec![l("/a.txt", 10, 3)], vec![flytt("/a.txt", "/Arkiv/a.txt", entry("/Arkiv/a.txt", "e1"))]);
        assert_eq!(p, vec![Handling::FlyttLokal { fra: "/a.txt".into(), til: "/Arkiv/a.txt".into() }]);
    }

    #[test]
    fn flyttet_mappe_pa_serveren_tar_med_barna_uten_nedlasting() {
        let p = kjor(vec![gm("/M"), g("/M/a.txt", "e1", 10, 3)], vec![lm("/M"), l("/M/a.txt", 10, 3)], vec![flytt("/M", "/N", mappe_entry("/N"))]);
        assert_eq!(p, vec![Handling::FlyttLokal { fra: "/M".into(), til: "/N".into() }, Handling::Registrer { sti: "/N".into(), entry: mappe_entry("/N") }]);
    }

    #[test]
    fn flytting_av_ukjent_mappe_gir_full_synk() {
        // Mappen er slettet lokalt, så den kan ikke flyttes her; barna er ukjente på den nye stien.
        let p = kjor(vec![gm("/M"), g("/M/a.txt", "e1", 10, 3)], vec![], vec![flytt("/M", "/N", mappe_entry("/N"))]);
        assert_eq!(p.last(), Some(&Handling::FullSynk));
        assert!(p.contains(&Handling::LagLokalMappe { sti: "/N".into(), etag: "m2".into() }));
    }

    #[test]
    fn nytt_navn_lokalt_blir_flytting_pa_serveren() {
        let p = kjor(vec![g("/a.txt", "e1", 10, 300)], vec![l("/b.txt", 10, 300)], vec![]);
        assert_eq!(p, vec![Handling::FlyttServer { fra: "/a.txt".into(), til: "/b.txt".into() }]);
    }

    #[test]
    fn tvetydig_navnebytte_blir_opplasting_og_sletting() {
        let p = kjor(vec![g("/a.txt", "e1", 10, 300), g("/b.txt", "e2", 10, 300)], vec![l("/c.txt", 10, 300), l("/d.txt", 10, 300)], vec![]);
        assert_eq!(p.iter().filter(|h| matches!(h, Handling::LastOpp { .. })).count(), 2);
        assert_eq!(p.iter().filter(|h| matches!(h, Handling::SlettServer { .. })).count(), 2);
    }

    #[test]
    fn ignorerte_filer_planlegges_ikke() {
        let p = kjor(vec![], vec![l("/.DS_Store", 1, 1), l("/M/~$rapport.docx", 1, 1)], vec![upsert("/Thumbs.db", "x")]);
        assert!(p.is_empty());
    }

    #[test]
    fn selektiv_synk_hopper_over_og_fjerner_lokal_kopi() {
        let p = kjor_utelatt(
            vec![gm("/Film"), g("/Film/a.mkv", "e1", 1, 3)],
            vec![lm("/Film"), l("/Film/a.mkv", 1, 3)],
            vec![upsert("/Film/b.mkv", "e2"), upsert("/Dok/c.txt", "e3")],
            &["/Film"],
        );
        assert!(p.contains(&Handling::LastNed { sti: "/Dok/c.txt".into(), entry: entry("/Dok/c.txt", "e3") }));
        assert!(p.contains(&Handling::FjernLokalKopi { sti: "/Film/a.mkv".into(), mappe: false }));
        assert!(p.contains(&Handling::FjernLokalKopi { sti: "/Film".into(), mappe: true }));
        assert!(!p.iter().any(|h| matches!(h, Handling::LastNed { sti, .. } if sti.starts_with("/Film"))));
        assert!(!p.iter().any(|h| matches!(h, Handling::SlettServer { .. })));
        // Filene fjernes før mappen.
        let i_fil = p.iter().position(|h| h == &Handling::FjernLokalKopi { sti: "/Film/a.mkv".into(), mappe: false }).unwrap();
        let i_mappe = p.iter().position(|h| h == &Handling::FjernLokalKopi { sti: "/Film".into(), mappe: true }).unwrap();
        assert!(i_fil < i_mappe);
    }

    #[test]
    fn mapper_lages_ovenfra_og_ned_for_nedlasting() {
        let me = |s: &str| Endring { entry: Some(mappe_entry(s)), ..upsert(s, "") };
        let p = kjor(vec![], vec![], vec![upsert("/A/B/f.txt", "e"), me("/A/B"), me("/A")]);
        assert_eq!(p[0].sti(), "/A");
        assert_eq!(p[1].sti(), "/A/B");
        assert_eq!(p[2].sti(), "/A/B/f.txt");
    }

    #[test]
    fn siste_endring_vinner() {
        let p = kjor(vec![], vec![], vec![upsert("/a.txt", "e1"), slett("/a.txt"), upsert("/a.txt", "e3")]);
        assert_eq!(p, vec![Handling::LastNed { sti: "/a.txt".into(), entry: entry("/a.txt", "e3") }]);
    }

    #[test]
    fn under_skiller_pa_hele_navn() {
        assert!(under("/M/a", "/M"));
        assert!(under("/M", "/M"));
        assert!(!under("/Musikk", "/M"));
    }

    // ---------- v1.1: slik den ekte serveren sender endringene ----------

    #[test]
    fn upsert_uten_entry_er_borte_senere_og_gir_ikke_full_synk() {
        let borte = Endring { seq: 2, op: "upsert".into(), path: "/x.txt".into(), from_path: None, entry: None };
        let p = kjor(vec![], vec![], vec![borte, slett("/x.txt")]);
        assert!(p.is_empty(), "{p:?}");
    }

    #[test]
    fn upsert_fores_pa_stien_filen_har_na() {
        // Ny fil i /A, så flyttes /A til /B. Serveren sender ikke en linje per fil under en flyttet mappe, men
        // upsert-linjen har entry med stien filen har nå.
        let e = Endring { seq: 1, op: "upsert".into(), path: "/A/x.txt".into(), from_path: None, entry: Some(entry("/B/x.txt", "e1")) };
        let a = Endring { seq: 1, op: "upsert".into(), path: "/A".into(), from_path: None, entry: Some(mappe_entry("/B")) };
        let p = kjor(vec![], vec![], vec![a, e, flytt("/A", "/B", mappe_entry("/B"))]);
        assert!(p.contains(&Handling::LastNed { sti: "/B/x.txt".into(), entry: entry("/B/x.txt", "e1") }), "{p:?}");
        assert!(p.contains(&Handling::LagLokalMappe { sti: "/B".into(), etag: "m2".into() }), "{p:?}");
        assert!(!p.contains(&Handling::FullSynk));
    }

    #[test]
    fn sletting_av_gammel_sti_rorer_ikke_fil_som_er_flyttet_bort() {
        // Fil endret (upsert), flyttet ut av /A, og så slettes /A.
        let e = Endring { seq: 1, op: "upsert".into(), path: "/A/x.txt".into(), from_path: None, entry: Some(entry("/C/x.txt", "e2")) };
        let p = kjor(
            vec![gm("/A"), g("/A/x.txt", "e1", 10, 3)],
            vec![lm("/A"), l("/A/x.txt", 10, 3)],
            vec![e, flytt("/A/x.txt", "/C/x.txt", entry("/C/x.txt", "e2")), slett("/A")],
        );
        assert!(p.contains(&Handling::FlyttLokal { fra: "/A/x.txt".into(), til: "/C/x.txt".into() }), "{p:?}");
        assert!(p.contains(&Handling::LastNed { sti: "/C/x.txt".into(), entry: entry("/C/x.txt", "e2") }), "{p:?}");
        assert!(p.contains(&Handling::SlettLokal { sti: "/A".into(), mappe: true }), "{p:?}");
    }
}

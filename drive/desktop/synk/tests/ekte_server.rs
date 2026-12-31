//! Synk-motoren mot den ekte serveren (`drive/server`). Kjører bare når `SKJOLD_DRIVE_TEST_URL` er satt:
//!
//! ```sh
//! cd drive/server && npm ci && npm run build
//! DATA_DIR=/tmp/drive/data FILES_DIR=/tmp/drive/filer SKJOLD_CLOUD_REMOTE=false npm start
//! SKJOLD_DRIVE_TEST_URL=http://localhost:8484 cargo test -p skjold-drive-synk --test ekte_server -- --nocapture
//! ```
//!
//! Er serveren ny, lager testen administratoren selv. Ellers logger den inn med `SKJOLD_DRIVE_TEST_USER` og
//! `SKJOLD_DRIVE_TEST_PASSWORD`. Testen synker bare sin egen mappe (`/synktest-…`); alt annet på serveren er valgt
//! bort (selektiv synk), så den kan kjøres mot en server med andre filer.

use std::path::Path;
use std::sync::{Arc, Mutex};
use std::time::Instant;

use serde_json::{json, Value};
use skjold_drive_synk::api::{Api, ApiFeil};
use skjold_drive_synk::konflikt::dagens_dato;
use skjold_drive_synk::modell::Entry;
use skjold_drive_synk::motor::{Hendelser, Motor, Oppsett, Status};
use skjold_drive_synk::skann::disksti;
use skjold_drive_synk::tilstand::Tilstand;

#[derive(Default)]
struct Logg {
    konflikter: Mutex<Vec<(String, String)>>,
}
impl Hendelser for Logg {
    fn status(&self, _s: &Status) {}
    fn konflikt(&self, sti: &str, kopi: &str) {
        self.konflikter.lock().unwrap().push((sti.into(), kopi.into()));
    }
}

fn adresse() -> Option<String> {
    std::env::var("SKJOLD_DRIVE_TEST_URL").ok().filter(|s| !s.is_empty())
}

/// Logger inn (eller setter opp serveren) og gir et token.
fn token(base: &str) -> String {
    let bruker = std::env::var("SKJOLD_DRIVE_TEST_USER").unwrap_or_else(|_| "synktest".into());
    let passord = std::env::var("SKJOLD_DRIVE_TEST_PASSWORD").unwrap_or_else(|_| "skjold-synk-123".into());
    let oppsett: Value = ureq::get(&format!("{base}/api/setup")).call().unwrap().into_json().unwrap();
    if oppsett["needsAdmin"].as_bool().unwrap_or(false) {
        let v: Value = ureq::post(&format!("{base}/api/setup"))
            .send_json(json!({ "username": bruker, "email": format!("{bruker}@eksempel.no"), "password": passord }))
            .unwrap()
            .into_json()
            .unwrap();
        return v["token"].as_str().unwrap().to_string();
    }
    let api = Api::ny(base, "");
    let v = api.logg_inn(&bruker, &passord, "Synktest", None).expect("logg inn med SKJOLD_DRIVE_TEST_USER og SKJOLD_DRIVE_TEST_PASSWORD");
    v["token"].as_str().unwrap().to_string()
}

fn skriv(p: &Path, innhold: &str) {
    if let Some(m) = p.parent() {
        std::fs::create_dir_all(m).unwrap();
    }
    std::fs::write(p, innhold).unwrap();
}

fn les(p: &Path) -> String {
    std::fs::read_to_string(p).unwrap_or_else(|e| panic!("{}: {e}", p.display()))
}

/// Last opp «fra nettleseren» (en annen klient).
fn last_opp(api: &Api, sti: &str, innhold: &str) -> Entry {
    let d = tempfile::tempdir().unwrap();
    let f = d.path().join("x");
    std::fs::write(&f, innhold).unwrap();
    api.last_opp(sti, &f, 1_700_000_000_000, None).unwrap()
}

fn navn(api: &Api, sti: &str) -> Vec<String> {
    let mut v: Vec<String> = api.liste(sti).unwrap().into_iter().map(|e| e.name).collect();
    v.sort();
    v
}

fn last_ned(api: &Api, sti: &str) -> String {
    let mut ut = Vec::new();
    api.last_ned(sti, &mut ut).unwrap();
    String::from_utf8(ut).unwrap()
}

#[test]
fn toveis_synk_mot_ekte_server() {
    let Some(base) = adresse() else {
        eprintln!("SKJOLD_DRIVE_TEST_URL er ikke satt; hopper over testen mot den ekte serveren.");
        return;
    };
    let tok = token(&base);
    let web = Api::ny(&base, &tok);
    let mappe = format!("/synktest-{}", std::process::id());
    web.lag_mappe(&mappe).unwrap();
    let m = |s: &str| format!("{mappe}{s}");

    // Velg bort alt annet på serveren.
    let utelatt: Vec<String> = web.liste("/").unwrap().into_iter().map(|e| e.path).filter(|p| *p != mappe).collect();

    let fil = last_opp(&web, &m("/fra-web.txt"), "hei fra nettleseren");
    let mut del = Vec::new();
    web.les_omrade(&fil.id, &fil.etag, fil.size, 4, 3, |pos, data| {
        assert_eq!(pos, 4);
        del.extend_from_slice(data);
        Ok(())
    }).unwrap();
    assert_eq!(del, b"fra");
    assert!(matches!(web.les_omrade(&fil.id, "utdatert", fil.size, 0, 1,
        |_, _| panic!("gammel versjon må avvises")), Err(ApiFeil::Konflikt)));
    assert!(web.les_omrade(&fil.id, &fil.etag, fil.size, u64::MAX, 2, |_, _| Ok(())).is_err());
    web.lag_mappe(&m("/Prosjekt")).unwrap();
    last_opp(&web, &m("/Prosjekt/plan.txt"), "plan");

    let d = tempfile::tempdir().unwrap();
    let rot = d.path().join("Skjold Drive");
    let lokal = |s: &str| disksti(&rot, &m(s));
    let logg = Arc::new(Logg::default());
    let mut motor = Motor::ny(
        Api::ny(&base, &tok),
        Tilstand::i_minnet().unwrap(),
        Oppsett { rot: rot.clone(), enhet: "Testmaskin".into(), utelatt },
        logg.clone(),
    );

    // 1. Første synk henter alt i testmappa.
    let sum = motor.synk_en_gang().unwrap();
    assert!(sum.feil.is_empty(), "{sum:?}");
    assert_eq!(les(&lokal("/fra-web.txt")), "hei fra nettleseren");
    assert_eq!(les(&lokal("/Prosjekt/plan.txt")), "plan");
    assert_eq!(motor.synk_en_gang().unwrap(), Default::default(), "andre runde skal ikke gjøre noe");

    // 2. Nytt lokalt (også i en ny mappe) lastes opp.
    skriv(&lokal("/Lokal/notat.txt"), "fra maskinen");
    skriv(&lokal("/.DS_Store"), "x");
    let sum = motor.synk_en_gang().unwrap();
    assert_eq!(sum.lastet_opp, 1, "{sum:?}");
    assert_eq!(last_ned(&web, &m("/Lokal/notat.txt")), "fra maskinen");
    assert_eq!(motor.synk_en_gang().unwrap(), Default::default(), "egne opplastinger skal ikke lastes ned igjen");

    // 3. Endret på serveren → lastes ned. Endret lokalt → lastes opp med If-Match.
    let fra_web = web.liste(&mappe).unwrap().into_iter().find(|e| e.name == "fra-web.txt").unwrap();
    let d2 = tempfile::tempdir().unwrap();
    std::fs::write(d2.path().join("x"), "ny versjon").unwrap();
    web.last_opp(&m("/fra-web.txt"), &d2.path().join("x"), 1_700_000_100_000, Some(&fra_web.etag)).unwrap();
    std::thread::sleep(std::time::Duration::from_millis(20));
    skriv(&lokal("/Lokal/notat.txt"), "endret her");
    let sum = motor.synk_en_gang().unwrap();
    assert_eq!((sum.lastet_ned, sum.lastet_opp, sum.konflikter), (1, 1, 0), "{sum:?}");
    assert_eq!(les(&lokal("/fra-web.txt")), "ny versjon");
    assert_eq!(last_ned(&web, &m("/Lokal/notat.txt")), "endret her");

    // 4. Mappe flyttet på serveren: én move-linje, filene under flytter lokalt uten ny nedlasting.
    web.flytt(&m("/Prosjekt"), &m("/Arkiv/Prosjekt")).unwrap();
    let sum = motor.synk_en_gang().unwrap();
    assert_eq!(sum.lastet_ned, 0, "{sum:?}");
    assert_eq!(les(&lokal("/Arkiv/Prosjekt/plan.txt")), "plan");
    assert!(!lokal("/Prosjekt").exists());

    // 5. Ny fil i en mappe som flyttes rett etterpå (før synk): upsert-linjen har den nye stien i entry.
    web.lag_mappe(&m("/Ny")).unwrap();
    last_opp(&web, &m("/Ny/inni.txt"), "inni");
    web.flytt(&m("/Ny"), &m("/Flyttet")).unwrap();
    let sum = motor.synk_en_gang().unwrap();
    assert!(sum.feil.is_empty(), "{sum:?}");
    assert_eq!(les(&lokal("/Flyttet/inni.txt")), "inni");
    assert!(!lokal("/Ny").exists());
    // … og en fil som lages og slettes igjen (entry er null for begge linjene).
    last_opp(&web, &m("/borte.txt"), "borte");
    web.slett(&m("/borte.txt")).unwrap();
    let sum = motor.synk_en_gang().unwrap();
    assert_eq!(sum, Default::default());
    assert!(!lokal("/borte.txt").exists());

    // 6. Nytt navn på serveren (rename) og lokalt (blir rename på serveren, ikke ny opplasting).
    web.gi_nytt_navn(&m("/Lokal/notat.txt"), "notat-2026.txt").unwrap();
    std::fs::rename(lokal("/fra-web.txt"), lokal("/fra-nett.txt")).unwrap();
    let sum = motor.synk_en_gang().unwrap();
    assert_eq!((sum.lastet_ned, sum.lastet_opp), (0, 0), "{sum:?}");
    assert_eq!(les(&lokal("/Lokal/notat-2026.txt")), "endret her");
    assert_eq!(navn(&web, &mappe), vec!["Arkiv", "Flyttet", "Lokal", "fra-nett.txt"]);
    assert_eq!(motor.synk_en_gang().unwrap(), Default::default());

    // 7. Konflikt: endret begge steder. Serverens versjon får navnet, vår blir «(konflikt fra …)» begge steder.
    let e = web.liste(&m("/Lokal")).unwrap().into_iter().find(|e| e.name == "notat-2026.txt").unwrap();
    std::fs::write(d2.path().join("x"), "endret i nettleseren").unwrap();
    web.last_opp(&m("/Lokal/notat-2026.txt"), &d2.path().join("x"), 1_700_000_200_000, Some(&e.etag)).unwrap();
    skriv(&lokal("/Lokal/notat-2026.txt"), "endret samtidig her");
    let sum = motor.synk_en_gang().unwrap();
    assert_eq!(sum.konflikter, 1, "{sum:?}");
    let kopi = m(&format!("/Lokal/notat-2026 (konflikt fra Testmaskin {}).txt", dagens_dato()));
    assert_eq!(les(&lokal("/Lokal/notat-2026.txt")), "endret i nettleseren");
    assert_eq!(les(&disksti(&rot, &kopi)), "endret samtidig her");
    assert_eq!(last_ned(&web, &kopi), "endret samtidig her");
    assert_eq!(logg.konflikter.lock().unwrap().len(), 1);
    assert_eq!(motor.synk_en_gang().unwrap(), Default::default());

    // 8. Slettet lokalt → serverens papirkurv. Mappe slettet på serveren → borte lokalt med alt under.
    std::fs::remove_file(disksti(&rot, &kopi)).unwrap();
    web.slett(&m("/Arkiv")).unwrap();
    let sum = motor.synk_en_gang().unwrap();
    assert!(sum.slettet >= 2, "{sum:?}");
    assert!(!lokal("/Arkiv").exists());
    assert!(matches!(web.liste(&m("/Arkiv")), Err(ApiFeil::IkkeFunnet)));
    assert!(!navn(&web, &m("/Lokal")).iter().any(|n| n.contains("konflikt")));

    // 9. Ukjent cursor (som etter gjenoppretting av serverens database): reset og full synk, uten å slette noe.
    let cursor = motor.db.cursor();
    motor.db.sett_cursor(cursor + 1_000_000).unwrap();
    let sum = motor.synk_en_gang().unwrap();
    assert_eq!((sum.slettet, sum.lastet_opp, sum.lastet_ned), (0, 0, 0), "{sum:?}");
    assert!(motor.db.cursor() <= cursor + 100, "cursoren skal komme fra serveren igjen");
    assert_eq!(navn(&web, &mappe), vec!["Flyttet", "Lokal", "fra-nett.txt"]);

    // 10. Long-poll: cursor=-1 gir gjeldende cursor; med timeout svarer serveren uten endring.
    let (_, naa) = web.vent_pa_endringer(-1, 1).unwrap();
    assert!(naa > 0);
    let t0 = Instant::now();
    let (endret, c) = web.vent_pa_endringer(naa, 1).unwrap();
    assert!(!endret && c == naa, "{endret} {c} {naa}");
    assert!(t0.elapsed().as_secs() < 5);
    let (endret, _) = web.vent_pa_endringer(naa - 1, 30).unwrap();
    assert!(endret);

    // 11. Stor fil (over 50 MB) går i biter.
    let data: Vec<u8> = (0..(51 * 1024 * 1024u32)).map(|i| (i % 251) as u8).collect();
    std::fs::write(lokal("/stor.bin"), &data).unwrap();
    let sum = motor.synk_en_gang().unwrap();
    assert_eq!(sum.lastet_opp, 1, "{sum:?}");
    let stor = web.liste(&mappe).unwrap().into_iter().find(|e| e.name == "stor.bin").unwrap();
    assert_eq!(stor.size, data.len() as u64);
    assert_eq!(stor.etag, skjold_drive_synk::api::sha256_fil(&lokal("/stor.bin")).unwrap());

    // Rydd opp på serveren.
    web.slett(&mappe).unwrap();
}

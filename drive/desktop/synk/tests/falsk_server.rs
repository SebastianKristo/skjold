//! Synk-motoren mot en liten falsk Skjold Drive-server i minnet (tiny_http), etter kontrakten v1 og v1.1
//! (`entry: null` for linjer der filen er borte senere, `reset: true` for ukjent cursor).
//! `tests/ekte_server.rs` kjører motoren mot den ekte serveren.

use std::collections::BTreeMap;
use std::path::Path;
use std::sync::{Arc, Mutex};

use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use skjold_drive_synk::api::Api;
use skjold_drive_synk::motor::{Hendelser, Motor, Oppsett, Status};
use skjold_drive_synk::pkce::prosentdekod;
use skjold_drive_synk::tilstand::Tilstand;

#[derive(Clone)]
struct Node {
    mappe: bool,
    data: Vec<u8>,
    mtime: i64,
}

#[derive(Default)]
struct Server {
    filer: BTreeMap<String, Node>,
    endringer: Vec<(i64, String, String, Option<String>)>,
    papirkurv: Vec<String>,
    opplastinger: BTreeMap<String, (String, Vec<u8>, i64)>,
    neste_id: u64,
    /// Antall opplastinger i biter som ble fullført (for testen av store filer).
    bit_ferdig: usize,
}

fn etag(n: &Node) -> String {
    if n.mappe {
        format!("m{}", n.mtime)
    } else {
        Sha256::digest(&n.data).iter().map(|b| format!("{b:02x}")).collect()
    }
}

impl Server {
    fn entry(&self, sti: &str) -> Value {
        let n = &self.filer[sti];
        json!({ "id": sti, "name": sti.rsplit('/').next().unwrap(), "path": sti, "type": if n.mappe { "folder" } else { "file" },
                "size": n.data.len(), "mime": null, "mtime": n.mtime, "etag": etag(n), "starred": false, "shared": false, "has_thumb": false })
    }
    fn logg(&mut self, op: &str, sti: &str, fra: Option<&str>) {
        let seq = self.endringer.len() as i64 + 1;
        self.endringer.push((seq, op.into(), sti.into(), fra.map(String::from)));
    }
    fn foreldre(&mut self, sti: &str) {
        let deler: Vec<&str> = sti.split('/').filter(|d| !d.is_empty()).collect();
        let mut s = String::new();
        for d in &deler[..deler.len().saturating_sub(1)] {
            s.push('/');
            s.push_str(d);
            if !self.filer.contains_key(&s) {
                self.filer.insert(s.clone(), Node { mappe: true, data: vec![], mtime: 1 });
                let s2 = s.clone();
                self.logg("upsert", &s2, None);
            }
        }
    }
    /// Endring gjort «på serveren» (fra web-appen eller en annen maskin).
    fn skriv(&mut self, sti: &str, data: &[u8]) {
        self.foreldre(sti);
        self.filer.insert(sti.into(), Node { mappe: false, data: data.to_vec(), mtime: 1_700_000_000_000 });
        self.logg("upsert", sti, None);
    }
    fn slett(&mut self, sti: &str) {
        let k: Vec<String> = self.filer.keys().filter(|k| *k == sti || k.starts_with(&format!("{sti}/"))).cloned().collect();
        for k in k {
            self.filer.remove(&k);
        }
        self.papirkurv.push(sti.into());
        self.logg("delete", sti, None);
    }
    fn flytt(&mut self, fra: &str, til: &str) {
        let k: Vec<String> = self.filer.keys().filter(|k| *k == fra || k.starts_with(&format!("{fra}/"))).cloned().collect();
        for k in k {
            let n = self.filer.remove(&k).unwrap();
            self.filer.insert(format!("{til}{}", &k[fra.len()..]), n);
        }
        self.logg("move", til, Some(fra));
    }
}

fn query(url: &str) -> BTreeMap<String, String> {
    let q = url.split_once('?').map(|x| x.1).unwrap_or("");
    q.split('&').filter(|p| !p.is_empty()).map(|p| {
        let (k, v) = p.split_once('=').unwrap_or((p, ""));
        (k.to_string(), prosentdekod(v))
    }).collect()
}

fn start_server() -> (String, Arc<Mutex<Server>>) {
    let srv = tiny_http::Server::http("127.0.0.1:0").unwrap();
    let adr = format!("http://{}", srv.server_addr().to_ip().unwrap());
    let tilstand = Arc::new(Mutex::new(Server::default()));
    let t = tilstand.clone();
    std::thread::spawn(move || {
        for mut req in srv.incoming_requests() {
            let url = req.url().to_string();
            let sti = url.split('?').next().unwrap().to_string();
            let q = query(&url);
            let metode = req.method().as_str().to_string();
            let hode = |navn: &str| req.headers().iter().find(|h| h.field.as_str().as_str().eq_ignore_ascii_case(navn)).map(|h| h.value.as_str().to_string());
            let auth = hode("Authorization");
            let if_match = hode("If-Match");
            let mut body = Vec::new();
            let _ = req.as_reader().read_to_end(&mut body);
            let mut s = t.lock().unwrap();
            let svar: (u16, Vec<u8>) = if auth.as_deref() != Some("Bearer hemmelig") && sti != "/api/auth/login" {
                (401, b"{\"error\":\"logg inn\"}".to_vec())
            } else {
                match (metode.as_str(), sti.as_str()) {
                    ("POST", "/api/auth/login") => {
                        // «tor» har tofaktor: uten riktig kode svarer serveren 401 med two_factor.
                        let b: Value = serde_json::from_slice(&body).unwrap_or(Value::Null);
                        if b["username"] == "tor" && b["code"] != "123456" {
                            (401, json!({"error": "Skriv inn koden fra autentiseringsappen", "two_factor": true}).to_string().into_bytes())
                        } else {
                            (200, json!({"token": "hemmelig", "user": {"username": b["username"]}}).to_string().into_bytes())
                        }
                    }
                    ("GET", "/api/changes/wait") => (200, json!({"changed": true, "cursor": s.endringer.len()}).to_string().into_bytes()),
                    ("GET", "/api/changes") => {
                        let mut c: i64 = q.get("cursor").and_then(|c| c.parse().ok()).unwrap_or(0);
                        let siste = s.endringer.len() as i64;
                        let reset = c > siste;
                        if reset {
                            c = 0;
                        }
                        let changes: Vec<Value> = if c == 0 {
                            s.filer.keys().map(|k| json!({"seq": siste, "op": "upsert", "path": k, "from_path": null, "entry": s.entry(k)})).collect()
                        } else {
                            s.endringer.iter().filter(|e| e.0 > c).map(|(seq, op, p, fra)| {
                                // Som den ekte serveren: entry er null for delete og når filen er borte senere.
                                let entry = if op == "delete" || !s.filer.contains_key(p) { Value::Null } else { s.entry(p) };
                                json!({"seq": seq, "op": op, "path": p, "from_path": fra, "entry": entry})
                            }).collect()
                        };
                        (200, json!({"cursor": siste, "more": false, "reset": reset, "changes": changes}).to_string().into_bytes())
                    }
                    ("GET", "/api/files/download") => match s.filer.get(&q["path"]) {
                        Some(n) if !n.mappe => (200, n.data.clone()),
                        _ => (404, b"{}".to_vec()),
                    },
                    ("PUT", "/api/files/upload") => {
                        let p = q["path"].clone();
                        let gammel = s.filer.get(&p).map(etag);
                        if let (Some(im), Some(g)) = (&if_match, &gammel) {
                            if im != g {
                                (412, b"{\"error\":\"endret\"}".to_vec())
                            } else {
                                s.filer.insert(p.clone(), Node { mappe: false, data: body, mtime: q["mtime"].parse().unwrap() });
                                s.logg("upsert", &p, None);
                                (200, s.entry(&p).to_string().into_bytes())
                            }
                        } else {
                            s.foreldre(&p);
                            s.filer.insert(p.clone(), Node { mappe: false, data: body, mtime: q["mtime"].parse().unwrap() });
                            s.logg("upsert", &p, None);
                            (200, s.entry(&p).to_string().into_bytes())
                        }
                    }
                    ("POST", "/api/uploads") => {
                        let b: Value = serde_json::from_slice(&body).unwrap();
                        s.neste_id += 1;
                        let id = format!("u{}", s.neste_id);
                        s.opplastinger.insert(id.clone(), (b["path"].as_str().unwrap().into(), vec![], b["mtime"].as_i64().unwrap()));
                        (200, json!({"id": id, "chunk_size": 16 * 1024 * 1024}).to_string().into_bytes())
                    }
                    ("POST", x) if x.starts_with("/api/uploads/") && x.ends_with("/finish") => {
                        let id = x.trim_start_matches("/api/uploads/").trim_end_matches("/finish").to_string();
                        let (p, data, mtime) = s.opplastinger.remove(&id).unwrap();
                        let b: Value = serde_json::from_slice(&body).unwrap();
                        let sum: String = Sha256::digest(&data).iter().map(|b| format!("{b:02x}")).collect();
                        assert_eq!(b["sha256"].as_str().unwrap(), sum, "sha256 for opplastingen stemmer ikke");
                        s.foreldre(&p);
                        s.filer.insert(p.clone(), Node { mappe: false, data, mtime });
                        s.logg("upsert", &p, None);
                        s.bit_ferdig += 1;
                        (200, s.entry(&p).to_string().into_bytes())
                    }
                    ("PUT", x) if x.starts_with("/api/uploads/") => {
                        let id = x.trim_start_matches("/api/uploads/").to_string();
                        let off: usize = q["offset"].parse().unwrap();
                        let o = s.opplastinger.get_mut(&id).unwrap();
                        assert_eq!(o.1.len(), off, "biten kom i feil rekkefølge");
                        o.1.extend_from_slice(&body);
                        (200, json!({"offset": o.1.len()}).to_string().into_bytes())
                    }
                    ("POST", "/api/files/folder") => {
                        let b: Value = serde_json::from_slice(&body).unwrap();
                        let p = b["path"].as_str().unwrap().to_string();
                        if s.filer.contains_key(&p) {
                            (409, b"{}".to_vec())
                        } else {
                            s.foreldre(&p);
                            s.filer.insert(p.clone(), Node { mappe: true, data: vec![], mtime: 2 });
                            s.logg("upsert", &p, None);
                            (200, s.entry(&p).to_string().into_bytes())
                        }
                    }
                    ("POST", "/api/files/move") => {
                        let b: Value = serde_json::from_slice(&body).unwrap();
                        let (fra, til) = (b["from"].as_str().unwrap().to_string(), b["to"].as_str().unwrap().to_string());
                        if !s.filer.contains_key(&fra) {
                            (404, b"{}".to_vec())
                        } else {
                            s.flytt(&fra, &til);
                            (200, s.entry(&til).to_string().into_bytes())
                        }
                    }
                    ("POST", "/api/files/rename") => {
                        let b: Value = serde_json::from_slice(&body).unwrap();
                        let fra = b["path"].as_str().unwrap().to_string();
                        let til = format!("{}/{}", fra.rsplit_once('/').unwrap().0, b["name"].as_str().unwrap());
                        if !s.filer.contains_key(&fra) {
                            (404, b"{}".to_vec())
                        } else if s.filer.contains_key(&til) {
                            (409, b"{\"error\":\"finnes\"}".to_vec())
                        } else {
                            s.flytt(&fra, &til);
                            (200, s.entry(&til).to_string().into_bytes())
                        }
                    }
                    ("DELETE", "/api/files") => {
                        let p = q["path"].clone();
                        if s.filer.contains_key(&p) {
                            s.slett(&p);
                            (200, b"{}".to_vec())
                        } else {
                            (404, b"{}".to_vec())
                        }
                    }
                    _ => (404, b"{}".to_vec()),
                }
            };
            drop(s);
            let _ = req.respond(tiny_http::Response::from_data(svar.1).with_status_code(svar.0));
        }
    });
    (adr, tilstand)
}

#[derive(Default)]
struct Logg {
    konflikter: Mutex<Vec<(String, String)>>,
    status: Mutex<Vec<Status>>,
}
impl Hendelser for Logg {
    fn status(&self, s: &Status) {
        self.status.lock().unwrap().push(s.clone());
    }
    fn konflikt(&self, sti: &str, kopi: &str) {
        self.konflikter.lock().unwrap().push((sti.into(), kopi.into()));
    }
}

fn motor(adr: &str, rot: &Path, utelatt: Vec<String>) -> (Motor, Arc<Logg>) {
    let logg = Arc::new(Logg::default());
    let api = Api::ny(adr, "hemmelig");
    let m = Motor::ny(api, Tilstand::i_minnet().unwrap(), Oppsett { rot: rot.to_path_buf(), enhet: "Testmaskin".into(), utelatt }, logg.clone());
    (m, logg)
}

fn les(p: &Path) -> String {
    std::fs::read_to_string(p).unwrap()
}

#[test]
fn innlogging_gir_token() {
    let (adr, _s) = start_server();
    let api = Api::ny(&adr, "");
    let v = api.logg_inn("kari", "passord", "Testmaskin", None).unwrap();
    assert_eq!(v["token"], "hemmelig");
    assert!(api.endringer(0).is_ok());
    assert!(matches!(Api::ny(&adr, "feil").endringer(0), Err(skjold_drive_synk::api::ApiFeil::Uautorisert)));
}

#[test]
fn innlogging_med_tofaktor() {
    use skjold_drive_synk::api::ApiFeil;
    let (adr, _s) = start_server();
    let api = Api::ny(&adr, "");
    match api.logg_inn("tor", "passord", "Testmaskin", None) {
        Err(ApiFeil::Tofaktor(m)) => assert_eq!(m, "Skriv inn koden fra autentiseringsappen"),
        annet => panic!("ventet Tofaktor, fikk {annet:?}"),
    }
    assert!(matches!(api.logg_inn("tor", "passord", "Testmaskin", Some("000000")), Err(ApiFeil::Tofaktor(_))));
    let v = api.logg_inn("tor", "passord", "Testmaskin", Some(" 123456 ")).unwrap();
    assert_eq!(v["token"], "hemmelig");
}

#[test]
fn toveis_synk_hele_veien() {
    let (adr, s) = start_server();
    let d = tempfile::tempdir().unwrap();
    let rot = d.path().join("Skjold Drive");
    std::fs::create_dir_all(rot.join("Lokal")).unwrap();
    std::fs::write(rot.join("Lokal/notat.txt"), "fra maskinen").unwrap();
    std::fs::write(rot.join(".DS_Store"), "x").unwrap();
    std::fs::write(rot.join("~$rapport.docx"), "x").unwrap();
    s.lock().unwrap().skriv("/Dokumenter/rapport.txt", b"fra serveren");

    let (mut m, logg) = motor(&adr, &rot, vec![]);

    // 1. Første synk: begge veier, uten de ignorerte filene.
    let sum = m.synk_en_gang().unwrap();
    assert_eq!((sum.lastet_ned, sum.lastet_opp), (1, 1), "{sum:?}");
    assert_eq!(les(&rot.join("Dokumenter/rapport.txt")), "fra serveren");
    assert_eq!(s.lock().unwrap().filer["/Lokal/notat.txt"].data, b"fra maskinen");
    assert!(!s.lock().unwrap().filer.contains_key("/.DS_Store"));
    assert!(!s.lock().unwrap().filer.contains_key("/~$rapport.docx"));
    assert_eq!(logg.status.lock().unwrap().first(), Some(&Status::Synker { filer: 2 }));

    // 2. Ingenting endret: ingenting skjer (heller ikke for våre egne opplastinger i endringsloggen).
    let sum = m.synk_en_gang().unwrap();
    assert_eq!(sum, Default::default());

    // 3. Endret på serveren → lastes ned. Endret lokalt → lastes opp med If-Match.
    s.lock().unwrap().skriv("/Dokumenter/rapport.txt", b"ny versjon fra serveren");
    std::fs::write(rot.join("Lokal/notat.txt"), "endret paa maskinen").unwrap();
    let sum = m.synk_en_gang().unwrap();
    assert_eq!((sum.lastet_ned, sum.lastet_opp, sum.konflikter), (1, 1, 0), "{sum:?}");
    assert_eq!(les(&rot.join("Dokumenter/rapport.txt")), "ny versjon fra serveren");
    assert_eq!(s.lock().unwrap().filer["/Lokal/notat.txt"].data, b"endret paa maskinen");

    // 4. Konflikt: endret begge steder. Serverens versjon får navnet, vår blir konfliktkopi (også på serveren).
    s.lock().unwrap().skriv("/Lokal/notat.txt", b"endret i nettleseren");
    std::fs::write(rot.join("Lokal/notat.txt"), "endret samtidig her").unwrap();
    let sum = m.synk_en_gang().unwrap();
    assert_eq!(sum.konflikter, 1, "{sum:?}");
    let dato = skjold_drive_synk::konflikt::dagens_dato();
    let kopi = format!("/Lokal/notat (konflikt fra Testmaskin {dato}).txt");
    assert_eq!(les(&rot.join("Lokal/notat.txt")), "endret i nettleseren");
    assert_eq!(les(&skjold_drive_synk::skann::disksti(&rot, &kopi)), "endret samtidig her");
    assert_eq!(s.lock().unwrap().filer[&kopi].data, b"endret samtidig her");
    assert_eq!(logg.konflikter.lock().unwrap().as_slice(), &[("/Lokal/notat.txt".to_string(), kopi.clone())]);
    assert_eq!(m.synk_en_gang().unwrap(), Default::default());

    // 5. Slettet lokalt → serverens papirkurv. Slettet på serveren → borte lokalt.
    std::fs::remove_file(skjold_drive_synk::skann::disksti(&rot, &kopi)).unwrap();
    s.lock().unwrap().slett("/Dokumenter");
    let sum = m.synk_en_gang().unwrap();
    assert!(sum.slettet >= 2, "{sum:?}");
    assert!(s.lock().unwrap().papirkurv.contains(&kopi));
    assert!(!rot.join("Dokumenter").exists());

    // 6. Flyttet på serveren → flyttes lokalt uten ny nedlasting.
    s.lock().unwrap().flytt("/Lokal", "/Arkiv");
    let sum = m.synk_en_gang().unwrap();
    assert_eq!(sum.lastet_ned, 0, "{sum:?}");
    assert_eq!(les(&rot.join("Arkiv/notat.txt")), "endret i nettleseren");
    assert!(!rot.join("Lokal").exists());

    // 7. Nytt navn lokalt → flytting på serveren (ikke ny opplasting).
    std::fs::rename(rot.join("Arkiv/notat.txt"), rot.join("Arkiv/notat-2026.txt")).unwrap();
    let sum = m.synk_en_gang().unwrap();
    assert_eq!(sum.lastet_opp, 0, "{sum:?}");
    assert_eq!(s.lock().unwrap().filer["/Arkiv/notat-2026.txt"].data, b"endret i nettleseren");
    assert!(!s.lock().unwrap().filer.contains_key("/Arkiv/notat.txt"));
    assert_eq!(m.synk_en_gang().unwrap(), Default::default());

    // Ingen midlertidige filer ligger igjen.
    let rester: Vec<_> = walk(&rot).into_iter().filter(|p| p.contains(".skjold-")).collect();
    assert!(rester.is_empty(), "{rester:?}");
}

#[test]
fn opplasting_412_gir_konfliktkopi() {
    let (adr, s) = start_server();
    let d = tempfile::tempdir().unwrap();
    let rot = d.path().to_path_buf();
    s.lock().unwrap().skriv("/a.txt", b"en");
    let (mut m, _logg) = motor(&adr, &rot, vec![]);
    m.synk_en_gang().unwrap();
    // Serveren endres uten at endringen er hentet ennå (cursor peker forbi den), og filen endres lokalt.
    s.lock().unwrap().skriv("/a.txt", b"to fra serveren");
    let c = s.lock().unwrap().endringer.len() as i64;
    m.db.sett_cursor(c).unwrap();
    std::fs::write(rot.join("a.txt"), "tre lokalt").unwrap();
    let sum = m.synk_en_gang().unwrap();
    assert_eq!(sum.konflikter, 1, "{sum:?}");
    assert_eq!(les(&rot.join("a.txt")), "to fra serveren");
    let kopi = format!("a (konflikt fra Testmaskin {}).txt", skjold_drive_synk::konflikt::dagens_dato());
    assert_eq!(les(&rot.join(&kopi)), "tre lokalt");
}

#[test]
fn likt_innhold_begge_steder_er_ikke_konflikt() {
    let (adr, s) = start_server();
    let d = tempfile::tempdir().unwrap();
    s.lock().unwrap().skriv("/a.txt", b"samme");
    std::fs::write(d.path().join("a.txt"), "samme").unwrap();
    let (mut m, logg) = motor(&adr, d.path(), vec![]);
    let sum = m.synk_en_gang().unwrap();
    assert_eq!(sum, Default::default());
    assert!(logg.konflikter.lock().unwrap().is_empty());
}

#[test]
fn selektiv_synk() {
    let (adr, s) = start_server();
    let d = tempfile::tempdir().unwrap();
    s.lock().unwrap().skriv("/Film/stor.mkv", b"film");
    s.lock().unwrap().skriv("/Dok/a.txt", b"a");
    let (mut m, _) = motor(&adr, d.path(), vec!["/Film".into()]);
    m.synk_en_gang().unwrap();
    assert!(d.path().join("Dok/a.txt").exists());
    assert!(!d.path().join("Film").exists());
    // Velg bort /Dok også: den lokale kopien fjernes, filen blir på serveren.
    m.oppsett.utelatt.push("/Dok".into());
    m.synk_en_gang().unwrap();
    assert!(!d.path().join("Dok").exists());
    assert!(s.lock().unwrap().filer.contains_key("/Dok/a.txt"));
    assert!(s.lock().unwrap().papirkurv.is_empty());
    // Velg den inn igjen: full synk henter den.
    m.oppsett.utelatt.clear();
    m.db.sett_cursor(0).unwrap();
    m.synk_en_gang().unwrap();
    assert_eq!(les(&d.path().join("Dok/a.txt")), "a");
    assert_eq!(les(&d.path().join("Film/stor.mkv")), "film");
}

#[test]
fn stor_fil_lastes_opp_i_biter() {
    let (adr, s) = start_server();
    let d = tempfile::tempdir().unwrap();
    let data: Vec<u8> = (0..(51 * 1024 * 1024u32)).map(|i| (i % 251) as u8).collect();
    std::fs::write(d.path().join("stor.bin"), &data).unwrap();
    let (mut m, _) = motor(&adr, d.path(), vec![]);
    let sum = m.synk_en_gang().unwrap();
    assert_eq!(sum.lastet_opp, 1);
    let s = s.lock().unwrap();
    assert_eq!(s.bit_ferdig, 1);
    assert_eq!(s.filer["/stor.bin"].data.len(), data.len());
    assert!(s.filer["/stor.bin"].data == data);
}

#[test]
fn manglende_mappe_slettes_ikke_pa_serveren() {
    let (adr, s) = start_server();
    let d = tempfile::tempdir().unwrap();
    let rot = d.path().join("disk");
    s.lock().unwrap().skriv("/a.txt", b"a");
    let (mut m, _) = motor(&adr, &rot, vec![]);
    m.synk_en_gang().unwrap();
    std::fs::remove_dir_all(&rot).unwrap();
    assert!(m.synk_en_gang().is_err());
    assert!(s.lock().unwrap().papirkurv.is_empty());
}

#[test]
fn oppstart_med_frakoblet_disk_oppretter_ikke_tom_mappe() {
    let (adr, s) = start_server();
    let d = tempfile::tempdir().unwrap();
    let rot = d.path().join("disk");
    s.lock().unwrap().skriv("/behold.txt", b"behold");
    let (mut m, logg) = motor(&adr, &rot, vec![]);
    m.synk_en_gang().unwrap();
    std::fs::rename(&rot, d.path().join("frakoblet")).unwrap();
    logg.status.lock().unwrap().clear();
    let jobb = skjold_drive_synk::motor::start(m, true);
    for _ in 0..200 {
        if !logg.status.lock().unwrap().is_empty() { break; }
        std::thread::sleep(std::time::Duration::from_millis(10));
    }
    jobb.stopp();
    assert!(matches!(logg.status.lock().unwrap().last(), Some(Status::Pause)));
    assert!(!rot.exists());
    assert!(s.lock().unwrap().papirkurv.is_empty());
}

fn walk(p: &Path) -> Vec<String> {
    let mut ut = vec![];
    if let Ok(l) = std::fs::read_dir(p) {
        for e in l.flatten() {
            ut.push(e.path().to_string_lossy().into_owned());
            if e.path().is_dir() {
                ut.extend(walk(&e.path()));
            }
        }
    }
    ut
}

#[test]
fn bakgrunnen_fanger_opp_lokale_endringer_og_pause() {
    let (adr, s) = start_server();
    let d = tempfile::tempdir().unwrap();
    let (m, logg) = motor(&adr, d.path(), vec![]);
    let k = skjold_drive_synk::motor::start(m, false);
    let vent_pa = |f: &dyn Fn() -> bool| {
        let t = std::time::Instant::now();
        while t.elapsed() < std::time::Duration::from_secs(15) {
            if f() {
                return true;
            }
            std::thread::sleep(std::time::Duration::from_millis(100));
        }
        false
    };
    assert!(vent_pa(&|| logg.status.lock().unwrap().contains(&Status::Synkronisert)));
    // Ny fil lokalt → notify → debounce → opplasting.
    std::fs::write(d.path().join("ny.txt"), "hei").unwrap();
    assert!(vent_pa(&|| s.lock().unwrap().filer.contains_key("/ny.txt")), "filen ble ikke lastet opp");
    // Ny fil på serveren → long-poll → nedlasting.
    s.lock().unwrap().skriv("/fra-nett.txt", b"nett");
    assert!(vent_pa(&|| d.path().join("fra-nett.txt").exists()), "filen ble ikke lastet ned");
    // Pause: ingenting lastes opp.
    k.pause(true);
    assert!(vent_pa(&|| logg.status.lock().unwrap().last() == Some(&Status::Pause)));
    std::fs::write(d.path().join("under-pause.txt"), "p").unwrap();
    std::thread::sleep(std::time::Duration::from_secs(3));
    assert!(!s.lock().unwrap().filer.contains_key("/under-pause.txt"));
    k.pause(false);
    assert!(vent_pa(&|| s.lock().unwrap().filer.contains_key("/under-pause.txt")));
    k.stopp();
}

#[test]
fn ukjent_cursor_gir_reset_og_full_synk() {
    let (adr, s) = start_server();
    let d = tempfile::tempdir().unwrap();
    s.lock().unwrap().skriv("/a.txt", b"a");
    s.lock().unwrap().skriv("/b.txt", b"b");
    let (mut m, _) = motor(&adr, d.path(), vec![]);
    m.synk_en_gang().unwrap();
    // «Databasen på serveren er gjenopprettet»: b.txt finnes ikke lenger der, og cursoren vår er ukjent.
    {
        let mut s = s.lock().unwrap();
        s.filer.remove("/b.txt");
        s.endringer.truncate(1);
    }
    m.db.sett_cursor(999).unwrap();
    m.synk_en_gang().unwrap();
    assert!(d.path().join("a.txt").exists());
    assert!(!d.path().join("b.txt").exists(), "full synk etter reset skal fjerne det som ikke finnes på serveren");
    assert_eq!(m.db.cursor(), 1);
    assert!(s.lock().unwrap().papirkurv.is_empty(), "reset skal ikke slette noe på serveren");
}

//! Cast til enhetene på nettet Mac-en er på: Skjold-enhetene, Lyrion og DLNA-spillere.
//!
//! En vanlig nettside kan ikke lete på nettet (ingen mDNS, SSDP eller UDP), og nettleseren stopper kall til
//! enhetene (CORS og blandet innhold). Programmet gjør det for serverens web-app, gjennom et eget URI-skjema:
//!
//! - `GET  skjoldlan://localhost/sok?ms=2500` → `{tjenester:[{type,name,host,port,txt}], udp:[{host,port,name}], ssdp:[url,…]}`
//!   (mDNS for `_kipultamp._tcp` og `_slimhttp._tcp`, Lyrions UDP-oppdagelse på port 3483, og SSDP M-SEARCH etter
//!   DLNA-spillere).
//! - `POST skjoldlan://localhost/http` med `{url, method, headers, body, ms}` → `{status, headers, body}`: en
//!   mellomtjener til enhetene. Bare `http://` til private adresser på hjemmenettet (ikke loopback, ikke internett).
//!
//! På Windows og Linux med WebView2 heter adressen `http://skjoldlan.localhost/…` (slik Tauri gjør egne skjema der).
//!
//! Sikkerhet: bare sider fra serveren appen er koblet til får svar. Både vinduets adresse og `Origin` må ha samme
//! opphav som serveren. CORS-svaret gjelder bare det opphavet.

use std::collections::{BTreeMap, HashMap};
use std::io::Read;
use std::net::{IpAddr, Ipv4Addr, UdpSocket};
use std::time::{Duration, Instant};

use serde::Deserialize;
use serde_json::{json, Value};
use tauri::http::{header, Method, Request, Response, StatusCode};
use tauri::{Manager, Url};

#[path = "lan_sjekk.rs"]
mod sjekk;
pub use sjekk::{les_lyrion_svar, les_ssdp_svar, privat_ip, sjekk_adresse, tillatt};

pub const SKJEMA: &str = "skjoldlan";

/// Adressen web-appen bruker for skjemaet (Tauri: `skjema://localhost` på Mac og Linux, `http://skjema.localhost` på Windows).
#[cfg(any(windows, target_os = "android"))]
pub const BASE: &str = "http://skjoldlan.localhost/";
#[cfg(not(any(windows, target_os = "android")))]
pub const BASE: &str = "skjoldlan://localhost/";

/// Tjenestene appen kan lete etter med mDNS (Skjold-enhetene og Lyrion).
const MDNS_TYPER: [&str; 2] = ["_kipultamp._tcp", "_slimhttp._tcp"];
const SSDP_ST: &str = "urn:schemas-upnp-org:device:MediaRenderer:1";
/// Største svar mellomtjeneren sender videre.
const MAKS_SVAR: u64 = 2 * 1024 * 1024;
/// Topptekstene web-appen kan sende til enhetene. Resten (Cookie, Host, Authorization …) slippes ikke gjennom.
const TILLATTE_TOPPTEKSTER: [&str; 5] = ["content-type", "soapaction", "accept", "user-agent", "range"];

/// `window.__skjoldMac.lan` (lagt til i skriptet i lib.rs): `sok(ms)` og `http(req)`.
/// Kroppen sendes som text/plain, så nettleseren ikke trenger å spørre først (CORS-preflight).
pub fn skript() -> String {
    format!(
        r#"
  (() => {{
    const base = {base:?};
    const ok = async (r) => {{
      if (!r.ok) throw new Error((await r.text().catch(() => '')) || ('LAN svarte ' + r.status));
      return r.json();
    }};
    window.__skjoldMac.lan = {{
      base,
      sok: (ms) => fetch(base + 'sok?ms=' + Math.round(Number(ms) || 2500)).then(ok),
      http: (req) => fetch(base + 'http', {{ method: 'POST', headers: {{ 'Content-Type': 'text/plain' }}, body: JSON.stringify(req) }}).then(ok),
    }};
  }})();
"#,
        base = BASE
    )
}

/// Registrer skjemaet. Arbeidet gjøres i en egen tråd, så vinduet ikke venter.
pub fn registrer(b: tauri::Builder<tauri::Wry>) -> tauri::Builder<tauri::Wry> {
    b.register_asynchronous_uri_scheme_protocol(SKJEMA, |ctx, req, svar| {
        let app = ctx.app_handle().clone();
        let label = ctx.webview_label().to_string();
        std::thread::spawn(move || {
            let server = crate::server(&app);
            // Vinduene er WebviewWindow: webview-etiketten er vinduets.
            let side = app.get_webview_window(&label).and_then(|w| w.url().ok());
            svar.respond(behandle(&req, &server, side.as_ref()));
        });
    })
}

// ---------- forespørslene ----------

fn svar(status: StatusCode, cors: Option<&str>, type_: &str, kropp: Vec<u8>) -> Response<Vec<u8>> {
    let mut r = Response::builder()
        .status(status)
        .header(header::CONTENT_TYPE, type_)
        .header(header::CACHE_CONTROL, "no-store");
    if let Some(o) = cors {
        r = r
            .header(header::ACCESS_CONTROL_ALLOW_ORIGIN, o)
            .header(header::ACCESS_CONTROL_ALLOW_METHODS, "GET, POST, OPTIONS")
            .header(header::ACCESS_CONTROL_ALLOW_HEADERS, "Content-Type")
            .header(header::VARY, "Origin");
    }
    r.body(kropp).unwrap_or_else(|_| Response::new(Vec::new()))
}

fn feil(status: StatusCode, cors: Option<&str>, tekst: &str) -> Response<Vec<u8>> {
    svar(status, cors, "text/plain; charset=utf-8", tekst.as_bytes().to_vec())
}

fn behandle(req: &Request<Vec<u8>>, server: &str, side: Option<&Url>) -> Response<Vec<u8>> {
    let origin = req.headers().get(header::ORIGIN).and_then(|v| v.to_str().ok());
    let Some(o) = tillatt(server, side, origin) else {
        return feil(StatusCode::FORBIDDEN, None, "Bare Skjold Musikk-serveren appen er koblet til kan lete på nettet.");
    };
    let cors = Some(o.as_str());
    if req.method() == Method::OPTIONS {
        return svar(StatusCode::NO_CONTENT, cors, "text/plain", Vec::new());
    }
    let sti = req.uri().path().trim_matches('/');
    match (req.method().clone(), sti) {
        (Method::GET, "sok") => {
            let ms = req
                .uri()
                .query()
                .and_then(|q| q.split('&').find_map(|d| d.strip_prefix("ms=")))
                .and_then(|v| v.parse::<u64>().ok())
                .unwrap_or(2500)
                .clamp(300, 8000);
            let funn = sok(Duration::from_millis(ms));
            svar(StatusCode::OK, cors, "application/json", serde_json::to_vec(&funn).unwrap_or_default())
        }
        (Method::POST, "http") => match serde_json::from_slice::<HttpForesporsel>(req.body()) {
            Ok(f) => match mellomtjener(&f) {
                Ok(v) => svar(StatusCode::OK, cors, "application/json", serde_json::to_vec(&v).unwrap_or_default()),
                Err(e) => feil(StatusCode::BAD_GATEWAY, cors, &e),
            },
            Err(_) => feil(StatusCode::BAD_REQUEST, cors, "Ugyldig forespørsel."),
        },
        _ => feil(StatusCode::NOT_FOUND, cors, "Ukjent adresse."),
    }
}

// ---------- mellomtjeneren ----------

#[derive(Debug, Deserialize)]
struct HttpForesporsel {
    url: String,
    #[serde(default)]
    method: Option<String>,
    #[serde(default)]
    headers: HashMap<String, String>,
    #[serde(default)]
    body: Option<String>,
    #[serde(default)]
    ms: Option<u64>,
}

fn mellomtjener(f: &HttpForesporsel) -> Result<Value, String> {
    let (u, adresser) = sjekk_adresse(&f.url)?;
    let metode = f.method.as_deref().unwrap_or("GET").to_ascii_uppercase();
    if !matches!(metode.as_str(), "GET" | "POST" | "HEAD") {
        return Err("Bare GET, POST og HEAD.".into());
    }
    let tid = Duration::from_millis(f.ms.unwrap_or(6000).clamp(500, 15_000));
    // Koble til IP-ene vi sjekket (ikke slå opp på nytt), og ikke følg videresendinger ut av hjemmenettet.
    let agent = ureq::AgentBuilder::new()
        .resolver(move |_: &str| Ok(adresser.clone()))
        .redirects(0)
        .timeout(tid)
        .build();
    let mut r = agent.request(&metode, u.as_str());
    for (k, v) in &f.headers {
        if TILLATTE_TOPPTEKSTER.contains(&k.to_ascii_lowercase().as_str()) {
            r = r.set(k, v);
        }
    }
    let res = match &f.body {
        Some(b) => r.send_string(b),
        None => r.call(),
    };
    let res = match res {
        Ok(res) => res,
        Err(ureq::Error::Status(_, res)) => res,
        Err(ureq::Error::Transport(t)) => return Err(format!("Enheten svarer ikke: {t}")),
    };
    let status = res.status();
    let mut topp = BTreeMap::new();
    for n in res.headers_names() {
        if let Some(v) = res.header(&n) {
            topp.insert(n.to_ascii_lowercase(), v.to_string());
        }
    }
    let mut kropp = Vec::new();
    res.into_reader().take(MAKS_SVAR).read_to_end(&mut kropp).map_err(|e| format!("Kunne ikke lese svaret: {e}"))?;
    Ok(json!({ "status": status, "headers": topp, "body": String::from_utf8_lossy(&kropp) }))
}

// ---------- søket ----------

fn sok(ms: Duration) -> Value {
    let mdns = std::thread::spawn(move || mdns_sok(ms));
    let udp = std::thread::spawn(move || lyrion_udp(ms.min(Duration::from_millis(2000))));
    let ssdp = std::thread::spawn(move || ssdp_sok(ms));
    json!({
        "tjenester": mdns.join().unwrap_or_default(),
        "udp": udp.join().unwrap_or_default(),
        "ssdp": ssdp.join().unwrap_or_default(),
    })
}

/// mDNS (Bonjour): Skjold-enhetene og Lyrion. IPv4 foretrekkes (enhetene og Lyrion lytter der).
fn mdns_sok(ms: Duration) -> Vec<Value> {
    let Ok(d) = mdns_sd::ServiceDaemon::new() else { return vec![] };
    let mottakere: Vec<_> = MDNS_TYPER.iter().filter_map(|t| d.browse(&format!("{t}.local.")).ok()).collect();
    let slutt = Instant::now() + ms;
    let mut ut: BTreeMap<String, Value> = BTreeMap::new();
    while Instant::now() < slutt {
        let mut noe = false;
        for m in &mottakere {
            while let Ok(ev) = m.try_recv() {
                noe = true;
                if let mdns_sd::ServiceEvent::ServiceResolved(s) = ev {
                    let mut ip: Vec<IpAddr> = s.addresses.iter().map(|a| a.to_ip_addr()).collect();
                    ip.sort_by_key(|a| (!a.is_ipv4(), !privat_ip(*a)));
                    let Some(host) = ip.first() else { continue };
                    let txt: BTreeMap<String, String> = s.txt_properties.iter().map(|p| (p.key().to_string(), p.val_str().to_string())).collect();
                    ut.insert(
                        s.fullname.clone(),
                        json!({
                            "type": s.ty_domain.trim_end_matches('.').trim_end_matches(".local"),
                            "name": mdns_sd::instance_name_unescaped(&s.fullname),
                            "host": host.to_string(),
                            "port": s.port,
                            "txt": txt,
                        }),
                    );
                }
            }
        }
        if !noe {
            std::thread::sleep(Duration::from_millis(50));
        }
    }
    for t in MDNS_TYPER {
        let _ = d.stop_browse(&format!("{t}.local."));
    }
    let _ = d.shutdown();
    ut.into_values().collect()
}

/// Lyrions egen UDP-oppdagelse (som Android-appen og pi/ensure_lyrion.sh): kringkast «eIPAD\0NAME\0JSON\0» på 3483.
fn lyrion_udp(ms: Duration) -> Vec<Value> {
    let mut ut: BTreeMap<String, Value> = BTreeMap::new();
    let Ok(s) = UdpSocket::bind((Ipv4Addr::UNSPECIFIED, 0)) else { return vec![] };
    let _ = s.set_broadcast(true);
    let _ = s.set_read_timeout(Some(Duration::from_millis(200)));
    if s.send_to(b"eIPAD\0NAME\0JSON\0", (Ipv4Addr::BROADCAST, 3483)).is_err() {
        return vec![];
    }
    let slutt = Instant::now() + ms;
    let mut buf = [0u8; 1500];
    while Instant::now() < slutt {
        let Ok((n, fra)) = s.recv_from(&mut buf) else { continue };
        if let Some((navn, port)) = les_lyrion_svar(&buf[..n]) {
            let host = fra.ip().to_string();
            ut.insert(format!("{host}:{port}"), json!({ "host": host, "port": port, "name": navn }));
        }
    }
    ut.into_values().collect()
}

/// SSDP M-SEARCH etter DLNA-spillere (MediaRenderer). Gir adressene til beskrivelsene (LOCATION), bare på hjemmenettet.
fn ssdp_sok(ms: Duration) -> Vec<String> {
    let Ok(s) = UdpSocket::bind((Ipv4Addr::UNSPECIFIED, 0)) else { return vec![] };
    let _ = s.set_read_timeout(Some(Duration::from_millis(200)));
    let _ = s.set_multicast_ttl_v4(2);
    let mx = (ms.as_secs()).clamp(1, 3);
    let melding = format!(
        "M-SEARCH * HTTP/1.1\r\nHOST: 239.255.255.250:1900\r\nMAN: \"ssdp:discover\"\r\nMX: {mx}\r\nST: {SSDP_ST}\r\nUSER-AGENT: Skjold/1.0 UPnP/1.1 SkjoldMusikk/1.0\r\n\r\n"
    );
    let mal = (Ipv4Addr::new(239, 255, 255, 250), 1900);
    // To ganger: UDP kan forsvinne.
    let _ = s.send_to(melding.as_bytes(), mal);
    let slutt = Instant::now() + ms;
    let mut sendt_igjen = false;
    let mut ut: Vec<String> = Vec::new();
    let mut buf = [0u8; 2048];
    while Instant::now() < slutt {
        if !sendt_igjen && slutt.saturating_duration_since(Instant::now()) < ms / 2 {
            let _ = s.send_to(melding.as_bytes(), mal);
            sendt_igjen = true;
        }
        let Ok((n, _)) = s.recv_from(&mut buf) else { continue };
        if let Some(loc) = les_ssdp_svar(&String::from_utf8_lossy(&buf[..n])) {
            if !ut.contains(&loc) {
                ut.push(loc);
            }
        }
    }
    ut
}

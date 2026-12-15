//! Sjekkene for cast på nettet (lan.rs), uten Tauri: hvem som får spørre, hvilke adresser mellomtjeneren slipper
//! gjennom, og svarene fra Lyrion (UDP) og DLNA-spillerne (SSDP). Testes med `cargo test`.

use std::net::{IpAddr, SocketAddr, ToSocketAddrs};

use url::Url;

/// Opphavet (skjema, vert og port) til serveren, f.eks. «https://musikk.eksempel.no».
pub fn opphav(server: &str) -> Option<String> {
    Url::parse(server).ok().map(|u| u.origin().ascii_serialization()).filter(|o| o != "null")
}

/// Hvem spør? Bare serverens egne sider (vinduets adresse og Origin), ellers ingenting.
pub fn tillatt(server: &str, side: Option<&Url>, origin: Option<&str>) -> Option<String> {
    let o = opphav(server)?;
    let side_ok = side.map(|u| u.origin().ascii_serialization() == o).unwrap_or(false);
    let origin_ok = origin.map(|v| v.trim_end_matches('/') == o).unwrap_or(false);
    (side_ok && origin_ok).then_some(o)
}

// ---------- adressene vi slipper gjennom ----------

/// Er adressen på hjemmenettet? 10/8, 172.16/12, 192.168/16, 169.254/16, IPv6 ULA (fc00::/7) og link-local
/// (fe80::/10). Ikke loopback (programmet selv), ikke internett.
pub fn privat_ip(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(v) => {
            let [a, b, ..] = v.octets();
            a == 10 || (a == 172 && (16..=31).contains(&b)) || (a == 192 && b == 168) || (a == 169 && b == 254)
        }
        IpAddr::V6(v) => {
            if let Some(v4) = v.to_ipv4_mapped() {
                return privat_ip(IpAddr::V4(v4));
            }
            let s = v.segments()[0];
            (s & 0xfe00) == 0xfc00 || (s & 0xffc0) == 0xfe80
        }
    }
}

/// Sjekk adressen og finn IP-ene den skal til. Bare `http://`, og alle IP-ene må være private (vertsnavn slås opp).
pub fn sjekk_adresse(url: &str) -> Result<(Url, Vec<SocketAddr>), String> {
    let u = Url::parse(url).map_err(|_| "Ugyldig adresse.".to_string())?;
    if u.scheme() != "http" {
        return Err("Bare http:// til enheter på nettet.".into());
    }
    if !u.username().is_empty() || u.password().is_some() {
        return Err("Adressen kan ikke ha brukernavn eller passord.".into());
    }
    let port = u.port_or_known_default().unwrap_or(80);
    let adresser: Vec<SocketAddr> = match u.host() {
        Some(url::Host::Ipv4(ip)) => vec![SocketAddr::new(IpAddr::V4(ip), port)],
        Some(url::Host::Ipv6(ip)) => vec![SocketAddr::new(IpAddr::V6(ip), port)],
        Some(url::Host::Domain(d)) => (d, port).to_socket_addrs().map_err(|_| format!("Fant ikke «{d}» på nettet."))?.collect(),
        None => return Err("Adressen mangler vert.".into()),
    };
    if adresser.is_empty() || !adresser.iter().all(|a| privat_ip(a.ip())) {
        return Err("Bare enheter på hjemmenettet (private adresser).".into());
    }
    Ok((u, adresser))
}

/// Svaret fra Lyrion: «E», så TLV (4 tegn navn, 1 byte lengde, verdien). Gir navnet og JSON-porten (standard 9000).
pub fn les_lyrion_svar(data: &[u8]) -> Option<(String, u16)> {
    if data.first() != Some(&b'E') {
        return None;
    }
    let (mut i, mut navn, mut port) = (1usize, String::new(), 9000u16);
    while i + 5 <= data.len() {
        let tag = &data[i..i + 4];
        let len = data[i + 4] as usize;
        let til = data.len().min(i + 5 + len);
        let v = String::from_utf8_lossy(&data[i + 5..til]).to_string();
        i += 5 + len;
        match tag {
            b"JSON" => port = v.trim().parse().unwrap_or(port),
            b"NAME" => navn = v,
            _ => {}
        }
    }
    Some((navn, port))
}

/// LOCATION fra et SSDP-svar, når det er http på en privat adresse.
pub fn les_ssdp_svar(tekst: &str) -> Option<String> {
    let mut linjer = tekst.split("\r\n").flat_map(|l| l.split('\n'));
    let forste = linjer.next()?.trim().to_ascii_uppercase();
    if !forste.starts_with("HTTP/1.1 200") && !forste.starts_with("NOTIFY") {
        return None;
    }
    let loc = linjer.find_map(|l| {
        let (k, v) = l.split_once(':')?;
        k.trim().eq_ignore_ascii_case("location").then(|| v.trim().to_string())
    })?;
    let u = Url::parse(&loc).ok()?;
    let ip: IpAddr = match u.host()? {
        url::Host::Ipv4(ip) => IpAddr::V4(ip),
        url::Host::Ipv6(ip) => IpAddr::V6(ip),
        url::Host::Domain(_) => return None,
    };
    (u.scheme() == "http" && privat_ip(ip)).then_some(loc)
}

#[cfg(test)]
mod tester {
    use super::*;

    #[test]
    fn bare_private_adresser() {
        for ip in ["10.0.0.5", "172.16.1.1", "172.31.255.1", "192.168.1.20", "169.254.3.4", "fd12::1", "fe80::1", "::ffff:192.168.1.20"] {
            assert!(privat_ip(ip.parse().unwrap()), "{ip} skal være privat");
        }
        for ip in ["127.0.0.1", "8.8.8.8", "172.32.0.1", "100.64.0.1", "0.0.0.0", "255.255.255.255", "::1", "2001:db8::1", "::ffff:8.8.8.8", "224.0.0.251"] {
            assert!(!privat_ip(ip.parse().unwrap()), "{ip} skal ikke slippes gjennom");
        }
    }

    #[test]
    fn sjekker_adressene() {
        assert!(sjekk_adresse("http://192.168.1.20:9000/jsonrpc.js").is_ok());
        assert!(sjekk_adresse("http://[fe80::1]:8765/api/status").is_ok());
        assert!(sjekk_adresse("https://192.168.1.20/").is_err());
        assert!(sjekk_adresse("http://127.0.0.1:4747/").is_err());
        assert!(sjekk_adresse("http://localhost:4747/").is_err());
        assert!(sjekk_adresse("http://8.8.8.8/").is_err());
        assert!(sjekk_adresse("http://bruker:pass@192.168.1.20/").is_err());
        assert!(sjekk_adresse("file:///etc/passwd").is_err());
        let (_, a) = sjekk_adresse("http://192.168.1.20/").unwrap();
        assert_eq!(a, vec!["192.168.1.20:80".parse().unwrap()]);
    }

    #[test]
    fn bare_serverens_sider() {
        let s = "https://musikk.eksempel.no";
        let side = Url::parse("https://musikk.eksempel.no/cast").unwrap();
        assert_eq!(tillatt(s, Some(&side), Some("https://musikk.eksempel.no")).as_deref(), Some("https://musikk.eksempel.no"));
        assert!(tillatt(s, Some(&side), None).is_none());
        assert!(tillatt(s, Some(&side), Some("https://annen.eksempel.no")).is_none());
        let annen = Url::parse("https://annen.eksempel.no/").unwrap();
        assert!(tillatt(s, Some(&annen), Some("https://musikk.eksempel.no")).is_none());
        assert!(tillatt("", Some(&side), Some("https://musikk.eksempel.no")).is_none());
        let lokal = Url::parse("http://192.168.1.20:4747/").unwrap();
        assert!(tillatt("http://192.168.1.20:4747", Some(&lokal), Some("http://192.168.1.20:4747")).is_some());
    }

    #[test]
    fn leser_lyrion_svaret() {
        let mut d = b"E".to_vec();
        d.extend_from_slice(b"NAME");
        d.push(6);
        d.extend_from_slice(b"Lyrion");
        d.extend_from_slice(b"JSON");
        d.push(4);
        d.extend_from_slice(b"9002");
        assert_eq!(les_lyrion_svar(&d), Some(("Lyrion".to_string(), 9002)));
        assert_eq!(les_lyrion_svar(b"E"), Some((String::new(), 9000)));
        assert_eq!(les_lyrion_svar(b"eIPAD"), None);
        // Avkortet svar: ingen panikk.
        assert_eq!(les_lyrion_svar(b"ENAME\x09Lyr"), Some(("Lyr".to_string(), 9000)));
    }

    #[test]
    fn leser_ssdp_svaret() {
        let svar = "HTTP/1.1 200 OK\r\nCACHE-CONTROL: max-age=1800\r\nLocation: http://192.168.1.20:49152/description.xml\r\nST: urn:schemas-upnp-org:device:MediaRenderer:1\r\nUSN: uuid:abc::urn:schemas-upnp-org:device:MediaRenderer:1\r\n\r\n";
        assert_eq!(les_ssdp_svar(svar).as_deref(), Some("http://192.168.1.20:49152/description.xml"));
        assert!(les_ssdp_svar(&svar.replace("192.168.1.20", "8.8.8.8")).is_none());
        assert!(les_ssdp_svar(&svar.replace("http://192", "https://192")).is_none());
        assert!(les_ssdp_svar("M-SEARCH * HTTP/1.1\r\nST: ssdp:all\r\n\r\n").is_none());
    }
}

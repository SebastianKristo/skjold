//! Navn på konfliktkopier: «navn (konflikt fra <enhet> <dato>).ext».

/// Deler et filnavn i navn og endelse. Punktum først i navnet (.bashrc) regnes ikke som endelse.
pub fn del_navn(navn: &str) -> (&str, &str) {
    match navn.rfind('.') {
        Some(i) if i > 0 && i < navn.len() - 1 => (&navn[..i], &navn[i..]),
        _ => (navn, ""),
    }
}

/// Fjerner tegn som ikke tåles i filnavn på Mac eller Windows fra enhetsnavnet.
pub fn rens_enhet(enhet: &str) -> String {
    let s: String = enhet
        .chars()
        .map(|c| if matches!(c, '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|') || c.is_control() { '-' } else { c })
        .collect();
    let s = s.trim().trim_end_matches('.').to_string();
    if s.is_empty() { "enhet".into() } else { s }
}

/// Konfliktnavnet for `navn`. `nr` > 1 gir et løpenummer når navnet er tatt («… 2026-11-30 2).pdf»).
pub fn konfliktnavn(navn: &str, enhet: &str, dato: &str, nr: u32) -> String {
    let (stamme, endelse) = del_navn(navn);
    let enhet = rens_enhet(enhet);
    if nr > 1 {
        format!("{stamme} (konflikt fra {enhet} {dato} {nr}){endelse}")
    } else {
        format!("{stamme} (konflikt fra {enhet} {dato}){endelse}")
    }
}

/// Konfliktstien for en relativ sti («/Mappe/fil.txt»), med første ledige navn ut fra `finnes`.
pub fn konfliktsti(sti: &str, enhet: &str, dato: &str, finnes: impl Fn(&str) -> bool) -> String {
    let (mappe, navn) = match sti.rfind('/') {
        Some(i) => (&sti[..i], &sti[i + 1..]),
        None => ("", sti),
    };
    let mut nr = 1;
    loop {
        let kandidat = format!("{mappe}/{}", konfliktnavn(navn, enhet, dato, nr));
        if !finnes(&kandidat) {
            return kandidat;
        }
        nr += 1;
    }
}

/// Dagens dato slik den står i konfliktnavnet (ÅÅÅÅ-MM-DD, lokal tid).
pub fn dagens_dato() -> String {
    chrono::Local::now().format("%Y-%m-%d").to_string()
}

#[cfg(test)]
mod tester {
    use super::*;

    #[test]
    fn vanlig_fil() {
        assert_eq!(konfliktnavn("rapport.pdf", "MacBook", "2026-11-30", 1), "rapport (konflikt fra MacBook 2026-11-30).pdf");
    }

    #[test]
    fn uten_endelse_og_punktumfil() {
        assert_eq!(konfliktnavn("LESMEG", "PC", "2026-11-30", 1), "LESMEG (konflikt fra PC 2026-11-30)");
        assert_eq!(konfliktnavn(".bashrc", "PC", "2026-11-30", 1), ".bashrc (konflikt fra PC 2026-11-30)");
    }

    #[test]
    fn flere_punktum_bruker_siste_endelse() {
        assert_eq!(konfliktnavn("arkiv.tar.gz", "PC", "2026-11-30", 1), "arkiv.tar (konflikt fra PC 2026-11-30).gz");
    }

    #[test]
    fn ulovlige_tegn_i_enhetsnavn() {
        assert_eq!(konfliktnavn("a.txt", "Kari's PC: kontor/2", "2026-11-30", 1), "a (konflikt fra Kari's PC- kontor-2 2026-11-30).txt");
        assert_eq!(rens_enhet("  "), "enhet");
    }

    #[test]
    fn lopenummer_nar_navnet_er_tatt() {
        let tatt = ["/Mappe/a (konflikt fra PC 2026-11-30).txt".to_string()];
        let s = konfliktsti("/Mappe/a.txt", "PC", "2026-11-30", |k| tatt.iter().any(|t| t == k));
        assert_eq!(s, "/Mappe/a (konflikt fra PC 2026-11-30 2).txt");
        assert_eq!(konfliktsti("/a.txt", "PC", "2026-11-30", |_| false), "/a (konflikt fra PC 2026-11-30).txt");
    }
}

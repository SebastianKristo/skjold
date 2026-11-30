//! De fire programmene fra samme kode: Skjold Dokument, Skjold Regneark, Skjold Presentasjon og den samlede
//! Skjold Kontor. Hvilket det er, bestemmes av `identifier` i Tauri-oppsettet: `tauri.conf.json` er Skjold Kontor, og
//! `tauri.dokument.conf.json` (osv.) legges oppå med `tauri build --config …`. Rust-koden er den samme for alle fire.

#[derive(Debug, PartialEq)]
pub struct Variant {
    /// `kontor`, `dokument`, `regneark` eller `presentasjon` (samme som KONTOR_APP i appen for iPhone og Android).
    pub id: &'static str,
    /// Navnet i menyene og vinduene.
    pub navn: &'static str,
    pub identifier: &'static str,
    /// Programmene: Dokument, Regneark og Presentasjon i Skjold Kontor, ett i de andre.
    pub slag: &'static [&'static str],
    /// Filtypene programmet åpner (samme som filtilknytningene i tauri.<app>.conf.json).
    pub typer: &'static [&'static str],
    /// Skjemaet for «Logg inn med Skjold» (`<skjema>://auth`). Må starte med «skjold».
    pub skjema: &'static str,
}

const DOKUMENT: &[&str] = &["docx", "odt", "doc", "rtf", "txt"];
const REGNEARK: &[&str] = &["xlsx", "ods", "xls", "csv"];
const PRESENTASJON: &[&str] = &["pptx", "odp", "ppt"];

pub const VARIANTER: [Variant; 4] = [
    Variant {
        id: "kontor",
        navn: "Skjold Kontor",
        identifier: "no.kristo.skjold.kontor",
        slag: &["dokument", "regneark", "presentasjon"],
        typer: &["docx", "odt", "doc", "rtf", "txt", "xlsx", "ods", "xls", "csv", "pptx", "odp", "ppt"],
        skjema: "skjoldkontor-desktop",
    },
    Variant { id: "dokument", navn: "Skjold Dokument", identifier: "no.kristo.skjold.dokument", slag: &["dokument"], typer: DOKUMENT, skjema: "skjolddokument-desktop" },
    Variant { id: "regneark", navn: "Skjold Regneark", identifier: "no.kristo.skjold.regneark", slag: &["regneark"], typer: REGNEARK, skjema: "skjoldregneark-desktop" },
    Variant {
        id: "presentasjon",
        navn: "Skjold Presentasjon",
        identifier: "no.kristo.skjold.presentasjon",
        slag: &["presentasjon"],
        typer: PRESENTASJON,
        skjema: "skjoldpresentasjon-desktop",
    },
];

/// Programmet for en `identifier`. Ukjent (f.eks. et eget testbygg) gir Skjold Kontor.
pub fn for_identifier(identifier: &str) -> &'static Variant {
    VARIANTER.iter().find(|v| v.identifier == identifier).unwrap_or(&VARIANTER[0])
}

impl Variant {
    /// Adressen Skjold sender programmet tilbake til etter «Logg inn med Skjold».
    pub fn redirect_uri(&self) -> String {
        format!("{}://auth", self.skjema)
    }

    /// Programmet startvinduet og «Ny» begynner med.
    pub fn hovedslag(&self) -> &'static str {
        self.slag[0]
    }

    pub fn har_slag(&self, slag: &str) -> bool {
        self.slag.contains(&slag)
    }

    /// Kan programmet åpne filen?
    pub fn er_min_fil(&self, navn: &str) -> bool {
        navn.rsplit_once('.').map(|(s, e)| !s.is_empty() && self.typer.contains(&e.to_lowercase().as_str())).unwrap_or(false)
    }

    /// «Dokumenter», «Regneark» … til filvelgeren.
    pub fn filtekst(&self) -> &'static str {
        match self.id {
            "dokument" => "Dokumenter",
            "regneark" => "Regneark",
            "presentasjon" => "Presentasjoner",
            _ => "Dokumenter, regneark og presentasjoner",
        }
    }
}

#[cfg(test)]
mod tester {
    use super::*;

    #[test]
    fn fra_identifier() {
        assert_eq!(for_identifier("no.kristo.skjold.regneark").id, "regneark");
        assert_eq!(for_identifier("no.kristo.skjold.kontor").navn, "Skjold Kontor");
        assert_eq!(for_identifier("no.annen.app").id, "kontor");
    }

    #[test]
    fn egne_skjemaer_og_typer() {
        let d = for_identifier("no.kristo.skjold.dokument");
        assert_eq!(d.redirect_uri(), "skjolddokument-desktop://auth");
        assert!(d.er_min_fil("Notat.TXT") && d.er_min_fil("Brev.docx"));
        assert!(!d.er_min_fil("Budsjett.xlsx") && !d.er_min_fil(".docx"));
        assert_eq!(d.hovedslag(), "dokument");
        assert!(!d.har_slag("regneark"));
        let k = &VARIANTER[0];
        assert_eq!(k.typer.len(), DOKUMENT.len() + REGNEARK.len() + PRESENTASJON.len());
        for t in DOKUMENT.iter().chain(REGNEARK).chain(PRESENTASJON) {
            assert!(k.typer.contains(t), "{t}");
        }
        for v in &VARIANTER {
            assert!(v.skjema.starts_with("skjold") && v.skjema.ends_with("-desktop"));
            assert!(v.slag.iter().all(|s| ["dokument", "regneark", "presentasjon"].contains(s)));
        }
    }

    /// Overlagene (tauri.<app>.conf.json) må stemme med tabellen over: identifier, navn, skjema og filtypene.
    #[test]
    fn overlagene_stemmer() {
        for v in VARIANTER.iter().skip(1) {
            let fil = format!("{}/tauri.{}.conf.json", env!("CARGO_MANIFEST_DIR"), v.id);
            let c: serde_json::Value = serde_json::from_str(&std::fs::read_to_string(&fil).expect(&fil)).expect(&fil);
            assert_eq!(c["identifier"], v.identifier, "{fil}");
            assert_eq!(c["productName"], v.navn, "{fil}");
            assert_eq!(c["plugins"]["deep-link"]["desktop"]["schemes"][0], v.skjema, "{fil}");
            let mut ext: Vec<&str> = c["bundle"]["fileAssociations"].as_array().unwrap().iter().flat_map(|a| a["ext"].as_array().unwrap().iter().map(|e| e.as_str().unwrap())).collect();
            let mut typer = v.typer.to_vec();
            ext.sort();
            typer.sort();
            assert_eq!(ext, typer, "{fil}");
        }
        let c: serde_json::Value = serde_json::from_str(&std::fs::read_to_string(format!("{}/tauri.conf.json", env!("CARGO_MANIFEST_DIR"))).unwrap()).unwrap();
        assert_eq!(c["identifier"], VARIANTER[0].identifier);
        assert_eq!(c["plugins"]["deep-link"]["desktop"]["schemes"][0], VARIANTER[0].skjema);
    }
}

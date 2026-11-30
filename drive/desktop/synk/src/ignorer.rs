//! Filer som aldri synkes: systemfiler, midlertidige filer og våre egne nedlastinger som ikke er ferdige.

/// Prefikset på våre egne midlertidige filer (nedlasting før atomisk flytt).
pub const TEMP_PREFIKS: &str = ".skjold-";

/// Sant når et filnavn (bare navnet, ikke stien) skal holdes utenfor synken.
pub fn ignorer_navn(navn: &str) -> bool {
    if navn.is_empty() || navn == "." || navn == ".." {
        return true;
    }
    let lav = navn.to_lowercase();
    // Systemfiler på Mac og Windows.
    if matches!(
        lav.as_str(),
        ".ds_store" | "thumbs.db" | "ehthumbs.db" | "desktop.ini" | ".localized" | "icon\r" | ".spotlight-v100" | ".trashes" | ".fseventsd" | "$recycle.bin"
    ) {
        return true;
    }
    // Office-låsefiler (~$rapport.docx), LibreOffice (.~lock.rapport.odt#) og AppleDouble (._rapport.pdf).
    if navn.starts_with("~$") || navn.starts_with(".~lock.") || navn.starts_with("._") {
        return true;
    }
    // Våre egne midlertidige filer.
    if navn.starts_with(TEMP_PREFIKS) {
        return true;
    }
    // Midlertidige filer fra programmer og nettlesere.
    for ending in [".tmp", ".temp", ".part", ".crdownload", ".download", ".swp", ".swx"] {
        if lav.ends_with(ending) {
            return true;
        }
    }
    // Vim og Emacs: filnavn~ og #filnavn#.
    if navn.ends_with('~') || (navn.starts_with('#') && navn.ends_with('#') && navn.len() > 1) {
        return true;
    }
    false
}

/// Sant når en sti (relativ, «/Mappe/fil.txt») har en del som skal ignoreres.
pub fn ignorer_sti(sti: &str) -> bool {
    sti.split('/').filter(|d| !d.is_empty()).any(ignorer_navn)
}

#[cfg(test)]
mod tester {
    use super::*;

    #[test]
    fn systemfiler_ignoreres() {
        for n in [".DS_Store", "Thumbs.db", "thumbs.db", "desktop.ini", "~$rapport.docx", "fil.tmp", "FIL.TMP", "._bilde.jpg", ".~lock.ark.ods#", "video.part", "notat.txt~", ".skjold-abc123.nedlasting"] {
            assert!(ignorer_navn(n), "{n} skulle vært ignorert");
        }
    }

    #[test]
    fn vanlige_filer_synkes() {
        for n in ["rapport.pdf", ".bashrc", "temperatur.csv", "tmp", "Mappe", "~fil", "notat#1.txt", "skjold-logo.png"] {
            assert!(!ignorer_navn(n), "{n} skulle vært med");
        }
    }

    #[test]
    fn sti_med_ignorert_del() {
        assert!(ignorer_sti("/Bilder/.DS_Store"));
        assert!(ignorer_sti("/$RECYCLE.BIN/fil.txt"));
        assert!(!ignorer_sti("/Dokumenter/rapport.pdf"));
    }
}

//! Lokal skanning av Skjold Drive-mappen og oversetting mellom relative stier («/Mappe/fil.txt») og disken.

use std::collections::BTreeMap;
use std::fs::Metadata;
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

use crate::ignorer::ignorer_navn;
use crate::modell::Lokal;
use crate::plan::er_utelatt;

pub fn mtime_ms(m: &Metadata) -> i64 {
    m.modified().ok().and_then(|t| t.duration_since(UNIX_EPOCH).ok()).map(|d| d.as_millis() as i64).unwrap_or(0)
}

/// «/Mappe/fil.txt» → `<rot>/Mappe/fil.txt`.
pub fn disksti(rot: &Path, sti: &str) -> PathBuf {
    let mut p = rot.to_path_buf();
    for del in sti.split('/').filter(|d| !d.is_empty()) {
        p.push(del);
    }
    p
}

/// `<rot>/Mappe/fil.txt` → «/Mappe/fil.txt». None når stien ikke er under roten.
pub fn relativ(rot: &Path, fil: &Path) -> Option<String> {
    let r = fil.strip_prefix(rot).ok()?;
    let deler: Vec<String> = r.components().map(|c| c.as_os_str().to_string_lossy().into_owned()).collect();
    if deler.is_empty() {
        return Some("/".into());
    }
    Some(format!("/{}", deler.join("/")))
}

pub fn lokal_fra(sti: &str, m: &Metadata) -> Lokal {
    Lokal { sti: sti.to_string(), mappe: m.is_dir(), mtime: if m.is_dir() { 0 } else { mtime_ms(m) }, storrelse: if m.is_dir() { 0 } else { m.len() } }
}

/// Det som ligger på disken nå (uten ignorerte filer, symbolske lenker og bortvalgte mapper).
pub fn skann(rot: &Path, utelatt: &[String]) -> std::io::Result<BTreeMap<String, Lokal>> {
    skann_med(rot, utelatt, |mappe| std::fs::read_dir(mappe), |_, _| {})
}

pub(crate) fn skann_med(
    rot: &Path,
    utelatt: &[String],
    les_mappe: impl Fn(&Path) -> std::io::Result<std::fs::ReadDir>,
    mut observer: impl FnMut(&str, &Metadata),
) -> std::io::Result<BTreeMap<String, Lokal>> {
    let mut ut = BTreeMap::new();
    let mut ko: Vec<(PathBuf, String)> = vec![(rot.to_path_buf(), String::new())];
    while let Some((mappe, rel)) = ko.pop() {
        // Synkplanen tolker manglende filer som slettet. Aldri gi den en ufullstendig liste.
        for post in les_mappe(&mappe)? {
            let e = post?;
            let navn = e.file_name().to_string_lossy().into_owned();
            if ignorer_navn(&navn) {
                continue;
            }
            let ft = e.file_type()?;
            if ft.is_symlink() {
                continue;
            }
            let sti = format!("{rel}/{navn}");
            if er_utelatt(&sti, utelatt) {
                continue;
            }
            let m = e.metadata()?;
            if m.is_dir() {
                ko.push((e.path(), sti.clone()));
            } else if !m.is_file() {
                continue;
            }
            observer(&sti, &m);
            ut.insert(sti.clone(), lokal_fra(&sti, &m));
        }
    }
    Ok(ut)
}

#[cfg(test)]
mod tester {
    use super::*;

    #[test]
    fn lesefeil_i_undermappe_avbryter_hele_skanningen() {
        let d = tempfile::tempdir().unwrap();
        let album = d.path().join("Album");
        std::fs::create_dir(&album).unwrap();
        std::fs::write(album.join("foto.jpg"), b"original").unwrap();

        let resultat = skann_med(d.path(), &[], |mappe| {
            if mappe == album.as_path() {
                return Err(std::io::ErrorKind::PermissionDenied.into());
            }
            std::fs::read_dir(mappe)
        }, |_, _| {});
        assert!(matches!(resultat, Err(e) if e.kind() == std::io::ErrorKind::PermissionDenied));
        assert!(skann(d.path(), &[]).unwrap().contains_key("/Album/foto.jpg"));
    }

    #[test]
    fn skanner_og_hopper_over() {
        let d = tempfile::tempdir().unwrap();
        std::fs::create_dir_all(d.path().join("A/B")).unwrap();
        std::fs::create_dir_all(d.path().join("Film")).unwrap();
        std::fs::write(d.path().join("A/B/f.txt"), b"hei").unwrap();
        std::fs::write(d.path().join("A/.DS_Store"), b"x").unwrap();
        std::fs::write(d.path().join("Film/a.mkv"), b"x").unwrap();
        let s = skann(d.path(), &["/Film".into()]).unwrap();
        let stier: Vec<&str> = s.keys().map(|k| k.as_str()).collect();
        assert_eq!(stier, vec!["/A", "/A/B", "/A/B/f.txt"]);
        assert_eq!(s["/A/B/f.txt"].storrelse, 3);
        assert!(s["/A"].mappe);
        assert_eq!(relativ(d.path(), &d.path().join("A/B/f.txt")).as_deref(), Some("/A/B/f.txt"));
        assert_eq!(disksti(d.path(), "/A/B/f.txt"), d.path().join("A").join("B").join("f.txt"));
    }
}

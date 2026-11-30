//! Den lokale tilstanden i SQLite: grunnlaget per sti (etag, mtime, størrelse) og siste cursor fra serveren.
//! Databasen ligger i programmets datamappe, ikke i den synkede mappen.

use std::collections::BTreeMap;
use std::path::Path;

use rusqlite::{params, Connection, OptionalExtension};

use crate::modell::Grunnlag;
use crate::plan::under;

pub struct Tilstand {
    db: Connection,
}

impl Tilstand {
    pub fn apne(fil: &Path) -> rusqlite::Result<Self> {
        if let Some(mappe) = fil.parent() {
            let _ = std::fs::create_dir_all(mappe);
        }
        Self::med(Connection::open(fil)?)
    }

    pub fn i_minnet() -> rusqlite::Result<Self> {
        Self::med(Connection::open_in_memory()?)
    }

    fn med(db: Connection) -> rusqlite::Result<Self> {
        db.execute_batch(
            "PRAGMA journal_mode=WAL;
             CREATE TABLE IF NOT EXISTS filer (
               sti TEXT PRIMARY KEY,
               mappe INTEGER NOT NULL,
               etag TEXT NOT NULL,
               mtime INTEGER NOT NULL,
               storrelse INTEGER NOT NULL
             );
             CREATE TABLE IF NOT EXISTS meta (nokkel TEXT PRIMARY KEY, verdi TEXT NOT NULL);",
        )?;
        Ok(Self { db })
    }

    pub fn alle(&self) -> rusqlite::Result<BTreeMap<String, Grunnlag>> {
        let mut q = self.db.prepare("SELECT sti, mappe, etag, mtime, storrelse FROM filer")?;
        let rader = q.query_map([], |r| {
            Ok(Grunnlag { sti: r.get(0)?, mappe: r.get::<_, i64>(1)? != 0, etag: r.get(2)?, mtime: r.get(3)?, storrelse: r.get::<_, i64>(4)? as u64 })
        })?;
        let mut ut = BTreeMap::new();
        for g in rader {
            let g = g?;
            ut.insert(g.sti.clone(), g);
        }
        Ok(ut)
    }

    pub fn hent(&self, sti: &str) -> rusqlite::Result<Option<Grunnlag>> {
        self.db
            .query_row("SELECT sti, mappe, etag, mtime, storrelse FROM filer WHERE sti = ?1", params![sti], |r| {
                Ok(Grunnlag { sti: r.get(0)?, mappe: r.get::<_, i64>(1)? != 0, etag: r.get(2)?, mtime: r.get(3)?, storrelse: r.get::<_, i64>(4)? as u64 })
            })
            .optional()
    }

    pub fn lagre(&self, g: &Grunnlag) -> rusqlite::Result<()> {
        self.db.execute(
            "INSERT INTO filer (sti, mappe, etag, mtime, storrelse) VALUES (?1, ?2, ?3, ?4, ?5)
             ON CONFLICT(sti) DO UPDATE SET mappe = excluded.mappe, etag = excluded.etag, mtime = excluded.mtime, storrelse = excluded.storrelse",
            params![g.sti, g.mappe as i64, g.etag, g.mtime, g.storrelse as i64],
        )?;
        Ok(())
    }

    /// Glemmer stien og alt under den.
    pub fn glem(&self, sti: &str) -> rusqlite::Result<()> {
        self.db.execute("DELETE FROM filer WHERE sti = ?1 OR substr(sti, 1, length(?1) + 1) = ?1 || '/'", params![sti])?;
        Ok(())
    }

    /// Flytter stien og alt under den.
    pub fn flytt(&self, fra: &str, til: &str) -> rusqlite::Result<()> {
        let alle = self.alle()?;
        let tx = self.db.unchecked_transaction()?;
        for (sti, g) in alle.iter().filter(|(s, _)| under(s, fra)) {
            let ny = format!("{til}{}", &sti[fra.len()..]);
            tx.execute("DELETE FROM filer WHERE sti = ?1", params![sti])?;
            tx.execute(
                "INSERT OR REPLACE INTO filer (sti, mappe, etag, mtime, storrelse) VALUES (?1, ?2, ?3, ?4, ?5)",
                params![ny, g.mappe as i64, g.etag, g.mtime, g.storrelse as i64],
            )?;
        }
        tx.commit()
    }

    pub fn tom(&self) -> rusqlite::Result<()> {
        self.db.execute_batch("DELETE FROM filer; DELETE FROM meta;")
    }

    pub fn cursor(&self) -> i64 {
        self.meta("cursor").and_then(|v| v.parse().ok()).unwrap_or(0)
    }

    pub fn sett_cursor(&self, c: i64) -> rusqlite::Result<()> {
        self.sett_meta("cursor", &c.to_string())
    }

    pub fn meta(&self, nokkel: &str) -> Option<String> {
        self.db.query_row("SELECT verdi FROM meta WHERE nokkel = ?1", params![nokkel], |r| r.get(0)).optional().ok().flatten()
    }

    pub fn sett_meta(&self, nokkel: &str, verdi: &str) -> rusqlite::Result<()> {
        self.db.execute("INSERT OR REPLACE INTO meta (nokkel, verdi) VALUES (?1, ?2)", params![nokkel, verdi])?;
        Ok(())
    }
}

#[cfg(test)]
mod tester {
    use super::*;

    fn g(sti: &str) -> Grunnlag {
        Grunnlag { sti: sti.into(), mappe: false, etag: "e".into(), mtime: 1, storrelse: 2 }
    }

    #[test]
    fn lagre_hent_glem_flytt() {
        let t = Tilstand::i_minnet().unwrap();
        for s in ["/M", "/M/a.txt", "/M/U/b.txt", "/Musikk/c.mp3"] {
            t.lagre(&g(s)).unwrap();
        }
        assert_eq!(t.hent("/M/a.txt").unwrap(), Some(g("/M/a.txt")));
        t.flytt("/M", "/N").unwrap();
        let alle: Vec<String> = t.alle().unwrap().into_keys().collect();
        assert_eq!(alle, vec!["/Musikk/c.mp3", "/N", "/N/U/b.txt", "/N/a.txt"]);
        t.glem("/N").unwrap();
        let alle: Vec<String> = t.alle().unwrap().into_keys().collect();
        assert_eq!(alle, vec!["/Musikk/c.mp3"]);
    }

    #[test]
    fn cursor_lagres() {
        let t = Tilstand::i_minnet().unwrap();
        assert_eq!(t.cursor(), 0);
        t.sett_cursor(42).unwrap();
        assert_eq!(t.cursor(), 42);
    }
}

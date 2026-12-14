// Skjold Torden · lagringen: brukere, økter, mine steder, nylig besøkte steder, innstillinger, små valg per bruker og cachen for kildene.
// node:sqlite (innebygd i Node 22), ingen avhengigheter. Alt som gjelder én bruker, slås alltid opp med bruker-id-en.
'use strict';
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

const ny = (prefiks = '') => prefiks + crypto.randomBytes(12).toString('base64url');
const nå = () => Date.now();
const json = (s, d) => { try { return s ? JSON.parse(s) : d } catch (e) { return d } };

const SKJEMA = `
CREATE TABLE IF NOT EXISTS brukere (
  id TEXT PRIMARY KEY, brukernavn TEXT NOT NULL UNIQUE COLLATE NOCASE, navn TEXT NOT NULL DEFAULT '',
  pw_hash TEXT, pw_salt TEXT, rolle TEXT NOT NULL DEFAULT 'bruker',
  skjold_sub TEXT UNIQUE, epost TEXT NOT NULL DEFAULT '', bilde TEXT NOT NULL DEFAULT '',
  valg TEXT NOT NULL DEFAULT '{}', opprettet INTEGER NOT NULL, sist_inne INTEGER
);
CREATE TABLE IF NOT EXISTS okter (
  hash TEXT PRIMARY KEY, bruker_id TEXT NOT NULL REFERENCES brukere(id) ON DELETE CASCADE,
  via TEXT NOT NULL DEFAULT 'passord', opprettet INTEGER NOT NULL, utloper INTEGER NOT NULL, skjold_sid TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS steder (
  bruker_id TEXT NOT NULL REFERENCES brukere(id) ON DELETE CASCADE, id TEXT NOT NULL,
  navn TEXT NOT NULL, eget_navn TEXT NOT NULL DEFAULT '', beskrivelse TEXT NOT NULL DEFAULT '', land TEXT NOT NULL DEFAULT '',
  lat REAL NOT NULL, lon REAL NOT NULL, hoyde REAL, tz TEXT NOT NULL DEFAULT 'Europe/Oslo',
  rekke INTEGER NOT NULL DEFAULT 0, lagt_til INTEGER NOT NULL, PRIMARY KEY (bruker_id, id)
);
CREATE TABLE IF NOT EXISTS nylige (
  bruker_id TEXT NOT NULL REFERENCES brukere(id) ON DELETE CASCADE, id TEXT NOT NULL,
  sted TEXT NOT NULL, besokt INTEGER NOT NULL, PRIMARY KEY (bruker_id, id)
);
CREATE TABLE IF NOT EXISTS innstillinger (nokkel TEXT PRIMARY KEY, verdi TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS bruker_kv (
  bruker_id TEXT NOT NULL REFERENCES brukere(id) ON DELETE CASCADE, nokkel TEXT NOT NULL, verdi TEXT NOT NULL,
  PRIMARY KEY (bruker_id, nokkel)
);
CREATE TABLE IF NOT EXISTS cache (
  url TEXT PRIMARY KEY, kropp TEXT NOT NULL, status INTEGER NOT NULL DEFAULT 200,
  utloper INTEGER NOT NULL, sist_endret TEXT, hentet INTEGER NOT NULL
);
`;

function åpne(dataDir) {
  const fil = dataDir === ':memory:' ? ':memory:' : path.join(dataDir, 'torden.db');
  if (fil !== ':memory:') fs.mkdirSync(dataDir, { recursive: true });
  const db = new DatabaseSync(fil);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  db.exec(SKJEMA);
  return lagStore(db);
}

function lagStore(db) {
  const p = new Map();
  const q = sql => { let s = p.get(sql); if (!s) { s = db.prepare(sql); p.set(sql, s) } return s };
  const tx = fn => { db.exec('BEGIN'); try { const r = fn(); db.exec('COMMIT'); return r } catch (e) { db.exec('ROLLBACK'); throw e } };

  // ── brukere ────────────────────────────────────────────────────────────────
  const bruker = r => r && ({ id: r.id, brukernavn: r.brukernavn, navn: r.navn, rolle: r.rolle, epost: r.epost, bilde: r.bilde,
    skjold: !!r.skjold_sub, harPassord: !!r.pw_hash, valg: json(r.valg, {}), opprettet: r.opprettet, sistInne: r.sist_inne });
  const brukere = {
    antall: () => q('SELECT count(*) n FROM brukere').get().n,
    alle: () => q('SELECT * FROM brukere ORDER BY opprettet').all().map(bruker),
    hent: id => bruker(q('SELECT * FROM brukere WHERE id = ?').get(id)),
    rå: id => q('SELECT * FROM brukere WHERE id = ?').get(id),
    medNavn: n => q('SELECT * FROM brukere WHERE brukernavn = ?').get(String(n || '')),
    medSub: sub => bruker(q('SELECT * FROM brukere WHERE skjold_sub = ?').get(String(sub || ''))),
    lag({ brukernavn, navn = '', hash = null, salt = null, rolle = 'bruker', sub = null, epost = '', bilde = '' }) {
      const id = ny('b_');
      q('INSERT INTO brukere (id, brukernavn, navn, pw_hash, pw_salt, rolle, skjold_sub, epost, bilde, opprettet) VALUES (?,?,?,?,?,?,?,?,?,?)')
        .run(id, brukernavn, navn || brukernavn, hash, salt, rolle, sub, epost, bilde, nå());
      return brukere.hent(id);
    },
    endre(id, f) {
      const felt = { navn: 'navn', rolle: 'rolle', epost: 'epost', bilde: 'bilde', sist_inne: 'sist_inne', skjold_sub: 'skjold_sub' };
      for (const [k, kol] of Object.entries(felt)) if (f[k] !== undefined) q(`UPDATE brukere SET ${kol} = ? WHERE id = ?`).run(f[k], id);
      if (f.valg !== undefined) q('UPDATE brukere SET valg = ? WHERE id = ?').run(JSON.stringify(f.valg || {}), id);
      if (f.hash !== undefined) q('UPDATE brukere SET pw_hash = ?, pw_salt = ? WHERE id = ?').run(f.hash, f.salt, id);
      return brukere.hent(id);
    },
    slett: id => q('DELETE FROM brukere WHERE id = ?').run(id),
    admins: () => q("SELECT count(*) n FROM brukere WHERE rolle = 'admin'").get().n,
  };

  // ── økter (bare hashen av tokenet lagres) ─────────────────────────────────
  const tokHash = t => crypto.createHash('sha256').update(String(t)).digest('hex');
  const okter = {
    lag(brukerId, via, levetidMs, skjoldSid = '') {
      const tok = crypto.randomBytes(32).toString('base64url');
      q('INSERT INTO okter (hash, bruker_id, via, opprettet, utloper, skjold_sid) VALUES (?,?,?,?,?,?)').run(tokHash(tok), brukerId, via, nå(), nå() + levetidMs, String(skjoldSid || ''));
      q('UPDATE brukere SET sist_inne = ? WHERE id = ?').run(nå(), brukerId);
      return tok;
    },
    finn(tok) {
      if (!tok) return null;
      const r = q('SELECT * FROM okter WHERE hash = ?').get(tokHash(tok));
      if (!r) return null;
      if (r.utloper < nå()) { q('DELETE FROM okter WHERE hash = ?').run(r.hash); return null }
      return { brukerId: r.bruker_id, via: r.via };
    },
    slett: tok => q('DELETE FROM okter WHERE hash = ?').run(tokHash(tok)),
    slettFor: brukerId => q('DELETE FROM okter WHERE bruker_id = ?').run(brukerId),
    rydd: () => q('DELETE FROM okter WHERE utloper < ?').run(nå()),
    /** Felles utlogging fra Skjold Cloud: sid → øktene fra den Skjold-økten; bare sub → alle Skjold-øktene til kontoen. */
    slettSkjold({ sub = '', sid = '' } = {}) {
      const b = sub ? q('SELECT id FROM brukere WHERE skjold_sub = ?').get(String(sub)) : null;
      if (sid) return Number(b ? q('DELETE FROM okter WHERE skjold_sid = ? AND bruker_id = ?').run(String(sid), b.id).changes
        : sub ? 0 : q('DELETE FROM okter WHERE skjold_sid = ?').run(String(sid)).changes);
      return b ? Number(q("DELETE FROM okter WHERE bruker_id = ? AND via = 'skjold'").run(b.id).changes) : 0;
    },
  };

  // ── mine steder ────────────────────────────────────────────────────────────
  const sted = r => r && ({ id: r.id, navn: r.eget_navn || r.navn, stedsnavn: r.navn, egetNavn: r.eget_navn, beskrivelse: r.beskrivelse, land: r.land,
    lat: r.lat, lon: r.lon, hoyde: r.hoyde, tz: r.tz, rekke: r.rekke, favoritt: true });
  const steder = {
    alle: b => q('SELECT * FROM steder WHERE bruker_id = ? ORDER BY rekke, lagt_til').all(b).map(sted),
    hent: (b, id) => sted(q('SELECT * FROM steder WHERE bruker_id = ? AND id = ?').get(b, id)),
    lagre(b, s) {
      const rekke = (q('SELECT max(rekke) m FROM steder WHERE bruker_id = ?').get(b).m ?? -1) + 1;
      q(`INSERT INTO steder (bruker_id, id, navn, beskrivelse, land, lat, lon, hoyde, tz, rekke, lagt_til) VALUES (?,?,?,?,?,?,?,?,?,?,?)
         ON CONFLICT(bruker_id, id) DO UPDATE SET navn = excluded.navn, beskrivelse = excluded.beskrivelse, hoyde = coalesce(excluded.hoyde, steder.hoyde)`)
        .run(b, s.id, s.navn, s.beskrivelse || '', s.land || '', s.lat, s.lon, s.hoyde ?? null, s.tz || 'Europe/Oslo', rekke, nå());
      return steder.hent(b, s.id);
    },
    endre(b, id, { egetNavn, rekke }) {
      if (egetNavn !== undefined) q('UPDATE steder SET eget_navn = ? WHERE bruker_id = ? AND id = ?').run(String(egetNavn || '').slice(0, 60), b, id);
      if (rekke !== undefined) q('UPDATE steder SET rekke = ? WHERE bruker_id = ? AND id = ?').run(Math.trunc(rekke) || 0, b, id);
      return steder.hent(b, id);
    },
    sorter: (b, ider) => tx(() => ider.forEach((id, i) => q('UPDATE steder SET rekke = ? WHERE bruker_id = ? AND id = ?').run(i, b, id))),
    slett: (b, id) => q('DELETE FROM steder WHERE bruker_id = ? AND id = ?').run(b, id).changes > 0,
  };

  // ── nylig besøkte steder (de tolv siste) ───────────────────────────────────
  const nylige = {
    alle: b => q('SELECT sted, besokt FROM nylige WHERE bruker_id = ? ORDER BY besokt DESC LIMIT 12').all(b).map(r => ({ ...json(r.sted, {}), besokt: r.besokt })),
    legg(b, s) {
      q('INSERT INTO nylige (bruker_id, id, sted, besokt) VALUES (?,?,?,?) ON CONFLICT(bruker_id, id) DO UPDATE SET sted = excluded.sted, besokt = excluded.besokt')
        .run(b, s.id, JSON.stringify(s), nå());
      q('DELETE FROM nylige WHERE bruker_id = ? AND id NOT IN (SELECT id FROM nylige WHERE bruker_id = ? ORDER BY besokt DESC LIMIT 12)').run(b, b);
    },
    tøm: b => q('DELETE FROM nylige WHERE bruker_id = ?').run(b),
  };

  // ── innstillinger ──────────────────────────────────────────────────────────
  const innstillinger = {
    hent: (k, d = null) => { const r = q('SELECT verdi FROM innstillinger WHERE nokkel = ?').get(k); return r ? json(r.verdi, d) : d },
    sett: (k, v) => v === undefined || v === null
      ? q('DELETE FROM innstillinger WHERE nokkel = ?').run(k)
      : q('INSERT INTO innstillinger (nokkel, verdi) VALUES (?, ?) ON CONFLICT(nokkel) DO UPDATE SET verdi = excluded.verdi').run(k, JSON.stringify(v)),
  };

  // ── små valg per bruker (værappen: vaer_layout, vaer_glimt_p, me_layout) ──
  const kv = {
    hent: (b, k, d = null) => { const r = q('SELECT verdi FROM bruker_kv WHERE bruker_id = ? AND nokkel = ?').get(b, k); return r ? json(r.verdi, d) : d },
    sett: (b, k, v) => v === undefined || v === null
      ? q('DELETE FROM bruker_kv WHERE bruker_id = ? AND nokkel = ?').run(b, k)
      : q('INSERT INTO bruker_kv (bruker_id, nokkel, verdi) VALUES (?, ?, ?) ON CONFLICT(bruker_id, nokkel) DO UPDATE SET verdi = excluded.verdi').run(b, k, JSON.stringify(v)),
  };

  // ── cachen for kildene (src/hent.js) ───────────────────────────────────────
  const cache = {
    hent: url => { const r = q('SELECT * FROM cache WHERE url = ?').get(url); return r && { kropp: r.kropp, status: r.status, utloper: r.utloper, sistEndret: r.sist_endret, hentet: r.hentet } },
    lagre: (url, { kropp, status = 200, utloper, sistEndret = null, hentet = nå() }) =>
      q(`INSERT INTO cache (url, kropp, status, utloper, sist_endret, hentet) VALUES (?,?,?,?,?,?)
         ON CONFLICT(url) DO UPDATE SET kropp = excluded.kropp, status = excluded.status, utloper = excluded.utloper, sist_endret = excluded.sist_endret, hentet = excluded.hentet`)
        .run(url, kropp, status, utloper, sistEndret, hentet),
    forleng: (url, utloper) => q('UPDATE cache SET utloper = ? WHERE url = ?').run(utloper, url),
    rydd: (eldreEnnMs = 2 * 864e5) => Number(q('DELETE FROM cache WHERE utloper < ?').run(nå() - eldreEnnMs).changes),
    tøm: () => Number(q('DELETE FROM cache').run().changes),
    antall: () => q('SELECT count(*) n, coalesce(sum(length(kropp)), 0) b FROM cache').get(),
  };

  return { db, brukere, okter, steder, nylige, innstillinger, kv, cache, tx,
    sikkerhetskopi: fil => db.exec(`VACUUM INTO '${String(fil).replace(/'/g, "''")}'`), lukk: () => db.close() };
}

module.exports = { åpne };

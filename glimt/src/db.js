// Skjold Glimt · lagringen: brukere, økter, samtaler, meldinger, vedlegg, personligheter, tjenestenøkler, innstillinger og
// koblingen til Glimt i Skjoldlab.
// node:sqlite (innebygd i Node 22), ingen avhengigheter. Alt som gjelder én bruker, slås alltid opp med bruker-id-en,
// så en bruker aldri ser eller endrer en annens samtaler.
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
  instruksjoner TEXT NOT NULL DEFAULT '', valg TEXT NOT NULL DEFAULT '{}',
  opprettet INTEGER NOT NULL, sist_inne INTEGER
);
CREATE TABLE IF NOT EXISTS okter (
  hash TEXT PRIMARY KEY, bruker_id TEXT NOT NULL REFERENCES brukere(id) ON DELETE CASCADE,
  via TEXT NOT NULL DEFAULT 'passord', opprettet INTEGER NOT NULL, utloper INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS personligheter (
  id TEXT PRIMARY KEY, bruker_id TEXT NOT NULL REFERENCES brukere(id) ON DELETE CASCADE,
  navn TEXT NOT NULL, prompt TEXT NOT NULL DEFAULT '', opprettet INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS samtaler (
  id TEXT PRIMARY KEY, bruker_id TEXT NOT NULL REFERENCES brukere(id) ON DELETE CASCADE,
  tittel TEXT NOT NULL DEFAULT '', modell TEXT NOT NULL DEFAULT '', system TEXT NOT NULL DEFAULT '',
  personlighet_id TEXT, festet INTEGER NOT NULL DEFAULT 0, valg TEXT NOT NULL DEFAULT '{}',
  opprettet INTEGER NOT NULL, endret INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS samtaler_bruker ON samtaler(bruker_id, endret DESC);
CREATE TABLE IF NOT EXISTS meldinger (
  id TEXT PRIMARY KEY, samtale_id TEXT NOT NULL REFERENCES samtaler(id) ON DELETE CASCADE,
  rolle TEXT NOT NULL, innhold TEXT NOT NULL DEFAULT '', tenking TEXT NOT NULL DEFAULT '',
  modell TEXT NOT NULL DEFAULT '', vedlegg TEXT NOT NULL DEFAULT '[]', info TEXT NOT NULL DEFAULT '{}',
  feil TEXT NOT NULL DEFAULT '', opprettet INTEGER NOT NULL, rekke INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS meldinger_samtale ON meldinger(samtale_id, rekke);
CREATE TABLE IF NOT EXISTS vedlegg (
  id TEXT PRIMARY KEY, bruker_id TEXT NOT NULL REFERENCES brukere(id) ON DELETE CASCADE,
  type TEXT NOT NULL, navn TEXT NOT NULL, mime TEXT NOT NULL DEFAULT '', storrelse INTEGER NOT NULL DEFAULT 0,
  tekst TEXT, data BLOB, opprettet INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS tjenestenokler (
  id TEXT PRIMARY KEY, navn TEXT NOT NULL, hash TEXT NOT NULL UNIQUE, start TEXT NOT NULL,
  opprettet INTEGER NOT NULL, sist_brukt INTEGER, bruk INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS innstillinger (nokkel TEXT PRIMARY KEY, verdi TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS skjoldlab (
  bruker_id TEXT PRIMARY KEY REFERENCES brukere(id) ON DELETE CASCADE, lenke TEXT NOT NULL, via TEXT NOT NULL DEFAULT 'kode',
  navn TEXT NOT NULL DEFAULT '', aktiv INTEGER NOT NULL DEFAULT 1, koblet INTEGER NOT NULL
);
`;

function åpne(dataDir) {
  const fil = dataDir === ':memory:' ? ':memory:' : path.join(dataDir, 'glimt.db');
  if (fil !== ':memory:') fs.mkdirSync(dataDir, { recursive: true });
  const db = new DatabaseSync(fil);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  db.exec(SKJEMA);
  // Felles utlogging: Skjold-økten (sid fra id_token) økten ble startet fra. Eldre databaser får kolonnen her.
  try { db.exec("ALTER TABLE okter ADD COLUMN skjold_sid TEXT NOT NULL DEFAULT ''") } catch (e) { /* finnes */ }
  return lagStore(db);
}

function lagStore(db) {
  const p = new Map();
  const q = sql => { let s = p.get(sql); if (!s) { s = db.prepare(sql); p.set(sql, s) } return s };
  const tx = fn => { db.exec('BEGIN'); try { const r = fn(); db.exec('COMMIT'); return r } catch (e) { db.exec('ROLLBACK'); throw e } };

  // ── brukere ────────────────────────────────────────────────────────────────
  const bruker = r => r && ({ id: r.id, brukernavn: r.brukernavn, navn: r.navn, rolle: r.rolle, epost: r.epost, bilde: r.bilde,
    skjold: !!r.skjold_sub, harPassord: !!r.pw_hash, instruksjoner: r.instruksjoner, valg: json(r.valg, {}), opprettet: r.opprettet, sistInne: r.sist_inne });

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
      const felt = { navn: 'navn', rolle: 'rolle', instruksjoner: 'instruksjoner', epost: 'epost', bilde: 'bilde', sist_inne: 'sist_inne', skjold_sub: 'skjold_sub' };
      for (const [k, kol] of Object.entries(felt)) if (f[k] !== undefined) q(`UPDATE brukere SET ${kol} = ? WHERE id = ?`).run(f[k], id);
      if (f.valg !== undefined) q('UPDATE brukere SET valg = ? WHERE id = ?').run(JSON.stringify(f.valg || {}), id);
      if (f.hash !== undefined) q('UPDATE brukere SET pw_hash = ?, pw_salt = ? WHERE id = ?').run(f.hash, f.salt, id);
      return brukere.hent(id);
    },
    slett: id => tx(() => {
      // Vedlegg og samtaler går med (ON DELETE CASCADE); øktene også.
      q('DELETE FROM brukere WHERE id = ?').run(id);
    }),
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
    /** Felles utlogging fra Skjold Cloud: sid → øktene fra den Skjold-økten; bare sub → alle Skjold-øktene til kontoen. Gir antallet. */
    slettSkjold({ sub = '', sid = '' } = {}) {
      const b = sub ? q('SELECT id FROM brukere WHERE skjold_sub = ?').get(String(sub)) : null;
      if (sid) return Number(b ? q("DELETE FROM okter WHERE skjold_sid = ? AND bruker_id = ?").run(String(sid), b.id).changes
        : sub ? 0 : q("DELETE FROM okter WHERE skjold_sid = ?").run(String(sid)).changes);
      return b ? Number(q("DELETE FROM okter WHERE bruker_id = ? AND via = 'skjold'").run(b.id).changes) : 0;
    },
  };

  // ── personligheter ─────────────────────────────────────────────────────────
  const pers = r => r && ({ id: r.id, navn: r.navn, prompt: r.prompt, opprettet: r.opprettet });
  const personligheter = {
    alle: b => q('SELECT * FROM personligheter WHERE bruker_id = ? ORDER BY navn COLLATE NOCASE').all(b).map(pers),
    hent: (b, id) => pers(q('SELECT * FROM personligheter WHERE bruker_id = ? AND id = ?').get(b, id)),
    lag(b, { navn, prompt }) { const id = ny('p_'); q('INSERT INTO personligheter (id, bruker_id, navn, prompt, opprettet) VALUES (?,?,?,?,?)').run(id, b, navn, prompt || '', nå()); return personligheter.hent(b, id) },
    endre(b, id, { navn, prompt }) {
      if (navn !== undefined) q('UPDATE personligheter SET navn = ? WHERE bruker_id = ? AND id = ?').run(navn, b, id);
      if (prompt !== undefined) q('UPDATE personligheter SET prompt = ? WHERE bruker_id = ? AND id = ?').run(prompt, b, id);
      return personligheter.hent(b, id);
    },
    slett(b, id) {
      q('UPDATE samtaler SET personlighet_id = NULL WHERE bruker_id = ? AND personlighet_id = ?').run(b, id);
      return q('DELETE FROM personligheter WHERE bruker_id = ? AND id = ?').run(b, id).changes > 0;
    },
  };

  // ── samtaler og meldinger ──────────────────────────────────────────────────
  const samtale = r => r && ({ id: r.id, tittel: r.tittel, modell: r.modell, system: r.system, personlighetId: r.personlighet_id || null,
    festet: !!r.festet, valg: json(r.valg, {}), opprettet: r.opprettet, endret: r.endret });
  const melding = r => r && ({ id: r.id, rolle: r.rolle, innhold: r.innhold, tenking: r.tenking, modell: r.modell,
    vedlegg: json(r.vedlegg, []), info: json(r.info, {}), feil: r.feil, opprettet: r.opprettet });

  const samtaler = {
    // Uten tekst: alle. Med tekst: tittel eller innhold i meldingene (ikke store bokstaver).
    liste(b, søk = '') {
      const s = String(søk || '').trim();
      if (!s) return q('SELECT * FROM samtaler WHERE bruker_id = ? ORDER BY festet DESC, endret DESC').all(b).map(samtale);
      const like = '%' + s.replace(/[\\%_]/g, c => '\\' + c) + '%';
      return q(`SELECT * FROM samtaler s WHERE s.bruker_id = ? AND (s.tittel LIKE ? ESCAPE '\\' OR EXISTS
        (SELECT 1 FROM meldinger m WHERE m.samtale_id = s.id AND m.innhold LIKE ? ESCAPE '\\')) ORDER BY s.festet DESC, s.endret DESC LIMIT 200`)
        .all(b, like, like).map(samtale);
    },
    hent: (b, id) => samtale(q('SELECT * FROM samtaler WHERE bruker_id = ? AND id = ?').get(b, id)),
    lag(b, { tittel = '', modell = '', system = '', personlighetId = null, valg = {} } = {}) {
      const id = ny('s_'), t = nå();
      q('INSERT INTO samtaler (id, bruker_id, tittel, modell, system, personlighet_id, valg, opprettet, endret) VALUES (?,?,?,?,?,?,?,?,?)')
        .run(id, b, tittel, modell, system, personlighetId, JSON.stringify(valg || {}), t, t);
      return samtaler.hent(b, id);
    },
    endre(b, id, f) {
      if (!samtaler.hent(b, id)) return null;
      if (f.tittel !== undefined) q('UPDATE samtaler SET tittel = ? WHERE id = ?').run(String(f.tittel).slice(0, 200), id);
      if (f.modell !== undefined) q('UPDATE samtaler SET modell = ? WHERE id = ?').run(String(f.modell), id);
      if (f.system !== undefined) q('UPDATE samtaler SET system = ? WHERE id = ?').run(String(f.system), id);
      if (f.personlighetId !== undefined) q('UPDATE samtaler SET personlighet_id = ? WHERE id = ?').run(f.personlighetId || null, id);
      if (f.festet !== undefined) q('UPDATE samtaler SET festet = ? WHERE id = ?').run(f.festet ? 1 : 0, id);
      if (f.valg !== undefined) q('UPDATE samtaler SET valg = ? WHERE id = ?').run(JSON.stringify(f.valg || {}), id);
      if (f.rør) q('UPDATE samtaler SET endret = ? WHERE id = ?').run(nå(), id);
      return samtaler.hent(b, id);
    },
    slett: (b, id) => q('DELETE FROM samtaler WHERE bruker_id = ? AND id = ?').run(b, id).changes > 0,
    meldinger: (b, id) => samtaler.hent(b, id) ? q('SELECT * FROM meldinger WHERE samtale_id = ? ORDER BY rekke').all(id).map(melding) : null,
  };

  const meldinger = {
    hent: (samtaleId, id) => melding(q('SELECT * FROM meldinger WHERE samtale_id = ? AND id = ?').get(samtaleId, id)),
    lag(samtaleId, { rolle, innhold = '', tenking = '', modell = '', vedlegg = [], info = {}, feil = '' }) {
      const id = ny('m_');
      const rekke = (q('SELECT max(rekke) r FROM meldinger WHERE samtale_id = ?').get(samtaleId).r ?? -1) + 1;
      q('INSERT INTO meldinger (id, samtale_id, rolle, innhold, tenking, modell, vedlegg, info, feil, opprettet, rekke) VALUES (?,?,?,?,?,?,?,?,?,?,?)')
        .run(id, samtaleId, rolle, innhold, tenking, modell, JSON.stringify(vedlegg), JSON.stringify(info), feil, nå(), rekke);
      q('UPDATE samtaler SET endret = ? WHERE id = ?').run(nå(), samtaleId);
      return meldinger.hent(samtaleId, id);
    },
    endre(samtaleId, id, f) {
      for (const k of ['innhold', 'tenking', 'modell', 'feil']) if (f[k] !== undefined) q(`UPDATE meldinger SET ${k} = ? WHERE samtale_id = ? AND id = ?`).run(String(f[k]), samtaleId, id);
      if (f.info !== undefined) q('UPDATE meldinger SET info = ? WHERE samtale_id = ? AND id = ?').run(JSON.stringify(f.info), samtaleId, id);
      if (f.vedlegg !== undefined) q('UPDATE meldinger SET vedlegg = ? WHERE samtale_id = ? AND id = ?').run(JSON.stringify(f.vedlegg), samtaleId, id);
      return meldinger.hent(samtaleId, id);
    },
    /** Sletter meldingen og alt etter den (rediger og generer på nytt). */
    kuttFra(samtaleId, id) {
      const r = q('SELECT rekke FROM meldinger WHERE samtale_id = ? AND id = ?').get(samtaleId, id);
      if (!r) return 0;
      return q('DELETE FROM meldinger WHERE samtale_id = ? AND rekke >= ?').run(samtaleId, r.rekke).changes;
    },
    /** Sletter alt etter meldingen (meldingen selv blir). */
    kuttEtter(samtaleId, id) {
      const r = q('SELECT rekke FROM meldinger WHERE samtale_id = ? AND id = ?').get(samtaleId, id);
      if (!r) return 0;
      return q('DELETE FROM meldinger WHERE samtale_id = ? AND rekke > ?').run(samtaleId, r.rekke).changes;
    },
  };

  // ── vedlegg ────────────────────────────────────────────────────────────────
  const vedleggInfo = r => r && ({ id: r.id, type: r.type, navn: r.navn, mime: r.mime, storrelse: r.storrelse });
  const vedlegg = {
    lag(b, { type, navn, mime, storrelse, tekst = null, data = null }) {
      const id = ny('v_');
      q('INSERT INTO vedlegg (id, bruker_id, type, navn, mime, storrelse, tekst, data, opprettet) VALUES (?,?,?,?,?,?,?,?,?)')
        .run(id, b, type, navn, mime || '', storrelse || 0, tekst, data, nå());
      return vedleggInfo(q('SELECT * FROM vedlegg WHERE id = ?').get(id));
    },
    hent: (b, id) => q('SELECT * FROM vedlegg WHERE bruker_id = ? AND id = ?').get(b, id) || null,
    info: (b, id) => vedleggInfo(vedlegg.hent(b, id)),
    // Vedlegg som ikke ble sendt i en melding innen et døgn, slettes.
    rydd() {
      const gamle = q('SELECT id FROM vedlegg WHERE opprettet < ?').all(nå() - 864e5);
      if (!gamle.length) return 0;
      const brukt = new Set();
      for (const r of q("SELECT vedlegg FROM meldinger WHERE vedlegg != '[]'").all()) for (const v of json(r.vedlegg, [])) brukt.add(v.id);
      let n = 0;
      for (const g of gamle) if (!brukt.has(g.id)) n += q('DELETE FROM vedlegg WHERE id = ?').run(g.id).changes;
      return n;
    },
  };

  // ── tjenestenøkler (bare hashen lagres; nøkkelen vises én gang) ────────────
  const tjenestenokler = {
    alle: () => q('SELECT id, navn, start, opprettet, sist_brukt, bruk FROM tjenestenokler ORDER BY opprettet').all()
      .map(r => ({ id: r.id, navn: r.navn, start: r.start, opprettet: r.opprettet, sistBrukt: r.sist_brukt, bruk: r.bruk })),
    lag(navn) {
      const nøkkel = 'glk_' + crypto.randomBytes(24).toString('base64url');
      const id = ny('k_');
      q('INSERT INTO tjenestenokler (id, navn, hash, start, opprettet) VALUES (?,?,?,?,?)').run(id, navn, tokHash(nøkkel), nøkkel.slice(0, 10), nå());
      return { id, navn, nøkkel };
    },
    sjekk(nøkkel) {
      if (!/^glk_[A-Za-z0-9_-]{20,}$/.test(String(nøkkel || ''))) return null;
      const r = q('SELECT id, navn FROM tjenestenokler WHERE hash = ?').get(tokHash(nøkkel));
      if (r) q('UPDATE tjenestenokler SET sist_brukt = ?, bruk = bruk + 1 WHERE id = ?').run(nå(), r.id);
      return r ? { id: r.id, navn: r.navn } : null;
    },
    slett: id => q('DELETE FROM tjenestenokler WHERE id = ?').run(id).changes > 0,
  };

  // ── Glimt i Skjoldlab: lenken per bruker (sgl_…). Den sendes aldri til nettleseren. ──
  const skjoldlab = {
    hent(b) { const r = q('SELECT * FROM skjoldlab WHERE bruker_id = ?').get(b); return r ? { lenke: r.lenke, via: r.via, navn: r.navn, aktiv: !!r.aktiv, koblet: r.koblet } : null },
    lagre(b, { lenke, via, navn }) {
      q('INSERT INTO skjoldlab (bruker_id, lenke, via, navn, aktiv, koblet) VALUES (?,?,?,?,1,?) ON CONFLICT(bruker_id) DO UPDATE SET lenke = excluded.lenke, via = excluded.via, navn = excluded.navn, aktiv = 1, koblet = excluded.koblet')
        .run(b, lenke, via || 'kode', navn || '', nå());
      return skjoldlab.hent(b);
    },
    endre(b, { aktiv, navn }) {
      if (aktiv !== undefined) q('UPDATE skjoldlab SET aktiv = ? WHERE bruker_id = ?').run(aktiv ? 1 : 0, b);
      if (navn !== undefined) q('UPDATE skjoldlab SET navn = ? WHERE bruker_id = ?').run(String(navn).slice(0, 80), b);
      return skjoldlab.hent(b);
    },
    slett: b => q('DELETE FROM skjoldlab WHERE bruker_id = ?').run(b).changes > 0,
  };

  // ── innstillinger ──────────────────────────────────────────────────────────
  const innstillinger = {
    hent: (k, d = null) => { const r = q('SELECT verdi FROM innstillinger WHERE nokkel = ?').get(k); return r ? json(r.verdi, d) : d },
    sett: (k, v) => v === undefined || v === null
      ? q('DELETE FROM innstillinger WHERE nokkel = ?').run(k)
      : q('INSERT INTO innstillinger (nokkel, verdi) VALUES (?, ?) ON CONFLICT(nokkel) DO UPDATE SET verdi = excluded.verdi').run(k, JSON.stringify(v)),
  };

  return { db, brukere, okter, personligheter, samtaler, meldinger, vedlegg, tjenestenokler, innstillinger, skjoldlab, tx,
    sikkerhetskopi: fil => db.exec(`VACUUM INTO '${String(fil).replace(/'/g, "''")}'`), lukk: () => db.close() };
}

module.exports = { åpne };

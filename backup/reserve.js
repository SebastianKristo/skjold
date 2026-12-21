// Skjold Backup · Reserve på hytta
//
// Skjold Backup på hytta holder en kopi av Skjold-tjenestene hjemme (Drive, Skriv, Notat, Bilder og Stack), og kan starte
// dem her hvis hjemmeserveren går ned. Tjenestene får da de samme Skjold-adressene, fordi kopien har samme
// instance_id, server_id og tunnel-token: cloudflared på hytta blir en ny kobling i den samme tunnelen.
//
//   Kopiering   databasene hvert 5. minutt (SQLite med VACUUM INTO / .backup i containeren, Postgres med pg_dump),
//               mappene hvert 15. minutt (rsync). Alt hentes over SSH fra hjem, mens hjem leder.
//   Leder       flertall av tre stemmer (se reserve-leder.js). «Ta over nå» er en knapp; automatikken er av som standard.
//   Overtakelse legg inn siste kopi og start containerne her (docker compose i docker-compose.reserve.yml).
//   Tilbake     «Gi tilbake»: stopp her, send databasene og filene som ble endret hjem, start tjenestene hjemme.
//   Gjerde      mens hytta leder, stoppes tjenestene hjemme hvis hjem dukker opp igjen (docker stop over SSH).
//   Vakt        GET /api/reserve/vakt svarer tjenestene (Drive, Bilder, Stack) på om de får lede. De spør ved oppstart.
//
// Alle kommandoer går gjennom kjør(node, kommando): over SSH til en node, eller her lokalt (node '' = denne maskinen).
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const { spawn } = require('child_process');
const L = require('./reserve-leder');
const LT = require('./lesetilgang');

// ── Tjenestene (standard: Unraid-malene i install/unraid) ────────────────────
// sqlite: databasefiler som kopieres konsistent. fil = stien i containeren hjemme, mappe/navn = hvor den hører hjemme i
//         reserven (mappe-id under). pg: Postgres i egen container (pg_dump / pg_restore).
// mapper: speiles med rsync. id er også mappenavnet i reserven og i docker-compose.reserve.yml. inn: bare hjem → hytta.
// hjem: containerne hjemme som stoppes/startes. compose: tjenestene i docker-compose.reserve.yml (appene, ikke databasen).
const TJENESTER = {
  drive: { navn: 'Skjold Drive', adresse: 'https://drive.skjold-lab.com',
    sqlite: [{ container: 'skjold-drive', fil: '/data/drive.db', mappe: 'data', navn: 'drive.db' }],
    mapper: [{ id: 'data', hjem: '/mnt/user/appdata/skjold-drive', unntak: ['cache/', 'hytte/'] }, { id: 'filer', hjem: '/mnt/user/drive' }],
    hjem: ['skjold-drive'], compose: ['drive'] },
  skriv: { navn: 'Skjold Skriv', adresse: '',
    sqlite: [{ container: 'skjold-skriv', fil: '/data/kobling.db', mappe: 'data', navn: 'kobling.db' }],
    mapper: [{ id: 'data', hjem: '/mnt/user/appdata/skjold-dokumenter/skriv', unntak: ['backups/', 'hytte/'] }],
    hjem: ['skjold-skriv'], compose: ['skriv'] },
  notat: { navn: 'Skjold Notat', adresse: '',
    // Én container: Postgres er inne i skjold-notat (har du fortsatt de fire gamle, sett «database-container» til
    // skjold-notat-db og containerne hjemme til skjold-notat og skjold-notat-api).
    pg: { container: 'skjold-notat', reserve: 'notat', bruker: 'marg', db: 'marg', navn: 'notat.pgdump' },
    mapper: [{ id: 'filer', hjem: '/mnt/user/appdata/skjold-dokumenter/notat/filer' }],
    hjem: ['skjold-notat'], compose: ['notat'] },
  bilder: { navn: 'Skjold Bilder', adresse: 'https://bilder.skjold-lab.com',
    // Én container med Postgres inni (bilder/docker): pg_dump og gjenoppretting går mot selve skjold-bilder.
    pg: { container: 'skjold-bilder', reserve: 'bilder', bruker: 'bilder', db: 'bilder', navn: 'bilder.pgdump' },
    // Immich-biblioteket leses bare (Bilder viser filene der). Immich selv kjøres ikke på hytta.
    mapper: [{ id: 'upload', hjem: '/mnt/user/bilder/skjold', unntak: ['encoded-video/'] }, { id: 'immich', hjem: '', inn: true }],
    hjem: ['skjold-bilder'], compose: ['bilder'] },
  stack: { navn: 'Skjold Stack', adresse: '',
    mapper: [{ id: 'data', hjem: '/mnt/user/appdata/skjold/stack' }],
    hjem: ['skjold-stack'], compose: ['stack'] },
};
const IDS = Object.keys(TJENESTER);

const q = s => "'" + String(s).replace(/'/g, "'\\''") + "'";
const sisteLinje = s => String(s || '').trim().split('\n').filter(Boolean).pop() || '';
const fmtB = b => b == null ? '—' : b >= 1e12 ? (b / 1e12).toFixed(2) + ' TB' : b >= 1e9 ? (b / 1e9).toFixed(1) + ' GB' : b >= 1e6 ? Math.round(b / 1e6) + ' MB' : b >= 1e3 ? Math.round(b / 1e3) + ' kB' : b + ' B';

// Konsistent kopi av en SQLite-database i containeren hjemme, skrevet til stdout. Bruker sqlite3 hvis containeren har det,
// ellers node:sqlite (VACUUM INTO). Begge er trygge mens tjenesten skriver.
const SQLITE_JS = 'const[f,t]=process.argv.slice(1);const S=require("node:sqlite");const d=new S.DatabaseSync(f,{readOnly:true});d.exec("VACUUM INTO \'"+t.replace(/\'/g,"\'\'")+"\'");d.close()';
// Fila må finnes: sqlite3 lager ellers en tom database, og en tom kopi skal aldri erstatte en god.
const SQLITE_SH = '[ -f "$1" ] || { echo "Fant ikke databasen $1 i containeren" >&2; exit 1; }; d=$(mktemp -d) || exit 1; t="$d/kopi.db"; ' +
  'if command -v sqlite3 >/dev/null 2>&1; then sqlite3 -readonly "$1" ".backup \'$t\'"; else node -e "$2" "$1" "$t" 2>/dev/null || node --experimental-sqlite -e "$2" "$1" "$t"; fi ' +
  '&& cat "$t"; s=$?; rm -rf "$d"; exit $s';
// Med lesetilgang hjemme (lesetilgang.js) leser den tvungne kommandoen bare «: skjold-les …»-delen og kjører sitt eget,
// faste skript. Uten den kjøres resten som før.
const sqliteCmd = (container, fil) => `: skjold-les sqlite ${container} ${LT.b64(fil)}; docker exec ${q(container)} sh -c ${q(SQLITE_SH)} sh ${q(fil)} ${q(SQLITE_JS)}`;
const pgDumpCmd = (container, pg) => `: skjold-les pgdump ${container} ${pg.bruker} ${pg.db}; docker exec ${q(container)} pg_dump -U ${q(pg.bruker)} -d ${q(pg.db)} -Fc`;
const gyldigNavn = s => /^[A-Za-z0-9_.-]+$/.test(String(s || ''));
// Legger en dump inn i en tom database (dropdb + createdb + pg_restore). fil tom = fra stdin.
// Containere med Postgres og app sammen (Skjold Bilder) har skjold-db-gjenopprett, som setter appen på pause mens
// databasen legges inn. Da brukes den.
const PG_RESTORE_SH = 'i=0; until pg_isready -q -U "$1"; do i=$((i+1)); [ "$i" -gt 90 ] && { echo "Postgres svarer ikke" >&2; exit 1; }; sleep 1; done; ' +
  'if command -v skjold-db-gjenopprett >/dev/null 2>&1; then exec skjold-db-gjenopprett "$1" "$2" "$3"; fi; ' +
  'dropdb -U "$1" --if-exists --force "$2" && createdb -U "$1" "$2" && if [ -n "$3" ]; then pg_restore -U "$1" -d "$2" --no-owner --exit-on-error "$3"; else pg_restore -U "$1" -d "$2" --no-owner --exit-on-error; fi';
const pgRestoreCmd = (container, pg, fil) => `docker exec ${fil ? '' : '-i '}${q(container)} sh -c ${q(PG_RESTORE_SH)} sh ${q(pg.bruker)} ${q(pg.db)} ${q(fil || '')}`;
const PG_READY_SH = 'i=0; until pg_isready -q -U "$1"; do i=$((i+1)); [ "$i" -gt 90 ] && { echo "Postgres svarer ikke" >&2; exit 1; }; sleep 1; done';

// Sjekker at en kopi er en hel SQLite-database (header + quick_check).
function sjekkSqlite(f) {
  const fd = fs.openSync(f, 'r'), b = Buffer.alloc(16); fs.readSync(fd, b, 0, 16, 0); fs.closeSync(fd);
  if (b.toString('latin1') !== 'SQLite format 3\0') throw new Error('kopien er ikke en SQLite-database');
  let S; try { S = require('node:sqlite') } catch (e) { return }
  const d = new S.DatabaseSync(f, { readOnly: true });
  try {
    const r = d.prepare('PRAGMA quick_check').get(); if (Object.values(r)[0] !== 'ok') throw new Error('kopien er skadet: ' + Object.values(r)[0]);
    // En database uten tabeller er aldri en ekte kopi (feil sti, eller en tom fil som ble laget underveis).
    if (!d.prepare("SELECT count(*) AS n FROM sqlite_master WHERE type='table'").get().n) throw new Error('kopien er tom (ingen tabeller)');
  } finally { d.close() }
}
// Konsistent kopi av en SQLite-fil her (WAL tas med). Brukes ved tilbakeføring.
function vacuumInto(fra, til) {
  const S = require('node:sqlite'); fs.rmSync(til, { force: true });
  const d = new S.DatabaseSync(fra); try { d.exec(`VACUUM INTO '${til.replace(/'/g, "''")}'`) } finally { d.close() }
}
function sjekkPgDump(f) {
  const fd = fs.openSync(f, 'r'), b = Buffer.alloc(5); fs.readSync(fd, b, 0, 5, 0); fs.closeSync(fd);
  if (b.toString('latin1') !== 'PGDMP') throw new Error('kopien er ikke en pg_dump (custom-format)');
}

module.exports = function reserve(ctx) {
  const { cfg, saveCfg, DEST_ROOT, DATA } = ctx;
  const log = (msg, kind = 'info') => ctx.log('reserve', msg, kind);
  const emit = ctx.emit || (() => {});
  // Adressene her (helsesjekk, varsel, tjenestene) skrives inn av eieren: IP-adressen sjekkes ved tilkoblingen (trygg-url.js).
  const fetchFn = ctx.fetch || require('./trygg-url').tryggFetch;
  const nå = ctx.now || Date.now;
  const isLocal = ctx.isLocal || (() => false);
  const nodeCmd = ctx.nodeCmd || ((n, c) => ['ssh', [...ctx.sshArgs(ctx.sshTarget(n)), c]]);

  cfg.reserve = { på: false, hjemNode: '', hjemTailscale: '', hjemHelse: '', dockerNode: '', composeMappe: '/opt/skjold-reserve',
    mappe: '', automatikk: false, ventMin: 5, dbMin: 5, filMin: 15, gjerde: true, varselUrl: '', cloudUrl: process.env.SKJOLD_CLOUD_URL || '',
    sikringMappe: '/mnt/user/appdata/skjold-reserve-sikring', tjenester: {}, ...(cfg.reserve || {}) };
  const R = cfg.reserve;
  if (!R.nokkel) { R.nokkel = crypto.randomBytes(20).toString('hex'); saveCfg() }

  // Tilstanden (leder, fase, epoke) og kopiene lagres for seg, så den overlever omstart og aldri blir borte i config.json.
  const TF = path.join(DATA, 'reserve.json');
  const lesT = () => { try { return JSON.parse(fs.readFileSync(TF, 'utf8')) } catch (e) { return {} } };
  let lagret = lesT();
  let T = { ...L.nyTilstand(), ...(lagret.t || {}) };
  const kopier = lagret.kopier || {};      // id → { db: {at, ok, bytes, feil}, filer: {at, ok, bytes, filer, feil} }
  const hendelser = (lagret.logg || []).slice(-100);
  function lagre() { const tmp = TF + '.tmp'; fs.writeFileSync(tmp, JSON.stringify({ t: T, kopier, logg: hendelser.slice(-100) }, null, 2)); fs.renameSync(tmp, TF) }
  function settT(ny, hva) { T = ny; if (hva) hendelse(hva); lagre(); emit('reserve.status', { leder: L.lederNå(T), fase: T.fase }) }
  function hendelse(msg, kind = 'info') { hendelser.push({ at: nå(), msg, kind }); if (hendelser.length > 100) hendelser.shift(); log(msg, kind) }

  const rot = () => path.resolve(R.mappe || path.join(DEST_ROOT, 'reserve'));
  const tjDir = id => path.join(rot(), id);
  const kopiDir = id => path.join(tjDir(id), '.kopi');
  // Tjenesten slik den er satt opp: standard + det eieren har endret.
  function tj(id) {
    const d = TJENESTER[id], o = R.tjenester[id] || {}, stier = o.stier || {};
    return { id, navn: d.navn, på: !!o.på, adresse: o.adresse != null ? o.adresse : d.adresse, hjemNode: o.hjemNode || R.hjemNode,
      sqlite: (d.sqlite || []).map(s => ({ ...s, container: (o.dbContainer || s.container) })),
      pg: d.pg ? { ...d.pg, container: o.dbContainer || d.pg.container } : null,
      mapper: d.mapper.map(m => ({ ...m, hjem: stier[m.id] != null ? stier[m.id] : m.hjem })),
      hjem: o.hjemContainere && o.hjemContainere.length ? o.hjemContainere : d.hjem, compose: d.compose };
  }
  const aktive = () => IDS.filter(id => (R.tjenester[id] || {}).på).map(tj);

  // ── Kommandoer ──
  let barn = new Set();
  function kjør(node, cmd, o = {}) {
    const [bin, args] = !node || isLocal(node) ? ['sh', ['-c', cmd]] : nodeCmd(node, cmd);
    return new Promise((ok, no) => {
      let p; try { p = spawn(bin, args, { stdio: [o.inn ? 'pipe' : 'ignore', 'pipe', 'pipe'] }) } catch (e) { return no(e) }
      barn.add(p);
      let out = '', err = '', ws = null, skrevet = Promise.resolve();
      if (o.ut) { ws = fs.createWriteStream(o.ut); skrevet = new Promise(r => { ws.on('close', r); ws.on('error', r) }); p.stdout.pipe(ws) }
      else p.stdout.on('data', d => { out += d; if (out.length > 4e6) out = out.slice(-1e6) });
      p.stderr.on('data', d => { err += d; if (err.length > 1e5) err = err.slice(-2e4) });
      if (o.inn) { const rs = fs.createReadStream(o.inn); rs.on('error', () => { try { p.kill() } catch (e) {} }); p.stdin.on('error', () => {}); rs.pipe(p.stdin) }
      const tid = setTimeout(() => { try { p.kill('SIGKILL') } catch (e) {} }, o.ms || 3600e3);
      p.on('error', e => { clearTimeout(tid); barn.delete(p); no(new Error(e.code === 'ENOENT' ? `${bin} finnes ikke her` : e.message)) });
      p.on('close', async code => {
        clearTimeout(tid); barn.delete(p); await skrevet;
        code === 0 ? ok(out) : no(new Error(sisteLinje(err) || `avsluttet med kode ${code}`));
      });
    });
  }
  const stoppAlt = () => { for (const p of barn) try { p.kill('SIGKILL') } catch (e) {} };

  // rsync mellom en node og en mappe her. retning 'hent' (node → her) eller 'send' (her → node, aldri sletting,
  // overskriver ikke filer som er nyere der).
  function rsync(node, fjern, lokal, retning, unntak = []) {
    let fjernArg, base = ['-a', '--partial', '--stats', ...(ctx.rsyncValg ? ctx.rsyncValg(node) : [])];
    if (!node || isLocal(node)) fjernArg = fjern.replace(/\/+$/, '') + '/';
    else {
      const t = ctx.sshTarget(node), e = 'ssh ' + ctx.sshArgs(t).slice(0, -1).map(a => /[\s'"]/.test(a) ? `'${a}'` : a).join(' ');
      fjernArg = `${t.addr}:${fjern.replace(/\/+$/, '')}/`; base.push('-e', e);
    }
    const lok = lokal.replace(/\/+$/, '') + '/';
    const ex = unntak.map(u => '--exclude=' + u);
    const args = retning === 'hent' ? [...base, ...ex, fjernArg, lok] : [...base, '--update', ...ex, lok, fjernArg];
    if (retning === 'hent') fs.mkdirSync(lok, { recursive: true });
    return new Promise((ok, no) => {
      const p = spawn('rsync', args); barn.add(p); let out = '', err = '';
      p.stdout.on('data', d => { out += d; if (out.length > 4e6) out = out.slice(-1e6) });
      p.stderr.on('data', d => { err += d; if (err.length > 1e5) err = err.slice(-2e4) });
      p.on('error', e => { barn.delete(p); no(new Error(e.code === 'ENOENT' ? 'rsync er ikke installert her' : e.message)) });
      p.on('close', code => {
        barn.delete(p);
        if (code !== 0 && code !== 24) return no(new Error(sisteLinje(err) || `rsync avsluttet med ${code}`));
        const tall = re => { const m = re.exec(out); return m ? Number(m[1].replace(/[,.]/g, '')) : null };
        ok({ bytes: tall(/Total file size:\s*([\d,.]+)/), filer: tall(/Number of files:\s*([\d,.]+)/), overført: tall(/Number of regular files transferred:\s*([\d,.]+)/) });
      });
    });
  }
  // Databasefilene speiles ikke (de kommer som konsistente kopier).
  const dbUnntak = (t, m) => t.sqlite.filter(s => s.mappe === m.id).flatMap(s => [s.navn, s.navn + '-wal', s.navn + '-shm', s.navn + '-journal']);

  // docker compose på hytta.
  const compose = args => kjør(R.dockerNode, `cd ${q(R.composeMappe)} && docker compose -f docker-compose.reserve.yml ${args}`, { ms: 30 * 60e3 });
  const pgReserve = t => TJENESTER[t.id].pg.container;    // container_name i docker-compose.reserve.yml (samme som hjemme som standard)

  // ── Kopiering hjem → hytta ──
  async function kopierDb(t) {
    const dir = kopiDir(t.id); fs.mkdirSync(dir, { recursive: true });
    const start = nå(); let bytes = 0;
    try {
      for (const s of t.sqlite) {
        const tmp = path.join(dir, s.navn + '.ny');
        await kjør(t.hjemNode, sqliteCmd(s.container, s.fil), { ut: tmp, ms: 30 * 60e3 });
        sjekkSqlite(tmp); fs.renameSync(tmp, path.join(dir, s.navn)); bytes += fs.statSync(path.join(dir, s.navn)).size;
      }
      if (t.pg) {
        const tmp = path.join(dir, t.pg.navn + '.ny');
        await kjør(t.hjemNode, pgDumpCmd(t.pg.container, t.pg), { ut: tmp, ms: 60 * 60e3 });
        sjekkPgDump(tmp); fs.renameSync(tmp, path.join(dir, t.pg.navn)); bytes += fs.statSync(path.join(dir, t.pg.navn)).size;
      }
      kopier[t.id] = { ...(kopier[t.id] || {}), db: { at: nå(), ok: true, bytes, ms: nå() - start } };
    } catch (e) {
      kopier[t.id] = { ...(kopier[t.id] || {}), db: { ...((kopier[t.id] || {}).db || {}), forsøk: nå(), ok: false, feil: e.message } };
      hendelse(`${t.navn}: databasekopien feilet: ${e.message}`, 'warn');
    }
    lagre(); emit('reserve.status', {});
    return kopier[t.id].db;
  }
  async function kopierFiler(t) {
    const start = nå(); let bytes = 0, filer = 0;
    try {
      for (const m of t.mapper) {
        if (!m.hjem) continue;
        const r = await rsync(t.hjemNode, m.hjem, path.join(tjDir(t.id), m.id), 'hent', [...(m.unntak || []), ...dbUnntak(t, m)]);
        bytes += r.bytes || 0; filer += r.filer || 0;
      }
      kopier[t.id] = { ...(kopier[t.id] || {}), filer: { at: nå(), ok: true, bytes, filer, ms: nå() - start } };
    } catch (e) {
      kopier[t.id] = { ...(kopier[t.id] || {}), filer: { ...((kopier[t.id] || {}).filer || {}), forsøk: nå(), ok: false, feil: e.message } };
      hendelse(`${t.navn}: kopien av filene feilet: ${e.message}`, 'warn');
    }
    lagre(); emit('reserve.status', {});
    return kopier[t.id].filer;
  }

  // ── Stemmene ──
  let vurdering = null, sistVurdert = 0;
  async function offentligSvar(url) {
    try {
      const r = await fetchFn(url.replace(/\/+$/, '') + '/api/health', { redirect: 'manual', signal: AbortSignal.timeout(8000) });
      try { await r.arrayBuffer() } catch (e) {}
      return { status: r.status, sted: r.headers.get('x-skjold-sted') || '' };
    } catch (e) { return { feil: e.message } }
  }
  async function internett() {
    for (const u of [R.cloudUrl, 'https://www.cloudflare.com/cdn-cgi/trace'].filter(Boolean)) {
      try { const r = await fetchFn(u, { redirect: 'manual', signal: AbortSignal.timeout(8000) }); try { await r.arrayBuffer() } catch (e) {} return true } catch (e) {}
    }
    return false;
  }
  async function direkte() {
    const forsøk = [];
    if (R.hjemNode) forsøk.push(kjør(R.hjemNode, LT.kmd.ping(), { ms: 12000 }).then(() => true, () => false));
    if (R.hjemHelse) forsøk.push(fetchFn(R.hjemHelse, { signal: AbortSignal.timeout(8000) }).then(r => r.status > 0, () => false));
    if (!forsøk.length) return 'ukjent';
    return (await Promise.all(forsøk)).some(Boolean) ? 'lever' : 'borte';
  }
  function tailscale() {
    const tn = ctx.tailnet ? ctx.tailnet() : null, navn = R.hjemTailscale || R.hjemNode;
    if (!tn || !tn.ok || !navn) return 'ukjent';
    const p = (tn.peers || []).find(x => x.name === navn || x.host === navn || x.ip === navn);
    return !p ? 'ukjent' : p.online ? 'lever' : 'borte';
  }
  async function vurderNå() {
    const adr = aktive().map(t => t.adresse).filter(Boolean);
    const [d, net, off] = await Promise.all([direkte(), internett(), Promise.all(adr.map(offentligSvar))]);
    const offentlig = L.samleOffentlig(off.map(s => L.tolkOffentlig(s, 'hytta')));
    vurdering = { ...L.vurder({ direkte: d, tailscale: tailscale(), offentlig, internett: net }), at: nå(), adresser: adr.map((a, i) => ({ adresse: a, ...off[i] })) };
    sistVurdert = nå();
    return vurdering;
  }

  // ── Varsler: Unraid-varsel (som før) og eventuelt en webhook (f.eks. ntfy) ──
  async function varsle(tittel, tekst, nivå = 'warning') {
    hendelse(`${tittel}: ${tekst}`, nivå === 'alert' ? 'fail' : 'warn');
    try { ctx.notify && await ctx.notify(tittel, tekst, nivå) } catch (e) {}
    if (R.varselUrl && /^https?:\/\//.test(R.varselUrl)) {
      const t = '=?UTF-8?B?' + Buffer.from(tittel).toString('base64') + '?=';
      await fetchFn(R.varselUrl, { method: 'POST', headers: { Title: t, Priority: nivå === 'alert' ? '5' : '4', 'content-type': 'text/plain; charset=utf-8' }, body: tekst, signal: AbortSignal.timeout(10000) }).catch(() => {});
    }
  }

  // ── Overtakelse ──
  let drift = null;   // { hva, start, steg: [] }
  const nyDrift = hva => (drift = { hva, start: nå(), steg: [] });
  const steg = (tekst, ok = true, detalj = '') => { drift.steg.push({ tekst, ok, detalj, at: nå() }); emit('reserve.drift', { tekst, ok }); if (!ok) log(tekst + (detalj ? ': ' + detalj : ''), 'warn') };

  // Hva hver tjeneste har av kopier (for «Test overtakelse» og før overtakelsen).
  function harKopi(t) {
    const mangler = [];
    for (const s of t.sqlite) if (!fs.existsSync(path.join(kopiDir(t.id), s.navn))) mangler.push(s.navn);
    if (t.pg && !fs.existsSync(path.join(kopiDir(t.id), t.pg.navn))) mangler.push(t.pg.navn);
    return mangler;
  }

  // Stopper appene hjemme (best mulig). Databasecontainerne får stå, så tilbakeføringen kan bruke dem.
  async function gjerde(liste, ms = 20000) {
    const navn = [...new Set(liste.flatMap(t => t.hjem))];
    if (!navn.length || !R.hjemNode) return { ok: false, feil: 'ingen hjem-node' };
    const cmd = `for c in ${navn.map(q).join(' ')}; do if [ "$(docker inspect -f '{{.State.Running}}' "$c" 2>/dev/null)" = true ]; then docker stop "$c" >/dev/null && echo "$c"; fi; done; true`;
    try { const ut = (await kjør(R.hjemNode, cmd, { ms })).trim(); return { ok: true, stoppet: ut ? ut.split('\n') : [] } } catch (e) { return { ok: false, feil: e.message } }
  }

  async function startTjeneste(t) {
    // SQLite: legg siste kopi der containeren leser den, og fjern gammel WAL.
    for (const s of t.sqlite) {
      const mål = path.join(tjDir(t.id), s.mappe, s.navn); fs.mkdirSync(path.dirname(mål), { recursive: true });
      for (const x of ['-wal', '-shm', '-journal']) fs.rmSync(mål + x, { force: true });
      fs.copyFileSync(path.join(kopiDir(t.id), s.navn), mål + '.ny'); fs.renameSync(mål + '.ny', mål);
    }
    if (t.pg) {
      await compose('up -d ' + q(t.pg.reserve));
      await kjør(R.dockerNode, pgRestoreCmd(pgReserve(t), t.pg, '/kopi/' + t.pg.navn), { ms: 60 * 60e3 });
      // Er databasen i samme container som tjenesten (Notat), startes den på nytt, så den leser den nye databasen
      // (koblingen til Skjold Cloud, innstillingene) fra start.
      if (t.compose.includes(t.pg.reserve)) await compose('restart ' + q(t.pg.reserve));
    }
    await compose('up -d ' + t.compose.map(q).join(' '));
  }

  // tving: uten flertall (eieren har bekreftet). prøve: bare sjekk, endre ingenting.
  async function taOver({ tving = false, prøve = false, av = 'eieren' } = {}) {
    if (drift && !drift.ferdig) throw new Error('En overtakelse eller tilbakeføring pågår allerede.');
    nyDrift(prøve ? 'test' : 'ta-over');
    const liste = aktive();
    try {
      if (!prøve && T.leder === 'hytta') throw new Error('Hytta leder allerede.');
      if (!liste.length) throw new Error('Ingen tjenester er slått på i reserven.');
      const v = await vurderNå();
      steg(`Stemmer: ${v.borte} av 3 sier at hjem er borte. ${v.grunn}`, v.kanTaOver, Object.entries(v.stemmer).map(([k, x]) => k + ': ' + x).join(' · ') + (v.internett ? '' : ' · ingen internett'));
      if (!v.kanTaOver && !tving && !prøve) throw new Error('Hytta tar ikke over: ' + v.grunn);
      const klare = [];
      for (const t of liste) {
        const m = harKopi(t), k = kopier[t.id] || {};
        const alder = k.db && k.db.at ? Math.round((nå() - k.db.at) / 60e3) : null;
        if (m.length) steg(`${t.navn}: mangler kopi (${m.join(', ')})`, false, 'Startes ikke. Vent til første kopi er tatt.');
        else { klare.push(t); steg(`${t.navn}: kopi klar${alder != null ? `, databasen er ${alder} min gammel` : ''}${k.filer && k.filer.at ? `, filene ${Math.round((nå() - k.filer.at) / 60e3)} min` : ''}`) }
      }
      if (prøve) {
        try { await kjør(R.dockerNode, `cd ${q(R.composeMappe)} && docker compose -f docker-compose.reserve.yml config -q`, { ms: 30000 }); steg('Docker og docker-compose.reserve.yml på hytta er klare') }
        catch (e) { steg('Docker på hytta svarer ikke', false, e.message) }
        if (R.hjemNode) { try { await kjør(R.hjemNode, LT.kmd.docker(), { ms: 15000 }); steg(`Når Docker hjemme (${R.hjemNode}) med lesetilgang`) } catch (e) { steg(`Når ikke Docker hjemme (${R.hjemNode})`, false, e.message) } }
        steg('Tørrkjøring: ingenting er endret.');
        return { ok: true, prøve: true, steg: drift.steg, vurdering: v };
      }
      if (!klare.length) throw new Error('Ingen tjenester har kopi ennå.');
      stoppAlt();
      settT(L.startOvertakelse(T, nå(), av), `Hytta tar over (epoke ${T.epoke + 1}${tving ? ', tvunget' : ''}).`);
      const g = await gjerde(liste, 10000);
      steg(g.ok ? (g.stoppet.length ? 'Stoppet tjenestene hjemme: ' + g.stoppet.join(', ') : 'Ingen tjenester kjørte hjemme')
        : LT.avvist(g.feil) ? 'Hjem gir hytta bare lesetilgang: tjenestene hjemme spør vakten her før de starter, og venter mens hytta leder'
        : 'Fikk ikke kontakt med Docker hjemme (ventet)', true, LT.avvist(g.feil) ? '' : g.feil || '');
      let feil = 0;
      for (const t of klare) {
        try { await startTjeneste(t); steg(`${t.navn} kjører på hytta`) } catch (e) { feil++; steg(`${t.navn} startet ikke`, false, e.message) }
      }
      settT(L.ferdigOvertakelse(T), feil ? `Hytta leder, men ${feil} tjeneste(r) startet ikke.` : 'Hytta leder. Skjold-adressene går hit.');
      varsle('Skjold-reserven: hytta har tatt over', feil ? `${feil} tjeneste(r) startet ikke. Se Skjold Backup → Reserve.` : 'Tjenestene kjører på hytta. Trykk «Gi tilbake» når hjem er oppe igjen.', 'alert').catch(() => {});
      return { ok: !feil, steg: drift.steg };
    } catch (e) {
      steg(e.message, false);
      return { ok: false, feil: e.message, steg: drift.steg };
    } finally { drift.ferdig = nå() }
  }

  // ── Tilbakeføring ──
  async function giTilbake({ av = 'eieren' } = {}) {
    if (drift && !drift.ferdig) throw new Error('En overtakelse eller tilbakeføring pågår allerede.');
    nyDrift('gi-tilbake');
    const liste = aktive(), ts = new Date(nå()).toISOString().replace(/[:.]/g, '-').slice(0, 19);
    try {
      if (T.leder !== 'hytta' || T.fase !== 'leder') throw new Error('Hytta leder ikke nå.');
      if (!R.hjemNode) throw new Error('Velg hjem-noden først (Reserve → Innstillinger).');
      try { await kjør(R.hjemNode, LT.kmd.docker(), { ms: 15000 }) } catch (e) { throw new Error('Når ikke Docker hjemme: ' + e.message) }
      steg('Hjem svarer');
    } catch (e) { steg(e.message, false); drift.ferdig = nå(); return { ok: false, feil: e.message, steg: drift.steg } }
    // Lesetilgang hjemme (anbefalt): hytta kan ikke skrive dit. Da gjør hytta alt klart, og hjem henter selv.
    const streng = await kjør(R.hjemNode, 'true', { ms: 15000 }).then(() => false, e => LT.avvist(e.message));
    if (streng) return forberedHjemHenter(liste, ts);

    settT(L.startTilbakeføring(T, nå()), 'Gir tilbake til hjem. Tjenestene står stille til det er ferdig.');
    try {
      const apper = [...new Set(liste.flatMap(t => t.compose))];
      await compose('stop ' + apper.map(q).join(' ')); steg('Stoppet tjenestene på hytta');
      const g = await gjerde(liste); if (!g.ok) throw new Error('Fikk ikke stoppet tjenestene hjemme: ' + g.feil);
      steg(g.stoppet.length ? 'Stoppet tjenestene hjemme: ' + g.stoppet.join(', ') : 'Tjenestene hjemme var stoppet');
      if (liste.some(t => t.pg || t.sqlite.length)) await kjør(R.hjemNode, `mkdir -p ${q(R.sikringMappe)}`);
      for (const t of liste) {
        for (const s of t.sqlite) {
          const her = path.join(tjDir(t.id), s.mappe, s.navn), tilbake = path.join(kopiDir(t.id), s.navn + '.tilbake');
          if (!fs.existsSync(her)) continue;
          vacuumInto(her, tilbake); sjekkSqlite(tilbake);
          const hjemSti = (t.mapper.find(m => m.id === s.mappe) || {}).hjem;
          if (!hjemSti) throw new Error(`${t.navn}: vet ikke hvor ${s.navn} ligger hjemme`);
          const f = path.posix.join(hjemSti, s.navn), sikring = path.posix.join(R.sikringMappe, `${t.id}-${s.navn}.før-tilbakeføring-${ts}`);
          // Den gamle databasen hjemme tas vare på (endringer fra minuttene før strømbruddet ligger der).
          await kjør(t.hjemNode, `if [ -f ${q(f)} ]; then cp -p ${q(f)} ${q(sikring)}; fi; rm -f ${q(f + '-wal')} ${q(f + '-shm')} ${q(f + '-journal')}`);
          await kjør(t.hjemNode, `cat > ${q(f + '.ny')} && { [ -f ${q(sikring)} ] && chown --reference=${q(sikring)} ${q(f + '.ny')} 2>/dev/null; true; } && mv ${q(f + '.ny')} ${q(f)}`, { inn: tilbake, ms: 60 * 60e3 });
          steg(`${t.navn}: ${s.navn} sendt hjem (den gamle er tatt vare på i ${R.sikringMappe})`);
        }
        if (t.pg) {
          const tilbake = path.join(kopiDir(t.id), t.pg.navn + '.tilbake');
          await kjør(R.dockerNode, pgDumpCmd(pgReserve(t), t.pg), { ut: tilbake, ms: 60 * 60e3 }); sjekkPgDump(tilbake);
          await kjør(t.hjemNode, `docker start ${q(t.pg.container)} >/dev/null && docker exec ${q(t.pg.container)} sh -c ${q(PG_READY_SH)} sh ${q(t.pg.bruker)}`, { ms: 120000 });
          await kjør(t.hjemNode, `${pgDumpCmd(t.pg.container, t.pg)} > ${q(path.posix.join(R.sikringMappe, `${t.id}-før-tilbakeføring-${ts}.pgdump`))}`, { ms: 60 * 60e3 });
          await kjør(t.hjemNode, pgRestoreCmd(t.pg.container, t.pg, ''), { inn: tilbake, ms: 60 * 60e3 });
          // Databasen i samme container som tjenesten (Notat): start på nytt, så den leser den nye databasen fra start.
          if (t.hjem.includes(t.pg.container)) await kjør(t.hjemNode, `docker restart ${q(t.pg.container)} >/dev/null`, { ms: 120000 });
          steg(`${t.navn}: databasen sendt hjem (den gamle er tatt vare på i ${R.sikringMappe})`);
        }
        for (const m of t.mapper) {
          if (!m.hjem || m.inn || !fs.existsSync(path.join(tjDir(t.id), m.id))) continue;
          const r = await rsync(t.hjemNode, m.hjem, path.join(tjDir(t.id), m.id), 'send', [...(m.unntak || []), ...dbUnntak(t, m)]);
          steg(`${t.navn}: ${m.id} sendt hjem (${r.overført ?? 0} filer endret)`);
        }
      }
      const dbs = liste.filter(t => t.pg).map(t => t.pg.reserve);
      if (dbs.length) await compose('stop ' + dbs.map(q).join(' ')).catch(() => {});
      settT(L.ferdigTilbakeføring(T, nå(), av), 'Hjem leder igjen. Hytta er reserve.');
      const start = [...new Set(liste.flatMap(t => [...(t.pg ? [t.pg.container] : []), ...[...t.hjem].reverse()]))];
      try { await kjør(R.hjemNode, `for c in ${start.map(q).join(' ')}; do docker start "$c" >/dev/null || echo "fikk ikke startet $c" >&2; done`, { ms: 120000 }); steg('Startet tjenestene hjemme: ' + start.join(', ')) }
      catch (e) { steg('Start tjenestene hjemme selv (Docker-fanen i Unraid)', false, e.message) }
      // Neste kopi tas om litt, fra hjem.
      for (const t of liste) if (kopier[t.id]) { if (kopier[t.id].db) kopier[t.id].db.at = 0; if (kopier[t.id].filer) kopier[t.id].filer.at = 0 }
      lagre();
      varsle('Skjold-reserven: hjem leder igjen', 'Endringene fra hytta er sendt hjem, og tjenestene kjører hjemme.', 'normal').catch(() => {});
      return { ok: true, steg: drift.steg };
    } catch (e) {
      steg('Tilbakeføringen stoppet: ' + e.message, false);
      settT(L.avbrytTilbakeføring(T, e.message), 'Tilbakeføringen feilet. Hytta leder videre.');
      try { await compose('up -d ' + [...new Set(liste.flatMap(t => [...(t.pg ? [t.pg.reserve] : []), ...t.compose]))].map(q).join(' ')); steg('Startet tjenestene på hytta igjen') }
      catch (x) { steg('Fikk ikke startet tjenestene på hytta igjen', false, x.message) }
      varsle('Skjold-reserven: tilbakeføringen feilet', e.message + ' Hytta leder videre.', 'alert').catch(() => {});
      return { ok: false, feil: e.message, steg: drift.steg };
    } finally { drift.ferdig = nå() }
  }

  // ── Tilbakeføring når hjem bare gir lesetilgang: hjem henter ──
  // Hytta stopper tjenestene sine, lager konsistente kopier og en plan, og gir en engangskode. Eieren kjører
  // skjold-hent-tilbake.sh på Unraid med koden. Skriptet tar vare på det gamle hjemme først (sikring/ZFS-snapshot),
  // henter kopiene herfra over Tailscale, legger dem på plass og melder fra. Hytta får aldri skrive hjemme.
  let tilbake = null;   // { kode, utløper, plan: [[type, …]], filer: Map id → { fil } | { mappe, unntak } }
  async function forberedHjemHenter(liste, ts) {
    settT(L.startTilbakeføring(T, nå()), 'Gir tilbake til hjem (hjem henter). Tjenestene står stille til det er ferdig.');
    try {
      const apper = [...new Set(liste.flatMap(t => t.compose))];
      await compose('stop ' + apper.map(q).join(' ')); steg('Stoppet tjenestene på hytta');
      const plan = [], filer = new Map(); let n = 0;
      for (const c of [...new Set(liste.flatMap(t => t.hjem))]) plan.push(['stopp', c]);
      for (const t of liste) {
        for (const s of t.sqlite) {
          const her = path.join(tjDir(t.id), s.mappe, s.navn), ut = path.join(kopiDir(t.id), s.navn + '.tilbake');
          if (!fs.existsSync(her)) continue;
          vacuumInto(her, ut); sjekkSqlite(ut);
          const hjemSti = (t.mapper.find(m => m.id === s.mappe) || {}).hjem;
          if (!hjemSti) throw new Error(`${t.navn}: vet ikke hvor ${s.navn} ligger hjemme`);
          const id = 'f' + (++n); filer.set(id, { fil: ut }); plan.push(['sqlite', id, path.posix.join(hjemSti, s.navn)]);
          steg(`${t.navn}: ${s.navn} er klar til å hentes`);
        }
        if (t.pg) {
          const ut = path.join(kopiDir(t.id), t.pg.navn + '.tilbake');
          await kjør(R.dockerNode, pgDumpCmd(pgReserve(t), t.pg), { ut, ms: 60 * 60e3 }); sjekkPgDump(ut);
          const id = 'f' + (++n); filer.set(id, { fil: ut }); plan.push(['pg', id, t.pg.container, t.pg.bruker, t.pg.db]);
          steg(`${t.navn}: databasen er klar til å hentes`);
        }
        for (const m of t.mapper) {
          if (!m.hjem || m.inn || !fs.existsSync(path.join(tjDir(t.id), m.id))) continue;
          const id = 'f' + (++n); filer.set(id, { mappe: path.join(tjDir(t.id), m.id), unntak: [...(m.unntak || []), ...dbUnntak(t, m)] }); plan.push(['mappe', id, m.hjem]);
        }
      }
      for (const c of [...new Set(liste.flatMap(t => [...(t.pg ? [t.pg.container] : []), ...[...t.hjem].reverse()]))]) plan.push(['start', c]);
      tilbake = { kode: crypto.randomBytes(24).toString('base64url'), utløper: nå() + 6 * 3600e3, plan, filer, ts, liste: liste.map(t => t.id) };
      const kommando = hentKommando();
      steg('Alt er klart. Kjør kommandoen under på Unraid (terminalen), så henter hjem endringene selv.');
      varsle('Skjold-reserven: klar til å gi tilbake', 'Kjør skjold-hent-tilbake.sh på Unraid med koden fra Skjold Backup på hytta (Reserve).', 'normal').catch(() => {});
      return { ok: true, venter: true, kommando, steg: drift.steg };
    } catch (e) {
      steg('Tilbakeføringen stoppet: ' + e.message, false);
      settT(L.avbrytTilbakeføring(T, e.message), 'Tilbakeføringen feilet. Hytta leder videre.');
      try { await compose('up -d ' + [...new Set(liste.flatMap(t => [...(t.pg ? [t.pg.reserve] : []), ...t.compose]))].map(q).join(' ')); steg('Startet tjenestene på hytta igjen') }
      catch (x) { steg('Fikk ikke startet tjenestene på hytta igjen', false, x.message) }
      return { ok: false, feil: e.message, steg: drift.steg };
    } finally { drift.ferdig = nå() }
  }
  function hentKommando() {
    if (!tilbake) return '';
    const tn = ctx.tailnet ? ctx.tailnet() : null, adr = tn && tn.self ? (tn.self.dns || tn.self.ip) : '<hyttas-adresse>';
    const url = `http://${adr}:${ctx.vaktPort ? ctx.vaktPort() : ctx.port || 8090}`;
    return `curl -fsSL https://raw.githubusercontent.com/SebastianKristo/skjold/main/install/backup/skjold-hent-tilbake.sh | bash -s -- ${url} ${tilbake.kode}`;
  }
  const kodeOk = k => { if (!tilbake || tilbake.utløper < nå()) return false; const a = Buffer.from(String(k || '')), b = Buffer.from(tilbake.kode); return a.length === b.length && crypto.timingSafeEqual(a, b) };
  async function hjemFerdig(ok, feil) {
    const liste = (tilbake ? tilbake.liste : []).map(tj);
    tilbake = null;
    if (ok) {
      const dbs = liste.filter(t => t.pg).map(t => t.pg.reserve);
      if (dbs.length) await compose('stop ' + dbs.map(q).join(' ')).catch(() => {});
      settT(L.ferdigTilbakeføring(T, nå(), 'eieren'), 'Hjem har hentet endringene og leder igjen. Hytta er reserve.');
      for (const t of liste) if (kopier[t.id]) { if (kopier[t.id].db) kopier[t.id].db.at = 0; if (kopier[t.id].filer) kopier[t.id].filer.at = 0 }
      lagre(); varsle('Skjold-reserven: hjem leder igjen', 'Hjem hentet endringene fra hytta, og tjenestene kjører hjemme.', 'normal').catch(() => {});
    } else {
      settT(L.avbrytTilbakeføring(T, feil || 'hjem meldte feil'), 'Hjem fikk ikke hentet endringene. Hytta leder videre.');
      await compose('up -d ' + [...new Set(liste.flatMap(t => [...(t.pg ? [t.pg.reserve] : []), ...t.compose]))].map(q).join(' ')).catch(() => {});
      varsle('Skjold-reserven: tilbakeføringen feilet', (feil || 'Ukjent feil') + ' Hytta leder videre.', 'alert').catch(() => {});
    }
  }
  // Tar-strøm av en mappe her (til skjold-hent-tilbake.sh). Unntakene (databasefiler, cache) er med som --exclude.
  function tarAvMappe(m, res) {
    const args = ['-cf', '-', '-C', m.mappe, ...m.unntak.map(u => '--exclude=./' + u.replace(/\/$/, '')), '.'];
    const p = spawn('tar', args); p.stdout.pipe(res); p.on('error', () => res.destroy()); res.on('close', () => { try { p.kill() } catch (e) {} });
  }

  // ── Løkka: vurder hvert 20. sekund, kopier etter plan ──
  let kopierer = false, sistGjerde = 0;
  async function tikk() {
    if (!R.på) return;
    const v = await vurderNå();
    const { t, handling } = L.steg(T, v, nå(), { automatikk: !!R.automatikk, ventMs: (+R.ventMin || 5) * 60e3 });
    if (JSON.stringify(t) !== JSON.stringify(T)) { T = t; lagre() }
    if (handling === 'varsle') varsle('Skjold-reserven: hjem er borte', `Hjem har ikke svart på ${R.ventMin} min. ${v.grunn} Trykk «Ta over nå» i Skjold Backup på hytta.`, 'alert').catch(() => {});
    if (handling === 'ta-over' && !(drift && !drift.ferdig)) { hendelse('Automatikken tar over: ' + v.grunn, 'warn'); taOver({ av: 'automatikken' }).catch(e => hendelse(e.message, 'fail')) }
    if (handling === 'hjem-tilbake') varsle('Skjold-reserven: hjem er tilbake', 'Hytta leder fortsatt. Trykk «Gi tilbake» i Skjold Backup når du er klar.', 'normal').catch(() => {});
    // Gjerdet: hytta leder og når hjem → stopp tjenester som har startet der (f.eks. etter strømbrudd med autostart).
    if (T.leder === 'hytta' && T.fase === 'leder' && R.gjerde && v.stemmer.direkte === 'lever' && nå() - sistGjerde > 60e3) {
      sistGjerde = nå();
      const g = await gjerde(aktive());
      if (g.ok && g.stoppet.length) hendelse('Hytta leder: stoppet tjenestene som startet hjemme: ' + g.stoppet.join(', '), 'warn');
    }
    if (T.leder === 'hjem' && T.fase === 'reserve' && v.stemmer.direkte !== 'borte' && !kopierer && !(drift && !drift.ferdig)) {
      kopierer = true;
      try {
        for (const t of aktive()) {
          const k = kopier[t.id] || {};
          if ((t.sqlite.length || t.pg) && nå() - Math.max((k.db && k.db.at) || 0, (k.db && k.db.forsøk) || 0) >= (+R.dbMin || 5) * 60e3) await kopierDb(t);
          if (T.leder !== 'hjem') break;
          if (t.mapper.some(m => m.hjem) && nå() - Math.max((k.filer && k.filer.at) || 0, (k.filer && k.filer.forsøk) || 0) >= (+R.filMin || 15) * 60e3) await kopierFiler(t);
          if (T.leder !== 'hjem') break;
        }
      } finally { kopierer = false }
    }
  }
  let timer = null;
  function start() {
    if (timer) return;
    const løkke = async () => { try { await tikk() } catch (e) { log('feil: ' + e.message, 'warn') } timer = setTimeout(løkke, 20e3); timer.unref && timer.unref() };
    timer = setTimeout(løkke, 5000); timer.unref && timer.unref();
  }
  function stop() { clearTimeout(timer); timer = null; stoppAlt() }

  // ── Visning ──
  function status() {
    return {
      på: !!R.på, leder: L.lederNå(T), tilstand: { ...T }, vurdering, drift, hjemHenter: tilbake ? { kommando: hentKommando(), utløper: tilbake.utløper } : null,
      innstillinger: { hjemNode: R.hjemNode, hjemTailscale: R.hjemTailscale, hjemHelse: R.hjemHelse, dockerNode: R.dockerNode, composeMappe: R.composeMappe,
        mappe: rot(), automatikk: !!R.automatikk, ventMin: R.ventMin, dbMin: R.dbMin, filMin: R.filMin, gjerde: !!R.gjerde, varselUrl: R.varselUrl,
        sikringMappe: R.sikringMappe, nokkel: R.nokkel },
      tjenester: IDS.map(id => { const t = tj(id), k = kopier[id] || {};
        return { id, navn: t.navn, på: t.på, adresse: t.adresse, hjemNode: t.hjemNode, mapper: t.mapper.map(m => ({ id: m.id, hjem: m.hjem, inn: !!m.inn })),
          db: t.sqlite.length ? 'sqlite' : t.pg ? 'postgres' : null, kopier: k, mangler: t.på ? harKopi(t) : [],
          størrelse: ((k.db && k.db.bytes) || 0) + ((k.filer && k.filer.bytes) || 0) } }),
      logg: hendelser.slice(-40),
    };
  }

  const nøkkelOk = req => { const k = String(req.headers['x-skjold-reserve'] || ''); return k.length === R.nokkel.length && crypto.timingSafeEqual(Buffer.from(k), Buffer.from(R.nokkel)) };

  return {
    TJENESTER, status, tikk, start, stop, taOver, giTilbake, vurderNå, kopierDb, kopierFiler, tj, kjør,
    tilstand: () => ({ ...T }), lederNå: () => L.lederNå(T),
    // Før innlogging: vakten i tjenestene (med reservenøkkelen).
    async publicRoute(p, req, res, json, url) {
      if (p.startsWith('/api/reserve/tilbake/')) {
        const k = url.searchParams.get('kode') || req.headers['x-skjold-kode'];
        if (!kodeOk(k)) { json(res, 401, { error: 'Ukjent eller utløpt kode. Trykk «Gi tilbake» på hytta igjen.' }); return true }
        if (p === '/api/reserve/tilbake/plan' && req.method === 'GET') {
          res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' });
          res.end(tilbake.plan.map(r => r.join('\t')).join('\n') + '\n'); return true;
        }
        const f = tilbake.filer.get(String(url.searchParams.get('id') || ''));
        if (p === '/api/reserve/tilbake/fil' && req.method === 'GET' && f && f.fil) {
          res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': fs.statSync(f.fil).size }); fs.createReadStream(f.fil).pipe(res); return true;
        }
        if (p === '/api/reserve/tilbake/mappe' && req.method === 'GET' && f && f.mappe) { res.writeHead(200, { 'content-type': 'application/x-tar' }); tarAvMappe(f, res); return true }
        if (p === '/api/reserve/tilbake/ferdig' && req.method === 'POST') {
          const ok = url.searchParams.get('ok') === '1', feil = String(url.searchParams.get('feil') || '').slice(0, 300);
          hendelse(ok ? 'Hjem meldte at tilbakeføringen er ferdig' : 'Hjem meldte feil: ' + feil, ok ? 'ok' : 'fail');
          await hjemFerdig(ok, feil); json(res, 200, { ok: true }); return true;
        }
        json(res, 404, { error: 'Ukjent' }); return true;
      }
      if (p !== '/api/reserve/vakt') return false;
      if (!nøkkelOk(req)) { json(res, 401, { error: 'Feil reservenøkkel (SKJOLD_RESERVE_NOKKEL)' }); return true }
      const id = String(url.searchParams.get('tjeneste') || ''), sted = String(url.searchParams.get('sted') || 'hjem');
      if (!L.STEDER.includes(sted)) { json(res, 400, { error: 'sted må være hjem eller hytta' }); return true }
      const med = !!(R.på && TJENESTER[id] && (R.tjenester[id] || {}).på);
      // hjemBorte: hytta sitt flertall akkurat nå. Skjold Musikk kan bruke det som tredje stemme (se docs/reserve.md).
      json(res, 200, { ...L.vaktSvar(T, { tjeneste: id, sted, med }), hjemBorte: vurdering ? !!vurdering.kanTaOver : null, vurdert: vurdering ? vurdering.at : null }); return true;
    },
    async route(p, req, res, json, body) {
      if (p !== '/api/reserve' && !p.startsWith('/api/reserve/')) return false;
      let m;
      try {
        if (p === '/api/reserve' && req.method === 'GET') return json(res, 200, status()), true;
        if (p === '/api/reserve/innstillinger' && req.method === 'POST') {
          const b = await body(req);
          // Reservemappa kan aldri ligge i (eller rundt) arkivet: tjenestene som startes ved overtakelse skal ikke nå versjonene.
          if ('mappe' in b && b.mappe) {
            const m = path.resolve(String(b.mappe)), st = path.resolve(ctx.storeRoot || path.join(DEST_ROOT, '.hytte-store'));
            if (m === st || m.startsWith(st + path.sep) || st.startsWith(m + path.sep) || m === path.resolve(DEST_ROOT) || m === '/') return json(res, 400, { error: 'Reservemappa kan ikke være arkivet eller en mappe rundt det. Bruk f.eks. ' + path.join(DEST_ROOT, 'reserve') }), true;
          }
          if ('varselUrl' in b && b.varselUrl) { try { require('./trygg-url').sjekkUrl(b.varselUrl) } catch (e) { return json(res, 400, { error: e.message }), true } }
          if ('hjemHelse' in b && b.hjemHelse) { try { require('./trygg-url').sjekkUrl(b.hjemHelse) } catch (e) { return json(res, 400, { error: e.message }), true } }
          for (const k of ['hjemNode', 'hjemTailscale', 'hjemHelse', 'dockerNode', 'composeMappe', 'mappe', 'varselUrl', 'sikringMappe']) if (k in b) R[k] = String(b[k] || '').trim();
          for (const k of ['på', 'automatikk', 'gjerde']) if (k in b) R[k] = !!b[k];
          if ([1, 2, 3, 5, 10, 15, 30].includes(+b.ventMin)) R.ventMin = +b.ventMin;
          if ([1, 2, 5, 10, 15, 30, 60].includes(+b.dbMin)) R.dbMin = +b.dbMin;
          if ([5, 10, 15, 30, 60, 360, 1440].includes(+b.filMin)) R.filMin = +b.filMin;
          if (b.automatikk) hendelse('Automatisk overtakelse er slått på.', 'warn');
          saveCfg(); if (R.på) start(); return json(res, 200, status()), true;
        }
        if ((m = /^\/api\/reserve\/tjeneste\/(\w+)$/.exec(p)) && req.method === 'POST') {
          if (!TJENESTER[m[1]]) return json(res, 404, { error: 'Ukjent tjeneste' }), true;
          const b = await body(req), o = R.tjenester[m[1]] = { ...(R.tjenester[m[1]] || {}) };
          if ('på' in b) o.på = !!b.på;
          if ('dbContainer' in b && b.dbContainer && !gyldigNavn(b.dbContainer)) return json(res, 400, { error: 'Ugyldig containernavn' }), true;
          if (Array.isArray(b.hjemContainere) && !b.hjemContainere.every(gyldigNavn)) return json(res, 400, { error: 'Ugyldig containernavn' }), true;
          if ('adresse' in b && b.adresse) { try { require('./trygg-url').sjekkUrl(b.adresse) } catch (e) { return json(res, 400, { error: e.message }), true } }
          for (const k of ['adresse', 'hjemNode', 'dbContainer']) if (k in b) o[k] = String(b[k] || '').trim() || undefined;
          if (b.stier && typeof b.stier === 'object') o.stier = Object.fromEntries(Object.entries(b.stier).filter(([k]) => TJENESTER[m[1]].mapper.some(x => x.id === k)).map(([k, v]) => [k, String(v || '').trim()]));
          if (Array.isArray(b.hjemContainere)) o.hjemContainere = b.hjemContainere.map(String).filter(Boolean).slice(0, 10);
          saveCfg(); return json(res, 200, status()), true;
        }
        if (p === '/api/reserve/test' && req.method === 'POST') return json(res, 200, await taOver({ prøve: true })), true;
        if (p === '/api/reserve/ta-over' && req.method === 'POST') {
          const b = await body(req);
          if (b.tving && b.bekreft !== 'TA OVER') return json(res, 400, { error: 'Skriv TA OVER for å ta over uten flertall.' }), true;
          return json(res, 200, await taOver({ tving: !!b.tving })), true;
        }
        if (p === '/api/reserve/gi-tilbake' && req.method === 'POST') return json(res, 200, await giTilbake()), true;
        if (p === '/api/reserve/kopier' && req.method === 'POST') {
          if (T.leder !== 'hjem') return json(res, 409, { error: 'Hytta leder. Kopieringen fra hjem står stille til hjem leder igjen.' }), true;
          for (const id of IDS) if (kopier[id]) { if (kopier[id].db) { kopier[id].db.at = 0; kopier[id].db.forsøk = 0 } if (kopier[id].filer) { kopier[id].filer.at = 0; kopier[id].filer.forsøk = 0 } }
          lagre(); setImmediate(() => tikk().catch(() => {})); return json(res, 200, { ok: true }), true;
        }
      } catch (e) { return json(res, 500, { error: e.message }), true }
      return json(res, 404, { error: 'Ukjent' }), true;
    },
  };
};
module.exports.TJENESTER = TJENESTER;
module.exports.sqliteCmd = sqliteCmd;
module.exports.pgDumpCmd = pgDumpCmd;
module.exports.pgRestoreCmd = pgRestoreCmd;
module.exports.sjekkSqlite = sjekkSqlite;
module.exports.SQLITE_SH = SQLITE_SH;
module.exports.SQLITE_JS = SQLITE_JS;
module.exports.fmtB = fmtB;

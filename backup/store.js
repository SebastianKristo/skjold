// Skjold Backup – blokkarkiv: innholdsadresserte 4 MiB-blokker komprimert med zstd, deduplisert på tvers av jobber.
// Snapshots er manifester (filtre → blokkliste). Filer kan leses uten å pakke ut arkivet.
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto'), zlib = require('zlib');
const BLOCK = 4 * 1024 * 1024;
if (typeof zlib.zstdCompressSync !== 'function') throw new Error('Node 22.15+ kreves (zstd i zlib)');

// Blokkene og snapshot-filene er uforanderlige: en snapshot-fil skrives én gang (link, ikke rename over noe som finnes),
// gjøres skrivebeskyttet, og kan bare slettes av oppryddingen (dropSnap) når den er eldre enn låsen. En jobb kan aldri
// overskrive en versjon som finnes.
//
// Små filer pakkes sammen i felles blokker («pakker»): en oppføring i blokklista kan da være en bit av en blokk,
// [hash, komprimert lengde på pakken, lengde, start, lengde på pakken]. Det gir mange færre filer i arkivet.
const LÅS_MIN_DAGER = 1;   // ingen versjon kan slettes før den er minst så gammel, uansett innstilling

// Lar dataene seg komprimere? Prøver en liten bit med zstd 1. Bilder, video og arkiver gjør det ikke, og da brukes
// det raskeste nivået (zstd -5), så CPU-en ikke kaster bort tid.
function komprimerbar(buf) {
  if (buf.length < 16384) return true;
  const prøve = Buffer.concat([buf.subarray(0, 4096), buf.subarray(buf.length >> 1, (buf.length >> 1) + 4096)]);
  const c = zlib.zstdCompressSync(prøve, { params: { [zlib.constants.ZSTD_c_compressionLevel]: 1 } });
  return c.length < prøve.length * 0.95;
}

class Store {
  constructor(root) {
    this.root = root; this.bdir = path.join(root, 'blocks'); this.sdir = path.join(root, 'snaps');
    fs.mkdirSync(this.bdir, { recursive: true }); fs.mkdirSync(this.sdir, { recursive: true });
    this.have = new Map(); this.bytes = 0; this.mcache = new Map(); this.underveis = new Map(); this.dirs = new Set(); this.siste = null;
    for (const d of fs.readdirSync(this.bdir)) {
      const dd = path.join(this.bdir, d); if (!/^[0-9a-f]{2}$/.test(d)) continue; this.dirs.add(dd);
      for (const f of fs.readdirSync(dd)) { if (f.endsWith('.tmp')) { try { fs.unlinkSync(path.join(dd, f)) } catch (e) {} continue }
        const s = fs.statSync(path.join(dd, f)).size; this.have.set(f, s); this.bytes += s }
    }
  }
  bpath(h) { return path.join(this.bdir, h.slice(0, 2), h) }
  skrivBlokk(h, c) {
    const p = this.bpath(h), d = path.dirname(p);
    if (!this.dirs.has(d)) { fs.mkdirSync(d, { recursive: true }); this.dirs.add(d) }
    fs.writeFileSync(p + '.tmp', c, { mode: 0o444 }); fs.renameSync(p + '.tmp', p);
    this.have.set(h, c.length); this.bytes += c.length;
  }
  nivå(buf, level) { return komprimerbar(buf) ? level : -5 }
  // Lagrer en blokk hvis den er ny. Returnerer [hash, komprimert lengde, lengde, ny?]
  put(buf, level) {
    const h = crypto.createHash('sha256').update(buf).digest('hex');
    if (this.have.has(h)) return [h, this.have.get(h), buf.length, false];
    const c = zlib.zstdCompressSync(buf, { params: { [zlib.constants.ZSTD_c_compressionLevel]: this.nivå(buf, level) } });
    this.skrivBlokk(h, c); return [h, c.length, buf.length, true];
  }
  // Som put, men komprimeringen går i trådene til libuv (flere kjerner samtidig). hash kan sendes med hvis den er kjent.
  putAsync(buf, level, hash) {
    const h = hash || crypto.createHash('sha256').update(buf).digest('hex');
    if (this.have.has(h)) return Promise.resolve([h, this.have.get(h), buf.length, false]);
    if (this.underveis.has(h)) return this.underveis.get(h).then(r => [h, r[1], buf.length, false]);
    const p = new Promise((ok, no) => zlib.zstdCompress(buf, { params: { [zlib.constants.ZSTD_c_compressionLevel]: this.nivå(buf, level) } }, (e, c) => {
      if (e) return no(e);
      try { if (!this.have.has(h)) this.skrivBlokk(h, c); ok([h, this.have.get(h), buf.length, true]) } catch (x) { no(x) }
    }));
    this.underveis.set(h, p); const ferdig = () => this.underveis.delete(h); p.then(ferdig, ferdig);
    return p;
  }
  get(h) {
    if (this.siste && this.siste[0] === h) return this.siste[1];
    const b = zlib.zstdDecompressSync(fs.readFileSync(this.bpath(h))); this.siste = [h, b]; return b;
  }
  // Komprimert størrelse for en fil (en bit av en pakke teller med sin andel).
  csize(e) { return e[1] !== 'f' ? 0 : e[5].reduce((a, b) => a + (b.length > 3 ? Math.round(b[1] * b[2] / (b[4] || b[2] || 1)) : b[1]), 0) }
  // ── Snapshots ──
  snapFile(job, id, vent) { return path.join(this.sdir, job, id + (vent ? '.vent' : '') + '.json.zst') }
  metaFile(job, id, vent) { return this.snapFile(job, id, vent).replace(/\.json\.zst$/, '.meta.json') }
  // Skriver en fil én gang: finnes den fra før, feiler det (EEXIST). Skrivebeskyttet etterpå.
  skrivEnGang(f, data) {
    const tmp = f + '.' + crypto.randomBytes(4).toString('hex') + '.tmp';
    fs.writeFileSync(tmp, data, { mode: 0o444 });
    try {
      try { fs.linkSync(tmp, f) }
      catch (e) { if (e.code === 'EEXIST') throw e; fs.copyFileSync(tmp, f, fs.constants.COPYFILE_EXCL) }   // filsystem uten harde lenker
    } finally { try { fs.unlinkSync(tmp) } catch (e) {} }
  }
  saveSnap(m, { vent = false } = {}) {
    if (!/^[\w-]+$/.test(m.job) || !/^[\w-]+$/.test(m.id)) throw new Error('Ugyldig jobb eller snapshot');
    const f = this.snapFile(m.job, m.id, vent); fs.mkdirSync(path.dirname(f), { recursive: true });
    if (fs.existsSync(this.snapFile(m.job, m.id)) || fs.existsSync(this.snapFile(m.job, m.id, true))) throw new Error(`Versjonen ${m.id} finnes allerede og kan ikke overskrives`);
    this.skrivEnGang(f, zlib.zstdCompressSync(Buffer.from(JSON.stringify(m))));
    const meta = { id: m.id, job: m.job, createdAt: m.createdAt, level: m.level, src: m.src, stats: m.stats, warnings: m.warnings || 0, ...(vent ? { vent: true, vurdering: m.vurdering || null } : {}) };
    this.skrivEnGang(this.metaFile(m.job, m.id, vent), JSON.stringify(meta));
  }
  listSnaps(job, { vent = false } = {}) {
    const d = path.join(this.sdir, job); let out = [];
    const slutt = vent ? '.vent.meta.json' : '.meta.json';
    try { out = fs.readdirSync(d).filter(f => f.endsWith(slutt) && (vent || !f.endsWith('.vent.meta.json'))).map(f => JSON.parse(fs.readFileSync(path.join(d, f), 'utf8'))) } catch (e) {}
    return out.sort((a, b) => a.createdAt - b.createdAt);
  }
  jobsWithSnaps() { try { return fs.readdirSync(this.sdir) } catch (e) { return [] } }
  lesManifest(job, id, vent) { return JSON.parse(zlib.zstdDecompressSync(fs.readFileSync(this.snapFile(job, id, vent))).toString()) }
  loadSnap(job, id) {
    if (!/^[\w-]+$/.test(job) || !/^[\w-]+$/.test(id)) throw new Error('Ugyldig jobb eller snapshot');
    const k = job + '/' + id; if (this.mcache.has(k)) { const v = this.mcache.get(k); this.mcache.delete(k); this.mcache.set(k, v); return v }
    const m = this.lesManifest(job, id);
    // Indeks: sti → oppføring, mappe → barn og summer
    m.byPath = new Map(); m.dirs = new Map([['', { kids: new Set(), size: 0, csize: 0, files: 0, mtime: 0 }]]);
    const dir = p => { let d = m.dirs.get(p); if (!d) { d = { kids: new Set(), size: 0, csize: 0, files: 0, mtime: 0 }; m.dirs.set(p, d) } return d };
    for (const e of m.entries) {
      const [p, t, size, mtime] = e; m.byPath.set(p, e);
      const parts = p.split('/'), csize = this.csize(e);
      for (let i = 0; i < parts.length; i++) {
        const parent = parts.slice(0, i).join('/'), d = dir(parent); d.kids.add(parts[i]);
        if (t === 'f') { d.size += size; d.csize += csize; d.files++; if (mtime > d.mtime) d.mtime = mtime }
      }
      if (t === 'd') dir(p);
    }
    this.mcache.set(k, m); if (this.mcache.size > 4) this.mcache.delete(this.mcache.keys().next().value);
    return m;
  }
  // Sletter en versjon. Bare oppryddingen gjør dette, og bare når versjonen er eldre enn låsen (minst LÅS_MIN_DAGER).
  dropSnap(job, id, { låsDager = LÅS_MIN_DAGER, nå = Date.now() } = {}) {
    const meta = this.listSnaps(job).find(s => s.id === id); if (!meta) return false;
    const grense = Math.max(LÅS_MIN_DAGER, +låsDager || 0) * 864e5;
    if (nå - meta.createdAt < grense) throw new Error(`Versjonen ${id} er låst i ${Math.max(LÅS_MIN_DAGER, låsDager)} dager og kan ikke slettes ennå`);
    for (const f of [this.snapFile(job, id), this.metaFile(job, id)]) try { fs.unlinkSync(f) } catch (e) {}
    this.mcache.delete(job + '/' + id); return true;
  }
  // ── Versjoner som venter på godkjenning (mistanke om løsepengevirus) ──
  savePending(m) { this.saveSnap(m, { vent: true }) }
  listPending(job) { return this.listSnaps(job, { vent: true }) }
  // Godkjent: versjonen blir en vanlig versjon (samme innhold, ny fil), og ventefila fjernes.
  approvePending(job, id) {
    const m = this.lesManifest(job, id, true); delete m.vurdering;
    this.skrivEnGang(this.snapFile(job, id), zlib.zstdCompressSync(Buffer.from(JSON.stringify(m))));
    const meta = JSON.parse(fs.readFileSync(this.metaFile(job, id, true), 'utf8')); delete meta.vent; meta.godkjent = Date.now();
    this.skrivEnGang(this.metaFile(job, id), JSON.stringify(meta));
    this.dropPending(job, id);
  }
  dropPending(job, id) { for (const f of [this.snapFile(job, id, true), this.metaFile(job, id, true)]) try { fs.unlinkSync(f) } catch (e) {} }
  // Fjerner blokker som ingen snapshot (eller ventende versjon) bruker lenger
  gc() {
    const used = new Set();
    for (const j of this.jobsWithSnaps()) for (const vent of [false, true]) for (const s of this.listSnaps(j, { vent })) {
      const m = this.lesManifest(j, s.id, vent);
      for (const e of m.entries) if (e[1] === 'f') for (const b of e[5]) used.add(b[0]);
    }
    let n = 0, freed = 0;
    for (const [h, s] of this.have) if (!used.has(h) && !this.underveis.has(h)) { try { fs.unlinkSync(this.bpath(h)) } catch (e) {} this.have.delete(h); this.bytes -= s; freed += s; n++ }
    return { blocks: n, bytes: freed };
  }
  // Strømmer en fil fra blokkene (bare de blokkene som trengs). Biter av pakker gis som en del av pakken.
  *readFile(e, limit = Infinity) {
    let sent = 0;
    for (const b of e[5]) {
      if (sent >= limit) return;
      let buf = this.get(b[0]); if (b.length > 3) buf = buf.subarray(b[3], b[3] + b[2]);
      sent += buf.length; yield sent > limit ? buf.subarray(0, buf.length - (sent - limit)) : buf;
    }
  }
}

// ── Tar ───────────────────────────────────────────────────────────────────────
// Leser en tar-strøm (GNU/ustar/pax) og kaller onFile(name, size) → {data(buf), end()}
class TarReader {
  constructor(onFile) { this.onFile = onFile; this.buf = Buffer.alloc(0); this.state = 'hdr'; this.left = 0; this.pad = 0; this.longName = null; this.pax = null; this.cur = null; this.meta = null }
  write(chunk) {
    this.buf = this.buf.length ? Buffer.concat([this.buf, chunk]) : chunk;
    for (;;) {
      if (this.state === 'hdr') {
        if (this.buf.length < 512) return; const h = this.buf.subarray(0, 512); this.buf = this.buf.subarray(512);
        if (h.every(x => x === 0)) continue;
        const str = (o, l) => { const s = h.subarray(o, o + l); const z = s.indexOf(0); return s.subarray(0, z < 0 ? l : z).toString('utf8') };
        let size; if (h[124] & 0x80) { size = 0; for (let i = 125; i < 136; i++) size = size * 256 + h[i] } else size = parseInt(str(124, 12).trim() || '0', 8);
        const type = String.fromCharCode(h[156] || 48), magic = str(257, 6);
        let name = str(0, 100); if (magic.startsWith('ustar')) { const pre = str(345, 155); if (pre) name = pre + '/' + name }
        if (this.longName != null) { name = this.longName; this.longName = null }
        if (this.pax && this.pax.path) { name = this.pax.path } this.pax = null;
        this.left = size; this.pad = (512 - size % 512) % 512;
        if (type === 'L' || type === 'x' || type === 'g' || type === 'K') { this.state = 'meta'; this.meta = { type, chunks: [] } }
        else if (type === '0' || type === '7') { this.cur = this.onFile(name.replace(/^\.\//, ''), size); this.state = 'data' }
        else this.state = 'skip';
        if (this.left === 0) this.finishEntry();
      } else if (this.state === 'pad') {
        if (!this.buf.length) return;
        const n = Math.min(this.pad, this.buf.length); this.buf = this.buf.subarray(n); this.pad -= n; if (this.pad === 0) this.state = 'hdr';
      } else {
        if (!this.buf.length) return;
        const n = Math.min(this.left, this.buf.length), part = this.buf.subarray(0, n); this.buf = this.buf.subarray(n); this.left -= n;
        if (this.state === 'data' && this.cur) this.cur.data(part); else if (this.state === 'meta') this.meta.chunks.push(Buffer.from(part));
        if (this.left === 0) this.finishEntry();
      }
    }
  }
  finishEntry() {
    if (this.state === 'data' && this.cur) { this.cur.end(); this.cur = null }
    if (this.state === 'meta') { const b = Buffer.concat(this.meta.chunks), s = b.toString('utf8');
      if (this.meta.type === 'L') this.longName = s.replace(/\0+$/, '');
      else if (this.meta.type === 'x') { const o = {}; let i = 0; while (i < b.length) { const sp = b.indexOf(32, i); if (sp < 0) break; const len = +b.subarray(i, sp).toString(); const kv = b.subarray(sp + 1, i + len - 1).toString('utf8'); const eq = kv.indexOf('='); o[kv.slice(0, eq)] = kv.slice(eq + 1); i += len } this.pax = o } }
    this.state = this.pad > 0 ? 'pad' : 'hdr';
  }
}
// Lager tar-hoder (GNU, med ././@LongLink for lange navn)
function tarHeader(name, { size = 0, mode = 0o644, mtime = Date.now() / 1000, type = '0', link = '' } = {}) {
  const out = [];
  const hdr = (n, sz, ty, ln) => {
    const h = Buffer.alloc(512);
    h.write(n.slice(0, 100), 0, 'utf8'); h.write((mode & 0o7777).toString(8).padStart(7, '0') + '\0', 100);
    h.write('0000000\0', 108); h.write('0000000\0', 116);
    if (sz > 0o77777777777) { h[124] = 0x80; let v = sz; for (let i = 135; i > 124; i--) { h[i] = v % 256; v = Math.floor(v / 256) } } else h.write(sz.toString(8).padStart(11, '0') + '\0', 124);
    h.write(Math.floor(mtime).toString(8).padStart(11, '0') + '\0', 136); h.write('        ', 148); h.write(ty, 156); h.write(ln.slice(0, 100), 157, 'utf8');
    h.write('ustar  \0', 257); let sum = 0; for (const x of h) sum += x; h.write(sum.toString(8).padStart(6, '0') + '\0 ', 148); return h;
  };
  const long = (s, ty) => { const b = Buffer.from(s + '\0', 'utf8'); out.push(hdr('././@LongLink', b.length, ty, ''), b, Buffer.alloc((512 - b.length % 512) % 512)) };
  if (Buffer.byteLength(link) > 100) long(link, 'K');
  if (Buffer.byteLength(name) > 100) long(name, 'L');
  out.push(hdr(name, size, type, link)); return Buffer.concat(out);
}
const tarPad = size => Buffer.alloc((512 - size % 512) % 512);

module.exports = { Store, TarReader, tarHeader, tarPad, BLOCK, LÅS_MIN_DAGER, komprimerbar };

// Backup og gjenoppretting.
// - Nedlasting: full JSON (FinansHub-tabellene, brukes til gjenoppretting), Excel-database (ett ark per tabell) og CSV.
// - SMB-share: øyeblikksbilde av hele SQLite-databasen + kvitteringsbilder + innstillinger → tar.gz → AES-256-GCM,
//   lastet opp med smbclient. Tidsplan, antall versjoner, test og gjenoppretting.
// - Gjenoppretting er idempotent og beholder ID-er: samme fil to ganger gir samme resultat.
import { execFile } from 'node:child_process';
import { createReadStream, createWriteStream, existsSync, mkdirSync, readdirSync, statSync, rmSync, writeFileSync, chmodSync } from 'node:fs';
import { readFile, stat, mkdir, unlink, open } from 'node:fs/promises';
import { join, resolve, dirname, relative, sep } from 'node:path';
import { Readable, Writable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createGzip, createGunzip } from 'node:zlib';
import { createCipheriv, createDecipheriv, randomBytes, scryptSync, randomUUID } from 'node:crypto';
import { db, q, kv, OWNER, settings, saveSettings, secret, me, SERVER_KEYS } from './db.js';
import { kvMemoReset } from '../db.js';
import { config } from '../config.js';
import { writeXlsx, readXlsxSheets, fromSerial } from './xlsx.js';
import { cachedStocks } from './stocks.js';
import { registerJob } from '../jobs/index.js';
import { osloDate } from '../dates/oslo.js';

const DATA = resolve(config.dataDir);
const WORK = join(DATA, 'backups');
mkdirSync(WORK, { recursive: true });
const today = () => osloDate(); // «i dag» i Oslo (dates/oslo.js)

/* ---------------- Tabeller ---------------- */

const SKIP = new Set(['fh_tokens', 'fh_embed', 'fh_backups', 'fh_idempotency']); // fh_idempotency: kortlivede svar på gjentatte opplastinger
export const fhTables = () => q("SELECT name FROM sqlite_master WHERE type='table' AND name LIKE 'fh\\_%' ESCAPE '\\' AND name NOT LIKE 'fh\\_fts%' ESCAPE '\\'").pluck().all().filter((t) => !SKIP.has(t));
const columns = (t, schema = 'main') => db.prepare(`PRAGMA ${schema}.table_info(${t})`).all().map((c) => c.name);
const ORE = { fh_accounts: ['opening_balance'], fh_transactions: ['amount'], fh_receipts: ['total'], fh_budgets: ['amount'], fh_recurring: ['amount'], fh_goals: ['saved', 'target'],
  fh_subscriptions: ['price'], fh_folder_entries: ['amount'], fh_folder_projects: ['budget'], fh_project_installments: ['amount'], fh_finn: ['amount'] };
const DATECOLS = new Set(['date', 'next_date', 'next_due', 'due']);
const MSCOLS = new Set(['created', 'last_used', 'expires', 'paid_at', 'started']);

// ISO2: nedlasting og gjenoppretting (JSON/Excel) gjelder brukerens eget regnskap pluss boligene brukeren eier.
// Hele databasen (SMB-arkivet) er serveroppsett og bare for hovedadmin (sjekkes i rutene).
const FOLDER_CHILD = { fh_folder_members: 'folder_id', fh_folder_entries: 'folder_id', fh_folder_projects: 'folder_id', fh_folder_bills: 'folder_id' };
const FINN_CHILD = { fh_finn_ad: 'finn_id', fh_finn_files: 'finn_id', fh_finn_emails: 'finn_id' };
const SHARED = new Set(['fh_bolig_categories']);   // felles for alle boliger: med i eksporten, gjenopprettes bare av hovedadmin
const hasUserCol = (t) => t !== 'fh_folder_members' && columns(t).includes('user_id');
function scopeOf(t) {
  if (t === 'fh_folders') return 'owner_id=?';
  if (FOLDER_CHILD[t]) return `${FOLDER_CHILD[t]} IN (SELECT id FROM fh_folders WHERE owner_id=?)`;
  if (t === 'fh_project_installments') return 'project_id IN (SELECT p.id FROM fh_folder_projects p JOIN fh_folders f ON f.id=p.folder_id WHERE f.owner_id=?)';
  if (FINN_CHILD[t]) return `${FINN_CHILD[t]} IN (SELECT id FROM fh_finn WHERE user_id=?)`;
  if (SHARED.has(t)) return '?=?';
  if (hasUserCol(t)) return 'user_id=?';
  return null;
}
const scopeArgs = (t, u) => (SHARED.has(t) ? [u, u] : [u]);
/** Tabellene brukeren har data i (eget regnskap, egne boliger, egne Finn-handler, felles boligkategorier). */
export const userTables = () => fhTables().filter((t) => scopeOf(t));
const rowsOf = (t, u) => q(`SELECT * FROM ${t} WHERE ${scopeOf(t)}`).all(...scopeArgs(t, u));
const inScope = (t, pkCols, r, u) => !!q(`SELECT 1 FROM ${t} WHERE ${pkCols.map((k) => `${k}=?`).join(' AND ')} AND ${scopeOf(t)}`).get(...pkCols.map((k) => r[k]), ...scopeArgs(t, u));
const pkOf = (t) => { const pk = db.prepare(`PRAGMA table_info(${t})`).all().filter((c) => c.pk > 0).sort((a, b) => a.pk - b.pk).map((c) => c.name); return pk.length ? pk : ['rowid']; };
const userSettingsOf = (u) => Object.fromEntries(Object.entries(settings(u)).filter(([k]) => u === OWNER || !SERVER_KEYS.has(k)));

export function exportJson(u = me()) {
  const tables = {};
  for (const t of userTables()) tables[t] = rowsOf(t, u);
  return { format: 'finanshub-backup', version: 3, created: new Date().toISOString(), user: u, note: 'Beløp i øre. Kvitteringsbildene ligger i data/receipts (med i SMB-backupen).', settings: userSettingsOf(u), tables };
}

/* ---------------- Excel-database ---------------- */

const SHEET_OF = { fh_accounts: 'Kontoer', fh_categories: 'Kategorier', fh_transactions: 'Transaksjoner', fh_receipts: 'Kvitteringer', fh_budgets: 'Budsjett', fh_recurring: 'Faste_utgifter',
  fh_rules: 'Regler', fh_goals: 'Sparemål', fh_subscriptions: 'Abonnementer', fh_folders: 'Mapper', fh_folder_members: 'Mappemedlemmer', fh_folder_entries: 'Mappeposter',
  fh_folder_projects: 'Prosjekter', fh_project_installments: 'Avdrag', fh_folder_bills: 'Regninger', fh_finn: 'Finn' };
const LABEL = { id: 'ID', name: 'Navn', date: 'Dato', amount: 'Beløp (kr)', description: 'Beskrivelse', merchant: 'Butikk', category_id: 'Kategori-ID', account_id: 'Konto-ID', note: 'Notat',
  source: 'Kilde', created: 'Opprettet (ms)', total: 'Total (kr)', status: 'Status', bank: 'Bank', type: 'Type', last4: 'Siste 4', opening_balance: 'Startsaldo (kr)', color: 'Farge', kind: 'Art',
  sort: 'Sortering', month: 'Måned', pattern: 'Mønster', priority: 'Prioritet', transaction_id: 'Transaksjons-ID', folder_id: 'Mappe-ID', project_id: 'Prosjekt-ID', price: 'Pris per trekk (kr)',
  cycle: 'Intervall', next_date: 'Neste trekk', budget: 'Budsjett (kr)', saved: 'Spart (kr)', target: 'Mål (kr)' };

export function exportXlsx(u = me()) {
  const tables = userTables();
  const counts = [];
  const sheets = [];
  const tableSheet = (t) => {
    const cols = columns(t).map((key) => ({ key, label: LABEL[key] ?? key, type: ORE[t]?.includes(key) ? 'kr' : DATECOLS.has(key) ? 'date' : MSCOLS.has(key) ? 'int' : /(^id|_id)$/.test(key) ? 'int' : undefined }));
    const rows = rowsOf(t, u).map((r) => { const o = { ...r }; for (const c of ORE[t] ?? []) if (o[c] != null) o[c] = o[c] / 100; return o; });
    counts.push([SHEET_OF[t] ?? t, rows.length]);
    return { name: SHEET_OF[t] ?? t.slice(3), table: t, columns: cols, rows };
  };
  const byName = Object.fromEntries(tables.map((t) => [t, tableSheet(t)]));
  // Varelinjer hentes fra kvitteringenes AI-uttrekk.
  const lines = [];
  for (const r of q('SELECT id, merchant, date, extraction FROM fh_receipts WHERE extraction IS NOT NULL AND user_id=?').all(u)) {
    let ex; try { ex = JSON.parse(r.extraction); } catch { continue; }
    (ex?.lines ?? []).forEach((l, i) => lines.push({ receipt_id: r.id, nr: i + 1, merchant: r.merchant, date: r.date, description: l.description, quantity: l.quantity, amount: l.amount }));
  }
  counts.push(['Varelinjer', lines.length]);
  const st = cachedStocks(u);
  const extra = {
    Varelinjer: { name: 'Varelinjer', columns: [{ key: 'receipt_id', label: 'Kvitterings-ID' }, { key: 'nr', label: 'Linje', type: 'int' }, { key: 'merchant', label: 'Butikk' }, { key: 'date', label: 'Dato', type: 'date' }, { key: 'description', label: 'Vare', width: 36 }, { key: 'quantity', label: 'Antall', type: 'num' }, { key: 'amount', label: 'Beløp (kr)', type: 'kr' }], rows: lines },
    Aksjer: { name: 'Aksjer', columns: [{ key: 'ticker', label: 'Ticker' }, { key: 'name', label: 'Navn' }, { key: 'quantity', label: 'Antall', type: 'num' }, { key: 'avg', label: 'Snittkurs', type: 'kr' }, { key: 'price', label: 'Kurs', type: 'kr' }, { key: 'value', label: 'Verdi', type: 'kr' }, { key: 'pl', label: 'Avkastning', type: 'kr' }, { key: 'currency', label: 'Valuta' }], rows: st?.positions ?? [] },
    Utbytte: { name: 'Utbytte', columns: [{ key: 'date', label: 'Dato', type: 'date' }, { key: 'ticker', label: 'Ticker' }, { key: 'amount', label: 'Beløp', type: 'kr' }, { key: 'quantity', label: 'Antall', type: 'num' }], rows: st?.dividends ?? [] },
    Ordre: { name: 'Ordre', columns: [{ key: 'date', label: 'Dato', type: 'date' }, { key: 'ticker', label: 'Ticker' }, { key: 'side', label: 'Side' }, { key: 'quantity', label: 'Antall', type: 'num' }, { key: 'price', label: 'Kurs', type: 'kr' }, { key: 'value', label: 'Verdi', type: 'kr' }], rows: st?.orders ?? [] },
  };
  // Rekkefølge som i designet, deretter modultabellene.
  const CORE = ['fh_accounts', 'fh_categories', 'fh_transactions', 'fh_receipts', 'Varelinjer', 'fh_budgets', 'fh_recurring', 'Aksjer', 'Utbytte', 'Ordre', 'fh_rules'];
  for (const k of CORE) { const sh = extra[k] ?? byName[k]; if (sh) sheets.push(sh); }
  for (const t of tables) if (!CORE.includes(t)) sheets.push(byName[t]);
  const info = { name: 'Info', columns: [{ key: 'k', label: 'Felt', width: 28 }, { key: 'v', label: 'Verdi', width: 60 }], rows: [
    { k: 'Laget', v: new Date().toLocaleString('nb-NO') }, { k: 'Format', v: 'FinansHub Excel-database v2' },
    { k: 'Beløp', v: 'Lagret som tall i kroner. Negativt beløp = utgift.' }, { k: 'Koblinger', v: 'ID-kolonnene (Kategori-ID, Konto-ID, Transaksjons-ID …) peker til ID i de andre arkene.' },
    { k: 'Gjenoppretting', v: 'Filen kan importeres under Innstillinger → Backup og data. Aksjer, Utbytte, Ordre og Varelinjer er bare til oversikt.' },
    ...counts.map(([n, c]) => ({ k: `Rader i ${n}`, v: c })) ] };
  return writeXlsx([info, ...sheets.map(({ table, ...s }) => s)]);
}

function xlsxToTables(buf) {
  const sheets = readXlsxSheets(buf);
  const tables = {};
  const rev = Object.fromEntries(Object.entries(SHEET_OF).map(([t, n]) => [n, t]));
  const revLabel = Object.fromEntries(Object.entries(LABEL).map(([k, v]) => [v, k]));
  for (const [name, rows] of Object.entries(sheets)) {
    const t = rev[name] ?? (fhTables().includes('fh_' + name) ? 'fh_' + name : null);
    if (!t || !rows.length) continue;
    const cols = columns(t);
    const head = rows[0].map((h) => { const k = revLabel[h] ?? h; return cols.includes(k) ? k : null; });
    tables[t] = rows.slice(1).filter((r) => r.some((c) => c !== '')).map((r) => {
      const o = {};
      head.forEach((k, i) => {
        if (!k) return;
        let v = r[i] === '' ? null : r[i];
        if (v != null && ORE[t]?.includes(k)) v = Math.round(+v * 100);
        else if (v != null && DATECOLS.has(k) && typeof v === 'number') v = fromSerial(v);
        o[k] = v;
      });
      return o;
    });
  }
  return tables;
}

/* ---------------- Gjenoppretting (JSON/Excel) ---------------- */

function normalizeDump(d) {
  if (d?.format === 'finanshub-backup') return d.tables ?? {};
  // Eldre /export.json: nøkler uten fh_-prefiks.
  const out = {};
  for (const [k, v] of Object.entries(d ?? {})) if (Array.isArray(v)) out[k.startsWith('fh_') ? k : 'fh_' + k] = v;
  return out;
}
export function countRows(tables) {
  const known = new Set(userTables());
  return Object.fromEntries(Object.entries(tables).filter(([t]) => known.has(t)).map(([t, rows]) => [t, rows.length]));
}
/** Antall rader per tabell i brukerens eget regnskap (forhåndsvisningen før gjenoppretting). */
export const currentCounts = (u = me()) => Object.fromEntries(userTables().map((t) => [t, q(`SELECT count(*) FROM ${t} WHERE ${scopeOf(t)}`).pluck().get(...scopeArgs(t, u))]));
// Hele databasen (manifestet i SMB-arkivet).
const globalCounts = () => Object.fromEntries(fhTables().map((t) => [t, q(`SELECT count(*) FROM ${t}`).pluck().get()]));

// Upsert med bevarte ID-er, inn i brukerens eget regnskap. Fremmednøkler er av under importen slik at rekkefølgen ikke spiller noen rolle.
// ISO2: en rad med en ID som allerede tilhører en annen bruker (eller en bolig brukeren ikke eier), hoppes over – den overskrives aldri.
// Alle rader får brukeren som eier (user_id / owner_id). Underliggende rader må høre til en bolig/handel brukeren eier.
const ORDER = ['fh_folders', 'fh_folder_projects', 'fh_finn', 'fh_accounts', 'fh_categories'];
export function restoreTables(tables, settingsPatch, u = me()) {
  const known = new Set(userTables());
  const done = {};
  let skipped = 0;
  const list = Object.entries(tables).sort(([a], [b]) => ((ORDER.indexOf(a) + 1 || 99) - (ORDER.indexOf(b) + 1 || 99)));
  db.pragma('foreign_keys = OFF');
  try {
    db.transaction(() => {
      for (const [t, rows] of list) {
        if (!known.has(t) || !Array.isArray(rows)) continue;
        if (SHARED.has(t) && u !== OWNER) continue;
        const cols = new Set(columns(t)), pk = pkOf(t), own = hasUserCol(t);
        let n = 0;
        for (const r0 of rows) {
          const r = { ...r0 };
          if (own) r.user_id = u;
          if (t === 'fh_folders') r.owner_id = u;
          const keys = Object.keys(r).filter((k) => cols.has(k));
          if (!keys.length) continue;
          // Finnes ID-en fra før hos noen andre: hopp over.
          if (pk.every((k) => r[k] != null) && q(`SELECT 1 FROM ${t} WHERE ${pk.map((k) => `${k}=?`).join(' AND ')}`).get(...pk.map((k) => r[k])) && !inScope(t, pk, r, u)) { skipped++; continue; }
          // Underliggende rader: forelderen må være brukerens egen.
          const parentOk = FOLDER_CHILD[t] ? !!q('SELECT 1 FROM fh_folders WHERE id=? AND owner_id=?').get(r.folder_id, u)
            : t === 'fh_project_installments' ? !!q('SELECT 1 FROM fh_folder_projects p JOIN fh_folders f ON f.id=p.folder_id WHERE p.id=? AND f.owner_id=?').get(r.project_id, u)
            : FINN_CHILD[t] ? !!q('SELECT 1 FROM fh_finn WHERE id=? AND user_id=?').get(r.finn_id, u) : true;
          if (!parentOk) { skipped++; continue; }
          db.prepare(`INSERT OR REPLACE INTO ${t} (${keys.join(',')}) VALUES (${keys.map(() => '?').join(',')})`).run(...keys.map((k) => (r[k] !== null && typeof r[k] === 'object' ? JSON.stringify(r[k]) : r[k])));
          n++;
        }
        done[t] = n;
      }
      if (settingsPatch && typeof settingsPatch === 'object') {
        // Serveroppsettet (AI-motorer, SMB …) gjenopprettes bare av hovedadmin.
        const patch = Object.fromEntries(Object.entries(settingsPatch).filter(([k]) => u === OWNER || !SERVER_KEYS.has(k)));
        saveSettings(patch, u);
      }
    })();
  } finally { db.pragma('foreign_keys = ON'); }
  kv.set(u, 'fh_firstrun', { done: true, at: Date.now(), via: 'restore' });
  if (skipped) done.skipped = skipped;
  return done;
}

/* ---------------- Arkiv: tar + gzip + AES-256-GCM ---------------- */
// tarHeader, untar, encryptStream og decryptFile brukes også av systembackupen (server/system/backup.js, prompt 29).

const MAGIC = Buffer.from('FHBK1\n');
export function tarHeader(name, size, mtime) {
  const h = Buffer.alloc(512);
  let prefix = '';
  if (Buffer.byteLength(name) > 100) { const i = name.lastIndexOf('/', 154); prefix = name.slice(0, i); name = name.slice(i + 1); }
  h.write(name, 0, 100); h.write('0000644\0', 100); h.write('0000000\0', 108); h.write('0000000\0', 116);
  h.write(size.toString(8).padStart(11, '0') + '\0', 124); h.write(Math.floor(mtime / 1000).toString(8).padStart(11, '0') + '\0', 136);
  h.write('        ', 148); h.write('0', 156); h.write('ustar\0', 257); h.write('00', 263); h.write(prefix, 345, 155);
  let sum = 0; for (const b of h) sum += b;
  h.write(sum.toString(8).padStart(6, '0') + '\0 ', 148);
  return h;
}
async function* tarEntries(entries) {
  for (const e of entries) {
    if (e.data) { yield tarHeader(e.name, e.data.length, Date.now()); yield e.data; if (e.data.length % 512) yield Buffer.alloc(512 - (e.data.length % 512)); continue; }
    const st = statSync(e.path);
    yield tarHeader(e.name, st.size, st.mtimeMs);
    for await (const chunk of createReadStream(e.path)) yield chunk;
    if (st.size % 512) yield Buffer.alloc(512 - (st.size % 512));
  }
  yield Buffer.alloc(1024);
}
// Tar-leser som skriver filene til en mappe. Avviser stier som prøver å gå ut av mappen.
export function untar(dest) {
  let buf = Buffer.alloc(0), file = null, left = 0, pad = 0;
  return new Writable({
    async write(chunk, _enc, cb) {
      try {
        buf = Buffer.concat([buf, chunk]);
        for (;;) {
          if (file) {
            if (left > 0) { if (!buf.length) break; const n = Math.min(left, buf.length); file.write(buf.subarray(0, n)); buf = buf.subarray(n); left -= n; if (left > 0) break; }
            await new Promise((r) => file.end(r)); file = null;
          }
          if (pad > 0) { if (buf.length < pad) break; buf = buf.subarray(pad); pad = 0; }
          if (buf.length < 512) break;
          const h = buf.subarray(0, 512); buf = buf.subarray(512);
          if (h.every((b) => b === 0)) continue;
          const cstr = (a, b) => h.toString('utf8', a, b).replace(/\0.*$/s, '');
          const name = [cstr(345, 500), cstr(0, 100)].filter(Boolean).join('/');
          const size = parseInt(cstr(124, 136).trim(), 8) || 0;
          const target = resolve(dest, name);
          if (!target.startsWith(resolve(dest) + sep) || h[156] !== 0x30 && h[156] !== 0) { left = 0; pad = size + ((512 - (size % 512)) % 512); continue; }
          mkdirSync(dirname(target), { recursive: true });
          file = createWriteStream(target); left = size; pad = (512 - (size % 512)) % 512;
          if (!size) { await new Promise((r) => file.end(r)); file = null; }
        }
        cb();
      } catch (e) { cb(e); }
    },
    final(cb) { if (file) file.end(cb); else cb(); },
  });
}
const keyOf = (phrase, salt) => scryptSync(String(phrase), salt, 32, { N: 1 << 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
// Prompt 90 (BKUP90): opplasting av systembackup sjekker hodet og prøver nøkler uten å skrive klartekst til disk.
export const ENC_MAGIC = MAGIC;
export const ENC_HEAD = MAGIC.length + 28; // magic · salt (16) · iv (12); haletaggen (16) står sist
export const encKeyOf = keyOf;
export function encryptStream(phrase, out) {
  const salt = randomBytes(16), iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', keyOf(phrase, salt), iv);
  out.write(Buffer.concat([MAGIC, salt, iv]));
  return new Transform({ transform(ch, _e, cb) { cb(null, c.update(ch)); }, flush(cb) { this.push(c.final()); this.push(c.getAuthTag()); cb(); } });
}
export async function decryptFile(path, phrase, outPath) {
  const st = await stat(path);
  // Hode (magic, salt, iv) og haletag leses direkte; selve dataene strømmes.
  const head = Buffer.alloc(MAGIC.length + 28);
  const fd = await open(path, 'r');
  await fd.read(head, 0, head.length, 0);
  const tag = Buffer.alloc(16); await fd.read(tag, 0, 16, st.size - 16); await fd.close();
  if (!head.subarray(0, MAGIC.length).equals(MAGIC)) throw new Error('Filen er ikke en kryptert backup fra Økonomi');
  const salt = head.subarray(MAGIC.length, MAGIC.length + 16), iv = head.subarray(MAGIC.length + 16, MAGIC.length + 28);
  const d = createDecipheriv('aes-256-gcm', keyOf(phrase, salt), iv); d.setAuthTag(tag);
  try { await pipeline(createReadStream(path, { start: head.length, end: st.size - 17 }), d, createWriteStream(outPath)); }
  catch { throw new Error('Feil passfrase, eller filen er skadet'); }
}

export async function buildArchive(c, phrase) {
  const stamp = new Date().toISOString().slice(0, 16).replace(/[-:]/g, '').replace('T', '-');
  const name = `homelab-backup-${stamp}.tar.gz${c.smbEncrypt ? '.enc' : ''}`;
  const out = join(WORK, name);
  const entries = [];
  const parts = [];
  if (c.smbDb) {
    const snap = join(WORK, `snapshot-${randomUUID()}.db`);
    await db.backup(snap);
    entries.push({ name: 'homelab.db', path: snap, tmp: true }); parts.push('database');
  }
  if (c.smbReceipts) {
    for (const dir of ['receipts', 'uploads', 'finn']) {
      const root = join(DATA, dir);
      if (!existsSync(root)) continue;
      const walk = (d) => { for (const f of readdirSync(d, { withFileTypes: true })) { const p = join(d, f.name); if (f.isDirectory()) walk(p); else if (f.isFile()) entries.push({ name: relative(DATA, p).split(sep).join('/'), path: p }); } };
      walk(root);
    }
    parts.push('kvitteringsbilder');
  }
  if (c.smbSettings) { entries.push({ name: 'settings.json', data: Buffer.from(JSON.stringify(q('SELECT * FROM kv').all())) }); parts.push('innstillinger'); }
  entries.unshift({ name: 'manifest.json', data: Buffer.from(JSON.stringify({ format: 'homelab-backup', version: 1, created: new Date().toISOString(), parts, counts: globalCounts() })) });
  const ws = createWriteStream(out);
  try {
    if (c.smbEncrypt) await pipeline(Readable.from(tarEntries(entries)), createGzip(), encryptStream(phrase, ws), ws);
    else await pipeline(Readable.from(tarEntries(entries)), createGzip(), ws);
  } finally { for (const e of entries) if (e.tmp) await unlink(e.path).catch(() => {}); }
  return { name, path: out, size: statSync(out).size, parts };
}

/* ---------------- SMB ---------------- */
// Felles for FinansHub-backupen, systembackupen (server/system/backup.js) og SMB-veiviseren (server/smb-browse.js).
// smbclient kjøres alltid med execFile (ingen skall), brukernavn/passord i en midlertidig auth-fil (0600) og alt som går inn i
// smbclients lille kommandospråk (-c) er validert mot SMB_SEG først (ingen anførselstegn, semikolon, skråstreker eller kontrolltegn).

// Høyeste versjon er alltid SMB3; innstillingen gir laveste versjon som godtas.
const PROTO = { '3.1.1': 'SMB3_11', '3.0': 'SMB3_00', '2.1': 'SMB2_10', SMB3: 'SMB3_00', SMB2: 'SMB2_02' };
/** Ett mappenavn (eller share-navn) som trygt kan stå i anførselstegn i smbclient -c. Avvis heller enn å escape. */
// Prompt 34: \p{M} (kombinerende tegn) er med, så navn lagret i NFD (macOS: «å» = a + ◌̊) ikke avvises og forsvinner fra listen.
// Prompt 40: etter SMB-reglene (Windows/Synology/TrueNAS): bare \ / : * ? " < > | og kontrolltegn er forbudt, og navnet kan ikke slutte
// på mellomrom eller punktum. Alt annet er lov, også [ ] { } & ' $ æ ø å («[05] Backup» ble avvist av den gamle hvitelisten – det
// var den egentlige feilen). I tillegg ; fordi smbclient deler -c på ; (stier går som én argv-verdi i --directory, aldri gjennom skall/glob).
export const SMB_SEG = /^(?![.]+$)(?!.*[ .]$)[^\\/:*?"<>|;\u0000-\u001f\u007f]{1,255}$/u;
/** Prompt 40: hvorfor et mappenavn ikke kan brukes. → null (ok) | {kind:'name', char?, message} */
export function smbNameError(seg) {
  const v = String(seg ?? '');
  if (!v) return { kind: 'name', message: 'Mappenavnet kan ikke være tomt' };
  if (/^[.]+$/.test(v)) return { kind: 'name', char: v, message: `Mappenavnet kan ikke være «${v}»` };
  const bad = v.match(/[\\/:*?"<>|]/);
  if (bad) return { kind: 'name', char: bad[0], message: `Mappenavnet kan ikke inneholde ${bad[0]}`, rule: 'Mappenavnet kan ikke inneholde \\ / : * ? " < > |' };
  if (/[\u0000-\u001f\u007f]/.test(v)) return { kind: 'name', message: 'Mappenavnet kan ikke inneholde kontrolltegn' };
  if (/[ .]$/.test(v)) return { kind: 'name', char: v.slice(-1), message: 'Mappenavnet kan ikke slutte på mellomrom eller punktum' };
  if (v.includes(';')) return { kind: 'name', char: ';', message: 'Skjoldlab kan ikke bruke ; i mappenavn (smbclient). Gi mappen et annet navn på NAS-en.' };
  if (v.length > 255) return { kind: 'name', message: 'Mappenavnet er for langt (maks 255 tegn)' };
  return null;
}
/** Navn på en share: som SMB_SEG, men skjulte shares (backup$) er lov (prompt 34). */
export const SMB_SHARE = /^(?![.]+$)(?! )(?!.* $)[\p{L}\p{M}\p{N} ._\-()+,=@#~!]{1,80}\$?$/u;
/** Vertsnavn eller IPv4-adresse. */
export const SMB_HOST = /^(?=.{1,253}$)[A-Za-z0-9](?:[A-Za-z0-9-]{0,62})(?:\.[A-Za-z0-9-]{1,63})*$/;
export const normShare = (s) => {
  const v = String(s ?? '').trim().replace(/\\/g, '/').replace(/^\/*/, '//').replace(/\/+$/, '');
  // Eldre oppsett kan ha en undermappe i selve sharen (//server/share/mappe); den legges foran smbDir.
  const m = v.match(/^\/\/([^/]+)\/([^/]+)((?:\/[^/]+)*)$/);
  return m && SMB_HOST.test(m[1]) && SMB_SHARE.test(m[2]) && m[3].split('/').filter(Boolean).every((x) => SMB_SEG.test(x)) ? v : null;
};
/** '//host/share/a/b' → {share:'//host/share', sub:'a/b'} */
export const splitShare = (v) => { const p = String(v ?? '').split('/'); return { share: p.slice(0, 4).join('/'), sub: p.slice(4).join('/') }; };
export const safeDir = (d) => String(d ?? '').replace(/\\/g, '/').split('/').map((x) => x.trim()).filter((x) => x && SMB_SEG.test(x)).join('/');
export const smbConfig = () => { const st = settings(); return { on: st.smbOn, share: st.smbShare, dir: st.smbDir, version: st.smbVersion, user: st.smbUser, domain: st.smbDomain, schedule: st.smbSchedule, keep: st.smbKeep,
  db: st.smbDb, receipts: st.smbReceipts, settings: st.smbSettings, encrypt: st.smbEncrypt, pwSet: !!secret('smbPass'), phraseSet: !!secret('backupPhrase') }; };

// exec: (args, {timeout}) → Promise<{code, stdout, stderr, missing?, killed?}>. Byttes ut i tester og med MOCK_DATA=1 (falsk NAS).
const realSmbExec = (args, { timeout = 120_000 } = {}) => new Promise((res) => execFile('smbclient', args, { timeout, maxBuffer: 8 * 1024 * 1024 }, (e, stdout, stderr) =>
  res({ code: e ? (typeof e.code === 'number' ? e.code : 1) : 0, stdout: String(stdout ?? ''), stderr: String(stderr ?? ''), missing: e?.code === 'ENOENT', killed: !!e?.killed })));
let smbExec = realSmbExec;
let hasSmbclient = null;
/** Bare for tester (og MOCK_DATA): bytt ut smbclient. null = ekte. */
export const _setSmbExec = (fn) => { smbExec = fn ?? realSmbExec; hasSmbclient = null; };
if (process.env.MOCK_DATA === '1' && process.env.NODE_ENV !== 'test') _setSmbExec((await import('../smb-mock.js')).mockSmbExec);

export async function smbAvailable() {
  if (hasSmbclient !== null) return hasSmbclient;
  hasSmbclient = await smbExec(['--version'], { timeout: 5000 }).then((r) => r.code === 0, () => false);
  return hasSmbclient;
}

/** Feilteksten (norsk, med forslag) for utdata fra smbclient. → {kind, message} */
export function smbErrorText(out, { missing = false, killed = false } = {}) {
  const s = String(out ?? '');
  const E = (kind, message) => ({ kind, message });
  if (missing) return E('missing', 'smbclient er ikke installert på serveren (apt install smbclient). Docker-imaget har det.');
  if (/LOGON_FAILURE|WRONG_PASSWORD|NO_SUCH_USER/.test(s)) return E('auth', 'Feil brukernavn eller passord. Sjekk at brukeren finnes på NAS-en (ikke bare på PC-en).');
  if (/ACCOUNT_(DISABLED|LOCKED_OUT|EXPIRED|RESTRICTION)|PASSWORD_(EXPIRED|MUST_CHANGE)/.test(s)) return E('auth', 'Kontoen er låst, deaktivert eller passordet må byttes på NAS-en.');
  if (/BAD_NETWORK_NAME/.test(s)) return E('share', 'Fant ikke den delte mappen på serveren. Velg en annen, eller sjekk navnet på NAS-en.');
  if (/OBJECT_NAME_COLLISION/.test(s)) return E('exists', 'Det finnes allerede en mappe med det navnet.');
  if (/OBJECT_(NAME|PATH)_NOT_FOUND|NO_SUCH_FILE|NOT_A_DIRECTORY/.test(s)) return E('notfound', 'Fant ikke mappen. Den kan være flyttet eller slettet.');
  if (/DISK_FULL|QUOTA_EXCEEDED/.test(s)) return E('full', 'Det er ikke plass på NAS-en (disken eller kvoten er full).');
  if (/ACCESS_DENIED|MEDIA_WRITE_PROTECTED|NETWORK_ACCESS_DENIED|CANNOT_DELETE/.test(s)) return E('access', 'Ingen tilgang. Gi brukeren lese- og skrivetilgang til den delte mappen på NAS-en, eller logg inn med en annen bruker.');
  if (/protocol negotiation failed|NOT_SUPPORTED|INVALID_NETWORK_RESPONSE|CONNECTION_RESET|CONNECTION_DISCONNECTED|NT_STATUS_REVISION_MISMATCH|INVALID_PARAMETER_MIX/.test(s))
    return E('proto', 'Serveren og Skjoldlab ble ikke enige om SMB-versjon. Slå på SMB2 eller SMB3 på NAS-en (det gamle SMB1 støttes ikke).');
  if (/HOST_UNREACHABLE|IO_TIMEOUT|CONNECTION_REFUSED|NETWORK_UNREACHABLE|Connection to .* failed|resolve_name|NT_STATUS_UNSUCCESSFUL|BAD_NETWORK_PATH|NOT_FOUND\b/.test(s) || killed)
    return E('host', 'Fant ikke serveren. Sjekk IP-adressen eller navnet, at NAS-en er på, og at SMB (fildeling for Windows) er slått på.');
  const line = s.split('\n').find((l) => /NT_STATUS|ERR|error/i.test(l));
  return E('other', (line || 'smbclient feilet').trim().slice(0, 200));
}
/** NT_STATUS-feil fra en kommando i -c (smbclient avslutter ofte med 0 selv om en kommando feilet). */
/** Prompt 34: første NT_STATUS-feil etter put/rename (mkdir på en mappe som finnes, gir OBJECT_NAME_COLLISION og ignoreres). */
export const smbPutError = (out) => (String(out ?? '').match(/NT_STATUS_[A-Z_]+/g) ?? []).find((x) => !/^NT_STATUS_(OK|OBJECT_NAME_COLLISION)$/.test(x)) ?? null;
export const smbCmdError = (out) => { const m = String(out ?? '').match(/NT_STATUS_[A-Z_]+/); return m && !/NT_STATUS_OK\b/.test(m[0]) ? m[0] : null; };

/**
 * Kjører smbclient. target: {share:'//host/share'} eller {list:'host'} (smbclient -L -g). dir: startmappe (--directory), cmd: -c.
 * user tom = gjest. proto: '3.1.1' | '3.0' | '2.1' | 'SMB3' | 'SMB2'. → stdout (kaster Error med .kind og .raw ved feil)
 */
export async function smbRun({ share, list, user, password, domain, proto, dir, cmd, timeout = 120_000 }) {
  const auth = join(WORK, `.smbauth-${randomUUID()}`);
  const clean = (v) => String(v ?? '').replace(/[\r\n\0]/g, '');
  writeFileSync(auth, `username = ${clean(user) || 'guest'}\npassword = ${clean(password)}\ndomain = ${clean(domain) || 'WORKGROUP'}\n`, { mode: 0o600 });
  chmodSync(auth, 0o600);
  const min = PROTO[proto] ?? 'SMB2_10';
  const args = [...(list ? ['-L', `//${list}`, '-g'] : [share]), '-A', auth, '-m', 'SMB3', '--option=client min protocol=' + min];
  if (dir) args.push(`--directory=${dir}`); // én argv-verdi: et mappenavn som starter med «-» kan aldri bli et flagg
  if (cmd) args.push('-c', cmd);
  let r;
  try { r = await smbExec(args, { timeout }); }
  finally { rmSync(auth, { force: true }); }
  if (r.code !== 0 || r.missing) {
    const raw = `${r.stderr || ''}${r.stdout || ''}`;
    const e = smbErrorText(raw, r);
    throw Object.assign(new Error(e.message), { kind: e.kind, raw: raw.slice(0, 500) });
  }
  return r.stdout;
}

function smb(cmd, { timeout = 120_000, dir } = {}) {
  const st = settings(), share = normShare(st.smbShare);
  if (!share) return Promise.reject(new Error('Ugyldig share. Bruk formen //server/share eller \\\\server\\share'));
  return smbRun({ share: splitShare(share).share, user: st.smbUser, password: secret('smbPass'), domain: st.smbDomain, proto: st.smbVersion, cmd, timeout, dir: dir || undefined });
}
/**
 * Parser «ls» fra smbclient. → [{name, type:'dir'|'file', size, when, attrs, link?}] uten . og ..
 * Prompt 34: attributtene kan ha små bokstaver (Samba 4: r = reparse point/junction/ZFS-datasett, s = sparse, c, o, e, n …).
 * Den gamle regexen ([ADHNRSV]*) forkastet hele linjen for slike mapper, så f.eks. «backup» forsvant fra listen.
 * Reparse points (r/L) uten D regnes som mapper (Synology Hyper Backup-mål, Windows-junctions). name er slik serveren sendte
 * den (brukes i kommandoer); display er NFC-normalisert.
 */
const LS_RE = /^ {2}(.+?)\s+([A-Za-z]{0,16})\s+(\d+)\s+((?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)\s+\w{3}\s+\d+\s+\d\d:\d\d:\d\d\s+\d{4})\s*$/;
export function parseSmbLs(out) {
  const rows = [];
  for (const l of String(out ?? '').split('\n')) {
    const m = l.replace(/\r$/, '').match(LS_RE);
    if (!m || m[1] === '.' || m[1] === '..') continue;
    const attrs = m[2];
    const link = /[rL]/.test(attrs) && !attrs.includes('D');
    const row = { name: m[1], type: attrs.includes('D') || link ? 'dir' : 'file', size: +m[3], when: Date.parse(m[4].replace(/\s+/g, ' ')) || null };
    Object.defineProperty(row, 'attrs', { value: attrs, enumerable: false });
    if (link) Object.defineProperty(row, 'link', { value: true, enumerable: false });
    rows.push(row);
  }
  return rows;
}
/** En lokal filsti som skal stå i anførselstegn i smbclient -c (put/get). */
export const localArg = (p) => { if (/["\r\n\0;]/.test(String(p))) throw new Error('Mappen på serveren (DATA_DIR/BACKUP_DIR) inneholder tegn smbclient ikke kan bruke (" eller ;)'); return p; };
/** smbclient-kommandoer som lager og går inn i mappen d (relativ til sharen). Mappenavnene er validert med SMB_SEG. */
export const cdDirOf = (d) => { const s = safeDir(d); return s ? s.split('/').map((p) => `mkdir "${p}"; cd "${p}"`).join('; ') + '; ' : ''; };
const backupDir = () => safeDir([splitShare(normShare(settings().smbShare) ?? '').sub, settings().smbDir].filter(Boolean).join('/'));
const cdDir = () => cdDirOf(backupDir());

export async function smbTest() {
  if (!(await smbAvailable())) return { ok: false, message: 'smbclient er ikke installert på serveren (apt install smbclient)' };
  try {
    const out = await smb(`${cdDir()}ls`, { timeout: 30_000 });
    const n = parseListing(out).length;
    return { ok: true, message: `Tilkoblet ${normShare(settings().smbShare)}${safeDir(settings().smbDir) ? '/' + safeDir(settings().smbDir) : ''} · ${n} backup${n === 1 ? '' : 'er'} funnet` };
  } catch (e) { return { ok: false, message: e.message }; }
}
function parseListing(out) {
  const rows = [];
  for (const line of String(out).split('\n')) {
    const m = line.match(/^\s+(homelab-backup-[^\s]+)\s+[A-Z]*\s+(\d+)\s+(\w{3}\s+\w{3}\s+\d+\s+[\d:]+\s+\d{4})\s*$/);
    if (m) rows.push({ file: m[1], size: +m[2], when: Date.parse(m[3]) || null });
  }
  return rows.sort((a, b) => b.file.localeCompare(a.file));
}
export async function smbList() {
  const local = q('SELECT * FROM fh_backups ORDER BY created DESC LIMIT 60').all();
  let remote = null, error = null;
  if (settings().smbShare) { try { remote = parseListing(await smb(`${cdDir()}ls`, { timeout: 30_000 })); } catch (e) { error = e.message; } }
  const seen = new Set();
  const items = [];
  for (const r of remote ?? []) {
    seen.add(r.file);
    const l = local.find((x) => x.file === r.file);
    items.push({ file: r.file, created: l?.created ?? r.when, size: r.size, kind: r.file.endsWith('.enc') ? 'Kryptert' : 'Ukryptert', status: 'ok', onShare: true });
  }
  for (const l of local) if (!seen.has(l.file)) items.push({ file: l.file, created: l.created, size: l.size, kind: l.kind === 'smb' ? (l.file.endsWith('.enc') ? 'Kryptert' : 'Ukryptert') : l.kind, status: l.status, error: l.error, onShare: false });
  return { items: items.sort((a, b) => (b.created ?? 0) - (a.created ?? 0)), error };
}

let running = null;
export const backupRunning = () => running;
export async function runBackup(reason = 'manuell') {
  if (running) return { started: false, message: 'En backup kjører allerede' };
  const st = settings();
  if (!normShare(st.smbShare)) return { started: false, message: 'Sett opp SMB-share først' };
  if (st.smbEncrypt && !secret('backupPhrase')) return { started: false, message: 'Legg inn en passfrase for kryptering, eller slå av kryptering' };
  if (!st.smbDb && !st.smbReceipts && !st.smbSettings) return { started: false, message: 'Velg hva backupen skal inneholde' };
  const row = q("INSERT INTO fh_backups(file,kind,status,created,user_id) VALUES(?, 'smb', 'running', ?, ?) RETURNING id").get('…', Date.now(), me());
  running = { id: row.id, started: Date.now(), reason };
  (async () => {
    let file = null;
    try {
      const a = await buildArchive({ smbDb: st.smbDb, smbReceipts: st.smbReceipts, smbSettings: st.smbSettings, smbEncrypt: st.smbEncrypt }, secret('backupPhrase'));
      file = a;
      q('UPDATE fh_backups SET file=?, size=? WHERE id=?').run(a.name, a.size, row.id);
      // Prompt 34: last opp til «navn.part» og gi nytt navn når den er ferdig, så en avbrutt backup ikke ligger igjen som en halv fil.
      // Prompt 36: mappene lages først, og opplasting/kontroll kjøres med --directory=<mappe>. Før gikk alt i én -c med
      // «mkdir; cd; put»: feilet cd, fortsatte smbclient og la fila i roten av sharen (og ls i roten «fant» den).
      const dir = backupDir();
      if (dir) { const o = await smb(`${cdDir()}pwd`, { timeout: 60_000 }); const stc = smbPutError(o); if (stc) throw Object.assign(new Error(`${smbErrorText(stc).message} (${stc.replace(/^NT_/, '')})`), { code: stc }); }
      const outPut = await smb(`put "${a.path}" "${a.name}.part"; rename "${a.name}.part" "${a.name}"`, { timeout: 30 * 60_000, dir });
      { const stc = smbPutError(outPut); if (stc) throw Object.assign(new Error(`${smbErrorText(stc).message} (${stc.replace(/^NT_/, '')})`), { code: stc }); }
      // Prompt 36: status OK først når fila faktisk ligger i mappen med riktig størrelse (ikke bare «put» uten feil).
      const there = parseSmbLs(await smb('ls', { timeout: 60_000, dir })).find((x) => x.name === a.name && x.type === 'file');
      const where = `${normShare(st.smbShare)}${safeDir(st.smbDir) ? '/' + safeDir(st.smbDir) : ''}/${a.name}`;
      if (!there) throw new Error(`Fila kom ikke fram på sharen (${where} finnes ikke etter opplasting)`);
      if (there.size !== a.size) throw new Error(`Fila på sharen har feil størrelse: ${there.size} av ${a.size} byte`);
      console.info(`[backup] verifisert ${where} (${a.size} byte)`);
      await prune();
      q("UPDATE fh_backups SET status='ok' WHERE id=?").run(row.id);
      kv.set(OWNER, 'fh_backup_last', { at: Date.now(), sig: changeSig(), file: a.name });
    } catch (e) {
      console.warn('[backup]', e.message);
      q("UPDATE fh_backups SET status='failed', error=? WHERE id=?").run(e.message.slice(0, 300), row.id);
    } finally {
      if (file) await unlink(file.path).catch(() => {});
      running = null;
    }
  })();
  return { started: true, id: row.id };
}
async function prune() {
  const keep = Math.max(1, +settings().smbKeep || 14);
  const list = parseListing(await smb(`${cdDir()}ls`, { timeout: 30_000 }));
  const old = list.slice(keep);
  if (old.length) await smb(`${cdDir()}${old.map((f) => `del "${f.file}"`).join('; ')}`, { timeout: 60_000 });
}

/* ---------------- Klargjøring (forhåndsvisning) og gjenoppretting ---------------- */

const stages = new Map(); // id → { kind, path?, tables?, settings?, dir?, counts, created }
setInterval(() => { for (const [id, s] of stages) if (Date.now() - s.created > 3600_000) { if (s.dir) rmSync(s.dir, { recursive: true, force: true }); stages.delete(id); } }, 600_000).unref?.();

async function stageArchive(path, phrase) {
  const dir = join(WORK, `restore-${randomUUID()}`);
  mkdirSync(dir, { recursive: true });
  let src = path;
  const head = Buffer.alloc(MAGIC.length);
  const fd = await open(path, 'r'); await fd.read(head, 0, head.length, 0); await fd.close();
  if (head.equals(MAGIC)) {
    if (!phrase) throw new Error('Backupen er kryptert – skriv inn passfrasen');
    src = join(dir, 'archive.tar.gz');
    await decryptFile(path, phrase, src);
  }
  await pipeline(createReadStream(src), createGunzip(), untar(join(dir, 'files')));
  const root = join(dir, 'files');
  const manifest = existsSync(join(root, 'manifest.json')) ? JSON.parse(await readFile(join(root, 'manifest.json'), 'utf8')) : null;
  let counts = manifest?.counts ?? {};
  if (existsSync(join(root, 'homelab.db'))) {
    const bk = new (db.constructor)(join(root, 'homelab.db'), { readonly: true });
    counts = Object.fromEntries(bk.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name LIKE 'fh\\_%' ESCAPE '\\' AND name NOT LIKE 'fh\\_fts%' ESCAPE '\\'").pluck().all().filter((t) => !SKIP.has(t)).map((t) => [t, bk.prepare(`SELECT count(*) FROM ${t}`).pluck().get()]));
    counts.users = bk.prepare("SELECT count(*) FROM sqlite_master WHERE name='users'").pluck().get() ? bk.prepare('SELECT count(*) FROM users').pluck().get() : 0;
    bk.close();
  }
  const files = (d) => (existsSync(d) ? readdirSync(d, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).length : 0);
  counts.receipt_files = files(join(root, 'receipts'));
  return { kind: 'archive', dir, root, counts, parts: manifest?.parts ?? [], created: Date.now() };
}

export async function stage({ file, remote, phrase, allowArchive = true }, u = me()) {
  let s;
  const noArchive = () => { if (!allowArchive) throw new Error('Bare hovedadministratoren kan gjenopprette hele databasen. Last opp en JSON- eller Excel-fil fra ditt eget regnskap.'); };
  if (remote) {
    noArchive();
    if (!/^homelab-backup-[\w.\-]+$/.test(remote)) throw new Error('Ugyldig filnavn');
    const local = join(WORK, `dl-${randomUUID()}-${remote}`);
    await smb(`${cdDir()}get "${remote}" "${local}"`, { timeout: 30 * 60_000 });
    try { s = await stageArchive(local, phrase || secret('backupPhrase')); } finally { await unlink(local).catch(() => {}); }
    s.label = remote;
  } else if (file) {
    const name = String(file.name ?? '').toLowerCase();
    const buf = Buffer.from(await file.arrayBuffer());
    if (name.endsWith('.json') || buf[0] === 0x7b) {
      let d; try { d = JSON.parse(buf.toString('utf8').replace(/^﻿/, '')); } catch { throw new Error('JSON-filen kunne ikke leses'); }
      const tables = normalizeDump(d);
      s = { kind: 'json', tables, settings: d.settings ?? null, counts: countRows(tables), created: Date.now() };
    } else if (name.endsWith('.xlsx') || (buf[0] === 0x50 && buf[1] === 0x4b)) {
      const tables = xlsxToTables(buf);
      s = { kind: 'xlsx', tables, counts: countRows(tables), created: Date.now() };
    } else {
      noArchive();
      const tmp = join(WORK, `up-${randomUUID()}`);
      writeFileSync(tmp, buf);
      try { s = await stageArchive(tmp, phrase || secret('backupPhrase')); } finally { await unlink(tmp).catch(() => {}); }
    }
    s.label = file.name;
  } else throw new Error('Velg en fil eller en backup på sharen');
  const id = randomUUID();
  s.user = u;
  stages.set(id, s);
  return { stageId: id, kind: s.kind, label: s.label, counts: s.counts, current: s.kind === 'archive' ? globalCounts() : currentCounts(u), parts: s.parts ?? null };
}

export async function restore(stageId, u = me(), { mainAdmin = u === OWNER } = {}) {
  const s = stages.get(stageId);
  if (!s || (s.user && s.user !== u)) throw new Error('Forhåndsvisningen er utløpt – velg filen på nytt');
  if (s.kind === 'archive' && !mainAdmin) throw new Error('Bare hovedadministratoren kan gjenopprette hele databasen');
  let result;
  if (s.kind === 'json' || s.kind === 'xlsx') result = restoreTables(s.tables, s.kind === 'json' ? s.settings : null, u);
  else {
    result = {};
    const dbFile = join(s.root, 'homelab.db');
    if (existsSync(dbFile)) result = restoreDatabase(dbFile);
    else if (existsSync(join(s.root, 'settings.json'))) {
      const rows = JSON.parse(await readFile(join(s.root, 'settings.json'), 'utf8'));
      const ins = q('INSERT OR REPLACE INTO kv(user,key,value) VALUES(?,?,?)');
      db.transaction(() => rows.forEach((r) => ins.run(r.user, r.key, r.value)))();
      result.kv = rows.length;
    }
    // Bildene kopieres på plass (overskriver filer med samme navn).
    let files = 0;
    for (const dir of ['receipts', 'uploads', 'finn']) {
      const src = join(s.root, dir);
      if (!existsSync(src)) continue;
      for (const f of readdirSync(src, { recursive: true, withFileTypes: true })) {
        if (!f.isFile()) continue;
        const from = join(f.parentPath ?? f.path, f.name), to = join(DATA, dir, relative(src, from));
        await mkdir(dirname(to), { recursive: true });
        await pipeline(createReadStream(from), createWriteStream(to));
        files++;
      }
    }
    result.receipt_files = files;
    kvMemoReset(); // kv kan være skrevet direkte (settings.json, hele databasen)
    kv.set(OWNER, 'fh_firstrun', { done: true, at: Date.now(), via: 'restore' });
  }
  if (s.dir) rmSync(s.dir, { recursive: true, force: true });
  stages.delete(stageId);
  return result;
}

// Hele databasen: hver tabell i backupen erstatter tabellen her (felles kolonner), unntatt pågående økter.
function restoreDatabase(file) {
  const out = {};
  db.pragma('foreign_keys = OFF');
  db.prepare('ATTACH DATABASE ? AS bk').run(file);
  try {
    const tables = db.prepare("SELECT name FROM bk.sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE 'fh\\_fts%' ESCAPE '\\' AND name NOT LIKE 'search\\_fts42%' ESCAPE '\\'").pluck().all() // prompt 42: FTS-indeksen bygges på nytt
      .filter((t) => !['sessions', 'devices'].includes(t));
    const mine = new Set(db.prepare("SELECT name FROM main.sqlite_master WHERE type='table'").pluck().all());
    db.transaction(() => {
      for (const t of tables) {
        if (!mine.has(t)) continue;
        const cols = columns(t, 'bk').filter((c) => columns(t).includes(c));
        if (!cols.length) continue;
        db.prepare(`DELETE FROM main.${t}`).run();
        out[t] = db.prepare(`INSERT INTO main.${t} (${cols.join(',')}) SELECT ${cols.join(',')} FROM bk.${t}`).run().changes;
      }
    })();
  } finally {
    db.prepare('DETACH DATABASE bk').run();
    db.pragma('foreign_keys = ON');
  }
  return out;
}

/* ---------------- Tidsplan ---------------- */

const changeSig = () => q(`SELECT (SELECT count(*)||':'||ifnull(max(id),0) FROM fh_transactions)||'|'||(SELECT count(*)||':'||ifnull(max(created),0) FROM fh_receipts)||'|'||
  (SELECT count(*) FROM fh_folder_entries)||'|'||(SELECT count(*) FROM fh_subscriptions)||'|'||(SELECT ifnull(sum(length(value)),0) FROM kv)`).pluck().get();
export function nextRun(now = new Date()) {
  const s = settings().smbSchedule;
  if (!settings().smbOn || s === 'off') return null;
  if (s === 'change') return 'Etter neste endring (maks én per time)';
  const d = new Date(now); d.setHours(3, 0, 0, 0);
  if (s === 'daily') { if (d <= now) d.setDate(d.getDate() + 1); }
  else { d.setDate(d.getDate() + ((7 - d.getDay()) % 7)); if (d <= now) d.setDate(d.getDate() + 7); }
  return d.getTime();
}
function due(now = new Date()) {
  const st = settings();
  if (!st.smbOn || st.smbSchedule === 'off' || running) return false;
  const last = kv.get(OWNER, 'fh_backup_last', { at: 0 });
  if (st.smbSchedule === 'change') return Date.now() - last.at > 3600_000 && changeSig() !== last.sig;
  const slot = new Date(now); slot.setHours(3, 0, 0, 0);
  if (now < slot) slot.setDate(slot.getDate() - 1);
  if (st.smbSchedule === 'weekly') while (slot.getDay() !== 0) slot.setDate(slot.getDate() - 1);
  return last.at < slot.getTime();
}
// Planlagt SMB-backup: registrert i den felles planleggeren, så den aldri kjører i test eller sandkassen (OPS51_SANDBOX).
registerJob('finans.smb-backup', 5 * 60_000, () => { if (due()) runBackup('tidsplan'); }, { note: 'SMB-backup etter tidsplanen i Innstillinger' });

export const needsFirstRun = (u = me()) => !kv.get(u, 'fh_firstrun', null)?.done && !q('SELECT 1 FROM fh_transactions WHERE user_id=? LIMIT 1').get(u) && !q('SELECT 1 FROM fh_accounts WHERE user_id=? LIMIT 1').get(u);
export const finishFirstRun = (via, u = me()) => kv.set(u, 'fh_firstrun', { done: true, at: Date.now(), via });

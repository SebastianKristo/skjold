#!/usr/bin/env node
// Falsk Skjold Drive-server med testdata, så appen kan kjøres og testes før den ekte serveren (drive/server) er ferdig.
// Følger API-et i kontrakten (v1 og tilleggene i v1.1: rotmappa har id «root», rename, overwrite, ids, reset,
// long-poll med timeout og cursor=-1): filer, opplasting (også i biter), papirkurv, stjerner, deling, søk, endringslogg.
// Alt ligger i minnet og forsvinner når serveren stoppes.
//
//   node scripts/falsk-server.mjs                → http://localhost:8485 (web-appen fra dist/ hvis den er bygget)
//   PORT=8486 FALSK_TOM=1 node …                 → tom server som ber om førstegangsoppsett (needsAdmin)
//
// Innlogging: ola / skjold123 (administrator) eller kari@eksempel.no / skjold123.
// «Logg inn med Skjold» virker også: den falske Skjold-ID-en sender deg rett tilbake med en kode.

import http from 'node:http';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT ?? 8485);
const WEB_DIR = resolve(HERE, '..', process.env.WEB_DIR ?? 'dist');
const EMPTY = process.env.FALSK_TOM === '1';
const CHUNK = Number(process.env.FALSK_CHUNK ?? 8 * 1024 * 1024);
const VERSION = '0.1.0-falsk';

// ---------- Brukere og økter ----------
const users = [];
const sessions = new Map(); // token → {userId, skjold}
const addUser = (u) => { const user = { id: `u${users.length + 1}`, role: 'user', avatar_url: null, skjold_sub: null, quota_bytes: 15e9, created_at: Date.now(), ...u }; users.push(user); return user; };
const hashPw = (p) => createHash('sha256').update(`falsk:${p}`).digest('hex');

// ---------- Filtreet ----------
// Én post per fil/mappe. Innholdet til filer ligger i `data` (Buffer).
const files = new Map(); // id → node
const changes = []; // {seq, user_id, file_id, path, op, from_path}
let seq = 0;

const clean = (p) => {
  const out = [];
  for (const x of String(p ?? '').split('/')) { if (!x || x === '.') continue; if (x === '..') out.pop(); else out.push(x); }
  return '/' + out.join('/');
};
const parentOf = (p) => { const c = clean(p); return c === '/' ? null : clean(c.slice(0, c.lastIndexOf('/'))); };
const baseOf = (p) => { const c = clean(p); return c.slice(c.lastIndexOf('/') + 1); };
const etagOf = (n) => n.type === 'folder' ? createHash('sha256').update(`${n.mtime}:${n.size}`).digest('hex').slice(0, 32) : createHash('sha256').update(n.data).digest('hex');

const MIME = {
  '.pdf': 'application/pdf', '.txt': 'text/plain', '.md': 'text/markdown', '.csv': 'text/csv', '.json': 'application/json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.heic': 'image/heic',
  '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.mp4': 'video/mp4', '.mov': 'video/quicktime',
  '.zip': 'application/zip', '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', '.js': 'text/javascript', '.ts': 'text/plain',
  '.html': 'text/html', '.css': 'text/css', '.ico': 'image/x-icon', '.ttf': 'font/ttf', '.woff2': 'font/woff2',
};
const mimeOf = (name) => MIME[extname(name).toLowerCase()] ?? 'application/octet-stream';

function findByPath(ownerId, p, { trashed = false } = {}) {
  const c = clean(p);
  for (const n of files.values()) if (n.owner_id === ownerId && n.path === c && Boolean(n.trashed_at) === trashed) return n;
  return null;
}
const children = (ownerId, p) => [...files.values()].filter((n) => n.owner_id === ownerId && !n.trashed_at && parentOf(n.path) === clean(p) && n.path !== '/');
const descendants = (ownerId, p) => [...files.values()].filter((n) => n.owner_id === ownerId && n.path.startsWith(clean(p) + '/'));

function logChange(n, op, from_path = null) {
  seq += 1;
  changes.push({ seq, user_id: n.owner_id, file_id: n.id, path: n.path, op, from_path, created_at: Date.now() });
}

function touchFolder(ownerId, p) {
  const f = p && findByPath(ownerId, p);
  if (f && f.type === 'folder') { f.mtime = Date.now(); f.updated_at = f.mtime; f.etag = etagOf(f); }
}

function ensureFolder(ownerId, p, mtime = Date.now()) {
  const c = clean(p);
  const have = findByPath(ownerId, c);
  if (have) return have;
  const par = parentOf(c);
  if (par && par !== '/') ensureFolder(ownerId, par, mtime);
  const n = { id: randomUUID(), owner_id: ownerId, path: c, name: baseOf(c), type: 'folder', size: 0, mime: 'inode/directory', mtime, starred: false, trashed_at: null, created_at: mtime, updated_at: mtime, data: null, versions: [], has_thumb: false };
  n.etag = etagOf(n);
  files.set(n.id, n);
  logChange(n, 'upsert');
  return n;
}

function writeFile(ownerId, p, data, mtime = Date.now(), opts = {}) {
  const c = clean(p);
  const par = parentOf(c);
  if (par && par !== '/') ensureFolder(ownerId, par);
  let n = findByPath(ownerId, c);
  if (n && n.type === 'folder') throw Object.assign(new Error('Det finnes en mappe med det navnet.'), { status: 409 });
  if (n) {
    n.versions.unshift({ id: randomUUID(), size: n.size, etag: n.etag, mtime: n.mtime, created_at: Date.now(), data: n.data });
    n.versions = n.versions.slice(0, 30);
    Object.assign(n, { data, size: data.length, mtime, updated_at: Date.now() });
  } else {
    const name = baseOf(c);
    const mime = opts.mime && opts.mime !== 'application/octet-stream' ? opts.mime : mimeOf(name);
    n = { id: randomUUID(), owner_id: ownerId, path: c, name, type: 'file', size: data.length, mime, mtime, starred: false, trashed_at: null, created_at: Date.now(), updated_at: Date.now(), data, versions: [] };
    files.set(n.id, n);
  }
  n.has_thumb = n.mime.startsWith('image/') || n.mime === 'application/pdf';
  n.etag = etagOf(n);
  logChange(n, 'upsert');
  touchFolder(ownerId, par);
  return n;
}

const sharesFor = (n) => shares.filter((s) => s.file_id === n.id);
function entryJson(n, viewer) {
  const e = { id: n.path === '/' ? 'root' : n.id, name: n.name, path: n.path, type: n.type, size: n.type === 'folder' ? folderSize(n) : n.size, mime: n.mime, mtime: n.mtime, etag: n.etag, starred: n.starred, shared: sharesFor(n).length > 0, has_thumb: Boolean(n.has_thumb),
    color: n.type === 'folder' ? (n.color ?? null) : null, labels: n.labels ?? [], link_shared: sharesFor(n).some((s) => s.kind === 'link'), created_at: n.created_at };
  if (n.trashed_at) e.trashed_at = n.trashed_at;
  if (viewer && viewer.id !== n.owner_id) {
    const o = users.find((u) => u.id === n.owner_id);
    e.owner = o ? { id: o.id, name: o.name, username: o.username, avatar_url: o.avatar_url, ring: Boolean(o.skjold_sub) } : null;
    e.path = `/${n.name}`;
  }
  return e;
}
const folderSize = (n) => descendants(n.owner_id, n.path).filter((d) => d.type === 'file' && !d.trashed_at).reduce((s, d) => s + d.size, 0);

// ---------- Deling og opplastinger ----------
const shares = [];
const uploads = new Map(); // id → {ownerId, path, size, mtime, parts: Buffer[], offset}
const skjoldCodes = new Map(); // code → {challenge, redirect_uri}

// ---------- Testdata ----------
function svgImage(title, a, b, c) {
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1067" viewBox="0 0 1600 1067">
<defs><linearGradient id="h" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs>
<rect width="1600" height="1067" fill="url(#h)"/>
<path d="M0 760 L300 480 L520 660 L820 380 L1120 640 L1340 500 L1600 700 V1067 H0Z" fill="${c}" opacity="0.92"/>
<path d="M0 860 L420 700 L760 840 L1100 720 L1600 880 V1067 H0Z" fill="#0b0b0c" opacity="0.35"/>
<text x="60" y="1010" font-family="sans-serif" font-size="44" fill="#f2f2ee" opacity="0.8">${title}</text></svg>`);
}

function wavTone(seconds = 3, freq = 440) {
  const rate = 22050, n = rate * seconds, buf = Buffer.alloc(44 + n * 2);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write('WAVE', 8); buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22); buf.writeUInt32LE(rate, 24);
  buf.writeUInt32LE(rate * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) {
    const env = Math.min(1, i / 2000, (n - i) / 2000);
    buf.writeInt16LE(Math.round(Math.sin((2 * Math.PI * freq * i) / rate) * 9000 * env), 44 + i * 2);
  }
  return buf;
}

function tinyPdf(lines) {
  const text = lines.map((l, i) => `BT /F1 ${i === 0 ? 22 : 13} Tf 60 ${760 - i * 28} Td (${l.replace(/[()\\]/g, '')}) Tj ET`).join('\n');
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${Buffer.byteLength(text)} >>\nstream\n${text}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let out = '%PDF-1.4\n';
  const offs = [];
  objs.forEach((o, i) => { offs.push(Buffer.byteLength(out)); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const x = Buffer.byteLength(out);
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offs.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}

function seedData() {
  const ola = addUser({ username: 'ola', email: 'ola@eksempel.no', name: 'Ola Nordmann', role: 'admin', password_hash: hashPw('skjold123'), skjold_sub: 'skjold-ola' });
  const kari = addUser({ username: 'kari', email: 'kari@eksempel.no', name: 'Kari Hansen', password_hash: hashPw('skjold123'), skjold_sub: 'skjold-kari' });
  addUser({ username: 'per', email: 'per@eksempel.no', name: 'Per Berg', password_hash: hashPw('skjold123') });
  const day = 86_400_000;
  const t = (d) => Date.now() - d * day;
  const u = ola.id;
  ensureFolder(u, '/', t(400));
  for (const [p, d] of [['/Dokumenter', 300], ['/Dokumenter/Kvitteringer', 120], ['/Bilder', 200], ['/Bilder/Lofoten 2026', 80], ['/Musikk', 250], ['/Prosjekter', 60], ['/Prosjekter/Skjold Drive', 3], ['/Hytta', 30]]) ensureFolder(u, p, t(d));
  writeFile(u, '/Dokumenter/Rapport 2026.pdf', tinyPdf(['Rapport 2026', 'Skjold Drive - testdokument', 'Dette er en PDF fra den falske serveren.', 'Side 1 av 1']), t(2));
  writeFile(u, '/Dokumenter/Handleliste.txt', Buffer.from('Handleliste\n\n- Melk\n- Brød\n- Kaffe\n- Brunost\n- Epler\n'), t(0.2));
  writeFile(u, '/Dokumenter/Notater.md', Buffer.from('# Notater\n\nMøte om hytta på lørdag.\n\n- Male veggen\n- Bytte pakninger\n- Sjekke strømmen\n'), t(5));
  writeFile(u, '/Dokumenter/Kvitteringer/Strøm desember.pdf', tinyPdf(['Kvittering', 'Strøm desember', 'Beløp: 1 240,00 kr']), t(40));
  writeFile(u, '/Dokumenter/Budsjett.csv', Buffer.from('Post;Beløp\nHusleie;12000\nMat;5000\nStrøm;1240\nSparing;3000\n'), t(12));
  writeFile(u, '/Bilder/Lofoten 2026/Reine.svg', svgImage('Reine', '#5aa7e8', '#bfe3ff', '#3d6d5a'), t(80));
  writeFile(u, '/Bilder/Lofoten 2026/Kveld.svg', svgImage('Kveld i Hamnøy', '#2e2a5e', '#f08a5d', '#3c2f55'), t(79));
  writeFile(u, '/Bilder/Lofoten 2026/Strand.svg', svgImage('Haukland', '#4fa3e3', '#d8f0ff', '#6c8fa5'), t(78));
  writeFile(u, '/Bilder/Vinter.svg', svgImage('Vinter', '#9fb8d6', '#e6eef7', '#aebfd3'), t(150));
  writeFile(u, '/Musikk/Stemmetone A.wav', wavTone(3, 440), t(90));
  writeFile(u, '/Musikk/Stemmetone E.wav', wavTone(3, 329.63), t(90));
  writeFile(u, '/Prosjekter/Skjold Drive/plan.json', Buffer.from(JSON.stringify({ navn: 'Skjold Drive', versjon: 1, deler: ['server', 'web', 'app', 'desktop'] }, null, 2)), t(1));
  writeFile(u, '/Prosjekter/Skjold Drive/oppsett.sh', Buffer.from('#!/usr/bin/env bash\necho "Hei fra Skjold Drive"\n'), t(1));
  writeFile(u, '/Hytta/Nøkkelboks.txt', Buffer.from('Koden står i lappen på kjøleskapet.\n'), t(30));
  writeFile(u, '/Velkommen.txt', Buffer.from('Velkommen til Skjold Drive!\n\nDette er en falsk server for utvikling.\n'), t(400));
  const big = randomBytes(256 * 1024);
  writeFile(u, '/Prosjekter/data.bin', big, t(7));
  findByPath(u, '/Dokumenter/Rapport 2026.pdf').starred = true;
  findByPath(u, '/Bilder/Lofoten 2026').starred = true;
  // En fil i papirkurven.
  const gammel = writeFile(u, '/Gammel liste.txt', Buffer.from('slett meg'), t(20));
  gammel.trashed_at = t(1);
  logChange(gammel, 'delete');
  // Kari deler en mappe med Ola.
  ensureFolder(kari.id, '/', t(300));
  ensureFolder(kari.id, '/Familieferie', t(60));
  writeFile(kari.id, '/Familieferie/Plan.txt', Buffer.from('Dag 1: Svolvær\nDag 2: Reine\nDag 3: Å\n'), t(59));
  writeFile(kari.id, '/Familieferie/Fjell.svg', svgImage('Fjell', '#87a9c9', '#dbe6ee', '#6f6760'), t(58));
  const delt = findByPath(kari.id, '/Familieferie');
  shares.push({ id: randomUUID(), file_id: delt.id, owner_id: kari.id, kind: 'user', token: null, user_id: ola.id, role: 'editor', password_hash: null, expires_at: null, allow_upload: 0, created_at: t(10) });
  // Og en lenke Ola har laget.
  const rapport = findByPath(u, '/Dokumenter/Rapport 2026.pdf');
  shares.push({ id: randomUUID(), file_id: rapport.id, owner_id: u, kind: 'link', token: 'demo-rapport', user_id: null, role: 'viewer', password_hash: null, expires_at: null, allow_upload: 0, created_at: t(2) });
}
if (!EMPTY) seedData();

// ---------- HTTP-hjelpere ----------
const FALSKE_DISKER = [
  { id: 'd1', name: 'PC-disk (TrueNAS)', online: true, host: 'truenas', version: '0.1.0', read_only: false, total_bytes: 4e12, free_bytes: 3e12, backup: false, backup_at: null, created_at: 1700000000000, last_seen_at: 1700000000000, root_id: 'disk:d1:/' },
  { id: 'd2', name: 'Gammel disk', online: false, host: null, version: null, read_only: true, total_bytes: null, free_bytes: null, backup: false, backup_at: null, created_at: 1700000000000, last_seen_at: null, root_id: 'disk:d2:/' },
];

function send(res, status, body, headers = {}) {
  const buf = Buffer.isBuffer(body) ? body : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
  res.writeHead(status, { 'Content-Type': Buffer.isBuffer(body) ? 'application/octet-stream' : typeof body === 'string' ? 'text/plain; charset=utf-8' : 'application/json; charset=utf-8', 'Content-Length': buf.length, ...cors(res.req), ...headers });
  res.end(buf);
}
const fail = (res, status, message) => send(res, status, { error: message, message });
function cors(req) {
  const o = req?.headers?.origin;
  return o ? { 'Access-Control-Allow-Origin': o, 'Access-Control-Allow-Credentials': 'true', 'Access-Control-Expose-Headers': 'ETag, Content-Range, Content-Disposition' } : {};
}
function readBody(req) {
  return new Promise((ok, bad) => { const parts = []; req.on('data', (c) => parts.push(c)); req.on('end', () => ok(Buffer.concat(parts))); req.on('error', bad); });
}
let falskVentende = [{ rid: 'rid123', navn: 'Safari på iPad', sted: 'Oslo, NO', t: Math.floor(Date.now() / 1000), valg: [12, 34, 56] }];
async function json(req) { const b = await readBody(req); try { return b.length ? JSON.parse(b.toString('utf8')) : {}; } catch { return {}; } }
function cookie(req, name) {
  const m = new RegExp(`(?:^|; )${name}=([^;]*)`).exec(req.headers.cookie ?? '');
  return m ? decodeURIComponent(m[1]) : null;
}
function session(req) {
  const h = req.headers.authorization ?? '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : cookie(req, 'skjold_drive');
  const s = token && sessions.get(token);
  if (!s) return null;
  const user = users.find((u) => u.id === s.userId);
  return user ? { user, skjold: s.skjold, token } : null;
}
function newSession(user, skjold) {
  const token = randomBytes(24).toString('hex');
  sessions.set(token, { userId: user.id, skjold });
  return token;
}
function meJson(user, skjold) {
  const used = [...files.values()].filter((n) => n.owner_id === user.id && n.type === 'file').reduce((s, n) => s + n.size, 0);
  return { id: user.id, username: user.username, email: user.email, name: user.name, avatar_url: user.avatar_url, role: user.role, skjold: Boolean(user.skjold_sub), skjold_session: Boolean(skjold), ring: Boolean(skjold && user.skjold_sub), quota_bytes: user.quota_bytes, used_bytes: used };
}
const userJson = (u) => ({ id: u.id, username: u.username, email: u.email, name: u.name, avatar_url: u.avatar_url, role: u.role, ring: Boolean(u.skjold_sub) });

/** Finn noden kallet gjelder: ?path= eller ?id=. Delte ting fra andre kan bare nås med id. */
function target(user, q, { trashed = false } = {}) {
  const id = q.get('id');
  if (id === 'root') return findByPath(user.id, '/', { trashed });
  if (id) {
    const n = files.get(id);
    if (!n || Boolean(n.trashed_at) !== trashed) return null;
    if (n.owner_id === user.id || canAccess(user, n)) return n;
    return null;
  }
  return findByPath(user.id, q.get('path') ?? '/', { trashed });
}
function canAccess(user, n) {
  return shares.some((s) => s.kind === 'user' && s.user_id === user.id && (s.file_id === n.id || n.path.startsWith((files.get(s.file_id)?.path ?? '\0') + '/')) && files.get(s.file_id)?.owner_id === n.owner_id);
}

function sendFile(req, res, n, inline, data = n.data) {
  const headers = { ETag: `"${n.etag}"`, 'Accept-Ranges': 'bytes', 'Content-Type': n.mime, 'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(n.name)}` };
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '');
  if (range) {
    const start = range[1] ? Number(range[1]) : Math.max(0, data.length - Number(range[2]));
    const end = range[1] && range[2] ? Math.min(Number(range[2]), data.length - 1) : data.length - 1;
    if (start >= data.length) return send(res, 416, Buffer.alloc(0), { 'Content-Range': `bytes */${data.length}` });
    const part = data.subarray(start, end + 1);
    return send(res, 206, part, { ...headers, 'Content-Range': `bytes ${start}-${end}/${data.length}` });
  }
  return send(res, 200, data, headers);
}

/** Kilde i JSON-body: {from|path} eller {id}. Mål: {to} eller {parent_id, name}. */
function bodyNode(user, b, key = 'from') {
  const q = new URLSearchParams();
  if (b.id) q.set('id', b.id); else q.set('path', b[key] ?? b.path ?? '');
  return target(user, q);
}
function bodyDest(user, b, n) {
  if (b.to) return clean(b.to);
  const q = new URLSearchParams({ id: String(b.parent_id ?? 'root') });
  const par = target(user, q);
  if (!par) throw Object.assign(new Error('Fant ikke mappen.'), { status: 404 });
  return clean(`${par.path}/${b.name ?? n.name}`);
}
function clear(user, dest, overwrite, self) {
  const have = findByPath(user.id, dest);
  if (!have || have === self) return;
  if (!overwrite) throw Object.assign(new Error('Det finnes allerede noe med det navnet.'), { status: 409 });
  trashNode(user, have);
}

function moveNode(user, n, to, overwrite = false) {
  const dest = clean(to);
  clear(user, dest, overwrite, n);
  if (findByPath(user.id, dest)) throw Object.assign(new Error('Det finnes allerede noe med det navnet.'), { status: 409 });
  if (dest.startsWith(n.path + '/')) throw Object.assign(new Error('Kan ikke flytte en mappe inn i seg selv.'), { status: 400 });
  const from = n.path;
  const par = parentOf(dest);
  if (par && par !== '/') ensureFolder(user.id, par);
  for (const d of descendants(user.id, from)) d.path = dest + d.path.slice(from.length);
  n.path = dest;
  n.name = baseOf(dest);
  n.updated_at = Date.now();
  logChange(n, 'move', from);
  touchFolder(user.id, parentOf(from));
  touchFolder(user.id, par);
  return n;
}

function trashNode(user, n) {
  const now = Date.now();
  for (const d of descendants(user.id, n.path)) d.trashed_at = d.trashed_at ?? now;
  n.trashed_at = now;
  logChange(n, 'delete');
  touchFolder(user.id, parentOf(n.path));
}

function copyNode(user, n, to, overwrite = false) {
  const dest = clean(to);
  clear(user, dest, overwrite, null);
  if (findByPath(user.id, dest)) throw Object.assign(new Error('Det finnes allerede noe med det navnet.'), { status: 409 });
  if (n.type === 'file') return writeFile(user.id, dest, Buffer.from(n.data), Date.now(), { mime: n.mime });
  const root = ensureFolder(user.id, dest);
  for (const d of descendants(n.owner_id, n.path).filter((x) => !x.trashed_at)) {
    const p = dest + d.path.slice(n.path.length);
    if (d.type === 'folder') ensureFolder(user.id, p); else writeFile(user.id, p, Buffer.from(d.data), d.mtime, { mime: d.mime });
  }
  return root;
}

function conflictName(p, device) {
  const c = clean(p);
  const name = baseOf(c);
  const i = name.lastIndexOf('.');
  const d = new Date();
  const stamp = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const nn = i > 0 ? `${name.slice(0, i)} (konflikt fra ${device} ${stamp})${name.slice(i)}` : `${name} (konflikt fra ${device} ${stamp})`;
  return clean(`${parentOf(c)}/${nn}`);
}

function shareJson(s) {
  const n = files.get(s.file_id);
  return { id: s.id, file_id: s.file_id, path: n?.path, kind: s.kind, token: s.token, url: s.token ? `http://localhost:${PORT}/s/${s.token}` : null, user_id: s.user_id, role: s.role, expires_at: s.expires_at, allow_upload: Boolean(s.allow_upload), has_password: Boolean(s.password_hash), created_at: s.created_at };
}

const b64url = (buf) => buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

// ---------- Rutene ----------
async function handle(req, res) {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  const p = url.pathname;
  const q = url.searchParams;
  const M = req.method;
  let m;

  if (M === 'OPTIONS') {
    res.writeHead(204, { ...cors(req), 'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS', 'Access-Control-Allow-Headers': req.headers['access-control-request-headers'] ?? '*', 'Access-Control-Max-Age': '600' });
    return res.end();
  }

  // Åpne ruter
  if (p === '/api/system/info') return send(res, 200, { name: 'Skjold Drive', version: VERSION, setup: users.length > 0, skjold: { login: true }, webdav: '/dav' });
  if (p === '/api/setup' && M === 'GET') return send(res, 200, { needsAdmin: users.length === 0 });
  if (p === '/api/setup' && M === 'POST') {
    if (users.length) return fail(res, 409, 'Serveren er allerede satt opp.');
    const b = await json(req);
    if (!b.username || !b.password || String(b.password).length < 8) return fail(res, 400, 'Fyll inn brukernavn og et passord på minst 8 tegn.');
    const u = addUser({ username: b.username, email: b.email ?? '', name: b.name ?? b.username, role: 'admin', password_hash: hashPw(b.password) });
    ensureFolder(u.id, '/');
    return send(res, 201, { token: newSession(u, false), user: meJson(u, false) });
  }
  if (p === '/api/auth/login' && M === 'POST') {
    const b = await json(req);
    const who = String(b.username ?? b.email ?? '').toLowerCase();
    const u = users.find((x) => x.username.toLowerCase() === who || x.email.toLowerCase() === who);
    if (!u || u.password_hash !== hashPw(b.password ?? '')) return fail(res, 401, 'Feil brukernavn eller passord.');
    return send(res, 200, { token: newSession(u, false), user: meJson(u, false) });
  }
  // Falsk Skjold-ID: config, «authorize»-side som sender rett tilbake, og bytte av kode.
  if (p === '/api/auth/skjold/config') {
    return send(res, 200, { enabled: true, issuer: `http://localhost:${PORT}/falsk-skjold`, client_id: 'skjold-drive-falsk', authorization_endpoint: `http://localhost:${PORT}/falsk-skjold/authorize`, scope: 'openid profile email', app_redirect_uris: ['skjolddrive://auth', 'skjolddrive-desktop://auth'] });
  }
  if (p === '/falsk-skjold/authorize') {
    const code = randomBytes(12).toString('hex');
    skjoldCodes.set(code, { challenge: q.get('code_challenge'), redirect_uri: q.get('redirect_uri') });
    const back = `${q.get('redirect_uri')}${q.get('redirect_uri')?.includes('?') ? '&' : '?'}code=${code}&state=${encodeURIComponent(q.get('state') ?? '')}`;
    res.writeHead(302, { Location: back });
    return res.end();
  }
  if (p === '/api/auth/skjold/login') {
    // Web: logg rett inn som Ola med Skjold-økt.
    const u = users.find((x) => x.skjold_sub) ?? users[0];
    if (!u) return fail(res, 400, 'Ingen brukere ennå.');
    const token = newSession(u, true);
    res.writeHead(302, { Location: q.get('return_to') || '/', 'Set-Cookie': `skjold_drive=${token}; Path=/; HttpOnly; SameSite=Lax` });
    return res.end();
  }
  if (p === '/api/auth/skjold/app' && M === 'POST') {
    const b = await json(req);
    const c = skjoldCodes.get(b.code);
    if (!c) return fail(res, 400, 'Ukjent eller brukt kode.');
    skjoldCodes.delete(b.code);
    if (c.redirect_uri !== b.redirect_uri) return fail(res, 400, 'redirect_uri stemmer ikke.');
    if (c.challenge && b64url(createHash('sha256').update(String(b.code_verifier ?? '')).digest()) !== c.challenge) return fail(res, 400, 'code_verifier stemmer ikke (PKCE).');
    const u = users.find((x) => x.skjold_sub) ?? users[0];
    return send(res, 200, { token: newSession(u, true), user: meJson(u, true) });
  }
  if ((m = /^\/s\/([^/]+)$/.exec(p))) {
    const s = shares.find((x) => x.token === m[1]);
    const n = s && files.get(s.file_id);
    if (!n) return send(res, 404, 'Fant ikke lenken.');
    return send(res, 200, `<!doctype html><meta charset="utf-8"><title>${n.name} – Skjold Drive</title><body style="background:#0b0b0c;color:#f2f2ee;font-family:sans-serif;padding:40px"><h1>${n.name}</h1><p>Delt fra Skjold Drive (falsk server).</p></body>`, { 'Content-Type': 'text/html; charset=utf-8' });
  }

  if (!p.startsWith('/api/')) return serveWeb(req, res, p);

  const ses = session(req);
  if (!ses) return fail(res, 401, 'Du må logge inn.');
  const user = ses.user;

  try {
    if (p === '/api/auth/logout') { sessions.delete(ses.token); return send(res, 200, { ok: true }); }
    if (p === '/api/me') return send(res, 200, meJson(user, ses.skjold));
    // Eksterne disker (Skjold Drive Lager): én falsk disk på «TrueNAS» med en mappe og en fil. Den andre er frakoblet.
    if (p === '/api/disks' && M === 'GET') return send(res, 200, { enabled: true, disks: FALSKE_DISKER });
    const dm = /^\/api\/disks\/([^/]+)\/files$/.exec(p);
    if (dm && M === 'GET') {
      const d = FALSKE_DISKER.find((x) => x.id === dm[1]);
      if (!d) return fail(res, 404, 'Fant ikke disken');
      if (!d.online) return send(res, 503, { error: 'Disken er ikke tilkoblet', offline: true });
      const sti = url.searchParams.get('path') || '/';
      const e = (path, type, size) => ({ id: `disk:${d.id}:${path}`, name: path.split('/').pop() || d.name, path, type, size, mime: type === 'folder' ? 'inode/directory' : 'text/plain', mtime: 1700000000000, etag: 'e', starred: false, shared: false, has_thumb: false, disk_id: d.id });
      const entries = sti === '/' ? [e('/Bilder', 'folder', 0), e('/notat.txt', 'file', 15)] : [];
      return send(res, 200, { disk: d, folder: e(sti, 'folder', 0), entries });
    }
    // «Godkjenn innlogging»: bare økter fra «Logg inn med Skjold» kan godkjenne (som den ekte serveren).
    if (p === '/api/skjold/godkjenn' && M === 'GET') {
      if (!ses.skjold) return send(res, 200, { ventende: [], trengerNyInnlogging: true, tilgjengelig: true });
      return send(res, 200, { ventende: falskVentende });
    }
    if (p.startsWith('/api/skjold/godkjenn/') && M === 'POST') {
      if (!ses.skjold) return send(res, 409, { error: 'Logg inn med Skjold på nytt for å godkjenne fra denne enheten.', trengerNyInnlogging: true });
      const b = await json(req); const rid = decodeURIComponent(p.slice(21));
      const f = falskVentende.find((x) => x.rid === rid);
      if (!f) return send(res, 404, { error: 'forespørselen er utløpt' });
      falskVentende = falskVentende.filter((x) => x !== f);
      return send(res, 200, { status: b.svar === 34 ? 'godkjent' : 'avvist' });
    }
    if (p === '/api/skjold/koble' && M === 'GET') {
      if (url.searchParams.get('kode') !== 'ABCD-EFGH') return send(res, 404, { error: 'Koden er ukjent eller utløpt. Be serveren om en ny kode.' });
      return send(res, 200, { kode: 'ABCD-EFGH', navn: 'Media hjemme', type: 'Skjold Media', versjon: '1.0', fra: 'Oslo, NO', adresser: ['http://192.168.1.20:7979'], innlogging: true, fjerntilgang: false });
    }
    if (p === '/api/skjold/koble' && M === 'POST') { const b = await json(req); return send(res, 200, b.svar === 'ja' ? { status: 'koblet', navn: 'Media hjemme', adresse: '' } : { status: 'avvist', navn: 'Media hjemme' }); }

    if (p === '/api/files' && M === 'GET') {
      const n = target(user, q);
      if (!n || n.type !== 'folder') return fail(res, 404, 'Fant ikke mappen.');
      const sort = q.get('sort') ?? 'name';
      const dir = q.get('order') === 'desc' ? -1 : 1;
      const list = children(n.owner_id, n.path).map((x) => entryJson(x, user)).sort((a, b) => {
        if (a.type !== b.type) return a.type === 'folder' ? -1 : 1;
        const c = sort === 'mtime' ? a.mtime - b.mtime : sort === 'size' ? a.size - b.size : a.name.localeCompare(b.name, 'nb', { numeric: true });
        return c * dir;
      });
      return send(res, 200, { folder: entryJson(n, user), entries: list });
    }

    // ---------- v1.2 (forenklet): Hjem, festede, etiketter, prosjekter, PATCH, aktivitet ----------
    const kindOfNode = (n) => n.type === 'folder' ? 'folder' : n.mime === 'application/pdf' ? 'pdf' : /^(image|video|audio)\//.test(n.mime) ? n.mime.split('/')[0] : /^text\/|word|document|sheet|presentation/.test(n.mime) ? 'document' : /zip|tar|compressed/.test(n.mime) ? 'archive' : 'other';
    const mineAlive = () => [...files.values()].filter((n) => n.owner_id === user.id && !n.trashed_at && n.path !== '/');
    user.pins ??= [];
    if (p === '/api/files' && M === 'PATCH') {
      const b = await json(req);
      const n = bodyNode(user, b, 'path');
      if (!n) return fail(res, 404, 'Fant ikke filen.');
      if ('color' in b) { if (n.type !== 'folder') return fail(res, 400, 'Bare mapper kan ha farge.'); n.color = b.color ?? null; }
      if (Array.isArray(b.labels)) n.labels = ['rod', 'gronn', 'bla', 'gra', 'gul'].filter((k) => b.labels.includes(k));
      if (typeof b.starred === 'boolean') n.starred = b.starred;
      return send(res, 200, entryJson(n, user));
    }
    if (p === '/api/pins' && M === 'GET') return send(res, 200, { entries: user.pins.map((id) => files.get(id)).filter((n) => n && !n.trashed_at).map((n) => entryJson(n, user)) });
    if (p === '/api/pins' && M === 'POST') { const b = await json(req); if (!user.pins.includes(b.id)) user.pins.unshift(b.id); return send(res, 200, { entries: user.pins.map((id) => files.get(id)).filter(Boolean).map((n) => entryJson(n, user)) }); }
    if ((m = /^\/api\/pins\/([^/]+)$/.exec(p)) && M === 'DELETE') { user.pins = user.pins.filter((x) => x !== m[1]); return send(res, 200, { entries: user.pins.map((id) => files.get(id)).filter(Boolean).map((n) => entryJson(n, user)) }); }
    if (p === '/api/labels') {
      const all = mineAlive();
      return send(res, 200, { labels: [['rod', 'Rød', '#e0705a'], ['gronn', 'Grønn', '#5fb3a1'], ['bla', 'Blå', '#7a8cff'], ['gra', 'Grå', '#8b8b86'], ['gul', 'Gul', '#f0c46a']].map(([key, name, color]) => ({ key, name, color, count: all.filter((n) => n.labels?.includes(key)).length })) });
    }
    if (p === '/api/activity') return send(res, 200, { items: [], next_before: null });
    if (p === '/api/home') {
      const all = mineAlive();
      const by = {};
      for (const n of all) if (n.type === 'file') { const k = kindOfNode(n); by[k] ??= { count: 0, bytes: 0 }; by[k].count += 1; by[k].bytes += n.size; }
      const used = all.filter((n) => n.type === 'file').reduce((t, n) => t + n.size, 0);
      const folders = all.filter((n) => n.type === 'folder').sort((a, b) => b.updated_at - a.updated_at).slice(0, 8)
        .map((n) => ({ ...entryJson(n, user), last_activity: n.updated_at, item_count: children(user.id, n.path).length }));
      const recent = all.filter((n) => n.type === 'file').sort((a, b) => b.updated_at - a.updated_at).slice(0, 24).map((n) => ({ ...entryJson(n, user), reason: 'uploaded', reason_at: n.updated_at }));
      return send(res, 200, { folders, files: recent, pins: user.pins.map((id) => files.get(id)).filter((n) => n && !n.trashed_at).map((n) => entryJson(n, user)), storage: { used_bytes: used, quota_bytes: user.quota_bytes, free_bytes: user.quota_bytes ? Math.max(0, user.quota_bytes - used) : 100e9, by_type: by } });
    }
    const projectJson = (pr) => {
      const list = pr.ids.map((id) => files.get(id)).filter((n) => n && !n.trashed_at);
      return { id: pr.id, name: pr.name, description: pr.description ?? '', color: pr.color ?? null, created_at: pr.created_at, updated_at: pr.updated_at, file_count: list.length, size: list.reduce((t, n) => t + (n.size || 0), 0), preview: list.slice(0, 4).map((n) => entryJson(n, user)) };
    };
    globalThis.projects ??= [];
    const projects = globalThis.projects;
    if (p === '/api/projects' && M === 'GET') return send(res, 200, { projects: projects.filter((x) => x.owner_id === user.id).sort((a, b) => b.updated_at - a.updated_at).map(projectJson) });
    if (p === '/api/projects' && M === 'POST') {
      const b = await json(req);
      if (!b.name) return fail(res, 400, 'Prosjektet må ha et navn.');
      const pr = { id: randomUUID(), owner_id: user.id, name: b.name, description: b.description ?? '', color: b.color ?? null, ids: b.ids ?? [], created_at: Date.now(), updated_at: Date.now() };
      projects.push(pr);
      return send(res, 201, projectJson(pr));
    }
    if ((m = /^\/api\/projects\/([^/]+)(\/files)?$/.exec(p))) {
      const pr = projects.find((x) => x.id === m[1] && x.owner_id === user.id);
      if (!pr) return fail(res, 404, 'Fant ikke prosjektet.');
      if (!m[2] && M === 'GET') return send(res, 200, { ...projectJson(pr), entries: pr.ids.map((id) => files.get(id)).filter((n) => n && !n.trashed_at).map((n) => entryJson(n, user)) });
      if (!m[2] && M === 'PATCH') { const b = await json(req); Object.assign(pr, Object.fromEntries(['name', 'description', 'color'].filter((k) => k in b).map((k) => [k, b[k]])), { updated_at: Date.now() }); return send(res, 200, projectJson(pr)); }
      if (!m[2] && M === 'DELETE') { projects.splice(projects.indexOf(pr), 1); return send(res, 200, { ok: true }); }
      if (m[2] && M === 'GET') return send(res, 200, { entries: pr.ids.map((id) => files.get(id)).filter(Boolean).map((n) => entryJson(n, user)) });
      const b = await json(req);
      const ids = b.ids ?? (q.get('ids') ?? '').split(',').filter(Boolean);
      if (M === 'POST') { pr.ids = [...new Set([...pr.ids, ...ids])]; pr.updated_at = Date.now(); return send(res, 200, { ...projectJson(pr), added: ids.length }); }
      if (M === 'DELETE') { pr.ids = pr.ids.filter((x) => !ids.includes(x)); pr.updated_at = Date.now(); return send(res, 200, { ...projectJson(pr), removed: ids.length }); }
    }
    if (p === '/api/files' && M === 'DELETE') {
      const list = q.get('ids') ? q.get('ids').split(',').map((id) => target(user, new URLSearchParams({ id }))) : [target(user, q)];
      if (list.some((n) => !n || n.path === '/')) return fail(res, 404, 'Fant ikke filen.');
      for (const n of list) trashNode(user, n);
      return send(res, 200, { ok: true, trashed: list.length });
    }
    if (p === '/api/files/info') {
      const n = target(user, q);
      if (!n) return fail(res, 404, 'Fant ikke filen.');
      return send(res, 200, { ...entryJson(n, user), versions: n.versions.length, shares: sharesFor(n).map(shareJson), pinned: (user.pins ?? []).includes(n.id), projects: (globalThis.projects ?? []).filter((x) => x.owner_id === user.id && x.ids.includes(n.id)).map((x) => ({ id: x.id, name: x.name, color: x.color })) });
    }
    if (p === '/api/files/download') {
      const n = target(user, q);
      if (!n || n.type !== 'file') return fail(res, 404, 'Fant ikke filen.');
      return sendFile(req, res, n, q.get('inline') === '1');
    }
    if (p === '/api/files/zip') return fail(res, 501, 'Zip finnes ikke i den falske serveren.');
    if (p === '/api/files/upload' && M === 'PUT') {
      const path = clean(q.get('path'));
      const body = await readBody(req);
      const have = findByPath(user.id, path);
      const ifMatch = req.headers['if-match']?.replace(/"/g, '');
      let dest = path;
      if (ifMatch && have && have.etag !== ifMatch) {
        if (q.get('conflict') === 'rename') dest = conflictName(path, 'mobil');
        else return fail(res, 412, 'Filen er endret et annet sted.');
      }
      const n = writeFile(user.id, dest, body, Number(q.get('mtime')) || Date.now(), { mime: req.headers['content-type'] });
      return send(res, 201, entryJson(n, user));
    }
    if (p === '/api/uploads' && M === 'POST') {
      const b = await json(req);
      if (!b.path || !(Number(b.size) >= 0)) return fail(res, 400, 'Mangler path eller size.');
      const id = randomUUID();
      uploads.set(id, { ownerId: user.id, path: clean(b.path), size: Number(b.size), mtime: Number(b.mtime) || Date.now(), parts: [], offset: 0 });
      return send(res, 201, { id, chunk_size: CHUNK });
    }
    if ((m = /^\/api\/uploads\/([^/]+)$/.exec(p))) {
      const up = uploads.get(m[1]);
      if (!up || up.ownerId !== user.id) return fail(res, 404, 'Fant ikke opplastingen.');
      if (M === 'GET') return send(res, 200, { offset: up.offset, size: up.size });
      if (M === 'PUT') {
        const offset = Number(q.get('offset'));
        if (offset !== up.offset) return fail(res, 409, `Feil offset. Serveren har ${up.offset}.`);
        const body = await readBody(req);
        up.parts.push(body);
        up.offset += body.length;
        return send(res, 200, { offset: up.offset });
      }
    }
    if ((m = /^\/api\/uploads\/([^/]+)\/finish$/.exec(p)) && M === 'POST') {
      const up = uploads.get(m[1]);
      if (!up || up.ownerId !== user.id) return fail(res, 404, 'Fant ikke opplastingen.');
      const b = await json(req);
      const data = Buffer.concat(up.parts);
      if (data.length !== up.size) return fail(res, 400, `Fikk ${data.length} av ${up.size} byte.`);
      if (b.sha256 && createHash('sha256').update(data).digest('hex') !== b.sha256) return fail(res, 400, 'Sjekksummen stemmer ikke.');
      uploads.delete(m[1]);
      return send(res, 201, entryJson(writeFile(user.id, up.path, data, up.mtime), user));
    }
    if (p === '/api/files/folder' && M === 'POST') {
      const b = await json(req);
      if (findByPath(user.id, b.path)) return fail(res, 409, 'Det finnes allerede noe med det navnet.');
      return send(res, 201, entryJson(ensureFolder(user.id, b.path), user));
    }
    if (p === '/api/files/move' && M === 'POST') {
      const b = await json(req);
      const n = bodyNode(user, b);
      if (!n || n.path === '/') return fail(res, 404, 'Fant ikke filen.');
      return send(res, 200, entryJson(moveNode(user, n, bodyDest(user, b, n), b.overwrite === true), user));
    }
    if (p === '/api/files/rename' && M === 'POST') {
      const b = await json(req);
      const n = bodyNode(user, b, 'path');
      if (!n || n.path === '/') return fail(res, 404, 'Fant ikke filen.');
      if (!b.name || String(b.name).includes('/')) return fail(res, 400, 'Ugyldig navn.');
      return send(res, 200, entryJson(moveNode(user, n, `${parentOf(n.path)}/${b.name}`), user));
    }
    if (p === '/api/files/copy' && M === 'POST') {
      const b = await json(req);
      const n = bodyNode(user, b);
      if (!n) return fail(res, 404, 'Fant ikke filen.');
      return send(res, 201, entryJson(copyNode(user, n, bodyDest(user, b, n), b.overwrite === true), user));
    }
    if (p === '/api/files/star' && M === 'POST') {
      const b = await json(req);
      const n = bodyNode(user, b, 'path');
      if (!n) return fail(res, 404, 'Fant ikke filen.');
      n.starred = Boolean(b.starred);
      return send(res, 200, entryJson(n, user));
    }
    if (p === '/api/thumb') {
      const n = target(user, q);
      if (!n || !n.has_thumb) return fail(res, 404, 'Ingen miniatyr.');
      if (n.mime === 'image/svg+xml') return send(res, 200, n.data, { 'Content-Type': 'image/svg+xml', ETag: `"${n.etag}"` });
      if (n.mime === 'application/pdf') {
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="595" height="842"><rect width="595" height="842" fill="#fafaf7"/><rect x="60" y="70" width="300" height="22" fill="#222"/>${Array.from({ length: 16 }, (_, i) => `<rect x="60" y="${130 + i * 34}" width="${420 - (i % 3) * 60}" height="10" fill="#bbb"/>`).join('')}</svg>`;
        return send(res, 200, Buffer.from(svg), { 'Content-Type': 'image/svg+xml' });
      }
      return send(res, 200, n.data, { 'Content-Type': n.mime });
    }
    if (p === '/api/search') {
      const s = (q.get('q') ?? '').toLowerCase().trim();
      const type = q.get('type');
      const list = [...files.values()].filter((n) => n.owner_id === user.id && !n.trashed_at && n.path !== '/' && n.name.toLowerCase().includes(s) && (!type || (type === 'folder' ? n.type === 'folder' : n.mime.startsWith(type))));
      return send(res, 200, { entries: list.slice(0, 200).map((n) => entryJson(n, user)) });
    }
    if (p === '/api/recent') {
      const list = [...files.values()].filter((n) => n.owner_id === user.id && !n.trashed_at && n.type === 'file').sort((a, b) => b.updated_at - a.updated_at).slice(0, 50);
      return send(res, 200, { entries: list.map((n) => entryJson(n, user)) });
    }
    if (p === '/api/starred') return send(res, 200, { entries: [...files.values()].filter((n) => n.owner_id === user.id && !n.trashed_at && n.starred).map((n) => entryJson(n, user)) });
    if (p === '/api/shared-with-me') {
      const list = shares.filter((s) => s.kind === 'user' && s.user_id === user.id).map((s) => [s, files.get(s.file_id)]).filter(([, n]) => n && !n.trashed_at);
      return send(res, 200, { entries: list.map(([s, n]) => ({ ...entryJson(n, user), role: s.role, shared_at: s.created_at })) });
    }
    if (p === '/api/files/versions') {
      const n = target(user, q);
      if (!n) return fail(res, 404, 'Fant ikke filen.');
      return send(res, 200, { versions: n.versions.map((v) => ({ id: v.id, size: v.size, mtime: v.mtime, created_at: v.created_at })) });
    }
    if ((m = /^\/api\/files\/versions\/([^/]+)\/(restore|download)$/.exec(p))) {
      const n = [...files.values()].find((x) => x.owner_id === user.id && x.versions.some((v) => v.id === m[1]));
      const v = n?.versions.find((x) => x.id === m[1]);
      if (!v) return fail(res, 404, 'Fant ikke versjonen.');
      if (m[2] === 'download') return sendFile(req, res, n, false, v.data);
      writeFile(user.id, n.path, Buffer.from(v.data), Date.now());
      return send(res, 200, entryJson(n, user));
    }
    if (p === '/api/trash' && M === 'GET') {
      const list = [...files.values()].filter((n) => n.owner_id === user.id && n.trashed_at && !(parentOf(n.path) && findByPath(user.id, parentOf(n.path), { trashed: true })));
      return send(res, 200, { entries: list.sort((a, b) => b.trashed_at - a.trashed_at).map((n) => entryJson(n, user)) });
    }
    if (p === '/api/trash/restore' && M === 'POST') {
      const b = await json(req);
      for (const id of b.ids ?? []) {
        const n = files.get(id);
        if (!n || n.owner_id !== user.id || !n.trashed_at) continue;
        let dest = n.path;
        if (findByPath(user.id, dest)) dest = conflictName(dest, 'papirkurven');
        const from = n.path;
        for (const d of descendants(user.id, from)) { d.trashed_at = null; d.path = dest + d.path.slice(from.length); }
        n.trashed_at = null;
        n.path = dest;
        n.name = baseOf(dest);
        const par = parentOf(dest);
        if (par && par !== '/') ensureFolder(user.id, par);
        logChange(n, 'upsert');
        for (const d of descendants(user.id, dest)) logChange(d, 'upsert');
      }
      return send(res, 200, { ok: true });
    }
    if (p === '/api/trash' && M === 'DELETE') {
      const b = await json(req);
      const all = [...files.values()].filter((n) => n.owner_id === user.id && n.trashed_at);
      const ids = new Set(b.ids?.length ? b.ids : all.map((n) => n.id));
      for (const n of all) if (ids.has(n.id)) { for (const d of descendants(user.id, n.path)) if (d.trashed_at) files.delete(d.id); files.delete(n.id); }
      return send(res, 200, { ok: true });
    }
    if (p === '/api/usage') {
      const mine = [...files.values()].filter((n) => n.owner_id === user.id && n.type === 'file');
      const by = {};
      for (const n of mine) { const k = n.mime.split('/')[0]; by[k] = (by[k] ?? 0) + n.size; }
      return send(res, 200, { used_bytes: mine.reduce((s, n) => s + n.size, 0), quota_bytes: user.quota_bytes, by_type: by });
    }
    if (p === '/api/changes') {
      let cursor = Math.max(0, Number(q.get('cursor') ?? 0) || 0);
      const limit = Math.min(5000, Number(q.get('limit') ?? 1000));
      // Ukjent cursor (nyere enn serverens): hele treet med reset: true.
      const reset = cursor > seq;
      if (reset) cursor = 0;
      if (cursor === 0) {
        // Hele treet som upsert.
        const all = [...files.values()].filter((n) => n.owner_id === user.id && !n.trashed_at && n.path !== '/').sort((a, b) => a.path.localeCompare(b.path));
        return send(res, 200, { cursor: seq, more: false, reset, changes: all.map((n) => ({ seq, op: 'upsert', path: n.path, from_path: null, entry: entryJson(n, user) })) });
      }
      const list = changes.filter((c) => c.user_id === user.id && c.seq > cursor).slice(0, limit);
      const out = list.map((c) => { const n = files.get(c.file_id); return { seq: c.seq, op: c.op, path: c.path, from_path: c.from_path, entry: n && !n.trashed_at ? entryJson(n, user) : null }; });
      const last = list.length ? list[list.length - 1].seq : Math.max(cursor, seq);
      return send(res, 200, { cursor: last, more: changes.some((c) => c.user_id === user.id && c.seq > last), changes: out });
    }
    if (p === '/api/changes/wait') {
      const cursor = Number(q.get('cursor') ?? 0);
      const start = Date.now();
      const max = Math.min(20_000, q.get('timeout') ? Number(q.get('timeout')) * 1000 : 20_000);
      if (cursor !== seq) return send(res, 200, { changed: cursor >= 0, cursor: seq });
      while (Date.now() - start < max && !changes.some((c) => c.user_id === user.id && c.seq > cursor)) await new Promise((r) => setTimeout(r, 500));
      return send(res, 200, { changed: changes.some((c) => c.user_id === user.id && c.seq > cursor), cursor: seq });
    }
    if (p === '/api/shares' && M === 'POST') {
      const b = await json(req);
      const n = findByPath(user.id, b.path);
      if (!n) return fail(res, 404, 'Fant ikke filen.');
      let s;
      if (b.kind === 'user') {
        const to = users.find((u) => u.id === b.user_id || (b.email && u.email === b.email));
        if (!to) return fail(res, 404, 'Fant ikke brukeren.');
        s = { id: randomUUID(), file_id: n.id, owner_id: user.id, kind: 'user', token: null, user_id: to.id, role: b.role === 'editor' ? 'editor' : 'viewer', password_hash: null, expires_at: null, allow_upload: 0, created_at: Date.now() };
      } else {
        s = { id: randomUUID(), file_id: n.id, owner_id: user.id, kind: 'link', token: randomBytes(9).toString('base64url'), user_id: null, role: b.role === 'editor' ? 'editor' : 'viewer', password_hash: b.password ? hashPw(b.password) : null, expires_at: b.expires_at ?? null, allow_upload: b.allow_upload ? 1 : 0, created_at: Date.now() };
      }
      shares.push(s);
      return send(res, 201, shareJson(s));
    }
    if (p === '/api/shares' && M === 'GET' && !q.get('path') && !q.get('id')) {
      return send(res, 200, { shares: shares.filter((s) => s.owner_id === user.id).map((s) => { const n = files.get(s.file_id); const o = users.find((u) => u.id === s.user_id); return n && !n.trashed_at ? { ...shareJson(s), path: n.path, name: n.name, type: n.type, user: o ? { id: o.id, name: o.name, username: o.username } : null } : null; }).filter(Boolean) });
    }
    if (p === '/api/shares' && M === 'GET') {
      const n = findByPath(user.id, q.get('path') ?? '/');
      return send(res, 200, { shares: n ? sharesFor(n).map(shareJson) : [] });
    }
    if ((m = /^\/api\/shares\/([^/]+)$/.exec(p)) && M === 'DELETE') {
      const i = shares.findIndex((s) => s.id === m[1] && s.owner_id === user.id);
      if (i >= 0) shares.splice(i, 1);
      return send(res, 200, { ok: true });
    }
    if (p === '/api/users/search') {
      const s = (q.get('q') ?? '').toLowerCase();
      return send(res, 200, { users: users.filter((u) => u.id !== user.id && (u.name.toLowerCase().includes(s) || u.email.toLowerCase().includes(s) || u.username.includes(s))).map(userJson) });
    }
    if (p === '/api/admin/users') {
      if (user.role !== 'admin') return fail(res, 403, 'Bare for administratorer.');
      return send(res, 200, { users: users.map(userJson) });
    }
    return fail(res, 404, `Ukjent rute: ${M} ${p}`);
  } catch (e) {
    return fail(res, e.status ?? 500, e.message ?? 'Noe gikk galt.');
  }
}

function serveWeb(req, res, p) {
  if (!existsSync(WEB_DIR)) return send(res, 404, 'Web-appen er ikke bygget. Kjør: npx expo export -p web --output-dir dist');
  let f = normalize(join(WEB_DIR, decodeURIComponent(p)));
  if (!f.startsWith(WEB_DIR)) return send(res, 403, 'Nei.');
  if (!existsSync(f) || statSync(f).isDirectory()) f = join(WEB_DIR, 'index.html');
  res.writeHead(200, { 'Content-Type': MIME[extname(f)] ?? 'application/octet-stream' });
  createReadStream(f).pipe(res);
}

const server = http.createServer((req, res) => { handle(req, res).catch((e) => fail(res, 500, e.message)); });
server.listen(PORT, () => {
  console.log(`Falsk Skjold Drive-server på http://localhost:${PORT}${EMPTY ? ' (tom, ber om oppsett)' : ''}`);
  if (!EMPTY) console.log('Logg inn med ola / skjold123 eller kari@eksempel.no / skjold123.');
});

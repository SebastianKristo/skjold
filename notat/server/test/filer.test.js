// Tester for filer og vedlegg (filer.js): tilgang, signerte adresser og trygg levering.
// Bruker en database i minnet og falske forespørsler. Kjør med: cd server && npm test
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Readable, Writable } from 'node:stream';
import { createFiler, fileKey, fileSig, verifySigned, keyExp, disposition, safeName, isInline, fileIds, WINDOW } from '../filer.js';
import { fileSig as klientSig, signFileUrl } from '../../src/filsignatur.mjs';

const FILES = fs.mkdtempSync(path.join(os.tmpdir(), 'notat-filer-'));
const ID = { bilde: 'bildeAAAAAAAAAAAAAAAAAAA', html: 'htmlBBBBBBBBBBBBBBBBBBBB', svg: 'svgCCCCCCCCCCCCCCCCCCCCC', delt: 'deltDDDDDDDDDDDDDDDDDDDD',
  lastet: 'lastetEEEEEEEEEEEEEEEEEE', profil: 'profilFFFFFFFFFFFFFFFFFF', pdf: 'pdfGGGGGGGGGGGGGGGGGGGGG', borte: 'borteHHHHHHHHHHHHHHHHHHH' };
for (const [k, id] of Object.entries(ID)) if (k !== 'borte') fs.writeFileSync(path.join(FILES, id), k === 'html' ? '<script>alert(1)</script>' : 'INNHOLD-' + k);

const SECRET = Buffer.from('test-hemmelighet');
let state;
function setup() {
  const files = {
    [ID.bilde]: { user_id: 1, name: 'skisse.png', mime: 'image/png' }, [ID.html]: { user_id: 1, name: 'side.html', mime: 'text/html' },
    [ID.svg]: { user_id: 1, name: 'logo.svg', mime: 'image/svg+xml' }, [ID.delt]: { user_id: 1, name: 'delt.jpg', mime: 'image/jpeg' },
    [ID.lastet]: { user_id: 2, name: 'mitt.webp', mime: 'image/webp' }, [ID.profil]: { user_id: 1, name: 'meg.png', mime: 'image/png' },
    [ID.pdf]: { user_id: 1, name: 'rapport "endelig".pdf', mime: 'application/pdf' }, [ID.borte]: { user_id: 1, name: 'x.png', mime: 'image/png' }
  };
  // Bruker 1 eier alt. Bruker 2 har fått «Delt side» delt med seg. Bruker 3 har ingenting.
  const spaces = {
    1: { pages: {
      a: { title: 'Privat', cover: `url("/api/files/${ID.bilde}")`, blocks: [{ type: 'image', url: `/api/files/${ID.html}` }, { type: 'image', url: `/api/files/${ID.svg}` }, { type: 'image', url: `/api/files/${ID.pdf}` }] },
      delt: { title: 'Delt side', icon: `u:/api/files/${ID.delt}`, blocks: [] },
      papirkurv: { title: 'Slettet delt', trashed: true, blocks: [{ type: 'image', url: `/api/files/${ID.bilde}` }] }
    } },
    2: { pages: {} }, 3: { pages: {} }
  };
  const shares = [{ owner_id: 1, page_id: 'delt', member_id: 2 }, { owner_id: 1, page_id: 'papirkurv', member_id: 2 }];
  const users = { 1: { picture: `/api/files/${ID.profil}` } };
  const sessions = { 'tok-1': 1, 'tok-2': 2, 'tok-3': 3 };
  const db = { async query(sql, p = []) {
    sql = sql.replace(/\s+/g, ' ').trim();
    if (sql === 'SELECT user_id FROM files WHERE id=$1') return { rows: files[p[0]] ? [{ user_id: files[p[0]].user_id }] : [] };
    if (sql === 'SELECT name, mime FROM files WHERE id=$1') return { rows: files[p[0]] ? [files[p[0]]] : [] };
    if (sql === 'SELECT owner_id, page_id FROM shares WHERE member_id=$1') return { rows: shares.filter(s => s.member_id === p[0]) };
    if (sql.startsWith('SELECT 1 FROM users WHERE picture=$1')) return { rows: Object.values(users).filter(u => u.picture === p[0]).map(() => ({ '?column?': 1 })) };
    throw new Error('Uventet SQL: ' + sql);
  } };
  const send = (res, code, b) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(b)); };
  const auth = async req => sessions[(req.headers.authorization || '').replace(/^Bearer /, '')] ?? null;
  const filer = createFiler({ db, send, auth, workspace: async uid => spaces[uid] || { pages: {} }, FILES, secret: SECRET });
  state = { filer, spaces, shares };
}

// Falsk forespørsel og svar (som i publisering.test.js), og rutingen fra index.js: faste ruter først, så parameterruter.
async function call(url, { token, uid = null } = {}) {
  const req = Readable.from([]);
  Object.assign(req, { method: 'GET', url, headers: { host: 'notat.lokal', ...(token ? { authorization: 'Bearer ' + token } : {}) } });
  const res = new Writable({ write(c, e, cb) { this.chunks.push(c); cb(); } });
  Object.assign(res, { code: 0, headers: {}, chunks: [], headersSent: false, writeHead(c, h = {}) { this.code = c; Object.assign(this.headers, h); this.headersSent = true; } });
  const done = new Promise(ok => res.on('finish', ok));
  const end = res.end.bind(res); res.end = (b, ...a) => end(b ?? undefined, ...a);
  const p = url.split('?')[0], { filer } = state;
  if (filer.routes['GET ' + p]) await filer.routes['GET ' + p](req, res, uid);
  else { const r = filer.param.find(([, re]) => re.test(p)); await r[3](req, res, uid, p.match(r[1]).slice(1)); }
  await done;
  return { code: res.code, headers: res.headers, body: Buffer.concat(res.chunks.map(c => Buffer.from(c))).toString() };
}
const nøkkel = async uid => JSON.parse((await call('/api/files/key', { uid })).body);
const signert = async (uid, id) => '/api/files/' + id + '?' + signFileUrl('/api/files/' + id, await nøkkel(uid)).split('?')[1];

beforeEach(() => setup());

test('uten innlogging: 404, ikke 401 eller 403', async () => {
  for (const id of [ID.bilde, ID.html, ID.profil, 'finnesIkke123456789012345']) {
    const r = await call('/api/files/' + id);
    assert.equal(r.code, 404, id);
    assert.ok(!r.body.includes('INNHOLD'));
  }
  assert.equal((await call('/api/files/' + ID.bilde, { token: 'feil-token' })).code, 404);
});

test('feil bruker får 404, også med gyldig signatur for seg selv', async () => {
  assert.equal((await call('/api/files/' + ID.bilde, { token: 'tok-3' })).code, 404);
  assert.equal((await call(await signert(3, ID.bilde))).code, 404);
  // Bruker 2 har bare «Delt side», ikke den private siden eller sider i papirkurven
  assert.equal((await call('/api/files/' + ID.bilde, { token: 'tok-2' })).code, 404);
  assert.equal((await call(await signert(2, ID.html))).code, 404);
});

test('riktig bruker får filen: eier, opplaster, delt side og profilbilde', async () => {
  const r = await call('/api/files/' + ID.bilde, { token: 'tok-1' });
  assert.equal(r.code, 200);
  assert.equal(r.body, 'INNHOLD-bilde');
  assert.equal(r.headers['Content-Type'], 'image/png');
  assert.equal((await call(await signert(1, ID.bilde))).code, 200, 'signert adresse (img-tagger i appene)');
  assert.equal((await call('/api/files/' + ID.delt, { token: 'tok-2' })).code, 200, 'ikon i en side som er delt med deg');
  assert.equal((await call(await signert(2, ID.lastet))).code, 200, 'filen du lastet opp selv');
  assert.equal((await call(await signert(3, ID.profil))).code, 200, 'profilbilder ser alle innloggede');
  assert.equal((await call(await signert(1, ID.borte))).code, 404, 'filen mangler på disken');
});

test('deling som fjernes eller legges til virker med en gang', async () => {
  assert.equal((await call(await signert(3, ID.delt))).code, 404);
  state.shares.push({ owner_id: 1, page_id: 'delt', member_id: 3 });
  assert.equal((await call(await signert(3, ID.delt))).code, 200);
});

test('signert adresse: utløpt, forfalsket, annen fil eller annen bruker gir 404', async () => {
  const k = await nøkkel(1);
  assert.equal(k.u, 1);
  assert.ok(k.exp * 1000 > Date.now() + WINDOW * 1000 - 5000, 'gjelder minst seks timer');
  const god = await signert(1, ID.bilde), q = new URLSearchParams(god.split('?')[1]);
  assert.equal(verifySigned(SECRET, ID.bilde, q), 1);
  const med = (x) => '/api/files/' + ID.bilde + '?' + new URLSearchParams({ u: q.get('u'), exp: q.get('exp'), sig: q.get('sig'), ...x });
  assert.equal((await call(med({ sig: q.get('sig').replace(/^./, c => c === 'A' ? 'B' : 'A') }))).code, 404, 'forfalsket signatur');
  assert.equal((await call(med({ u: '2' }))).code, 404, 'annen bruker');
  assert.equal((await call(med({ exp: String(+q.get('exp') + 1) }))).code, 404, 'endret utløp');
  assert.equal((await call('/api/files/' + ID.html + '?' + q)).code, 404, 'signaturen gjelder bare én fil');
  // Utløpt: laget med riktig hemmelighet, men utløpet er passert
  const gammel = Math.floor(Date.now() / 1000) - 60, sig = fileSig(fileKey(SECRET, 1, gammel), ID.bilde);
  assert.equal((await call(`/api/files/${ID.bilde}?u=1&exp=${gammel}&sig=${sig}`)).code, 404, 'utløpt');
  // For langt frem i tid
  const lang = Math.floor(Date.now() / 1000) + 30 * 24 * 3600;
  assert.equal((await call(`/api/files/${ID.bilde}?u=1&exp=${lang}&sig=${fileSig(fileKey(SECRET, 1, lang), ID.bilde)}`)).code, 404, 'for lang levetid');
  // Annen serverhemmelighet
  assert.equal(verifySigned(Buffer.from('annen'), ID.bilde, q), null);
  assert.equal((await call(`/api/files/${ID.bilde}?u=1&exp=x&sig=${'a'.repeat(22)}`)).code, 404, 'ugyldig format');
});

test('appen og serveren lager samme signatur', () => {
  for (const [u, exp, id] of [[1, 1800000000, ID.bilde], [42, keyExp(), 'a-b_c'], [7, 123, 'æøå']]) {
    const key = fileKey(SECRET, u, exp);
    assert.equal(klientSig(key, id), fileSig(key, id));
  }
  assert.equal(signFileUrl('https://eksempel.no/x.png', { u: 1, exp: 1, key: 'k' }), null, 'bare /api/files-adresser signeres');
  assert.equal(signFileUrl('/api/files/abc', null), null);
});

test('trygg levering: nosniff, CSP og nedlasting for HTML og SVG', async () => {
  for (const id of [ID.html, ID.svg]) {
    const r = await call(await signert(1, id));
    assert.equal(r.code, 200);
    assert.equal(r.headers['Content-Type'], 'application/octet-stream');
    assert.match(r.headers['Content-Disposition'], /^attachment; filename="/);
    assert.equal(r.headers['X-Content-Type-Options'], 'nosniff');
    assert.equal(r.headers['Content-Security-Policy'], "default-src 'none'; sandbox");
  }
  const bilde = await call(await signert(1, ID.bilde));
  assert.match(bilde.headers['Content-Disposition'], /^inline; filename="skisse\.png"/);
  assert.equal(bilde.headers['X-Content-Type-Options'], 'nosniff');
  assert.equal(bilde.headers['Content-Security-Policy'], "default-src 'none'; sandbox");
  const pdf = await call(await signert(1, ID.pdf));
  assert.equal(pdf.headers['Content-Type'], 'application/pdf');
  assert.match(pdf.headers['Content-Disposition'], /^inline; filename="rapport _endelig_\.pdf"; filename\*=UTF-8''rapport%20_endelig_\.pdf$/);
});

test('typer og filnavn', () => {
  for (const m of ['image/png', 'image/jpeg', 'image/jpg', 'image/gif', 'image/webp', 'image/avif', 'application/pdf', 'audio/mpeg', 'video/mp4', 'IMAGE/PNG; charset=x'])
    assert.ok(isInline(m), m);
  for (const m of ['image/svg+xml', 'text/html', 'application/xhtml+xml', 'text/xml', 'application/javascript', 'text/plain', '', 'image/png, text/html'])
    assert.ok(!isInline(m), m);
  assert.equal(safeName('../../etc/passwd'), '_.._etc_passwd');
  assert.equal(safeName('a\r\nSet-Cookie: x'), 'a__Set-Cookie_ x');
  assert.equal(safeName(''), 'fil');
  assert.ok(!/[\r\n]/.test(disposition('x\r\ny.html', false)));
  assert.match(disposition('blåbær.png', true), /filename="bl_b_r\.png"; filename\*=UTF-8''bl%C3%A5b%C3%A6r\.png/);
  assert.deepEqual([...fileIds({ a: `url("/api/files/${ID.bilde}")`, b: 'u:/api/files/abc', c: '/api/files/abc' })].sort(), ['abc', ID.bilde]);
});

test('filnøkkelen gis bare til den som er logget inn (ruten er ikke offentlig)', () => {
  // index.js: faste ruter som ikke står i PUBLIC krever innlogging. Parameterruten for filene er offentlig og sjekker selv.
  assert.ok(state.filer.routes['GET /api/files/key']);
  assert.equal(state.filer.param[0][2], true);
});

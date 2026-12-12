// Tester for «Publiser som nettside» (publisering.js): tilgang, undersider, filer, databaser og at ingenting annet lekker.
// Bruker en database i minnet og falske forespørsler. Kjør med: cd server && npm test
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { createPublisering, cleanSlug, buildSite, siteFiles, dbHtml } from '../publisering.js';

const FILES = fs.mkdtempSync(path.join(os.tmpdir(), 'notat-pub-'));
fs.writeFileSync(path.join(FILES, 'bildeAAAAAAAAAAAAAAAA'), 'PNG');
fs.writeFileSync(path.join(FILES, 'hemmeligBBBBBBBBBBBBB'), 'HEMMELIG');
fs.writeFileSync(path.join(FILES, 'htmlCCCCCCCCCCCCCCCCC'), '<script>alert(1)</script>');

const ws = () => ({ pages: {
  rot: { title: 'Prosjektside', icon: '📘', t: Date.UTC(2026, 11, 1), cover: 'url("/api/files/bildeAAAAAAAAAAAAAAAA")', blocks: [
    { type: 'h', text: 'Mål' }, { type: 'p', text: 'Offentlig tekst. Se [[#under]] og [[#privat]].' }, { type: 'h2', text: 'Del 1' }, { type: 'h3', text: 'Del 2' },
    { type: 'image', url: '/api/files/bildeAAAAAAAAAAAAAAAA', text: 'Skisse' }, { type: 'image', url: '/api/files/htmlCCCCCCCCCCCCCCCCC' },
    { type: 'image', url: 'javascript:alert(1)' }, { type: 'pagelink', ref: 'under' }, { type: 'dbview', db: 'oppg', views: [{ id: 'v1', name: 'Alle', hidden: [] }], viewId: 'v1' }] },
  under: { title: 'Underside', parent: 'rot', blocks: [{ type: 'p', text: 'Undersidetekst' }, { type: 'pagelink', ref: 'barnebarn' }] },
  barnebarn: { title: 'Barnebarn', parent: 'under', blocks: [{ type: 'p', text: 'Dypt nede' }] },
  privat: { title: 'Privat dagbok', blocks: [{ type: 'p', text: 'HEMMELIG INNHOLD' }, { type: 'image', url: '/api/files/hemmeligBBBBBBBBBBBBB' }] },
  slettet: { title: 'Slettet underside', parent: 'rot', trashed: true, blocks: [{ type: 'p', text: 'SLETTET INNHOLD' }] },
  oppg: { title: 'Oppgaver', db: true, schema: { props: [{ id: 'status', name: 'Status', type: 'select' }, { id: 'eier', name: 'Eier', type: 'person' }], views: [{ id: 'v1', name: 'Alle' }] } },
  rad1: { title: 'Skrive rapport', rowOf: 'oppg', vals: { status: 'Pågår', eier: ['kari@eksempel.no'] }, blocks: [{ type: 'p', text: 'RADTEKST' }] },
  annenDb: { title: 'Budsjett', db: true, schema: { props: [], views: [] } },
  rad2: { title: 'Lønn', rowOf: 'annenDb' }
} });

let state;
function setup({ oidc = true } = {}) {
  const published = [], views = [], started = [];
  const users = { 1: { name: 'Kari Nordmann', email: 'kari@eksempel.no' }, 2: { name: 'Ola', email: 'ola@eksempel.no' } };
  const files = { bildeAAAAAAAAAAAAAAAA: { name: 'skisse.png', mime: 'image/png' }, hemmeligBBBBBBBBBBBBB: { name: 'h.png', mime: 'image/png' }, htmlCCCCCCCCCCCCCCCCC: { name: 'x.html', mime: 'text/html' } };
  const spaces = { 1: ws(), 2: { pages: { annen: { title: 'Annen', blocks: [] } } } };
  const clone = x => x == null ? x : JSON.parse(JSON.stringify(x));
  const db = {
    async query(sql, p = []) {
      sql = sql.replace(/\s+/g, ' ').trim();
      if (sql.startsWith('SELECT * FROM published WHERE slug=$1')) return { rows: published.filter(r => r.slug === p[0]).map(r => ({ ...r })) };
      if (sql.startsWith('SELECT * FROM published WHERE user_id=$1 AND page_id=$2')) return { rows: published.filter(r => r.user_id === p[0] && r.page_id === p[1]) };
      if (sql.startsWith('UPDATE published SET token=$1')) { published.filter(r => r.slug === p[1] && !r.token).forEach(r => { r.token = p[0]; }); return { rows: [] }; }
      if (sql.startsWith('SELECT user_id, page_id FROM published WHERE slug=$1')) return { rows: published.filter(r => r.slug === p[0]) };
      if (sql.startsWith('DELETE FROM published WHERE user_id=$1 AND page_id=$2')) { for (let i = published.length - 1; i >= 0; i--) if (published[i].user_id === p[0] && published[i].page_id === p[1]) published.splice(i, 1); return { rows: [] }; }
      if (sql.startsWith('DELETE FROM published WHERE user_id=$1 AND slug=$2')) { for (let i = published.length - 1; i >= 0; i--) if (published[i].user_id === p[0] && published[i].slug === p[1]) published.splice(i, 1); return { rows: [] }; }
      if (sql.startsWith('INSERT INTO published')) {
        const [slug, user_id, page_id, pw_hash, indexable, expires, access, subpages, show_author, show_updated, mode, snapshot, snapshot_at, token, created_at] = p;
        published.push({ slug, user_id, page_id, pw_hash, indexable, expires, access, subpages, show_author, show_updated, mode, snapshot: clone(snapshot), snapshot_at, token, created_at: created_at || new Date() }); return { rows: [] };
      }
      if (sql.startsWith('SELECT slug, subpages FROM published')) return { rows: published.filter(r => r.user_id === p[0] && r.page_id === p[1]) };
      if (sql.startsWith('UPDATE published SET snapshot=$1')) { published.filter(r => r.user_id === p[1] && r.page_id === p[2] && r.mode === 'manual').forEach(r => { r.snapshot = clone(p[0]); r.snapshot_at = new Date(); }); return { rows: [] }; }
      if (sql.startsWith('SELECT p.*')) return { rows: published.filter(r => r.user_id === p[0]).map(r => ({ ...r, views: 0 })) };
      if (sql.startsWith('SELECT name, email FROM users WHERE id=$1')) return { rows: users[p[0]] ? [users[p[0]]] : [] };
      if (sql.startsWith('SELECT name, mime FROM files WHERE id=$1')) return { rows: files[p[0]] ? [files[p[0]]] : [] };
      if (sql.startsWith('INSERT INTO page_views')) { views.push(p[0]); return { rows: [] }; }
      throw new Error('Uventet SQL: ' + sql);
    }
  };
  let body = {};
  const send = (res, code, b) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(b)); };
  const skjold = { oidc: () => oidc ? { issuer: 'https://hjem.eksempel.no' } : null };
  const pub = createPublisering({ db, send, readJson: async () => body, hash: s => 'h:' + s, verify: (pw, h) => h === 'h:' + pw, publicBase: () => 'https://notat.eksempel.no',
    workspace: async uid => spaces[uid] || { pages: {} }, FILES, skjold, startSkjoldLogin: (s, d) => started.push([s, d]) });
  state = { pub, published, views, started, spaces, setBody: b => { body = b; } };
  return state;
}

// Falsk forespørsel og svar. Svaret samles til tekst (også når en fil strømmes).
async function call(method, url, { cookie, form, uid = null } = {}) {
  const req = Readable.from(form ? [Buffer.from(new URLSearchParams(form).toString())] : []);
  Object.assign(req, { method, url, headers: { host: 'notat.lokal', ...(cookie ? { cookie } : {}) } });
  const res = new (await import('node:stream')).Writable({ write(c, e, cb) { this.chunks.push(c); cb(); } });
  Object.assign(res, { code: 0, headers: {}, chunks: [], headersSent: false,
    writeHead(c, h = {}) { this.code = c; Object.assign(this.headers, h); this.headersSent = true; }, setHeader(k, v) { this.headers[k] = v; } });
  const done = new Promise(ok => res.on('finish', ok));
  const end = res.end.bind(res); res.end = (b, ...a) => end(b ?? undefined, ...a);
  const path = url.split('?')[0];
  const { pub } = state;
  const key = `${method} ${path}`;
  if (pub.routes[key]) await pub.routes[key](req, res, uid);
  else {
    const r = pub.param.find(([m, re]) => re.test(path) && (m instanceof RegExp ? m.test(method) : m === method));
    if (!r) throw new Error('Ingen rute for ' + key);
    await r[3](req, res, uid, path.match(r[1]).slice(1));
  }
  await done;
  return { code: res.code, headers: res.headers, body: Buffer.concat(res.chunks.map(c => Buffer.from(c))).toString() };
}
const publish = async (b, uid = 1) => { state.setBody(b); return call('POST', '/api/publish', { uid }); };
const cookieOf = r => String(r.headers['Set-Cookie']).split(';')[0];

beforeEach(() => setup());

test('adressen blir trygg: bare små bokstaver, tall, æøå og bindestrek', () => {
  assert.equal(cleanSlug('Min Side!'), 'min-side');
  assert.equal(cleanSlug('../../etc/passwd'), 'etc-passwd');
  assert.equal(cleanSlug('<script>alert(1)</script>'), 'script-alert-1-script');
  assert.equal(cleanSlug('Blåbær Øl'), 'blåbær-øl');
  assert.ok(cleanSlug('x'.repeat(200)).length <= 60);
  assert.match(cleanSlug('!!!'), /^[a-z0-9]+$/);
});

test('nettstedet har bare siden, valgte undersider og databasene som vises', () => {
  const alene = buildSite(ws().pages, 'rot');
  assert.deepEqual(alene.linkable, ['rot']);
  assert.ok(alene.pages.oppg && alene.pages.rad1, 'databasen som vises og radene følger med');
  assert.ok(!alene.pages.under && !alene.pages.privat && !alene.pages.annenDb && !alene.pages.rad2);
  assert.equal(alene.titles.under, 'Underside', 'navnet på en lenket side vises som tekst');
  assert.ok(!('annenDb' in alene.titles) && !('slettet' in alene.titles));
  const alle = buildSite(ws().pages, 'rot', { subpages: true });
  assert.deepEqual(alle.linkable.sort(), ['barnebarn', 'rot', 'under']);
  assert.ok(!alle.pages.slettet && !alle.pages.privat);
  assert.deepEqual([...siteFiles(alle)].sort(), ['bildeAAAAAAAAAAAAAAAA', 'htmlCCCCCCCCCCCCCCCCC']);
  assert.equal(buildSite(ws().pages, 'rad1'), null, 'en databaserad publiseres ikke alene');
  assert.equal(buildSite(ws().pages, 'slettet'), null);
});

test('offentlig side: server-rendret, noindex som standard, ingen interne data', async () => {
  const r = await publish({ pageId: 'rot', slug: 'Prosjekt', showAuthor: true });
  assert.equal(r.code, 200);
  assert.equal(JSON.parse(r.body).url, 'https://notat.eksempel.no/p/prosjekt');
  const s = await call('GET', '/p/prosjekt');
  assert.equal(s.code, 200);
  assert.match(s.body, /<h1>Prosjektside<\/h1>/);
  assert.match(s.body, /Offentlig tekst/);
  assert.match(s.body, /name="robots" content="noindex"/);
  assert.equal(s.headers['X-Robots-Tag'], 'noindex');
  assert.match(s.headers['Content-Security-Policy'], /script-src 'nonce-/);
  assert.match(s.body, /Kari Nordmann/);
  assert.match(s.body, /Sist endret 1\. desember 2026/);
  // Ingenting fra andre sider, ingen e-post, ingen fil-ID-er eller API-adresser
  for (const x of ['HEMMELIG', 'Privat dagbok'.replace('Privat dagbok', 'HEMMELIG INNHOLD'), 'RADTEKST', 'kari@eksempel.no', 'Budsjett', 'Lønn', 'SLETTET', '/api/files', 'javascript:', 'Undersidetekst'])
    assert.ok(!s.body.includes(x), 'lekker: ' + x);
  assert.match(s.body, /Se Underside og Privat dagbok\./, 'lenker til sider som ikke er publisert blir tekst');
  assert.ok(!/href="\/p\/prosjekt\/under"/.test(s.body));
  assert.equal(state.views.length, 1);
});

test('innholdsfortegnelse, database skrivebeskyttet og bilder via publiseringstoken', async () => {
  await publish({ pageId: 'rot', slug: 'prosjekt' });
  const s = await call('GET', '/p/prosjekt');
  assert.match(s.body, /class="toc"/);
  assert.match(s.body, /href="#h-1">Mål</);
  assert.match(s.body, /<table><tr><th>Navn<\/th><th>Status<\/th><\/tr>/, 'personer vises ikke');
  assert.match(s.body, /Skrive rapport/);
  assert.ok(!/<input|contenteditable/.test(s.body.replace(/<script[\s\S]*<\/script>/, '')));
  const token = state.published[0].token;
  assert.match(s.body, new RegExp(`src="/p/prosjekt/f/${token}/bildeAAAAAAAAAAAAAAAA"`));
  assert.match(s.body, new RegExp(`background-image:url\\(&#39;/p/prosjekt/f/${token}/bildeAAAAAAAAAAAAAAAA&#39;\\)`));
  const f = await call('GET', `/p/prosjekt/f/${token}/bildeAAAAAAAAAAAAAAAA`);
  assert.equal(f.code, 200); assert.equal(f.body, 'PNG'); assert.equal(f.headers['Content-Type'], 'image/png');
  // Feil token, fil som ikke står på siden, og HTML lastes ned i stedet for å vises
  assert.equal((await call('GET', `/p/prosjekt/f/${'x'.repeat(32)}/bildeAAAAAAAAAAAAAAAA`)).code, 404);
  assert.equal((await call('GET', `/p/prosjekt/f/${token}/hemmeligBBBBBBBBBBBBB`)).code, 404);
  const h = await call('GET', `/p/prosjekt/f/${token}/htmlCCCCCCCCCCCCCCCCC`);
  assert.equal(h.headers['Content-Type'], 'application/octet-stream');
  assert.match(h.headers['Content-Disposition'], /^attachment/);
});

test('undersider: bare når det er valgt, og aldri søsken, rader eller private sider', async () => {
  await publish({ pageId: 'rot', slug: 'prosjekt' });
  assert.equal((await call('GET', '/p/prosjekt/under')).code, 404);
  await publish({ pageId: 'rot', slug: 'prosjekt', subpages: true });
  const u = await call('GET', '/p/prosjekt/under');
  assert.equal(u.code, 200);
  assert.match(u.body, /Undersidetekst/);
  assert.match(u.body, /<a href="\/p\/prosjekt">Prosjektside<\/a>/, 'stien tilbake til roten');
  assert.match(u.body, /href="\/p\/prosjekt\/barnebarn"/);
  assert.equal((await call('GET', '/p/prosjekt/barnebarn')).code, 200);
  for (const id of ['privat', 'slettet', 'rad1', 'oppg', 'annenDb', 'finnesikke', 'annen'])
    assert.equal((await call('GET', '/p/prosjekt/' + id)).code, 404, id);
  const r = await call('GET', '/p/prosjekt');
  assert.match(r.body, /<a href="\/p\/prosjekt\/under">Underside<\/a>/);
});

test('passord: ingen innhold uten riktig passord, og informasjonskapselen gjelder bare denne siden', async () => {
  assert.equal((await publish({ pageId: 'rot', slug: 'hemmelig', access: 'password' })).code, 400, 'passord kreves');
  await publish({ pageId: 'rot', slug: 'hemmelig', access: 'password', password: 'sesam', subpages: true });
  const g = await call('GET', '/p/hemmelig');
  assert.match(g.body, /passordbeskyttet/);
  assert.ok(!g.body.includes('Offentlig tekst') && !g.body.includes('Prosjektside'));
  assert.equal((await call('GET', '/p/hemmelig/under')).body.includes('Undersidetekst'), false);
  const token = state.published[0].token;
  assert.equal((await call('GET', `/p/hemmelig/f/${token}/bildeAAAAAAAAAAAAAAAA`)).code, 404, 'filer krever også passord');
  const feil = await call('POST', '/p/hemmelig', { form: { pw: 'feil' } });
  assert.equal(feil.code, 401); assert.match(feil.body, /Feil passord/);
  const ok = await call('POST', '/p/hemmelig', { form: { pw: 'sesam' } });
  assert.equal(ok.code, 303);
  assert.match(String(ok.headers['Set-Cookie']), /HttpOnly; SameSite=Lax/);
  assert.match(String(ok.headers['Set-Cookie']), /Secure/);
  const cookie = cookieOf(ok);
  assert.match((await call('GET', '/p/hemmelig', { cookie })).body, /Offentlig tekst/);
  assert.match((await call('GET', '/p/hemmelig/under', { cookie })).body, /Undersidetekst/);
  assert.equal((await call('GET', `/p/hemmelig/f/${token}/bildeAAAAAAAAAAAAAAAA`, { cookie })).code, 200);
  assert.ok(!(await call('GET', '/p/hemmelig', { cookie: cookie.replace(/=.*/, '=forfalsket') })).body.includes('Offentlig tekst'));
  // Samme informasjonskapsel gjelder ikke en annen passordside
  state.spaces[1].pages.andre = { title: 'Andre', blocks: [{ type: 'p', text: 'ANDRE' }] };
  await publish({ pageId: 'andre', slug: 'andre', access: 'password', password: 'sesam' });
  const andreNavn = 'skjold_pp_' + crypto.createHash('sha256').update('andre').digest('hex').slice(0, 12);
  assert.ok(!(await call('GET', '/p/andre', { cookie: cookie.replace(/^[^=]+/, andreNavn) })).body.includes('ANDRE'));
  // Nytt passord gjør gamle informasjonskapsler ugyldige; tomt felt beholder passordet
  await publish({ pageId: 'rot', slug: 'hemmelig', access: 'password' });
  assert.match((await call('GET', '/p/hemmelig', { cookie })).body, /Offentlig tekst/);
  await publish({ pageId: 'rot', slug: 'hemmelig', access: 'password', password: 'nytt' });
  assert.ok(!(await call('GET', '/p/hemmelig', { cookie })).body.includes('Offentlig tekst'));
});

test('bare for Skjold-brukere: innlogging med Skjold, trygg retur og informasjonskapsel som ikke kan forfalskes', async () => {
  await publish({ pageId: 'rot', slug: 'intern', access: 'skjold', subpages: true });
  const g = await call('GET', '/p/intern/under');
  assert.match(g.body, /Bare for Skjold-brukere/);
  assert.ok(!g.body.includes('Undersidetekst'));
  assert.match(g.body, /href="\/p\/intern\/logg-inn\?til=%2Fp%2Fintern%2Funder"/);
  const l = await call('GET', '/p/intern/logg-inn?til=%2Fp%2Fintern%2Funder');
  assert.equal(l.code, 302);
  const [st, data] = state.started[0];
  assert.equal(l.headers.Location, '/api/auth/skjold/start?state=' + st);
  assert.deepEqual(data, { slug: 'intern', til: '/p/intern/under' });
  await call('GET', '/p/intern/logg-inn?til=https%3A%2F%2Fond.eksempel.no');
  assert.equal(state.started[1][1].til, '/p/intern', 'retur bare til siden selv');
  await call('GET', '/p/intern/logg-inn?til=%2Fp%2Fannen');
  assert.equal(state.started[2][1].til, '/p/intern');
  // Etter innlogging (collab.js kaller skjoldLoggedIn)
  const res = { headers: {}, writeHead(c, h) { this.code = c; Object.assign(this.headers, h); }, end() {} };
  await state.pub.skjoldLoggedIn({ headers: {} }, res, data);
  assert.equal(res.code, 302); assert.equal(res.headers.Location, '/p/intern/under');
  const cookie = cookieOf(res);
  assert.match((await call('GET', '/p/intern/under', { cookie })).body, /Undersidetekst/);
  const [name, val] = cookie.split('=');
  const [exp, mac] = val.split('.');
  assert.ok(!(await call('GET', '/p/intern', { cookie: `${name}=${+exp + 99999}.${mac}` })).body.includes('Offentlig tekst'), 'lengre gyldighet kan ikke forfalskes');
  assert.ok(!(await call('GET', '/p/intern', { cookie: `${name}=${Math.floor(Date.now() / 1000) - 10}.${mac}` })).body.includes('Offentlig tekst'));
  // Logg-inn finnes ikke for offentlige sider
  await publish({ pageId: 'under', slug: 'apen' });
  assert.equal((await call('GET', '/p/apen/logg-inn')).code, 404);
});

test('Skjold-tilgang krever at «Logg inn med Skjold» er slått på', async () => {
  setup({ oidc: false });
  const r = await publish({ pageId: 'rot', slug: 'intern', access: 'skjold' });
  assert.equal(r.code, 400);
  assert.match(JSON.parse(r.body).error, /Skjold/);
});

test('utløpt lenke, stoppet publisering og andres adresser', async () => {
  await publish({ pageId: 'rot', slug: 'kort' });
  state.published[0].expires = new Date(Date.now() - 1000);
  assert.equal((await call('GET', '/p/kort')).code, 404);
  const tok = state.published[0].token;
  assert.equal((await call('GET', `/p/kort/f/${tok}/bildeAAAAAAAAAAAAAAAA`)).code, 404);
  await publish({ pageId: 'rot', slug: 'kort', expiresDays: 7 });
  assert.equal((await call('GET', '/p/kort')).code, 200);
  assert.ok(state.published[0].expires > new Date());
  const taken = await publish({ pageId: 'annen', slug: 'kort' }, 2);
  assert.equal(taken.code, 409);
  state.setBody({ pageId: 'rot' }); await call('POST', '/api/unpublish', { uid: 2 });
  assert.equal((await call('GET', '/p/kort')).code, 200, 'andre kan ikke stoppe siden');
  state.setBody({ slug: 'kort' }); await call('POST', '/api/unpublish', { uid: 1 });
  assert.equal((await call('GET', '/p/kort')).code, 404);
  assert.equal((await call('GET', `/p/kort/f/${tok}/bildeAAAAAAAAAAAAAAAA`)).code, 404);
  assert.equal((await publish({ pageId: 'privat-finnes-ikke', slug: 'x' })).code, 404);
  assert.equal((await publish({ pageId: 'rad1', slug: 'x' })).code, 400);
});

test('søkemotorer: bare når det er slått på og siden er offentlig', async () => {
  await publish({ pageId: 'rot', slug: 'synlig', indexable: true });
  const s = await call('GET', '/p/synlig');
  assert.ok(!s.body.includes('noindex')); assert.equal(s.headers['X-Robots-Tag'], undefined);
  await publish({ pageId: 'rot', slug: 'synlig', indexable: true, access: 'password', password: 'x' });
  assert.equal((await call('GET', '/p/synlig')).headers['X-Robots-Tag'], 'noindex');
});

test('«Publiser endringer»: manuell modus viser øyeblikksbildet til eieren publiserer på nytt', async () => {
  await publish({ pageId: 'rot', slug: 'manuell', mode: 'manual' });
  state.spaces[1].pages.rot.title = 'Nytt navn';
  assert.match((await call('GET', '/p/manuell')).body, /<h1>Prosjektside<\/h1>/);
  state.setBody({ pageId: 'rot' });
  assert.equal((await call('POST', '/api/publish/refresh', { uid: 1 })).code, 200);
  assert.match((await call('GET', '/p/manuell')).body, /<h1>Nytt navn<\/h1>/);
  // Automatisk (standard) følger endringene med en gang
  await publish({ pageId: 'rot', slug: 'manuell' });
  state.spaces[1].pages.rot.title = 'Tredje';
  assert.match((await call('GET', '/p/manuell')).body, /<h1>Tredje<\/h1>/);
  const list = JSON.parse((await call('GET', '/api/publish', { uid: 1 })).body);
  assert.equal(list[0].mode, 'auto'); assert.equal(list[0].title, 'Tredje'); assert.equal(list[0].access, 'public');
  assert.ok(!('pw_hash' in list[0]) && !('token' in list[0]) && !('snapshot' in list[0]), 'listen viser ikke hemmeligheter');
});

test('HTML og CSS fra sideinnholdet escapes', async () => {
  const p = state.spaces[1].pages;
  p.rot.title = '<script>alert(1)</script>';
  p.rot.cover = 'red;background-image:url(https://ond.eksempel.no/x)';
  p.rot.blocks = [{ type: 'p', text: '<img src=x onerror=alert(1)>' }, { type: 'callout', icon: '"><script>', text: 'x' }];
  await publish({ pageId: 'rot', slug: 'xss' });
  const s = await call('GET', '/p/xss');
  assert.ok(!s.body.includes('<script>alert'));
  assert.ok(!s.body.includes('<img src=x'));
  assert.ok(!s.body.includes('ond.eksempel.no'));
  assert.ok(!s.body.includes('"><script>'));
});

test('databasevisning bruker filtrene fra visningen', () => {
  const pages = { d: { title: 'D', db: true, schema: { props: [{ id: 's', name: 'S', type: 'select' }] } }, a: { title: 'A', rowOf: 'd', vals: { s: 'Ja' } }, b: { title: 'B', rowOf: 'd', vals: { s: 'Nei' } } };
  const h = dbHtml(pages, 'd', { filters: [{ prop: 's', op: 'is', val: 'Ja' }] });
  assert.match(h, />A</); assert.ok(!h.includes('>B<'));
});

test('passordet på en publisert side kan ikke gjettes', async () => {
  await publish({ pageId: 'rot', slug: 'gjett', access: 'password', password: 'sesam' });
  for (let i = 0; i < 10; i++) assert.equal((await call('POST', '/p/gjett', { form: { pw: 'feil' + i } })).code, 401);
  const sperret = await call('POST', '/p/gjett', { form: { pw: 'sesam' } });
  assert.equal(sperret.code, 429, 'også riktig passord avvises mens sperren varer');
  assert.ok(!sperret.headers['Set-Cookie']);
});

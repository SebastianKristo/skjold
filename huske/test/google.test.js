// Google Tasks-synken (src/google.js) mot en falsk Google i minnet (test/falsk-google.js). Ingen ekte nettverkskall.
// Oppsett av klienten, innlogging med PKCE, standardkoblingene, toveis synk av felt, deloppgaver, rekkefølge, slettinger,
// konflikter (sist endret vinner), nye forsøk på 429/5xx, synk etter endringer, «Koble fra» og koblingene til Påminnelser.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const DATA = mkdtempSync(join(tmpdir(), 'huske-google-'));
process.env.DATA_DIR = DATA;
process.env.HUSKE_DB = ':memory:';
process.env.NODE_ENV = 'test';
process.env.HUSKE_GOOGLE_DEBOUNCE_MS = '30';
delete process.env.MOCK_DATA; delete process.env.PUBLIC_URL;
delete process.env.HUSKE_GOOGLE_CLIENT_ID; delete process.env.HUSKE_GOOGLE_CLIENT_SECRET;

const { lagFalskGoogle } = await import('./falsk-google.js');
const G = lagFalskGoogle();
const handel = G.nyListe('Handel'); // finnes i Huske fra før (standardlistene)
G.lister.unshift(G.lister.pop());
const standard = G.nyListe('Mine oppgaver'); G.lister.unshift(G.lister.pop()); // Googles standardliste står først
const ferie = G.nyListe('Ferie'); // finnes ikke i Huske
const melk = G.ny(handel.id, { title: 'Melk', notes: 'Lett', due: '2026-12-20T00:00:00.000Z' });
G.ny(handel.id, { title: 'Lettmelk', status: 'needsAction' }, { parent: melk.id });
G.ny(handel.id, { title: 'Gammel ferdig', status: 'completed', hidden: true });
G.ny(ferie.id, { title: 'Pass' });

const { lagApp } = await import('../src/app.js');
const { db } = await import('../src/lab/db.js');
const hApp = lagApp({ log: (m) => { if (process.env.HUSKE_LOGG) console.log(m); }, googleHent: G.fetch, googleVent: async () => {} });
const server = hApp.server();
await new Promise((r) => server.listen(0, '127.0.0.1', r));
after(() => { server.close(); hApp.stopp(); rmSync(DATA, { recursive: true, force: true }); });
const BASE = `http://127.0.0.1:${server.address().port}`;

const r0 = await fetch(BASE + '/api/oppsett', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ brukernavn: 'sebastian', passord: 'testpassord1' }) });
const cookie = r0.headers.get('set-cookie').split(';')[0];
async function A(path, method = 'GET', body) {
  const r = await fetch(BASE + path, { method, redirect: 'manual', headers: { cookie, ...(body !== undefined ? { 'content-type': 'application/json' } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch { /* html */ }
  return { status: r.status, body: j, text: t, headers: r.headers };
}
const rad = (title) => db.prepare('SELECT * FROM hl_tasks WHERE title=?').get(title);
const listeId = (navn) => db.prepare('SELECT id FROM hl_task_lists WHERE name=?').pluck().get(navn);
const synk = async () => { const r = await A('/api/google/synk', 'POST'); assert.equal(r.status, 200, r.text); assert.equal(r.body.resultat.ok, true, JSON.stringify(r.body)); return r.body; };
const vent = (ms) => new Promise((r) => setTimeout(r, ms));

test('Uten Google-klient: tydelig beskjed', async () => {
  const s = await A('/api/google');
  assert.equal(s.body.klientKlar, false);
  assert.equal(s.body.koblet, false);
  assert.equal(s.body.redirectUri, `${BASE}/api/google/callback`);
  const r = await A('/api/google/start', 'POST', {});
  assert.equal(r.status, 409);
  assert.match(r.body.error, /administratoren/);
});

test('Administratoren legger inn klienten. Secret lagres kryptert og sendes aldri tilbake', async () => {
  const r = await A('/api/admin/google', 'PUT', { clientId: G.klientId, clientSecret: G.klientSecret });
  assert.equal(r.status, 200);
  assert.equal(r.body.clientId, G.klientId);
  assert.equal(r.body.harSecret, true);
  assert.ok(!r.text.includes(G.klientSecret));
  const lagret = db.prepare("SELECT value FROM kv WHERE key='google_klient'").pluck().get();
  assert.ok(lagret && !lagret.includes(G.klientSecret));
  process.env.PUBLIC_URL = 'https://huske.eksempel.no';
  assert.equal((await A('/api/admin/google')).body.redirectUri, 'https://huske.eksempel.no/api/google/callback');
  delete process.env.PUBLIC_URL;
});

test('Koble til: PKCE, offline-tilgang og bare Tasks-scopet. Refresh-tokenet lagres kryptert', async () => {
  const r = await A('/api/google/start');
  assert.equal(r.status, 302);
  const u = new URL(r.headers.get('location'));
  assert.equal(u.host, 'accounts.google.com');
  assert.equal(u.searchParams.get('scope'), 'https://www.googleapis.com/auth/tasks');
  assert.equal(u.searchParams.get('access_type'), 'offline');
  assert.equal(u.searchParams.get('code_challenge_method'), 'S256');
  assert.equal(u.searchParams.get('redirect_uri'), `${BASE}/api/google/callback`);
  G.challenge = u.searchParams.get('code_challenge');
  // Feil state avvises
  assert.equal((await A('/api/google/callback?code=kode-ok&state=feil')).status, 302);
  const cb = await A(`/api/google/callback?code=kode-ok&state=${encodeURIComponent(u.searchParams.get('state'))}`);
  assert.equal(cb.status, 302);
  assert.equal(cb.headers.get('location'), '/huske/?google=ok');
  const k = db.prepare('SELECT refresh FROM google_konto').pluck().get();
  assert.ok(k.startsWith('v1:') && !k.includes(G.refreshToken));
  // Samme state kan ikke brukes to ganger
  const igjen = await A(`/api/google/callback?code=kode-ok&state=${encodeURIComponent(u.searchParams.get('state'))}`);
  assert.match(igjen.headers.get('location') ?? '', /google=feil/);
});

test('Standardkoblingene: like navn, standardlisten til «Mine», og resten lages på den andre siden', async () => {
  const s = await A('/api/google');
  assert.equal(s.body.koblet, true);
  const k = s.body.koblinger;
  assert.equal(k.find((x) => x.google === handel.id).liste, listeId('Handel'));
  assert.equal(k.find((x) => x.google === standard.id).listeNavn, 'Mine');
  assert.equal(k.find((x) => x.google === ferie.id).listeNavn, 'Ferie');
  for (const navn of ['Hjem', 'Hytta', 'Jobb']) assert.ok(G.lister.some((l) => l.title === navn), `${navn} er laget i Google`);
  const l = await A('/api/google/lister');
  assert.ok(l.body.google.length >= 6 && l.body.huske.length >= 6);
});

test('Fra Google: tittel, notat, dato, underoppgaver. Gamle skjulte ferdige hentes ikke', async () => {
  await synk();
  const m = rad('Melk');
  assert.equal(m.list, listeId('Handel'));
  assert.equal(m.note, 'Lett');
  assert.equal(m.due, '2026-12-20');
  assert.deepEqual(JSON.parse(m.subs).map((s) => s.n), ['Lettmelk']);
  assert.ok(!rad('Gammel ferdig'));
  assert.equal(rad('Pass').list, listeId('Ferie'));
  assert.equal(G.synlige(handel.id).filter((x) => !x.hidden).length, 2); // ingen duplikater sendt tilbake
});

test('Fra Huske: ny oppgave med klokkeslett, prioritet og flagg. Google får dato, og feltene blir i Huske', async () => {
  const r = await A('/api/tasks', 'POST', { title: 'Brød', list: listeId('Handel'), due: '2026-12-21', time: '17:30', prio: 2, flag: true, tags: ['bakeri'] });
  assert.equal(r.status, 201);
  await synk();
  const b = G.finn(handel.id, 'Brød');
  assert.ok(b);
  assert.equal(b.due, '2026-12-21T00:00:00.000Z');
  G.endre(handel.id, b.id, { title: 'Grovbrød', due: '2026-12-22T00:00:00.000Z' });
  await synk();
  const h = db.prepare('SELECT * FROM hl_tasks WHERE id=?').get(r.body.item.id);
  assert.equal(h.title, 'Grovbrød');
  assert.equal(h.due, '2026-12-22');
  assert.equal(h.time, '17:30');
  assert.equal(h.prio, 2);
  assert.equal(h.flag, 1);
  assert.deepEqual(JSON.parse(h.tags), ['bakeri']);
});

test('Ferdig begge veier, og deloppgaver fra Huske blir underoppgaver i Google', async () => {
  const id = rad('Melk').id;
  G.endre(handel.id, G.finn(handel.id, 'Melk').id, { status: 'completed' });
  await synk();
  assert.equal(rad('Melk').done, 1);
  await A(`/api/tasks/${id}`, 'PATCH', { done: false });
  await A(`/api/tasks/${id}/subs`, 'POST', { n: 'Kefir' });
  await synk();
  const melkG = G.finn(handel.id, 'Melk');
  assert.equal(melkG.status, 'needsAction');
  const kefir = G.finn(handel.id, 'Kefir');
  assert.equal(kefir.parent, melkG.id);
});

test('Konflikt: sist endret vinner', async () => {
  const h = rad('Grovbrød'), gid = G.finn(handel.id, 'Grovbrød').id;
  await A(`/api/tasks/${h.id}`, 'PATCH', { note: 'Fra Huske' });
  G.endre(handel.id, gid, { notes: 'Fra Google' }, { updated: new Date(Date.now() + 60_000).toISOString() });
  await synk();
  assert.equal(rad('Grovbrød').note, 'Fra Google');
  G.endre(handel.id, gid, { notes: 'Gammel fra Google' }, { updated: new Date(Date.now() - 3600_000).toISOString() });
  await A(`/api/tasks/${h.id}`, 'PATCH', { note: 'Ny fra Huske' });
  // updatedMin ville ikke tatt med en gammel endring, så synk hele lista
  await A('/api/google/synk', 'POST');
  assert.equal(rad('Grovbrød').note, 'Ny fra Huske');
  assert.equal(G.finn(handel.id, 'Grovbrød').notes, 'Ny fra Huske');
});

test('Rekkefølgen: flyttet i Huske flyttes i Google, og omvendt', async () => {
  const L = listeId('Handel');
  await A('/api/tasks', 'POST', { title: 'Ost', list: L });
  await synk();
  const åpne = () => db.prepare('SELECT * FROM hl_tasks WHERE list=? AND done=0 ORDER BY pos, created_at, id').all(L).map((r) => r.title);
  const iGoogle = () => G.synlige(handel.id).filter((x) => !x.parent && x.status !== 'completed').map((x) => x.title);
  assert.deepEqual(iGoogle(), åpne());
  const ids = db.prepare('SELECT id FROM hl_tasks WHERE list=? AND done=0').pluck().all(L).reverse();
  await A(`/api/huske/lists/${L}/order`, 'PUT', { ids });
  await synk();
  assert.deepEqual(iGoogle(), åpne());
  // Flytt i Google: siste øverst
  const g = G.synlige(handel.id).filter((x) => !x.parent && x.status !== 'completed');
  await G.fetch(`https://tasks.googleapis.com/tasks/v1/lists/${handel.id}/tasks/${g[g.length - 1].id}/move`, { method: 'POST', headers: { Authorization: `Bearer ${G.accessToken}` } });
  const ønsket = iGoogle();
  await synk();
  assert.deepEqual(åpne(), ønsket);
});

test('Slettinger går begge veier', async () => {
  const ost = rad('Ost');
  await A(`/api/tasks/${ost.id}`, 'DELETE');
  await synk();
  assert.ok(!G.finn(handel.id, 'Ost'));
  G.slett(handel.id, G.finn(handel.id, 'Kefir').id);
  G.slett(ferie.id, G.finn(ferie.id, 'Pass').id);
  await synk();
  assert.ok(!rad('Pass'));
  assert.deepEqual(JSON.parse(rad('Melk').subs).map((s) => s.n), ['Lettmelk']);
  const lett = JSON.parse(rad('Melk').subs)[0];
  await A(`/api/tasks/${rad('Melk').id}/subs/${lett.id}`, 'DELETE');
  await synk();
  assert.ok(!G.finn(handel.id, 'Lettmelk'));
});

test('429 og 5xx: nye forsøk, og pause med feilmelding når Google fortsetter å si nei', async () => {
  G.feilNeste.push(429, 503);
  await synk();
  G.feilNeste.push(429, 429, 429, 429);
  const r = await A('/api/google/synk', 'POST');
  assert.equal(r.body.resultat.ok, false);
  assert.match(r.body.feil, /kvoten/);
  assert.ok(r.body.pauseTil);
  G.feilNeste.length = 0;
  await synk(); // «Synk nå» går forbi pausen
  assert.equal((await A('/api/google')).body.feil, null);
});

test('Endringer i Huske synkes med en gang (debounce)', async () => {
  await A('/api/tasks', 'POST', { title: 'Smør', list: listeId('Handel') });
  for (let i = 0; i < 50 && !G.finn(handel.id, 'Smør'); i++) await vent(20);
  assert.ok(G.finn(handel.id, 'Smør'));
});

test('Endre koblingene, og «Koble fra» trekker tilbake tilgangen', async () => {
  const r = await A('/api/google/koblinger', 'PUT', { koblinger: [{ google: handel.id, liste: listeId('Handel') }] });
  assert.equal(r.status, 200);
  assert.equal(r.body.koblinger.length, 1);
  assert.equal((await A('/api/google/koblinger', 'PUT', { koblinger: [{ google: 'finnes-ikke', liste: listeId('Handel') }] })).status, 400);
  const d = await A('/api/google', 'DELETE');
  assert.equal(d.body.koblet, false);
  assert.ok(G.tilbakekalt.includes(G.refreshToken));
  assert.equal(db.prepare('SELECT COUNT(*) FROM google_map').pluck().get(), 0);
});

test('Ingen tokens eller hemmeligheter i svarene', async () => {
  const s = await A('/api/google');
  for (const x of [G.refreshToken, G.accessToken, G.klientSecret]) assert.ok(!s.text.includes(x));
});

test('Koblinger til Påminnelser lagres på serveren per bruker', async () => {
  const t = (await A('/api/tasks', 'POST', { title: 'Fra Påminnelser', list: listeId('Hjem') })).body.item.id;
  const p = await A('/api/huske/eksterne', 'PUT', { kilde: 'apple-paminnelser', items: [{ eksternId: 'ABC-123', taskId: t }, { eksternId: 'X', taskId: 999999 }] });
  assert.equal(p.body.lagret, 1);
  let g = await A('/api/huske/eksterne?kilde=apple-paminnelser');
  assert.deepEqual(g.body.items.map((x) => [x.eksternId, x.taskId, x.slettet]), [['ABC-123', t, false]]);
  await A(`/api/tasks/${t}`, 'DELETE');
  g = await A('/api/huske/eksterne?kilde=apple-paminnelser');
  assert.equal(g.body.items[0].slettet, true);
  assert.equal((await A('/api/huske/eksterne/fjern', 'POST', { kilde: 'apple-paminnelser', eksternIds: ['ABC-123'] })).body.fjernet, 1);
  assert.equal((await A('/api/huske/eksterne?kilde=Ugyldig kilde')).status, 400);
});

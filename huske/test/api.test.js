// Skjold Huske som egen tjeneste: API-kontrakten (docs/KONTRAKT.md, lab/docs/huske-kontrakt.md) mot den nye serveren.
// Tilpasset fra lab/test/huske-api.test.js: samme forventninger, men mot huske/server (egne brukere og innlogging).
// Oversikten, «Skriv som du snakker», egen rekkefølge, grupper, Utsett og Ferdig (også med signert lenke), steder og
// geofencer, innstillinger, planen, påminnelsesjobben, deling og nettsiden.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';

process.env.HUSKE_DB = ':memory:';
process.env.NODE_ENV = 'test';
delete process.env.MOCK_DATA;
delete process.env.HA_URL; delete process.env.HA_TOKEN; delete process.env.PUBLIC_URL;
const { lagApp } = await import('../src/app.js');
const { db } = await import('../src/lab/db.js');
const { setCfg: updateConfig } = await import('../src/lab/settings.js');
const huske = await import('../src/lab/gjoremal/huske.js');
const { osloToUtc, today, addDays } = await import('../src/lab/dates/oslo.js');

const hApp = lagApp({ log: (m) => { if (process.env.HUSKE_LOGG) console.log(m); } });
const server = hApp.server();
await new Promise((r) => server.listen(0, '127.0.0.1', r));
after(() => { server.close(); hApp.stopp(); });
const BASE = `http://127.0.0.1:${server.address().port}`;
const app = { request: (path, init = {}) => fetch(BASE + path, { redirect: 'manual', ...init }) };

{
  const r = await app.request('/api/oppsett', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ brukernavn: 'sebastian', passord: 'testpassord1', navn: 'Sebastian' }) });
  assert.equal(r.status, 200);
}
async function login(username, password) {
  const r = await app.request('/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username, password }) });
  assert.equal(r.status, 200);
  return r.headers.get('set-cookie').split(';')[0];
}
const client = (cookie) => async (path, method = 'GET', body) => {
  const r = await app.request(path, { method, headers: { ...(cookie ? { cookie } : {}), ...(body !== undefined ? { 'content-type': 'application/json' } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await r.text();
  let json = null; try { json = JSON.parse(text); } catch { /* html */ }
  return { status: r.status, body: json, text };
};
const A = client(await login('sebastian', 'testpassord1'));
assert.equal((await A('/api/admin/brukere', 'POST', { brukernavn: 'ingrid', passord: 'ingridPassord123', rolle: 'bruker', navn: 'Ingrid' })).status, 201);
const I = client(await login('ingrid', 'ingridPassord123'));
const anon = client(null);
const sebId = db.prepare("SELECT id FROM users WHERE username='sebastian'").pluck().get();
const ingridId = db.prepare("SELECT id FROM users WHERE username='ingrid'").pluck().get();

// En liten Home Assistant som tar imot notify-kall.
const haCalls = [];
const ha = createServer(async (req, res) => {
  let raw = ''; for await (const ch of req) raw += ch;
  haCalls.push({ path: req.url, body: raw ? JSON.parse(raw) : null });
  res.writeHead(200, { 'content-type': 'application/json' });
  res.end(req.url === '/api/services' ? JSON.stringify([{ domain: 'notify', services: { mobile_app_iphone: {}, persistent_notification: {} } }]) : '[]');
});
await new Promise((r) => ha.listen(0, '127.0.0.1', r));
after(() => ha.close());

test('Krever innlogging', async () => {
  assert.equal((await anon('/api/huske')).status, 401);
  assert.equal((await anon('/api/huske/parse', 'POST', { text: 'x' })).status, 401);
});

test('Oversikten: faste lister, lister med stolpemåler, grupper og innstillinger', async () => {
  const r = await A('/api/huske');
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.smart.map((s) => s.name), ['Nå', 'Fremover', 'Merket', 'Til meg', 'Alt', 'Gjort']);
  assert.ok(r.body.lists.length >= 1);
  for (const l of r.body.lists) { assert.ok(l.meter >= 0 && l.meter <= 5); assert.match(l.meterText, /av/); }
  assert.ok(r.body.groups.length >= 1, 'standardgruppene lages første gang');
  assert.equal(r.body.settings.snoozeDefault, '10m');
  assert.equal(r.body.today, today());
  assert.ok(Array.isArray(r.body.views.na));
});

test('Skriv som du snakker: /parse forstår uten å lagre, /add lagrer og husker teksten', async () => {
  const p = await A('/api/huske/parse', 'POST', { text: 'tannlege fredag kl 10' });
  assert.equal(p.status, 200);
  assert.equal(p.body.title, 'Tannlege');
  assert.equal(p.body.time, '10:00');
  assert.equal(new Date(`${p.body.due}T12:00:00Z`).getUTCDay(), 5);
  assert.ok(p.body.chips.some((c) => c.kind === 'due'));
  const before = (await A('/api/huske')).body.items.length;
  const a = await A('/api/huske/add', 'POST', { text: 'tannlege fredag kl 10' });
  assert.equal(a.status, 201);
  assert.equal(a.body.items[0].title, 'Tannlege');
  assert.equal(a.body.items[0].sourceText, 'tannlege fredag kl 10');
  assert.equal(a.body.items[0].earlyText, EARLY1h());
  assert.ok(a.body.items[0].remindAt);
  assert.match(a.body.toast.text, /^Lagt i /);
  assert.equal((await A('/api/huske')).body.items.length, before + 1);
  // «flytt den til 11» endrer forrige
  const e = await A('/api/huske/add', 'POST', { text: 'flytt den til 11', lastId: a.body.items[0].id });
  assert.equal(e.status, 200);
  assert.equal(e.body.edited, true);
  assert.equal(e.body.items[0].time, '11:00');
  assert.equal((await A('/api/huske/add', 'POST', { text: '' })).status, 400);
});
const EARLY1h = () => '1 time før';

test('Handleliste: flere ting på én linje blir flere oppgaver, øverst i lista', async () => {
  const lists = (await A('/api/huske')).body.lists;
  const shop = lists.find((l) => /handel/i.test(l.name)) ?? lists[0];
  const a = await A('/api/huske/add', 'POST', { text: 'melk, egg og brød', list: shop.id });
  assert.equal(a.status, 201);
  assert.deepEqual(a.body.items.map((x) => x.title), ['Melk', 'Egg', 'Brød']);
  const o = (await A('/api/huske')).body.lists.find((l) => l.id === shop.id).order;
  assert.deepEqual(o.slice(0, 3), a.body.items.map((x) => x.id));
});

test('Egen rekkefølge: PUT /lists/:id/order og /tasks/:id/move', async () => {
  const L = (await A('/api/huske')).body.lists[0];
  const ids = [];
  for (const t of ['En', 'To', 'Tre']) ids.push((await A('/api/tasks', 'POST', { title: t, list: L.id })).body.item.id);
  const r = await A(`/api/huske/lists/${L.id}/order`, 'PUT', { ids: [ids[2], ids[0], ids[1]] });
  assert.equal(r.status, 200);
  let order = (await A('/api/huske')).body.lists.find((l) => l.id === L.id).order;
  assert.deepEqual(order.filter((x) => ids.includes(x)), [ids[2], ids[0], ids[1]]);
  const m = await A(`/api/huske/tasks/${ids[1]}/move`, 'POST', { before: ids[2] });
  assert.equal(m.status, 200);
  order = (await A('/api/huske')).body.lists.find((l) => l.id === L.id).order;
  assert.deepEqual(order.filter((x) => ids.includes(x)), [ids[1], ids[2], ids[0]]);
  // Til en annen liste
  const L2 = (await A('/api/huske')).body.lists.find((l) => l.id !== L.id);
  const mv = await A(`/api/huske/tasks/${ids[0]}/move`, 'POST', { list: L2.id });
  assert.equal(mv.body.item.list, L2.id);
  assert.equal((await A(`/api/huske/lists/${L.id}/order`, 'PUT', { ids: 'x' })).status, 400);
  assert.equal((await I(`/api/huske/lists/${(await A('/api/tasks/lists', 'POST', { name: 'Privat' })).body.list?.id ?? 'x'}/order`, 'PUT', { ids: [] })).status, 404);
});

test('Grupper av lister: lag, gi nytt navn, flytt lister og slett', async () => {
  const lay0 = (await A('/api/huske/layout')).body;
  const some = [...lay0.groups.flatMap((g) => g.lists), ...lay0.ungrouped].slice(0, 1);
  const g = await A('/api/huske/groups', 'POST', { name: 'Hytta og hjemme', lists: some });
  assert.equal(g.status, 201);
  assert.deepEqual(g.body.group.lists, some);
  const p = await A(`/api/huske/groups/${g.body.group.id}`, 'PATCH', { name: 'Hjemme', collapsed: true });
  assert.equal(p.body.group.name, 'Hjemme');
  assert.equal(p.body.group.collapsed, true);
  // Samme rekkefølge i Gjøremål-fanene
  const flat = [...p.body.groups.flatMap((x) => x.lists), ...p.body.ungrouped];
  const tabs = (await A('/api/tasks/lists/order')).body.ids.filter((k) => !['alle', 'arkivert', 'glimt'].includes(k));
  assert.deepEqual(tabs, flat);
  const d = await A(`/api/huske/groups/${g.body.group.id}`, 'DELETE');
  assert.equal(d.status, 200);
  assert.ok(d.body.ungrouped.includes(some[0]), 'listene blir uten gruppe');
  assert.equal((await A('/api/huske/groups', 'POST', { name: '' })).status, 400);
  assert.equal((await I(`/api/huske/groups/${lay0.groups[0].id}`, 'PATCH', { name: 'x' })).status, 404, 'gruppene er per bruker');
});

test('Utsett: valgene, preset og egen tid, og påminnelsen flyttes', async () => {
  const o = await A('/api/huske/snooze-options');
  assert.ok(o.body.options.some((x) => x.id === '10m'));
  assert.ok(o.body.options.some((x) => x.id === 'morgen'));
  const t = (await A('/api/tasks', 'POST', { title: 'Ring Ola', due: today(), time: '00:00' })).body.item;
  const s = await A(`/api/huske/tasks/${t.id}/snooze`, 'POST', { preset: '1h' });
  assert.equal(s.status, 200);
  assert.match(s.body.toast, /^Utsatt til 1 time/);
  const until = Date.parse(s.body.until);
  assert.ok(Math.abs(until - (Date.now() + 3600_000)) < 5000);
  assert.equal(s.body.item.remindAt, s.body.until);
  assert.equal(s.body.item.snoozeUntil, s.body.until);
  const own = new Date(Date.now() + 2 * 86400_000).toISOString();
  assert.equal((await A(`/api/huske/tasks/${t.id}/snooze`, 'POST', { until: own })).body.item.snoozeUntil, own);
  assert.equal((await A(`/api/huske/tasks/${t.id}/snooze`, 'POST', { preset: 'snart' })).status, 400);
  assert.equal((await A(`/api/huske/tasks/${t.id}/snooze`, 'POST', { until: '2000-01-01T00:00:00Z' })).status, 400);
  const d = await A(`/api/huske/tasks/${t.id}/snooze`, 'DELETE');
  assert.equal(d.body.item.snoozeUntil, null);
});

test('Ferdig fra varselet: gjentakelse får neste forekomst med samme sted og plass', async () => {
  const t = (await A('/api/tasks', 'POST', { title: 'Ta ut søpla', due: today(), rep: 'weekly', geo: { lat: 59.9, lon: 10.7, label: 'Hjemme', radius: 200, on: 'leave' } })).body.item;
  assert.equal(t.geoRadius, 200);
  assert.equal(t.geoOn, 'leave');
  assert.equal(t.placeText, 'Når du drar fra Hjemme');
  const r = await A(`/api/huske/tasks/${t.id}/complete`, 'POST');
  assert.equal(r.status, 200);
  assert.equal(r.body.item.done, true);
  assert.equal(r.body.next.due, addDays(today(), 7));
  assert.equal(r.body.next.geo.radius, 200);
  assert.match(r.body.toast, /^Gjort/);
});

test('Signert lenke: Utsett og Ferdig uten innlogging, og ugyldig lenke avvises', async () => {
  const t = (await A('/api/tasks', 'POST', { title: 'Vann blomstene' })).body.item;
  const tok = huske.actionToken(sebId, t.id);
  const s = await anon('/api/huske/action', 'POST', { token: tok, action: 'snooze', preset: '10m' });
  assert.equal(s.status, 200);
  assert.ok(s.body.until);
  const page = await anon(`/huske/handling?t=${encodeURIComponent(tok)}&a=done`);
  assert.equal(page.status, 200);
  assert.match(page.text, /Ferdig/);
  assert.equal((await A('/api/huske')).body.items.find((x) => x.id === t.id).done, true);
  assert.equal((await anon('/api/huske/action', 'POST', { token: `${tok}x`, action: 'done' })).status, 401);
  assert.equal((await anon('/api/huske/action', 'POST', { token: huske.actionToken(sebId, t.id, Date.now() - 4 * 86400_000), action: 'done' })).status, 401, 'utløpt');
  assert.equal((await anon('/huske/handling?t=feil&a=done')).status, 401);
});

test('Steder og geofencer: lagre stedet, stedsvarsel på oppgaven, treff', async () => {
  const p = await A('/api/huske/places', 'POST', { name: 'Hjemme', lat: 59.91, lon: 10.75, radius: 120, place: 'home' });
  assert.equal(p.status, 201);
  assert.equal(p.body.place.radius, 120);
  assert.equal((await A('/api/huske/places', 'POST', { name: 'X', lat: 200, lon: 0 })).status, 400);
  assert.equal((await A('/api/huske/places', 'POST', { name: 'X', lat: 1, lon: 1, radius: 10 })).status, 400);
  const e = await A(`/api/huske/places/${p.body.place.id}`, 'PATCH', { radius: 300 });
  assert.equal(e.body.place.radius, 300);
  const a = await A('/api/huske/add', 'POST', { text: 'ta ut av oppvaskmaskinen når jeg kommer hjem' });
  assert.equal(a.status, 201);
  const item = a.body.items[0];
  assert.equal(item.place, 'home');
  const g = await A('/api/huske/geofences');
  const f = g.body.items.find((x) => x.taskId === item.id);
  assert.ok(f, JSON.stringify(g.body));
  assert.equal(f.on, 'arrive');
  assert.equal(f.radius, 300);
  assert.equal(f.label, 'Hjemme');
  const hit = await A('/api/huske/geofences/hit', 'POST', { taskId: item.id, on: 'arrive' });
  assert.equal(hit.status, 200);
  assert.match(hit.body.notification.body, /^Du er ved Hjemme/);
  assert.deepEqual(hit.body.notification.actions.map((x) => x.action), ['snooze', 'done']);
  assert.equal((await I('/api/huske/geofences')).body.items.some((x) => x.taskId === item.id), false, 'bare til den det gjelder');
  assert.equal((await I(`/api/huske/places/${p.body.place.id}`, 'DELETE')).status, 404);
  assert.equal((await A(`/api/huske/places/${p.body.place.id}`, 'DELETE')).status, 200);
});

test('Innstillinger: kanaler, Home Assistant-tjeneste og standardliste', async () => {
  const s = await A('/api/huske/settings');
  assert.deepEqual(s.body.channels, { web: true, app: true, ha: false });
  assert.equal(s.body.haAvailable, false);
  assert.equal((await A('/api/huske/settings', 'PUT', { haService: 'light.stue' })).status, 400);
  assert.equal((await A('/api/huske/settings', 'PUT', { snoozeDefault: 'aldri' })).status, 400);
  const L = (await A('/api/huske')).body.lists.at(-1);
  const u = await A('/api/huske/settings', 'PUT', { channels: { ha: true }, haService: 'notify.mobile_app_iphone', allDayTime: '07:30', defaultList: L.id });
  assert.equal(u.status, 200);
  assert.deepEqual(u.body.channels, { web: true, app: true, ha: true });
  assert.equal(u.body.allDayTime, '07:30');
  assert.equal(u.body.defaultList, L.id);
  updateConfig({ ha_url: `http://127.0.0.1:${ha.address().port}`, ha_token: 'tok' });
  const sv = await A('/api/huske/settings/ha-services');
  assert.deepEqual(sv.body.services, ['notify.mobile_app_iphone']);
  assert.equal((await I('/api/huske/settings')).body.channels.ha, false, 'per bruker');
});

test('Påminnelsesjobben: sender én gang til appkøen og Home Assistant med Utsett og Ferdig', async () => {
  const at = osloToUtc(today(), '10:00').getTime();
  const t = (await A('/api/tasks', 'POST', { title: 'Hent pakken', due: today(), time: '10:30', early: '30m' })).body.item;
  assert.equal(t.remindAt, new Date(at).toISOString());
  haCalls.length = 0;
  const before = db.prepare('SELECT COUNT(*) FROM notify_queue WHERE user_id=?').pluck().get(sebId);
  assert.equal(await huske.runReminders(at - 60_000), 0, 'ikke før tiden');
  const n = await huske.runReminders(at + 30_000);
  assert.ok(n >= 1);
  const q = db.prepare("SELECT * FROM notify_queue WHERE user_id=? AND tag=?").get(sebId, `huske-${t.id}`);
  assert.ok(q, 'lagt i køen til appene');
  const data = JSON.parse(q.data);
  assert.equal(data.kind, 'huske.paminnelse');
  assert.equal(data.taskId, t.id);
  assert.deepEqual(data.actions.map((x) => x.action), ['snooze', 'done']);
  assert.ok(data.actionToken);
  assert.ok(data.snooze.options.length >= 3);
  // Andre oppgaver fra testene over kan også ha forfall nå (f.eks. «tannlege fredag kl 10» når testen kjøres på en fredag)
  const call = haCalls.find((c) => c.path === '/api/services/notify/mobile_app_iphone' && c.body.title === 'Hent pakken');
  assert.ok(call, JSON.stringify(haCalls));
  assert.equal(await huske.runReminders(at + 90_000), 0, 'ikke to ganger');
  assert.ok(db.prepare('SELECT COUNT(*) FROM notify_queue WHERE user_id=?').pluck().get(sebId) > before);
  // Utsatt: kommer igjen
  await A(`/api/huske/tasks/${t.id}/snooze`, 'POST', { until: new Date(Date.now() + 10 * 60_000).toISOString() });
  assert.ok(await huske.runReminders(Date.now() + 11 * 60_000) >= 1);
  // Ingrid får oppgaver gitt til henne
  const L = (await A('/api/huske')).body.lists.find((l) => l.household || l.shared) ?? null;
  if (L) {
    const g = (await A('/api/tasks', 'POST', { title: 'Hent Ola', list: L.id, assignee: ingridId, due: today(), time: '10:30', early: '30m' })).body.item;
    await huske.runReminders(at + 30_000);
    assert.ok(db.prepare('SELECT 1 FROM notify_queue WHERE user_id=? AND tag=?').get(ingridId, `huske-${g.id}`));
  }
});

test('Planen for lokale varsler og prøvevarsel', async () => {
  const d = addDays(today(), 2);
  const t = (await A('/api/tasks', 'POST', { title: 'Betal regning', due: d, time: '12:00', early: '1h' })).body.item;
  const p = await A('/api/huske/plan?days=7');
  const x = p.body.items.find((i) => i.taskId === t.id);
  assert.ok(x, JSON.stringify(p.body));
  assert.equal(x.at, new Date(osloToUtc(d, '12:00').getTime() - 3600_000).toISOString());
  assert.deepEqual(x.actions.map((a) => a.action), ['snooze', 'done']);
  const r = await A('/api/huske/test-reminder', 'POST');
  assert.equal(r.status, 200);
  assert.equal(r.body.queued, true);
});

test('Delte lister: Til meg og Delt med …', async () => {
  const l = await A('/api/tasks/lists', 'POST', { name: 'Middag', members: [ingridId] });
  assert.ok([200, 201].includes(l.status), JSON.stringify(l.body));
  const id = l.body.list?.id ?? l.body.id;
  const t = (await A('/api/tasks', 'POST', { title: 'Lag taco', list: id, assignee: ingridId })).body.item;
  const ing = (await I('/api/huske')).body;
  assert.ok(ing.views.meg[0].ids.includes(t.id));
  assert.match(ing.lists.find((x) => x.id === id).sharedText, /^Delt med Sebastian/);
});

test('Nettsiden /huske/: innlogging, manifest, ikoner, stilark uten hex, og appvelgeren', async () => {
  const r0 = await app.request('/huske/');
  assert.equal(r0.status, 302);
  assert.match(r0.headers.get('location'), /^\/login\?next=%2Fhuske%2F/);
  assert.equal((await app.request('/huske')).status, 302);
  const p = await A('/huske/');
  assert.equal(p.status, 200);
  assert.match(p.text, /<title>Skjold Huske<\/title>/);
  assert.match(p.text, /\/huske\/manifest\.webmanifest/);
  assert.match(p.text, /\/assets\/js\/huske\/app\.js/);
  const m = await A('/huske/manifest.webmanifest');
  assert.equal(m.body.start_url, '/huske/');
  assert.equal(m.body.display, 'standalone');
  for (const i of m.body.icons) assert.equal((await app.request(i.src)).status, 200, i.src);
  const { readFileSync } = await import('node:fs');
  const css = readFileSync(new URL('../public/assets/css/pages/huske.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.doesNotMatch(css, /#[0-9a-f]{3,8}\b/i, 'bare tokens, ingen hex');
  // Uten Skjold Cloud er appvelgeren tom (listen kommer fra Skjold Cloud).
  const a = await A('/api/apps?her=huske');
  assert.equal(a.status, 200);
  assert.deepEqual(a.body.apps, []);
});

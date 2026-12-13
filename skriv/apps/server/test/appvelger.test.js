// Appvelgeren («Skjold-tjenestene»): lenkene til de andre tjenestene kommer fra naboene i Skjold Cloud.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadConfig } from '../src/config.js';
import { buildApp } from '../src/app.js';
import { byggListe, lagAppvelger } from '../src/appvelger.js';

const NABOER = [
  { server_id: 'srv_m', kind: 'skjold-musikk', urls: { remote: 'https://musikk.eksempel.no/', local: ['http://192.168.1.20:4747'] } },
  { server_id: 'srv_d', kind: 'skjold-drive', urls: { remote: 'https://drive.eksempel.no', local: [] } },
];
const app = (l, id) => l.apps.find(a => a.id === id);

test('naboer gir remote; Kontor går til Drive; Skriv er «her»', () => {
  const l = byggListe('skriv', 'https://hjem.eksempel.no', NABOER);
  assert.equal(app(l, 'musikk').url, 'https://musikk.eksempel.no');
  assert.equal(app(l, 'kontor').url, 'https://drive.eksempel.no/kontor/ny');
  assert.equal(app(l, 'notat').url, null);
  assert.deepEqual(l.apps.filter(a => a.her).map(a => a.id), ['skriv']);
});

test('henter naboene med Basic og husker dem; uten kobling er lenkene null', async () => {
  let kall = 0;
  let k = { url: 'https://hjem.eksempel.no', server_id: 'srv_x', server_secret: 'hemmelig' };
  const v = lagAppvelger({ her: 'skriv', kobling: () => k, fetch: async (url, init) => {
    kall++;
    assert.equal(url, 'https://hjem.eksempel.no/api/cloud/servers/srv_x/naboer');
    assert.equal(init.headers.authorization, 'Basic ' + Buffer.from('srv_x:hemmelig').toString('base64'));
    return Response.json({ servers: NABOER });
  } });
  assert.equal(app(await v.liste(), 'musikk').url, 'https://musikk.eksempel.no');
  await v.liste();
  assert.equal(kall, 1);
  k = null;
  const u = await v.liste();
  assert.equal(u.cloud_url, null);
  assert.equal(app(u, 'musikk').url, null);
});

test('GET /api/apps krever innlogging, og uten Skjold Cloud er bare Skriv åpen', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'skriv-appvelger-'));
  const cfg = loadConfig({ KOBLING_DATA: dir, KOBLING_ADMIN_EMAIL: 'admin@test.no', KOBLING_ADMIN_PASSWORD: 'hemmelig', SMTP_HOST: '' });
  const a = await buildApp(cfg, { background: false });
  try {
    assert.equal((await a.inject({ url: '/api/apps' })).statusCode, 401);
    const tok = (await a.inject({ method: 'POST', url: '/api/login', payload: { email: 'admin@test.no', password: 'hemmelig' } })).json().token;
    const l = (await a.inject({ url: '/api/apps', headers: { authorization: 'Bearer ' + tok } })).json();
    assert.equal(l.cloud_url, null);
    assert.deepEqual(l.apps.filter(x => x.url).map(x => x.id), ['skriv']);
    assert.equal(app(l, 'skriv').her, true);
  } finally {
    await a.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('appvelgeren: Glimt, Lab og Kalender står i lista; Kalender faller tilbake til {lab}/kalender/', () => {
  const lab = { server_id: 'srv_l', kind: 'skjold-lab', urls: { remote: 'https://lab.eksempel.no', local: [] } };
  const kal = { server_id: 'srv_k', kind: 'skjold-kalender', urls: { remote: 'https://kalender.eksempel.no/kalender/', local: [] } };
  const glimt = { server_id: 'srv_g', kind: 'skjold-glimt', urls: { remote: '', local: ['http://192.168.1.20:8686'] } };
  const ider = byggListe('skriv', null, []).apps.map(a => a.id);
  for (const id of ['glimt', 'lab', 'kalender']) assert.ok(ider.includes(id), id);
  const l = byggListe('skriv', 'https://hjem.eksempel.no', [lab, kal, glimt]);
  assert.equal(app(l, 'kalender').url, 'https://kalender.eksempel.no/kalender');
  assert.equal(app(l, 'lab').url, 'https://lab.eksempel.no');
  assert.equal(app(l, 'glimt').url, 'http://192.168.1.20:8686');
  // Kalender er slått av som egen tjeneste i Skjoldlab: den ligger fortsatt på Lab-serveren.
  assert.equal(app(byggListe('skriv', 'https://hjem.eksempel.no', [lab]), 'kalender').url, 'https://lab.eksempel.no/kalender/');
  assert.equal(app(byggListe('skriv', 'https://hjem.eksempel.no', []), 'kalender').url, null);
});

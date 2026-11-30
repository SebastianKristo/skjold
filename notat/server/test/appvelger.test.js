// Appvelgeren («Skjold-tjenestene»): lenkene til de andre tjenestene kommer fra naboene i Skjold Cloud.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { byggListe, lagAppvelger } from '../appvelger.js';

const NABOER = [
  { server_id: 'srv_m', kind: 'skjold-musikk', urls: { remote: 'https://musikk.eksempel.no/', local: ['http://192.168.1.20:4747'] } },
  { server_id: 'srv_s', kind: 'skjold-skriv', urls: { remote: '', local: ['http://192.168.1.20:8090'] } },
];
const app = (l, id) => l.apps.find(a => a.id === id);

test('naboer gir remote, ellers lokal; Notat er «her»', () => {
  const l = byggListe('notat', 'https://hjem.eksempel.no', NABOER);
  assert.equal(app(l, 'musikk').url, 'https://musikk.eksempel.no');
  assert.equal(app(l, 'skriv').url, 'http://192.168.1.20:8090');
  assert.equal(app(l, 'drive').url, null);
  assert.equal(app(l, 'konto').url, 'https://hjem.eksempel.no/konto/');
  assert.deepEqual(l.apps.filter(a => a.her).map(a => a.id), ['notat']);
});

test('henter naboene med Basic, husker dem, og uten kobling er lenkene null', async () => {
  const kall = [];
  const fetch = async (url, init) => { kall.push([url, init.headers.authorization]); return Response.json({ servers: NABOER }) };
  let k = { url: 'https://hjem.eksempel.no', server_id: 'srv_x', server_secret: 'hemmelig' };
  const v = lagAppvelger({ her: 'notat', kobling: () => k, fetch });
  const l = await v.liste(); await v.liste();
  assert.equal(kall.length, 1);
  assert.deepEqual(kall[0], ['https://hjem.eksempel.no/api/cloud/servers/srv_x/naboer', 'Basic ' + Buffer.from('srv_x:hemmelig').toString('base64')]);
  assert.equal(app(l, 'musikk').url, 'https://musikk.eksempel.no');
  k = null;
  const u = await v.liste();
  assert.equal(u.cloud_url, null);
  assert.equal(app(u, 'musikk').url, null);
  assert.equal(app(u, 'notat').her, true);
});

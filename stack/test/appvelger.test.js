// Appvelgeren («Skjold-tjenestene»): lenkene til de andre tjenestene kommer fra naboene i Skjold Cloud.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { lagAppvelger, byggListe } = require('../appvelger');

const NABOER = [
  { server_id: 'srv_m', kind: 'skjold-musikk', urls: { remote: 'https://musikk.eksempel.no/', local: ['http://192.168.1.20:4747'] } },
  { server_id: 'srv_d', kind: 'skjold-drive', urls: { remote: '', local: ['http://192.168.1.20:8484'] } },
];
const app = (l, id) => l.apps.find(a => a.id === id);

test('naboer gir remote, ellers lokal; Kontor går til Drive; Stack er «her»', () => {
  const l = byggListe('stack', 'https://hjem.eksempel.no', NABOER);
  assert.equal(app(l, 'musikk').url, 'https://musikk.eksempel.no');
  assert.equal(app(l, 'drive').url, 'http://192.168.1.20:8484');
  assert.equal(app(l, 'kontor').url, 'http://192.168.1.20:8484/kontor/ny');
  assert.equal(app(l, 'media').url, null);
  assert.deepEqual(l.apps.filter(a => a.her).map(a => a.id), ['stack']);
});

test('henter naboene med Basic, husker dem, og uten kobling er lenkene null', async () => {
  const kall = [];
  const fetch = async (url, init) => { kall.push([url, init.headers.authorization]); return Response.json({ servers: NABOER }) };
  let k = { url: 'https://hjem.eksempel.no/', server_id: 'srv_x', server_secret: 'hemmelig' };
  const v = lagAppvelger({ her: 'stack', kobling: () => k, fetch });
  const l = await v.liste(); await v.liste();
  assert.equal(kall.length, 1);
  assert.deepEqual(kall[0], ['https://hjem.eksempel.no/api/cloud/servers/srv_x/naboer', 'Basic ' + Buffer.from('srv_x:hemmelig').toString('base64')]);
  assert.equal(app(l, 'cloud').url, 'https://hjem.eksempel.no/konto/?side=cloud');
  k = null;
  const u = await v.liste();
  assert.equal(u.cloud_url, null);
  assert.equal(app(u, 'musikk').url, null);
  assert.equal(app(u, 'stack').her, true);
});

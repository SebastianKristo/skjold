// Appvelgeren («Skjold-tjenestene»): lenkene til de andre tjenestene kommer fra naboene i Skjold Cloud.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { byggListe, lagAppvelger } from '../src/cloud/appvelger.js';

const NABOER = [
  { server_id: 'srv_m', kind: 'skjold-musikk', urls: { remote: 'https://musikk.eksempel.no/', local: ['http://192.168.1.20:4747'] } },
  { server_id: 'srv_b', kind: 'skjold-bilder', urls: { remote: null, local: ['http://192.168.1.20:2283'] } },
];
const app = (l: { apps: { id: string }[] }, id: string) => l.apps.find((a) => a.id === id) as any;

test('appvelgeren: naboer gir remote, ellers lokal; media er «her»', () => {
  const l = byggListe('media', 'https://hjem.eksempel.no', NABOER);
  assert.equal(app(l, 'musikk').url, 'https://musikk.eksempel.no');
  assert.equal(app(l, 'bilder').url, 'http://192.168.1.20:2283');
  assert.equal(app(l, 'drive').url, null);
  assert.equal(app(l, 'kontor').url, null);
  assert.equal(app(l, 'cloud').url, 'https://hjem.eksempel.no/konto/?side=cloud');
  assert.deepEqual(l.apps.filter((a: any) => a.her).map((a) => a.id), ['media']);
  assert.equal(app(l, 'media').url, '/');
});

test('appvelgeren: henter med Basic, husker svaret, og uten kobling er alt null', async () => {
  let kall = 0;
  let auth = '';
  const f = (async (_url: string, init?: RequestInit) => {
    kall++;
    auth = String((init?.headers as Record<string, string>).authorization);
    return Response.json({ servers: NABOER });
  }) as unknown as typeof fetch;
  let k: { url: string; server_id: string; server_secret: string } | null = { url: 'https://hjem.eksempel.no', server_id: 'srv_x', server_secret: 'hemmelig' };
  const v = lagAppvelger({ her: 'media', kobling: () => k, fetch: f });
  assert.equal(app(await v.liste(), 'musikk').url, 'https://musikk.eksempel.no');
  await v.liste();
  assert.equal(kall, 1);
  assert.equal(auth, `Basic ${Buffer.from('srv_x:hemmelig').toString('base64')}`);
  k = null;
  const l = await v.liste();
  assert.equal(l.cloud_url, null);
  assert.equal(app(l, 'musikk').url, null);
  assert.equal(app(l, 'media').her, true);
});

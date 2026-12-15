// Kjør: node --experimental-strip-types --test test/*.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lanFetchVia, macLanFra, type MacLan } from '../modules/klang-lan/mac.ts';

// Web-appen i Mac-appen: window.__skjoldMac.lan (musikk/desktop/src-tauri/src/lan.rs).

test('finner broen bare når Mac-appen har lagt den inn', () => {
  const lan: MacLan = { sok: async () => ({}), http: async () => ({ status: 200, body: '' }) };
  assert.equal(macLanFra({ __skjoldMac: { app: 'musikk', lan } }), lan);
  assert.equal(macLanFra({ __skjoldMac: { app: 'bilder' } }), null);
  assert.equal(macLanFra({}), null);
  assert.equal(macLanFra(undefined), null);
  assert.equal(macLanFra({ __skjoldMac: { lan: { sok: 1 } } }), null);
});

test('fetch via mellomtjeneren: status, JSON og tekst', async () => {
  const sendt: unknown[] = [];
  const lan: MacLan = {
    sok: async () => ({}),
    http: async (req) => { sendt.push(req); return { status: req.url.endsWith('/borte') ? 404 : 200, body: '{"result":{"players_loop":[]}}' }; },
  };
  const f = lanFetchVia(lan);
  const r = await f('http://192.168.1.20:9000/jsonrpc.js', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
  assert.equal(r.ok, true);
  assert.deepEqual(await r.json(), { result: { players_loop: [] } });
  assert.equal(await r.text(), '{"result":{"players_loop":[]}}');
  assert.deepEqual(sendt[0], { url: 'http://192.168.1.20:9000/jsonrpc.js', method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
  assert.equal((await f('http://192.168.1.20:9000/borte')).ok, false);
});

test('tidsgrensen gjelder også via Mac-appen', async () => {
  const lan: MacLan = { sok: async () => ({}), http: () => new Promise(() => undefined) };
  const ac = new AbortController();
  setTimeout(() => ac.abort(), 20);
  await assert.rejects(lanFetchVia(lan)('http://192.168.1.20/', { signal: ac.signal }), /Tidsavbrudd/);
});

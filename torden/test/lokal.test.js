// Skjold Torden · værlaget i Apple-appen (apps/apple/Torden/Lokal/lokal.js). Limet kjøres i en egen vm-kontekst uten
// Nodes require, setTimeout og fetch, som i JavaScriptCore. Nettet er den falske kilden (src/falsk.js).
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { lagFalskFetch } = require('../src/falsk');

const SRC = path.join(__dirname, '..', 'src');
const LIM = path.join(__dirname, '..', 'apps', 'apple', 'Torden', 'Lokal', 'lokal.js');

function lagVert() {
  const falsk = lagFalskFetch();
  const lager = {}, cache = {}, svar = new Map(), logg = [];
  const ctx = vm.createContext({ console });
  ctx.__vert = {
    versjon: 'test',
    hent(id, url, hoder) {
      falsk(url, { headers: JSON.parse(hoder) }).then(async r => {
        const h = {}; r.headers.forEach((v, k) => { h[k] = v });
        ctx.__hentet(id, r.status, JSON.stringify(h), await r.text());
      }).catch(e => ctx.__hentFeil(id, e.message));
    },
    vent(id, ms) { setTimeout(() => ctx.__vekk(id), ms) },
    kilde(n) { try { return fs.readFileSync(path.join(SRC, n + '.js'), 'utf8') } catch (e) { return null } },
    les: k => lager[k] ?? null, skriv: (k, v) => { lager[k] = v },
    cacheLes: u => cache[u] ?? null, cacheSkriv: (u, v) => { cache[u] = v },
    svar(id, status, json) { svar.get(id)({ status, data: JSON.parse(json) }) },
    logg: t => logg.push(t),
  };
  vm.runInContext(fs.readFileSync(LIM, 'utf8'), ctx);
  let n = 0;
  const rute = (m, p, q = {}, k = {}) => new Promise(ok => { const id = ++n; svar.set(id, ok); ctx.__rute(id, m, p, JSON.stringify(q), JSON.stringify(k)) });
  return { rute, lager };
}

const OSLO = { lat: '59.9139', lon: '10.7522', tz: 'Europe/Oslo' };

test('oppstart gir en lokal bruker', async () => {
  const { rute } = lagVert();
  const r = await rute('GET', '/api/oppstart');
  assert.equal(r.status, 200);
  assert.equal(r.data.bruker.via, 'lokal');
  assert.equal(r.data.lokal, true);
});

test('værsiden og Tordens egne ruter svarer med samme form som serveren', async () => {
  const { rute } = lagVert();
  const full = await rute('GET', '/api/weather/full', { place: 'oslo', source: 'met', compare: '1' });
  assert.equal(full.status, 200);
  assert.ok(full.data.hours.length > 24 && full.data.days.length >= 7);
  assert.ok(!full.data.mock, 'skal ikke være eksempeldata');
  const v = await rute('GET', '/api/vaer', OSLO);
  assert.equal(v.status, 200);
  assert.ok(v.data.dager.length > 0);
  const l = await rute('GET', '/api/langtid', OSLO);
  assert.equal(l.status, 200);
  assert.ok(l.data.dager.length >= 10);
  assert.equal((await rute('GET', '/api/farevarsler', OSLO)).status, 200);
});

test('stedene lagres på enheten', async () => {
  const { rute, lager } = lagVert();
  const ny = await rute('POST', '/api/steder/mine', {}, { navn: 'Hafjell', lat: 61.23, lon: 10.44, tz: 'Europe/Oslo' });
  assert.equal(ny.status, 201);
  const alle = await rute('GET', '/api/steder/mine');
  assert.deepEqual(alle.data.steder.map(s => s.navn), ['Hafjell']);
  assert.ok(JSON.parse(lager.steder).length === 1);
  assert.equal((await rute('DELETE', '/api/steder/mine/61.2300,10.4400')).status, 200);
  assert.equal((await rute('GET', '/api/steder/mine')).data.steder.length, 0);
});

test('innlogging og profil finnes bare på serveren', async () => {
  const { rute } = lagVert();
  assert.equal((await rute('POST', '/api/logg-inn')).status, 409);
  assert.equal((await rute('GET', '/api/finnes-ikke')).status, 404);
});

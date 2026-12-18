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

function lagVert(falsk = lagFalskFetch()) {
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

test('Min posisjon ber om oppslag på enheten når navnet mangler og beholder værpunktet', async () => {
  const { rute } = lagVert();
  const her = await rute('GET', '/api/weather/here', { lat: '48.8566', lon: '2.3522' });
  assert.equal(her.status, 200);
  assert.deepStrictEqual(her.data.place, { name: 'Her', lat: 48.857, lon: 2.352 });
  const oslo = await rute('GET', '/api/weather/here', OSLO);
  assert.equal(oslo.data.place.name, 'Oslo');
});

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

test('lokal motor gir feil uten værkilder, også ved ugyldige svar', async () => {
  for (const kilde of [async () => { throw new Error('Frakoblet') }, async () => Response.json({})]) {
    const { rute } = lagVert(kilde);
    for (const sti of ['/api/weather/full', '/api/weather/compare', '/api/weather/here']) {
      const { status, data } = await rute('GET', sti, OSLO);
      assert.equal(status, 502, sti);
      assert.match(data.feil, /Kunne ikke hente/);
      assert.equal(data.current, undefined);
      assert.equal(data.mock, undefined);
    }
    const fare = await rute('GET', '/api/farevarsler', OSLO);
    assert.equal(fare.data.farestatus, 'ukjent');
    assert.equal(fare.data.fareHentet, null);
    assert.deepEqual(fare.data.farevarsler, []);
  }
});

test('lokal motor bruker den gjenværende værkilden', async () => {
  const hent = lagFalskFetch();
  for (const [borte, kilde] of [['api.met.no', 'open-meteo'], ['open-meteo.com', 'met']]) {
    const { rute } = lagVert(async (url, valg) => {
      if (url.includes(borte)) throw new Error('Kilden svarer ikke');
      return hent(url, valg);
    });
    const svar = await rute('GET', '/api/weather/full', OSLO);
    assert.equal(svar.status, 200);
    assert.equal(svar.data.source, kilde);
    assert.ok(Number.isFinite(svar.data.current.temp));
  }
});

test('farestatus følger med på værsiden og i oversikten når MetAlerts svikter', async () => {
  const hent = lagFalskFetch();
  const { rute } = lagVert(async (url, valg) => {
    if (url.includes('metalerts')) throw new Error('Frakoblet');
    return hent(url, valg);
  });
  for (const sti of ['/api/vaer', '/api/vaerside']) {
    const svar = await rute('GET', sti, OSLO);
    assert.equal(svar.status, 200);
    assert.equal(svar.data.farestatus, 'ukjent');
    assert.deepEqual(svar.data.farevarsler, []);
  }
});

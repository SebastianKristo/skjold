// Cachen og kravene fra MET: Expires, If-Modified-Since, User-Agent og fire desimaler. Falsk fetch, ingen nettkall.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { åpne } = require('../src/db');
const { lagHenter, utløpFra, rund4, UA } = require('../src/hent');
const { lagKilder } = require('../src/kilder');
const { lagFalskFetch } = require('../src/falsk');

const hoder = o => new Headers(o);

test('utløpFra: Expires, max-age, standard og grensene', () => {
  const nå = Date.parse('2026-12-14T12:00:00Z');
  assert.equal(utløpFra(hoder({ expires: 'Mon, 14 Dec 2026 12:20:00 GMT' }), nå), nå + 20 * 60e3);
  assert.equal(utløpFra(hoder({ 'cache-control': 'max-age=300' }), nå), nå + 300e3);
  assert.equal(utløpFra(hoder({}), nå), nå + 10 * 60e3);
  assert.equal(utløpFra(hoder({ expires: 'Mon, 14 Dec 2026 11:00:00 GMT' }), nå), nå + 60e3, 'aldri kortere enn ett minutt');
  assert.equal(rund4(59.912345678), 59.9123);
  assert.equal(rund4(-0.000049), -0);
});

/** En liten falsk kilde som teller kallene og svarer 304 på If-Modified-Since. */
function tellendeFetch({ nå, expiresMs = 600e3, feil = false } = {}) {
  const kall = [];
  const f = async (url, o) => {
    kall.push({ url, hoder: o.headers });
    if (f.feil) throw new Error('nede');
    const h = { 'content-type': 'application/json', expires: new Date(nå() + expiresMs).toUTCString(), 'last-modified': 'Mon, 14 Dec 2026 11:00:00 GMT' };
    if (o.headers['If-Modified-Since']) return new Response(null, { status: 304, headers: h });
    return new Response(JSON.stringify({ n: kall.length }), { status: 200, headers: h });
  };
  f.kall = kall; f.feil = feil;
  return f;
}

test('henteren: fra cachen til Expires, så If-Modified-Since og 304', async () => {
  let t = Date.parse('2026-12-14T12:00:00Z');
  const nå = () => t;
  const store = åpne(':memory:');
  const f = tellendeFetch({ nå });
  const h = lagHenter({ store, fetch: f, nå });
  const a = await h.json('https://api.met.no/x?lat=1&lon=2');
  assert.deepEqual(a.data, { n: 1 });
  assert.equal(a.fraCache, false);
  const b = await h.json('https://api.met.no/x?lat=1&lon=2');
  assert.equal(b.fraCache, true);
  assert.equal(f.kall.length, 1, 'ingen nytt kall før Expires');
  t += 11 * 60e3;
  const c = await h.json('https://api.met.no/x?lat=1&lon=2');
  assert.equal(f.kall.length, 2);
  assert.equal(f.kall[1].hoder['If-Modified-Since'], 'Mon, 14 Dec 2026 11:00:00 GMT');
  assert.deepEqual(c.data, { n: 1 }, '304: det vi hadde, brukes');
  await h.json('https://api.met.no/x?lat=1&lon=2');
  assert.equal(f.kall.length, 2, '304 forlenger cachen');
  store.lukk();
});

test('henteren: samme adresse hentes én gang selv om mange spør samtidig', async () => {
  const store = åpne(':memory:');
  const f = tellendeFetch({ nå: Date.now });
  const h = lagHenter({ store, fetch: f });
  await Promise.all([1, 2, 3, 4].map(() => h.json('https://api.met.no/y')));
  assert.equal(f.kall.length, 1);
  store.lukk();
});

test('henteren: svarer ikke kilden, brukes det forrige svaret', async () => {
  let t = Date.parse('2026-12-14T12:00:00Z');
  const store = åpne(':memory:');
  const f = tellendeFetch({ nå: () => t });
  const h = lagHenter({ store, fetch: f, nå: () => t });
  await h.json('https://api.met.no/z');
  t += 3600e3; f.feil = true;
  const r = await h.json('https://api.met.no/z');
  assert.equal(r.gammel, true);
  assert.deepEqual(r.data, { n: 1 });
  await assert.rejects(h.json('https://api.met.no/ny', { kilde: 'MET Norway' }), /Får ikke kontakt med MET Norway/);
  store.lukk();
});

test('User-Agent identifiserer appen med lenke til repoet, uten e-post', async () => {
  assert.match(UA, /^SkjoldTorden\/[\d.]+ \(\+https:\/\/github\.com\/SebastianKristo\/skjold\)$/);
  assert.doesNotMatch(UA, /@/);
  const store = åpne(':memory:');
  const logg = [];
  const h = lagHenter({ store, fetch: lagFalskFetch({ logg }) });
  const k = lagKilder({ henter: h, env: {} });
  await k.varsel(59.912345678, 10.749999999);
  assert.equal(logg[0].hoder['User-Agent'], UA);
  assert.match(logg[0].url, /lat=59\.9123&lon=10\.75(&|$)/, 'høyst fire desimaler');
  store.lukk();
});

test('alle kildene får fire desimaler i adressen', async () => {
  const store = åpne(':memory:');
  const logg = [];
  const h = lagHenter({ store, fetch: lagFalskFetch({ logg }) });
  const k = lagKilder({ henter: h, env: { FROST_CLIENT_ID: 'test-klient' } });
  const [lat, lon] = [63.430512345, 10.395123456];
  await Promise.all([k.varsel(lat, lon), k.nowcast(lat, lon), k.sol(lat, lon), k.farevarsler(lat, lon), k.luft(lat, lon), k.modeller(lat, lon), k.ensemble(lat, lon), k.observasjoner(lat, lon)]);
  for (const { url } of logg) {
    for (const [, v] of new URL(url).searchParams) for (const x of v.match(/-?\d+\.\d+/g) || []) assert.ok(x.split('.')[1].length <= 4, `${x} i ${url}`);
  }
  assert.ok(logg.some(l => l.url.startsWith('https://frost.met.no/') && /^Basic /.test(l.hoder.Authorization)));
  store.lukk();
});

test('MetAlerts skiller bekreftede svar fra gamle svar, også når listen er tom', async t => {
  const { lagVær } = require('../src/vaer');
  for (const features of [[], [{ properties: { id: 'vind', title: 'Vind' } }]]) {
    const store = åpne(':memory:');
    t.after(() => store.lukk());
    let tid = Date.parse('2026-12-18T12:00:00Z');
    const nå = () => tid;
    let nede = false;
    const henter = lagHenter({ store, nå, fetch: async () => {
      if (nede) throw new Error('Frakoblet');
      return Response.json({ features });
    } });
    const vær = lagVær({ kilder: lagKilder({ henter }), nå });
    const fersk = await vær.farevarsler(60, 10);
    assert.equal(fersk.farestatus, 'ok');
    assert.equal(fersk.fareHentet, tid);
    assert.equal(fersk.farevarsler.length, features.length);
    tid += 600000;
    nede = true;
    assert.deepEqual(await vær.farevarsler(60, 10), { ...fersk, farestatus: 'gammel' });
    nede = false;
    assert.equal((await vær.farevarsler(60, 10)).farestatus, 'ok');
  }
});

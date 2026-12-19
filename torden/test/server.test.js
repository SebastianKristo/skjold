// Serveren fra ende til ende med den falske datakilden (TORDEN_DATA=falsk): innlogging, steder og været.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { startServer } = require('./hjelp');

const OSLO = 'lat=59.9133&lon=10.7389&tz=Europe/Oslo';

test('oppsett, innlogging og brukere som i Glimt', async () => {
  const s = await startServer();
  try {
    const k = s.klient();
    assert.equal((await k('GET', '/api/health')).data.app, 'torden');
    assert.equal((await k('GET', '/api/oppstart')).data.oppsett, true);
    assert.equal((await k('GET', '/api/vaer?' + OSLO)).status, 401);
    assert.equal((await k('POST', '/api/oppsett', { brukernavn: 'kari', passord: 'kort' })).status, 400);
    assert.equal((await k('POST', '/api/oppsett', { brukernavn: 'kari', passord: 'hemmelig-passord', navn: 'Kari' })).status, 200);
    assert.equal((await k('POST', '/api/oppsett', { brukernavn: 'ola', passord: 'hemmelig-passord' })).status, 409);
    assert.equal((await k('POST', '/api/admin/brukere', { brukernavn: 'ola', passord: 'hemmelig-passord' })).status, 201);
    const ola = s.klient();
    assert.equal((await ola('POST', '/api/logg-inn', { brukernavn: 'ola', passord: 'feil-passord' })).status, 401);
    assert.equal((await ola('POST', '/api/logg-inn', { brukernavn: 'ola', passord: 'hemmelig-passord' })).status, 200);
    assert.equal((await ola('GET', '/api/admin/status')).status, 403);
    assert.equal((await ola('PATCH', '/api/meg', { valg: { tema: 'lys', varselvisning: 'graf' } })).data.bruker.valg.tema, 'lys');
    // Endringer må komme som JSON fra samme opprinnelse.
    assert.equal((await ola('PATCH', '/api/meg', { valg: {} }, { origin: 'https://ondsinnet.eksempel.no' })).status, 403);
    assert.equal((await ola('POST', '/api/logg-ut', {})).status, 200);
    assert.equal((await ola('GET', '/api/meg')).status, 401);
  } finally { await s.stopp() }
});

test('Min posisjon får navn eller en nøytral tittel uten å endre kartpunkter', async () => {
  const s = await startServer();
  try {
    const k = s.klient();
    await k('POST', '/api/oppsett', { brukernavn: 'kari', passord: 'hemmelig-passord' });
    const punkt = '/api/steder/punkt?lat=48.8566&lon=2.3522';
    const her = (await k('GET', punkt + '&minPosisjon=1')).data.sted;
    const kart = (await k('GET', punkt)).data.sted;
    assert.equal(her.navn, 'Min posisjon');
    assert.match(kart.navn, /°/);
    assert.deepEqual(her, { ...kart, navn: 'Min posisjon' });
    const oslo = (await k('GET', '/api/steder/punkt?minPosisjon=1&lat=59.9139&lon=10.7522')).data.sted;
    assert.equal(oslo.navn, 'Oslo');
  } finally { await s.stopp() }
});

test('været: nå, perioder, 21 dager, andre forhold og sammenligningen', async () => {
  const s = await startServer();
  try {
    const k = s.klient();
    await k('POST', '/api/oppsett', { brukernavn: 'kari', passord: 'hemmelig-passord' });
    const v = (await k('GET', '/api/vaer?' + OSLO)).data;
    assert.equal(typeof v.nå.temp, 'number');
    assert.ok(v.nå.vindNavn && v.nå.fra);
    assert.ok(v.beskrivelse.endsWith('.'));
    assert.ok(v.perioder.length >= 9);
    for (const d of v.perioder) for (const p of d.perioder) assert.match(p.navn, /^(00–06|06–12|12–18|18–00)$/);
    assert.ok(v.timer[v.perioder[0].dato].length > 0);
    assert.equal(v.farevarsler[0].nivå, 'gult');
    assert.ok(v.sol.opp && v.sol.ned);
    assert.match((await k('GET', '/api/nedbor?' + OSLO)).data.nedbor.tekst, /minutter|90/);
    const fv = (await k('GET', '/api/farevarsler?' + OSLO)).data;
    assert.equal(fv.farevarsler[0].nivå, 'gult');
    assert.equal(fv.farestatus, 'ok');
    assert.equal(typeof fv.fareHentet, 'number');
    assert.equal(v.farestatus, 'ok');
    assert.ok(fv.farevarsler[0].tittel && fv.farevarsler[0].råd);
    assert.deepEqual(fv.kreditering, ['met']);
    const l = (await k('GET', '/api/langtid?' + OSLO)).data;
    assert.equal(l.dager.length, 21);
    assert.ok(l.dager.some(d => d.kilde === 'met-langtid'), 'dagene etter Locationforecast kommer fra MET Subseasonal');
    assert.ok(!l.dager.some(d => d.kilde === 'ensemble'), 'ensemblet trengs ikke når MET har dagene');
    assert.deepEqual(l.kreditering, ['met']);
    const f = (await k('GET', '/api/forhold?' + OSLO)).data;
    assert.equal(f.observasjoner, null, 'uten FROST_CLIENT_ID er observasjonene skjult');
    assert.equal(f.observasjonerAv, true);
    assert.ok(f.uv && f.nordlys && f.luft.nå);
    const sm = (await k('GET', '/api/sammenligning?' + OSLO)).data;
    assert.deepEqual(sm.kilder.map(x => x.id), ['met', 'ecmwf', 'icon', 'gfs']);
    assert.ok(sm.enighet >= 0 && sm.enighet <= 100);
    assert.deepEqual(sm.utilgjengelige, [{ id: 'storm', navn: 'Storm (StormGeo)', aktiv: false, tekst: 'Krever avtale med StormGeo' }]);
    assert.equal((await k('GET', '/api/vaer?lat=91&lon=0')).status, 400);
    const kart = (await k('GET', '/api/kart?nord=60.2&sor=59.6&ost=11.3&vest=10.2')).data.punkter;
    assert.equal(kart.length, 49);
    // Alle fire lagene (Nedbør, Temperatur, Vind, Skyer) har tall.
    for (const felt of ['temp', 'nedbør', 'vind', 'retning', 'sky']) assert.equal(typeof kart[0][felt], 'number', felt);
    assert.equal((await k('GET', '/api/kart?nord=1&sor=2&ost=3&vest=4')).status, 400);
    // Tidslinja i værkartet: med timer= følger timene med per punkt (tom liste når kilden bare har «nå»).
    const kartTimer = (await k('GET', '/api/kart?nord=60.2&sor=59.6&ost=11.3&vest=10.2&timer=12')).data.punkter;
    assert.equal(kartTimer.length, 49);
    assert.ok(Array.isArray(kartTimer[0].timer));
    assert.equal(kart[0].timer, undefined);
    const kilder = (await k('GET', '/api/kilder')).data.kilder;
    assert.equal(kilder.find(x => x.id === 'storm').krever, 'Krever avtale med StormGeo');
    assert.equal(kilder.find(x => x.id === 'met').tekst, 'Data fra MET Norway');
  } finally { await s.stopp() }
});

test('observasjoner med FROST_CLIENT_ID', async () => {
  const s = await startServer({ FROST_CLIENT_ID: 'fiktiv-klient-id' });
  try {
    const k = s.klient();
    await k('POST', '/api/oppsett', { brukernavn: 'kari', passord: 'hemmelig-passord' });
    const f = (await k('GET', '/api/forhold?' + OSLO)).data;
    assert.equal(f.observasjoner.stasjon.id, 'SN18700');
    assert.ok(f.observasjoner.punkter.length >= 24);
    assert.ok(f.kreditering.includes('frost'));
  } finally { await s.stopp() }
});

test('Storm med avtale: brukes gjennom grensesnittet, og feiler pent når den ikke svarer', async () => {
  const s = await startServer({ STORMGEO_URL: 'https://storm.eksempel.no/varsel', STORMGEO_NOKKEL: 'fiktiv' });
  try {
    const k = s.klient();
    await k('POST', '/api/oppsett', { brukernavn: 'kari', passord: 'hemmelig-passord' });
    const sm = (await k('GET', '/api/sammenligning?' + OSLO)).data;
    assert.equal(sm.utilgjengelige[0].aktiv, true);
    assert.ok(sm.utilgjengelige[0].tekst, 'feilen vises i stedet for Storm-tallene');
    assert.ok(!sm.kilder.some(x => x.id === 'storm'));
  } finally { await s.stopp() }
});

test('mine steder, nylige og søk', async () => {
  const s = await startServer();
  try {
    const k = s.klient();
    await k('POST', '/api/oppsett', { brukernavn: 'kari', passord: 'hemmelig-passord' });
    const treff = (await k('GET', '/api/steder/sok?q=Trond')).data.steder;
    assert.equal(treff[0].navn, 'Trondheim');
    const utland = (await k('GET', '/api/steder/sok?q=Paris&verden=1')).data.steder;
    assert.equal(utland[0].land, 'FR');
    const paris = (await k('POST', '/api/steder/mine', utland[0])).data.sted;
    assert.equal(paris.tz, 'Europe/Paris', 'tidssonen fylles inn');
    const tr = (await k('POST', '/api/steder/mine', treff[0])).data.sted;
    assert.equal(tr.hoyde, 15, 'høyden fra Kartverket');
    assert.equal((await k('PATCH', '/api/steder/mine/' + tr.id, { egetNavn: 'Hjemme' })).data.sted.navn, 'Hjemme');
    assert.deepEqual((await k('PUT', '/api/steder/mine/rekkefolge', { ider: [tr.id, paris.id] })).data.steder.map(x => x.id), [tr.id, paris.id]);
    const o = (await k('GET', '/api/steder/mine/oversikt')).data.steder;
    assert.equal(o.length, 2);
    assert.equal(o[0].dager.length, 3);
    assert.ok(o[0].nå.tekst);
    assert.equal((await k('DELETE', '/api/steder/mine/' + paris.id, {})).status, 200);
    assert.equal((await k('DELETE', '/api/steder/mine/' + paris.id, {})).status, 404);
    await k('POST', '/api/steder/nylige', utland[0]);
    assert.equal((await k('GET', '/api/steder/nylige')).data.steder[0].navn, 'Paris');
    assert.equal((await k('GET', '/api/meg')).data.bruker.valg.sisteSted.navn, 'Paris', 'siste sted huskes');
    const info = (await k('GET', '/api/steder/info?lat=48.8589&lon=2.32&tz=Europe/Paris')).data;
    assert.equal(info.hoydeKilde, 'MET Norway');
    // En annen bruker ser ikke Karis steder.
    await k('POST', '/api/admin/brukere', { brukernavn: 'ola', passord: 'hemmelig-passord' });
    const ola = s.klient();
    await ola('POST', '/api/logg-inn', { brukernavn: 'ola', passord: 'hemmelig-passord' });
    assert.deepEqual((await ola('GET', '/api/steder/mine')).data.steder, []);
  } finally { await s.stopp() }
});

test('statiske filer og sikkerhetshodene', async () => {
  const s = await startServer();
  try {
    const r = await fetch(s.base + '/');
    assert.equal(r.status, 200);
    assert.match(r.headers.get('content-security-policy'), /default-src 'self'/);
    assert.equal((await fetch(s.base + '/../server.js')).status, 404);
    assert.equal((await fetch(s.base + '/falsk-flis/3/4/2.svg')).headers.get('content-type'), 'image/svg+xml');
  } finally { await s.stopp() }
});

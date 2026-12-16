// Værappen i Apple-appen: /api/weather/… med samme JSON som Skjoldlab, mot den falske datakilden (TORDEN_DATA=falsk).
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { startServer } = require('./hjelp');
const { metToWmo, buildPentCompare, summarize, iconOf, wmoText, moonOf } = require('../src/vaerappen');

async function innlogget() {
  const s = await startServer();
  const k = s.klient();
  const r = await k('POST', '/api/oppsett', { brukernavn: 'eier', passord: 'hemmelig123', navn: 'Eier' });
  assert.equal(r.status, 200);
  return { s, k };
}

test('MET-symboler blir WMO-koder, og duskregn heter duskregn', () => {
  assert.equal(metToWmo('clearsky_day'), 0);
  assert.equal(metToWmo('partlycloudy_night'), 2);
  assert.equal(metToWmo('heavyrainandthunder'), 99);
  assert.equal(metToWmo('lightsnow'), 71);
  assert.equal(metToWmo('rainshowers_day'), 81);
  assert.equal(wmoText(53), 'Duskregn');
  assert.equal(iconOf(53), 'drizzle');
  assert.equal(moonOf(new Date(Date.UTC(2026, 0, 3, 10))).name, 'Fullmåne');
});

test('MET mot ECMWF: enighet etter snittavviket i makstemperatur', () => {
  const raw = (maks) => ({ daily: { time: ['2026-12-14', '2026-12-15'], temperature_2m_max: maks, temperature_2m_min: [0, 0], precipitation_sum: [0, 1], weather_code: [2, 61] }, hourly: { time: [] } });
  const c = buildPentCompare(raw([5, 6]), raw([5.5, 6.5]), '2026-12-14T10:00');
  assert.equal(c.agreement, 'good');
  assert.equal(c.days.length, 2);
  assert.equal(c.label, 'ECMWF');
  assert.ok(!JSON.stringify(c).match(/yr\.no|Storm|StormGeo|Pent \(/));
  assert.equal(buildPentCompare(raw([5, 6]), raw([9, 10]), '2026-12-14T10:00').agreement, 'bad');
});

test('Glimt · ukas vær: tall, råd og tre stemmer', () => {
  const dag = (i, max, mm, sun) => ({ date: `2026-12-${String(7 + i).padStart(2, '0')}`, max, min: max - 5, mm, sunH: sun, wind: 3, code: mm ? 61 : 1 });
  const raw = Array.from({ length: 14 }, (_, i) => dag(i, i < 7 ? 3 : 5, i === 9 ? 4 : 0, 2));
  const s = summarize(raw, 'ugle');
  assert.equal(s.tiles.length, 3);
  assert.equal(s.thisWeek.rainDays, 1);
  assert.match(s.text, /Snittet denne uka/);
  assert.match(summarize(raw, 'spire').text, /paraply/i);
});

test('værappen krever innlogging', async () => {
  const s = await startServer();
  try {
    const r = await s.klient()('GET', '/api/weather/full?place=oslo');
    assert.equal(r.status, 401);
  } finally { await s.stopp() }
});

test('/api/weather/full gir samme form som Skjoldlab, uten Yr-, Storm- eller Windy-navn', async () => {
  const { s, k } = await innlogget();
  try {
    const r = await k('GET', '/api/weather/full?place=oslo&source=met&compare=1');
    assert.equal(r.status, 200);
    const w = r.data;
    assert.equal(w.place.id, 'oslo');
    assert.equal(w.place.name, 'Oslo');
    for (const f of ['temp', 'feels', 'code', 'text', 'isDay', 'wind', 'humidity', 'pressure', 'pressureTrend', 'uv']) assert.ok(f in w.current, 'current.' + f);
    assert.ok(w.hours.length > 24, 'timene fra 24 timer tilbake');
    assert.ok(w.days.length >= 5);
    assert.ok(w.days.length <= 10);
    assert.equal(w.days[0].blocks2h.length, 12);
    assert.ok(Array.isArray(w.hours7) && w.hours7.length === 7 * 24);
    assert.equal(w.sunMoon.length, 7);
    assert.ok(w.moon && typeof w.moon.illum === 'number');
    assert.ok(w.compare && Array.isArray(w.compare.days) && w.compare.days.length > 0, 'compare med ECMWF');
    assert.ok(['good', 'mid', 'bad'].includes(w.compare.agreement));
    assert.equal(w.source, 'met+open-meteo');
    assert.equal(w.kildeUrl, 'https://api.met.no/');
    assert.ok(!('video' in w), 'ingen værvideo');
    assert.ok(w.ski && /Nordmarka/.test(w.ski.text), 'skiføre i desember');
    assert.doesNotMatch(JSON.stringify(w), /yr\.no|storm\.no|windy|StormGeo|NRK/i);

    const pos = await k('GET', '/api/weather/full?lat=60.39&lon=5.32&name=Bergen%20sentrum');
    assert.equal(pos.data.place.name, 'Bergen sentrum');
    const cmp = await k('GET', '/api/weather/compare?place=bergen');
    assert.equal(cmp.status, 200);
    assert.ok(cmp.data.days.length > 0 && 'ecmwf' in cmp.data.days[0]);
  } finally { await s.stopp() }
});

test('stedene: standard fire, søk, legg til, flytt og slett (lagres i Mine steder)', async () => {
  const { s, k } = await innlogget();
  try {
    let r = await k('GET', '/api/weather/places');
    assert.deepEqual(r.data.map(p => p.id), ['oslo', 'bergen', 'trondheim', 'tromso']);
    r = await k('GET', '/api/weather/places?q=Holmen');
    assert.equal(r.status, 200);
    assert.ok(r.data.length > 0 && r.data[0].sub !== undefined && r.data[0].source === 'kartverket');
    r = await k('GET', '/api/weather/places?q=Paris');
    assert.equal(r.data[0].name, 'Paris');
    assert.equal(r.data[0].source, 'open-meteo');

    r = await k('POST', '/api/weather/places', { name: 'Holmenkollen', region: 'Oslo', lat: 59.9637, lon: 10.6676 });
    assert.equal(r.status, 201);
    assert.equal(r.data.length, 5);
    assert.equal(r.data[4].name, 'Holmenkollen');
    const mine = await k('GET', '/api/steder/mine');
    assert.equal(mine.data.steder.length, 5, 'samme steder som Mine steder');

    // Dublett innenfor 0,01° gir listen uendret.
    r = await k('POST', '/api/weather/places', { name: 'Holmenkollen 2', lat: 59.965, lon: 10.668 });
    assert.equal(r.data.length, 5);

    const ids = r.data.map(p => p.id);
    r = await k('PUT', '/api/weather/places/order', { ids: [ids[4], 'oslo'] });
    assert.equal(r.data[0].name, 'Holmenkollen');
    assert.equal(r.data[1].name, 'Oslo');

    r = await k('DELETE', '/api/weather/places/oslo');
    assert.ok(!r.data.some(p => p.name === 'Oslo'));
    r = await k('DELETE', '/api/weather/places/' + encodeURIComponent(ids[4]));
    assert.equal(r.data.length, 3);

    // Værsiden for et lagret sted bruker stedets navn.
    const w = await k('GET', '/api/weather/full?place=' + encodeURIComponent(r.data[0].id));
    assert.equal(w.data.place.name, r.data[0].name);
  } finally { await s.stopp() }
});

test('Min posisjon, Rediger Vær, skiføret, ukas vær og appvalgene', async () => {
  const { s, k } = await innlogget();
  try {
    let r = await k('GET', '/api/weather/here?lat=59.9637&lon=10.6676&selLat=59.9139&selLon=10.7522');
    assert.equal(r.status, 200);
    assert.equal(r.data.label, 'MIN POSISJON');
    assert.equal(r.data.place.name, 'Holmenkollen');
    assert.ok(r.data.distanceKm > 2 && r.data.sameAsSelected === false);
    assert.equal((await k('GET', '/api/weather/here')).status, 400);

    r = await k('GET', '/api/weather/layout');
    assert.deepEqual(r.data.order, ['na', 'ski', 'timer', 'dager10', 'yrstorm', 'vind', 'mane', 'detaljer', 'glimtuka']);
    r = await k('PUT', '/api/weather/layout', { order: ['timer', 'na', 'ukjent'], hidden: ['mane'], ski: false, glimt: 'top' });
    assert.deepEqual(r.data.order, ['timer', 'na']);
    assert.deepEqual(r.data.hidden, ['mane']);
    assert.equal(r.data.ski, false);
    assert.equal(r.data.glimt, 'top');
    assert.equal((await k('PUT', '/api/weather/layout', { ski: 'ja' })).status, 400);
    const w = await k('GET', '/api/weather/full?place=oslo');
    assert.ok(!w.data.ski, 'skiføret er slått av');

    r = await k('GET', '/api/weather/ski');
    assert.equal(r.data.place.name, 'Nordmarka');
    assert.equal(typeof r.data.has, 'boolean');

    r = await k('GET', '/api/weather/week-summary?lat=59.9139&lon=10.7522&name=Oslo&char=ugle');
    assert.equal(r.status, 200);
    assert.equal(r.data.char, 'ugle');
    assert.equal(r.data.thisWeek.days.length, 7);
    assert.equal(r.data.lastWeek.days.length, 7);
    assert.equal(r.data.tiles.length, 3);
    assert.equal(r.data.engine, 'lokal');
    assert.equal((await k('PUT', '/api/weather/week-summary', { char: 'spire' })).data.char, 'spire');
    assert.equal((await k('GET', '/api/weather/week-summary?place=oslo')).data.char, 'spire');
    assert.equal((await k('PUT', '/api/weather/week-summary', { char: 'drage' })).status, 400);

    r = await k('PUT', '/api/me/layout', { vs_cmp_layout: '{"order":["hero"]}' });
    assert.equal(r.status, 200);
    assert.equal((await k('GET', '/api/me/layout')).data.vs_cmp_layout, '{"order":["hero"]}');
  } finally { await s.stopp() }
});

test('iNorden: MET i Norden og på Svalbard, Open-Meteo ellers', () => {
  const { iNorden } = require('../src/vaerappen');
  assert.equal(iNorden({ lat: 59.91, lon: 10.75 }), true); // Oslo
  assert.equal(iNorden({ lat: 58.94, lon: 11.17 }), true); // Strömstad
  assert.equal(iNorden({ lat: 69.65, lon: 18.96 }), true); // Tromsø
  assert.equal(iNorden({ lat: 78.22, lon: 15.65 }), true); // Longyearbyen
  assert.equal(iNorden({ lat: 51.51, lon: -0.13 }), false); // London
  assert.equal(iNorden({ lat: 48.85, lon: 2.35 }), false); // Paris
});

test('stedssøk: siste ord kan være landet («Stockholm sverige», «Paris, Frankrike»)', async () => {
  const { s, k } = await innlogget();
  try {
    let r = await k('GET', '/api/weather/places?q=' + encodeURIComponent('Stockholm sverige'));
    assert.equal(r.data[0].name, 'Stockholm');
    assert.ok(r.data.every(x => x.country !== 'Norge'));
    r = await k('GET', '/api/weather/places?q=' + encodeURIComponent('Paris, Frankrike'));
    assert.equal(r.data[0].name, 'Paris');
    r = await k('GET', '/api/weather/places?q=' + encodeURIComponent('Bergen norge'));
    assert.equal(r.data[0].name, 'Bergen');
  } finally { await s.stopp() }
});

test('solhøyden avgjør dag og natt for symboler uten _day/_night (regn kl. 19 i desember er natt)', () => {
  const { solHøyde } = require('../src/vaerappen');
  assert.ok(solHøyde(Date.parse('2026-12-16T18:00:00Z'), 59.91, 10.75) < -10);
  assert.ok(solHøyde(Date.parse('2026-12-16T11:00:00Z'), 59.91, 10.75) > 3);
  assert.ok(solHøyde(Date.parse('2026-06-21T21:30:00Z'), 69.65, 18.96) > 0, 'midnattssol i Tromsø');
});

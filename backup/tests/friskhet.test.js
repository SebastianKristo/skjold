// Friskhetsvakten (friskhet.js): grensene, varsel én gang i døgnet, og helse-pingen. Kjør:  node --test tests/
'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const lagFriskhet = require('../friskhet');

const T = 36e5;
function oppsett({ jobber, sist = {}, innst = {} }) {
  let nå = Date.UTC(2026, 11, 1, 12);
  const varsler = [], glemt = [], pinger = [];
  const f = lagFriskhet({
    jobber: () => jobber, innstillinger: () => innst, nå: () => nå,
    sisteOk: j => sist[j.id] || 0,
    varsle: (tittel, tekst, id) => varsler.push({ tittel, tekst, id }),
    glem: id => glemt.push(id),
    ping: url => { pinger.push(url); return Promise.resolve() },
  });
  return { f, varsler, glemt, pinger, gå: ms => { nå += ms }, nå: () => nå };
}

test('grensen følger planen, eller innstillingen', () => {
  const g = lagFriskhet.grenseTimer;
  assert.strictEqual(g({ schedule: { type: 'hourly' } }), 7);
  assert.strictEqual(g({ schedule: { type: '6h' } }), 12);
  assert.strictEqual(g({ schedule: { type: 'daily' } }), 36);
  assert.strictEqual(g({ schedule: { type: 'weekly' } }), 252);
  assert.strictEqual(g({}), 36);
  assert.strictEqual(g({ schedule: { type: 'daily' } }, 12), 12);
  assert.strictEqual(g({ schedule: { type: 'daily' } }, 0), 36);
});

test('utdatert jobb varsles én gang i døgnet, og glemmes når den er fersk igjen', () => {
  const jobb = { id: 'musikk', schedule: { type: 'daily' }, created: 1 };
  const o = oppsett({ jobber: [jobb] });
  const sist = o.nå() - 40 * T;
  // sisteOk gir 0: da regnes fra created (gammel), altså utdatert
  assert.ok(o.f.status('musikk'));
  const o2 = oppsett({ jobber: [jobb], sist: { musikk: sist } });
  assert.strictEqual(o2.f.tikk().length, 1);
  assert.strictEqual(o2.varsler.length, 1);
  assert.match(o2.varsler[0].tekst, /40 timer gammel \(grensen er 36\)/);
  o2.gå(11 * 60e3); o2.f.tikk();
  assert.strictEqual(o2.varsler.length, 1, 'ikke igjen samme døgn');
  o2.gå(24 * T); o2.f.tikk();
  assert.strictEqual(o2.varsler.length, 2, 'igjen etter et døgn');
});

test('fersk jobb, ny jobb, jobb av og blokkert jobb varsles ikke', () => {
  const nå = Date.UTC(2026, 11, 1, 12);
  const jobber = [
    { id: 'fersk', schedule: { type: 'daily' }, created: 1 },
    { id: 'ny', schedule: { type: 'daily' }, created: nå - 2 * T },
    { id: 'av', schedule: { type: 'daily' }, created: 1, enabled: false },
    { id: 'blokkert', schedule: { type: 'daily' }, created: 1, blokkert: { at: 1 } },
    { id: 'kryss', schedule: { type: 'daily' }, created: 1, fraKryss: true },
  ];
  const o = oppsett({ jobber, sist: { fersk: nå - 3 * T } });
  assert.deepStrictEqual(o.f.tikk(), []);
  assert.strictEqual(o.varsler.length, 0);
});

test('helse-pingen går bare når alt er ferskt og ingen jobb feilet', async () => {
  const nå = Date.UTC(2026, 11, 1, 12);
  const jobb = { id: 'a', schedule: { type: 'daily' }, created: 1, last: { status: 'ok' } };
  const o = oppsett({ jobber: [jobb], sist: { a: nå - T }, innst: { helsePingUrl: 'https://status.eksempel.no/api/push/x' } });
  o.f.tikk(); await new Promise(r => setImmediate(r));
  assert.deepStrictEqual(o.pinger, ['https://status.eksempel.no/api/push/x']);
  // Hvert 10. minutt, ikke oftere
  o.gå(60e3); o.f.tikk(); await new Promise(r => setImmediate(r));
  assert.strictEqual(o.pinger.length, 1);
  // Feilet sist: ingen ping
  jobb.last = { status: 'fail' }; o.gå(10 * 60e3); o.f.tikk(); await new Promise(r => setImmediate(r));
  assert.strictEqual(o.pinger.length, 1);
  // Utdatert: ingen ping, og varsel
  jobb.last = { status: 'ok' }; o.gå(40 * T); o.f.tikk(); await new Promise(r => setImmediate(r));
  assert.strictEqual(o.pinger.length, 1);
  assert.strictEqual(o.varsler.length, 1);
});

test('glemmer varselet når jobben er fersk igjen, så neste gang varsles med en gang', () => {
  const nå = Date.UTC(2026, 11, 1, 12), sist = { a: nå - 40 * T };
  const o = oppsett({ jobber: [{ id: 'a', schedule: { type: 'daily' }, created: 1 }], sist });
  o.f.tikk(); assert.strictEqual(o.varsler.length, 1);
  sist.a = nå; o.gå(11 * 60e3); o.f.tikk();
  assert.deepStrictEqual(o.glemt, ['a']);
  o.gå(40 * T); o.f.tikk();
  assert.strictEqual(o.varsler.length, 2);
});

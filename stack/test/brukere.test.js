'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');
const { createBrukere, lesStandardValg } = require('../brukere');

const eierSider = { Hjem: [[{ id: 'a', type: 'dns', title: 'DNS' }], [], []], Media: [[{ id: 'b', type: 'releases', title: 'R', opts: { url: '${SONARR_API_URL}', key: '${SONARR_KEY}' } }], [], []] };
function oppsett() {
  const kv = { 'labdeck-v4': JSON.stringify(eierSider), 'labdeck-theme': '2' };
  const b = createBrukere({ dataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'stack-b-')), eierKv: () => kv,
    lagreEierKv: (k, v) => { kv[k] = v }, eier: () => ({ sub: 'sub_eier', email: 'eier@eksempel.no', name: 'Eier' }),
    standardValg: { dns: { url: '${DNS_URL}', key: '${DNS_PASSWORD}' } } });
  const eier = b.hvem({ sub: 'sub_eier', email: 'eier@eksempel.no', name: 'Eier' });
  const rune = b.hvem({ sub: 'sub_rune', email: 'rune@eksempel.no', name: 'Rune' });
  return { b, kv, eier, rune };
}
const masked = () => ({ DNS_URL: '${DNS_URL}', DNS_PASSWORD: '${DNS_PASSWORD}', SONARR_KEY: '${SONARR_KEY}', SONARR_API_URL: '${SONARR_API_URL}' });
const sider = kv => JSON.parse(kv['labdeck-v4']);

test('eieren er eieren, også uten innlogging på hjemmenettet', () => {
  const { b, eier, rune } = oppsett();
  assert.equal(eier.eier, true); assert.equal(rune.eier, false);
  assert.equal(b.hvem(null, true).eier, true);
  assert.equal(b.hvem(null, false), null);
});

test('ny bruker får sin egen side og ingen hemmeligheter', () => {
  const { b, rune } = oppsett();
  const kv = b.kvFor(rune, masked);
  assert.deepEqual(Object.keys(sider(kv)), ['Hjem']);
  assert.deepEqual(JSON.parse(kv['labdeck-secrets']), {});
  assert.equal(JSON.parse(kv['labdeck-discover']).auto, false);
  assert.equal(kv['labdeck-theme'], undefined, 'ikke eierens innstillinger');
});

test('egne sider er private', () => {
  const { b, kv, eier, rune } = oppsett();
  b.lagre(rune, 'labdeck-v4', JSON.stringify({ Hjem: [[], [], []], Runes: [[{ id: 'x', type: 'search' }], [], []] }));
  assert.deepEqual(Object.keys(sider(b.kvFor(rune, masked))), ['Hjem', 'Runes']);
  assert.deepEqual(Object.keys(sider(b.kvFor(eier, masked))), ['Hjem', 'Media']);
  assert.deepEqual(Object.keys(sider(kv)), ['Hjem', 'Media']);
});

test('delt fane vises hos mottakeren, og hemmelighetene i den kan brukes', () => {
  const { b, eier, rune } = oppsett();
  assert.equal(b.kanBruke(rune, '${DNS_URL}/api'), false);
  b.del(eier, 'Hjem', { 'rune@eksempel.no': 'se' });
  const kv = b.kvFor(rune, masked);
  assert.ok(sider(kv)['Hjem · Eier']);
  assert.deepEqual(Object.keys(JSON.parse(kv['labdeck-secrets'])).sort(), ['DNS_PASSWORD', 'DNS_URL']);
  assert.equal(b.kanBruke(rune, '${DNS_URL}/api', '{"Authorization":"${DNS_PASSWORD}"}'), true);
  assert.equal(b.kanBruke(rune, '${SONARR_KEY}'), false, 'ikke fra faner som ikke er delt');
  assert.equal(b.kanBruke(rune, 'http://192.168.1.20:8080'), true, 'vanlige adresser uten hemmeligheter');
  assert.equal(b.kanBruke(eier, '${SONARR_KEY}'), true);
});

test('«kan se»: endringer lagres ikke; «kan endre»: endringer går til eieren', () => {
  const { b, kv, eier, rune } = oppsett();
  b.del(eier, 'Media', { 'rune@eksempel.no': 'se' });
  const mine = sider(b.kvFor(rune, masked));
  mine['Media · Eier'][1].push({ id: 'n', type: 'search' });
  assert.deepEqual(b.lagre(rune, 'labdeck-v4', JSON.stringify(mine)).ignorert, ['Media · Eier']);
  assert.equal(sider(kv).Media[1].length, 0);
  assert.equal(sider(b.kvFor(rune, masked))['Media · Eier'][1].length, 0);

  b.del(eier, 'Media', { 'rune@eksempel.no': 'endre' });
  assert.equal(b.lagre(rune, 'labdeck-v4', JSON.stringify(mine)).ignorert, undefined);
  assert.equal(sider(kv).Media[1].length, 1);
  // Den delte fanen lagres ikke som Runes egen
  const runesEgne = sider(b.kvFor({ ...rune, email: '' }, masked));
  assert.deepEqual(Object.keys(runesEgne), ['Hjem']);
});

test('ny delt side og omdøping flytter delingen', () => {
  const { b, kv, eier, rune } = oppsett();
  assert.equal(b.nyDelt(eier, 'Familie', { 'rune@eksempel.no': 'endre' }).ok, true);
  assert.ok(sider(kv).Familie);
  assert.ok(sider(b.kvFor(rune, masked))['Familie · Eier']);
  const s = sider(kv); s['Felles'] = s.Familie; delete s.Familie;
  b.lagre(eier, 'labdeck-v4', JSON.stringify(s));
  assert.deepEqual(b.meg(eier).delt, { Felles: { 'rune@eksempel.no': 'endre' } });
  assert.ok(sider(b.kvFor(rune, masked))['Felles · Eier']);
  // Slettet fane: delingen forsvinner
  delete s.Felles; b.lagre(eier, 'labdeck-v4', JSON.stringify(s));
  assert.deepEqual(b.meg(eier).delt, {});
});

test('bare eieren kan endre hemmelighetene, og personer lister kjente kontoer', () => {
  const { b, eier, rune } = oppsett();
  assert.equal(b.lagre(rune, 'labdeck-secrets', '{}').ok, false);
  b.kvFor(rune, masked);
  assert.deepEqual(b.personer(eier).map(p => p.epost), ['rune@eksempel.no']);
  assert.deepEqual(b.personer(rune, [{ email: 'anne@eksempel.no' }]).map(p => p.epost), ['eier@eksempel.no', 'anne@eksempel.no']);
});

test('standardverdiene for widgetene leses fra index.html', () => {
  const o = lesStandardValg(fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8'));
  assert.equal(o.dns.url, '${DNS_URL}');
});

test('profilbildet fra Skjold-kontoen følger med, bare https', () => {
  const { b } = oppsett();
  const u = b.hvem({ sub: 'sub_rune', email: 'rune@eksempel.no', name: 'Rune', picture: 'https://hjem.skjold-lab.com/oauth/bilde/x?v=1' });
  assert.equal(b.meg(u).bilde, 'https://hjem.skjold-lab.com/oauth/bilde/x?v=1');
  assert.equal(b.meg(b.hvem({ sub: 'sub_rune', email: 'rune@eksempel.no', picture: 'javascript:alert(1)' })).bilde, '');
});

test('«kan endre» gir ikke flere av eierens hemmeligheter', () => {
  const { b, kv, eier, rune } = oppsett();
  b.del(eier, 'Hjem', { 'rune@eksempel.no': 'endre' });
  const mine = sider(b.kvFor(rune, masked));
  mine['Hjem · Eier'][1].push({ id: 'n', type: 'releases', opts: { key: '${SONARR_KEY}' } });
  assert.deepEqual(b.lagre(rune, 'labdeck-v4', JSON.stringify(mine)).ignorert, ['Hjem · Eier']);
  assert.equal(b.kanBruke(rune, '${SONARR_KEY}'), false);
  assert.equal(sider(kv).Hjem[1].length, 0);
  // Vanlige endringer uten nye hemmeligheter lagres fortsatt
  const mine2 = sider(b.kvFor(rune, masked));
  mine2['Hjem · Eier'][1].push({ id: 'm', type: 'search' });
  assert.equal(b.lagre(rune, 'labdeck-v4', JSON.stringify(mine2)).ignorert, undefined);
});

test('vertene en mottaker kan nå: hemmelighetene bare til sine egne verter', () => {
  const { b, eier, rune } = oppsett();
  const verdier = { DNS_URL: 'http://192.168.1.20/admin', DNS_PASSWORD: 'hemmelig', SONARR_API_URL: 'http://192.168.1.21:8989', SONARR_KEY: 'k' };
  const sub = s => String(s).replace(/\$\{(\w+)\}/g, (_, n) => verdier[n] || '');
  assert.equal(b.verter(eier, sub), null, 'eieren når alt');
  assert.equal(b.verter(rune, sub).hemmelig.size, 0, 'ingenting uten delte faner');
  b.del(eier, 'Hjem', { 'rune@eksempel.no': 'se' });
  b.del(eier, 'Media', { 'rune@eksempel.no': 'endre' });
  const v = b.verter(rune, sub);
  assert.ok(v.hemmelig.has('192.168.1.20'), 'DNS_URL fra standardverdiene til dns-widgeten');
  assert.ok(v.hemmelig.has('192.168.1.21:8989'), 'SONARR_API_URL fra fanen');
  assert.ok(!v.hemmelig.has('hemmelig'), 'passord er ikke verter');
});

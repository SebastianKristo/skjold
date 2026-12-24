import test from 'node:test';
import assert from 'node:assert/strict';
import { AUTH, bindEldre, kontoId, lagreLokalt, lesOmråde, rader, sammeØkt, tomtOmråde, harSider } from '../src/kontolager.mjs';

const server = 'https://notat.eksempel.no';
const person = { id: 1, email: 'bruker@example.org' };
const auth = { token: 'a', email: person.email };
const ny = { ...auth, konto: kontoId(server, person) };
const data = { pages: { a: { title: 'Kladd' } } };
function lager() {
  const m = new Map();
  return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) };
}

test('samme konto har stabile nøkler, andre kontoer og servere får egne', () => {
  const l = lager();
  const a = lesOmråde(l, ny);
  assert.equal(ny.konto, kontoId(server + '/', { ...person, email: person.email.toUpperCase() }));
  for (const navn of ['marg:v1', 'marg:usynket', 'marg:faner', 'marg:samtaler', 'marg:sharedSeen']) {
    l.setItem(a.nøkkel(navn), JSON.stringify(data));
    for (const konto of [kontoId(server, { ...person, id: 2 }), kontoId(server + '/annen', person),
      kontoId('https://annen.eksempel.no', person)]) {
      assert.equal(l.getItem(lesOmråde(l, { ...ny, konto }).nøkkel(navn)), null);
    }
  }
  assert.deepEqual(lesOmråde(l, { ...ny, token: 'b' }).data, data);
});

test('en utlogget kopi blir ikke tatt over ved ny innlogging', () => {
  const l = lager();
  l.setItem('marg:v1', JSON.stringify(data));
  l.setItem('marg:usynket', '1');
  assert.equal(lesOmråde(l, {}).data, null);
  assert.equal(lesOmråde(l, ny).data, null);
  assert.equal(l.getItem(lesOmråde(l, ny).nøkkel('marg:usynket')), null);
  assert.equal(l.getItem('marg:v1'), JSON.stringify(data));
});

test('eldre aktiv økt beholder kladden også etter ny innlogging med bekreftet konto', () => {
  const l = lager();
  l.setItem(AUTH, JSON.stringify(auth));
  l.setItem('marg:v1', JSON.stringify(data));
  l.setItem('marg:usynket', '1');
  assert.deepEqual(lesOmråde(l, auth).data, data);
  bindEldre(l, auth, server, { ...person, email: 'annen@example.org' });
  assert.equal(lesOmråde(l, ny).data, null);
  bindEldre(l, auth, server, person);
  assert.deepEqual(lesOmråde(l, ny).data, data);
  assert.equal(l.getItem(lesOmråde(l, ny).nøkkel('marg:usynket')), '1');
});

test('svar fra gammel økt kan ikke knytte data til en ny bruker', () => {
  const l = lager();
  l.setItem(AUTH, JSON.stringify({ ...auth, token: 'b' }));
  assert.equal(sammeØkt(l, auth.token), false);
  bindEldre(l, auth, server, person);
  assert.notEqual(lesOmråde(l, ny).nøkkel('marg:v1'), 'marg:v1');
});

test('full lagring gir feil og siste lesbare kopi beholdes til nytt forsøk', () => {
  const l = lager();
  const k = lesOmråde(l, ny).nøkkel('marg:v1');
  assert.ok(lagreLokalt(l, k, data));
  const full = { ...l, setItem() { throw new Error('Fullt'); } };
  assert.equal(lagreLokalt(full, k, { pages: {} }), false);
  assert.deepEqual(lesOmråde(l, ny).data, data);
  assert.ok(lagreLokalt(l, k, { pages: {} }));
  assert.deepEqual(lesOmråde(l, ny).data, { pages: {} });
});

test('skadet kopi blir ikke tolket som et tomt arbeidsområde', () => {
  const l = lager();
  const k = lesOmråde(l, ny).nøkkel('marg:v1');
  for (const rå of ['{', 'null', '{}', '{"pages":[]}']) {
    l.setItem(k, rå);
    assert.throws(() => lesOmråde(l, ny));
    assert.equal(l.getItem(k), rå);
  }
});

test('ny konto uten notater får et tomt arbeidsområde med rader som liste', () => {
  const tomt = tomtOmråde();
  assert.deepEqual(tomt, { pages: {}, rows: [], recent: [], priv: [] });
  assert.deepEqual(rader(tomt).map(r => r), []);
  assert.notEqual(tomtOmråde(), tomt);
});

test('rader med feil form gir tom liste i stedet for krasj', () => {
  assert.deepEqual(rader({ rows: {} }), []);
  assert.deepEqual(rader({}), []);
  assert.deepEqual(rader(null), []);
  assert.deepEqual(rader({ rows: [{ id: 1 }] }), [{ id: 1 }]);
});

test('et område uten sider regnes som tomt, så appen starter med eksempelsidene i stedet for å krasje', () => {
  assert.equal(harSider(tomtOmråde()), false);
  assert.equal(harSider(null), false);
  assert.equal(harSider(undefined), false);
  assert.equal(harSider({ pages: null }), false);
  assert.equal(harSider({ pages: { a: { title: 'Notat' } } }), true);
});

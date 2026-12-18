import test from 'node:test';
import assert from 'node:assert/strict';
import { applyChange, emptyHistory, historyKey, historyOf } from '../src/searchHistory.ts';

test('historikk skiller brukere og servere, også ved samme bruker-id', () => {
  const a = historyKey('https://music.example.org', 1);
  assert.match(a, /^[a-zA-Z0-9._-]+$/);
  assert.notEqual(a, historyKey('https://music.example.org', 2));
  assert.notEqual(a, historyKey('https://other.example.org', 1));
});

test('enheten kan legge egne endringer på mobilens nyere historikk', () => {
  const mobile = applyChange(emptyHistory(), { query: 'Jazz' });
  const web = applyChange(mobile, { query: ' Rock ' });
  assert.deepEqual(web.queries, ['Rock', 'Jazz']);
  assert.deepEqual(applyChange(web, { query: 'JAZZ' }).queries, ['JAZZ', 'Rock']);
  assert.deepEqual(applyChange(web, { query: 'jazz', remove: true }).queries, ['Rock']);
});

test('sletting av treff gjelder kun riktig type, tømming gjelder begge lister', () => {
  const song = { kind: 'song', id: '1', title: 'Pop' } as const;
  const album = { ...song, kind: 'album' } as const;
  const list = historyOf({ items: [album, song, null, {}], queries: ['Pop', false] });
  assert.deepEqual(applyChange(list, { item: song, remove: true }), { items: [album], queries: ['Pop'] });
  assert.deepEqual(applyChange(list, { clear: true }), emptyHistory());
  assert.deepEqual(applyChange(list, { item: song }).items, [song, album]);
});

test('behold de 15 nyeste søkeordene og 12 siste treffene', () => {
  let h = emptyHistory();
  for (let i = 0; i < 20; i++) {
    h = applyChange(h, { query: String(i) });
    h = applyChange(h, { item: { kind: 'artist', id: String(i), title: String(i) } });
  }
  assert.equal(h.items.length, 12);
  assert.equal(h.queries.length, 15);
  assert.equal(h.items[0].id, '19');
  assert.equal(h.queries[14], '5');
});

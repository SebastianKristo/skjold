'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { tolkUrler, lagTenkeDeler, gjettEvner } = require('../src/ollama');
const { ryddTittel, midlertidigTittel } = require('../src/app');
const { fraOpenAi } = require('../src/v1');

test('Ollama-adresser: komma, mellomrom, uten skjema og duplikater', () => {
  assert.deepEqual(tolkUrler('192.168.1.20:11434, http://192.168.1.21:11434/ ,http://192.168.1.20:11434'), ['http://192.168.1.20:11434', 'http://192.168.1.21:11434']);
  assert.deepEqual(tolkUrler('ftp://x, javascript:alert(1), http://bruker:pw@vert:11434'), []);
  assert.deepEqual(tolkUrler(''), []);
});

test('<think> deles fra svaret også når merkene kommer i biter', () => {
  const tekst = '  <think>\nJeg tenker.\n</think>\n\nSvaret.';
  for (const str of [1, 2, 3, 5, 7, 100]) {
    const del = lagTenkeDeler(); let inn = '', tenk = '';
    for (let i = 0; i < tekst.length; i += str) { const d = del(tekst.slice(i, i + str)); inn += d.innhold; tenk += d.tenking }
    const s = del('', true); inn += s.innhold; tenk += s.tenking;
    assert.equal(inn, 'Svaret.', 'bitstørrelse ' + str);
    assert.equal(tenk.trim(), 'Jeg tenker.');
  }
  const vanlig = lagTenkeDeler();
  assert.equal(vanlig('Hei <think> er bare tekst').innhold, 'Hei <think> er bare tekst');
  const kort = lagTenkeDeler();
  assert.equal(kort('<').innhold, '');
  assert.equal(kort('', true).innhold, '<');
});

test('titler ryddes', () => {
  assert.equal(ryddTittel('"Fibonacci i Python."'), 'Fibonacci i Python');
  assert.equal(ryddTittel('<think>hmm</think>\nTittel: **Reise til Bergen**\nmer tekst'), 'Reise til Bergen');
  assert.ok(ryddTittel('a'.repeat(100)).length <= 60);
  assert.equal(midlertidigTittel(''), 'Ny samtale');
  assert.equal(midlertidigTittel('Hei der'), 'Hei der');
});

test('evner gjettes for eldre Ollama', () => {
  assert.ok(gjettEvner('llava:7b').includes('vision'));
  assert.ok(gjettEvner('qwen3:8b').includes('thinking'));
  assert.deepEqual(gjettEvner('nomic-embed-text'), ['embedding']);
});

test('OpenAI-innhold med tekst og bilder', () => {
  const r = fraOpenAi([{ type: 'text', text: 'Hva er dette?' }, { type: 'image_url', image_url: { url: 'data:image/png;base64,QUJD' } }, { type: 'image_url', image_url: { url: 'https://eksempel.no/bilde.png' } }]);
  assert.deepEqual(r, { tekst: 'Hva er dette?', bilder: ['QUJD'] });
});

test('appvelgeren: Glimt, Lab og Kalender står i lista; Kalender faller tilbake til {lab}/kalender/', () => {
  const { byggListe } = require('../src/appvelger');
  const app = (l, id) => l.apps.find(a => a.id === id);
  const lab = { server_id: 'srv_l', kind: 'skjold-lab', urls: { remote: 'https://lab.eksempel.no', local: [] } };
  const kal = { server_id: 'srv_k', kind: 'skjold-kalender', urls: { remote: 'https://kalender.eksempel.no/kalender/', local: [] } };
  const glimt = { server_id: 'srv_g', kind: 'skjold-glimt', urls: { remote: '', local: ['http://192.168.1.20:8686'] } };
  const ider = byggListe('glimt', null, []).apps.map(a => a.id);
  for (const id of ['glimt', 'lab', 'kalender']) assert.ok(ider.includes(id), id);
  const l = byggListe('glimt', 'https://hjem.eksempel.no', [lab, kal, glimt]);
  assert.equal(app(l, 'kalender').url, 'https://kalender.eksempel.no/kalender');
  assert.equal(app(l, 'lab').url, 'https://lab.eksempel.no');
  assert.equal(app(l, 'glimt').url, '/');
  // Kalender er slått av som egen tjeneste i Skjoldlab: den ligger fortsatt på Lab-serveren.
  assert.equal(app(byggListe('glimt', 'https://hjem.eksempel.no', [lab]), 'kalender').url, 'https://lab.eksempel.no/kalender/');
  assert.equal(app(byggListe('glimt', 'https://hjem.eksempel.no', []), 'kalender').url, null);
});

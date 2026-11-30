'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const { fraAnnenSide, tryggSti } = require('../kryss');

const req = (headers) => ({ headers: { host: '192.168.1.20:7575', ...headers } });

test('CSRF: kall fra andre nettsider avvises, Stack selv, apper og bokmerker slipper gjennom', () => {
  assert.equal(fraAnnenSide(req({ 'sec-fetch-site': 'cross-site' })), true);
  assert.equal(fraAnnenSide(req({ 'sec-fetch-site': 'same-site' })), true);
  assert.equal(fraAnnenSide(req({ origin: 'https://ond.example' })), true);
  assert.equal(fraAnnenSide(req({ origin: 'null' })), true);
  assert.equal(fraAnnenSide(req({ 'sec-fetch-site': 'same-origin', origin: 'http://192.168.1.20:7575' })), false);
  assert.equal(fraAnnenSide(req({ 'sec-fetch-site': 'none' })), false);
  assert.equal(fraAnnenSide(req({})), false);
  assert.equal(fraAnnenSide({ headers: { host: 'intern:7575', 'x-forwarded-host': 'stack.skjold-lab.com', origin: 'https://stack.skjold-lab.com' } }), false);
});

test('tilbake etter innlogging: bare stier her', () => {
  assert.equal(tryggSti('/widgets?x=1'), '/widgets?x=1');
  assert.equal(tryggSti('//ond.example'), '/');
  assert.equal(tryggSti('/\\ond.example'), '/');
  assert.equal(tryggSti('https://ond.example'), '/');
});

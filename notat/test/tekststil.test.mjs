import test from 'node:test';
import assert from 'node:assert/strict';
import { harStil, stilHtml, veksleStil, stilerVed } from '../src/tekststil.mjs';

const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');

test('fet, kursiv og understreket blir HTML', () => {
  assert.equal(stilHtml('Hei **du** og *deg* og ++dem++', esc), 'Hei <strong>du</strong> og <em>deg</em> og <u>dem</u>');
  assert.equal(stilHtml('**fet *og kursiv***', esc), '<strong>fet <em>og kursiv</em></strong>');
});

test('matte, kode og løse tegn er vanlig tekst', () => {
  for (const t of ['2*3*4', 'x**2 + y**2', 'C++ og C++', '* punkt', 'a * b * c', '** ikke **']) {
    assert.equal(harStil(t), false, t);
    assert.equal(stilHtml(t, esc), esc(t));
  }
});

test('teksten mellom merkene escapes', () => {
  assert.equal(stilHtml('**<b>**', esc), '<strong>&lt;b></strong>');
});

test('veksler stil på og av for en markering', () => {
  const p = veksleStil('Hei du', 4, 6, 'fet');
  assert.deepEqual(p, { tekst: 'Hei **du**', start: 6, slutt: 8 });
  assert.deepEqual(veksleStil(p.tekst, p.start, p.slutt, 'fet'), { tekst: 'Hei du', start: 4, slutt: 6 });
  assert.deepEqual(veksleStil('Hei du ', 4, 7, 'kursiv'), { tekst: 'Hei *du* ', start: 5, slutt: 7 });
  assert.deepEqual(veksleStil('a  b', 2, 2, 'understrek'), { tekst: 'a ++++ b', start: 4, slutt: 4 });
});

test('uten markering gjelder det ordet markøren står i', () => {
  const p = veksleStil('Hei verden', 6, 6, 'fet');
  assert.deepEqual(p, { tekst: 'Hei **verden**', start: 6, slutt: 12 });
  assert.equal(veksleStil(p.tekst, 9, 9, 'fet').tekst, 'Hei verden');
});

test('kursiv fjerner ikke fet', () => {
  assert.equal(veksleStil('**du**', 2, 4, 'kursiv').tekst, '***du***');
});

test('finner stilene ved markøren', () => {
  assert.deepEqual([...stilerVed('a **fet** b', 5)], ['fet']);
  assert.equal(stilerVed('a **fet** b', 0).size, 0);
});

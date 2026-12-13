import { test } from 'node:test';
import assert from 'node:assert/strict';
import { feltFor, nyttSteg, feltEtterSteg, PAUSE_MS, MAKS_MS } from '../src/angre.mjs';

// Spiller av en rekke tilstander (tittel og blokker) slik effekten i App.jsx gjør, og gir angrestabelen.
function spill(tilstander, tider) {
  let forrige = tilstander[0], steg = null; const stabel = [];
  for (let i = 1; i < tilstander.length; i++) {
    const naa = tilstander[i], r = nyttSteg(steg, forrige, naa, tider[i]);
    if (r.nytt) stabel.push(forrige);
    steg = r.steg; forrige = naa;
  }
  return { stabel, siste: forrige };
}
const side = (title, ...tekster) => ({ title, blocks: tekster.map((t, i) => ({ id: 'b' + i, type: 'p', text: t })) });
// Bygger tilstandene tegn for tegn, med de samme blokkobjektene der ingenting er endret (som i appen)
function skriv(start, felt, tekst, tilstander) {
  let s = start;
  for (const c of tekst) {
    s = felt === 'tittel' ? { ...s, title: s.title + c } : { ...s, blocks: s.blocks.map(b => b.id === felt ? { ...b, text: b.text + c } : b) };
    tilstander.push(s);
  }
  return s;
}

test('feltFor: tittel, én blokk, flere blokker og ingen endring', () => {
  const a = side('', 'x'), b = { ...a, title: 'H' };
  assert.equal(feltFor(a, b), 'tittel');
  const c = { ...a, blocks: [{ ...a.blocks[0], text: 'xy' }] };
  assert.equal(feltFor(a, c), 'b0');
  assert.equal(feltFor(a, { ...a, blocks: [...a.blocks, { id: 'b1', text: '' }] }), 'blokker');
  assert.equal(feltFor(a, { ...a }), null);
});

// Feilen fra eieren: ny side, tittelen «Hei sann he», Enter, «Hei på deg», Enter, alt i ett strekk.
// Før: ett angresteg (den tomme siden), så ett trykk på angre tømte hele siden.
test('ny side skrevet i ett strekk: ett trykk på angre tømmer ikke siden', () => {
  const t = [side('', '')], tider = [0];
  let s = skriv(t[0], 'tittel', 'Hei sann he', t);
  s = { ...s, blocks: [s.blocks[0]] }; // Enter i tittelen flytter markøren til blokken (ingen endring i data)
  s = skriv(s, 'b0', 'Hei på deg', t);
  s = { ...s, blocks: [...s.blocks, { id: 'b1', type: 'p', text: '' }] }; t.push(s); // Enter: ny blokk
  while (tider.length < t.length) tider.push(tider.length * 120); // 120 ms mellom hvert tegn, ingen pauser
  const { stabel, siste } = spill(t, tider);
  assert.equal(siste.title, 'Hei sann he');
  const etterEttTrykk = stabel[stabel.length - 1];
  assert.equal(etterEttTrykk.title, 'Hei sann he', 'tittelen er der fortsatt');
  assert.equal(etterEttTrykk.blocks[0].text, 'Hei på deg', 'blokken er der fortsatt');
  assert.equal(etterEttTrykk.blocks.length, 1, 'bare den nye tomme blokken er angret');
  // Trykk for trykk: ny blokk, teksten i blokken, tittelen
  assert.equal(stabel.length, 3);
  assert.deepEqual(stabel.map(x => [x.title, x.blocks.map(b => b.text)]), [['', ['']], ['Hei sann he', ['']], ['Hei sann he', ['Hei på deg']]]);
});

test('pause og langt steg deler skrivingen i én blokk', () => {
  const t = [side('T', '')], tider = [0];
  skriv(t[0], 'b0', 'abc', t); tider.push(100, 200, 300);
  skriv(t[t.length - 1], 'b0', 'd', t); tider.push(300 + PAUSE_MS + 1);
  assert.equal(spill(t, tider).stabel.length, 2);
  const u = [side('T', '')], ut = [0];
  skriv(u[0], 'b0', 'x'.repeat(60), u); for (let i = 1; i < u.length; i++) ut.push(i * 100);   // 6 s uten pause
  assert.equal(spill(u, ut).stabel.length, Math.ceil(6000 / MAKS_MS));
});

test('feltEtterSteg: markøren blir i blokken, ellers blokken foran, ellers tittelen', () => {
  const gamle = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  assert.equal(feltEtterSteg('b', gamle, gamle), 'b');
  assert.equal(feltEtterSteg('c', gamle, [{ id: 'a' }, { id: 'b' }]), 'b');
  assert.equal(feltEtterSteg('a', gamle, [{ id: 'b' }]), 'tittel');
  assert.equal(feltEtterSteg(null, gamle, gamle), 'tittel');
});

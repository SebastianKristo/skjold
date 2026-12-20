import test from 'node:test';
import assert from 'node:assert/strict';
import { oversikt, semester, velgSemester } from '../src/skole.mjs';

test('semester følger lokalt halvår', () => {
  assert.equal(semester(new Date(2027,5,30)), 'Vår 2027');
  assert.equal(semester(new Date(2027,6,1)), 'Høst 2027');
});

test('frister per fag eller semester sorteres og utelater ferdige og slettede sider', () => {
  const fag = { parent:'skole', skole:{ type:'fag' } };
  const øving = { parent:'a', skole:{ type:'øving', frist:'2027-02-01' } };
  const { fag: ids, frister, iFag } = oversikt({
    a:fag, b:fag, x:{...fag,parent:'annen'}, y:{...fag,arkivert:true},
    oppgave:øving, slettet:{...øving,trashed:true}, arkiv:{...øving,arkivert:true},
    ferdig:{...øving,skole:{...øving.skole,ferdig:true}},
    notat:{parent:'b',skole:{type:'forelesning'}},
    prøve:{parent:'b',skole:{type:'eksamen',frist:'2027-01-15'}}
  }, 'skole');
  assert.deepEqual(ids,['a','b']);
  assert.deepEqual(iFag('a'),['oppgave','ferdig']);
  assert.deepEqual(frister(['a']),['oppgave']);
  assert.deepEqual(frister(ids),['prøve','oppgave']);
});

test('åpner semester med fag på en ny enhet, men respekterer manuelt valg', () => {
  const nå = 'Høst 2026', vår = 'Vår 2027', liste = [nå, vår];
  assert.equal(velgSemester(liste, '', new Set([vår]), nå), vår);
  assert.equal(velgSemester(liste, nå, new Set([vår]), nå), nå);
  assert.equal(velgSemester(liste, '', new Set(liste), nå), nå);
  assert.equal(velgSemester([], '', new Set(liste), nå), undefined);
});

import { kapittel, startblokker } from '../src/skole.mjs';
import { segments } from '../src/columns.js';

test('forelesning har redigerbare kapitler med egne kolonner og unike blokker', () => {
  let i = 0;
  const uid = () => String(++i);
  const ark = [...startblokker('forelesning',uid), ...kapittel(uid,2)];
  const grupper = segments(ark).filter(s => s.kind === 'cols');
  assert.equal(grupper.length,2);
  assert.deepEqual(grupper[0].widths,[.35,.65]);
  assert.equal(new Set(ark.map(b => b.id)).size,ark.length);
  assert.equal(startblokker('notat',uid)[0].text,'');
});

import { fremdrift, skoledager } from '../src/skole.mjs';
test('fremdrift teller øvinger og eksamener, ikke notater', () => {
  const pages = {a:{skole:{type:'øving',ferdig:true}}, b:{skole:{type:'eksamen'}}, c:{skole:{type:'notat'}}};
  assert.deepEqual(fremdrift(pages,['a','b','c']),{totalt:2,ferdig:1,prosent:50});
  assert.equal(fremdrift(pages,['c']).prosent,null);
});
test('kalender har mandag først og tar med skuddår og årsskifte', () => {
  const uke = skoledager(new Date(2027,0,1),false);
  assert.equal(uke[0].getDay(),1);
  assert.equal(uke[0].getFullYear(),2026);
  assert.equal(uke[6].getDate(),3);
  assert.ok(skoledager(new Date(2028,1,1),true).some(d=>d.getMonth()===1 && d.getDate()===29));
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { simpleReceipt, regroup, categoryFromHistory } from '../server/finans/receipts/apple.js';
const rows = ['KIWI TEST','10.04.2026 12:30','Brød 27,90','Melk 22,10','TOTAL NOK 50,00','Visa 50,00','Herav MVA 15% 6,52'];
test('Vision godtas bare ved entydig full avstemming', () => {
  const r = simpleReceipt(rows);
  assert.equal(r.total,50);
  assert.equal(simpleReceipt([...rows,'Velkommen igjen!']).total,50);
  assert.equal(simpleReceipt([...rows,'Etterbetaling 19,90']),null);
  assert.equal(simpleReceipt([...rows,'MVA mangler']),null);
  assert.equal(r.vat[0].amount,6.52);
  assert.equal(r.items.length,2);
  for (const bad of ['Melk 22,00','2 x 11,05 Melk 22,10','Rabatt 22,10','Melk ?','Melk 22,10 22,10']) {
    assert.equal(simpleReceipt(rows.map(x=>x.startsWith('Melk') ? bad : x)),null,bad);
  }
  assert.equal(simpleReceipt(rows.slice(0,-2)),null);
  assert.equal(simpleReceipt([...rows,'Total 45,00']),null);
  assert.equal(simpleReceipt([...rows,'11.04.2026']),null);
  assert.equal(simpleReceipt(rows.map(x=>x.replace('Visa 50','Visa 55'))),null);
});
test('priser kobles til riktig rad, lav sikkerhet avviser hurtiglesing', () => {
  const b = [{x:0.8,y:0.1,h:0.02,c:1,text:'50,00'},{x:0.2,y:0.101,h:0.02,c:1,text:'SUM'}];
  assert.deepEqual(regroup(b).rows,['SUM 50,00']);
  assert.equal(regroup([{...b[0],c:0.4}]).sure,false);
});
test('bruk egen entydig historikk, ikke et tilfeldig enkeltkjøp', () => {
  const row = {merchant:'Kiwi Test',category:'Dagligvarer'};
  assert.equal(categoryFromHistory('KIWI TEST',[row]),null);
  assert.equal(categoryFromHistory('KIWI TEST',[row,row]),'Dagligvarer');
  assert.equal(categoryFromHistory('KIWI TEST',[row,row,{...row,category:'Klær'}]),null);
  assert.equal(categoryFromHistory('Annet sted',[row,row]),null);
});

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

import { printedDate, traceItems, suggestCategory } from '../server/finans/receipts/apple.js';
test('Kassedato følger dag først ved klokkeslett og avviser konflikt og ugyldig dato',()=>{
  assert.equal(printedDate(['Kvittering 76 04 07 26 11:09']), '2026-07-04');
  assert.equal(printedDate(['21 08 26 15:22']), '2026-08-21');
  assert.equal(printedDate(['Dato 31.02.2026']), null);
  assert.equal(printedDate(['04 07 26 11:09','03 08 26 10:53']), null);
  assert.equal(printedDate(['TLF 22 33 44 55']), null);
});
test('Varen må stå ved riktig beløp før totalen, også på delte linjer',()=>{
  const rows=['2 LED LAMPE','A 39,95 79,90','TOTAL 79,90','Maling byttes ikke 79,90'];
  const item={description:'LED LAMPE',amount:79.90};
  assert.ok(traceItems(rows,[item]));
  assert.ok(!traceItems(rows,[item,item]));
  assert.ok(!traceItems(rows,[{...item,description:'Maling'}]));
  assert.ok(!traceItems(rows,[{...item,amount:39.95}]));
});
test('Varene avgjør om et kjøp i en byggevarebutikk gjelder verktøy eller bolig',()=>{
  const guess=description=>suggestCategory('test',{merchant:'Bygg',items:[{description}]},['Bolig','Verktøy og jernvare'],null,{prepare:()=>({all:()=>[]})});
  assert.equal(guess('TRÄSKRUV TFT'),'Verktøy og jernvare');
  assert.equal(guess('STICKPROPP JORDAD'),'Bolig');
  assert.equal(guess('UKJENT VARE'),'');
});

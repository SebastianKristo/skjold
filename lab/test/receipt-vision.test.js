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

import { tillReceipt, joinPrices } from '../server/finans/receipts/apple.js';
test('Svensk kvittering krever samsvar mellom antall, pris, betaling og total',()=>{
  const rows=['www. jemfix.se','ORGNR. 00 00 00-0000','2 SKRUE 5MM','A 20,00 40, 00','LAMPE 2 100,00','TOTAL','140,00','KONTANT','40,00','REST 100,00','BANKKORT 100,00','(DÄRAV MOMS 28,00 )','Kvitto 55 11 10 26 11:22'];
  const read=x=>tillReceipt(joinPrices(x));
  const r=read(rows);
  assert.equal(r.total,140);
  assert.equal(r.currency,'SEK');
  assert.equal(r.items[1].description,'LAMPE 2');
  assert.equal(r.items[0].quantity,2);
  for(const [i,sub] of [[2,'3 SKRUE'],[3,'A 22,00 40,00'],[6,'120,00'],[8,'41,00'],[9,'REST 90,00'],[10,'BANKKORT 55,00'],[11,'(DÄRAV MOMS 50,00 )']]){
    const copy=[...rows];copy[i]=sub;assert.equal(read(copy),null,sub);
  }
  assert.equal(read([...rows,'TOTAL 20,00']),null);
});
test('Vektvare og returvilkår holdes fra hverandre',()=>{
  const rows=['www.bauhaus.no','ORG.NR: 000000000 MVA','VAREKODE TEST 12,00','1 x 0,120 a 100,00','TOTAL 12,00','BankAxept 12,00','Moms% Moms Brutto','25% 2,40 12,00','23 09 26 09:12','Maling tas ikke i retur'];
  const r=tillReceipt(rows);
  assert.equal(r.items[0].description,'VAREKODE TEST');
  assert.equal(r.items[0].quantity,0.12);
  assert.equal(r.items.length,1);
  assert.equal(tillReceipt(rows.filter(x=>!x.includes('BankAxept'))),null);
});

import { ambiguousStamp } from '../server/finans/receipts/apple.js';
test('Mulig år først merkes for kontroll',()=>{
  assert.ok(ambiguousStamp(['22 07 26 14:20'],'2026-12-21'));
  assert.ok(!ambiguousStamp(['02 07 26 14:20'],'2026-12-21'));
  assert.ok(!ambiguousStamp(['30 07 26 14:20'],'2026-12-21'));
});

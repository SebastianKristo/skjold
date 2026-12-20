import test from 'node:test';
import assert from 'node:assert/strict';
import { purchaseIntent, purchaseAnswer } from '../server/finans/receipt-lookup.js';
const ask = text => purchaseIntent(text, '2026-12-20');
const mobile = ask('Har jeg kjøpt en ny mobil telefon det siste året?');
test('norsk kjøpssøk og tidsrom', () => {
  assert.equal(ask('sist jeg var på Biltema').store, 'biltema');
  assert.equal(ask('Når handlet jeg sist hos KIWI?').store, 'kiwi');
  assert.equal(mobile.from, '2025-12-20');
  assert.equal(ask('Kjøpte jeg en mobil i fjor?').to, '2025-12-31');
  assert.equal(ask('Hva koster en mobil?'), null);
  assert.equal(ask('Har jeg kjøpt mobildeksel?').phone, false);
});
test('mobil krever varelinje, aldri tilbehør eller retur', () => {
  const run = (description,amount=5000) => purchaseAnswer(mobile,[{merchant:'Elektro',date:'2026-10-03',total:700000,extraction:JSON.stringify({lines:[{description,amount}]})}]);
  for (const name of ['iPhone 15 deksel','Skjermbeskytter iPhone','USB-C kabel mobil','Galaxy Tab S9','Pixel 9 case','mobilabonnement','iPhone 14 reparasjon','Galaxy S23 brukt']) assert.match(run(name),/ingen sikre/i);
  assert.match(run('iPhone 12',-4000),/ingen sikre/i);
  assert.match(run('Apple iPhone 16 128 GB'),/03.10.2026/);
  assert.match(run('Samsung Galaxy S24'),/Samsung/);
});

test('kun egne bokførte varelinjer, også ved like butikknavn', async () => {
  const {default:Database} = await import('better-sqlite3');
  const {lookupPurchase} = await import('../server/finans/receipt-lookup.js');
  const d = new Database(':memory:');
  d.exec(`CREATE TABLE fh_receipts (user_id,status,merchant,date,total,created,extraction);
    CREATE TABLE fh_transactions (user_id,merchant,date,description,amount);
    INSERT INTO fh_transactions VALUES ('a','Biltema Oslo','2026-09-05','',-5000), ('b','Biltema','2026-10-01','',-3000)`);
  for(const [user,status] of [['b','booked'],['a','needs_review']])
    d.prepare('INSERT INTO fh_receipts VALUES(?,?,?,?,?,?,?)').run(user,status,'Biltema','2026-11-01',4000,1,JSON.stringify({lines:[{description:'iPhone 15',amount:40}]}));
  assert.match(lookupPurchase(d,'a',ask('sist jeg var på biltema')),/05.09.2026/);
  assert.match(lookupPurchase(d,'a',mobile),/ingen sikre/);
  assert.match(lookupPurchase(d,'b',mobile),/iPhone 15/);
  d.close();
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { webRader, webKolonner, webMarg, minneHoyde } from '../src/webRader.ts';
import { treffVed } from '../src/draVelg.ts';

test('Mål og balanserte bilderader ved 1512 piksler', () => {
  assert.equal(webMarg(1512),28);
  assert.equal(Math.round(minneHoyde(1512)),234);
  assert.equal(webKolonner(1248,0),5);
  const bilder = Array.from({length:21},(_,i) => ({width:i%2 ? 1200 : 800,height:1000}));
  const rader = webRader(bilder,5,1158,5,true);
  assert.deepEqual(rader.map(r => r.bilder.length),[5,4,4,4,4]);
  assert.deepEqual(rader.flatMap(r => r.bilder),bilder);
  for (const r of rader) {
    assert.equal(r.h,204);
    assert.ok(Math.abs(r.bredder.reduce((a,b) => a+b) + 5*(r.bilder.length-1) - 1158) < .01);
  }
});
test('Smale vinduer og enkeltbilder uten dimensjoner', () => {
  assert.equal(webKolonner(260,0),2);
  assert.equal(webRader([{}],2,243,3,false)[0].bredder[0],120);
  assert.equal(webRader([{}],5,1158,5,true)[0].bredder[0],204*1.7);
  assert.deepEqual(webRader([],2,260,3,false),[]);
});
test('Treff ved drag følger faktisk bildebredde', () => {
  const rad = {y:0,h:100,topp:0,deler:[{x:28,bredde:65,ids:['a']},{x:93,bredde:200,ids:['b']}]};
  assert.equal(treffVed([rad],92,50,140),'a');
  assert.equal(treffVed([rad],94,50,140),'b');
});

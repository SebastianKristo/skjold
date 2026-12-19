import test from 'node:test';
import assert from 'node:assert/strict';
import { kanVelgesPåMobil, endreFlere, marker, omfang } from '../src/flervalg.mjs';

const data = { pages:{ a:{}, b:{parent:'a'}, c:{parent:'b'}, x:{}, y:{}, d:{shared:true}, r:{rowOf:'x'}, t:{trashed:9} }, priv:['a','x','y'] };

test('Shift i begge retninger uten duplikater, og Cmd for enkeltvalg', () => {
  const synlig = ['x','a','b','a','y'];
  const felt = marker(new Set(['x']),'a',synlig,3,1,false);
  assert.deepEqual([...felt],['a','b']);
  assert.deepEqual([...marker(felt,'a',synlig,-1,1,true)],['b']);
  assert.deepEqual([...marker(felt,'y',synlig,3,4,true)],['a','b','y']);
});
test('flytting bevarer undersider og hindrer sykluser', () => {
  const valg = new Set(['a','b','x']);
  assert.deepEqual(omfang(data.pages,valg).røtter,['a','x']);
  assert.equal(endreFlere(data,valg,'c',10),data);
  const flyttet = endreFlere(data,valg,'y',10);
  assert.deepEqual(flyttet.priv,['y']);
  assert.equal(flyttet.pages.b.parent,'a');
  assert.equal(flyttet.pages.x.parent,'y');
  assert.deepEqual(endreFlere(flyttet,valg,null,11).priv,['y','a','x']);
});
test('papirkurven får undersider, uten å endre delte sider, rader eller gammel slettedato', () => {
  const slettet = endreFlere(data,['a','d','r','t'],undefined,11);
  for (const k of ['a','b','c']) assert.equal(slettet.pages[k].trashed,11);
  for (const k of ['x','y','d','r','t']) assert.equal(slettet.pages[k],data.pages[k]);
});

test('mobiltrykk veksler samme side mellom Nylige og Privat uten å miste resten', () => {
  const første = new Set(['a']);
  const begge = marker(første,'x');
  assert.deepEqual([...begge],['a','x']);
  assert.deepEqual([...marker(begge,'a')],['x']);
  assert.deepEqual([...første],['a']);
  assert.equal(marker(første,'a').size,0);
});
test('mobilmenyen beskytter databaser, rader, delte og slettede sider', () => {
  assert.equal(kanVelgesPåMobil(data.pages.a),true);
  for (const p of [{db:true}, data.pages.d, data.pages.r, data.pages.t, undefined])
    assert.equal(kanVelgesPåMobil(p),false);
});

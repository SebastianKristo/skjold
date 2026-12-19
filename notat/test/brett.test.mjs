import test from 'node:test';
import assert from 'node:assert/strict';
import { deling, draSkille, androidOppsett, sidetre } from '../src/brett.mjs';

const vis = (bredde, høyde, signal, vindu = bredde, valg = 'auto') =>
  androidOppsett({ bredde, høyde, signal, vindu, valg });

test('veksler fra telefon til innerskjerm og tilbake uten å huske forrige visning', () => {
  const ute = { hengsel:true, kortside:360 }, inne = { hengsel:true, kortside:787, brett:true };
  assert.equal(vis(360,820,ute),'telefon');
  assert.equal(vis(787,874,inne),'brett');
  assert.equal(vis(874,787,inne),'brett');
  assert.equal(vis(820,360,inne),'telefon');
  assert.equal(vis(360,820,ute,360,'på'),'telefon');
  assert.equal(vis(787,874,inne,450),'telefon');
});

test('native signal har forrang på avlange skjermer og kan overstyres', () => {
  assert.equal(vis(720,1000,{brett:true}),'brett');
  assert.equal(vis(720,1000,{hengsel:true,kortside:720}),'brett');
  assert.equal(vis(720,1000,{hengsel:true,kortside:380}),'telefon');
  assert.equal(vis(720,1000,{brett:true},720,'av'),'nettbrett');
  assert.equal(vis(720,1000,null,720,'på'),'brett');
});

test('reserve uten sensor bruker skjermens form og bredde', () => {
  assert.equal(vis(787,874),'brett');
  assert.equal(vis(690,829),'brett');
  assert.equal(vis(800,1280),'nettbrett');
  assert.equal(vis(820,390),'telefon');
});

test('deling er 40/60, kan flyttes og gir begge paneler plass ved endret bredde', () => {
  assert.equal(deling(700).px,280);
  assert.equal(deling(700,0.5).px,350);
  for (const tilgjengelig of [445,500,700,900]) {
    assert.ok(deling(tilgjengelig,0).px >= 150);
    assert.ok(tilgjengelig - deling(tilgjengelig,1).px >= 260);
  }
});

test('skillet treffer standarden fra begge sider og holder til fingeren dras videre', () => {
  for (const retning of [-1, 1]) {
    const dra = (avstand, hakk) => draSkille(707, 283 + retning * avstand, hakk);
    assert.equal(dra(11, false).hakk, false);
    assert.deepEqual(dra(10, false), { px: 283, hakk: true, andel: 0.4 });
    assert.equal(dra(16, true).px, 283);
    assert.equal(dra(17, true).px, 283 + retning * 17);
    assert.equal(dra(17, true).hakk, false);
  }
  assert.equal(draSkille(700, 5000, false).px, 440);
  assert.equal(draSkille(700, -20, false).px, 196);
});

test('databaser viser radene i radrekkefølge og en rad kan ha undersider', () => {
  const { barn, aktive } = sidetre({ skole:{}, emner:{ parent:'skole', db:true }, a:{rowOf:'emner',order:2}, b:{rowOf:'emner',order:1}, c:{parent:'b'}, slettet:{parent:'b',trashed:1} });
  assert.deepEqual(barn.get(null),['skole']);
  assert.deepEqual(barn.get('skole'),['emner']);
  assert.deepEqual(barn.get('emner'),['b','a']);
  assert.deepEqual(barn.get('b'),['c']);
  assert.ok(aktive.has('c') && !aktive.has('slettet'));
});

test('arkiv er adskilt fra papirkurv og bevarer undersider ved gjenåpning', () => {
  const sider = { a:{arkivert:true}, b:{parent:'a'}, c:{trashed:1,arkivert:true}, d:{parent:'d'} };
  const { arkiv, aktive, barn } = sidetre(sider);
  assert.deepEqual(arkiv,['a']);
  assert.deepEqual(barn.get('a'),['b']);
  assert.equal(aktive.size,0);
  sider.a.arkivert = false;
  assert.ok(sidetre(sider).aktive.has('b'));
});

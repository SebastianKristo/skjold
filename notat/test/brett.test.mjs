import test from 'node:test';
import assert from 'node:assert/strict';
import { deling, innerskjerm, sidetre } from '../src/brett.mjs';

test('innvendig skjerm i begge retninger, vanlig telefon og avlangt nettbrett', () => {
  for (const [w,h] of [[787,874],[690,829],[884,794]]) {
    assert.ok(innerskjerm(w,h));
    assert.ok(innerskjerm(h,w));
  }
  for (const [w,h] of [[360,800],[820,390],[800,1280],[1024,1440]]) assert.ok(!innerskjerm(w,h));
});

test('deling er 40/60, kan flyttes og gir begge paneler plass ved endret bredde', () => {
  assert.equal(deling(700).px,280);
  assert.equal(deling(700,0.5).px,350);
  for (const tilgjengelig of [445,500,700,900]) {
    assert.ok(deling(tilgjengelig,0).px >= 150);
    assert.ok(tilgjengelig - deling(tilgjengelig,1).px >= 260);
  }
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

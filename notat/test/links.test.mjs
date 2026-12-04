import test from 'node:test';
import assert from 'node:assert/strict';
import { migrateLinks, toTitles, fromEdit, linkHtml, titleIndex, backlinks, linkText, unlinkPage, uniqueIndex, linkIds } from '../src/links.js';

const pages = () => ({
  a: { title: 'Karnaugh', blocks: [{ text: 'Se [[Minterm]] og [[Minterm|mintermene]]' }] },
  m: { title: 'Minterm', blocks: [{ text: 'Se også [[Karnaugh]]', body: 'og [[Finnes ikke]]' }] },
  d1: { title: 'Dobbel', blocks: [] }, d2: { title: 'Dobbel', blocks: [] },
  x: { title: 'Bruker', blocks: [{ text: '[[Dobbel]] er tvetydig' }] },
});

test('migrering gjør entydige navnelenker om til id', () => {
  const p = migrateLinks(pages());
  assert.equal(p.a.blocks[0].text, 'Se [[#m]] og [[#m|mintermene]]');
  assert.equal(p.m.blocks[0].text, 'Se også [[#a]]');
  assert.equal(p.m.blocks[0].body, 'og [[Finnes ikke]]');
  assert.equal(p.x.blocks[0].text, '[[Dobbel]] er tvetydig');
  assert.equal(migrateLinks(p), p, 'kjøres den igjen, endres ingenting');
});

test('lenken følger med når siden får nytt navn', () => {
  const p = migrateLinks(pages());
  p.m = { ...p.m, title: 'Mintermer' };
  assert.equal(linkText(p.a.blocks[0].text, p), 'Se Mintermer og mintermene');
  assert.match(linkHtml(p.a.blocks[0].text, titleIndex(p), p), />Mintermer<\/a>/);
  assert.deepEqual(backlinks(p, 'm').linked, ['a']);
});

test('redigering går tur-retur mellom [[Tittel]] og [[#id]]', () => {
  const p = migrateLinks(pages()), stored = p.a.blocks[0].text;
  const edit = toTitles(stored, p);
  assert.equal(edit, 'Se [[Minterm]] og [[Minterm|mintermene]]');
  assert.equal(fromEdit(edit + ' og [[Karnaugh]]', stored, p), stored + ' og [[#a]]');
  assert.equal(fromEdit('[[Dobbel]]', '', p), '[[Dobbel]]');
});

test('samme navn på to sider: lenken beholder sin egen side', () => {
  const p = pages(), stored = 'Til [[#d2]]';
  assert.equal(fromEdit(toTitles(stored, p) + '!', stored, p), 'Til [[#d2]]!');
  assert.equal(uniqueIndex(p).get('dobbel'), null);
});

test('lenker til slettede sider er døde og kan fjernes', () => {
  const p = migrateLinks(pages());
  p.m = { ...p.m, trashed: Date.now() };
  const h = linkHtml(p.a.blocks[0].text, titleIndex(p), p);
  assert.match(h, /class="wikilink dead"/);
  delete p.m;
  assert.match(linkHtml('[[#m]]', titleIndex(p), p), /dead[^>]*>Slettet side</);
  assert.equal(toTitles('[[#m]]', p), '[[#m]]');
  assert.equal(unlinkPage('Se [[#m|her]] og [[#a]]', 'm', p), 'Se her og [[#a]]');
});

test('linkIds løser både id og navn', () => {
  const p = pages();
  assert.deepEqual(linkIds('[[#d1]] [[Karnaugh]] [[Ukjent]]', titleIndex(p)), ['d1', 'a']);
});

test('KI ser titler i stedet for id-er', async () => {
  const { forAi, pageForAi } = await import('../src/links.js');
  const p = migrateLinks(pages());
  p.s = { title: 'Gammel', trashed: 1, blocks: [] };
  assert.equal(forAi(p.a.blocks[0].text, p), 'Se [[Minterm]] og [[Minterm|mintermene]]');
  assert.equal(forAi('[[#s]] og [[#borte|notatet]] og [[#borte]]', p), 'Gammel (slettet side) og notatet (slettet side) og Lenke (slettet side)');
  assert.equal(forAi('[[Dobbel]] står', p), '[[Dobbel]] står', 'navnelenker er allerede titler');
  assert.equal(pageForAi(p.m, p), 'Minterm\nSe også [[Karnaugh]]\nog [[Finnes ikke]]');
  assert.doesNotMatch(pageForAi(p.a, p), /\[\[#/);
});

test('KI-tekst tilbake i siden får id der tittelen er entydig', async () => {
  const { forAi, fromAi } = await import('../src/links.js');
  const p = migrateLinks(pages());
  assert.equal(fromAi('Les [[Karnaugh]] og [[minterm|mintermene]]', p), 'Les [[#a]] og [[#m|mintermene]]');
  assert.equal(fromAi('[[Dobbel]] og [[Ukjent]]', p), '[[Dobbel]] og [[Ukjent]]', 'tvetydige og ukjente blir stående');
  // En tvetydig tittel som var en id-lenke i teksten KI-en fikk, beholder id-en
  const sent = 'Se [[#d2]]';
  assert.equal(fromAi(forAi(sent, p), p, sent), 'Se [[#d2]]');
  // Tur-retur gir samme lagrede tekst
  const stored = p.a.blocks[0].text;
  assert.equal(fromAi(forAi(stored, p), p, stored), stored);
});

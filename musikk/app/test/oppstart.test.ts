import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { LENGST_MS, lagOppstart, siderSomMelder } from '../src/oppstart.ts';

const les = (fil: string) => readFileSync(new URL('../' + fil, import.meta.url), 'utf8');

test('startbildet får beskjed én gang når første side er klar', () => {
  const o = lagOppstart();
  let n = 0;
  o.abonner(() => n++);
  assert.equal(o.klar(), false);
  o.meldKlar(); o.meldKlar();
  assert.equal(o.klar(), true);
  assert.equal(n, 1);
});

test('det som kan vente, kjøres én gang når startbildet er borte, eller etter fristen', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const o = lagOppstart();
  const kjort: string[] = [];
  o.etter(() => kjort.push('a'));
  o.etter(() => kjort.push('avbestilt'))();
  assert.deepEqual(kjort, []);
  o.meldFerdig(); o.meldFerdig();
  t.mock.timers.tick(10_000);
  assert.deepEqual(kjort, ['a']);
  o.etter(() => kjort.push('b'));
  assert.deepEqual(kjort, ['a', 'b']);
  // Uten startbilde (appen vekkes i bakgrunnen) går jobben likevel.
  lagOppstart().etter(() => kjort.push('c'), 5000);
  t.mock.timers.tick(5000);
  assert.deepEqual(kjort, ['a', 'b', 'c']);
});

test('Hjem og innloggingen melder fra selv, andre sider vises med en gang', () => {
  for (const s of [[], ['login'], ['(main)'], ['(main)', '(home)']]) assert.equal(siderSomMelder(s), true, s.join('/'));
  for (const s of [['skjold-login'], ['(main)', '(library)', 'library'], ['(main)', '(home)', 'album', '[id]'], ['(main)', '(skjold)', 'skjold']]) assert.equal(siderSomMelder(s), false, s.join('/'));
  assert.match(les('app/(main)/(home,new,library,podcasts,search)/index.tsx'), /oppstart\.meldKlar\(\)/);
  assert.match(les('src/components/FirstRun.tsx'), /if \(klar\) oppstart\.meldKlar\(\)/);
  assert.match(les('app/login.tsx'), /step !== 'welcome'\) oppstart\.meldKlar\(\)/);
});

test('startbildet venter på siden, men aldri uten frist', () => {
  assert.ok(LENGST_MS <= 3000);
  const start = les('src/components/FamilyLaunch.tsx');
  assert.match(start, /vist && \(klar \|\| ventet\)/);
  assert.match(start, /setTimeout\(\(\) => settVentet\(true\), LENGST_MS\)/);
});

test('nedlastinger som var ferdige før oppstart, laster ikke biblioteket på nytt', () => {
  const v = les('src/notifications.ts');
  assert.match(v, /if \(!forste && .*libraryChangedSoon\(\)/);
  assert.match(v, /if \(!forste && .*bumpLibrary\(\)/);
});

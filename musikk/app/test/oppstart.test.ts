import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { visStartbilde, starttider, kanToneUt, MERKE_MS, UTTONING_MS, LENGST_MS, lagOppstart, siderSomMelder } from '../src/oppstart.ts';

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
  assert.ok(LENGST_MS <= 1100);
  assert.equal(kanToneUt(MERKE_MS, false, false), false);
  assert.equal(kanToneUt(MERKE_MS, false, true), true);
  const start = les('src/components/FamilyLaunch.tsx');
  assert.match(start, /withDelay\(tider\.vent,/);
  assert.match(start, /kanToneUt\(time.value, klar.value, ventet.value === 1\)/);
});

test('klar side toner ut med en gang merket er ferdig, også ved sen klarmelding', () => {
  assert.ok(MERKE_MS + UTTONING_MS <= 500);
  assert.equal(kanToneUt(MERKE_MS - 1, true, false), false);
  assert.equal(kanToneUt(MERKE_MS, true, false), true);
  assert.equal(kanToneUt(MERKE_MS, true, true), true);
  assert.equal(kanToneUt(0, false, true), false);
});

test('nedlastinger som var ferdige før oppstart, laster ikke biblioteket på nytt', () => {
  const v = les('src/notifications.ts');
  assert.match(v, /if \(!forste && .*libraryChangedSoon\(\)/);
  assert.match(v, /if \(!forste && .*bumpLibrary\(\)/);
});

test('iOS teller oppstartstid før første skjerm og venter ikke på en ekstra React-runde', () => {
  assert.deepEqual(starttider(false, 500), { merke: MERKE_MS, vent: LENGST_MS, ut: UTTONING_MS });
  assert.equal(starttider(true, 100).vent, 120);
  assert.equal(starttider(true, 300).vent, 0);
  assert.equal(starttider(true, 0).merke, 0);
  assert.equal(starttider(true, 700).vent, 0);
  const tider = starttider(true, 0);
  assert.ok(tider.merke + tider.ut <= 300);
  assert.doesNotMatch(les('src/components/FamilyLaunch.tsx'), /mount\(true\)/);
});

test('iOS skjuler ett startbilde og slipper jobbene etter uttoning', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const o = lagOppstart();
  const kall: number[] = [];
  const stopp = visStartbilde(o, 220, 265, ms => kall.push(ms));
  o.meldKlar();
  stopp?.();
  t.mock.timers.tick(264);
  assert.equal(o.ferdig(), false);
  t.mock.timers.tick(1);
  assert.equal(o.ferdig(), true);
  visStartbilde(o, 0, 265, ms => kall.push(ms));
  t.mock.timers.tick(1000);
  assert.deepEqual(kall, [265]);
});

test('iOS respekterer frist, redusert bevegelse og avmelding før klar', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const o = lagOppstart();
  const kall: number[] = [];
  visStartbilde(o, 0, 100, ms => kall.push(ms))?.();
  visStartbilde(o, 220, 0, ms => kall.push(ms));
  t.mock.timers.tick(219);
  assert.deepEqual(kall, []);
  t.mock.timers.tick(1);
  o.meldKlar();
  assert.deepEqual(kall, [0]);
  assert.equal(o.ferdig(), true);
});

test('iOS slipper ikke logoen før Hjem er montert selv om fonter og navigasjon tar tid', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const o = lagOppstart();
  const kall: number[] = [];
  visStartbilde(o, 5000, 265, ms => kall.push(ms));
  t.mock.timers.tick(1700);
  assert.deepEqual(kall, []);
  o.meldRamme();
  t.mock.timers.tick(50);
  o.meldKlar();
  assert.deepEqual(kall, [265]);
  t.mock.timers.tick(10000);
  assert.deepEqual(kall, [265]);
});

test('uten lagret Hjem venter ikke en montert side på en treg server', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const o = lagOppstart();
  t.mock.timers.tick(1800);
  o.meldRamme();
  t.mock.timers.tick(219);
  assert.equal(o.klar(), false);
  o.meldRamme();
  t.mock.timers.tick(1);
  assert.equal(o.klar(), true);
});

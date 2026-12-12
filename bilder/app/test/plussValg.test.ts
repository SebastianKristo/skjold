// Tester for valgene i «+»-arket (ren logikk). Kjøres med npm test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { plussGrupper } from '../src/plussValg.ts';

test('to grupper: «Lag nytt» og «Hent bilder»', () => {
  const g = plussGrupper(false);
  assert.deepEqual(g.map((x) => x.tittel), ['Lag nytt', 'Hent bilder']);
  assert.deepEqual(g[0].valg.map((v) => v.id), ['album']);
  assert.deepEqual(g[1].valg.map((v) => v.id), ['backup', 'velg']);
});

test('telefonen tar backup, nettleseren laster opp', () => {
  assert.equal(plussGrupper(false)[1].valg[0].tittel, 'Backup fra telefonen');
  assert.equal(plussGrupper(true)[1].valg[0].tittel, 'Last opp bilder');
  assert.equal(plussGrupper(true)[1].valg[0].icon, 'upload');
});

test('hvert valg har ikon, tittel og undertekst, og id-ene er unike', () => {
  const alle = plussGrupper(false).flatMap((g) => g.valg);
  assert.equal(new Set(alle.map((v) => v.id)).size, alle.length);
  for (const v of alle) assert.ok(v.icon && v.tittel && v.undertekst);
});

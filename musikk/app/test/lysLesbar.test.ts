import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';

const rot = new URL('../', import.meta.url);
const filer = ['app', 'src'].flatMap((m) => (readdirSync(new URL(m, rot), { recursive: true }) as string[]).filter((f) => f.endsWith('.tsx')).map((f) => `${m}/${f}`));
const les = (f: string) => readFileSync(new URL(f, rot), 'utf8');

test('tekst på faste flater følger ikke temaet, så den er lesbar også i lys modus', () => {
  // bgDeep er hvit i lys modus og kan ikke stå på et felt som alltid er lyst.
  assert.match(les('src/components/ToastHost.tsx'), /s\.toast\}><T [^>]*color="#0B0B0C"/);
  assert.match(les('src/skjold/Lydkontroller.tsx'), /valgt \? '#0B0B0C' : colors\.text/);
  for (const f of filer) assert.doesNotMatch(les(f), /lyst \? colors\.(bg|bgDeep) :/, f);
});

test('høyttalerlisten har lys bakgrunn i lys modus', () => {
  assert.match(les('src/skjold/Hoyttalere.tsx'), /colors\.lys \? colors\.surface : '#202020'/);
});

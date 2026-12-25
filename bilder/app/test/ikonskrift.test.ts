import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

// Ikonskriften i web-appen er krympet til ikonene koden bruker (scripts/krymp-ikonskrift.py).
// Tar du i bruk et nytt ikon, må skriptet kjøres på nytt. Denne testen sier fra hvis det er glemt.

const ROT = fileURLToPath(new URL('..', import.meta.url));
const les = (sti: string) => new Set(readFileSync(join(ROT, sti), 'utf8').split('\n').filter(Boolean));

function filer(mappe: string): string[] {
  return readdirSync(mappe).flatMap((navn) => {
    const sti = join(mappe, navn);
    if (navn === 'node_modules') return [];
    if (statSync(sti).isDirectory()) return filer(sti);
    return /\.(ts|tsx|js|mjs|css|html)$/.test(navn) ? [sti] : [];
  });
}

test('Ikonskriften har alle ikonene koden bruker', () => {
  const alle = les('scripts/ikonskrift/alle.txt');
  const med = les('scripts/ikonskrift/ikoner.txt');
  const mangler = new Set<string>();
  for (const mappe of ['app', 'src', 'public/material', '../web-m3']) {
    for (const fil of filer(join(ROT, mappe))) {
      for (const ord of readFileSync(fil, 'utf8').match(/[a-z0-9_]+/g) ?? []) if (alle.has(ord) && !med.has(ord)) mangler.add(ord);
    }
  }
  assert.deepEqual([...mangler].sort(), [], 'Kjør python3 scripts/krymp-ikonskrift.py');
});

test('Den krympede skriften er liten, og hele skriften sendes ikke til nettleseren', () => {
  assert.ok(statSync(join(ROT, 'public/material/assets/1.woff2')).size < 400 * 1024);
  assert.ok(statSync(join(ROT, 'scripts/ikonskrift/MaterialSymbolsRounded.woff2')).size > 4 * 1024 * 1024);
});

// Skjold Huske: tolkeren som Apple-appen kjører uten nett (apps/ios/Huske/Resources/huske-tolker.js, laget av
// scripts/huske-tolker-bundle.mjs). Fila skal stemme med kildene, og den skal gi samme svar på fasiten som serveren
// når den kjøres som et vanlig skript (slik JavaScriptCore i appen kjører den).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { lagPakke, UT } from '../scripts/huske-tolker-bundle.mjs';
import { tolk } from '../server/gjoremal/tolker.js';
import { osloParts } from '../server/dates/oslo.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const FASIT = JSON.parse(readFileSync(join(ROOT, 'shared/testvektorer/huske-tolker.json'), 'utf8'));

test('huske-tolker.js stemmer med kildene (kjør node scripts/huske-tolker-bundle.mjs)', () => {
  assert.equal(readFileSync(UT, 'utf8'), lagPakke());
});

test('pakken gir samme svar som serveren på hele fasiten', () => {
  const ctx = vm.createContext({});
  vm.runInContext(`${readFileSync(UT, 'utf8')}\nglobalThis.HuskeTolker = HuskeTolker;`, ctx);
  for (const v of FASIT.vektorer) {
    const p = osloParts(Date.parse(v.naa));
    const valg = { ...FASIT.oppsett, idag: p.date, naaMin: p.minutes, aktivListe: v.aktivListe ?? null };
    const fraPakke = JSON.parse(vm.runInContext(`JSON.stringify(HuskeTolker.tolk(${JSON.stringify(v.tekst)}, ${JSON.stringify(valg)}))`, ctx));
    assert.deepEqual(fraPakke, JSON.parse(JSON.stringify(tolk(v.tekst, valg))), v.id);
  }
});

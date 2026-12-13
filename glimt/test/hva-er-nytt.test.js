'use strict';
// «Hva er nytt» (public/hva-er-nytt.js): lista er gyldig, hver nyhet har en tegning, og appen viser arket og menyvalget.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

const FIL = path.join(__dirname, '..', 'public', 'hva-er-nytt.js');

test('nyhetene: 2–6, unike id-er, korte tekster og en tegning til hver', async () => {
  const { NYHETER } = await import(pathToFileURL(FIL).href);
  const kilde = fs.readFileSync(FIL, 'utf8');
  assert.ok(NYHETER.length >= 2 && NYHETER.length <= 6, 'mellom 2 og 6 nyheter');
  assert.equal(new Set(NYHETER.map((n) => n.id)).size, NYHETER.length, 'unike id-er');
  for (const n of NYHETER) {
    assert.match(n.id, /^[a-z0-9-]+$/);
    assert.ok(n.tittel && n.tittel.length <= 40, `tittelen er kort: ${n.id}`);
    assert.ok(n.tekst && n.tekst.length <= 220, `teksten er kort: ${n.id}`);
    assert.ok(new RegExp(`^\\s+'?${n.illustrasjon}'?: \``, 'm').test(kilde), `tegningen finnes: ${n.illustrasjon}`);
  }
});

test('appen sjekker etter oppstarten og har «Hva er nytt» i menyen', () => {
  const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  assert.match(app, /import \{ sjekkHvaErNytt, visHvaErNytt \} from '\.\/hva-er-nytt\.js'/);
  assert.match(app, /sjekkHvaErNytt\(/);
  assert.match(app, /tekst: 'Hva er nytt', gjør: \(\) => visHvaErNytt\(\)/);
});

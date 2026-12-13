// «Hva er nytt» (public/hva-er-nytt.js): lista er gyldig, hver nyhet har en tegning, og index.html viser arket. Kjør:  node --test tests/
'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

const FIL = path.join(__dirname, '..', 'public', 'hva-er-nytt.js');

test('nyhetene: 2–6, unike id-er, korte tekster og en tegning til hver', async () => {
  const { NYHETER } = await import(pathToFileURL(FIL).href);
  const kilde = fs.readFileSync(FIL, 'utf8');
  assert.ok(NYHETER.length >= 2 && NYHETER.length <= 6, 'mellom 2 og 6 nyheter');
  assert.strictEqual(new Set(NYHETER.map((n) => n.id)).size, NYHETER.length, 'unike id-er');
  for (const n of NYHETER) {
    assert.match(n.id, /^[a-z0-9-]+$/);
    assert.ok(n.tittel && n.tittel.length <= 40, `tittelen er kort: ${n.id}`);
    assert.ok(n.tekst && n.tekst.length <= 220, `teksten er kort: ${n.id}`);
    assert.ok(new RegExp(`^\\s+'?${n.illustrasjon}'?: \``, 'm').test(kilde), `tegningen finnes: ${n.illustrasjon}`);
  }
  assert.strictEqual(typeof globalThis.hvaErNytt.sjekk, 'function');
  assert.strictEqual(typeof globalThis.hvaErNytt.vis, 'function');
});

test('index.html laster arket, sjekker etter oppsettet og har knappen i Innstillinger', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');
  assert.match(html, /<script type="module" src="\/hva-er-nytt\.js"><\/script>/);
  assert.match(html, /hvaErNytt\.sjekk\(\(\)=>!!\(S&&S\.oppsett&&S\.oppsett\.done\)&&!W/);
  assert.match(html, /hvaErNytt\.vis\(\)/);
});

'use strict';
// Markdown-tegningen i nettleseren (public/markdown.js), testet i Node.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { pathToFileURL } = require('url');
const { KODESVAR } = require('./falsk-ollama');

const last = () => import(pathToFileURL(path.join(__dirname, '..', 'public', 'markdown.js')).href);

test('kodeblokk, tabell, matte og sitat', async () => {
  const { markdown } = await last();
  const h = markdown(KODESVAR);
  assert.match(h, /<div class="kodeblokk"><div class="kode-topp"><span>python<\/span>/);
  assert.match(h, /<span class="k-k">def<\/span> <span class="k-f">fib<\/span>/);
  assert.match(h, /<span class="k-c"># \[0, 1, 1/);
  assert.match(h, /<table><thead><tr><th>Metode<\/th>/);
  assert.match(h, /<strong>Memoisert<\/strong>/);
  assert.match(h, /<span class="matte blokk" data-tex="F_n = \\frac/);
  assert.match(h, /<span class="matte" data-tex="\\varphi\^n \/ \\sqrt\{5\}">/);
  assert.match(h, /<blockquote><p>Tips:/);
});

test('lister, oppgaver, lenker og escaping', async () => {
  const { markdown } = await last();
  const h = markdown('1. En\n2. To\n   - under *a*\n   - b\n3. Tre\n\n- [x] gjort\n- [ ] ikke\n\nHei <script>alert(1)</script> **fet** og `<b>` og [lenke](javascript:alert(1)) og https://eksempel.no/x. Pris $5 og $10.');
  assert.match(h, /<ol><li>En<\/li><li>To<ul><li>under <em>a<\/em><\/li><li>b<\/li><\/ul><\/li><li>Tre<\/li><\/ol>/);
  assert.match(h, /<li class="oppgave"><span class="avkrysning på"/);
  assert.doesNotMatch(h, /<script>/);
  assert.match(h, /&lt;script&gt;/);
  assert.match(h, /<code>&lt;b&gt;<\/code>/);
  assert.doesNotMatch(h, /href="javascript/);
  assert.match(h, /<a href="https:\/\/eksempel.no\/x"/);
  assert.doesNotMatch(h, /class="matte"/, 'kronebeløp er ikke matte');
});

test('uferdig kodeblokk mens svaret skrives', async () => {
  const { markdown } = await last();
  const h = markdown('Her:\n\n```js\nconst a = 1');
  assert.match(h, /kodeblokk skrives/);
  assert.match(h, /<span class="k-k">const<\/span> a = <span class="k-n">1<\/span>/);
});

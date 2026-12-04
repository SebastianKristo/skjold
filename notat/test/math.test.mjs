import test from 'node:test';
import assert from 'node:assert/strict';
import { parseMath, replaceMath, hasMath, richHtml, loadKatex, renderTex } from '../src/math.js';

const maths = s => parseMath(s).filter(p => p.t === 'math').map(p => [p.v, p.display]);

test('finner inline og blokkmatte', () => {
  assert.deepEqual(maths('La $x^2$ og $$\\frac{a}{b}$$ stå'), [['x^2', false], ['\\frac{a}{b}', true]]);
});

test('$$\\begin{aligned}…$$ over flere linjer blir én formel', () => {
  const s = 'Utregning:\n$$\\begin{aligned}\na &= b + c \\\\\n  &= d\n\\end{aligned}$$\nferdig';
  const m = parseMath(s).filter(p => p.t === 'math');
  assert.equal(m.length, 1);
  assert.equal(m[0].display, true);
  assert.match(m[0].v, /^\\begin\{aligned\}/);
  assert.equal(s.slice(m[0].start, m[0].end).startsWith('$$'), true);
});

test('penger og løse dollartegn er vanlig tekst', () => {
  assert.deepEqual(maths('Det koster $5 og $10 i dag'), []);
  assert.deepEqual(maths('Pris: 20 $ per time'), []);
  assert.deepEqual(maths('$ x $'), []);
  assert.deepEqual(maths('Bare \\$x\\$ her'), []);
  assert.deepEqual(maths('$$ $$'), []);
});

test('inline-matte går ikke over linjeskift', () => {
  assert.deepEqual(maths('$a\nb$'), []);
});

test('tekstbitene settes sammen til originalen', () => {
  const s = 'A $x$ B $$y$$ C';
  const back = parseMath(s).map(p => p.t === 'text' ? p.v : s.slice(p.start, p.end)).join('');
  assert.equal(back, s);
  assert.equal(hasMath(s), true);
  assert.equal(hasMath('ingen matte'), false);
});

test('replaceMath bytter ut eller fjerner en formel', () => {
  const s = 'Se $x$ her', [p] = parseMath(s).filter(q => q.t === 'math');
  assert.equal(replaceMath(s, p.start, p.end, 'y^2', false), 'Se $y^2$ her');
  assert.equal(replaceMath(s, p.start, p.end, '', false), 'Se  her');
  assert.equal(replaceMath('ab', 1, 1, 'z', true), 'a$$z$$b');
});

test('KaTeX gjengir gyldig LaTeX og melder feil på ugyldig', async () => {
  await loadKatex().catch(() => null);
  const ok = renderTex('\\frac{1}{2}', true);
  if (!ok) return; // CSS-importen virker bare i Vite; da tester vi bare parseren
  assert.ok(ok.html.includes('katex'));
  assert.ok(renderTex('\\frac{1}{', false).error);
  const h = richHtml('a $x$ <b>', null);
  assert.ok(h.includes('m-inline') && h.includes('&lt;b&gt;'));
});

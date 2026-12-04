import test from 'node:test';
import assert from 'node:assert/strict';
import { parseMath, inline, blocksHtml, pageHtml, katexAsset } from '../publish.js';

test('matte i tekst og i ligningsblokk blir KaTeX', () => {
  const h = inline('Areal $\\pi r^2$ og pris $5 og $10');
  assert.match(h, /class="katex"/);
  assert.match(h, /\$5 og \$10/);
  const b = blocksHtml([{ type: 'math', text: '\\frac{a}{b}' }]);
  assert.match(b, /class="math k"/);
  assert.match(b, /katex-display/);
});

test('$$\\begin{aligned}…$$ i et avsnitt vises som matte', () => {
  const h = blocksHtml([{ type: 'p', text: 'Regning:\n$$\\begin{aligned}a &= b \\\\ &= c\\end{aligned}$$' }]);
  assert.match(h, /class="mdisp"/);
  assert.doesNotMatch(h, /\$\$/);
});

test('ugyldig LaTeX vises som skrevet', () => {
  assert.match(inline('$\\frac{1}{$'), /\$\\frac\{1\}\{\$/);
  assert.match(blocksHtml([{ type: 'math', text: 'Σ Iᵢₙ \\frac{' }]), /class="math">/);
});

test('kolonner tegnes side om side, med bredde', () => {
  const h = blocksHtml([{ type: 'p', text: 'før' }, { type: 'p', text: 'a', cg: 'g', ci: 0, cw: 0.7 }, { type: 'p', text: 'b', cg: 'g', ci: 1 }, { type: 'p', text: 'etter' }]);
  assert.match(h, /<p>før<\/p>\n<div class="cols"><div class="col" style="flex:0.700 1 0"><p>a<\/p><\/div><div class="col" style="flex:0.500 1 0"><p>b<\/p><\/div><\/div>\n<p>etter<\/p>/);
});

test('lenker blir tekst og HTML escapes', () => {
  assert.equal(inline('Se [[Side|her]] <b>'), 'Se her &lt;b&gt;');
  assert.deepEqual(parseMath('a $x$').map(p => p.t), ['text', 'math']);
});

test('siden tar med KaTeX-stilen bare når den trengs', () => {
  assert.match(pageHtml({ title: 'T', blocks: [{ type: 'math', text: 'x' }] }, { title: 'T' }), /\/p\/_katex\/katex\.min\.css/);
  assert.doesNotMatch(pageHtml({ title: 'T', blocks: [{ type: 'p', text: 'x' }] }, { title: 'T' }), /_katex/);
});

test('KaTeX-filer serveres bare fra dist', () => {
  assert.ok(katexAsset('katex.min.css').body.length > 1000);
  assert.ok(katexAsset('fonts/KaTeX_Main-Regular.woff2'));
  assert.equal(katexAsset('../package.json'), null);
  assert.equal(katexAsset('fonts/../../package.json'), null);
});

test('id-lenker får sidens navn på en publisert side', () => {
  const h = pageHtml({ title: 'T', blocks: [{ type: 'p', text: 'Se [[#k1]], [[#k1|her]] og [[#borte]]' }] }, { title: 'T', pages: { k1: { title: 'Karnaugh' }, borte: { title: 'X', trashed: 1 } } });
  assert.match(h, /<p>Se Karnaugh, her og Slettet side<\/p>/);
});

test('utskrift: ligninger deles ikke over to sider', () => {
  const h = pageHtml({ title: 'M', blocks: [{ type: 'math', text: 'x^2' }] }, { title: 'M' });
  assert.match(h, /@media print\{[^\n]*\.math,\.mdisp,\.katex-display[^}]*break-inside:avoid/);
});

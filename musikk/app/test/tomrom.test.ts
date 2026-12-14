// Trykk på tom plass i spillerlinja. Kjør: node --experimental-strip-types --test test/*.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EGEN_HANDLING, erTomPlass } from '../src/tomromSjekk.ts';

// Et lite stykke «DOM»: hvert element har en rolle eller tagg og en forelder, og closest går oppover.
type El = { tag: string; attr: Record<string, string>; forelder: El | null; closest: (sel: string) => El | null };
function el(tag: string, attr: Record<string, string> = {}, forelder: El | null = null): El {
  const node: El = {
    tag, attr, forelder,
    closest(sel) {
      const deler = sel.split(',').map((d) => d.trim());
      for (let n: El | null = node; n; n = n.forelder) {
        const treff = deler.some((d) => {
          if (/^[a-z]+$/.test(d)) return n!.tag === d;
          const rolle = /^\[role="([^"]+)"\]$/.exec(d);
          if (rolle) return n!.attr.role === rolle[1];
          if (d === '[tabindex]:not([tabindex="-1"])') return n!.attr.tabindex != null && n!.attr.tabindex !== '-1';
          return false;
        });
        if (treff) return n;
      }
      return null;
    },
  };
  return node;
}

const linje = el('div', { tabindex: '0', 'aria-label': 'Åpne spilleren' });
const venstre = el('div', {}, linje);
const tid = el('div', {}, venstre);
const knapp = el('div', { role: 'button', tabindex: '0' }, venstre);
const ikon = el('svg', {}, knapp);
const glider = el('div', { role: 'slider', tabindex: '0' }, linje);
const strek = el('div', {}, glider);
const lenke = el('a', { href: '/artist/1' }, linje);

test('tom plass og tiden i linja åpner spilleren', () => {
  assert.equal(erTomPlass(linje, linje), true);
  assert.equal(erTomPlass(venstre, linje), true);
  assert.equal(erTomPlass(tid, linje), true);
});

test('knapper, ikoner i knapper, glidere og lenker gjør bare sitt', () => {
  assert.equal(erTomPlass(knapp, linje), false);
  assert.equal(erTomPlass(ikon, linje), false);
  assert.equal(erTomPlass(glider, linje), false);
  assert.equal(erTomPlass(strek, linje), false);
  assert.equal(erTomPlass(lenke, linje), false);
});

test('uten DOM-element (f.eks. tekstnode uten closest) åpnes ingenting', () => {
  assert.equal(erTomPlass(null, linje), false);
  assert.equal(erTomPlass({}, linje), false);
});

test('velgeren dekker knapper, lenker, glidere og menyer', () => {
  for (const d of ['button', 'a', 'input', '[role="slider"]', '[role="button"]', '[role="menuitem"]']) assert.ok(EGEN_HANDLING.includes(d), d);
});

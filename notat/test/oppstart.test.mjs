import test from 'node:test';
import assert from 'node:assert/strict';
import { iconLayers, iconMotif, ICON_VARIANTS } from '../src/brand.mjs';
import { notatStart } from '../src/notatStart.mjs';

test('oppstarten bruker rygg, ark og alle fem originalstreker i riktig rekkefølge', () => {
  const lag = iconLayers(ICON_VARIANTS.b);
  assert.equal(lag.length,7);
  assert.equal(lag.join(''),iconMotif(ICON_VARIANTS.b));
  const html = notatStart();
  assert.deepEqual([...html.matchAll(/data-start="(\d+)"/g)].map(m=>Number(m[1])),[0,90,180,270,360,450,540]);
  assert.equal(html.match(/<rect /g).length,5);
  assert.ok(html.includes('SKJOLD <span>Notater</span>'));
});

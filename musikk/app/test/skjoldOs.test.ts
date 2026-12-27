import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bakSkjoldOs, erPersonlig, erUlagret, kanLaste } from '../src/skjoldOs.ts';

test('mobilappene er aldri bak Skjold OS', () => assert.equal(bakSkjoldOs('studio-session'), false));
test('laster ikke «/» i ring', () => {
  assert.equal(kanLaste(null, 1_000_000), true);
  assert.equal(kanLaste('990000', 1_000_000), false);
  assert.equal(kanLaste('900000', 1_000_000), true);
  assert.equal(kanLaste('tull', 1_000_000), true);
});
test('bare skrevet tekst teller som ulagret', () => {
  const f = { isConnected: true, value: 'Min liste', type: 'text', placeholder: 'Navn' };
  assert.equal(erUlagret(f), true);
  assert.equal(erUlagret({ ...f, value: '  ' }), false);
  assert.equal(erUlagret({ ...f, isConnected: false }), false);
  assert.equal(erUlagret({ ...f, placeholder: 'Søk i innstillinger' }), false);
});
test('ny bruker arver ikke den forrige, men oppsettet av nettleseren blir', () => {
  for (const k of ['klang.player', 'klang.resume.12', 'klang.homePlaylist']) assert.equal(erPersonlig(k), true);
  for (const k of ['klang.sidebar', 'klang.serverUrl', 'klang.nyheterSett']) assert.equal(erPersonlig(k), false);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gyldig, tidIgjen } from '../src/godkjenn.ts';

const f = { rid: 'abc123456', navn: 'Safari', sted: 'Bergen', t: 1000, valg: [26, 48, 73] };
test('Tre ulike tosifrede tall, ett trykk bare med eksplisitt flagg', () => {
  assert.ok(gyldig(f));
  assert.ok(gyldig({ ...f, trykk: true }));
  assert.ok(!gyldig({ ...f, trykk: 'false' as unknown as boolean }));
  for (const valg of [[26, 26, 73], [26, 48], [1, 48, 73], [26, 48, 100]]) assert.ok(!gyldig({ ...f, valg }));
});
test('Utløper etter tre minutter selv om appen har vært i bakgrunnen', () => {
  assert.equal(tidIgjen(f, 1179999), 1);
  assert.equal(tidIgjen(f, 1180000), 0);
  assert.equal(tidIgjen(f, 1200000), 0);
});

import { varselId, fraVarsel } from '../src/godkjenn.ts';
test('Kaldstart og varmt trykk henter kun den aktuelle, fortsatt gyldige forespørselen', () => {
  const a = { ...f, rid: 'abc123456789', t: Math.floor(Date.now()/1000) };
  const b = { ...a, rid: 'xyz123456789' };
  assert.equal(varselId({ skjoldRid: b.rid }), b.rid);
  assert.equal(varselId({ skjoldRid: 'https://test' }), undefined);
  assert.equal(varselId({ url: 'skjoldklang://foo' }), undefined);
  assert.equal(fraVarsel([a, b], b.rid), b);
  assert.equal(fraVarsel([a], b.rid), undefined);
  assert.equal(fraVarsel([a, { ...b, t: b.t - 180 }], b.rid), undefined);
});

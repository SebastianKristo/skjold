import assert from 'node:assert/strict';
import test from 'node:test';
import { ingenBoker } from '../src/ingenBoker.ts';

test('i Skjold OS vises det til oppsettet, ikke til miljøvariabler', () => {
  for (const fane of ['lyd', 'les'] as const) {
    assert.match(ingenBoker(fane, true), /Skjold OS/);
    assert.doesNotMatch(ingenBoker(fane, true), /KLANG_/);
  }
});

test('på en egen server vises riktig variabel for hver fane', () => {
  assert.match(ingenBoker('lyd', false), /KLANG_LYDBOK_DIR/);
  assert.match(ingenBoker('les', false), /KLANG_EBOK_DIR/);
});

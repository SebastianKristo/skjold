// Kjør: node --experimental-strip-types --test test/*.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { velgVarighet } from '../src/varighet.ts';

test('sang: metadataene vinner over en feil VBR-lengde fra strømmen («Cut the Bridge»: 3:48, ikke 2:38)', () => {
  assert.equal(velgVarighet({ durationMs: 228_000 }, 158), 228);
});

test('sang uten metadata: strømmens lengde brukes', () => {
  assert.equal(velgVarighet({}, 201.5), 201.5);
});

test('ukjent lengde fra strømmen (transkoding): Infinity, NaN og 0 gir metadataene', () => {
  assert.equal(velgVarighet({ durationMs: 180_000 }, Infinity), 180);
  assert.equal(velgVarighet({ durationMs: 180_000 }, NaN), 180);
  assert.equal(velgVarighet({ durationMs: 180_000 }, 0), 180);
  assert.equal(velgVarighet({}, Infinity), 0);
});

test('podkast og lydbok: strømmen vinner, feeden er reserve', () => {
  assert.equal(velgVarighet({ durationMs: 3_600_000, podcast: {} }, 3590), 3590);
  assert.equal(velgVarighet({ durationMs: 3_600_000, podcast: {} }, Infinity), 3600);
  assert.equal(velgVarighet({ durationMs: 1000, book: {} }, 5000), 5000);
});

test('radio: ingen lengde', () => {
  assert.equal(velgVarighet({ radio: {} }, Infinity), 0);
});

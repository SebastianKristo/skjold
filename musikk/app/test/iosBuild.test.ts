import { test } from 'node:test';
import assert from 'node:assert/strict';
import ios from '../scripts/iosBuild.cjs';

test('byggnumre passer Google Cast og øker ved midnatt og vintertid', () => {
  const tider = ['2026-10-25T00:59Z', '2026-10-25T01:00Z', '2026-12-22T19:37Z', '2026-12-31T23:59Z', '2027-01-01T00:00Z'];
  let sist = 0;
  for (const tid of tider) {
    const nummer = ios.buildNumber(new Date(tid));
    assert.match(nummer, /^[1-9]\d{0,3}\.\d{1,2}\.\d{1,2}$/);
    const tall = nummer.split('.').reduce((sum, v) => sum * 1_000_000 + Number(v), 0);
    assert.ok(tall > sist);
    sist = tall;
  }
});

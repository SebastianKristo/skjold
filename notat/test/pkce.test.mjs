// SHA-256 i JavaScript (reserve når crypto.subtle mangler, f.eks. web-appen på http://192.168.1.20).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { sha256, lagPkce } from '../src/pkce.js';

const hex = b => Buffer.from(b).toString('hex');
test('sha256 stemmer med node:crypto for mange lengder', () => {
  for (const n of [0, 1, 3, 43, 55, 56, 63, 64, 65, 119, 120, 1000]) {
    const data = new Uint8Array(n).map((_, i) => (i * 31 + n) & 255);
    assert.equal(hex(sha256(data)), createHash('sha256').update(data).digest('hex'), 'lengde ' + n);
  }
});
test('lagPkce: challenge er SHA-256 av verifier i base64url', () => {
  const { verifier, challenge } = lagPkce();
  assert.match(verifier, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(challenge, createHash('sha256').update(verifier).digest('base64url'));
});

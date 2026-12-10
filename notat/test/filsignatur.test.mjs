import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { sha256, hmac, b64url, fileSig, signFileUrl } from '../src/filsignatur.mjs';

// Signerte fil-adresser i appen (src/filsignatur.mjs). Samme regning som server/filer.js, sjekket mot node:crypto.
test('SHA-256 og HMAC er som i node:crypto', () => {
  for (const n of [0, 1, 55, 56, 63, 64, 65, 119, 120, 1000]) {
    const b = crypto.randomBytes(n);
    assert.equal(Buffer.from(sha256(b)).toString('hex'), crypto.createHash('sha256').update(b).digest('hex'), 'sha256 ' + n);
    assert.equal(b64url(b), b.toString('base64url'), 'base64url ' + n);
    const k = crypto.randomBytes(n % 100);
    assert.equal(Buffer.from(hmac(k, b)).toString('hex'), crypto.createHmac('sha256', k).update(b).digest('hex'), 'hmac ' + n);
  }
});

test('signaturen per fil og adressen', () => {
  const key = 'n0kkel_fra-serveren', id = 'abcDEF123_-xyz';
  assert.equal(fileSig(key, id), crypto.createHmac('sha256', key).update(id).digest('base64url').slice(0, 22));
  const u = signFileUrl('/api/files/' + id, { u: 4, exp: 1800000000, key });
  assert.equal(u, `/api/files/${id}?u=4&exp=1800000000&sig=${fileSig(key, id)}`);
  assert.equal(signFileUrl('/api/files/' + id, { u: 4, exp: 1800000000, key }), u, 'samme adresse hver gang (hurtiglager)');
  assert.equal(signFileUrl('data:image/png;base64,AAAA', { u: 4, exp: 1, key }), null);
  assert.equal(signFileUrl('/api/files/../x', { u: 4, exp: 1, key }), null);
});

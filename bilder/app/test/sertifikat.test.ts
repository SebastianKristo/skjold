import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { erLokalAdresse } from '../src/innloggingPlassholder.ts';
import { derFra, gyldigTrust, kjennemerke, kort, likUtsteder } from '../src/sertifikat.ts';

const sha256 = async (d: Uint8Array) => { const b = createHash('sha256').update(d).digest(); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
// Et lite «sertifikat»: DER begynner alltid med 0x30 (SEQUENCE).
const DER = new Uint8Array([0x30, 0x82, 0x01, 0x0a, ...Array.from({ length: 40 }, (_, i) => (i * 7 + 3) & 255)]);
const HEX = createHash('sha256').update(DER).digest('hex');
const pem = (der: Uint8Array) => new TextEncoder().encode('-----BEGIN CERTIFICATE-----\n' + Buffer.from(der).toString('base64').replace(/(.{20})/g, '$1\n') + '\n-----END CERTIFICATE-----\n');

test('Kjennemerket er SHA-256 over sertifikatet i DER-form', async () => {
  assert.equal(await kjennemerke(DER, sha256), 'sha256:' + HEX);
});

test('PEM og DER gir samme kjennemerke', async () => {
  assert.deepEqual([...derFra(pem(DER))!], [...DER]);
  assert.equal(await kjennemerke(pem(DER), sha256), 'sha256:' + HEX);
  for (const lengde of [41, 42, 43]) { const d = DER.subarray(0, lengde); assert.deepEqual([...derFra(pem(d))!], [...d]); }
});

test('Noe som ikke er et sertifikat gir ikke noe kjennemerke', async () => {
  assert.equal(await kjennemerke(new TextEncoder().encode('<html>Ikke funnet</html>'), sha256), null);
  assert.equal(await kjennemerke(new Uint8Array(0), sha256), null);
});

test('De første 20 tegnene vises i grupper på fire', () => {
  assert.equal(kort('sha256:abcd1234ef567890aaaabbbbccccdddd' + '0'.repeat(32)), 'ABCD 1234 EF56 7890 AAAA');
  assert.equal(kort('sha256:' + HEX), HEX.slice(0, 20).toUpperCase().match(/.{4}/g)!.join(' '));
});

test('trust fra serveren: gyldig, null og feil form', () => {
  const pin = 'sha256:' + HEX;
  assert.deepEqual(gyldigTrust({ pin, short: 'ABCD 1234', issuer: '/skjold-ca.crt' }), { pin, short: 'ABCD 1234' });
  assert.equal(gyldigTrust({ pin }).short, kort(pin));
  assert.equal(gyldigTrust(null), null);
  assert.equal(gyldigTrust(undefined), null);
  assert.equal(gyldigTrust({ pin: 'sha256:ABC' }), null);
  assert.equal(gyldigTrust({ pin: HEX }), null);
});

test('Lik og ulik utsteder', () => {
  assert.equal(likUtsteder('sha256:' + HEX, 'sha256:' + HEX), true);
  assert.equal(likUtsteder('sha256:' + HEX, 'sha256:' + '0'.repeat(64)), false);
  assert.equal(likUtsteder('sha256:' + HEX, null), false);
  // Uten lagret kjennemerke (offentlig adresse eller server uten egen utsteder) er det ingen låsing.
  assert.equal(likUtsteder(null, 'sha256:' + HEX), true);
  assert.equal(likUtsteder(null, null), true);
});

test('Bare lokale adresser låses, ikke offentlige', () => {
  for (const a of ['192.168.1.20', '10.0.0.5', '172.16.4.1', '172.31.255.1', 'skjold.local', 'https://192.168.1.20:12283/api'])
    assert.equal(erLokalAdresse(a), true, a);
  for (const a of ['eksempel.no', 'bilder.eksempel.no', '172.32.0.1', '8.8.8.8', '193.168.1.20', 'skjold.local.eksempel.no', 'ikke-skjold.local'])
    assert.equal(erLokalAdresse(a), false, a);
});

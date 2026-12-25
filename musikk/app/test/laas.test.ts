import assert from 'node:assert/strict';
import { createHash, X509Certificate } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { dom, kjennemerke, kortKjennemerke, lesTillit, pinForLagring, sha256, skalLaases, tilDer } from '../src/innlogging/laas.ts';
import { PLASSHOLDER } from '../src/innlogging/plassholder.ts';

const node = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');
const pin = (tegn: string) => 'sha256:' + tegn.repeat(64);

test('lås: SHA-256 er lik Nodes egen for tomme, korte og lange data', () => {
  for (const n of [0, 1, 55, 56, 63, 64, 65, 119, 120, 1000, 5000]) {
    const data = Uint8Array.from({ length: n }, (_, i) => (i * 31 + n) % 256);
    assert.equal(sha256(data), node(data), String(n));
  }
});

test('lås: kjennemerket regnes over DER, likt for PEM og DER', (t) => {
  let pem: string;
  try {
    const mappe = mkdtempSync(join(tmpdir(), 'laas-'));
    execFileSync('openssl', ['req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-nodes', '-days', '2', '-subj', '/CN=Testutsteder',
      '-keyout', join(mappe, 'k.pem'), '-out', join(mappe, 'c.pem')], { stdio: 'ignore' });
    pem = readFileSync(join(mappe, 'c.pem'), 'utf8');
  } catch { t.skip('openssl finnes ikke her'); return; }
  const der = new Uint8Array(new X509Certificate(pem).raw);
  assert.deepEqual([...tilDer(pem)!], [...der]);
  assert.equal(kjennemerke(pem), 'sha256:' + node(der));
  assert.equal(kjennemerke(der), kjennemerke(pem));
});

test('lås: ugyldig sertifikat gir ikke noe kjennemerke', () => {
  assert.equal(kjennemerke('ikke et sertifikat'), null);
  assert.equal(kjennemerke('-----BEGIN CERTIFICATE-----\n!!!!\n-----END CERTIFICATE-----'), null);
  assert.equal(kjennemerke(new Uint8Array([1, 2, 3, 4, 5, 6])), null);
});

test('lås: de første 20 tegnene vises i grupper på fire, og tomt når det ikke finnes', () => {
  assert.equal(kortKjennemerke('sha256:abcd1234ef567890aaaa' + '0'.repeat(44)), 'ABCD 1234 EF56 7890 AAAA');
  for (const tomt of [null, undefined, '', 'sha256:abc', 'md5:' + 'a'.repeat(64)]) assert.equal(kortKjennemerke(tomt), '');
});

test('lås: trust lik null, 404 eller ugyldig gir ingen låsing', () => {
  for (const svar of [null, undefined, {}, { pin: 'sha256:kort' }, { pin: 5 }]) assert.equal(lesTillit(svar), null);
  const t = lesTillit({ pin: pin('A'), short: 'noe annet', issuer: '/skjold-ca.crt' });
  assert.deepEqual(t, { pin: pin('a'), short: 'AAAA AAAA AAAA AAAA AAAA', issuer: '/skjold-ca.crt' });
  assert.equal(pinForLagring('https://192.168.1.20', null), null);
});

test('lås: bare lokale adresser låses, eget domene følger vanlig kontroll', () => {
  for (const a of ['https://192.168.1.20', 'https://192.168.1.20:8443/x', 'https://10.0.0.5', 'https://172.16.0.1', 'https://172.31.255.1', 'https://skjold.local', 'https://SKJOLD.local:443'])
    assert.equal(skalLaases(a), true, a);
  for (const a of ['https://musikk.eksempel.no', 'https://172.32.0.1', 'https://8.8.8.8', 'https://192.168.1.999', 'https://skjold.local.eksempel.no', 'https://annen.local', 'tull'])
    assert.equal(skalLaases(a), false, a);
  assert.equal(pinForLagring('https://musikk.eksempel.no', lesTillit({ pin: pin('a') })), null);
  assert.equal(pinForLagring('https://192.168.1.20', lesTillit({ pin: pin('a') })), pin('a'));
});

test('lås: lik utsteder stemmer, ulik eller ukjent utsteder stopper, uten lagret pin er alt som før', () => {
  const lokal = 'https://192.168.1.20';
  assert.equal(dom(lokal, pin('a'), pin('A')), 'stemmer');
  assert.equal(dom(lokal, pin('a'), pin('b')), 'stopp');
  assert.equal(dom(lokal, pin('a'), null), 'stopp');
  assert.equal(dom(lokal, pin('a'), 'tull'), 'stopp');
  assert.equal(dom(lokal, null, pin('b')), 'ulaast');
  assert.equal(dom('https://musikk.eksempel.no', pin('a'), pin('b')), 'ulaast');
});

test('lås: rutene og regelen for lokal adresse ligger i plassholderfila', () => {
  assert.equal(PLASSHOLDER.laas.tillit, '/api/trust');
  assert.equal(PLASSHOLDER.laas.utsteder, '/skjold-ca.crt');
  const kilde = readFileSync(new URL('../src/innlogging/laas.ts', import.meta.url), 'utf8');
  assert.doesNotMatch(kilde, /\/api\/trust|skjold-ca\.crt|skjold\.local|192\.168/);
});

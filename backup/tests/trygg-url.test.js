'use strict';
// Adresser Backup henter fra selv: hjemmenettet er lov, metadata-tjenestene til skyleverandører aldri (heller ikke pakket i IPv6).
const { test } = require('node:test');
const assert = require('node:assert');
const { erTrygg } = require('../trygg-url');

test('metadata-adressene stoppes, også som IPv4 i IPv6 og som tall', () => {
  for (const u of ['http://169.254.169.254/latest', 'http://[::ffff:169.254.169.254]/', 'http://[::ffff:a9fe:a9fe]/', 'http://2852039166/',
    'http://0.0.0.0/', 'http://[::]/', 'http://[fe80::1]/', 'http://[fd00:ec2::254]/', 'http://metadata.google.internal/', 'file:///etc/passwd',
    'http://bruker:passord@192.168.1.20/']) assert.strictEqual(erTrygg(u), false, u);
  for (const u of ['http://192.168.1.20:4747/', 'http://[::ffff:192.168.1.20]/', 'https://musikk.eksempel.no', 'http://100.101.102.103:8090/'])
    assert.strictEqual(erTrygg(u), true, u);
});

// DNS-rebinding: IP-adressen sjekkes ved selve tilkoblingen, ikke bare når adressen lagres.
const http = require('node:http');
const { lagOppslag, lagTryggFetch, hentMedOppslag, ipForbudt } = require('../trygg-url');

test('IP-adressene ved tilkoblingen: metadata stoppes, også pakket i IPv6; hjemmenettet og offentlige adresser er lov', () => {
  for (const ip of ['169.254.169.254', '::ffff:a9fe:a9fe', '::ffff:169.254.169.254', '0.0.0.0', 'fe80::1', 'fd00:ec2::254', '::', 'ikke-ip']) assert.strictEqual(ipForbudt(ip), true, ip);
  for (const ip of ['93.184.216.34', '192.168.1.20', '100.101.102.103', '127.0.0.1', '2606:4700:4700::1111']) assert.strictEqual(ipForbudt(ip), false, ip);
});

test('et navn som bytter til metadata-adressen ved tilkoblingen, stoppes', async () => {
  let treff = 0;
  const srv = http.createServer((req, res) => { treff++; res.end('hei') });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const port = srv.address().port;
  try {
    // Første oppslag (f.eks. en sjekk) gir en offentlig adresse, det neste (tilkoblingen) metadata-adressen.
    let kall = 0;
    const vippe = async () => (kall++ === 0 ? ['93.184.216.34'] : ['169.254.169.254']);
    const forhånd = await vippe('rebind.eksempel.no');
    assert.ok(!forhånd.some(ipForbudt));
    const f = lagTryggFetch({ forbudt: ipForbudt, slåOpp: vippe });
    await assert.rejects(f(`http://rebind.eksempel.no:${port}/`), e => e.code === 'EFORBUDT');
    await assert.rejects(lagTryggFetch({ forbudt: ipForbudt, slåOpp: async () => ['::ffff:a9fe:a9fe'] })('http://m.eksempel.no/'), e => e.code === 'EFORBUDT');
    assert.strictEqual(treff, 0);
    // Tillatt adresse: hentes som med fetch, og omdirigeringer følges med ny sjekk.
    const ok = lagTryggFetch({ forbudt: ipForbudt, slåOpp: async () => ['127.0.0.1'] });
    const r = await ok(`http://hjem.eksempel.no:${port}/`);
    assert.strictEqual(r.status, 200);
    assert.strictEqual(await r.text(), 'hei');
  } finally { srv.close() }
});

test('oppslaget gir offentlige adresser videre til tilkoblingen', async () => {
  const opp = lagOppslag(ipForbudt, async () => ['93.184.216.34', '2606:4700:4700::1111']);
  const alle = await new Promise(r => opp('a.eksempel.no', { all: true }, (e, l) => r(l)));
  assert.deepStrictEqual(alle, [{ address: '93.184.216.34', family: 4 }, { address: '2606:4700:4700::1111', family: 6 }]);
  const én = await new Promise(r => opp('a.eksempel.no', { family: 4 }, (e, a, f) => r([a, f])));
  assert.deepStrictEqual(én, ['93.184.216.34', 4]);
  assert.strictEqual(typeof hentMedOppslag, 'function');
});

'use strict';
// DNS-rebinding: proxyen for andre enn eieren sjekker IP-adressen ved selve tilkoblingen (trygg-tilkobling.js).
const { test } = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const net = require('node:net');
const { privatIp, lagOppslag, lagTryggFetch } = require('../trygg-tilkobling');

test('private og reserverte adresser kjennes igjen, også IPv4 pakket i IPv6', () => {
  for (const ip of ['127.0.0.1', '10.0.0.1', '192.168.1.20', '172.16.0.1', '100.64.0.1', '169.254.169.254', '0.0.0.0', '224.0.0.1',
    '::1', '::', 'fe80::1', 'fc00::1', 'fd12::1', 'ff02::1', '::ffff:127.0.0.1', '::ffff:a9fe:a9fe', '::ffff:7f00:1', 'ikke-ip']) assert.strictEqual(privatIp(ip), true, ip);
  for (const ip of ['93.184.216.34', '1.1.1.1', '2606:4700:4700::1111']) assert.strictEqual(privatIp(ip), false, ip);
});

test('et navn som er offentlig ved sjekken og 127.0.0.1 ved tilkoblingen, avvises', async () => {
  let treff = 0;
  const srv = http.createServer((req, res) => { treff++; res.end('hjemme') });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const port = srv.address().port;
  try {
    let kall = 0;
    const vippe = async () => (kall++ === 0 ? ['93.184.216.34'] : ['127.0.0.1']);
    assert.ok(!(await vippe('rebind.eksempel.no')).some(privatIp)); // sjekken før (privatVert) ser en offentlig adresse
    const f = lagTryggFetch({ forbudt: privatIp, slåOpp: vippe });
    await assert.rejects(f(`http://rebind.eksempel.no:${port}/`), e => e.code === 'EFORBUDT');
    await assert.rejects(lagTryggFetch({ forbudt: privatIp, slåOpp: async () => ['::ffff:7f00:1'] })(`http://m.eksempel.no:${port}/`), e => e.code === 'EFORBUDT');
    // Minecraft (net.createConnection) bruker samme oppslag.
    const opp = lagOppslag(privatIp, vippe);
    await assert.rejects(new Promise((ok, nei) => { const s = net.createConnection({ host: 'rebind.eksempel.no', port, lookup: opp }); s.on('connect', () => { s.destroy(); ok() }); s.on('error', nei) }), e => e.code === 'EFORBUDT');
    assert.strictEqual(treff, 0);
  } finally { srv.close() }
});

test('vanlige offentlige adresser gis videre til tilkoblingen', async () => {
  const opp = lagOppslag(privatIp, async () => ['93.184.216.34', '2606:4700:4700::1111']);
  const alle = await new Promise(r => opp('a.eksempel.no', { all: true }, (e, l) => r(l)));
  assert.deepStrictEqual(alle, [{ address: '93.184.216.34', family: 4 }, { address: '2606:4700:4700::1111', family: 6 }]);
  const én = await new Promise(r => opp('a.eksempel.no', { family: 6 }, (e, a, f) => r([a, f])));
  assert.deepStrictEqual(én, ['2606:4700:4700::1111', 6]);
});

test('når adressen er tillatt, hentes den som med fetch (og omdirigeringer sjekkes på nytt)', async () => {
  const srv = http.createServer((req, res) => {
    if (req.url === '/flytt') { res.writeHead(302, { location: `http://hjemme.eksempel.no:${srv.address().port}/` }); return res.end() }
    res.writeHead(200, { 'content-type': 'text/plain' }); res.end('ok');
  });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const port = srv.address().port;
  try {
    // «ute.eksempel.no» godtas av testreglene, «hjemme.eksempel.no» ikke.
    const forbudt = ip => ip === '10.9.9.9';
    const slåOpp = async v => (v === 'hjemme.eksempel.no' ? ['10.9.9.9'] : ['127.0.0.1']);
    const f = lagTryggFetch({ forbudt, slåOpp });
    const r = await f(`http://ute.eksempel.no:${port}/`);
    assert.strictEqual(r.status, 200);
    assert.strictEqual(await r.text(), 'ok');
    assert.strictEqual((await f(`http://ute.eksempel.no:${port}/flytt`, { redirect: 'manual' })).status, 302);
    await assert.rejects(f(`http://ute.eksempel.no:${port}/flytt`), e => e.code === 'EFORBUDT');
  } finally { srv.close() }
});

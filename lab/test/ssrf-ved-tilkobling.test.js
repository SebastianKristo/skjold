// DNS-rebinding: bildeproxyen (glimt/settings.js), oppskriftene (mat/recipes.js) og nyhetsikonene (nyheter/categories.js)
// henter med pinnedFetch86 (net/local-fetch.js), som sjekker adressen ved selve tilkoblingen (nyheter/saved.js).
// Et navn som peker på en offentlig adresse når det sjekkes og på 127.0.0.1 når det kobles til, stoppes derfor.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';

test('pinnedFetch86 avviser en privat adresse ved tilkoblingen, og serveren får ingen forespørsel', async () => {
  let treff = 0;
  const srv = http.createServer((req, res) => { treff++; res.end('hjemme'); });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const { port } = srv.address();
  try {
    const { pinnedFetch86, isSsrfError86 } = await import('../server/net/local-fetch.js');
    // «localhost» slås opp i tilkoblingen (ikke på forhånd), og gir 127.0.0.1: avvist der.
    const e = await pinnedFetch86(`http://localhost:${port}/`, { redirect: 'manual' }).then(() => null, (x) => x);
    assert.ok(e && isSsrfError86(e), `forventet ESSRF, fikk ${e?.message}`);
    assert.equal(treff, 0);
  } finally { srv.close(); }
});

test('IPv4 pakket i IPv6 og vanlige offentlige adresser', async () => {
  const { blockedIp73 } = await import('../server/nyheter/saved.js');
  for (const ip of ['::ffff:a9fe:a9fe', '::ffff:169.254.169.254', '::ffff:7f00:1', '127.0.0.1', '169.254.169.254', '100.64.0.1', 'fe80::1', 'fc00::1', '::1', '0.0.0.0', '224.0.0.1']) assert.equal(blockedIp73(ip), true, ip);
  for (const ip of ['93.184.216.34', '1.1.1.1', '2606:4700:4700::1111']) assert.equal(blockedIp73(ip), false, ip);
});

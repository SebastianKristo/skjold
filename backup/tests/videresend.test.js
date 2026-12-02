// Videresending for Skjold Media (videresend.js): token, Tailscale, tillatte verter, avviste verter og omdirigeringer,
// private adresser, overskriftene som sendes videre, strømming og «siste forespørsler». Kjør:  node --test tests/
// Kilden er en falsk fetch (ingen ekte nett). Til slutt: at rutene finnes i den ekte serveren.
'use strict';
const { test, before, after, describe } = require('node:test');
const assert = require('node:assert');
const http = require('http');
const V = require('../videresend');
const { startServer } = require('./hjelp');

const TOKEN = 'delt-hemmelig-token-for-test-123';

describe('rene hjelpere', () => {
  test('tillatte verter: vertsnavnet selv og undervertene, aldri IP-adresser', () => {
    const l = ['svt.se', '*.svtplay.se', '.dr.dk'];
    assert.ok(V.vertOk('svt.se', l));
    assert.ok(V.vertOk('api.svt.se', l));
    assert.ok(V.vertOk('SVT1-A.Akamai.svtplay.se', l));
    assert.ok(V.vertOk('www.dr.dk', l));
    assert.ok(!V.vertOk('evilsvt.se', l), 'ikke bare slutten av navnet');
    assert.ok(!V.vertOk('svt.se.evil.com', l));
    assert.ok(!V.vertOk('127.0.0.1', ['127.0.0.1']));
    assert.ok(!V.vertOk('', l));
  });
  test('SVTs CDN er tillatt som standard, og legges til i eldre oppsett som har svt.se', async () => {
    assert.ok(V.vertOk('svt-live-channel.akamaized.net', V.STANDARD_VERTER));
    assert.ok(!V.vertOk('annen.akamaized.net', V.STANDARD_VERTER), 'ikke hele Akamai');
    const cfg = { videresend: { på: true, token: TOKEN, verter: ['svt.se', 'svtplay.se', 'svtstatic.se'] } };
    const v = V({ cfg, saveCfg: () => {}, fetchImpl: async () => { throw new Error('ingen nett i testen') } });
    const res = { writeHead() {}, end(b) { this.body = JSON.parse(b) } };
    await v.publicRoute('/api/videresend/status', { method: 'GET', headers: { authorization: 'Bearer ' + TOKEN }, socket: { remoteAddress: '127.0.0.1' } }, res, null, new URL('http://x/api/videresend/status'));
    assert.ok(cfg.videresend.verter.includes('svt-live-channel.akamaized.net'));
    // Fjerner eieren den senere, kommer den ikke tilbake
    cfg.videresend.verter = ['svt.se'];
    await v.publicRoute('/api/videresend/status', { method: 'GET', headers: { authorization: 'Bearer ' + TOKEN }, socket: { remoteAddress: '127.0.0.1' } }, res, null, new URL('http://x/api/videresend/status'));
    assert.deepStrictEqual(cfg.videresend.verter, ['svt.se']);
  });
  test('målet: bare https, port 443, ingen passord, ingen IP', () => {
    const l = ['svt.se'];
    assert.ok(V.sjekkMål('https://api.svt.se/video/ch-svt1', l).url);
    assert.match(V.sjekkMål('http://api.svt.se/', l).feil, /https/);
    assert.match(V.sjekkMål('https://api.svt.se:8443/', l).feil, /443/);
    assert.match(V.sjekkMål('https://a:b@api.svt.se/', l).feil, /passord/);
    assert.match(V.sjekkMål('https://[::1]/', l).feil, /IP/);
    assert.match(V.sjekkMål('https://10.0.0.1/', l).feil, /IP/);
    const nei = V.sjekkMål('https://example.org/', l);
    assert.match(nei.feil, /ikke tillatt/); assert.strictEqual(nei.vert, 'example.org');
  });
  test('private adresser og Tailscale', () => {
    for (const ip of ['10.1.2.3', '192.168.1.20', '172.20.0.1', '127.0.0.1', '169.254.169.254', '100.101.102.103', '::1', 'fd7a:115c:a1e0::5', 'fe80::1', '::ffff:192.168.1.1']) assert.ok(V.ipPrivat(ip), ip);
    for (const ip of ['151.101.1.1', '2a04:4e42::1', '100.128.0.1']) assert.ok(!V.ipPrivat(ip), ip);
    for (const a of ['100.64.0.1', '100.127.255.254', '::ffff:100.70.1.2', 'fd7a:115c:a1e0:ab12::1', '127.0.0.1', '::1']) assert.ok(V.fraTailscale(a), a);
    for (const a of ['192.168.1.20', '100.128.0.1', '8.8.8.8', 'fd00::1']) assert.ok(!V.fraTailscale(a), a);
  });
  test('landet fra Cloudflare-trace eller JSON', () => {
    assert.strictEqual(V.landFra('ip=192.0.2.1\nloc=SE\n'), 'SE');
    assert.strictEqual(V.landFra('{"country":"se"}'), 'SE');
    assert.strictEqual(V.landFra('<html>'), null);
  });
});

describe('videresendingen (falsk kilde)', () => {
  const cfg = {}; let lagret = 0; const hentet = [];
  let ventPåKlient = null;
  // Falsk internett: SVT svarer, en omdirigering, et segment som strømmes i to deler
  const fetchImpl = async (u, o = {}) => {
    hentet.push({ u, headers: o.headers || {} });
    const url = new URL(u);
    if (url.hostname === 'www.cloudflare.com') return new Response('ip=192.0.2.9\nloc=SE\n');
    if (url.pathname === '/svt1/master.m3u8') return new Response('#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=1\n720/i.m3u8\n', { headers: { 'content-type': 'application/vnd.apple.mpegurl' } });
    if (url.pathname === '/flytt') return new Response(null, { status: 302, headers: { location: 'https://cdn.svt.se/ny/master.m3u8' } });
    if (url.pathname === '/ut') return new Response(null, { status: 302, headers: { location: 'https://evil.example.org/x' } });
    if (url.pathname === '/ny/master.m3u8') return new Response('#EXTM3U\n');
    // Som fetch etter utpakking: kroppen er ukomprimert, men content-length er fra den komprimerte (gzip) kroppen
    if (url.pathname === '/video/ch-svt1') return new Response(JSON.stringify({ videoReferences: [{ format: 'hls', url: 'https://svt.se/l.m3u8' }], fyll: 'x'.repeat(400) }), { headers: { 'content-type': 'application/json', 'content-encoding': 'gzip', 'content-length': '120' } });
    if (url.pathname === '/seg.ts') {
      let del = 0;
      const body = new ReadableStream({ async pull(c) {
        if (del === 0) { c.enqueue(new Uint8Array(1000).fill(0x47)); del++; return }
        await new Promise(r => { ventPåKlient = r });   // del 2 sendes først når klienten har fått del 1: ekte strømming
        c.enqueue(new Uint8Array(500).fill(1)); c.close();
      } });
      return new Response(body, { status: o.headers && o.headers.range ? 206 : 200, headers: { 'content-type': 'video/mp2t', 'content-length': '1500', ...(o.headers && o.headers.range ? { 'content-range': 'bytes 0-1499/9000' } : {}) } });
    }
    return new Response('ukjent', { status: 404 });
  };
  const oppslag = async h => (h === 'intern.svt.se' ? ['192.168.1.20'] : ['151.101.1.1']);
  const v = V({ cfg, saveCfg: () => lagret++, navn: () => 'Hytta', versjon: '3.8.0', fetchImpl, oppslag });
  const json = (res, code, o) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)) };
  const body = req => new Promise(r => { let b = ''; req.on('data', d => b += d); req.on('end', () => r(JSON.parse(b || '{}'))) });
  let base = '';
  const srv = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    if (await v.publicRoute(url.pathname, req, res, json, url)) return;
    if (await v.route(url.pathname, req, res, json, body)) return;
    json(res, 404, {});
  });
  before(async () => { await new Promise(r => srv.listen(0, '127.0.0.1', r)); base = 'http://127.0.0.1:' + srv.address().port });
  after(() => srv.close());
  const hent = (u, h = {}) => fetch(base + '/api/videresend?u=' + encodeURIComponent(u), { headers: { authorization: 'Bearer ' + TOKEN, ...h } });

  test('ikke satt opp, så av: 503 – ingen henting', async () => {
    let r = await hent('https://api.svt.se/x');
    assert.strictEqual(r.status, 503); assert.strictEqual(r.headers.get('x-skjold-videresend'), 'feil');
    // Slått på: tokenet lages
    const s = await (await fetch(base + '/api/videresend/innstillinger', { method: 'POST', body: JSON.stringify({ på: true }) })).json();
    assert.strictEqual(s.på, true); assert.ok(s.token.length >= 24); assert.deepStrictEqual(s.verter, V.STANDARD_VERTER);
    cfg.videresend.token = TOKEN;
    cfg.videresend.på = false;
    r = await hent('https://api.svt.se/x');
    assert.strictEqual(r.status, 503); assert.match((await r.json()).error, /slått av/);
    cfg.videresend.på = true;
    assert.strictEqual(hentet.length, 0);
  });

  test('komprimert svar fra kilden: ukomprimert fra kilden, hele JSON-en kommer fram (ikke avkortet)', async () => {
    hentet.length = 0;
    const r = await hent('https://api.svt.se/video/ch-svt1');
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.headers.get('content-length'), null, 'lengden fra den komprimerte kroppen sendes ikke videre');
    const j = await r.json();
    assert.strictEqual(j.videoReferences[0].format, 'hls');
    assert.strictEqual(hentet[0].headers['accept-encoding'], 'identity');
    hentet.length = 0;
  });

  test('token: mangler eller feil gir 401', async () => {
    assert.strictEqual((await fetch(base + '/api/videresend?u=https://api.svt.se/x')).status, 401);
    assert.strictEqual((await hent('https://api.svt.se/x', { authorization: 'Bearer feil' })).status, 401);
    assert.strictEqual((await fetch(base + '/api/videresend/status', { headers: { authorization: 'Bearer feil' } })).status, 401);
    assert.strictEqual(hentet.length, 0);
  });

  test('bare over Tailscale: en adresse utenfor avvises (med mindre eieren slår det av)', async () => {
    const svar = { kode: 0, tekst: '' };
    const res = { headersSent: false, writeHead(c) { svar.kode = c }, end(t) { svar.tekst = t } };
    const req = { method: 'GET', headers: { authorization: 'Bearer ' + TOKEN }, socket: { remoteAddress: '192.168.1.50' } };
    await v.publicRoute('/api/videresend/status', req, res, json, new URL('http://x/api/videresend/status'));
    assert.strictEqual(svar.kode, 403); assert.match(svar.tekst, /Tailscale/);
    req.socket.remoteAddress = '100.70.1.2';
    await v.publicRoute('/api/videresend/status', req, res, json, new URL('http://x/api/videresend/status'));
    assert.strictEqual(svar.kode, 200);
    // Gjennom Skjold-adressen (cloudflared lokalt): ser lokal ut, men avvises
    const tunnel = { ...req, headers: { ...req.headers, 'cf-connecting-ip': '203.0.113.9' }, socket: { remoteAddress: '127.0.0.1' } };
    await v.publicRoute('/api/videresend/status', tunnel, res, json, new URL('http://x/api/videresend/status'));
    assert.strictEqual(svar.kode, 403);
  });

  test('status: navnet, landet og vertene', async () => {
    const s = await (await fetch(base + '/api/videresend/status', { headers: { authorization: 'Bearer ' + TOKEN } })).json();
    assert.deepStrictEqual({ navn: s.navn, land: s.land, landNavn: s.landNavn, på: s.på }, { navn: 'Hytta', land: 'SE', landNavn: 'Sverige', på: true });
    assert.ok(s.verter.includes('svt.se'));
  });

  test('tillatt vert: svaret og overskriftene videre, bare utvalgte overskrifter sendes', async () => {
    hentet.length = 0;
    const r = await hent('https://api.svt.se/svt1/master.m3u8', { cookie: 'hemmelig=1', origin: 'https://www.svtplay.se', 'x-skjold-authorization': 'Bearer pluto-jwt', 'x-annet': 'nei' });
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.headers.get('x-skjold-videresend'), 'ok');
    assert.strictEqual(r.headers.get('x-skjold-url'), 'https://api.svt.se/svt1/master.m3u8');
    assert.strictEqual(r.headers.get('content-type'), 'application/vnd.apple.mpegurl');
    assert.match(await r.text(), /^#EXTM3U/);
    const h = hentet[0].headers;
    assert.strictEqual(h.origin, 'https://www.svtplay.se');
    assert.strictEqual(h.authorization, 'Bearer pluto-jwt', 'kildens egen Authorization (Pluto) kommer fra X-Skjold-Authorization');
    assert.ok(!('cookie' in h) && !('x-annet' in h), 'ingen informasjonskapsler eller andre overskrifter');
    assert.notStrictEqual(h.authorization, 'Bearer ' + TOKEN, 'nodens token sendes aldri til kilden');
  });

  test('avvist vert, IP-adresse, http og privat adresse: 403 uten henting', async () => {
    hentet.length = 0;
    for (const u of ['https://example.org/x', 'https://151.101.1.1/x', 'http://api.svt.se/x', 'https://intern.svt.se/x']) {
      const r = await hent(u);
      assert.strictEqual(r.status, 403, u);
      assert.strictEqual(r.headers.get('x-skjold-videresend'), 'feil');
    }
    assert.strictEqual(hentet.length, 0);
    const s = await (await fetch(base + '/api/videresend/innstillinger')).json();
    assert.ok(s.avvist.includes('example.org'));
    assert.ok(s.siste.some(x => x.vert === 'example.org' && x.avvist));
  });

  test('omdirigeringer følges bare til tillatte verter', async () => {
    let r = await hent('https://api.svt.se/flytt');
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.headers.get('x-skjold-url'), 'https://cdn.svt.se/ny/master.m3u8');
    hentet.length = 0;
    r = await hent('https://api.svt.se/ut');
    assert.strictEqual(r.status, 403);
    assert.match((await r.json()).error, /evil\.example\.org/);
    assert.ok(!hentet.some(x => x.u.includes('evil')));
  });

  test('segmenter strømmes rett gjennom (Range og 206 videre)', async () => {
    const r = await hent('https://cdn.svt.se/seg.ts', { range: 'bytes=0-1499' });
    assert.strictEqual(r.status, 206);
    assert.strictEqual(r.headers.get('content-range'), 'bytes 0-1499/9000');
    const reader = r.body.getReader();
    const første = await reader.read();   // kommer før kilden har sendt resten
    assert.ok(første.value.length >= 1000);
    ventPåKlient();
    let n = første.value.length; for (;;) { const { done, value } = await reader.read(); if (done) break; n += value.length }
    assert.strictEqual(n, 1500);
    await new Promise(r => setTimeout(r, 20));
    const s = await (await fetch(base + '/api/videresend/innstillinger')).json();
    assert.ok(s.siste.some(x => x.sti === '/seg.ts' && x.bytes === 1500 && x.status === 206));
  });

  test('tillat en avvist vert, og nye verter valideres', async () => {
    let s = await (await fetch(base + '/api/videresend/tillat', { method: 'POST', body: JSON.stringify({ vert: 'example.org' }) })).json();
    assert.ok(s.verter.includes('example.org'));
    assert.ok(!s.avvist.includes('example.org'));
    const r = await fetch(base + '/api/videresend/innstillinger', { method: 'POST', body: JSON.stringify({ verter: ['svt.se', 'ikke en vert'] }) });
    assert.strictEqual(r.status, 400);
    s = await (await fetch(base + '/api/videresend/innstillinger', { method: 'POST', body: JSON.stringify({ verter: 'svt.se, *.svtplay.se\npluto.tv' }) })).json();
    assert.deepStrictEqual(s.verter, ['svt.se', 'svtplay.se', 'pluto.tv']);
    const før = cfg.videresend.token;
    s = await (await fetch(base + '/api/videresend/nytt-token', { method: 'POST' })).json();
    assert.notStrictEqual(s.token, før);
    assert.ok(lagret > 0);
  });
});

describe('i den ekte serveren', () => {
  let srv;
  before(async () => {
    srv = await startServer();
    await srv.api('/api/login', { body: { password: 'hemmelig-passord' } });
    await srv.api('/api/oppsett', { body: { name: 'Hytta', done: true } });
  });
  after(() => srv && srv.stop());

  test('rutene finnes; innstillingene krever innlogging, videresendingen krever token', async () => {
    let r = await srv.api('/api/videresend?u=https://api.svt.se/x');
    assert.strictEqual(r.status, 503);
    assert.match(r.body.error, /ikke satt opp/);
    r = await srv.api('/api/videresend/innstillinger', { body: { på: true, verter: ['svt.se'] } });
    assert.strictEqual(r.status, 200, JSON.stringify(r.body));
    const token = r.body.token;
    assert.ok(token);
    const ut = await fetch(srv.base + '/api/videresend/innstillinger');
    assert.strictEqual(ut.status, 401, 'uten innlogging');
    r = await srv.api('/api/videresend?u=https://api.svt.se/x', { headers: { authorization: 'Bearer feil' } });
    assert.strictEqual(r.status, 401);
    r = await srv.api('/api/videresend?u=' + encodeURIComponent('https://example.org/x'), { headers: { authorization: 'Bearer ' + token } });
    assert.strictEqual(r.status, 403);
    assert.match(r.body.error, /ikke tillatt/);
  });
});

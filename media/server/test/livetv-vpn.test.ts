// VPN-utgangen i Direkte-TV (docs/DIREKTE-TV.md § VPN-utgang med Proton VPN):
//  - utgangen av typen «proxy» (f.eks. Gluetun med Proton VPN til Danmark): validering, lagring uten passord i svaret,
//    gamle lagrede noder uten `kind`, og at DR-gruppen velges for den første VPN-utgangen
//  - rutingen: master, medieliste og segmenter (med Range) går gjennom proxyen med HTTPS CONNECT, både direkte og for
//    Jellyfin; kanaler uten rute (som NRK) går rett ut
//  - «Test forbindelse»: landet trafikken kommer ut i, DRs svar og de norske feilmeldingene
// Ingen ekte nett: en falsk HTTP-proxy (CONNECT) og en falsk HTTPS-kilde med et eget sertifikat.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import netMod from 'node:net';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import type { FastifyInstance } from 'fastify';

process.env.SKJOLD_LIVETV_LOGOS = 'off';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'skjold-livetv-vpn-'));
process.env.SKJOLD_DATA_DIR = tmp;

const net = await import('../src/livetv/net.js');
const { presetById } = await import('../src/livetv/presets.js');

// Sertifikat for de falske kildene (bare stolt på av proxy-hentingen i denne testen)
execFileSync(
  'openssl',
  [
    'req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:P-256', '-nodes',
    '-keyout', path.join(tmp, 'k.pem'), '-out', path.join(tmp, 'c.pem'), '-days', '1', '-subj', '/CN=skjold-test',
    '-addext', 'subjectAltName=DNS:www.cloudflare.com,DNS:*.akamaized.net,DNS:dr.eksempel.dk',
  ],
  { stdio: 'ignore' },
);
const CERT = fs.readFileSync(path.join(tmp, 'c.pem'), 'utf8');

function tsSegment(): Buffer {
  const b = Buffer.alloc(188 * 20, 0xff);
  for (let i = 0; i < b.length; i += 188) b[i] = 0x47;
  return b;
}

// ---------------------------------------------------------------- falsk HTTPS-kilde («Danmark»)

type Seen = { host: string; path: string; headers: http.IncomingHttpHeaders };
const seenTls: Seen[] = [];
let country = 'DK';
let drStatus = 200;

const MASTER = '#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=2000000,RESOLUTION=1280x720,CODECS="avc1.64001f,mp4a.40.2"\n720/index.m3u8\n';
const MEDIA = '#EXTM3U\n#EXT-X-TARGETDURATION:4\n#EXT-X-MEDIA-SEQUENCE:9\n#EXTINF:4,\ns9.ts\n#EXTINF:4,\ns10.ts\n';

const source = https.createServer({ key: fs.readFileSync(path.join(tmp, 'k.pem')), cert: CERT }, (req, res) => {
  const host = String(req.headers.host ?? '').replace(/:\d+$/, '');
  const p = new URL(req.url!, 'https://x').pathname;
  seenTls.push({ host, path: p, headers: req.headers });
  if (host === 'www.cloudflare.com' && p === '/cdn-cgi/trace') return res.writeHead(200, { 'content-type': 'text/plain' }).end(`fl=1\nip=192.0.2.9\nloc=${country}\n`);
  if (host.endsWith('akamaized.net') || host === 'dr.eksempel.dk') {
    if (drStatus !== 200) return res.writeHead(drStatus).end('nei');
    if (p.endsWith('/master.m3u8')) return res.writeHead(200, { 'content-type': 'application/vnd.apple.mpegurl' }).end(MASTER);
    if (p.endsWith('/720/index.m3u8')) return res.writeHead(200, { 'content-type': 'application/vnd.apple.mpegurl' }).end(MEDIA);
    if (p.endsWith('.ts')) {
      const all = tsSegment();
      const m = /^bytes=(\d+)-(\d+)$/.exec(String(req.headers.range ?? ''));
      if (m) {
        const [a, b] = [Number(m[1]), Number(m[2])];
        return res.writeHead(206, { 'content-type': 'video/mp2t', 'content-range': `bytes ${a}-${b}/${all.length}`, 'content-length': String(b - a + 1) }).end(all.subarray(a, b + 1));
      }
      return res.writeHead(200, { 'content-type': 'video/mp2t' }).end(all);
    }
  }
  res.writeHead(404).end();
});

// ---------------------------------------------------------------- falsk HTTP-proxy (som Gluetun med HTTPPROXY=on)

const PROXY_USER = 'skjold';
const PROXY_PASS = 'hemmelig-proxy-passord';
const connects: string[] = [];
let proxyStatus: number | null = null;

const proxy = http.createServer((_req, res) => res.writeHead(400).end('bare CONNECT'));
proxy.on('connect', (req: http.IncomingMessage, sock: netMod.Socket) => {
  const auth = String(req.headers['proxy-authorization'] ?? '');
  if (auth !== `Basic ${Buffer.from(`${PROXY_USER}:${PROXY_PASS}`).toString('base64')}`) {
    sock.end('HTTP/1.1 407 Proxy Authentication Required\r\nProxy-Authenticate: Basic\r\n\r\n');
    return;
  }
  if (proxyStatus) {
    sock.end(`HTTP/1.1 ${proxyStatus} Feil\r\n\r\n`);
    return;
  }
  connects.push(String(req.url));
  // Alle verter (port 443) går til den falske kilden; vertsnavnet ligger i SNI og Host
  const up = netMod.connect((source.address() as AddressInfo).port, '127.0.0.1', () => {
    sock.write('HTTP/1.1 200 Connection Established\r\n\r\n');
    up.pipe(sock);
    sock.pipe(up);
  });
  up.on('error', () => sock.destroy());
  sock.on('error', () => up.destroy());
});

// ---------------------------------------------------------------- vanlig kilde rett fra serveren («Norge»)

const directHits: string[] = [];
const plain = http.createServer((req, res) => {
  directHits.push(req.url!);
  if (req.url === '/no/master.m3u8') return res.writeHead(200, { 'content-type': 'application/vnd.apple.mpegurl' }).end(MASTER);
  if (req.url === '/no/720/index.m3u8') return res.writeHead(200, { 'content-type': 'application/vnd.apple.mpegurl' }).end(MEDIA);
  res.writeHead(404).end();
});

const listen = (s: http.Server) => new Promise<number>((r) => s.listen(0, '127.0.0.1', () => r((s.address() as AddressInfo).port)));

describe('VPN-utgangen (rene)', () => {
  test('adressen: bare http:// og https://, vert og port, ingen innloggingsdata', () => {
    assert.equal(net.validProxyUrl(' http://skjold-vpn:8888/ '), 'http://skjold-vpn:8888');
    assert.equal(net.validProxyUrl('https://192.168.1.20:8888'), 'https://192.168.1.20:8888');
    assert.throws(() => net.validProxyUrl(''), /mangler/);
    assert.throws(() => net.validProxyUrl('socks5://skjold-vpn:1080'), /http:\/\/ eller https:\/\//);
    assert.throws(() => net.validProxyUrl('ftp://skjold-vpn'), /http:\/\/ eller https:\/\//);
    assert.throws(() => net.validProxyUrl('skjold-vpn:8888'), /http:\/\/ eller https:\/\/|ikke gyldig/);
    assert.throws(() => net.validProxyUrl('http://bruker:passord@skjold-vpn:8888'), /brukernavn eller passord/);
    assert.throws(() => net.validProxyUrl('http://skjold-vpn:8888/?a=1'), /\?/);
    assert.throws(() => net.validProxyUrl('http://skjold-vpn:8888/sti'), /vert og port/);
    assert.equal(net.validProxyCredential('  ', 'passord'), null);
    assert.equal(net.validProxyCredential('skjold', 'brukernavn'), 'skjold');
    assert.throws(() => net.validProxyCredential('a:b', 'brukernavn'), /kolon/);
    assert.throws(() => net.validProxyCredential('a\nb', 'passord'), /Ugyldig/);
  });

  test('maskering: adressen i logger og feil har aldri innloggingsdata', () => {
    assert.equal(net.safeUrl('http://bruker:passord@skjold-vpn:8888'), 'http://skjold-vpn:8888');
    assert.equal(net.safeUrl('http://skjold-vpn:8888'), 'http://skjold-vpn:8888');
    const msg = net.proxyNetError({ cause: { code: 'ECONNREFUSED' } }, { name: 'Danmark', url: 'http://bruker:passord@skjold-vpn:8888' });
    assert.match(msg, /VPN-beholderen svarer ikke/);
    assert.ok(!msg.includes('passord@'), msg);
    assert.match(net.proxyNetError({ cause: { code: 'ENOTFOUND' } }, { name: 'Danmark', url: 'http://skjold-vpn:8888' }), /VPN-beholderen svarer ikke.*samme Docker-nett/);
    assert.match(net.proxyNetError({ cause: { message: 'Proxy response (407) !== 200 when HTTP Tunneling' } }, { name: 'Danmark', url: 'http://skjold-vpn:8888' }), /Proxyen avviser forespørselen \(407\).*brukernavn og passord/);
    assert.match(net.proxyNetError({ cause: { message: 'Proxy response (502) !== 200 when HTTP Tunneling' } }, { name: 'Danmark', url: 'http://skjold-vpn:8888' }), /Proxyen avviser forespørselen \(502\).*VPN-tunnelen/);
  });

  test('ruting: DR via VPN, NRK og SVT rett ut; landet VPN-en skal ut i', () => {
    const vpn = { id: 'v1', kind: 'proxy' as const, name: 'Danmark', url: 'http://skjold-vpn:8888', token: '', country: null, checkedAt: null };
    const routes = { groups: { dk: 'v1' }, sources: {}, channels: {} };
    assert.equal(net.routeFor({ id: 'dr1', preset_id: 'dr1', source_id: 'presets' }, routes, [vpn])?.id, 'v1');
    assert.equal(net.routeFor({ id: 'tvsyd', preset_id: 'tvsyd', source_id: 'presets' }, routes, [vpn])?.id, presetById('tvsyd') ? 'v1' : undefined);
    assert.equal(net.routeFor({ id: 'nrk1', preset_id: 'nrk1', source_id: 'presets' }, routes, [vpn]), null, 'NRK går rett ut');
    assert.equal(net.routeFor({ id: 'svt1', preset_id: 'svt1', source_id: 'presets' }, routes, [vpn]), null);
    assert.equal(net.expectedCountry(vpn, routes), 'DK');
    assert.equal(net.expectedCountry(vpn, { groups: { se: 'v1' }, sources: {}, channels: {} }), 'SE');
    assert.equal(net.expectedCountry(vpn, { groups: {}, sources: {}, channels: {} }), 'DK', 'ingen gruppe: Danmark');
    assert.equal(net.relayKind({}), 'node');
    assert.equal(net.relayKind(vpn), 'proxy');
    assert.equal(net.exitLabel(vpn), 'VPN-utgangen «Danmark»');
  });
});

describe('VPN-utgangen (falsk proxy og falsk dansk kilde)', () => {
  let app: FastifyInstance;
  let proxyUrl = '';
  let plainUrl = '';
  const logs: string[] = [];
  const inject = async (method: string, url: string, body?: unknown) => {
    const r = await app.inject({ method: method as any, url, payload: body as any });
    let j: any = null;
    try {
      j = JSON.parse(r.body);
    } catch {
      /* tekst */
    }
    return { status: r.statusCode, body: j, raw: r.body };
  };
  const vpnId = async () => (await inject('GET', '/api/admin/livetv')).body.relays.find((r: any) => r.kind === 'proxy').id as string;
  // Landet denne serveren står i hentes rett ut; i testen svarer «Norge» uten nett
  const homeFetch = (async () => new Response('loc=NO\n')) as unknown as typeof fetch;

  before(async () => {
    await listen(source as unknown as http.Server);
    proxyUrl = `http://127.0.0.1:${await listen(proxy)}`;
    plainUrl = `http://127.0.0.1:${await listen(plain)}`;
    net.setProxyCaForTests(CERT);
    const Fastify = (await import('fastify')).default;
    const { default: livetvRoutes } = await import('../src/routes/livetv.js');
    const { HttpError } = await import('../src/util/misc.js');
    app = Fastify({ logger: { level: 'info', stream: { write: (l: string) => void logs.push(l) } } });
    app.decorateRequest('user', null as any);
    app.addHook('onRequest', async (r) => {
      (r as any).user = { id: 'admin', isAdmin: true };
    });
    app.setErrorHandler((err: any, _r, reply) => {
      reply.code(err instanceof HttpError ? err.statusCode : (err.statusCode ?? 500)).send({ error: err.message });
    });
    await app.register(livetvRoutes);
    await app.ready();
  });
  after(async () => {
    net.setProxyCaForTests(null);
    await app.close();
    proxy.close();
    source.close();
    plain.close();
    proxy.closeAllConnections?.();
    source.closeAllConnections?.();
  });

  test('gamle lagrede noder uten «kind» er noder', async () => {
    const { setMeta } = await import('../src/livetv/store.js');
    setMeta('relays', [{ id: 'n_gammel', name: 'Hytta', url: 'http://hytta.eksempel.ts.net:8091', token: 't'.repeat(32), country: 'SE', checkedAt: null }]);
    const r = await inject('GET', '/api/admin/livetv');
    assert.equal(r.body.relays[0].kind, 'node');
    assert.equal(net.relays()[0]!.kind, 'node');
    assert.equal((await inject('DELETE', '/api/admin/livetv/relays/n_gammel')).status, 200);
  });

  test('legge til VPN-utgangen: adressen valideres, passordet sendes aldri tilbake, DR-gruppen går via den', async () => {
    assert.equal((await inject('POST', '/api/admin/livetv/relays', { kind: 'proxy', name: 'Danmark', url: 'ftp://skjold-vpn' })).status, 400);
    const withCreds = await inject('POST', '/api/admin/livetv/relays', { kind: 'proxy', name: 'Danmark', url: `http://${PROXY_USER}:${PROXY_PASS}@127.0.0.1:1` });
    assert.equal(withCreds.status, 400);
    assert.match(withCreds.body.error, /brukernavn eller passord/);
    assert.equal((await inject('POST', '/api/admin/livetv/relays', { kind: 'vpn', name: 'Danmark', url: proxyUrl })).status, 400);
    const r = await inject('POST', '/api/admin/livetv/relays', { kind: 'proxy', name: 'Danmark', url: proxyUrl, username: PROXY_USER, password: PROXY_PASS });
    assert.equal(r.status, 200, r.raw);
    const v = r.body.relays[0];
    assert.equal(v.kind, 'proxy');
    assert.equal(v.username, PROXY_USER);
    assert.equal(v.passwordSet, true);
    assert.equal(v.tokenSet, false);
    assert.ok(!r.raw.includes(PROXY_PASS), 'passordet sendes aldri tilbake');
    assert.equal(r.body.routes.groups.dk, v.id, 'DR og de regionale danske kanalene');
    assert.equal(r.body.routes.groups.no, undefined, 'NRK går rett ut');
    assert.equal(r.body.routes.groups.se, undefined, 'SVT går ikke via en dansk VPN');
    // Prikker = uendret passord
    await inject('PATCH', `/api/admin/livetv/relays/${v.id}`, { password: '••••••' });
    assert.equal(net.relays()[0]!.password, PROXY_PASS);
  });

  test('«Test forbindelse»: landet gjennom proxyen og DRs svar; feil land og DR 403 gir tydelige advarsler', async () => {
    const id = await vpnId();
    const relay = net.relayById(id)!;
    connects.length = 0;
    country = 'DK';
    drStatus = 200;
    const ok = await net.testRelay(relay, homeFetch);
    assert.equal(ok.ok, true, JSON.stringify(ok));
    assert.equal(ok.kind, 'proxy');
    assert.equal(ok.country, 'DK');
    assert.equal(ok.countryName, 'Danmark');
    assert.equal(ok.home, 'NO');
    assert.equal(ok.dr, 'ok');
    assert.equal(ok.warning, null);
    assert.ok(connects.includes('www.cloudflare.com:443'), 'landoppslaget går gjennom proxyen');
    assert.ok(connects.some((c) => /^drlive01hls\.akamaized\.net:443$/.test(c)), 'DR spørres gjennom proxyen');

    country = 'SE';
    const se = await net.testRelay(relay, homeFetch);
    assert.equal(se.ok, true);
    assert.match(se.warning ?? '', /Landet er ikke Danmark.*Sverige.*SERVER_COUNTRIES=Denmark/);

    country = 'DK';
    drStatus = 403;
    const blocked = await net.testRelay(relay, homeFetch);
    assert.equal(blocked.ok, true);
    assert.equal(blocked.dr, 'sperret');
    assert.match(blocked.warning ?? '', /DR svarer 403.*sperrer VPN-adressen/);
    drStatus = 200;

    // Via ruten: landet lagres
    const t = await inject('POST', `/api/admin/livetv/relays/${id}/test`);
    assert.equal(t.status, 200, t.raw);
    assert.equal(t.body.country, 'DK');
    assert.equal((await inject('GET', '/api/admin/livetv')).body.relays[0].country, 'DK');
  });

  test('«Test forbindelse»: proxyen avviser, og VPN-beholderen svarer ikke', async () => {
    const id = await vpnId();
    const relay = net.relayById(id)!;
    const wrong = await net.testRelay({ ...relay, password: 'feil-passord' }, homeFetch);
    assert.equal(wrong.ok, false);
    assert.match(wrong.error ?? '', /Proxyen avviser forespørselen \(407\)/);
    assert.ok(!(wrong.error ?? '').includes('feil-passord'));

    // Ny tilkobling (ellers gjenbrukes tunnelen fra forrige test): proxyen svarer 502 når VPN-tunnelen er nede
    net.forgetProxyAgents();
    proxyStatus = 502;
    try {
      const down = await net.testRelay(relay, homeFetch);
      assert.equal(down.ok, false, JSON.stringify(down));
      assert.match(down.error ?? '', /Proxyen avviser forespørselen \(502\).*VPN-tunnelen/);
    } finally {
      proxyStatus = null;
      net.forgetProxyAgents();
    }

    // Ingen lytter på porten: VPN-beholderen svarer ikke
    const closed = http.createServer();
    const port = await listen(closed);
    await new Promise((r) => closed.close(r));
    const gone = await net.testRelay({ ...relay, id: 'v_borte', url: `http://127.0.0.1:${port}` }, homeFetch);
    assert.equal(gone.ok, false);
    assert.match(gone.error ?? '', /VPN-beholderen svarer ikke/);
  });

  test('en egen kilde via VPN-en: hovedliste, medieliste og segmenter (med Range) går gjennom proxyen, også for Jellyfin', async () => {
    const { run } = await import('../src/db.js');
    const store = await import('../src/livetv/store.js');
    const direct = await import('../src/livetv/direct.js');
    const { sourceM3u } = await import('../src/livetv/feeds.js');
    run("INSERT INTO livetv_sources (id, kind, name, m3u_url, enabled, created_at) VALUES ('danmark', 'm3u', 'Danmark', 'http://x/d.m3u', 1, '2026-01-01')");
    run("INSERT INTO livetv_channels (id, source_id, preset_id, tvg_id, name, number, stream_url, enabled) VALUES ('c_dk', 'danmark', NULL, 'dk', 'Kanal DK', 80, 'https://dr.eksempel.dk/dk/master.m3u8', 1)");
    const id = await vpnId();
    assert.equal((await inject('PUT', '/api/admin/livetv/routes', { kind: 'source', key: 'danmark', relayId: id })).status, 200);
    assert.match(sourceM3u('danmark')!, /\/api\/livetv\/feed\/ch\/c_dk\.m3u8\?k=/, 'Jellyfin henter kanalen gjennom Skjold');

    connects.length = 0;
    seenTls.length = 0;
    const row = store.channelById('c_dk')!;
    const r = await direct.directPlayFor(row, 'u1', 'original');
    assert.ok(r.ok, JSON.stringify(r));
    assert.ok(seenTls.some((s) => s.host === 'dr.eksempel.dk' && s.path === '/dk/master.m3u8'), 'hovedlisten');
    assert.ok(seenTls.some((s) => s.host === 'dr.eksempel.dk' && s.path === '/dk/720/index.m3u8'), 'medielisten');
    assert.ok(connects.every((c) => c === 'dr.eksempel.dk:443'), connects.join());

    const auth = { userId: 'u1', exp: Math.floor(Date.now() / 1000) + 600 };
    const media = await direct.directMedia(row, auth, 'https://dr.eksempel.dk/dk/720/index.m3u8');
    assert.match(media, /\/api\/livetv\/play\/c_dk\/seg\/s10\.ts\?/, 'segmentene går via Skjold (de må hentes fra Danmark)');

    seenTls.length = 0;
    const seg = await direct.openSegment(row, 'https://dr.eksempel.dk/dk/720/s10.ts', { range: 'bytes=0-187' });
    assert.equal(seg.status, 206);
    assert.equal(seg.headers.get('content-range'), `bytes 0-187/${188 * 20}`);
    assert.equal((await seg.arrayBuffer()).byteLength, 188);
    assert.equal(seenTls[0]!.headers.range, 'bytes=0-187', 'Range sendes videre');
    const whole = await direct.openSegment(row, 'https://dr.eksempel.dk/dk/720/s10.ts');
    assert.equal(whole.status, 200);
    assert.equal((await whole.arrayBuffer()).byteLength, 188 * 20);

    // Jellyfin-veien
    const ch = await inject('GET', `/api/livetv/feed/ch/c_dk.m3u8?k=${store.feedKey()}`);
    assert.equal(ch.status, 200, ch.raw);
    const mediaUrl = ch.raw.split('\n').find((l) => l.includes('/api/livetv/stream/c_dk/media.m3u8'))!;
    const jm = await inject('GET', mediaUrl.replace(/^https?:\/\/[^/]+/, ''));
    assert.equal(jm.status, 200, jm.raw);
    const segUrl = jm.raw.split('\n').find((l) => l.includes('/api/livetv/stream/c_dk/seg/'))!;
    assert.ok(segUrl, jm.raw);
    seenTls.length = 0;
    const js = await inject('GET', segUrl.replace(/^https?:\/\/[^/]+/, ''));
    assert.equal(js.status, 200);
    assert.equal(js.raw.length, 188 * 20);
    assert.equal(seenTls[0]?.host, 'dr.eksempel.dk');
    // Segmentet strømmes gjennom ruten med Range
    const ranged = await app.inject({ method: 'GET', url: segUrl.replace(/^https?:\/\/[^/]+/, ''), headers: { range: 'bytes=188-375' } });
    assert.equal(ranged.statusCode, 206, ranged.body);
    assert.equal(ranged.headers['content-range'], `bytes 188-375/${188 * 20}`);
    assert.equal(ranged.rawPayload.length, 188);
  });

  test('DR1 (gruppen «Danmark – DR og regionale») spilles gjennom VPN-en', async () => {
    assert.equal((await inject('POST', '/api/admin/livetv/presets', { presetIds: ['dr1'] })).status, 200);
    const store = await import('../src/livetv/store.js');
    const direct = await import('../src/livetv/direct.js');
    connects.length = 0;
    const r = await direct.directPlayFor(store.channelById('dr1')!, 'u1', 'original');
    assert.ok(r.ok, JSON.stringify(r));
    assert.ok(connects.includes('drlive01hls.akamaized.net:443'), connects.join());
  });

  test('kanaler uten rute går rett ut, ikke gjennom proxyen', async () => {
    const { run } = await import('../src/db.js');
    const store = await import('../src/livetv/store.js');
    const direct = await import('../src/livetv/direct.js');
    run("INSERT INTO livetv_sources (id, kind, name, m3u_url, enabled, created_at) VALUES ('norge', 'm3u', 'Norge', 'http://x/n.m3u', 1, '2026-01-01')");
    run(`INSERT INTO livetv_channels (id, source_id, preset_id, tvg_id, name, number, stream_url, enabled) VALUES ('c_no', 'norge', NULL, 'no', 'Kanal NO', 81, '${plainUrl}/no/master.m3u8', 1)`);
    const row = store.channelById('c_no')!;
    assert.equal(net.relayFor(row), null);
    assert.equal(net.relayFor({ id: 'nrk1', preset_id: 'nrk1', source_id: 'presets' }), null, 'NRK går rett ut');
    connects.length = 0;
    directHits.length = 0;
    const r = await direct.directPlayFor(row, 'u1', 'original');
    assert.ok(r.ok, JSON.stringify(r));
    assert.ok(directHits.includes('/no/master.m3u8'));
    assert.deepEqual(connects, [], 'ingenting gjennom proxyen');
  });

  test('loggene har aldri passordet eller innloggingsdata i adressen', () => {
    const all = logs.join('');
    assert.ok(all.includes('direkte-TV: test av VPN-utgangen «Danmark»'), 'testen logges');
    assert.ok(!all.includes(PROXY_PASS), 'ingen passord i loggen');
    assert.ok(!/\/\/[^/\s"]*:[^/\s"]*@/.test(all), 'ingen bruker:passord@ i adressene i loggen');
  });

  test('slette VPN-utgangen fjerner rutene', async () => {
    const id = await vpnId();
    const r = await inject('DELETE', `/api/admin/livetv/relays/${id}`);
    assert.equal(r.status, 200);
    assert.deepEqual(r.body.relays, []);
    assert.equal(r.body.routes.groups.dk, undefined);
    assert.deepEqual(r.body.routes.sources, {});
  });
});

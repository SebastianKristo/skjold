// Den innebygde VPN-utgangen i Direkte-TV (kind «wireguard», docs/DIREKTE-TV.md § VPN-utgang med Proton VPN):
//  - WireGuard-filen fra Proton: lesing og sjekk (gyldig fil, manglende felt, kommentarer, flere Address, IPv6)
//  - konfigen til wireproxy
//  - nøklene kommer aldri ut i API-svar, logger eller statusens logglinjer
//  - prosessstyringen med et falskt wireproxy (test/helpers/fakeWireproxy.ts): start, ruting gjennom den (med Range),
//    krasj og omstart, «Bytt fil», «Tunnelen kom ikke opp», stopp og sletting av konfigen
//  - status når programmet mangler
// Ingen ekte nett, ingen ekte Proton: falske nøkler (tilfeldige 32 byte i base64) og eksempeladresser.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import https from 'node:https';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import type { FastifyInstance } from 'fastify';
import { fakeWireproxySource } from './helpers/fakeWireproxy.js';

process.env.SKJOLD_LIVETV_LOGOS = 'off';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'skjold-livetv-wg-'));
process.env.SKJOLD_DATA_DIR = tmp;
// Først finnes ikke programmet (som ved lokal utvikling)
process.env.SKJOLD_WIREPROXY = path.join(tmp, 'finnes-ikke', 'wireproxy');

const wg = await import('../src/livetv/wireguard.js');
const proc = await import('../src/livetv/wgproc.js');
const net = await import('../src/livetv/net.js');

const key = () => crypto.randomBytes(32).toString('base64');
const PRIV = key();
const PUB = key();
const PSK = key();
const PRIV2 = key();
const PUB2 = key();

/** Slik ser filen fra Proton ut (Nedlastinger › WireGuard-konfigurasjon), med falske nøkler og eksempeladresser */
const protonConf = (o: { priv?: string; pub?: string; psk?: string | null; endpoint?: string; server?: string } = {}) => `[Interface]
# Key for skjold-vpn
# Bouncing = 3
# NetShield = 0
# Moderate NAT = off
# NAT-PMP (Port Forwarding) = off
# VPN Accelerator = on
PrivateKey = ${o.priv ?? PRIV}
Address = 10.2.0.2/32
DNS = 10.2.0.1

[Peer]
# ${o.server ?? 'DK#145'}
PublicKey = ${o.pub ?? PUB}
${o.psk === null ? '' : `PresharedKey = ${o.psk ?? PSK}\n`}AllowedIPs = 0.0.0.0/0
Endpoint = ${o.endpoint ?? '192.0.2.10:51820'}
`;

const bad = (text: string, re: RegExp) => {
  assert.throws(() => wg.parseWgConf(text), (e: any) => {
    assert.equal(e.statusCode, 400);
    assert.match(e.message, re);
    for (const k of [PRIV, PUB, PSK]) assert.ok(!e.message.includes(k), `feilmeldingen gjentar aldri en nøkkel: ${e.message}`);
    return true;
  });
};

describe('WireGuard-filen (ren)', () => {
  test('gyldig fil fra Proton: nøklene, adressen, DNS, serveren og servernavnet', () => {
    const c = wg.parseWgConf(protonConf());
    assert.equal(c.privateKey, PRIV);
    assert.equal(c.publicKey, PUB);
    assert.equal(c.presharedKey, PSK);
    assert.deepEqual(c.addresses, ['10.2.0.2/32']);
    assert.deepEqual(c.dns, ['10.2.0.1']);
    assert.equal(c.endpointHost, '192.0.2.10');
    assert.equal(c.endpointPort, 51820);
    assert.deepEqual(c.allowedIPs, ['0.0.0.0/0']);
    assert.equal(c.server, 'DK#145');
    assert.equal(c.mtu, null);
    assert.equal(c.keepalive, null);
    // Windows-linjeskift, BOM og et vertsnavn i Endpoint
    const w = wg.parseWgConf(`﻿${protonConf({ endpoint: 'vpn.eksempel.no:51820', psk: null })}`.replace(/\n/g, '\r\n'));
    assert.equal(w.endpointHost, 'vpn.eksempel.no');
    assert.equal(w.presharedKey, null);
  });

  test('kommentarer (# og ;, også etter verdien), store og små bokstaver, ukjente felt ignoreres', () => {
    const c = wg.parseWgConf(`; laget for testen
[interface]
privatekey = ${PRIV}   # nøkkelen
Address = 10.2.0.2/32 ; adressen
PostUp = iptables -A FORWARD
Table = off
MTU = 1380

[PEER]
publickey = ${PUB}
AllowedIPs = 0.0.0.0/0, ::/0
Endpoint = 192.0.2.10:51820 # Danmark
PersistentKeepalive = 15
`);
    assert.equal(c.privateKey, PRIV);
    assert.deepEqual(c.addresses, ['10.2.0.2/32']);
    assert.deepEqual(c.allowedIPs, ['0.0.0.0/0', '::/0']);
    assert.equal(c.mtu, 1380);
    assert.equal(c.keepalive, 15);
    assert.equal(c.server, null);
  });

  test('flere Address (på én linje og på flere linjer) og IPv6, også i Endpoint', () => {
    const c = wg.parseWgConf(`[Interface]
PrivateKey = ${PRIV}
Address = 10.2.0.2/32, 2001:db8:a::2/128
Address = 10.2.0.3
DNS = 10.2.0.1, 2001:db8:a::1

[Peer]
PublicKey = ${PUB}
AllowedIPs = 0.0.0.0/0, ::/0
Endpoint = [2001:db8::10]:51820
`);
    assert.deepEqual(c.addresses, ['10.2.0.2/32', '2001:db8:a::2/128', '10.2.0.3']);
    assert.deepEqual(c.dns, ['10.2.0.1', '2001:db8:a::1']);
    assert.equal(c.endpointHost, '2001:db8::10');
    assert.equal(wg.endpointText(c), '[2001:db8::10]:51820');
    // Uten AllowedIPs: alt går gjennom tunnelen
    const all = wg.parseWgConf(protonConf().replace(/^AllowedIPs.*\n/m, ''));
    assert.deepEqual(all.allowedIPs, ['0.0.0.0/0', '::/0']);
  });

  test('manglende og ugyldige felt gir tydelige norske feil (og gjentar aldri nøkkelen)', () => {
    bad('', /tom/);
    bad('   \n ', /tom/);
    bad(protonConf().replace(/^PrivateKey.*\n/m, ''), /\[Interface\] mangler PrivateKey/);
    bad(protonConf({ priv: 'ikke-en-nøkkel' }), /PrivateKey er ikke en gyldig WireGuard-nøkkel/);
    bad(protonConf({ priv: PRIV.slice(0, 40) + '=' }), /PrivateKey er ikke en gyldig/);
    bad(protonConf().replace(/^Address.*\n/m, ''), /\[Interface\] mangler Address/);
    bad(protonConf().replace('10.2.0.2/32', '10.2.0.300/32'), /Address «10\.2\.0\.300\/32» er ikke en gyldig IP-adresse/);
    bad(protonConf().replace('10.2.0.2/32', '10.2.0.2/33'), /Address/);
    bad(protonConf().replace('DNS = 10.2.0.1', 'DNS = dns.eksempel.no'), /DNS «dns\.eksempel\.no» er ikke en IP-adresse/);
    bad(protonConf().replace(/^PublicKey.*\n/m, ''), /\[Peer\] mangler PublicKey/);
    bad(protonConf({ pub: PRIV }), /PublicKey og PrivateKey er like/);
    bad(protonConf({ psk: 'kort' }), /PresharedKey er ikke en gyldig/);
    bad(protonConf().replace(/^Endpoint.*\n/m, ''), /\[Peer\] mangler Endpoint/);
    bad(protonConf({ endpoint: '192.0.2.10' }), /Endpoint mangler port/);
    bad(protonConf({ endpoint: 'vpn.eksempel.no:' }), /Endpoint mangler port/);
    bad(protonConf({ endpoint: '192.0.2.10:70000' }), /Endpoint har ugyldig port/);
    bad(protonConf({ endpoint: '192.0.2.10:abc' }), /Endpoint har ugyldig port/);
    bad(protonConf({ endpoint: '2001:db8::10' }), /klammer/);
    bad(protonConf({ endpoint: '[2001:db8::10]' }), /Endpoint mangler port/);
    bad(protonConf({ endpoint: 'ugyldig_vert!:51820' }), /Endpoint har en ugyldig vert/);
    bad(protonConf().replace('AllowedIPs = 0.0.0.0/0', 'AllowedIPs = 0.0.0.0'), /AllowedIPs «0\.0\.0\.0» er ikke gyldig/);
    bad(protonConf().replace('[Interface]', '[Grensesnitt]'), /mangler \[Interface\]/);
    bad(protonConf().replace('[Peer]', '[Server]'), /mangler \[Peer\]/);
    bad(`${protonConf()}\n[Peer]\nPublicKey = ${PUB2}\nEndpoint = 192.0.2.11:51820\n`, /flere \[Peer\]/);
    bad(`${protonConf()}\n[Interface]\nPrivateKey = ${PRIV2}\n`, /flere \[Interface\]/);
    bad(`PrivateKey = ${PRIV}\n${protonConf()}`, /Linje 1 står før \[Interface\]/);
    bad(protonConf().replace('DNS = 10.2.0.1', 'DNS 10.2.0.1'), /Linje \d+ er ikke på formen/);
    bad('client\ndev tun\nproto udp\nremote 192.0.2.10 1194\n<ca>\n</ca>\n', /OpenVPN-fil/);
    bad(protonConf().replace('DNS = 10.2.0.1', 'DNS = 10.2.0.1\nMTU = 100'), /MTU må være et tall mellom 576 og 9000/);
    bad(protonConf().replace('Endpoint', 'PersistentKeepalive = ofte\nEndpoint'), /PersistentKeepalive/);
    bad('x'.repeat(17 * 1024), /for stor/);
  });

  test('wgView viser aldri PrivateKey eller PresharedKey', () => {
    const v = wg.wgView(wg.parseWgConf(protonConf()));
    const s = JSON.stringify(v);
    assert.ok(!s.includes(PRIV) && !s.includes(PSK), s);
    assert.equal(v.privateKeySet, true);
    assert.equal(v.presharedKeySet, true);
    assert.equal(v.endpoint, '192.0.2.10:51820');
    assert.equal(v.server, 'DK#145');
    assert.equal(v.publicKey, PUB);
  });

  test('maskering av logglinjer', () => {
    assert.equal(wg.scrubKeys(`invalid base64 string: ${PRIV}`), 'invalid base64 string: [nøkkel]');
    assert.equal(wg.scrubKeys('passord=hemmelig-passord-123', ['hemmelig-passord-123']), 'passord=[skjult]');
  });

  test('konfigen til wireproxy: [Interface], [Peer] og en [http]-proxy på 127.0.0.1', () => {
    const c = wg.parseWgConf(protonConf());
    const text = wg.wireproxyConfig(c, { port: 41234, username: 'skjold_abcdef', password: 'a'.repeat(48) });
    assert.match(text, /^\[Interface\]$/m);
    assert.match(text, new RegExp(`^PrivateKey = ${PRIV.replace(/[+/]/g, '\\$&')}$`, 'm'));
    assert.match(text, /^Address = 10\.2\.0\.2\/32$/m);
    assert.match(text, /^DNS = 10\.2\.0\.1$/m);
    assert.match(text, /^\[Peer\]$/m);
    assert.match(text, /^PresharedKey = /m);
    assert.match(text, /^Endpoint = 192\.0\.2\.10:51820$/m);
    assert.match(text, /^AllowedIPs = 0\.0\.0\.0\/0$/m);
    assert.match(text, /^PersistentKeepalive = 25$/m, 'holder tunnelen åpen gjennom NAT');
    assert.match(text, /^\[http\]\nBindAddress = 127\.0\.0\.1:41234\nUsername = skjold_abcdef\nPassword = a{48}$/m);
    assert.ok(!/^\w+ = \$/m.test(text), 'ingen verdi starter med $ (wireproxy leser det som en miljøvariabel)');
    assert.ok(!/MTU/.test(text), 'ingen MTU når filen ikke har en');
    const v6 = wg.wireproxyConfig(wg.parseWgConf(protonConf({ endpoint: '[2001:db8::10]:51820', psk: null })), { port: 1, username: 'skjold_abcdef', password: 'b'.repeat(48) });
    assert.match(v6, /^Endpoint = \[2001:db8::10\]:51820$/m);
    assert.ok(!/PresharedKey/.test(v6));
    assert.throws(() => wg.wireproxyConfig(c, { port: 1, username: '$HOME', password: 'b'.repeat(48) }));
  });

  // Med et ekte wireproxy (SKJOLD_TEST_WIREPROXY=/sti/til/wireproxy): konfigen godtas av «wireproxy -n»
  const real = process.env.SKJOLD_TEST_WIREPROXY;
  test('ekte wireproxy godtar konfigen (wireproxy -n)', { skip: !real && 'sett SKJOLD_TEST_WIREPROXY for å prøve' }, () => {
    for (const conf of [protonConf(), protonConf({ endpoint: '[2001:db8::10]:51820', psk: null })]) {
      const file = path.join(tmp, 'ekte.conf');
      fs.writeFileSync(file, wg.wireproxyConfig(wg.parseWgConf(conf.replace('10.2.0.2/32', '10.2.0.2/32, 2001:db8:a::2/128')), { port: 41234, username: 'skjold_abcdef', password: 'c'.repeat(48) }), { mode: 0o600 });
      assert.match(execFileSync(real!, ['-n', '-c', file], { encoding: 'utf8' }), /Config OK/);
    }
  });
});

// ---------------------------------------------------------------- med falskt wireproxy og falsk dansk kilde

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

const tsSegment = () => {
  const b = Buffer.alloc(188 * 20, 0xff);
  for (let i = 0; i < b.length; i += 188) b[i] = 0x47;
  return b;
};
const MASTER = '#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=2000000,RESOLUTION=1280x720,CODECS="avc1.64001f,mp4a.40.2"\n720/index.m3u8\n';
const MEDIA = '#EXTM3U\n#EXT-X-TARGETDURATION:4\n#EXT-X-MEDIA-SEQUENCE:9\n#EXTINF:4,\ns9.ts\n#EXTINF:4,\ns10.ts\n';
let country = 'DK';
let drStatus = 200;
const seen: { host: string; path: string; range?: string }[] = [];
const source = https.createServer({ key: fs.readFileSync(path.join(tmp, 'k.pem')), cert: CERT }, (req, res) => {
  const host = String(req.headers.host ?? '').replace(/:\d+$/, '');
  const p = new URL(req.url!, 'https://x').pathname;
  seen.push({ host, path: p, range: req.headers.range });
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

const CONNECT_LOG = path.join(tmp, 'connects.log');
const connects = () => (fs.existsSync(CONNECT_LOG) ? fs.readFileSync(CONNECT_LOG, 'utf8').split('\n').filter(Boolean) : []);
const until = async <T>(what: string, fn: () => Promise<T> | T, ok: (v: T) => boolean, ms = 8000): Promise<T> => {
  const end = Date.now() + ms;
  let v = await fn();
  while (!ok(v)) {
    if (Date.now() > end) assert.fail(`ventet på ${what}: ${JSON.stringify(v)}`);
    await new Promise((r) => setTimeout(r, 50));
    v = await fn();
  }
  return v;
};
const alive = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

describe('WireGuard-utgangen (falskt wireproxy og falsk dansk kilde)', () => {
  let app: FastifyInstance;
  const logs: string[] = [];
  const replies: string[] = [];
  const inject = async (method: string, url: string, body?: unknown) => {
    const r = await app.inject({ method: method as any, url, payload: body as any });
    replies.push(r.body);
    let j: any = null;
    try {
      j = JSON.parse(r.body);
    } catch {
      /* tekst */
    }
    return { status: r.statusCode, body: j, raw: r.body };
  };
  const homeFetch = (async () => new Response('loc=NO\n')) as unknown as typeof fetch;
  const FAKE = path.join(tmp, 'bin', 'wireproxy');
  let id = '';

  before(async () => {
    await new Promise<void>((r) => source.listen(0, '127.0.0.1', () => r()));
    process.env.FAKE_UPSTREAM_PORT = String((source.address() as AddressInfo).port);
    process.env.FAKE_CONNECT_LOG = CONNECT_LOG;
    fs.mkdirSync(path.dirname(FAKE), { recursive: true });
    fs.writeFileSync(FAKE, fakeWireproxySource(process.execPath), { mode: 0o755 });
    Object.assign(proc.wgTiming, { initialBackoffMs: 50, maxBackoffMs: 400, stopGraceMs: 500, readyTimeoutMs: 5000, handshakeGraceMs: 200 });
    net.setProxyCaForTests(CERT);
    const Fastify = (await import('fastify')).default;
    const { default: livetvRoutes } = await import('../src/routes/livetv.js');
    const { HttpError } = await import('../src/util/misc.js');
    app = Fastify({ logger: { level: 'info', stream: { write: (l: string) => void logs.push(l) } } });
    proc.setWgLogger(app.log);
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
    proc.stopAllWgTunnels();
    await app.close();
    source.close();
    source.closeAllConnections?.();
  });

  test('programmet mangler: utgangen lagres, statusen sier det, og ingenting krasjer', async () => {
    assert.equal(proc.findWireproxy(), null);
    const st = await proc.wgStatus('n_finnes_ikke');
    assert.equal(st.state, 'mangler');
    assert.match(st.message ?? '', /wireproxy finnes ikke/);

    // Ugyldig fil: 400 med norsk feil, ingen utgang
    const invalid = await inject('POST', '/api/admin/livetv/relays', { kind: 'wireguard', name: 'Danmark (Proton)', conf: protonConf({ endpoint: '192.0.2.10' }) });
    assert.equal(invalid.status, 400);
    assert.match(invalid.body.error, /Endpoint mangler port/);

    const r = await inject('POST', '/api/admin/livetv/relays', { kind: 'wireguard', name: 'Danmark (Proton)', conf: protonConf() });
    assert.equal(r.status, 200, r.raw);
    const v = r.body.relays[0];
    id = v.id;
    assert.equal(v.kind, 'wireguard');
    assert.equal(v.url, '');
    assert.equal(v.wireguard.endpoint, '192.0.2.10:51820');
    assert.equal(v.wireguard.server, 'DK#145');
    assert.deepEqual(v.wireguard.addresses, ['10.2.0.2/32']);
    assert.equal(v.wireguard.privateKeySet, true);
    assert.equal(v.wireguard.presharedKeySet, true);
    assert.equal(v.wireguard.tunnel.state, 'mangler');
    assert.equal(r.body.routes.groups.dk, id, 'den første VPN-utgangen får DR og de regionale danske kanalene');
    assert.equal(r.body.routes.groups.no, undefined, 'NRK går rett ut');

    const t = await net.testRelay(net.relayById(id)!, homeFetch);
    assert.equal(t.ok, false);
    assert.equal(t.kind, 'wireguard');
    assert.match(t.error ?? '', /VPN-utgangen «Danmark \(Proton\)»: wireproxy finnes ikke/);
    assert.equal(t.tunnel?.state, 'mangler');
  });

  test('programmet kommer på plass: tunnelen starter, konfigen har 0600 og en lokal proxy', async () => {
    process.env.SKJOLD_WIREPROXY = FAKE;
    proc.syncWgTunnels(net.relays()); // som ved oppstart av serveren
    const st = await until('kjører', () => proc.wgStatus(id), (s) => s.state === 'kjører');
    assert.ok(st.handshakeAt, 'kontakt med VPN-serveren (fra /metrics)');
    const file = proc.wgConfPath(id);
    assert.equal(fs.statSync(file).mode & 0o777, 0o600, 'bare serveren kan lese konfigen');
    assert.equal(fs.statSync(proc.wgDir()).mode & 0o777, 0o700);
    const text = fs.readFileSync(file, 'utf8');
    assert.match(text, /^BindAddress = 127\.0\.0\.1:\d+$/m, 'proxyen lytter bare lokalt');
    assert.match(text, /^Username = skjold_[0-9a-f]+$/m);
    assert.equal(proc.wgEndpoint(id)?.url.startsWith('http://127.0.0.1:'), true);
    // Uten passordet avviser proxyen (bare Skjold bruker den)
    const ep = proc.wgEndpoint(id)!;
    const { ProxyAgent, fetch: uf } = await import('undici');
    await assert.rejects(uf('https://www.cloudflare.com/cdn-cgi/trace', { dispatcher: new ProxyAgent({ uri: ep.url }) }), (e: any) => {
      const msgs: string[] = [];
      for (let x = e, i = 0; x && i < 6; x = x.cause, i++) msgs.push(String(x.message), ...(Array.isArray(x.errors) ? x.errors.map((y: any) => String(y?.message)) : []));
      return msgs.some((m) => /407/.test(m));
    });
  });

  test('«Test forbindelse»: tunnelen kjører, landet er Danmark, DR svarer; feil land og DR 403 gir norske råd', async () => {
    country = 'DK';
    drStatus = 200;
    fs.rmSync(CONNECT_LOG, { force: true });
    const ok = await net.testRelay(net.relayById(id)!, homeFetch);
    assert.equal(ok.ok, true, JSON.stringify(ok));
    assert.equal(ok.kind, 'wireguard');
    assert.equal(ok.country, 'DK');
    assert.equal(ok.dr, 'ok');
    assert.equal(ok.warning, null);
    assert.equal(ok.tunnel?.state, 'kjører');
    assert.ok(ok.tunnel?.handshakeAt);
    assert.ok(connects().includes('www.cloudflare.com:443'), 'landoppslaget går gjennom tunnelen');
    assert.ok(connects().some((c) => /^drlive01hls\.akamaized\.net:443$/.test(c)), 'DR spørres gjennom tunnelen');

    country = 'SE';
    const se = await net.testRelay(net.relayById(id)!, homeFetch);
    assert.match(se.warning ?? '', /Landet er ikke Danmark.*Sverige.*Proton.*«Bytt fil»/);
    country = 'DK';

    drStatus = 403;
    const blocked = await net.testRelay(net.relayById(id)!, homeFetch);
    assert.equal(blocked.dr, 'sperret');
    assert.match(blocked.warning ?? '', /DR svarer 403 – DR sperrer trolig Protons adresser/);
    drStatus = 200;

    const viaRoute = await inject('POST', `/api/admin/livetv/relays/${id}/test`);
    assert.equal(viaRoute.status, 200, viaRoute.raw);
    assert.equal(viaRoute.body.country, 'DK');
    assert.equal(viaRoute.body.tunnel.state, 'kjører');
  });

  test('ruting: DR1, hovedliste, medieliste og segmenter med Range går gjennom tunnelen', async () => {
    const store = await import('../src/livetv/store.js');
    const direct = await import('../src/livetv/direct.js');
    const { run } = await import('../src/db.js');
    assert.equal((await inject('POST', '/api/admin/livetv/presets', { presetIds: ['dr1'] })).status, 200);
    fs.rmSync(CONNECT_LOG, { force: true });
    const dr1 = await direct.directPlayFor(store.channelById('dr1')!, 'u1', 'original');
    assert.ok(dr1.ok, JSON.stringify(dr1));
    assert.ok(connects().includes('drlive01hls.akamaized.net:443'), connects().join());

    run("INSERT INTO livetv_sources (id, kind, name, m3u_url, enabled, created_at) VALUES ('danmark', 'm3u', 'Danmark', 'http://x/d.m3u', 1, '2026-01-01')");
    run("INSERT INTO livetv_channels (id, source_id, preset_id, tvg_id, name, number, stream_url, enabled) VALUES ('c_dk', 'danmark', NULL, 'dk', 'Kanal DK', 80, 'https://dr.eksempel.dk/dk/master.m3u8', 1)");
    assert.equal((await inject('PUT', '/api/admin/livetv/routes', { kind: 'source', key: 'danmark', relayId: id })).status, 200);
    const row = store.channelById('c_dk')!;
    seen.length = 0;
    const r = await direct.directPlayFor(row, 'u1', 'original');
    assert.ok(r.ok, JSON.stringify(r));
    assert.ok(seen.some((s) => s.host === 'dr.eksempel.dk' && s.path === '/dk/master.m3u8'));
    assert.ok(seen.some((s) => s.host === 'dr.eksempel.dk' && s.path === '/dk/720/index.m3u8'));
    seen.length = 0;
    const seg = await direct.openSegment(row, 'https://dr.eksempel.dk/dk/720/s10.ts', { range: 'bytes=0-187' });
    assert.equal(seg.status, 206);
    assert.equal(seg.headers.get('content-range'), `bytes 0-187/${188 * 20}`);
    assert.equal((await seg.arrayBuffer()).byteLength, 188);
    assert.equal(seen[0]?.range, 'bytes=0-187', 'Range sendes videre');
  });

  test('krasj: wireproxy startes på nytt, og trafikken går igjen', async () => {
    const pid = proc.wgPidForTests(id)!;
    assert.ok(pid);
    process.kill(pid, 'SIGKILL');
    await until('ny prosess', () => proc.wgPidForTests(id), (p) => !!p && p !== pid);
    const st = await until('kjører igjen', () => proc.wgStatus(id), (s) => s.state === 'kjører');
    assert.ok(st.restarts >= 1);
    const t = await net.testRelay(net.relayById(id)!, homeFetch);
    assert.equal(t.ok, true, JSON.stringify(t));
  });

  test('krasj ved oppstart: status «feil» med maskert logg, så ny start med økende ventetid', async () => {
    process.env.FAKE_FAIL = '1';
    try {
      process.kill(proc.wgPidForTests(id)!, 'SIGKILL');
      const st = await until('feil', () => proc.wgStatus(id), (s) => s.state === 'feil' && s.log.some((l) => l.includes('invalid base64')));
      assert.match(st.message ?? '', /wireproxy stoppet \(kode 1\)/);
      const all = JSON.stringify(st);
      assert.ok(!all.includes(PRIV), 'nøkkelen står aldri i statusen');
      assert.ok(st.log.some((l) => /invalid base64 string: \[(skjult|nøkkel)\]/.test(l)), st.log.join('\n'));
      assert.ok(!st.log.some((l) => l.includes('Routine:')), 'støy fra wireguard-go er filtrert bort');
      // Mens den feiler, gir en henting gjennom utgangen en norsk feil (ikke et krasj)
      await assert.rejects(net.proxyFetch(net.relayById(id)!, 'https://www.cloudflare.com/cdn-cgi/trace', { signal: AbortSignal.timeout(3000) }), /VPN-utgangen «Danmark \(Proton\)»/);
    } finally {
      delete process.env.FAKE_FAIL;
    }
    await until('kjører igjen', () => proc.wgStatus(id), (s) => s.state === 'kjører');
  });

  test('«Tunnelen kom ikke opp» når WireGuard aldri får kontakt med serveren', async () => {
    process.env.FAKE_NO_HANDSHAKE = '1';
    try {
      const pid = proc.wgPidForTests(id)!;
      process.kill(pid, 'SIGKILL');
      await until('ny prosess', () => proc.wgPidForTests(id), (p) => !!p && p !== pid);
      await until('kjører uten kontakt', () => proc.wgStatus(id), (s) => s.state === 'kjører' && !s.handshakeAt);
      await new Promise((r) => setTimeout(r, 300));
      const st = await proc.wgStatus(id);
      assert.match(st.message ?? '', /Tunnelen kom ikke opp – sjekk at filen er fra Proton og at abonnementet har Danmark/);
      const t = await net.testRelay(net.relayById(id)!, homeFetch);
      assert.equal(t.ok, false);
      assert.match(t.error ?? '', /Tunnelen kom ikke opp – sjekk at filen er fra Proton og at abonnementet har Danmark/);
    } finally {
      delete process.env.FAKE_NO_HANDSHAKE;
    }
    const last = proc.wgPidForTests(id)!;
    process.kill(last, 'SIGKILL');
    await until('ny prosess', () => proc.wgPidForTests(id), (p) => !!p && p !== last);
    await until('kontakt igjen', () => proc.wgStatus(id), (s) => s.state === 'kjører' && !!s.handshakeAt);
  });

  test('«Bytt fil» erstatter hele oppsettet og starter tunnelen på nytt; navnet alene gjør det ikke', async () => {
    const pid = proc.wgPidForTests(id)!;
    const renamed = await inject('PATCH', `/api/admin/livetv/relays/${id}`, { name: 'Danmark' });
    assert.equal(renamed.status, 200);
    assert.equal(proc.wgPidForTests(id), pid, 'samme prosess');

    assert.equal((await inject('PATCH', `/api/admin/livetv/relays/${id}`, { url: 'http://skjold-vpn:8888' })).status, 400);
    const badFile = await inject('PATCH', `/api/admin/livetv/relays/${id}`, { conf: protonConf().replace(/^PublicKey.*\n/m, '') });
    assert.equal(badFile.status, 400);
    assert.match(badFile.body.error, /mangler PublicKey/);
    assert.equal(proc.wgPidForTests(id), pid, 'en ugyldig fil endrer ingenting');

    const r = await inject('PATCH', `/api/admin/livetv/relays/${id}`, { conf: protonConf({ priv: PRIV2, pub: PUB2, psk: null, endpoint: 'vpn.eksempel.no:51820', server: 'DK#77' }) });
    assert.equal(r.status, 200, r.raw);
    const v = r.body.relays.find((x: any) => x.id === id);
    assert.equal(v.wireguard.endpoint, 'vpn.eksempel.no:51820');
    assert.equal(v.wireguard.server, 'DK#77');
    assert.equal(v.wireguard.presharedKeySet, false);
    assert.equal(v.country, null, 'landet må sjekkes på nytt');
    await until('ny prosess', () => proc.wgPidForTests(id), (p) => !!p && p !== pid);
    await until('kjører', () => proc.wgStatus(id), (s) => s.state === 'kjører');
    const text = fs.readFileSync(proc.wgConfPath(id), 'utf8');
    assert.ok(text.includes(PUB2) && !text.includes(PUB) && !text.includes(PSK), 'hele oppsettet er byttet');
    await until('gammel prosess stoppet', () => alive(pid), (a) => !a);
  });

  test('nøklene kommer aldri ut i API-svar eller i loggen', async () => {
    replies.push((await inject('GET', '/api/admin/livetv')).raw);
    for (const r of replies) for (const k of [PRIV, PSK, PRIV2]) assert.ok(!r.includes(k), 'ingen nøkkel i API-svaret');
    const all = logs.join('');
    assert.ok(all.includes('direkte-TV: ny utgang Danmark (Proton)'));
    assert.ok(all.includes('wireguard 192.0.2.10:51820'), 'loggen viser VPN-serveren');
    assert.ok(all.includes('direkte-TV: WireGuard-tunnelen «Danmark'), 'start og stopp logges');
    for (const k of [PRIV, PSK, PRIV2]) assert.ok(!all.includes(k), 'ingen nøkkel i loggen');
    assert.ok(!/Password = |"password"/.test(all), 'ikke passordet til den lokale proxyen heller');
  });

  test('ved avslutning stoppes tunnelen, og ved oppstart startes den igjen', async () => {
    const pid = proc.wgPidForTests(id)!;
    proc.stopAllWgTunnels();
    assert.equal(fs.existsSync(proc.wgConfPath(id)), false, 'konfigen med nøkkelen slettes');
    await until('stoppet', () => alive(pid), (a) => !a);
    assert.equal((await proc.wgStatus(id)).state, 'stoppet');
    proc.syncWgTunnels(net.relays());
    await until('kjører', () => proc.wgStatus(id), (s) => s.state === 'kjører');
  });

  test('slette utgangen stopper wireproxy, sletter konfigen og fjerner rutene', async () => {
    const pid = proc.wgPidForTests(id)!;
    const r = await inject('DELETE', `/api/admin/livetv/relays/${id}`);
    assert.equal(r.status, 200);
    assert.deepEqual(r.body.relays, []);
    assert.equal(r.body.routes.groups.dk, undefined);
    assert.deepEqual(r.body.routes.sources, {});
    assert.equal(fs.existsSync(proc.wgConfPath(id)), false);
    await until('stoppet', () => alive(pid), (a) => !a);
    assert.equal(proc.wgPidForTests(id), null);
  });
});

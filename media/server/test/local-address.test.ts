// Lokal adresse (casting og Skjold Cloud): læring fra Host-headeren og prioriteten i localUrls() – src/localAddress.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.SKJOLD_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'skjold-lokal-test-'));
delete process.env.SKJOLD_LOCAL_URLS;

const la = await import('../src/localAddress.js');
const { getSettings, updateSettings } = await import('../src/settings.js');
const { validateSettingsPatch } = await import('../src/admin/validate.js');

// Containeren i bridge-modus: egen IP 172.17.0.5 i 172.17.0.0/16, og loopback
const own = [
  { address: '127.0.0.1', netmask: '255.0.0.0' },
  { address: '172.17.0.5', netmask: '255.255.0.0' },
];

test('Host-headeren: privat LAN-IPv4 med port godtas', () => {
  assert.deepEqual(la.lanBaseFromHost('192.168.1.20:7979', 'http', own), { url: 'http://192.168.1.20:7979', kind: 'ip' });
  assert.deepEqual(la.lanBaseFromHost('10.0.0.8:8080', 'http', own), { url: 'http://10.0.0.8:8080', kind: 'ip' });
  assert.deepEqual(la.lanBaseFromHost('172.20.1.4:7979', 'https', own), { url: 'https://172.20.1.4:7979', kind: 'ip' });
  // .local / .lan / .home.arpa som reserve
  assert.deepEqual(la.lanBaseFromHost('Tower.local:7979', 'http', own), { url: 'http://tower.local:7979', kind: 'name' });
  assert.deepEqual(la.lanBaseFromHost('nas.lan:7979', 'http', own), { url: 'http://nas.lan:7979', kind: 'name' });
  assert.deepEqual(la.lanBaseFromHost('nas.home.arpa:7979', 'http', own), { url: 'http://nas.home.arpa:7979', kind: 'name' });
});

test('Host-headeren: loopback, 100.x, containerens egne IP-er og offentlige navn avvises', () => {
  for (const host of [
    '127.0.0.1:7979', 'localhost:7979', // loopback
    '100.101.102.103:7979', '100.64.0.1:7979', // Tailscale / CGNAT
    '172.17.0.5:7979', // containerens egen IP
    '172.17.0.1:7979', // Docker-gatewayen (samme nett som containeren)
    '192.168.1.20', // uten port
    'media.example.com:443', 'media.example.com', 'nas:7979', // offentlig navn / enkeltnavn
    '8.8.8.8:7979', '169.254.1.2:7979', '[fd00::1]:7979', '192.168.1.300:7979', '192.168.1.20:99999', '',
  ]) {
    assert.equal(la.lanBaseFromHost(host, 'http', own), null, host);
  }
  assert.equal(la.lanBaseFromHost(undefined, 'http', own), null);
});

test('bare klienter på et privat nett kan lære serveren adressen', () => {
  for (const ip of ['192.168.1.30', '10.1.2.3', '172.17.0.1', '::ffff:192.168.1.30', '100.70.1.2', '127.0.0.1', '::1', 'fd12:3456::1']) assert.ok(la.isLocalClient(ip), ip);
  for (const ip of ['8.8.8.8', '2001:db8::1', '', undefined]) assert.ok(!la.isLocalClient(ip), String(ip));
});

test('læring: den mest brukte lagres – ved endring og ellers høyst én gang i timen', () => {
  let t = 1_000_000;
  const saved: { urls: string[]; at: string }[] = [];
  const l = new la.LocalAddressLearner({ own: () => own, now: () => t, persist: (urls, at) => saved.push({ urls, at }) });
  const hit = (host: string, client = '192.168.1.30') => l.observe(host, 'http', client);

  assert.equal(hit('127.0.0.1:7979'), false);
  assert.equal(hit('192.168.1.20:7979', '8.8.8.8'), false); // fra internett
  assert.equal(saved.length, 0);
  assert.equal(hit('192.168.1.20:7979'), true); // første funn lagres med en gang
  assert.deepEqual(saved.at(-1)!.urls, ['http://192.168.1.20:7979']);
  for (let i = 0; i < 50; i++) hit('192.168.1.20:7979');
  assert.equal(saved.length, 1, 'ingen skriving per forespørsel');

  // .local-navnet blir med som reserve, etter IP-en (endring → lagres når det har gått et minutt)
  t += 2 * 60_000;
  assert.equal(hit('tower.local:7979'), true);
  assert.deepEqual(saved.at(-1)!.urls, ['http://192.168.1.20:7979', 'http://tower.local:7979']);

  // En time senere: tidsstempelet fornyes én gang
  t += la.HOUR_MS;
  assert.equal(hit('192.168.1.20:7979'), true);
  assert.equal(hit('192.168.1.20:7979'), false);
  assert.equal(saved.length, 3);

  // Ny IP (DHCP): tar over når den er mer brukt enn den gamle (tellerne halveres hver time)
  t += 3 * la.HOUR_MS;
  for (let i = 0; i < 40; i++) hit('192.168.1.44:7979');
  assert.equal(saved.at(-1)!.urls[0], 'http://192.168.1.44:7979');
});

test('læring: likt antall bytter ikke fram og tilbake', () => {
  let t = 0;
  let writes = 0;
  const l = new la.LocalAddressLearner({ own: () => own, now: () => t, persist: () => writes++, initial: { urls: ['http://192.168.1.20:7979'], at: new Date(0).toISOString() } });
  for (let i = 0; i < 20; i++) {
    t += 61_000;
    l.observe(i % 2 ? '192.168.1.20:7979' : '10.0.0.9:7979', 'http', '192.168.1.30');
  }
  assert.ok(writes <= 2, `skrev ${writes} ganger`);
  assert.deepEqual(l.stored, ['http://192.168.1.20:7979']);
});

test('pickLocalUrls: miljøvariabel › satt manuelt › lært › nettverkskort', () => {
  const learned = ['http://192.168.1.20:7979', 'http://tower.local:7979'];
  const interfaces = ['http://192.168.1.20:7979'];
  assert.deepEqual(la.pickLocalUrls({ env: 'http://192.168.1.50:7979/', manual: 'http://10.0.0.2:7979', learned, interfaces }), { urls: ['http://192.168.1.50:7979'], source: 'env' });
  assert.deepEqual(la.pickLocalUrls({ env: '', manual: 'http://10.0.0.2:7979, http://nas.lan:7979', learned, interfaces }), { urls: ['http://10.0.0.2:7979', 'http://nas.lan:7979'], source: 'manual' });
  assert.deepEqual(la.pickLocalUrls({ env: ' ', manual: '', learned, interfaces }), { urls: learned, source: 'learned' });
  assert.deepEqual(la.pickLocalUrls({ manual: '', learned: [], interfaces }), { urls: interfaces, source: 'interfaces' });
  assert.deepEqual(la.pickLocalUrls({ interfaces: [] }), { urls: [], source: null });
  // ugyldig miljøvariabel hoppes over
  assert.equal(la.pickLocalUrls({ env: 'ikke-en-adresse', manual: '', learned, interfaces }).source, 'learned');
});

test('rankLanUrls: Docker-broene hoppes over i en container', () => {
  assert.deepEqual(la.rankLanUrls(['http://172.17.0.2:7979', 'http://10.0.0.5:7979', 'http://192.168.0.9:7979'], true), ['http://192.168.0.9:7979', 'http://10.0.0.5:7979']);
  assert.deepEqual(la.rankLanUrls(['http://172.17.0.2:7979', 'http://10.0.0.5:7979'], false), ['http://10.0.0.5:7979', 'http://172.17.0.2:7979']);
});

test('localUrls() på serveren: prioriteten, og den lærte adressen overlever en omstart', () => {
  // Lært fra en forespørsel (via onRequest-kroken) → lagret i innstillingene
  la._resetLearner();
  la.observeRequest('192.168.1.20:7979', 'http', '192.168.1.30');
  assert.deepEqual(getSettings().localUrlLearned, ['http://192.168.1.20:7979']);
  assert.ok(getSettings().localUrlLearnedAt);
  la._resetLearner(); // «omstart»: leses fra innstillingene igjen
  let info = la.localAddressInfo();
  assert.equal(info.source, 'learned');
  assert.equal(info.url, 'http://192.168.1.20:7979');
  assert.deepEqual(la.localUrls(), ['http://192.168.1.20:7979']);

  updateSettings(validateSettingsPatch({ localUrlManual: ' http://10.0.0.2:7979/ ' }) as any);
  assert.equal(getSettings().localUrlManual, 'http://10.0.0.2:7979');
  info = la.localAddressInfo();
  assert.equal(info.source, 'manual');
  assert.deepEqual(info.urls, ['http://10.0.0.2:7979']);

  process.env.SKJOLD_LOCAL_URLS = 'http://192.168.1.50:7979';
  try {
    info = la.localAddressInfo();
    assert.equal(info.source, 'env');
    assert.equal(info.env, true);
    assert.deepEqual(la.localUrls(), ['http://192.168.1.50:7979']);
  } finally {
    delete process.env.SKJOLD_LOCAL_URLS;
  }

  updateSettings({ localUrlManual: '' }); // «Bruk automatisk»
  assert.equal(la.localAddressInfo().source, 'learned');
  // Den lærte adressen kan ikke settes via PATCH /api/settings
  updateSettings({ localUrlLearned: ['http://192.168.9.9:7979'] });
  assert.deepEqual(getSettings().localUrlLearned, ['http://192.168.1.20:7979']);
  assert.throws(() => validateSettingsPatch({ localUrlManual: 'ftp://x' }), /Ugyldig lokal adresse/);
});

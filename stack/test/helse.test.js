// Tester for helsesjekken (helse.js): terskler, sertifikat-dager, aggregering, utsett/ignorer og varsel maks én gang per døgn.
// Kjør med: node --test test/
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const H = require('../helse');
const { merke, siden } = require('../public/helse.js');

const DAG = 864e5, NÅ = Date.parse('2026-12-10T12:00:00Z');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'stack-helse-'));
const GB = 1e9;

test('disk: terskler 85 % og 95 %', () => {
  assert.equal(H.diskNivå(50), '');
  assert.equal(H.diskNivå(85), '');
  assert.equal(H.diskNivå(85.1), 'advarsel');
  assert.equal(H.diskNivå(95), 'advarsel');
  assert.equal(H.diskNivå(95.1), 'kritisk');
  assert.equal(H.diskNivå(NaN), '');
  const f = H.diskFunn([
    { navn: '/', størrelse: 100 * GB, ledig: 50 * GB },
    { navn: '/mnt/user', størrelse: 100 * GB, ledig: 10 * GB, mapper: [{ sti: '/mnt/user/media', størrelse: 60 * GB }, { sti: '/mnt/user/appdata', størrelse: 20 * GB }, { sti: '/mnt/user/iso', størrelse: 5 * GB }, { sti: '/mnt/user/x', størrelse: 1 }] },
    { navn: '/mnt/cache', størrelse: 100 * GB, ledig: 2 * GB }
  ]);
  assert.equal(f.length, 2);
  assert.equal(f[0].id, 'disk:/mnt/user');
  assert.equal(f[0].nivå, 'advarsel');
  assert.match(f[0].tittel, /90 % full/);
  assert.match(f[0].forslag, /Disse 3 mappene er størst/);
  assert.ok(!f[0].forslag.includes('/mnt/user/x'), 'bare de tre største');
  assert.deepEqual(f[0].knapp, { tekst: 'Kopier stien', handling: 'kopier', verdi: '/mnt/user/media' });
  assert.equal(f[1].nivå, 'kritisk');
  assert.equal(f[1].knapp, null);
});

test('sertifikat: dager til utløp og terskler 14 og 5', () => {
  assert.equal(H.sertDager('Dec 24 12:00:00 2026 GMT', NÅ), 14);
  assert.equal(H.sertDager(new Date(NÅ + 13.5 * DAG), NÅ), 13);
  assert.equal(H.sertDager(new Date(NÅ - 0.5 * DAG), NÅ), -1);
  assert.ok(Number.isNaN(H.sertDager('tull', NÅ)));
  assert.equal(H.sertNivå(14), '');
  assert.equal(H.sertNivå(13), 'advarsel');
  assert.equal(H.sertNivå(5), 'advarsel');
  assert.equal(H.sertNivå(4), 'kritisk');
  assert.equal(H.sertNivå(-3), 'kritisk');
  assert.equal(H.sertNivå(NaN), '');
  const f = H.sertFunn([
    { url: 'https://a.eksempel.no/', vert: 'a.eksempel.no', gyldigTil: new Date(NÅ + 60 * DAG).toUTCString() },
    { url: 'https://b.eksempel.no/', vert: 'b.eksempel.no', gyldigTil: new Date(NÅ + 10 * DAG).toUTCString() },
    { url: 'https://c.eksempel.no/', vert: 'c.eksempel.no', gyldigTil: new Date(NÅ - 2 * DAG).toUTCString() },
    { url: 'https://d.eksempel.no/', vert: 'd.eksempel.no', feil: 'timeout' }
  ], NÅ);
  assert.deepEqual(f.map(x => [x.id, x.nivå]), [['sert:b.eksempel.no', 'advarsel'], ['sert:c.eksempel.no', 'kritisk']]);
  assert.match(f[0].tittel, /går ut om 10 dager/);
  assert.match(f[1].tittel, /har gått ut/);
});

test('tjenester: nede to ganger på rad blir kritisk, tregt er en advarsel', () => {
  const svar = [
    { navn: 'Jellyfin', url: 'http://192.168.1.20:8096', ok: false, feil: 'timeout' },
    { navn: 'Immich', url: 'http://192.168.1.20:2283', ok: true, ms: 4200 },
    { navn: 'Sonarr', url: 'http://192.168.1.20:8989', ok: true, ms: 80 }
  ];
  const r1 = H.tjenesteFunn(svar, {});
  assert.deepEqual(r1.funn.map(f => [f.id, f.nivå]), [['tjeneste:http://192.168.1.20:8096', 'advarsel'], ['treg:http://192.168.1.20:2283', 'advarsel']]);
  assert.match(r1.funn[0].tekst, /6 sekunder/);
  const r2 = H.tjenesteFunn(svar, r1.teller);
  assert.equal(r2.funn[0].nivå, 'kritisk');
  assert.equal(r2.teller['tjeneste:http://192.168.1.20:8096'], 2);
  // Svarer den igjen, nullstilles telleren.
  const r3 = H.tjenesteFunn([{ ...svar[0], ok: true, ms: 50 }], r2.teller);
  assert.deepEqual(r3.funn, []);
  assert.deepEqual(r3.teller, {});
});

test('docker: løkke, unhealthy og nytt image', () => {
  const f = H.dockerFunn([
    { id: 'a1', navn: 'sonarr', tilstand: 'restarting', restarter: 7 },
    { id: 'b2', navn: 'immich', tilstand: 'running', restarter: 4, startet: NÅ - 10 * 60e3 },
    { id: 'c3', navn: 'plex', tilstand: 'running', restarter: 4, startet: NÅ - 5 * 36e5 },
    { id: 'd4', navn: 'npm', tilstand: 'running', helse: 'unhealthy' },
    { id: 'e5', navn: 'navidrome', tilstand: 'running', nyttImage: true, image: 'deluan/navidrome:latest' }
  ], NÅ);
  assert.deepEqual(f.map(x => [x.id, x.nivå]), [
    ['docker-løkke:sonarr', 'kritisk'], ['docker-løkke:immich', 'kritisk'], ['docker-helse:npm', 'advarsel'], ['docker-image:navidrome', 'info']]);
  assert.deepEqual(f[2].knapp, { tekst: 'Start på nytt', handling: 'restart', verdi: 'd4' });
});

test('minne, last og backup-alder', () => {
  assert.deepEqual(H.minneFunn({ total: 16 * GB, tilgjengelig: 8 * GB }, { last5: 1, kjerner: 4 }), []);
  const m = H.minneFunn({ total: 16 * GB, tilgjengelig: 1 * GB }, { last5: 20, kjerner: 4 });
  assert.deepEqual(m.map(x => [x.id, x.nivå]), [['minne', 'advarsel'], ['last', 'kritisk']]);
  assert.equal(H.minneFunn({ total: 100, tilgjengelig: 2 })[0].nivå, 'kritisk');

  const url = 'http://192.168.1.20:8090';
  assert.deepEqual(H.backupFunn({ lastOk: NÅ - 2 * 36e5, jobs: { total: 3, fail: 0 } }, url, NÅ), []);
  assert.equal(H.backupFunn({ lastOk: NÅ - 30 * 36e5, jobs: { total: 3, fail: 0 } }, url, NÅ)[0].nivå, 'advarsel');
  const gml = H.backupFunn({ lastOk: NÅ - 5 * DAG, jobs: { total: 3, fail: 1 } }, url, NÅ);
  assert.deepEqual(gml.map(x => [x.id, x.nivå]), [['backup-alder', 'kritisk'], ['backup-feil', 'advarsel']]);
  assert.match(gml[0].tittel, /5 døgn gammel/);
  assert.equal(H.backupFunn({ lastOk: null, jobs: { total: 1 } }, url, NÅ)[0].tittel, 'Ingen vellykket backup ennå');
  assert.deepEqual(H.backupFunn({ jobs: { total: 0 } }, url, NÅ), [], 'uten jobber er det ingenting å klage på');
  assert.equal(H.backupFunn({ feil: 'Feil API-nøkkel' }, url, NÅ)[0].id, 'backup-kontakt');
});

test('aggregering: sortert etter alvorlighet, utsett og ignorer', () => {
  const funn = [
    { id: 'a', nivå: 'advarsel', tittel: 'B advarsel' },
    { id: 'b', nivå: 'kritisk', tittel: 'Kritisk' },
    { id: 'c', nivå: 'advarsel', tittel: 'A advarsel' },
    { id: 'd', nivå: 'info', tittel: 'Ny versjon' }
  ];
  let s = H.synlige(funn, {}, NÅ);
  assert.deepEqual(s.aktive.map(f => f.id), ['b', 'c', 'a', 'd']);
  assert.equal(s.nivå, 'kritisk');
  assert.equal(s.antall, 3, 'info teller ikke på merket');

  // Utsatt en dag: skjult til fristen, vises etter.
  const valg = { utsatt: { b: { til: NÅ + DAG, nivå: 'kritisk' }, c: { til: NÅ + DAG, nivå: 'advarsel' } }, ignorert: { a: 'advarsel' } };
  s = H.synlige(funn, valg, NÅ);
  assert.deepEqual(s.aktive.map(f => f.id), ['d']);
  assert.equal(s.nivå, '', 'bare info gir ikke noe merke');
  assert.equal(s.antall, 0);
  assert.deepEqual(s.skjulte.map(f => [f.id, f.skjult]), [['b', 'utsatt'], ['c', 'utsatt'], ['a', 'ignorert']]);
  s = H.synlige(funn, valg, NÅ + DAG + 1);
  assert.deepEqual(s.aktive.map(f => f.id), ['b', 'c', 'd']);

  // Blir det verre, vises det igjen selv om det er utsatt eller ignorert.
  const verre = funn.map(f => (f.id === 'a' || f.id === 'c' ? { ...f, nivå: 'kritisk' } : f));
  s = H.synlige(verre, valg, NÅ);
  assert.deepEqual(s.aktive.map(f => f.id).sort(), ['a', 'c', 'd']);
});

test('varsel: bare kritiske, og samme funn høyst én gang per døgn', () => {
  const aktive = [{ id: 'x', nivå: 'kritisk', tittel: 'X' }, { id: 'y', nivå: 'advarsel', tittel: 'Y' }, { id: 'z', nivå: 'kritisk', tittel: 'Z' }];
  assert.deepEqual(H.tilVarsel(aktive, {}, NÅ).map(f => f.id), ['x', 'z']);
  assert.deepEqual(H.tilVarsel(aktive, { x: NÅ - 3 * 36e5 }, NÅ).map(f => f.id), ['z']);
  assert.deepEqual(H.tilVarsel(aktive, { x: NÅ - DAG - 1 }, NÅ).map(f => f.id), ['x', 'z']);
  const valg = { utsatt: { a: { til: NÅ - 1 }, b: { til: NÅ + 1 } }, varslet: { x: NÅ - DAG - 1, z: NÅ - 5 } };
  H.rydd(valg, NÅ);
  assert.deepEqual(Object.keys(valg.utsatt), ['b']);
  assert.deepEqual(Object.keys(valg.varslet), ['z']);
});

test('tjenestene fra oppsettet: fliser i JSON-tekst, ingen dubletter og ikke hemmelighetene', () => {
  const kv = {
    'labdeck-v': JSON.stringify({ tabs: [{ tiles: [{ name: 'Jellyfin', url: 'http://192.168.1.20:8096', status: 'auto' }, { name: 'Notat', url: 'ikke-en-adresse' }] }] }),
    'labdeck-hjem-v': JSON.stringify([{ name: 'Jellyfin igjen', url: 'http://192.168.1.20:8096' }, { name: 'Sky', url: 'https://sky.eksempel.no' }]),
    'labdeck-secrets': JSON.stringify([{ name: 'Hemmelig', url: 'https://hemmelig.eksempel.no' }]),
    'labdeck-theme': 'mork'
  };
  const t = H.tjenesterFraKv(kv, [{ name: 'Immich', url: 'http://192.168.1.20:2283' }, { name: 'Uten', url: '' }]);
  assert.deepEqual(t, [
    { navn: 'Jellyfin', url: 'http://192.168.1.20:8096' }, { navn: 'Sky', url: 'https://sky.eksempel.no' }, { navn: 'Immich', url: 'http://192.168.1.20:2283' }]);
});

test('varsel-adressen: bare http(s), ikke metadata-adresser', () => {
  assert.equal(H.sjekkVarselUrl(''), '');
  assert.equal(H.sjekkVarselUrl('https://ntfy.eksempel.no/stack'), 'https://ntfy.eksempel.no/stack');
  assert.throws(() => H.sjekkVarselUrl('file:///etc/passwd'));
  assert.throws(() => H.sjekkVarselUrl('http://169.254.169.254/latest'));
  assert.throws(() => H.sjekkVarselUrl('https://bruker:pass@ntfy.eksempel.no/x'));
  assert.throws(() => H.sjekkVarselUrl('ikke en adresse'));
});

test('disker: ekte monteringer, samme disk én gang', () => {
  const mounts = [
    'overlay / overlay rw 0 0', 'proc /proc proc rw 0 0', 'tmpfs /dev tmpfs rw 0 0',
    '/dev/sdb1 /app/data ext4 rw 0 0', '/dev/sdb1 /etc/hosts ext4 rw 0 0', 'shfs /mnt/user fuse.shfs rw 0 0',
    '/dev/sdc1 /mnt/med\\040mellomrom xfs rw 0 0', 'cgroup /sys/fs/cgroup cgroup2 rw 0 0'
  ].join('\n');
  assert.deepEqual(H.monteringer(mounts).map(m => m.sti), ['/', '/app/data', '/mnt/user', '/mnt/med mellomrom']);
  const stats = { '/': [1000, 500], '/app/data': [1000, 500], '/mnt/user': [2000, 100], '/mnt/med mellomrom': [10, 1] };
  const d = H.lesDisker({ mounts: () => mounts, stat: () => ({ isDirectory: () => true }),
    statfs: p => ({ blocks: stats[p][0], bfree: stats[p][1], bavail: stats[p][1], bsize: 4096 }) });
  assert.deepEqual(d.map(x => x.navn), ['/', '/mnt/user', '/mnt/med mellomrom'], '/app/data er samme disk som /');
  assert.equal(d[1].størrelse, 2000 * 4096);
  assert.deepEqual(H.røtterFor({ navn: '/mnt/user' }, ['/mnt/user/appdata', '/app/data'], d), ['/mnt/user/appdata']);
  assert.deepEqual(H.røtterFor({ navn: '/mnt/med mellomrom' }, ['/mnt/user/appdata'], d), ['/mnt/med mellomrom']);
});

test('største mapper: rask skanning finner de tre største', async () => {
  const rot = tmp();
  const lag = (navn, kb) => { fs.mkdirSync(path.join(rot, navn, 'under'), { recursive: true }); fs.writeFileSync(path.join(rot, navn, 'under', 'fil'), Buffer.alloc(kb * 1024, 1)) };
  lag('liten', 4); lag('stor', 512); lag('middels', 128); lag('mest', 1024);
  fs.writeFileSync(path.join(rot, 'løs-fil'), Buffer.alloc(4096));
  const r = await H.størsteMapper([rot], { frist: 5000 });
  assert.deepEqual(r.mapper.map(m => path.basename(m.sti)), ['mest', 'stor', 'middels']);
  assert.equal(r.ufullstendig, false);
  const kort = await H.størsteMapper([rot], { maksFiler: 1 });
  assert.equal(kort.ufullstendig, true);
  fs.rmSync(rot, { recursive: true, force: true });
});

test('minne fra /proc/meminfo', () => {
  assert.deepEqual(H.lesMinne('MemTotal:       16000000 kB\nMemFree:         100000 kB\nMemAvailable:    4000000 kB\n'), { total: 16000000 * 1024, tilgjengelig: 4000000 * 1024 });
});

test('hele runden: funn, utsett, ignorer, varsel én gang og omstart via Docker', async () => {
  const dir = tmp(), varsler = [], dockerKall = [];
  const docker = {
    finnes: () => true,
    kall: async (sti, metode = 'GET') => {
      dockerKall.push(metode + ' ' + sti);
      if (sti.startsWith('/containers/json')) return [{ Id: 'abc', Names: ['/npm'], Image: 'jc21/nginx-proxy-manager', State: 'running', Status: 'Up 2 hours (unhealthy)' }];
      if (sti === '/containers/abc/json') return { RestartCount: 0, State: { StartedAt: new Date().toISOString(), Health: { Status: 'unhealthy' } } };
      return {};
    }
  };
  const fetchImpl = async (u, o) => {
    if (u.endsWith('/api/widget')) return { ok: true, status: 200, json: async () => ({ lastOk: Date.now() - 4 * DAG, jobs: { total: 2, fail: 0 } }) };
    varsler.push({ u, tittel: Buffer.from(o.headers.Title.slice(10, -2), 'base64').toString(), body: o.body });
    return { status: 200, arrayBuffer: async () => new ArrayBuffer(0) };
  };
  const lag = () => H.createHelse({ dataDir: dir, log: () => {}, fetchImpl, env: { HELSE_VARSEL_URL: 'https://ntfy.eksempel.no/stack' },
    tjenester: () => [{ navn: 'Jellyfin', url: 'http://192.168.1.20:8096' }],
    ping: async () => ({ ok: false, error: 'down' }),
    backup: () => ({ url: 'http://192.168.1.20:8090', key: 'nøkkel' }),
    målinger: { docker, disker: () => [{ navn: '/', størrelse: 100 * GB, ledig: 1 * GB }], minne: () => ({ total: 100, tilgjengelig: 50 }),
      sert: async () => ({ gyldigTil: new Date(Date.now() + 3 * DAG).toUTCString() }) } });
  const h = lag();
  await h.kjør('rask');
  let s = h.status();
  assert.deepEqual(s.aktive.map(f => f.id).sort(), ['backup-alder', 'disk:/', 'docker-helse:npm', 'tjeneste:http://192.168.1.20:8096']);
  assert.equal(s.nivå, 'kritisk');
  assert.equal(varsler.length, 1, 'ett samlet varsel');
  assert.equal(varsler[0].tittel, '2 kritiske funn i Skjold Stack');

  // Neste runde: Jellyfin er nede igjen og blir kritisk (nytt varsel), disk og backup varsles ikke på nytt.
  await h.kjør('rask');
  assert.equal(varsler.length, 2);
  assert.match(varsler[1].tittel, /Jellyfin svarer ikke/);
  await h.kjør('rask');
  assert.equal(varsler.length, 2, 'ikke spam');

  // Utsett og ignorer.
  assert.equal(h.utsett('disk:/', 1).ok, true);
  assert.equal(h.ignorer('docker-helse:npm').ok, true);
  assert.equal(h.utsett('finnes-ikke').ok, false);
  s = h.status();
  assert.ok(!s.aktive.some(f => f.id === 'disk:/' || f.id === 'docker-helse:npm'));
  assert.deepEqual(s.skjulte.map(f => f.skjult).sort(), ['ignorert', 'utsatt']);

  // Valgene og funnene overlever omstart.
  const h2 = lag();
  assert.deepEqual(h2.status().skjulte.map(f => f.id).sort(), ['disk:/', 'docker-helse:npm']);
  h2.vis('disk:/');
  assert.ok(h2.status().aktive.some(f => f.id === 'disk:/'));

  // Daglig: sertifikatet går ut om 3 dager (kritisk) – bare https-adresser sjekkes, her ingen.
  await h2.kjør('daglig');
  assert.ok(!h2.status().aktive.some(f => f.type === 'sert'));

  // Start på nytt: bare for funn med den knappen, og kan slås av.
  h2.vis('docker-helse:npm');
  assert.equal((await h2.handling('disk:/')).ok, false);
  assert.equal((await h2.handling('docker-helse:npm')).ok, true);
  assert.ok(dockerKall.includes('POST /containers/abc/restart?t=10'));
  const av = H.createHelse({ dataDir: dir, log: () => {}, env: { HELSE_HANDLINGER: 'av' }, målinger: { docker } });
  assert.equal((await av.handling('docker-helse:npm')).ok, false);

  // Varsel-adressen fra panelet.
  assert.equal(h2.settVarsel('file:///x').ok, false);
  assert.equal(h2.settVarsel('https://ntfy.eksempel.no/ny').ok, true);
  assert.equal(h2.status().varselUrl, 'https://ntfy.eksempel.no/ny');
  assert.equal((await h2.testVarsel()).ok, true);
  assert.equal(varsler.at(-1).u, 'https://ntfy.eksempel.no/ny');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('sertifikater i en runde: https-tjenestene, én gang per vert', async () => {
  const dir = tmp(), spurt = [];
  const h = H.createHelse({ dataDir: dir, log: () => {}, env: {}, fetchImpl: async () => ({ status: 200, arrayBuffer: async () => new ArrayBuffer(0) }),
    tjenester: () => [{ navn: 'A', url: 'https://a.eksempel.no/x' }, { navn: 'A2', url: 'https://a.eksempel.no/y' }, { navn: 'B', url: 'http://192.168.1.20:80' }, { navn: 'C', url: 'https://${C_HOST}/' }],
    sub: s => s.replace('${C_HOST}', 'c.eksempel.no'),
    målinger: { docker: { finnes: () => false }, sert: async u => { spurt.push(u); return { gyldigTil: new Date(Date.now() + (u.includes('a.') ? 3 : 40) * DAG).toUTCString() } } } });
  await h.kjør('daglig');
  assert.deepEqual(spurt, ['https://a.eksempel.no/x', 'https://c.eksempel.no/']);
  const s = h.status();
  assert.deepEqual(s.aktive.map(f => [f.id, f.nivå]), [['sert:a.eksempel.no', 'kritisk']]);
  assert.equal(s.aktive[0].knapp.verdi, 'https://a.eksempel.no/');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('merket i toppfeltet', () => {
  assert.equal(merke(null), null);
  assert.equal(merke({ antall: 0, nivå: 'info' }), null);
  assert.deepEqual(merke({ antall: 2, nivå: 'advarsel' }), { tekst: '2', nivå: 'advarsel' });
  assert.deepEqual(merke({ antall: 150, nivå: 'kritisk' }), { tekst: '99+', nivå: 'kritisk' });
  assert.equal(siden(0), 'aldri');
  assert.equal(siden(NÅ - 30e3, NÅ), 'nå');
  assert.equal(siden(NÅ - 5 * 60e3, NÅ), 'for 5 min siden');
  assert.equal(siden(NÅ - 3 * 36e5, NÅ), 'for 3 t siden');
});

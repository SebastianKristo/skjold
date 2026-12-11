// deploy/updater (UPDATE_MODE=image, Unraid): «Oppdater nå» henter det ferdige imaget og gjenskaper Skjoldlab-containeren med
// samme oppsett. Kjøres én runde (ONCE=1) med en falsk docker (og curl for Docker-API-et) som holder containere og bilder i en
// tilstandsfil. Sjekker at image og container bare kommer fra miljøet, at oppsettet beholdes, automatisk tilbakegang når den nye
// versjonen ikke svarer, tilbakerulling fra historikken og at et avbrutt bytte rettes opp ved oppstart.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, chmodSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

const SCRIPT = resolve('deploy/updater/updater.sh');
const has = (cmd) => spawnSync('bash', ['-c', `command -v ${cmd}`]).status === 0;
const skip = !(has('bash') && has('jq') && has('node') && has('timeout')) && 'trenger bash, jq, node og timeout';
const REPO = 'ghcr.io/sebastiankristo/torskenes-verden';
const IMAGE = `${REPO}:latest`;
const OLD = 'sha256:' + 'a'.repeat(64), NEW = 'sha256:' + 'b'.repeat(64), OLDER = 'sha256:' + 'c'.repeat(64);
const SHA_OLD = '1'.repeat(40), SHA_NEW = '2'.repeat(40);
const CID = 'f'.repeat(64);

const image = (id, version, sha) => ({ Id: id, version, RepoDigests: [`${REPO}@sha256:${id.slice(7)}`],
  Config: { WorkingDir: '/app', Cmd: ['node', 'server/index.js'], Env: ['PATH=/usr/local/bin:/usr/bin', 'NODE_VERSION=22.0.0', 'PORT=3000', 'DATA_DIR=/data'],
    Labels: { 'org.opencontainers.image.revision': sha, 'org.opencontainers.image.version': 'latest', 'org.opencontainers.image.source': 'https://github.com/x' } } });

// Falsk docker: containere og bilder i state.json. Bare det updateren bruker.
const FAKE_DOCKER = `#!/usr/bin/env node
const fs = require('fs'); const S = process.env.FAKE_STATE;
const st = JSON.parse(fs.readFileSync(S, 'utf8')); const a = process.argv.slice(2);
fs.appendFileSync(S + '.calls', 'docker ' + a.join(' ') + '\\n');
const save = () => fs.writeFileSync(S, JSON.stringify(st, null, 1));
const out = (s) => process.stdout.write(s + '\\n');
const img = (ref) => st.tags[ref] ?? (st.images[ref] ? ref : null);
const ctr = (k) => Object.values(st.containers).find((c) => c.Id === k || c.Name === k || (k.length >= 12 && c.Id.startsWith(k)));
const full = (c) => ({ Id: c.Id, Name: '/' + c.Name, Image: c.Image, State: { Status: c.State, Running: c.State === 'running' }, Config: c.Config, HostConfig: c.HostConfig, NetworkSettings: c.NetworkSettings, Mounts: c.Mounts ?? [] });
let f = null; if (a[0] === 'inspect' && a[1] === '-f') { f = a[2]; a.splice(1, 2); } else if (a[0] === 'image' && a[2] === '-f') { f = a[3]; a.splice(2, 2); }
switch (a[0]) {
  case 'inspect': {
    const c = ctr(a[1]); if (!c) { if (!f) out('[]'); console.error('Error: No such object: ' + a[1]); process.exit(1); }
    if (!f) { out(JSON.stringify([full(c)])); break; }
    if (f === '{{.Id}}') out(c.Id); else if (f === '{{.Image}}') out(c.Image); else if (f === '{{.State.Status}}') out(c.State);
    else if (f.includes('.Mounts')) { const d = f.match(/Destination "([^"]+)"/)[1]; out((c.Mounts ?? []).find((m) => m.Destination === d)?.Source ?? ''); }
    break; }
  case 'image': {
    if (a[1] === 'prune') break;
    const id = img(a[2]); if (!id) { out('[]'); process.exit(1); }
    const i = st.images[id]; if (f === '{{.Id}}') out(id); else out(JSON.stringify([{ Id: id, Config: i.Config, RepoDigests: i.RepoDigests }]));
    break; }
  case 'pull': {
    if (process.env.FAKE_PULL_FAIL) { console.error('Get "https://ghcr.io/v2/": dial tcp: lookup ghcr.io: Temporary failure resolving'); process.exit(1); }
    let id = st.remote[a[1]]; if (!id && a[1].includes('@')) id = Object.keys(st.images).find((k) => st.images[k].RepoDigests.includes(a[1]));
    if (!id) { console.error('manifest unknown'); process.exit(1); }
    st.tags[a[1]] = id; out('Status: Downloaded newer image for ' + a[1]); break; }
  case 'tag': { const id = img(a[1]); if (!id) process.exit(1); st.tags[a[2]] = id; break; }
  case 'stop': { const c = ctr(a[a.length - 1]); if (!c) process.exit(1); c.State = 'exited'; break; }
  case 'start': { const c = ctr(a[1]); if (!c) process.exit(1); c.State = 'running'; break; }
  case 'rename': { const c = ctr(a[1]); if (!c || Object.values(st.containers).some((x) => x.Name === a[2])) process.exit(1); c.Name = a[2]; break; }
  case 'rm': { const c = ctr(a[a.length - 1]); if (c) delete st.containers[c.Id]; break; }
  case 'network': { st.connected.push(a.slice(2)); break; }
  case 'exec': { const c = ctr(a[1]); process.exit(c && c.State === 'running' && !(st.bad ?? []).includes(c.Image) ? 0 : 1); }
  case 'create': { const id = 'e'.repeat(63) + String(Object.keys(st.containers).length); st.containers[id] = { Id: id, Name: 'meta' + id.slice(-2), Image: img(a[1]), State: 'created', Config: {}, HostConfig: {}, NetworkSettings: {} }; out(id); break; }
  case 'cp': {
    const [cid, p] = a[1].split(':'); const c = ctr(cid); const i = st.images[c.Image];
    if (p.endsWith('CHANGELOG.md')) fs.writeFileSync(a[2], '# Endringslogg\\n\\n## [' + i.version + '] – 09.12.2026 · test\\n- ny\\n');
    else fs.writeFileSync(a[2], 'export const DB_SCHEMA = 44;\\n');
    break; }
  case 'logs': break;
}
save();
`;
// Falsk curl: bare Docker-API-et (/containers/create over socketen) og helsesjekken med HEALTH_URL.
const FAKE_CURL = `#!/usr/bin/env node
const fs = require('fs'); const S = process.env.FAKE_STATE; const a = process.argv.slice(2);
fs.appendFileSync(S + '.calls', 'curl ' + a.join(' ') + '\\n');
if (!a.includes('--unix-socket')) process.exit(a.some((x) => x.endsWith('/healthz')) ? 0 : 22);
const st = JSON.parse(fs.readFileSync(S, 'utf8'));
const body = JSON.parse(fs.readFileSync(a[a.indexOf('--data-binary') + 1].slice(1), 'utf8'));
const name = a.find((x) => x.startsWith('http://localhost/containers/create')).split('name=')[1];
if (Object.values(st.containers).some((c) => c.Name === name)) { process.stdout.write('{"message":"Conflict"}'); process.exit(0); }
st.n = (st.n ?? 0) + 1; const id = String(st.n).padStart(64, '9'); const { HostConfig, NetworkingConfig, ...Config } = body;
st.lastCreate = body;
st.containers[id] = { Id: id, Name: name, Image: st.tags[body.Image], State: 'created', Config, HostConfig, NetworkSettings: { Networks: NetworkingConfig?.EndpointsConfig ?? {} }, Mounts: [] };
fs.writeFileSync(S, JSON.stringify(st, null, 1));
process.stdout.write(JSON.stringify({ Id: id, Warnings: [] }));
`;

function setup({ running = OLD, bad = [], extra = {} } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'hl-updimg-'));
  const bin = join(root, 'bin'), data = join(root, 'data');
  for (const d of [bin, join(data, 'update'), join(data, 'backups')]) mkdirSync(d, { recursive: true });
  writeFileSync(join(data, 'homelab.db'), 'ekte database');
  const state = join(root, 'state.json');
  const st = {
    images: { [OLD]: image(OLD, '5.9.0', SHA_OLD), [NEW]: image(NEW, '5.10.0', SHA_NEW), [OLDER]: image(OLDER, '5.8.0', '3'.repeat(40)) },
    tags: { [IMAGE]: running }, remote: { [IMAGE]: NEW, [`${REPO}:5.8.0`]: OLDER }, bad, connected: [],
    containers: { [CID]: { Id: CID, Name: 'skjoldlab', Image: running, State: 'running',
      Config: { Hostname: CID.slice(0, 12), Image: IMAGE, Cmd: ['node', 'server/index.js'], WorkingDir: '/app',
        Env: ['PATH=/usr/local/bin:/usr/bin', 'NODE_VERSION=22.0.0', 'PORT=3000', 'DATA_DIR=/data', 'SESSION_SECRET=hemmelig', 'HOST_OS=Unraid', 'INSTALL_MODE=unraid'],
        Labels: { 'org.opencontainers.image.revision': running === OLD ? SHA_OLD : SHA_NEW, 'org.opencontainers.image.version': 'latest', 'org.opencontainers.image.source': 'https://github.com/x', 'net.unraid.docker.managed': 'dockerman', 'net.unraid.docker.webui': 'http://[IP]:[PORT:3000]/' } },
      HostConfig: { Binds: [`${data}:/data:rw`, '/mnt/user/backup/skjoldlab:/srv/backup:rw'], PortBindings: { '3000/tcp': [{ HostIp: '', HostPort: '3000' }] }, RestartPolicy: { Name: 'unless-stopped', MaximumRetryCount: 0 }, NetworkMode: 'br0' },
      NetworkSettings: { Networks: { br0: { IPAMConfig: { IPv4Address: '192.168.1.20' }, Aliases: [CID.slice(0, 12), 'lab'] }, internt: { IPAMConfig: { IPv4Address: '172.20.0.5' }, Aliases: [CID.slice(0, 12), 'skjoldlab'] } } },
      Mounts: [{ Source: data, Destination: '/data' }] } },
    ...extra,
  };
  writeFileSync(state, JSON.stringify(st));
  writeFileSync(join(bin, 'docker'), FAKE_DOCKER); writeFileSync(join(bin, 'curl'), FAKE_CURL);
  chmodSync(join(bin, 'docker'), 0o755); chmodSync(join(bin, 'curl'), 0o755);
  return { root, bin, data, state };
}

function run(t, request, env = {}) {
  if (request) writeFileSync(join(t.data, 'update', 'request.json'), JSON.stringify(request));
  const r = spawnSync('bash', [SCRIPT], {
    env: { PATH: `${t.bin}:${process.env.PATH}`, HOME: t.root, HOSTNAME: 'oppdaterer', ONCE: '1', LOCK_DIR: t.root, TMPDIR: t.root, FAKE_STATE: t.state,
      UPDATE_MODE: 'image', IMAGE, TARGET_CONTAINER: 'skjoldlab', DATA_DIR: t.data, HEALTH_TIMEOUT: '2', HEALTH_SLEEP: '1', MIN_DISK_MB: '0', MIN_RAM_MB: '0', ...env },
    encoding: 'utf8', timeout: 60_000,
  });
  const read = (f) => { try { return JSON.parse(readFileSync(join(t.data, 'update', f), 'utf8')); } catch { return null; } };
  const st = JSON.parse(readFileSync(t.state, 'utf8'));
  const log = existsSync(join(t.data, 'update', 'log.txt')) ? readFileSync(join(t.data, 'update', 'log.txt'), 'utf8') : '';
  return { ...r, code: r.status, status: read('status.json'), installed: read('installed.json'), history: read('history.json'), versions: read('versions.json'), prev: read('prev51.json'),
    st, log, calls: existsSync(t.state + '.calls') ? readFileSync(t.state + '.calls', 'utf8') : '', why: `${r.stderr}\n${log}` };
}
const named = (st, name) => Object.values(st.containers).find((c) => c.Name === name);
const done = (t) => rmSync(t.root, { recursive: true, force: true });

test('image-modus: henter imaget og gjenskaper containeren med samme oppsett; image og container bare fra miljøet', { skip }, () => {
  const t = setup();
  const r = run(t, { id: 'img-1', requestedBy: 'owner', at: Date.now(), image: 'evil/evil:pwn', container: 'evil', command: 'touch /tmp/pwn' });
  assert.equal(r.status?.state, 'done', r.why);
  assert.equal(r.status.version, '5.10.0');
  assert.equal(r.status.sha, SHA_NEW);
  assert.deepEqual({ sha: r.installed.sha, version: r.installed.version }, { sha: SHA_NEW, version: '5.10.0' });
  assert.match(r.calls, new RegExp(`docker pull ${IMAGE.replace(/[.]/g, '\\.')}\\n`));
  assert.doesNotMatch(r.calls, /evil|pwn/);
  // Ny container med samme navn, nytt image, og den gamle er borte.
  const c = named(r.st, 'skjoldlab');
  assert.equal(c.Image, NEW);
  assert.equal(c.State, 'running');
  assert.notEqual(c.Id, CID);
  assert.equal(r.st.containers[CID], undefined, 'den gamle containeren er slettet');
  assert.equal(named(r.st, 'skjoldlab-forrige'), undefined);
  // Samme oppsett: miljø fra malen, monteringer, porter, restart, nett med fast IP, Unraid-etiketter.
  const b = r.st.lastCreate;
  assert.equal(b.Image, IMAGE);
  assert.ok(b.Env.includes('SESSION_SECRET=hemmelig') && b.Env.includes('HOST_OS=Unraid') && b.Env.includes('INSTALL_MODE=unraid'));
  assert.ok(!b.Env.includes('NODE_VERSION=22.0.0'), 'miljø som bare kom fra det gamle imaget, gis av det nye');
  assert.ok(!('Cmd' in b) && !('Hostname' in b), 'kommando og vertsnavn fra det gamle imaget/containeren følger ikke med');
  assert.deepEqual(b.HostConfig.Binds, [`${t.data}:/data:rw`, '/mnt/user/backup/skjoldlab:/srv/backup:rw']);
  assert.deepEqual(b.HostConfig.PortBindings, { '3000/tcp': [{ HostIp: '', HostPort: '3000' }] });
  assert.equal(b.HostConfig.RestartPolicy.Name, 'unless-stopped');
  assert.equal(b.Labels['net.unraid.docker.managed'], 'dockerman');
  assert.equal(b.Labels['org.opencontainers.image.revision'], undefined, 'etiketter fra det gamle imaget erstattes av det nye');
  assert.deepEqual(b.NetworkingConfig.EndpointsConfig.br0, { IPAMConfig: { IPv4Address: '192.168.1.20' }, Links: null, DriverOpts: null, Aliases: ['lab'] });
  assert.deepEqual(r.st.connected, [['--ip', '172.20.0.5', '--alias', 'skjoldlab', 'internt', c.Id]]);
  // Helsesjekk inne i containeren, forrige image beholdt, historikk med image-id og digest.
  assert.match(r.calls, /docker exec skjoldlab node -e fetch\('http:\/\/127\.0\.0\.1:'/);
  assert.equal(r.st.tags[`${REPO}:forrige`], OLD);
  assert.equal(r.st.tags[IMAGE], NEW);
  assert.equal(r.prev.version, '5.9.0');
  assert.deepEqual(r.history.entries.map((e) => [e.version, e.imageId]), [['5.10.0', NEW], ['5.9.0', OLD]]);
  assert.match(r.history.entries[0].digest, new RegExp(`^${REPO}@sha256:`));
  assert.equal(r.history.entries[0].dbSchema, 44);
  assert.deepEqual(r.versions.versions.map((v) => v.version), ['5.10.0', '5.9.0']);
  assert.equal(existsSync(join(t.data, 'update', 'heartbeat')), true);
  assert.equal(readFileSync(join(t.data, 'homelab.db'), 'utf8'), 'ekte database');
  done(t);
});

test('image-modus: ny versjon svarer ikke → den gamle containeren og imaget settes tilbake', { skip }, () => {
  const t = setup({ bad: [NEW] });
  const r = run(t, { id: 'img-bad', at: Date.now() });
  assert.equal(r.status?.state, 'failed', r.why);
  assert.equal(r.status.code, 'health');
  assert.match(r.status.error, /Gikk automatisk tilbake · kjører 5\.9\.0 som før/);
  const c = named(r.st, 'skjoldlab');
  assert.equal(c.Id, CID, 'samme container som før');
  assert.equal(c.State, 'running');
  assert.equal(c.Image, OLD);
  assert.equal(r.st.tags[IMAGE], OLD, ':latest peker på imaget som kjører');
  assert.equal(Object.values(r.st.containers).filter((x) => x.Image === NEW).length, 0, 'den nye containeren er slettet');
  assert.equal(r.history.entries[0].version, '5.9.0');
  done(t);
});

test('image-modus: samme image som kjører → ingenting stoppes', { skip }, () => {
  const t = setup({ running: NEW });
  const r = run(t, { id: 'img-same', at: Date.now() });
  assert.equal(r.status?.state, 'failed', r.why);
  assert.equal(r.status.code, 'up_to_date');
  assert.match(r.status.error, /det samme som kjører nå \(5\.10\.0\)/);
  assert.doesNotMatch(r.calls, /docker stop|docker rename|containers\/create/);
  done(t);
});

test('image-modus: nettet faller ut under hentingen → nye forsøk, så feil med årsak og ingenting endret', { skip }, () => {
  const t = setup();
  const r = run(t, { id: 'img-net', at: Date.now() }, { FAKE_PULL_FAIL: '1', NET_RETRY_S: '0' });
  assert.equal(r.status?.state, 'failed', r.why);
  assert.equal(r.status.code, 'network');
  assert.equal(r.calls.split('\n').filter((l) => l.startsWith('docker pull')).length, 3);
  assert.equal(named(r.st, 'skjoldlab').Id, CID);
  assert.doesNotMatch(r.calls, /docker stop/);
  done(t);
});

test('image-modus: tilbake til en tidligere versjon fra egen historikk og versjonstagg; ukjent versjon avvises', { skip }, () => {
  const t = setup();
  assert.equal(run(t, { id: 'img-a', at: Date.now() }).status?.state, 'done');
  // Gå tilbake til 5.9.0: image-id-en finnes fortsatt lokalt (forrige), ingen henting.
  let r = run(t, { id: 'img-b', at: Date.now(), action: 'rollback', target: '5.9.0', restoreBackup: false });
  assert.equal(r.status?.state, 'done', r.why);
  assert.equal(r.status.action, 'rollback');
  assert.equal(r.status.version, '5.9.0');
  assert.equal(named(r.st, 'skjoldlab').Image, OLD);
  assert.equal(r.st.tags[IMAGE], OLD);
  // Versjon som ikke er i lista (updaterens egen versions.json): avvist, ingenting endres.
  r = run(t, { id: 'img-c', at: Date.now(), action: 'rollback', target: '1.2.3' });
  assert.equal(r.status?.state, 'failed');
  assert.match(r.status.error, /finnes ikke i updaterens liste/);
  // 5.8.0 er en tagg updateren selv har lest fra GitHub (.tags.json → versions.json), aldri installert her: hentes som <repo>:5.8.0.
  writeFileSync(join(t.data, 'update', '.tags.json'), JSON.stringify([{ version: '5.8.0', sha: '3'.repeat(40) }]));
  r = run(t, { id: 'img-d', at: Date.now(), action: 'rollback', target: '5.8.0' });
  assert.equal(r.status?.state, 'done', r.why);
  assert.match(r.calls, new RegExp(`docker pull ${REPO.replace(/[.]/g, '\\.')}:5\\.8\\.0`));
  assert.equal(named(r.st, 'skjoldlab').Image, OLDER);
  done(t);
});

test('image-modus: rører aldri en container som kjører et annet image', { skip }, () => {
  const t = setup();
  const s = JSON.parse(readFileSync(t.state, 'utf8')); s.containers[CID].Config.Image = 'lscr.io/linuxserver/plex:latest'; writeFileSync(t.state, JSON.stringify(s));
  const r = run(t, { id: 'img-other', at: Date.now() });
  assert.equal(r.status?.state, 'failed');
  assert.match(r.status.error, /kjører lscr\.io\/linuxserver\/plex:latest, ikke ghcr\.io\/sebastiankristo\/torskenes-verden/);
  assert.doesNotMatch(r.calls, /docker pull|docker stop/);
  done(t);
});

test('image-modus: et avbrutt bytte (bare <navn>-forrige finnes) rettes opp ved oppstart', { skip }, () => {
  const t = setup();
  const s = JSON.parse(readFileSync(t.state, 'utf8')); s.containers[CID].Name = 'skjoldlab-forrige'; s.containers[CID].State = 'exited'; writeFileSync(t.state, JSON.stringify(s));
  const r = run(t, null);
  const c = named(r.st, 'skjoldlab');
  assert.equal(c?.Id, CID, r.why);
  assert.equal(c.State, 'running');
  done(t);
});

test('image-modus: oppsettet sjekkes – manglende TARGET_CONTAINER og feil datamappe stopper updateren', { skip }, () => {
  const t = setup();
  let r = run(t, null, { TARGET_CONTAINER: '' });
  assert.notEqual(r.code, 0);
  assert.match(r.stderr, /TARGET_CONTAINER mangler/);
  r = run(t, null, { IMAGE: 'ghcr.io/x/y' });
  assert.match(r.stderr, /Ugyldig IMAGE/);
  // Updateren selv har en annen mappe på /data enn Skjoldlab: serveren ville aldri sett hjerteslaget.
  const s = JSON.parse(readFileSync(t.state, 'utf8'));
  s.containers['1'.repeat(64)] = { Id: '1'.repeat(64), Name: 'oppdaterer', Image: OLD, State: 'running', Config: {}, HostConfig: {}, NetworkSettings: {}, Mounts: [{ Source: '/mnt/user/appdata/feil', Destination: t.data }] };
  writeFileSync(t.state, JSON.stringify(s));
  r = run(t, null);
  assert.notEqual(r.code, 0);
  assert.match(r.stderr, /Datamappen er feil/);
  done(t);
});

test('image-modus: «Tilbake med ett trykk» bytter til <repo>:forrige og kan angres; staging og Docker-oppsett finnes ikke', { skip }, () => {
  const t = setup();
  assert.equal(run(t, { id: 'img-e', at: Date.now() }).status?.state, 'done');
  let r = run(t, { id: 'img-f', at: Date.now(), action: 'rollback-image' });
  assert.equal(r.status?.state, 'done', r.why);
  assert.equal(named(r.st, 'skjoldlab').Image, OLD);
  assert.equal(r.st.tags[`${REPO}:forrige`], NEW, 'versjonen vi gikk fra blir «forrige»');
  assert.equal(r.prev.version, '5.10.0');
  assert.doesNotMatch(r.calls, /docker pull ghcr\.io\/sebastiankristo\/torskenes-verden:forrige/);
  r = run(t, { id: 'img-g', at: Date.now(), action: 'rollback-image' });
  assert.equal(named(r.st, 'skjoldlab').Image, NEW);
  const before = r.calls.length;
  r = run(t, { id: 'img-h', at: Date.now(), action: 'stage' });
  r = run(t, { id: 'img-i', at: Date.now(), action: 'docker-setup' });
  assert.doesNotMatch(r.calls.slice(before), /docker (build|stop|run|compose)/);
  assert.equal(JSON.parse(readFileSync(join(t.data, 'update', 'docker.json'), 'utf8')).state, 'failed');
  done(t);
});

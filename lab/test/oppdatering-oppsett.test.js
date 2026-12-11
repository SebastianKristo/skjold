// «Oppdater nå» uten updater: meldingen skal passe oppsettet (Proxmox, Unraid eller Docker med det ferdige imaget), ikke alltid
// be om update.sh fra Proxmox. INSTALL_MODE i Unraid-malen vinner; ellers HOST_OS=Unraid (satt av Unraid) eller
// SKJOLDLAB_IMAGE=ghcr (det ferdige imaget). Serveren skriver fortsatt bare {id, requestedBy, at, action} til updateren.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const DIR = mkdtempSync(join(tmpdir(), 'hl-oppsett-'));
process.env.DATA_DIR = DIR;
process.env.SESSION_SECRET = 'test-secret-test-secret-test-secret-12';
process.env.USER_NAME = 'Sebastian';
process.env.NODE_ENV = 'test';
for (const k of ['MOCK_DATA', 'INSTALL_MODE', 'HOST_OS', 'HOST_CONTAINERNAME', 'SKJOLDLAB_IMAGE']) delete process.env[k];
const { hashPassword } = await import('../server/auth/password.js');
process.env.APP_PASSWORD_HASH = hashPassword('testpassord1');
const { default: app } = await import('../server/index.js');
const su = await import('../server/system/update.js');
su._setFetch(async () => new Response('nei', { status: 404 }));

const login = async () => {
  const r = await app.request('/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'sebastian', password: 'testpassord1' }) });
  assert.equal(r.status, 200, await r.clone().text());
  return r.headers.get('set-cookie').split(';')[0];
};
const cookie = await login();
const S = async (path, method = 'GET', body) => {
  const r = await app.request(path, { method, headers: { cookie, ...(body !== undefined ? { 'content-type': 'application/json' } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, body: await r.json().catch(() => null) };
};
const UPD = join(DIR, 'update');
const withEnv = async (env, fn) => {
  const keys = ['INSTALL_MODE', 'HOST_OS', 'HOST_CONTAINERNAME', 'SKJOLDLAB_IMAGE'];
  const old = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
  for (const k of keys) delete process.env[k];
  Object.assign(process.env, env);
  try { return await fn(); } finally { for (const k of keys) { if (old[k] === undefined) delete process.env[k]; else process.env[k] = old[k]; } }
};

test('installMode: INSTALL_MODE vinner, så HOST_OS=Unraid, så det ferdige imaget; ellers Proxmox som før', () => {
  assert.equal(su.installMode({}), 'proxmox');
  assert.equal(su.installMode({ INSTALL_MODE: 'unraid' }), 'unraid');
  assert.equal(su.installMode({ INSTALL_MODE: ' Docker ' }), 'docker');
  assert.equal(su.installMode({ INSTALL_MODE: 'proxmox', HOST_OS: 'Unraid' }), 'proxmox');
  assert.equal(su.installMode({ INSTALL_MODE: 'noe-annet', HOST_OS: 'Unraid' }), 'unraid');
  assert.equal(su.installMode({ SKJOLDLAB_IMAGE: 'ghcr' }), 'docker');
  assert.equal(su.installMode({ SKJOLDLAB_IMAGE: 'ghcr', HOST_OS: 'Unraid' }), 'unraid');
});

test('setupHint: riktig tekst og kommando per oppsett', () => {
  const p = su.setupHint('proxmox', {});
  assert.equal(p.text, 'Oppdatering fra appen er ikke satt opp. Kjør update.sh én gang fra Proxmox for å slå det på.');
  assert.match(p.command, /deploy\/proxmox\/update\.sh/);
  const u = su.setupHint('unraid', {});
  assert.match(u.text, /^Oppdatering fra appen er ikke satt opp på Unraid\. Oppdater på Unraid: Docker-fanen → Check for updates → apply update\. Eller sett opp Skjold Oppdaterer/);
  assert.match(u.text, /docs\/flytt-til-unraid\.md/);
  assert.doesNotMatch(u.text, /update\.sh|Proxmox/);
  assert.match(u.command, /^docker run -d --name skjoldlab-oppdaterer --restart unless-stopped -v \/var\/run\/docker\.sock:\/var\/run\/docker\.sock /);
  assert.match(u.command, /-e UPDATE_MODE=image -e TARGET_CONTAINER=skjoldlab -e IMAGE=ghcr\.io\/sebastiankristo\/skjold\/lab:latest/);
  assert.match(u.command, /ghcr\.io\/sebastiankristo\/skjold\/lab-oppdaterer:latest$/);
  assert.match(u.command, /docker inspect -f '\{\{range \.Mounts\}\}\{\{if eq \.Destination "\/data"\}\}\{\{\.Source\}\}\{\{end\}\}\{\{end\}\}' skjoldlab\)":\/data/);
  // Containernavnet fra Unraid (HOST_CONTAINERNAME) brukes, men bare et gyldig navn.
  assert.match(su.setupHint('unraid', { HOST_CONTAINERNAME: 'skjoldlab-2' }).command, /TARGET_CONTAINER=skjoldlab-2 /);
  assert.match(su.setupHint('unraid', { HOST_CONTAINERNAME: 'x; rm -rf /' }).command, /TARGET_CONTAINER=skjoldlab /);
  const d = su.setupHint('docker', {});
  assert.match(d.text, /docker pull ghcr\.io\/sebastiankristo\/skjold\/lab:latest/);
  assert.match(d.text, /Skjold Oppdaterer/);
  assert.doesNotMatch(d.text, /Proxmox/);
});

test('API: uten updater på Unraid viser appen Unraid-hjelpen; start og rydd gir samme melding', async () => {
  rmSync(UPD, { recursive: true, force: true });
  await withEnv({ INSTALL_MODE: 'unraid' }, async () => {
    const r = await S('/api/system/update');
    assert.equal(r.status, 200);
    assert.equal(r.body.available, false);
    assert.equal(r.body.installMode, 'unraid');
    assert.match(r.body.reason, /Check for updates/);
    assert.equal(r.body.setup.mode, 'unraid');
    assert.match(r.body.setup.command, /UPDATE_MODE=image/);
    const s = await S('/api/system/update/start', 'POST', {});
    assert.equal(s.status, 409);
    assert.match(s.body.error, /på Unraid/);
    const p = await S('/api/system/update/prune', 'POST', {});
    assert.equal(p.status, 409);
    assert.match(p.body.error, /på Unraid/);
    assert.equal(existsSync(join(UPD, 'request.json')), false);
  });
  await withEnv({}, async () => {
    const r = await S('/api/system/update');
    assert.equal(r.body.installMode, 'proxmox');
    assert.equal(r.body.reason, 'Oppdatering fra appen er ikke satt opp. Kjør update.sh én gang fra Proxmox for å slå det på.');
  });
  await withEnv({ SKJOLDLAB_IMAGE: 'ghcr' }, async () => {
    assert.match((await S('/api/system/update')).body.reason, /docker pull/);
  });
});

test('API: med hjerteslag fra oppdatereren er «Oppdater nå» klar, og forespørselen har bare id, hvem, når', async () => {
  mkdirSync(UPD, { recursive: true });
  writeFileSync(join(UPD, 'heartbeat'), String(Math.floor(Date.now() / 1000)));
  await withEnv({ INSTALL_MODE: 'unraid' }, async () => {
    const r = await S('/api/system/update');
    assert.equal(r.body.available, true);
    assert.equal(r.body.setup, null);
    assert.equal(r.body.reason, null);
    const s = await S('/api/system/update/start', 'POST', { image: 'evil/evil:pwn', container: 'evil' });
    assert.equal(s.status, 200, JSON.stringify(s.body));
    const req = JSON.parse(readFileSync(join(UPD, 'request.json'), 'utf8'));
    assert.deepEqual(Object.keys(req).sort(), ['at', 'id', 'requestedBy']);
  });
});

test('web og iOS bruker teksten fra serveren (ikke fast update.sh-tekst)', () => {
  const web = readFileSync('public/js/settings-system.js', 'utf8'), mob = readFileSync('public/finans/js/mobile-upd.js', 'utf8'), sys = readFileSync('public/js/sysupdate.js', 'utf8');
  assert.match(web, /setupInfo\(\)/);
  assert.match(mob, /setupInfo\(\)/);
  assert.match(sys, /U\.d\?\.setup/);
  assert.doesNotMatch(web + mob, /Kjør update\.sh én gang fra Proxmox for å slå dette på/);
  assert.match(readFileSync('apps/ios/FinansHub/Sources/UpdatePage.swift', 'utf8'), /setup\["text"\]/);
  assert.match(readFileSync('deploy/unraid/homelab-os.xml', 'utf8'), /<Config Name="INSTALL_MODE" Target="INSTALL_MODE" Default="unraid"/);
  const tpl = readFileSync('deploy/unraid/skjoldlab-oppdaterer.xml', 'utf8');
  for (const s of ['ghcr.io/sebastiankristo/skjold/lab-oppdaterer:latest', 'Target="/var/run/docker.sock"', 'Target="/data"', '>image<', 'Target="TARGET_CONTAINER" Default="skjoldlab"', 'Target="IMAGE" Default="ghcr.io/sebastiankristo/skjold/lab:latest"']) assert.ok(tpl.includes(s), s);
  assert.doesNotMatch(tpl, /<Config [^>]*Type="Port"/, 'oppdatereren har ingen porter');
  // Imagene bygges i samle-repoet skjold (lab/ ligger der), av .github/workflows/lab-docker.yml.
  const wf = readFileSync('../.github/workflows/lab-docker.yml', 'utf8');
  assert.match(wf, /images: ghcr\.io\/sebastiankristo\/skjold\/lab-oppdaterer/);
  assert.match(wf, /context: lab\/deploy\/updater/);
  assert.match(wf, /type=raw,value=\$\{\{ steps\.ver\.outputs\.version \}\}/);
  assert.match(wf, /SKJOLDLAB_IMAGE=ghcr/);
  assert.match(readFileSync('deploy/updater/Dockerfile', 'utf8'), /COPY updater\.sh updater-image\.sh/);
});

test.after(() => rmSync(DIR, { recursive: true, force: true }));

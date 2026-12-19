// Tester Skjold Oppdaterer mot en falsk Docker: oppdatering, tilbakerulling og avvisning.
//   npm test
import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Docker } from '../src/docker.js';
import { Oppdaterer, utenImageStandarder } from '../src/oppdater.js';
import { lagServer } from '../src/server.js';
import { falskDocker } from './falsk-docker.js';

const MUSIKK = 'ghcr.io/sebastiankristo/skjold/musikk:latest';
const DRIVE = 'ghcr.io/sebastiankristo/skjold/drive:latest';
const NOKKEL = 'hemmelig-test-nokkel';
const UNRAID = { 'net.unraid.docker.managed': 'dockerman', 'net.unraid.docker.icon': 'https://eksempel.no/ikon.png', 'net.unraid.docker.webui': 'http://[IP]:[PORT:4747]/' };

let fd, oppd, server, base, ids;

async function kall(metode, sti, { nokkel } = {}) {
  const r = await fetch(base + sti, { method: metode, headers: nokkel ? { authorization: `Bearer ${nokkel}` } : {} });
  const t = await r.text();
  let json = null;
  try { json = JSON.parse(t); } catch { /* tekst */ }
  return { status: r.status, json, tekst: t };
}

/** Starter oppdateringen over HTTP og venter til jobben er ferdig. */
async function oppdaterOgVent(sti, opts) {
  const r = await kall('POST', sti, opts);
  if (r.status === 202) await oppd.sisteJobb;
  return r;
}

before(async () => {
  fd = await falskDocker();
});
after(async () => {
  server?.close();
  await fd.lukk();
});

beforeEach(async () => {
  server?.close();
  fd.containere.clear();
  fd.images.clear();
  fd.tagger.clear();
  fd.register.clear();
  fd.krasjVedStart.clear();
  fd.helseVedStart = null;
  fd.kall.length = 0;

  fd.leggTilImage(MUSIKK, { env: ['PATH=/usr/bin', 'NODE_VERSION=22.1.0', 'KLANG_PORT=4747'], labels: { 'org.opencontainers.image.revision': 'gammel1234567' } });
  fd.leggTilImage(DRIVE);
  fd.leggTilImage('postgres:16');
  fd.leggTilImage('ghcr.io/sebastiankristo/skjold/oppdaterer:latest');
  ids = {
    // Testen kjører fra 127.0.0.1, så Musikk er «den som spør».
    musikk: fd.leggTilContainer('skjold-musikk', MUSIKK, { env: ['KLANG_PASSWORD=x', 'TZ=Europe/Oslo'], labels: UNRAID, nett: { skjold: '127.0.0.1', ekstra: '172.19.0.4' } }),
    drive: fd.leggTilContainer('skjold-drive', DRIVE, { ip: '172.18.0.3' }),
    db: fd.leggTilContainer('skjold-notat-db', 'postgres:16', { ip: '172.18.0.4' }),
    selv: fd.leggTilContainer('skjold-oppdaterer', 'ghcr.io/sebastiankristo/skjold/oppdaterer:latest', { ip: '172.18.0.2' }),
  };
  fd.register.set(MUSIKK, { id: 'beef'.repeat(16), digest: 'sha256:' + 'ny'.repeat(32), env: ['PATH=/usr/bin', 'NODE_VERSION=22.9.0', 'KLANG_PORT=4747'], labels: { 'org.opencontainers.image.revision': 'ny12345678901' } });
  fd.register.set(DRIVE, { id: fd.tagger.get(DRIVE), digest: fd.images.get(fd.tagger.get(DRIVE)).RepoDigests[0].split('@')[1] });

  const docker = new Docker({ socketPath: fd.socketPath });
  oppd = new Oppdaterer({ docker, selvId: ids.selv, stabil: 0, intervall: 5, ventPaaStart: 2000 });
  // Husk den siste jobben, så testene kan vente på den.
  const start = oppd.start.bind(oppd);
  oppd.start = async (...a) => {
    const r = await start(...a);
    oppd.sisteJobb = r.ferdig;
    return r;
  };
  server = lagServer({ docker, oppdaterer: oppd, nokkel: NOKKEL });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});

describe('status', () => {
  it('viser versjonen som kjører og at en ny finnes', async () => {
    const r = await kall('GET', '/status/meg');
    assert.equal(r.status, 200);
    assert.equal(r.json.container, 'skjold-musikk');
    assert.equal(r.json.image, MUSIKK);
    assert.equal(r.json.naa.revisjon, 'gammel1234567');
    assert.match(r.json.naa.digest, /^sha256:/);
    assert.equal(r.json.nyeste.digest, 'sha256:' + 'ny'.repeat(32));
    assert.equal(r.json.oppdateringTilgjengelig, true);
    assert.ok(r.json.sistSjekket);
  });

  it('sier at Drive er oppdatert (med nøkkel)', async () => {
    const r = await kall('GET', '/status/skjold-drive', { nokkel: NOKKEL });
    assert.equal(r.status, 200);
    assert.equal(r.json.oppdateringTilgjengelig, false);
  });

  it('spør registeret på nytt bare med ?sjekk=1', async () => {
    await kall('GET', '/status/meg');
    await kall('GET', '/status/meg');
    assert.equal(fd.kall.filter((k) => k.startsWith('GET /distribution')).length, 1);
    await kall('GET', '/status/meg?sjekk=1');
    assert.equal(fd.kall.filter((k) => k.startsWith('GET /distribution')).length, 2);
  });

  it('svarer på /helse uten innlogging', async () => {
    assert.deepEqual((await kall('GET', '/helse')).json, { ok: true });
  });
});

describe('oppdatering', () => {
  it('henter, lager en ny container med samme oppsett, bytter og rydder', async () => {
    const r = await oppdaterOgVent('/oppdater/meg');
    assert.equal(r.status, 202);
    assert.equal(oppd.jobber.get('skjold-musikk').tilstand, 'ferdig', oppd.logg('skjold-musikk'));

    const ny = fd.medNavn('skjold-musikk');
    assert.ok(ny);
    assert.notEqual(ny.Id, ids.musikk);
    assert.equal(ny.Image, 'beef'.repeat(16));
    assert.equal(ny.State.Running, true);
    // Den gamle og den midlertidige er borte.
    assert.equal(fd.finn(ids.musikk), null);
    assert.equal(fd.medNavn('skjold-musikk-forrige'), null);
    assert.equal(fd.medNavn('skjold-musikk-ny'), null);

    const sendt = ny.Opprettet;
    // Det brukeren satte er med, det gamle imaget satte er ikke (så det nye imaget får sine egne verdier).
    assert.ok(sendt.Env.includes('KLANG_PASSWORD=x'));
    assert.ok(sendt.Env.includes('TZ=Europe/Oslo'));
    assert.ok(!sendt.Env.includes('NODE_VERSION=22.1.0'));
    assert.ok(ny.Config.Env.includes('NODE_VERSION=22.9.0'));
    // Unraid-etikettene er med; revisjonen kommer fra det nye imaget.
    for (const [k, v] of Object.entries(UNRAID)) assert.equal(sendt.Labels[k], v);
    assert.equal(ny.Config.Labels['org.opencontainers.image.revision'], 'ny12345678901');
    assert.equal(sendt.Hostname, undefined);
    assert.equal(sendt.Cmd, undefined);
    assert.deepEqual(sendt.HostConfig.Binds, ['/mnt/user/appdata/x:/data']);
    assert.deepEqual(sendt.HostConfig.RestartPolicy, { Name: 'unless-stopped' });
    // Begge nettverkene, uten den gamle korte id-en som alias.
    assert.deepEqual(Object.keys(ny.NetworkSettings.Networks).sort(), ['ekstra', 'skjold']);
    assert.deepEqual(sendt.NetworkingConfig.EndpointsConfig.skjold.Aliases, ['skjold-musikk']);

    // Rekkefølgen: hent, lag, stopp gammel, gi nytt navn, start, fjern.
    const rekke = fd.kall.filter((k) => /images\/create|containers\/create|\/stop|\/rename|\/start|DELETE \/containers/.test(k));
    assert.match(rekke[0], /POST \/images\/create\?fromImage=ghcr.io%2Fsebastiankristo%2Fskjold%2Fmusikk&tag=latest/);
    assert.match(rekke[1], /POST \/containers\/create\?name=skjold-musikk-ny/);
    assert.match(rekke[2], /\/stop/);
    assert.match(rekke[3], /rename\?name=skjold-musikk-forrige/);
    assert.match(rekke[4], /rename\?name=skjold-musikk$/);
    assert.match(rekke[5], /\/start/);
    assert.match(rekke[6], /DELETE \/containers/);

    const logg = await kall('GET', '/logg/skjold-musikk', { nokkel: NOKKEL });
    assert.match(logg.tekst, /Ferdig/);
    const st = await kall('GET', '/status/skjold-musikk', { nokkel: NOKKEL });
    assert.equal(st.json.oppdateringTilgjengelig, false);
    assert.equal(st.json.jobb.tilstand, 'ferdig');
  });

  it('gjør ingenting når den allerede har nyeste versjon', async () => {
    await oppdaterOgVent('/oppdater/skjold-drive', { nokkel: NOKKEL });
    assert.equal(oppd.jobber.get('skjold-drive').melding, 'Har allerede nyeste versjon');
    assert.equal(fd.finn(ids.drive).State.Running, true);
    assert.ok(!fd.kall.some((k) => k.includes('/containers/create')));
  });

  it('venter på helsesjekken og ruller tilbake når den nye er usunn', async () => {
    fd.helseVedStart = 'unhealthy';
    await oppdaterOgVent('/oppdater/meg');
    const j = oppd.jobber.get('skjold-musikk');
    assert.equal(j.tilstand, 'rullet-tilbake');
    assert.match(j.feil, /ikke frisk/);
    const gammel = fd.finn(ids.musikk);
    assert.equal(gammel.Name, '/skjold-musikk');
    assert.equal(gammel.State.Running, true);
    assert.equal(fd.containere.size, 4);
  });

  it('ruller tilbake når den nye containeren stopper med en gang', async () => {
    fd.krasjVedStart.add('alle');
    await oppdaterOgVent('/oppdater/meg');
    assert.equal(oppd.jobber.get('skjold-musikk').tilstand, 'rullet-tilbake');
    const gammel = fd.finn(ids.musikk);
    assert.equal(gammel.Name, '/skjold-musikk');
    assert.equal(gammel.State.Running, true);
    assert.equal(fd.medNavn('skjold-musikk-ny'), null);
    assert.equal(fd.medNavn('skjold-musikk-forrige'), null);
    assert.match(oppd.logg('skjold-musikk'), /Ruller tilbake/);
  });

  it('melder feil (og rører ingenting) når imaget ikke kan hentes', async () => {
    fd.register.delete(MUSIKK);
    await oppdaterOgVent('/oppdater/meg');
    const j = oppd.jobber.get('skjold-musikk');
    assert.equal(j.tilstand, 'feilet');
    assert.match(j.feil, /manifest unknown/);
    assert.equal(fd.finn(ids.musikk).State.Running, true);
  });

  it('kjører bare én oppdatering om gangen', async () => {
    const a = kall('POST', '/oppdater/meg');
    const b = kall('POST', '/oppdater/skjold-drive', { nokkel: NOKKEL });
    const s = [(await a).status, (await b).status].sort();
    await oppd.sisteJobb;
    assert.deepEqual(s, [202, 409]);
  });
});

describe('avvisning', () => {
  it('en container får ikke oppdatere en annen uten nøkkel', async () => {
    const r = await kall('POST', '/oppdater/skjold-drive');
    assert.equal(r.status, 403);
    assert.equal((await kall('GET', '/status/skjold-drive')).status, 403);
    assert.ok(!fd.kall.some((k) => k.includes('/images/create')));
  });

  it('avviser feil nøkkel', async () => {
    assert.equal((await kall('POST', '/oppdater/skjold-drive', { nokkel: 'feil' })).status, 401);
  });

  it('avviser images utenfor ghcr.io/sebastiankristo/skjold/, også med nøkkel', async () => {
    const r = await kall('POST', '/oppdater/skjold-notat-db', { nokkel: NOKKEL });
    assert.equal(r.status, 403);
    assert.match(r.json.feil, /Bare Skjold-containere/);
  });

  it('oppdaterer aldri seg selv', async () => {
    const r = await kall('POST', '/oppdater/skjold-oppdaterer', { nokkel: NOKKEL });
    assert.equal(r.status, 403);
    assert.match(r.json.feil, /seg selv/);
  });

  it('avviser en ukjent avsender uten nøkkel', async () => {
    fd.finn(ids.musikk).NetworkSettings.Networks.skjold.IPAddress = '172.18.0.50';
    const r = await kall('POST', '/oppdater/meg');
    assert.equal(r.status, 403);
    assert.equal((await kall('POST', '/oppdater/skjold-musikk')).status, 403);
  });

  it('avviser en container låst til en digest', async () => {
    const c = fd.finn(ids.musikk);
    c.Config.Image = 'ghcr.io/sebastiankristo/skjold/musikk@sha256:' + 'a'.repeat(64);
    assert.equal((await kall('POST', '/oppdater/meg')).status, 409);
  });

  it('avviser ukjente stier og rare navn', async () => {
    assert.equal((await kall('GET', '/status/../../containers')).status, 404);
    assert.equal((await kall('DELETE', '/status/meg')).status, 405);
  });
});

describe('utenImageStandarder', () => {
  it('beholder det brukeren satte og fjerner det imaget satte', () => {
    const c = utenImageStandarder(
      { Env: ['A=1', 'B=2'], Labels: { x: '1', y: '2' }, Cmd: ['a'], User: 'node', ExposedPorts: { '1/tcp': {}, '2/tcp': {} } },
      { Env: ['A=1'], Labels: { x: '1' }, Cmd: ['a'], User: 'root', ExposedPorts: { '1/tcp': {} } },
    );
    assert.deepEqual(c, { Env: ['B=2'], Labels: { y: '2' }, User: 'node', ExposedPorts: { '2/tcp': {} } });
  });
});

it('image-referanser med «..» avvises (ingen annen sti i Docker-API-et)', async () => {
  const { delRef } = await import('../src/docker.js');
  for (const ref of ['ghcr.io/sebastiankristo/skjold/../../containers/x', 'ghcr.io/sebastiankristo/skjold/./musikk', '../x']) {
    assert.throws(() => delRef(ref), /Ugyldig image/);
  }
  assert.equal(delRef('ghcr.io/sebastiankristo/skjold/musikk:latest').tag, 'latest');
});

it('tillater eldre Skriv kun med riktig navn og pakke', async () => {
  const ref = 'ghcr.io/sebastiankristo/kobling-server:latest';
  fd.leggTilImage(ref);
  const id = fd.leggTilContainer('skjold-skriv', ref);
  await oppd.godkjenn(id);
  await assert.rejects(oppd.godkjenn(fd.leggTilContainer('annen', ref)), { status: 403 });
});

it('beholder andre containere ved navnekollisjon', async () => {
  const id = fd.leggTilContainer('skjold-musikk-forrige', 'postgres:16');
  await (await oppd.start(ids.musikk)).ferdig;
  assert.equal(fd.medNavn('skjold-musikk-forrige').Id, id);
  assert.equal(fd.medNavn('skjold-musikk').Id, ids.musikk);
  assert.equal(oppd.jobber.get('skjold-musikk').tilstand, 'feilet');
});

import { labServer } from '../src/lab.js';
it('Lab kan bare bytte kjørende tjenester med riktig navn og pakke', async () => {
  const lab = labServer(oppd);
  await new Promise(ok => lab.listen(0, '127.0.0.1', ok));
  const post = app => fetch('http://127.0.0.1:' + lab.address().port + '/' + app, { method: 'POST' });
  try {
    fd.leggTilContainer('skjold-media', DRIVE);
    for (const app of ['notat-db', 'oppdaterer', 'lab', 'docker-proxy']) assert.equal((await post(app)).status, 404);
    assert.equal((await post('media')).status, 409);
    assert.equal((await post('musikk')).status, 202);
    await oppd.sisteJobb;
    assert.equal(oppd.jobber.get('skjold-musikk').tilstand, 'ferdig');
  } finally { lab.close(); }
});

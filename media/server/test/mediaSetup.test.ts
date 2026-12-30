import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fastify from 'fastify';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const dir = (process.env.SKJOLD_DATA_DIR = mkdtempSync(path.join(tmpdir(), 'media-oppsett-')));
const { mediaSetup } = await import('../src/routes/mediaSetup.js');
const { run } = await import('../src/db.js');
after(() => rmSync(dir, { recursive: true, force: true }));

test('Bare administrator kan fortsette og fullføre oppsettet på tvers av økter', async () => {
  for (const studio of [false, true]) {
    run("DELETE FROM settings WHERE key='mediaSetupStep'");
    process.env.STUDIO_PRIVATE = studio ? '1' : '0';
    const app = fastify();
    let isAdmin = false;
    app.addHook('onRequest', async (req) => {
      req.user = { isAdmin, id: '1', token: '' } as typeof req.user;
    });
    await app.register(mediaSetup);
    const url = '/api/admin/setup';
    const read = () => app.inject({ method: 'GET', url });
    const write = (step: string) => app.inject({ method: 'PUT', url, payload: { step } });
    assert.equal((await read()).statusCode, 403);
    assert.equal((await write('ferdig')).statusCode, 403);
    isAdmin = true;
    assert.deepEqual((await read()).json(), { studio, step: studio ? 'sjekk' : 'server' });
    assert.equal((await write('ukjent')).statusCode, 400);
    await write('metadata');
    assert.equal((await read()).json().step, 'metadata');
    await write('fullfort');
    await write('tilgang');
    assert.equal((await read()).json().step, 'fullfort');
    await app.close();
  }
});

test('OS bruker bibliotekene i Jellyfin og skiller oppstart fra tom samling', async (t) => {
  const { createServer } = await import('node:http');
  const jf = createServer((req, res) => {
    res.setHeader('Content-Type', 'application/json');
    res.end(
      JSON.stringify(
        req.url?.includes('/Library/VirtualFolders')
          ? [{ ItemId: '1'.repeat(32), CollectionType: 'movies', Name: 'Filmer', Locations: ['/filmer'] }]
          : [],
      ),
    );
  });
  await new Promise<void>((resolve) => jf.listen(0, '127.0.0.1', resolve));
  t.after(() => {
    jf.close();
  });
  const address = jf.address();
  assert.ok(address && typeof address !== 'string');
  process.env.STUDIO_PRIVATE = '1';
  run("DELETE FROM settings WHERE key='mediaSetupStep'");
  const { updateSettings } = await import('../src/settings.js');
  updateSettings({ engineMode: 'jellyfin', jellyfinManaged: false });
  const { engineState } = await import('../src/engine/state.js');
  const { setTarget } = await import('../src/engine/jellyfin/client.js');
  setTarget({ url: 'http://127.0.0.1:' + address.port, apiKey: 'test' });
  const { installInterceptor } = await import('../src/engine/router.js');
  const { registerBrowse } = await import('../src/engine/jellyfin/browse.js');
  const app = fastify();
  t.after(() => app.close());
  app.addHook('onRequest', async (req) => {
    req.user = { isAdmin: true, id: '1', token: '' } as typeof req.user;
  });
  installInterceptor(app);
  registerBrowse();
  await app.register(mediaSetup);
  app.get('/api/libraries', async () => []);
  engineState.ready = false;
  assert.equal((await app.inject('/api/admin/setup')).json().step, 'sjekk');
  assert.equal((await app.inject('/api/libraries')).statusCode, 503);
  engineState.ready = true;
  assert.equal((await app.inject('/api/libraries')).json()[0].name, 'Filmer');
});

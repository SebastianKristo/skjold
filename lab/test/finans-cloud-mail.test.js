import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'finans-cloud-mail-'));
process.env.SESSION_SECRET = 'test-secret-test-secret-test-secret-cloudmail';
process.env.SKJOLD_CLOUD_URL = 'https://cloud.example.org';
process.env.NODE_ENV = 'test';
delete process.env.MOCK_DATA;
const { kv, OWNER } = await import('../server/db.js');
const { sealSecret } = await import('../server/settings.js');
const { lagreSkjoldKonto, fjernSkjoldKonto } = await import('../server/cloud/konto.js');
const { _setCloudFetch } = await import('../server/cloud/kobling.js');
const { pullMail, cloudMailStatus, cloudMailSetup } = await import('../server/finans/cloud-mail.js');
const { me } = await import('../server/finans/db.js');
const sub = 'account_1';
const order = {
  kind: 'order',
  eml: Buffer.from(
    'From: Test <test@example.org>\r\nSubject: Ordre 44\r\nMessage-ID: <44@example.org>\r\n\r\nOrdrebekreftelse 44. Du har bestilt en lampe. Totalt 299 kr.',
  ).toString('base64'),
};
const page = { sub, enabled: true, next: 'next-44', messages: [order] };
const link = (u) => lagreSkjoldKonto(u, { sub: u === 'alice' ? sub : 'account_2' });
kv.set(OWNER, 'skjold_cloud', { servere: { lab: { serverId: 'lab1', hemmelighet: sealSecret('secret') } } });

test('bare tilknyttet konto, korrekt bruker, markør, dublett og ingen persondata i status', async () => {
  let calls = 0,
    saved = 0;
  _setCloudFetch(async (url, opts) => {
    assert.equal(url, 'https://cloud.example.org/api/cloud/servers/lab1/mail/finance/pull');
    assert.equal(opts.headers.authorization, 'Basic ' + Buffer.from('lab1:secret').toString('base64'));
    const body = JSON.parse(opts.body);
    assert.equal(body.sub, sub);
    assert.equal(body.cursor, calls++ ? page.next : null);
    return Response.json(page);
  });
  const ingest = async (item) => {
    assert.equal(me(), 'alice');
    assert.equal(item.meta.kind, 'order');
    assert.match(item.buffer.toString(), /lampe/);
    return 'r' + ++saved;
  };
  assert.equal((await pullMail('alice', ingest)).state, 'unlinked');
  link('alice');
  await Promise.all([pullMail('alice', ingest), pullMail('alice', ingest)]);
  assert.equal(calls, 1);
  assert.equal((await pullMail('alice', ingest)).state, 'ready');
  assert.equal(saved, 1);
  assert.doesNotMatch(JSON.stringify(cloudMailStatus('alice')), /next-44|account_1|secret|lampe|example.org/);
});

test('feil konto, manglende samtykke, ugyldig type og frakobling stopper import', async () => {
  link('bob');
  let writes = 0;
  const ingest = async () => ++writes;
  for (const [response, state] of [
    [page, 'error'],
    [{ sub: 'account_2', enabled: false }, 'disabled'],
    [{ ...page, sub: 'account_2', messages: [{ ...order, kind: 'newsletter' }] }, 'error'],
  ]) {
    _setCloudFetch(async () => Response.json(response));
    assert.equal((await pullMail('bob', ingest)).state, state);
  }
  _setCloudFetch(async () => {
    fjernSkjoldKonto('bob');
    return Response.json({ ...page, sub: 'account_2' });
  });
  assert.equal((await pullMail('bob', ingest)).state, 'unlinked');
  assert.equal(writes, 0);
});

test('ny prøving etter avbrutt side, separat historikk per konto og avslag fra Cloud', async () => {
  link('bob');
  let count = 0;
  _setCloudFetch(async (_, opts) => {
    assert.equal(JSON.parse(opts.body).cursor, null);
    return Response.json({ ...page, sub: 'account_2' });
  });
  const ingest = async () => {
    if (!count++) throw Error('hemmelig');
    return 'id2';
  };
  assert.equal((await pullMail('bob', ingest)).state, 'error');
  assert.equal((await pullMail('bob', ingest)).imported, 1);
  _setCloudFetch(async () => new Response(null, { status: 403 }));
  assert.equal((await pullMail('bob', ingest)).state, 'disabled');
  _setCloudFetch(async () => new Response(null, { status: 404 }));
  assert.equal((await pullMail('bob', ingest)).state, 'unsupported');
});

test('samtidig henting via Bridge og Cloud gir bare ett bilag per bruker', async () => {
  const { importMessage } = await import('../server/finans/mail.js');
  const { runAsUser } = await import('../server/settings.js');
  const source = Buffer.from(order.eml, 'base64');
  let count = 0;
  const ingest = async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
    return 'parallel-' + ++count;
  };
  const run = (user, folder) => runAsUser(user, () => importMessage(source, { folder, ingest }));
  await Promise.all([run('a1', 'Bridge'), run('a1', 'Skjold Cloud'), run('a2', 'Bridge')]);
  assert.equal(count, 2);
});

test('sandkassen sender ingen forespørsel til Cloud', async () => {
  lagreSkjoldKonto('sandbox', { sub: 'sandbox_1' });
  let calls = 0;
  _setCloudFetch(async () => {
    calls++;
    return Response.json(page);
  });
  const before = process.env.OPS51_SANDBOX;
  process.env.OPS51_SANDBOX = '1';
  try {
    await pullMail('sandbox', async () => 'unused');
    assert.equal(calls, 0);
  } finally {
    if (before === undefined) delete process.env.OPS51_SANDBOX;
    else process.env.OPS51_SANDBOX = before;
  }
});

test('Hent nå og mobilstatus følger økten, aldri konto i forespørselen', async () => {
  const { Hono } = await import('hono');
  const { createSession } = await import('../server/auth/session.js');
  const { q } = await import('../server/db.js');
  const { default: api } = await import('../server/finans/routes.js');
  const app = new Hono();
  app.get('/session/:user', (c) => {
    createSession(c, c.req.param('user'));
    return c.text('ok');
  });
  async function session(user) {
    q('INSERT INTO users(id,username,created) VALUES(?,?,?)').run(user, user, Date.now());
    const res = await app.request('/session/' + user);
    return { cookie: res.headers.get('set-cookie').split(';')[0] };
  }
  const a = await session('webA'),
    b = await session('webB');
  lagreSkjoldKonto('webA', { sub: 'web_001' });
  const path = '/mail/cloud/run';
  assert.equal((await api.request(path, { method: 'POST' })).status, 401);
  const seen = [];
  _setCloudFetch(async (_, opts) => {
    seen.push(JSON.parse(opts.body).sub);
    return Response.json({ ...page, sub: 'web_001', messages: [] });
  });
  const r = await api.request(path, { method: 'POST', headers: a, body: JSON.stringify({ sub: 'account_2' }) });
  assert.equal((await r.json()).state, 'ready');
  assert.deepEqual(seen, ['web_001']);
  const boot = async (headers) => (await (await api.request('/bootstrap', { headers })).json()).cloudMail;
  assert.equal((await boot(a)).state, 'ready');
  assert.equal((await boot(b)).state, 'unlinked');
  assert.equal((await (await api.request('/mail/config', { headers: a })).json()).cloud.state, 'ready');
});

test('bare Lab-eieren får lenke til oppsett på egen Cloud', () => {
  const base = process.env.SKJOLD_CLOUD_URL;
  try {
    assert.equal(cloudMailSetup(OWNER), 'https://cloud.example.org/konto/?side=oppsett');
    assert.equal(cloudMailSetup('webB'), null);
    for (const invalid of ['', 'http://cloud.example.org', 'https://user:pass@example.org']) {
      process.env.SKJOLD_CLOUD_URL = invalid;
      assert.equal(cloudMailSetup(OWNER), null);
    }
  } finally {
    process.env.SKJOLD_CLOUD_URL = base;
  }
});

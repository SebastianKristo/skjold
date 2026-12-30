import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import Fastify from 'fastify';
const dir = mkdtempSync(join(tmpdir(), 'media-plus-'));
process.env.SKJOLD_DATA_DIR = dir;
process.env.SKJOLD_ENGINE = 'builtin';
process.env.SKJOLD_BOOK_ROOT = dir;
const { db, get, run } = await import('../src/db.js');
const { createUser } = await import('../src/auth.js');
const { installPlus } = await import('../src/services/plus.js');
const { audit } = await import('../src/services/catalogTools.js');
const { parseEpisode } = await import('../src/library/parser.js');
const { createCollection, shareShelf, getCollection, deleteCollection, listCollections } = await import(
  '../src/collections.js'
);
const a = { id: createUser('admin', 'pass', true), isAdmin: true },
  b = { id: createUser('reader', 'pass', false), isAdmin: false };
const app = Fastify();
app.addHook('onRequest', async (r) => {
  r.user = { ...(r.headers.role === 'admin' ? a : b), isKid: r.headers.role === 'kid' } as any;
});
installPlus(app);
after(async () => {
  await app.close();
  db.close();
  rmSync(dir, { recursive: true, force: true });
});
const call = (
  path: string,
  method: 'GET' | 'POST' | 'PUT' | 'DELETE' = 'GET',
  payload?: any,
  role = 'reader',
  headers = {}
) => app.inject({ url: '/api/media-plus/' + path, method, payload, headers: { role, ...headers } });
db.exec(
  "INSERT INTO libraries VALUES('l','demo','movies','[]',null,'today');INSERT INTO items(id,library_id,type,title,added_at,updated_at) VALUES('film','l','movie','Film','now','now');INSERT INTO media_sources(id,item_id,path) VALUES('src','film','/nonexistent/skjold-test.mp4')"
);
test('Privat, delt, skrivebeskyttet og trukket tilbake', async () => {
  const c = await createCollection(a, { name: 'Mine', itemIds: ['film'] });
  await assert.rejects(getCollection(b, c.id));
  shareShelf(a.id, c.id, true);
  const shared = await getCollection(b, c.id);
  assert.equal(shared.canEdit, false);
  assert.equal(shared.items.length, 1);
  await listCollections(b);
  await assert.rejects(deleteCollection(b, c.id));
  shareShelf(a.id, c.id, false);
  await assert.rejects(getCollection(b, c.id));
});
test('Rapport, svar og tilgang', async () => {
  assert.equal((await call('admin')).statusCode, 403);
  assert.equal((await call('desk', 'GET', undefined, 'kid')).statusCode, 403);
  const res = await call('issues', 'POST', { item: 'film', message: 'Uten lyd', category: 'Lyd' });
  assert.equal(res.statusCode, 200, res.body);
  const id = (await call('desk')).json().reports[0].id;
  const reply = { answer: 'Rettet', status: 'Løst' };
  assert.equal((await call('issues/' + id, 'PUT', reply)).statusCode, 403);
  assert.equal((await call('issues/' + id, 'PUT', reply, 'admin')).statusCode, 200);
  assert.equal((await call('desk')).json().reports[0].answer, 'Rettet');
});
test('Statusnøkkel slutter å fungere ved tilbakekalling', async () => {
  const { token } = (await call('keys', 'POST', { label: 'test' }, 'admin')).json();
  const status = () => call('health', 'GET', undefined, 'reader', { authorization: 'Bearer ' + token });
  assert.equal((await status()).statusCode, 200);
  await call('keys/' + get('SELECT id FROM plus_keys')!.id, 'DELETE', undefined, 'admin');
  assert.equal((await status()).statusCode, 403);
});
test('Invitasjon kan bare gi én vanlig konto', async () => {
  const code = 'a'.repeat(64);
  run(
    'INSERT INTO plus_invites VALUES(?,?,?,?)',
    createHash('sha256').update(code).digest('hex'),
    'i',
    a.id,
    Date.now() + 30000
  );
  const claim = (username: string) => call('claim', 'POST', { code, username, password: 'very-long-test' });
  const res = await claim('guest');
  assert.equal(res.statusCode, 200, res.body);
  assert.equal((await claim('guest2')).statusCode, 400);
  assert.ok(get("SELECT id FROM users WHERE username='guest' AND is_admin=0 AND in_household=0"));
});
test('Historikk bindes til aktiv profil og kontroll finner manglende fil', async () => {
  const data = (await call('backup')).json();
  data.records = [{ id: 'film', played: 1, position: 12, plays: 1, last: null, favorite: 1, user_id: a.id }];
  const res = await call('restore', 'POST', data);
  assert.equal(res.statusCode, 200, res.body);
  assert.equal(get("SELECT user_id FROM user_data WHERE item_id='film'")?.user_id, b.id);
  assert.equal((await audit(a.id, false)).issues[0]?.issue, 'Kan ikke lese filen');
});
test('Anime med revisjon, japansk nummer og årstall', () => {
  assert.equal(parseEpisode('/show/[Group] Show - 012v2 [1080p].mkv', '/show')?.episode, 12);
  assert.equal(parseEpisode('/show/Show 第3話.mkv', '/show')?.episode, 3);
  assert.equal(parseEpisode('/show/Show - 2020.mkv', '/show'), null);
});
test('Bokleser håndterer HTML, byteområder og ulike profiler', async () => {
  writeFileSync(join(dir, 'test.mp3'), 'abcdef');
  symlinkSync(join(dir, 'test.mp3'), join(dir, 'link.mp3'));
  execFileSync(
    'python3',
    [
      '-c',
      `import zipfile
with zipfile.ZipFile('test.epub','w') as z:
 z.writestr('META-INF/container.xml','<r><rootfile full-path="a"/></r>')
 z.writestr('a','<r><item id="x" href="b"/><itemref idref="x"/></r>')
 z.writestr('b','<p>Hei</p><script>bad()</script>')
`,
    ],
    { cwd: dir }
  );
  const scan = await call('books/scan', 'POST', {}, 'admin');
  assert.equal(scan.json().count, 2, scan.body);
  const rows = (await call('books')).json(),
    audio = 'books/' + rows.find((r: any) => r.ext === 'mp3').id;
  const epub = 'books/' + rows.find((r: any) => r.ext === 'epub').id;
  assert.equal((await call(epub + '?page=0')).json().text, 'Hei');
  assert.equal((await call(audio, 'GET', undefined, 'reader', { range: 'bytes=1-2' })).body, 'bc');
  await call(audio, 'PUT', { position: 32 });
  assert.equal((await call('books')).json()[0].position, 32);
  assert.equal((await call('books', 'GET', undefined, 'admin')).json()[0].position, 0);
});

test('Invitasjon gjennom lokal SMTP kan trekkes tilbake før bruk', async () => {
  const { falskSmtp } = await import('./smtp-falsk.js');
  const { saveOptions } = await import('../src/services/options.js');
  const { updateSettings } = await import('../src/settings.js');
  const smtp = await falskSmtp();
  try {
    process.env.SKJOLD_EPOST_SMTP_URL = smtp.url;
    updateSettings({ remoteUrl: 'https://media.example.test' });
    saveOptions({ email: true });
    const sent = await call('invites', 'POST', { email: 'mottaker@example.test' }, 'admin');
    assert.equal(sent.statusCode, 200, sent.body);
    const code = smtp.brev[0]?.tekst.match(/#invitasjon=([0-9a-f]{64})/)?.[1];
    assert.ok(code);
    const id = get('SELECT id FROM plus_invites')!.id;
    assert.equal((await call('invites/' + id, 'DELETE', undefined, 'admin')).statusCode, 200);
    assert.equal((await call('claim', 'POST', { code, password: 'very-long-pass', username: 'tester' })).statusCode, 400);
  } finally {
    await smtp.lukk();
  }
});
test('KI-forslag tillater bare kjente treff og fjerner duplikater', async () => {
  const { saveOptions } = await import('../src/services/options.js');
  const { createServer } = await import('node:http');
  let content = '[0,0]';
  const server = createServer((req, res) => {
    req.resume();
    res.end(JSON.stringify({ choices: [{ message: { content } }] }));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    process.env.SKJOLD_MEDIA_AI_URL = 'http://127.0.0.1:' + (server.address() as any).port + '/v1';
    saveOptions({ ai: true, model: 'demo', suggestions: true, perDay: 5 });
    const pick = () => call('suggest', 'POST', { mood: 'Rolig film' }, 'admin');
    const response = await pick();
    assert.equal(response.statusCode, 200, response.body);
    assert.deepEqual(response.json(), [{ id: 'film', title: 'Film' }]);
    content = '[999]';
    assert.equal((await pick()).statusCode, 400);
  } finally {
    server.close();
  }
});
test('Listeimport bruker bare lokale treff med riktig type', async () => {
  const original = globalThis.fetch;
  try {
    process.env.SKJOLD_MDBLIST_KEY = 'demo';
    run("UPDATE items SET tmdb_id=501 WHERE id='film'");
    globalThis.fetch = async () => Response.json({ movies: [{ id: 501 }, { id: 888 }], shows: [{ id: 501 }] });
    const res = await call('import', 'POST', { source: 'mdb', list: '123', name: 'Liste' });
    assert.equal(res.statusCode, 200, res.body);
    assert.equal((await getCollection(b, res.json().id)).items.length, 1);
  } finally {
    globalThis.fetch = original;
  }
});

import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';
import Fastify from 'fastify';
import { falskSmtp } from './smtp-falsk.js';

const dir = mkdtempSync(join(tmpdir(), 'skjold-media-services-'));
process.env.SKJOLD_DATA_DIR = dir;
process.env.SKJOLD_ENGINE = 'builtin';
const { db } = await import('../src/db.js');
const { createUser } = await import('../src/auth.js');
const { installServices } = await import('../src/services/routes.js');
const { options, saveOptions } = await import('../src/services/options.js');
const { checkDownload } = await import('../src/services/downloadPolicy.js');
const { generate } = await import('../src/services/ai.js');
const { ticket, openTicket } = await import('../src/services/streamTicket.js');
const id = createUser('administrator', 'test-epost', true);
const app = Fastify();
app.addHook('onRequest', async (req) => {
  req.user = { id, isAdmin: req.headers.role === 'admin' } as any;
});
installServices(app);
after(async () => {
  await app.close();
  db.close();
  rmSync(dir, { recursive: true, force: true });
});
test('bare admin endrer tjenester, og nye kontoer arver språk', async () => {
  const url = '/api/admin/media-services';
  assert.equal((await app.inject({ method: 'GET', url })).statusCode, 403);
  assert.equal(
    (
      await app.inject({
        method: 'PUT',
        url,
        headers: { role: 'admin' },
        payload: { audioLanguage: 'eng', fallback: 'swe,dan' },
      })
    ).statusCode,
    200
  );
  assert.throws(() => saveOptions({ accent: 'red; color:white' }));
  assert.throws(() => saveOptions({ daily: -1 }));
  const other = createUser('ny', 'passord', false);
  const prefs = JSON.parse(String(db.prepare('select preferences from users where id=?').get(other)?.preferences));
  assert.equal(prefs.audioLanguage, 'eng');
  assert.deepEqual(prefs.subtitleFallbacks, ['swe', 'dan']);
  const { createProfile } = await import('../src/profiles/index.js');
  createProfile({ user: { id, isAdmin: true } } as any, { name: 'Stue' });
  const profile = db.prepare('SELECT preferences FROM users WHERE display_name=?').get('Stue');
  assert.deepEqual(JSON.parse(String(profile?.preferences)).subtitleFallbacks, ['swe', 'dan']);
});
test('lokal SMTP, bekreftelse og ingen hemmeligheter i svar', async () => {
  const smtp = await falskSmtp();
  try {
    process.env.SKJOLD_EPOST_SMTP_URL = smtp.url;
    saveOptions({ email: true });
    const url = '/api/me/media-mail';
    const mail = await app.inject({ method: 'POST', url: url + '/code', payload: { email: 'eksempel@example.test' } });
    assert.equal(mail.statusCode, 200, mail.body);
    const code = smtp.brev[0]?.tekst.match(/\d{6}/)?.[0];
    assert.ok(code);
    const put = (value: string) => app.inject({ url, method: 'PUT', payload: { code: value, news: true, errors: true } });
    assert.equal((await put('000000')).statusCode, 400);
    assert.equal((await put(code)).statusCode, 200);
    assert.equal((await app.inject({ url })).json().errors, false);
    assert.equal((await put(code)).statusCode, 400);
    assert.doesNotMatch(
      (await app.inject({ url: '/api/admin/media-services', headers: { role: 'admin' } })).body,
      /hemmelig/
    );
  } finally {
    await smtp.lukk();
  }
});
test('modellvalg og kvote testes mot lokal testmodell', async () => {
  const server = createServer((req, res) => {
    let body = '';
    req.on('data', (data) => (body += data));
    req.on('end', () => res.end(JSON.stringify({ choices: [{ message: { content: JSON.parse(body).model } }] })));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    process.env.SKJOLD_MEDIA_AI_URL = 'http://127.0.0.1:' + (server.address() as any).port + '/v1';
    saveOptions({ ai: true, model: 'tekst', recapModel: 'kort', recaps: true, perDay: 1 });
    assert.equal(await generate(id, 'recaps', 'Hei'), 'kort');
    await assert.rejects(generate(id, 'recaps', 'Hei'), /kvoten/);
  } finally {
    server.close();
  }
});
test('nedlastingsgrensen følger bruker på tvers av motorer', () => {
  saveOptions({ daily: 1 });
  checkDownload(id, 'downloads');
  assert.throws(() => checkDownload(id, 'jf_downloads'), /Døgnkvoten/);
  assert.equal(options().daily, 1);
});
test('nodebillett virker bare for en bestemt fil og utløper', () => {
  process.env.SKJOLD_STREAM_ROOT = dir;
  process.env.SKJOLD_STREAM_KEY = '01'.repeat(32);
  const file = join(dir, 'film.mp4');
  writeFileSync(file, 'innhold');
  const t = ticket(file, 'video/mp4', 7);
  assert.equal(openTicket(t).size, 7);
  assert.throws(() => openTicket(t, Date.now() + 310000));
  assert.throws(() => ticket('package.json', 'video/mp4', 7));
});

test('begge motorer velger full tekst før tvungen og respekterer språk og av', async () => {
  const { chooseSubtitle } = await import('../src/subtitles/selection.js');
  const tracks = [
    { language: 'nor', forced: 1 },
    { language: 'swe', forced: 0 },
    { language: 'eng', forced: 0 },
  ];
  const prefs = { subtitleMode: 'auto' as const, subtitleLanguage: 'nor', subtitleFallbacks: ['eng', 'swe'] };
  assert.equal(
    chooseSubtitle(tracks, prefs, 'fra', () => 0),
    tracks[2]
  );
  assert.equal(
    chooseSubtitle(tracks, prefs, 'nor', () => 0),
    tracks[0]
  );
  assert.equal(
    chooseSubtitle(tracks, { ...prefs, subtitleMode: 'off' }, 'fra', () => 0),
    null
  );
  assert.equal(
    chooseSubtitle(tracks.slice(1), { ...prefs, subtitleMode: 'forcedOnly' }, 'fra', () => 0),
    null
  );
});

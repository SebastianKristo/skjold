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

test('subtitle translation keeps timing, checks line identities and carries context across batches', async () => {
  const { translateCues } = await import('../src/subtitles/automation.js');
  const cues = Array.from({ length: 36 }, (_, i) => ({ index: i + 1, start: i + 0.2, end: i + 0.9, text: 'Line ' + i }));
  let calls = 0;
  const translated = await translateCues(cues, 'nor', async (input, first) => {
    const { rows, context, target } = JSON.parse(input);
    assert.equal(first, calls++ === 0);
    assert.equal(target, 'nor');
    assert.deepEqual(context, first ? [] : ['Line 30', 'Line 31']);
    return JSON.stringify(
      Object.fromEntries(
        Object.keys(rows)
          .reverse()
          .map((k) => [k, 'Linje ' + k.slice(1)])
      )
    );
  });
  assert.equal(calls, 2);
  assert.deepEqual(
    translated,
    cues.map((row, i) => ({ ...row, text: 'Linje ' + i }))
  );
  for (const reply of ['{}', '{"c1":"Feil"}', '{"c0":"00:01 --> 00:05"}']) {
    await assert.rejects(translateCues(cues.slice(0, 1), 'nor', async () => reply));
  }
});

test('HLS uses signed remote segments, then falls back to local FFmpeg on failure', async (t) => {
  const { spawnSync, execFileSync } = await import('node:child_process');
  const ffmpeg = process.env.SKJOLD_TRANSCODE_FFMPEG || process.env.SKJOLD_FFMPEG || 'ffmpeg';
  if (spawnSync(ffmpeg, ['-version']).status !== 0) return t.skip('Requires FFmpeg');
  const { distributed, installDistributed, closeDistributed } = await import('../src/services/distributed.js');
  const { installEncoder } = await import('../src/services/encode.js');
  Object.assign(process.env, {
    SKJOLD_STREAM_ROOT: dir,
    SKJOLD_STREAM_NODES: 'https://node.invalid',
    SKJOLD_STREAM_KEY: '01'.repeat(32),
    SKJOLD_TRANSCODE_KEY: 'ab'.repeat(32),
  });
  saveOptions({ remoteTranscode: true });
  const file = join(dir, 'clip.mp4');
  execFileSync(ffmpeg, [
    '-v',
    'error',
    '-f',
    'lavfi',
    '-i',
    'color=blue:size=320x180:rate=25',
    '-f',
    'lavfi',
    '-i',
    'anullsrc',
    '-t',
    '9',
    '-c:v',
    'libx264',
    '-c:a',
    'aac',
    file,
  ]);
  const node = Fastify(),
    main = Fastify();
  installEncoder(node);
  installDistributed(main);
  const original = globalThis.fetch;
  t.after(async () => {
    globalThis.fetch = original;
    closeDistributed('demo');
    await main.close();
    await node.close();
  });
  assert.equal((await node.inject({ method: 'POST', url: '/transcode' })).statusCode, 403);
  let remote = 0,
    attempts = 0;
  globalThis.fetch = async (_, init) => {
    if (attempts++) throw Error('offline');
    const response = await node.inject({
      method: 'POST',
      url: '/transcode',
      headers: init!.headers as Record<string, string>,
      payload: String(init!.body),
    });
    if (response.statusCode === 200) remote++;
    return new Response(new Uint8Array(response.rawPayload), {
      status: response.statusCode,
      headers: { 'content-length': String(response.headers['content-length']) },
    });
  };
  const url = distributed('demo', file, 9, { height: 180, kbps: 300, audio: 0, audioKbps: 96 }, () => true);
  assert.ok(url);
  const playlist = (await main.inject(url)).body;
  assert.match(playlist, /#EXTINF:3.000,/);
  writeFileSync(join(dir, 'index.m3u8'), playlist);
  for (let i = 0; i < 2; i++) {
    const result = await main.inject(url.replace('index.m3u8', i + '.ts'));
    assert.equal(result.statusCode, 200);
    writeFileSync(join(dir, i + '.ts'), result.rawPayload);
    execFileSync(ffmpeg, ['-v', 'error', '-xerror', '-i', 'pipe:0', '-f', 'null', '-'], { input: result.rawPayload });
  }
  execFileSync(ffmpeg, ['-v', 'error', '-xerror', '-i', join(dir, 'index.m3u8'), '-f', 'null', '-']);
  assert.equal(remote, 1);
  assert.equal(attempts, 2);
  closeDistributed('demo');
  assert.equal((await main.inject(url)).statusCode, 404);
});

test('automatic translation saves a separate subtitle track and skips an existing target', async (t) => {
  const { automatic } = await import('../src/subtitles/automation.js');
  const { addSubtitleFile, loadCues, getSubtitle } = await import('../src/subtitles/manager.js');
  const { listTasks } = await import('../src/tasks.js');
  db.exec(`INSERT INTO libraries(id,name,type,paths,created_at) VALUES ('lib','Film','movies','[]','');
    INSERT INTO items(id,library_id,type,title,added_at,updated_at) VALUES ('film','lib','movie','Test','','');
    INSERT INTO media_sources(id,item_id,path,duration,container) VALUES ('src','film','/test.mkv',9,'mkv')`);
  const track = addSubtitleFile({
    itemId: 'film',
    mediaSourceId: 'src',
    source: 'uploaded',
    language: 'eng',
    fileName: 'en.srt',
    content: '1\n00:00:01,320 --> 00:00:03,250\nHello\n',
  });
  saveOptions({ ai: true, model: 'tekst', translate: true, subtitleJobs: true, autoTranslate: true, perDay: 10 });
  const server = createServer((req, res) => {
    req.resume();
    req.once('end', () => res.end(JSON.stringify({ choices: [{ message: { content: '{"c0":"Hei"}' } }] })));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => {
    server.close();
  });
  process.env.SKJOLD_MEDIA_AI_URL = 'http://127.0.0.1:' + (server.address() as any).port + '/v1';
  const source = { ...track, textBased: true, streamIndex: null };
  automatic(id, 'film', 'src', [source], 'nor');
  const task = () => listTasks().find((t) => t.type === 'subtitle-ai');
  for (let i = 0; i < 150 && ['running', 'queued'].includes(task()?.status ?? ''); i++)
    await new Promise((r) => setTimeout(r, 20));
  assert.equal(task()?.status, 'done', task()?.error ?? 'missing job');
  const row = db.prepare("SELECT id FROM subtitles WHERE item_id='film' AND language='nor'").get()!;
  const localized = getSubtitle(String(row.id))!;
  assert.deepEqual(await loadCues(localized), [{ index: 1, start: 1.32, end: 3.25, text: 'Hei' }]);
  assert.equal((await loadCues(track))[0]!.text, 'Hello');
  const before = listTasks().length;
  automatic(id, 'film', 'src', [source, { ...localized, textBased: true, streamIndex: null }], 'nor');
  assert.equal(listTasks().length, before);
});

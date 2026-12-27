import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawnSync } from 'node:child_process';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'skjold-tekst-'));
process.env.SKJOLD_DATA_DIR = root;
after(() => fs.rmSync(root, { force: true, recursive: true }));
const { patchPreferences } = await import('../src/preferences.js');
const { searchLanguages, searchOpenSubtitles } = await import('../src/subtitles/opensubtitles.js');
const { updateSettings } = await import('../src/settings.js');
const { verifyVideo, readError } = await import('../src/library/integrity.js');
test('språknavn, alias og reservespråk', () => {
  assert.deepEqual(searchLanguages('nb,no,nor,engelsk,sv,da'), ['nor', 'eng', 'swe', 'dan']);
  assert.throws(() => searchLanguages('??'));
  assert.deepEqual(patchPreferences({}, { subtitleFallbacks: ['eng', 'swe'] }).subtitleFallbacks, ['eng', 'swe']);
  assert.throws(() => patchPreferences({}, { subtitleFallbacks: ['eng', 'eng'] }));
});
test('søk prøver tittel hvis ID ikke ga treff og skjuler ikke en leverandørfeil', async (t) => {
  updateSettings({ openSubtitlesApiKey: 'test' });
  const urls: URL[] = [];
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    urls.push(new URL(url));
    return urls.length < 3
      ? Response.json({ data: urls.length === 1 ? [] : [{ attributes: { language: 'no', files: [{ file_id: 1 }] } }] })
      : new Response('', { status: 429 });
  });
  const results = await searchOpenSubtitles({ languages: ['nor'], tmdbId: 45, query: 'Testfilm' });
  assert.equal(urls[1]?.searchParams.get('query'), 'Testfilm');
  assert.equal(results[0]?.language, 'nor');
  await assert.rejects(searchOpenSubtitles({ languages: ['nor'], query: 'Testfilm' }), /429/);
});
test('avkortet video godtas ikke selv om FFmpeg returnerer suksess', async (t) => {
  assert.ok(readError('File ended prematurely'));
  if (['ffmpeg', 'ffprobe'].some((bin) => spawnSync(bin, ['-version']).status !== 0)) return t.skip('Trenger FFmpeg');
  const file = path.join(root, 'test.mkv');
  const r = spawnSync('ffmpeg', [
    '-v',
    'error',
    '-f',
    'lavfi',
    '-i',
    'testsrc2=size=160x90:rate=24',
    '-t',
    '12',
    '-c:v',
    'libx264',
    '-g',
    '24',
    file,
  ]);
  assert.equal(r.status, 0);
  await verifyVideo(file, 12);
  await assert.rejects(verifyVideo(file, 24), /forventet/);
  fs.truncateSync(file, Math.floor(fs.statSync(file).size / 2));
  await assert.rejects(verifyVideo(file, 12));
});

test('leser hvert lydavtrykk én gang per område i en sesong', async () => {
  const { detectEpisodes } = await import('../src/segments/detect.js');
  const episodes = Array.from({ length: 20 }, (_, i) => ({
    id: String(i),
    sourceId: String(i),
    path: '',
    duration: 1800,
    chapters: [],
  }));
  let reads = 0;
  await detectEpisodes(episodes, { intro: true, credits: true }, async () => {
    reads++;
    return { data: new Uint32Array(0), start: 0 };
  });
  assert.equal(reads, 40);
});

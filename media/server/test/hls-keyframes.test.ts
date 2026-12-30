import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import type { EncodePlan } from '../src/playback/profiles.js';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'skjold-hls-'));
process.env.SKJOLD_DATA_DIR = root;
after(() => fs.rmSync(root, { recursive: true, force: true }));
// This test waits for a full 120 s playlist without requesting later segments.
// A real player advances the buffer. Throttling itself is covered in admin.test.ts.
const { updateSettings } = await import('../src/settings.js');
updateSettings({ throttleBufferSec: 0 });
const { keyframePlan, planSegments } = await import('../src/playback/keyframes.js');
const { createSession, destroySession, ensureSegment, mediaPlaylist, sessionPlaylist, segmentStart } = await import('../src/playback/hls.js');

test('ujevne nøkkelbilder, forskjøvet start og kort slutt', () => {
  assert.deepEqual(planSegments([2, 7.25, 20, 27], 25.5)?.starts, [0, 5.25, 18, 25]);
  assert.equal(planSegments([], 120), undefined);
  assert.equal(planSegments([0, 10, 8], 120), undefined);
});

const installed = ['ffmpeg', 'ffprobe'].every(bin => spawnSync(bin, ['-version']).status === 0);
for (const gop of [10, 2]) {
  test(`120 sekunder, nøkkelbilder hvert ${gop}. sekund: liste, filer og spoling`, {
    skip: !installed && 'Trenger FFmpeg og ffprobe', timeout: 60000,
  }, async () => {
    const sourcePath = path.join(root, gop + '.mp4');
    const gen = spawnSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=160x90:rate=24',
      '-f', 'lavfi', '-i', 'sine=frequency=440', '-t', '120', '-c:v', 'libx264', '-preset', 'veryfast',
      '-g', String(gop * 24), '-sc_threshold', '0', '-c:a', 'aac', sourcePath]);
    assert.equal(gen.status, 0, gen.stderr.toString());
    const segments = await keyframePlan(sourcePath, 120);
    assert.ok(segments);
    if (gop === 10) {
      const {run,get} = await import('../src/db.js');
      run("INSERT INTO libraries(id,name,type,paths,created_at) VALUES('l','Film','movies','[]','')");
      run("INSERT INTO items(id,library_id,type,title,added_at,updated_at) VALUES('i','l','movie','Film','','')");
      run("INSERT INTO media_sources(id,item_id,path,duration) VALUES('s','i',?,120)",sourcePath);
      assert.deepEqual(await keyframePlan(sourcePath,120,'s'),segments);
      assert.ok(get('SELECT 1 FROM hls_index WHERE source_id=?','s'));
      const stamp = Date.now() + 5000;
      fs.utimesSync(sourcePath, stamp/1000, stamp/1000);
      const old = get<{signature:string}>("SELECT signature FROM hls_index WHERE source_id='s'")!;
      assert.deepEqual(await keyframePlan(sourcePath,120,'s'),segments);
      assert.notDeepEqual(get("SELECT signature FROM hls_index WHERE source_id='s'"),old);
      run("DELETE FROM libraries WHERE id='l'");
      assert.equal(get('SELECT 1 FROM hls_index WHERE source_id=?','s'),undefined);
      const s = createSession({ userId: 'u', itemId: 'i', sourceId: 's', sourcePath, duration: 120,
        plan: { videoCopy: true, audioCopy: true, audioIndex: 0, segmentType: 'ts' } as EncodePlan,
        video: null, audioCodec: 'aac', deviceName: 'test' });
      try {
        assert.match((await sessionPlaylist(s))!, /#EXT-X-PLAYLIST-TYPE:EVENT/);
        if (s.proc?.exitCode === null) await new Promise(resolve => s.proc!.once('exit', resolve));
        const list = await sessionPlaylist(s);
        assert.equal(list?.match(/#EXTINF:/g)?.length, 12);
        assert.ok(await ensureSegment(s, 11));
        assert.equal(await ensureSegment(s, 12), null);
      } finally {
        destroySession(s.id);
      }
    }
    const step = gop === 10 ? 10 : 6;
    const count = 120 / step;
    for (const segmentType of ['ts', 'fmp4']) {
      for (const start of [0, count / 2]) {
        const plan = { videoCopy: true, audioCopy: true, audioIndex: 0, segmentType } as EncodePlan;
        const s = createSession({ userId: 'u', itemId: 'i', sourceId: 's', sourcePath, duration: 120,
          plan, segments, video: null, audioCodec: 'aac', deviceName: 'test' });
        try {
          const list = mediaPlaylist(s);
          assert.equal(segmentStart(s, start), start ? 60 : 0);
          assert.ok(list.includes('#EXT-X-TARGETDURATION:' + step));
          assert.deepEqual([...list.matchAll(/#EXTINF:([\d.]+)/g)].map(m => Number(m[1])), Array(count).fill(step));
          assert.ok(await ensureSegment(s, start));
          if (s.proc?.exitCode === null) await new Promise(resolve => s.proc!.once('exit', resolve));
          const actual = fs.readFileSync(path.join(s.dir, 'ffmpeg.m3u8'), 'utf8');
          assert.deepEqual(actual.match(/^seg-.+$/gm), list.match(/^seg-.+$/gm)!.slice(start));
          assert.ok(await ensureSegment(s, count - 1));
          assert.equal(await ensureSegment(s, count), null);
          const decode = spawnSync('ffmpeg', ['-v', 'error', '-xerror', '-i', path.join(s.dir, 'ffmpeg.m3u8'),
            '-map', '0:v', '-f', 'null', '-']);
          assert.equal(decode.status, 0, decode.stderr.toString());
        } finally {
          destroySession(s.id);
        }
      }
    }
  });
}

// ffmpeg-loggene fra Jellyfin: bare feil som faktisk peker på maskinvaren skal kunne slå av maskinvarekoding.
// Ekte loggutdrag i helpers/ffmpeg-logs.ts (normal slutt, kildefeil HTTP 403, VAAPI-feil).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.SKJOLD_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'skjold-ffmpeg-log-'));

const { parseFfmpegLog, noteHardwareFailure, HW_FAILURE_WINDOW_MS } = await import('../src/engine/jellyfin/transcode.js');
const L = await import('./helpers/ffmpeg-logs.js');

test('normal slutt (statistikklinjen, «Exiting normally, received signal 15»): ikke maskinvare, ingen årsak', () => {
  for (const log of [L.LOG_NORMAL_END, L.LOG_STATS_ONLY]) {
    const f = parseFfmpegLog('a.log', log);
    assert.equal(f.kind, 'stopped');
    assert.equal(f.hardware, false);
    assert.equal(f.reason, null, 'statistikken er aldri «årsaken»');
    assert.deepEqual(f.errorLines, []);
    assert.match(f.command ?? '', /h264_vaapi/);
  }
});

test('kildefeil (HTTP 403 fra IPTV-kilden): kilden, ikke maskinvaren – selv om kommandoen bruker VAAPI', () => {
  const f = parseFfmpegLog('b.log', L.LOG_SOURCE_403);
  assert.equal(f.kind, 'source');
  assert.equal(f.hardware, false);
  assert.equal(f.reason, '[https] HTTP error 403 Forbidden', 'første relevante feillinje, uten minneadressen');
  assert.ok(!f.errorLines.some((l) => /muxing overhead|video:\d+KiB/.test(l)));
});

test('ekte VAAPI-feil: maskinvare, årsaken er den første feillinjen om VAAPI', () => {
  const init = parseFfmpegLog('c.log', L.LOG_VAAPI_INIT);
  assert.equal(init.kind, 'hardware');
  assert.match(init.reason ?? '', /^\[AVHWDeviceContext\] libva: vaGetDriverNameByIndex\(\) failed/);
  assert.ok(init.errorLines.some((l) => /Failed to initialise VAAPI connection/.test(l)));
  assert.ok(init.errorLines.some((l) => /Device creation failed/.test(l)));

  const filter = parseFfmpegLog('d.log', L.LOG_VAAPI_FILTER);
  assert.equal(filter.kind, 'hardware');
  assert.match(filter.reason ?? '', /scale_vaapi_2\] Failed to create processing pipeline/);
});

test('svake tegn (Function not implemented, Generic error …) teller bare når kommandoen bruker maskinvare', () => {
  const lines = '[vf#0:0 @ 0x1] Error reinitializing filters!\n[vf#0:0 @ 0x1] Task finished with error code: -38 (Function not implemented)\n';
  assert.equal(parseFfmpegLog('e.log', `/usr/lib/jellyfin-ffmpeg/ffmpeg -i a.mkv -vf "format=nv12,hwupload" -c:v h264_vaapi o.m3u8\n${lines}`).kind, 'hardware');
  assert.equal(parseFfmpegLog('f.log', `/usr/lib/jellyfin-ffmpeg/ffmpeg -i a.mkv -c:v libx264 o.m3u8\n${lines}`).kind, 'other');
  const sw = parseFfmpegLog('g.log', L.LOG_SOFTWARE_FILE);
  assert.equal(sw.kind, 'other');
  assert.equal(sw.reason, '[matroska,webm] Invalid data found when processing input');
});

test('Impossible to convert … med hw-format og No VA display er maskinvare', () => {
  const cmd = '/usr/lib/jellyfin-ffmpeg/ffmpeg -hwaccel vaapi -i a.mkv -c:v h264_vaapi o.m3u8';
  assert.equal(parseFfmpegLog('h.log', `${cmd}\n[graph 0 input from stream 0:0 @ 0x1] Impossible to convert between the formats supported by the filter 'Parsed_scale_vaapi_1' and the filter 'auto_scale_0'\n`).kind, 'hardware');
  assert.equal(parseFfmpegLog('i.log', `${cmd}\n[AVHWDeviceContext @ 0x1] No VA display found for device /dev/dri/renderD128.\n`).kind, 'hardware');
  assert.equal(parseFfmpegLog('j.log', `${cmd}\n[h264_qsv @ 0x1] Error initializing an internal MFX session: unsupported (-3)\n`).kind, 'hardware');
});

test('reserven krever to maskinvarefeil innen kort tid', () => {
  const t0 = 1_000_000_000_000;
  assert.equal(noteHardwareFailure(t0), 'retry', 'første feil: prøv igjen med maskinvare');
  assert.equal(noteHardwareFailure(t0 + HW_FAILURE_WINDOW_MS + 1), 'retry', 'den gamle feilen er for lenge siden');
  assert.equal(noteHardwareFailure(t0 + HW_FAILURE_WINDOW_MS + 5_000), 'fallback', 'to feil på kort tid');
});

// HDR → SDR med Silo FFmpeg: grafikkort (CUDA/OpenCL) eller prosessor, styrt av bryterne
// «Maskinvare-tonemapping» og «Programvare-tonemapping», med reserve til prosessoren når grafikkortet feiler.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.SKJOLD_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'skjold-silo-'));

const { updateSettings } = await import('../src/settings.js');
const { setTranscodeFiltersForTest } = await import('../src/admin/capabilities.js');
const { videoEncoderArgs, toneMapFilters, markGpuToneMapFailed, resetGpuToneMap } = await import('../src/playback/profiles.js');
type Plan = import('../src/playback/profiles.js').EncodePlan;

const SILO = ['silo_tonemap', 'silo_tonemap_cuda', 'silo_tonemap_opencl', 'tonemapx'];

const hdrPlan = (over: Partial<Plan> = {}): Plan => ({
  method: 'transcode', videoCopy: false, audioCopy: false, audioIndex: 0, targetHeight: 1080, videoBitrate: 8000,
  audioBitrate: 192, audioChannels: 2, tonemap: true, burnSubStream: null, segmentType: 'ts', reason: [], ...over,
});

beforeEach(() => {
  resetGpuToneMap();
  setTranscodeFiltersForTest(SILO);
  updateSettings({ hwAccel: 'none', hwEncoding: true, hdrToneMapping: true, hdrToneMappingHw: true, hdrToneMappingSw: true, toneMapAlgorithm: 'bt2390', vaapiDevice: '/dev/dri/renderD128' });
});

test('prosessor: Silo tonemapper og skalerer i ett steg', () => {
  const v = videoEncoderArgs(hdrPlan(), {});
  assert.equal(v.toneMap, 'cpu');
  assert.deepEqual(v.filters, ['silo_tonemap=tonemap=bt2390:w=-2:h=1080:t=bt709:m=bt709:p=bt709:r=tv:format=yuv420p', 'format=yuv420p']);
  assert.ok(!v.filters.some((f) => f.startsWith('scale=')), 'ingen egen skalering');
  assert.ok(v.enc.includes('libx264'));
});

test('NVIDIA: hele kjeden på grafikkortet med silo_tonemap_cuda', () => {
  updateSettings({ hwAccel: 'nvenc' });
  const v = videoEncoderArgs(hdrPlan(), {});
  assert.equal(v.toneMap, 'gpu');
  assert.deepEqual(v.pre, ['-init_hw_device', 'cuda=cu:0', '-filter_hw_device', 'cu', '-hwaccel', 'cuda', '-hwaccel_output_format', 'cuda']);
  assert.deepEqual(v.filters, ['silo_tonemap_cuda=tonemap=bt2390:w=-2:h=1080:t=bt709:m=bt709:p=bt709:r=tv']);
  assert.ok(v.enc.includes('h264_nvenc'));
  assert.ok(!v.enc.includes('-forced-idr'));
  const hls = videoEncoderArgs(hdrPlan(), {segmentLength: 6}).enc;
  assert.ok(hls.includes('-forced-idr'));
  assert.equal(hls[hls.indexOf('-forced-idr')+1], '1');
  assert.ok(hls.includes('expr:gte(t,n_forced*6)'));
});

test('VA-API og QSV: OpenCL via hwmap', () => {
  updateSettings({ hwAccel: 'vaapi', toneMapAlgorithm: 'hable' });
  const va = videoEncoderArgs(hdrPlan(), {});
  assert.equal(va.toneMap, 'gpu');
  assert.deepEqual(va.filters, ['hwmap=derive_device=opencl', 'silo_tonemap_opencl=tonemap=hable:w=-2:h=1080:t=bt709:m=bt709:p=bt709:r=tv', 'hwmap=derive_device=vaapi:reverse=1']);
  assert.ok(va.pre.includes('opencl=ocl@va') && va.pre.includes('vaapi=va:/dev/dri/renderD128'));
  assert.ok(va.enc.includes('h264_vaapi'));
  updateSettings({ hwAccel: 'qsv' });
  const qs = videoEncoderArgs(hdrPlan(), {});
  assert.equal(qs.filters.at(-1), 'hwmap=derive_device=qsv:reverse=1:extra_hw_frames=16');
  assert.ok(qs.enc.includes('h264_qsv'));
});

test('maskinvarebryteren av: prosessoren tonemapper, grafikkortet koder', () => {
  updateSettings({ hwAccel: 'nvenc', hdrToneMappingHw: false });
  const v = videoEncoderArgs(hdrPlan(), {});
  assert.equal(v.toneMap, 'cpu');
  assert.ok(v.filters[0]!.startsWith('silo_tonemap='));
  assert.ok(v.enc.includes('h264_nvenc'));
});

test('begge bryterne av: ingen tonemapping', () => {
  updateSettings({ hdrToneMappingHw: false, hdrToneMappingSw: false });
  const v = videoEncoderArgs(hdrPlan(), {});
  assert.equal(v.toneMap, null);
  assert.deepEqual(v.filters, ['scale=-2:1080', 'format=yuv420p']);
});

test('bare maskinvare, uten grafikkort: ingen tonemapping', () => {
  updateSettings({ hdrToneMappingSw: false });
  assert.equal(videoEncoderArgs(hdrPlan(), {}).toneMap, null);
});

test('innbrent bildeundertekst og grafikkortfeil gir prosessoren', () => {
  updateSettings({ hwAccel: 'nvenc' });
  assert.equal(videoEncoderArgs(hdrPlan({ burnSubStream: 3 }), {}).toneMap, 'cpu');
  markGpuToneMapFailed();
  assert.equal(videoEncoderArgs(hdrPlan(), {}).toneMap, 'cpu');
});

test('uten Silo FFmpeg: de gamle filtrene som før', () => {
  setTranscodeFiltersForTest(null);
  updateSettings({ hwAccel: 'nvenc' });
  const v = videoEncoderArgs(hdrPlan(), {});
  assert.equal(v.toneMap, 'cpu');
  assert.ok(v.filters.includes('scale=-2:1080'));
  assert.deepEqual(toneMapFilters('hable').slice(0, 1), ['zscale=t=linear:npl=100']);
});

test('SDR-filer tonemappes aldri', () => {
  updateSettings({ hwAccel: 'nvenc' });
  const v = videoEncoderArgs(hdrPlan({ tonemap: false }), {});
  assert.equal(v.toneMap, null);
  assert.deepEqual(v.filters, ['scale=-2:1080', 'format=yuv420p']);
});

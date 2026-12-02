// Direkte-TV: kanallogoene – iptv-org-databasen, oppslag på tvg-id og navn, bakgrunnsfargen (lyse logoer på mørk
// bakgrunn), hentingen med falske kilder, bufferen og at Jellyfin får samme bilde i spillelisten og XMLTV.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

process.env.SKJOLD_LIVETV_LOGOS = 'off';
process.env.SKJOLD_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'skjold-livetv-logos-'));

const L = await import('../src/livetv/logos.js');
const { run } = await import('../src/db.js');
const { ensurePresetSource } = await import('../src/livetv/store.js');
const { sourceM3u, presetXmltv } = await import('../src/livetv/feeds.js');
const { mapChannel } = await import('../src/livetv/jellyfin.js');
const { channelById } = await import('../src/livetv/store.js');

const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000b49444154789c63f80f040009fb03fdfb5e6b2b0000000049454e44ae426082', 'hex');

describe('iptv-org', () => {
  test('logos.json: the main feed, landscape PNG wins; SVG is skipped; old channels.json works too', () => {
    const db = L.parseIptvOrgLogos([
      { channel: 'NRK1.no', feed: 'Midtnytt', tags: [], width: 512, height: 512, format: 'PNG', url: 'https://i.eksempel.no/feed.png' },
      { channel: 'NRK1.no', feed: null, tags: [], width: 1000, height: 400, format: 'SVG', url: 'https://i.eksempel.no/nrk1.svg' },
      { channel: 'NRK1.no', feed: null, tags: [], width: 512, height: 512, format: 'JPEG', url: 'https://i.eksempel.no/kvadrat.jpg' },
      { channel: 'NRK1.no', feed: null, tags: [], width: 600, height: 300, format: 'PNG', url: 'https://i.eksempel.no/nrk1.png' },
      { channel: 'SVT1.se', url: 'ftp://ikke.no/x.png' },
      { id: 'DR1.dk', name: 'DR1', logo: 'https://i.eksempel.no/dr1.png' },
    ]);
    assert.equal(db.get('nrk1.no'), 'https://i.eksempel.no/nrk1.png');
    assert.equal(db.has('svt1.se'), false);
    assert.equal(db.get('dr1.dk'), 'https://i.eksempel.no/dr1.png');
    assert.equal(L.parseIptvOrgLogos({ ikke: 'liste' }).size, 0);
  });

  test('lookup: preset ids, tvg-id with @feed, then the name in the country of the channel', () => {
    const db = new Map([
      ['nrk1.no', 'https://i/nrk1.png'],
      ['nrktegnsprak.no', 'https://i/tegn.png'],
      ['svtbarn.se', 'https://i/svtb.png'],
      ['france24english.fr', 'https://i/f24.png'],
      ['tv2.no', 'https://i/tv2no.png'],
      ['tv2.dk', 'https://i/tv2dk.png'],
    ]);
    assert.equal(L.logoKey('NRK Tegnspråk'), 'nrktegnsprak');
    assert.equal(L.logoKey('NRK1.no@HD'), 'nrk1');
    assert.equal(L.iptvOrgLogoFor(db, { name: 'NRK1', ids: L.PRESET_LOGO_IDS.nrk1 }), 'https://i/nrk1.png');
    assert.equal(L.iptvOrgLogoFor(db, { name: 'Hva som helst', tvgId: 'NRK1.no@SD' }), 'https://i/nrk1.png');
    assert.equal(L.iptvOrgLogoFor(db, { name: 'NRK Tegnspråk', country: 'NO' }), 'https://i/tegn.png');
    assert.equal(L.iptvOrgLogoFor(db, { name: 'SVT Barn', country: 'SE' }), 'https://i/svtb.png');
    assert.equal(L.iptvOrgLogoFor(db, { name: 'France 24 English' }), 'https://i/f24.png');
    // TV 2 finnes i to land: uten land er navnet ikke entydig
    assert.equal(L.iptvOrgLogoFor(db, { name: 'TV 2' }), null);
    assert.equal(L.iptvOrgLogoFor(db, { name: 'TV 2', country: 'DK' }), 'https://i/tv2dk.png');
    assert.equal(L.iptvOrgLogoFor(db, { name: 'Ukjent kanal' }), null);
  });

  test('every preset that is not Pluto has iptv-org ids', async () => {
    const { PRESETS } = await import('../src/livetv/presets.js');
    for (const p of PRESETS.filter((x) => x.group !== 'pluto')) assert.ok(L.PRESET_LOGO_IDS[p.id]?.length, p.id);
  });
});

describe('background', () => {
  const img = (fill: (x: number, y: number) => [number, number, number, number], w = 8, h = 8) => {
    const b = Buffer.alloc(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) b.set(fill(x, y), (y * w + x) * 4);
    return b;
  };
  const inner = (x: number, y: number) => x > 1 && y > 1 && x < 6 && y < 6;

  test('white logo on transparent → the channel colour (or dark); dark/coloured logo → light chip', () => {
    const white = L.analyzeRgba(img((x, y) => (inner(x, y) ? [255, 255, 255, 255] : [0, 0, 0, 0])), 8, 8);
    assert.equal(white.opaque, false);
    assert.ok(white.luminance! > 0.9);
    assert.equal(L.chipBackground(white, '#C8102E'), '#C8102E');
    assert.equal(L.chipBackground(white, null), L.DARK_CHIP);
    const red = L.analyzeRgba(img((x, y) => (inner(x, y) ? [200, 16, 46, 255] : [0, 0, 0, 0])), 8, 8);
    assert.equal(L.chipBackground(red, '#C8102E'), L.LIGHT_CHIP);
  });

  test('a logo with its own background keeps it', () => {
    const own = L.analyzeRgba(img((x, y) => (inner(x, y) ? [255, 255, 255, 255] : [12, 77, 162, 255])), 8, 8);
    assert.equal(own.opaque, true);
    assert.equal(L.chipBackground(own, '#000000'), '#0C4DA2');
    const empty = L.analyzeRgba(img(() => [0, 0, 0, 0]), 8, 8);
    assert.equal(empty.luminance, null);
    assert.equal(L.chipBackground(empty, null), L.LIGHT_CHIP);
  });

  test('ffmpeg reads a real PNG (skipped without ffmpeg)', async (t) => {
    if (spawnSync('ffmpeg', ['-version']).status !== 0) return t.skip('ffmpeg mangler');
    const f = path.join(process.env.SKJOLD_DATA_DIR!, 'en.png');
    fs.writeFileSync(f, PNG);
    const tone = await L.toneOf(f);
    assert.ok(tone);
    assert.equal(typeof tone!.opaque, 'boolean');
  });
});

describe('fetching and cache', () => {
  ensurePresetSource();
  run(`INSERT INTO livetv_channels (id, source_id, preset_id, tvg_id, name, number, enabled) VALUES ('nrk1', 'presets', 'nrk1', 'skjold.nrk1', 'NRK1', 1, 1)`);
  run(`INSERT INTO livetv_channels (id, source_id, preset_id, tvg_id, name, number, enabled) VALUES ('dw-en', 'presets', 'dw-en', 'skjold.dw-en', 'DW English', 31, 1)`);
  run(`INSERT INTO livetv_sources (id, kind, name, m3u_url, enabled, created_at) VALUES ('egen', 'm3u', 'Egen', 'https://tv.eksempel.no/l.m3u', 1, '2026-12-02')`);
  run(`INSERT INTO livetv_channels (id, source_id, tvg_id, name, number, logo, stream_url, enabled) VALUES ('c_egen', 'egen', 'egen.1', 'Egen kanal', 100, 'https://tv.eksempel.no/egen.png', 'https://tv.eksempel.no/1.m3u8', 1)`);

  const fetched: string[] = [];
  const deps = (over: Partial<import('../src/livetv/logos.js').LogoDeps> = {}): import('../src/livetv/logos.js').LogoDeps => ({
    iptvOrg: async () => new Map([['nrk1.no', 'https://i.eksempel.no/nrk1.png']]),
    pluto: async () => null,
    fetchImage: async (url) => {
      fetched.push(url);
      if (url.includes('egen.png')) return { bytes: Buffer.concat([PNG, Buffer.from('egen')]), contentType: 'image/png' };
      if (url.includes('nrk1.png')) return { bytes: PNG, contentType: 'image/png' };
      throw new Error('404');
    },
    tone: async () => ({ opaque: false, edge: '#000000', luminance: 0.95 }),
    ...over,
  });

  test('presets from iptv-org, own sources from tvg-logo; channels without a logo keep the text mark', async () => {
    const changed = await L.refreshLogos({ deps: deps() });
    assert.equal(changed, true);
    assert.match(L.logoUrlOf('nrk1')!, /^\/api\/images\/livetv\/nrk1\?v=[0-9a-f]{10}$/);
    assert.equal(L.logoBackgroundOf('nrk1'), '#C8102E'); // hvit logo → NRKs farge
    assert.ok(L.logoUrlOf('c_egen'));
    assert.equal(L.logoBackgroundOf('c_egen'), L.DARK_CHIP);
    assert.equal(L.logoUrlOf('dw-en'), null);
    const f = L.logoFile('nrk1')!;
    assert.equal(f.type, 'image/png');
    assert.deepEqual(fs.readFileSync(f.file), PNG);
    assert.equal(L.logoStatus().withLogo, 2);
    assert.equal(L.logoStatus().missing[0]!.name, 'DW English');
  });

  test('nothing is fetched again until it is due; a failed refetch keeps the old logo', async () => {
    fetched.length = 0;
    assert.equal(await L.refreshLogos({ deps: deps() }), false);
    assert.deepEqual(fetched, []);
    const v = L.logoUrlOf('nrk1');
    await L.refreshLogos({ force: true, deps: deps({ fetchImage: async () => { throw new Error('nede'); } }) });
    assert.equal(L.logoUrlOf('nrk1'), v);
  });

  test('Jellyfin gets the same image: tvg-logo in the M3U and icon in the XMLTV point to Skjold', async () => {
    const m3u = sourceM3u('presets')!;
    assert.match(m3u, /tvg-id="skjold\.nrk1"[^\n]*tvg-logo="http:\/\/127\.0\.0\.1:\d+\/api\/images\/livetv\/nrk1\?v=[0-9a-f]{10}"/);
    assert.doesNotMatch(m3u.split('\n').find((l) => l.includes('skjold.dw-en'))!, /tvg-logo/);
    assert.match(sourceM3u('egen')!, /tvg-logo="http:\/\/127\.0\.0\.1:\d+\/api\/images\/livetv\/c_egen\?v=/);
    const xml = await presetXmltv();
    assert.match(xml, /<channel id="skjold\.nrk1">[\s\S]*?<icon src="http:\/\/127\.0\.0\.1:\d+\/api\/images\/livetv\/nrk1\?v=/);
  });

  test('the channel list prefers Skjold’s logo over Jellyfin’s image, and falls back to it', () => {
    const rows = [channelById('nrk1')!, channelById('dw-en')!];
    const a = mapChannel({ Id: 'jf1', Name: 'NRK1', ChannelNumber: '1', ImageTags: { Primary: 't' } }, rows);
    assert.equal(a.logoUrl, L.logoUrlOf('nrk1'));
    assert.equal(a.logoBackground, '#C8102E');
    const b = mapChannel({ Id: 'jf2', Name: 'DW English', ChannelNumber: '31', ImageTags: { Primary: 't2' } }, rows);
    assert.equal(b.logoUrl, '/api/livetv/images/jf2?tag=t2');
    assert.equal(b.logoBackground, null);
    const c = mapChannel({ Id: 'jf3', Name: 'DW English', ChannelNumber: '31' }, rows);
    assert.equal(c.logoUrl, null);
  });

  test('removed channels lose their logo entry', async () => {
    run(`DELETE FROM livetv_channels WHERE id = 'c_egen'`);
    await L.refreshLogos({ deps: deps() });
    assert.equal(L.logoUrlOf('c_egen'), null);
  });
});

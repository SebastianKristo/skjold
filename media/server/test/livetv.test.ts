// Direkte-TV: M3U/XMLTV-hjelperne, tablå-leserne (NRK/SVT), de ferdige kanalene (offisiell kilde + vilkår),
// admin-API-et (validering) og Jellyfin-kallene (tuner, programoversikt, kanaler, guide, avspilling) mot en falsk Jellyfin.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import type { FastifyInstance } from 'fastify';

// Ingen henting av kanallogoer fra nettet i testene
process.env.SKJOLD_LIVETV_LOGOS = 'off';
process.env.SKJOLD_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'skjold-livetv-'));

const { parseM3u, buildM3u, parseExtinf, absolutizePlaylist, singleVariantPlaylist } = await import('../src/livetv/m3u.js');
const { buildXmltv, parseXmltv, xmltvTime, parseXmltvTime, xmlEscape } = await import('../src/livetv/xmltv.js');
const { parseNrkEpg, parseSvtTabla, parseTime, parseDuration, dedupe, placeholders, kindsFor, PLACEHOLDER_DESC } = await import('../src/livetv/epg.js');
const { PRESETS, PRESET_GROUPS, NOT_AVAILABLE } = await import('../src/livetv/presets.js');
const { nrkManifestUrl, svtManifestUrl, resolveStream, StreamUnavailable, forgetResolved } = await import('../src/livetv/resolve.js');

describe('M3U', () => {
  test('reads attributes, names with commas, user agent and group lines', () => {
    const list = parseM3u(`#EXTM3U x-tvg-url="http://tv.eksempel.no/epg.xml"
#EXTINF:-1 tvg-id="kanal.en" tvg-chno="7" tvg-logo="http://tv.eksempel.no/en.png" group-title="Nyheter, Norge",Kanal En, HD
#EXTVLCOPT:http-user-agent=Mozilla/5.0 Test
http://192.168.1.20:8000/en.m3u8

#EXTINF:0 tvg-name="To",
#EXTGRP:Sport
http://192.168.1.20:8000/to.ts
http://192.168.1.20:8000/uten-extinf.ts
`);
    assert.equal(list.length, 2);
    assert.deepEqual(
      { tvgId: list[0]!.tvgId, name: list[0]!.name, number: list[0]!.number, logo: list[0]!.logo, group: list[0]!.group, ua: list[0]!.userAgent },
      { tvgId: 'kanal.en', name: 'Kanal En, HD', number: 7, logo: 'http://tv.eksempel.no/en.png', group: 'Nyheter, Norge', ua: 'Mozilla/5.0 Test' },
    );
    assert.equal(list[1]!.name, 'To');
    assert.equal(list[1]!.group, 'Sport');
    assert.equal(list[1]!.tvgId, '');
    assert.equal(list[1]!.number, null);
  });

  test('rejects text that is not a playlist', () => {
    assert.throws(() => parseM3u('<html>ikke her</html>'), /M3U/);
  });

  test('builds a list Jellyfin reads (tvg-id, tvg-chno) and survives a round trip; quotes and line breaks are removed', () => {
    const text = buildM3u([
      { tvgId: 'skjold.nrk1', name: 'NRK1', number: 1, url: 'http://127.0.0.1:7979/api/livetv/feed/ch/nrk1.m3u8?k=abc', group: 'Norge – NRK' },
      { tvgId: 'x"y', name: 'Rar\nkanal', number: null, url: 'http://192.168.1.20/z.ts', logo: 'http://tv.eksempel.no/l.png' },
    ]);
    assert.ok(text.startsWith('#EXTM3U\n'));
    assert.match(text, /#EXTINF:-1 tvg-id="skjold\.nrk1" tvg-name="NRK1" tvg-chno="1" group-title="Norge – NRK",NRK1\n/);
    const back = parseM3u(text);
    assert.equal(back.length, 2);
    assert.equal(back[0]!.number, 1);
    assert.equal(back[1]!.tvgId, 'x y');
    assert.equal(back[1]!.name, 'Rar kanal');
    assert.equal(parseExtinf('#EXTINF:-1 a=b c="d e",Navn').attrs.a, 'b');
  });

  test('absolutizePlaylist makes variant, segment and URI attributes absolute', () => {
    const out = absolutizePlaylist(
      '#EXTM3U\n#EXT-X-MEDIA:TYPE=AUDIO,URI="lyd/nor.m3u8"\n#EXT-X-STREAM-INF:BANDWIDTH=1\n720/index.m3u8?t=1\nhttps://cdn.eksempel.no/abs.m3u8\n',
      'https://cdn.eksempel.no/live/kanal/master.m3u8?token=x',
    );
    assert.match(out, /URI="https:\/\/cdn\.eksempel\.no\/live\/kanal\/lyd\/nor\.m3u8"/);
    assert.match(out, /\nhttps:\/\/cdn\.eksempel\.no\/live\/kanal\/720\/index\.m3u8\?t=1\n/);
    assert.match(out, /\nhttps:\/\/cdn\.eksempel\.no\/abs\.m3u8\n/);
  });
});

describe('XMLTV', () => {
  test('times are UTC and parse back with offsets', () => {
    const t = Date.UTC(2026, 10, 30, 18, 30, 0);
    assert.equal(xmltvTime(t), '20261130183000 +0000');
    assert.equal(parseXmltvTime('20261130193000 +0100'), t);
    assert.equal(parseXmltvTime('20261130183000'), t);
  });

  test('escapes text, writes categories / episode numbers and reads them back', () => {
    const start = Date.UTC(2026, 10, 30, 18, 0);
    const xml = buildXmltv(
      [{ id: 'skjold.nrk1', names: ['NRK1', '1'] }],
      [{ channel: 'skjold.nrk1', start, stop: start + 1800_000, title: 'Ting & tang <live>', desc: 'Sier "hei"\u0007', categories: ['Nyheter'], kinds: ['news'], season: 2, episode: 5, live: true }],
    );
    assert.match(xml, /<title lang="nb">Ting &amp; tang &lt;live&gt;<\/title>/);
    assert.match(xml, /<category lang="en">news<\/category>/);
    assert.match(xml, /<episode-num system="xmltv_ns">1\.4\.<\/episode-num>/);
    assert.ok(!xml.includes('\u0007'));
    const back = parseXmltv(xml);
    assert.deepEqual(back.channels, [{ id: 'skjold.nrk1', names: ['NRK1', '1'], icon: null }]);
    assert.equal(back.programmes[0]!.title, 'Ting & tang <live>');
    assert.equal(back.programmes[0]!.desc, 'Sier "hei"');
    assert.equal(back.programmes[0]!.stop - back.programmes[0]!.start, 1800_000);
    assert.equal(back.programmes[0]!.live, true);
    assert.equal(xmlEscape(`a'b`), 'a&apos;b');
    assert.throws(() => parseXmltv('{"ikke":"xml"}'), /XMLTV/);
  });
});

describe('official schedule APIs', () => {
  test('time and duration formats', () => {
    assert.equal(parseTime('/Date(1764525600000+0100)/'), 1764525600000);
    assert.equal(parseTime('2026-11-30T18:00:00+01:00'), Date.UTC(2026, 10, 30, 17));
    assert.equal(parseDuration('PT1H30M'), 5400);
    assert.equal(parseDuration('PT45M10S'), 2710);
    assert.equal(parseDuration('00:30:00'), 1800);
    assert.equal(parseDuration(600), 600);
  });

  test('NRK psapi/epg: channels, both date formats, duration, categories → Jellyfin kinds, overlap cut', () => {
    const json = [
      {
        channel: { id: 'nrk1', title: 'NRK1' },
        entries: [
          { programId: 'NNFA1', title: 'Dagsrevyen', description: 'Nyheter', plannedStart: `/Date(${Date.UTC(2026, 10, 30, 17)}+0100)/`, duration: 'PT30M', category: { id: 'nyheter', displayValue: 'Nyheter' } },
          { programId: 'MSUS2', title: 'Debatten', plannedStart: '2026-11-30T19:25:00+01:00', plannedEnd: '2026-11-30T20:30:00+01:00' },
          { programId: 'X', title: '', plannedStart: '2026-11-30T21:00:00+01:00', duration: 'PT1H' },
        ],
      },
      { channel: { id: 'nrksuper' }, entries: [{ title: 'Fantorangen', plannedStart: '2026-11-30T07:00:00+01:00', duration: 900 }] },
      { channel: { id: 'ukjent' }, entries: [{ title: 'Ikke med', plannedStart: '2026-11-30T07:00:00+01:00', duration: 900 }] },
    ];
    const map: Record<string, string> = { nrk1: 'skjold.nrk1', nrksuper: 'skjold.nrksuper' };
    const ps = parseNrkEpg(json, (id) => map[id] ?? null, (id) => id === 'nrksuper');
    assert.equal(ps.length, 3);
    const dr = ps.find((p) => p.title === 'Dagsrevyen')!;
    assert.equal(dr.stop - dr.start, 1800_000);
    assert.deepEqual(dr.kinds, ['news']);
    const deb = ps.find((p) => p.title === 'Debatten')!;
    // Dagsrevyen ends 19:30 local, Debatten starts 19:25 → no overlap
    assert.equal(dr.stop, Date.UTC(2026, 10, 30, 17, 30));
    assert.ok(deb.start >= Date.UTC(2026, 10, 30, 18, 25));
    assert.deepEqual(ps.find((p) => p.title === 'Fantorangen')!.kinds, ['kids']);
  });

  test('SVT Tablåtjänsten: programLocationTable.schedule', () => {
    const json = {
      programLocationTable: {
        schedule: [
          { channel: 'SVT1', programmeTitle: 'Rapport', broadcastStartTime: '2026-11-30T19:30:00+01:00', broadcastEndTime: '2026-11-30T19:55:00+01:00', genre: 'Nyheter', longDescription: 'Nyheter från SVT' },
          { channel: 'SVTB', programmeTitle: 'Bolibompa', broadcastStartTime: '2026-11-30T07:00:00+01:00', duration: 'PT15M' },
          { channel: 'TV4', programmeTitle: 'Annet', broadcastStartTime: '2026-11-30T07:00:00+01:00', duration: 'PT15M' },
        ],
      },
    };
    const map: Record<string, string> = { SVT1: 'skjold.svt1', SVTB: 'skjold.svtbarn' };
    const ps = parseSvtTabla(json, (id) => map[id] ?? null, (id) => id === 'SVTB');
    assert.equal(ps.length, 2);
    assert.equal(ps.find((p) => p.channel === 'skjold.svt1')!.desc, 'Nyheter från SVT');
    assert.deepEqual(ps.find((p) => p.channel === 'skjold.svtbarn')!.kinds, ['kids']);
  });

  test('placeholders fill channels without a guide; dedupe keeps one per start', () => {
    const from = Date.UTC(2026, 10, 30, 0, 30);
    const ph = placeholders('skjold.dw-en', 'DW English', from, from + 6 * 3600_000);
    assert.equal(ph[0]!.start, Date.UTC(2026, 10, 30, 0));
    assert.ok(ph.every((p) => p.desc === PLACEHOLDER_DESC && p.stop - p.start === 7200_000));
    assert.equal(dedupe([...ph, ...ph]).length, ph.length);
    assert.deepEqual(kindsFor(['Spillefilm']), ['movie']);
  });
});

describe('presets', () => {
  test('every preset has an official source on the broadcaster domain, a terms page and a note; ids and numbers unique', () => {
    assert.equal(new Set(PRESETS.map((p) => p.id)).size, PRESETS.length);
    assert.equal(new Set(PRESETS.map((p) => p.number)).size, PRESETS.length);
    for (const p of PRESETS) {
      const g = PRESET_GROUPS.find((x) => x.id === p.group)!;
      assert.ok(g, p.id);
      for (const u of [p.sourceUrl, p.termsUrl]) {
        const host = new URL(u).hostname;
        assert.equal(new URL(u).protocol, 'https:', `${p.id}: ${u}`);
        assert.ok(g.domains.some((d) => host === d || host.endsWith(`.${d}`)), `${p.id}: ${host} er ikke kringkasterens domene`);
      }
      assert.ok(p.termsNote.length > 20, p.id);
      assert.match(p.color, /^#[0-9A-F]{6}$/i);
      if (p.stream.kind === 'hls') assert.match(p.stream.url, /^https:\/\/[^/]+\/.+\.m3u8$/);
      if (p.stream.kind === 'nrk') assert.ok(p.stream.ids.length > 0);
    }
  });

  test('public broadcasters are marked with their country; international news channels are not', () => {
    for (const p of PRESETS) {
      const expected = { no: 'NO', se: 'SE', dk: 'DK', int: null, pluto: null }[p.group];
      assert.equal(p.geo, expected, p.id);
    }
    assert.ok(PRESETS.some((p) => p.kids));
  });

  test('pay channels are listed as not available, never as presets; Pluto TV is its own group', () => {
    const names = NOT_AVAILABLE.map((n) => n.name);
    for (const n of ['CNN', 'ABC', 'Fox', 'BBC One', 'BBC Food / BBC Home & Garden', 'TV 2 (Danmark)']) assert.ok(names.includes(n), n);
    // Top Gear og Star Trek er Pluto-kanaler nå (2.12.2026), ikke «ikke tilgjengelig»
    for (const n of ['Top Gear', 'Star Trek']) assert.ok(!names.includes(n), n);
    for (const p of PRESETS.filter((x) => x.group !== 'pluto')) assert.ok(!/cnn|fox|abc|bbc|pluto|samsung|roku|plex/i.test(`${p.name} ${JSON.stringify(p.stream)}`), p.id);
    const pluto = PRESETS.filter((x) => x.group === 'pluto');
    assert.ok(pluto.some((p) => p.name === 'Top Gear') && pluto.some((p) => /Star Trek/.test(p.name)));
    for (const p of pluto) {
      assert.equal(p.stream.kind, 'pluto', p.id);
      assert.deepEqual(p.epg, { kind: 'pluto' });
      assert.match(p.termsNote, /reklame/);
    }
    assert.ok(NOT_AVAILABLE.every((n) => n.reason && n.alternative));
  });

  test('stream lookup: NRK manifest, NRK geo block, SVT video API, fixed HLS', async () => {
    assert.equal(nrkManifestUrl({ playable: { assets: [{ url: 'https://nrk.eksempel.no/x/master.m3u8', format: 'HLS' }] } }), 'https://nrk.eksempel.no/x/master.m3u8');
    assert.throws(() => nrkManifestUrl({ playability: 'nonPlayable', nonPlayable: { reason: 'blocked', endUserMessage: 'Ikke tilgjengelig utenfor Norge' } }), /utenfor Norge/);
    assert.deepEqual(svtManifestUrl({ videoReferences: [{ format: 'dash', url: 'd' }, { format: 'hls', url: 'h' }] }), { url: 'h', resolve: null });
    const nrk = PRESETS.find((p) => p.id === 'nrk1_tegnspraak')!;
    const asked: string[] = [];
    const url = await resolveStream(nrk, async (u) => {
      asked.push(u);
      if (u.endsWith('/nrk1_tegnspraak')) return { status: 404, json: null };
      return { status: 200, json: { playable: { assets: [{ url: 'https://nrk.eksempel.no/tegn.m3u8', format: 'HLS' }] } } };
    });
    assert.equal(url, 'https://nrk.eksempel.no/tegn.m3u8');
    assert.equal(asked.length, 2);
    const svt1 = PRESETS.find((p) => p.id === 'svt1')!;
    await assert.rejects(resolveStream(svt1, async () => ({ status: 200, json: { videoReferences: [{ format: 'dash', url: 'x' }] } })), StreamUnavailable);
    const dw = PRESETS.find((p) => p.id === 'dw-en')!;
    assert.equal(await resolveStream(dw, async () => assert.fail('ingen nett for faste adresser')), (dw.stream as { url: string }).url);
  });
});

// ---------------------------------------------------------------- API + Jellyfin

const hosts: any[] = [];
const providers: any[] = [];
const taskRuns: string[] = [];
const playbackBodies: any[] = [];
const closed: string[] = [];
const id = (n: number) => String(n).padStart(32, '0');
const CH1 = id(101); // NRK1 (nummer 1)
const CH2 = id(102); // NRK Super (nummer 4)
const CH9 = id(109); // a channel from someone else's tuner in Jellyfin – not shown
const T0 = Date.now();
const iso = (ms: number) => new Date(ms).toISOString();
const programmesJf = [
  { Id: id(201), ChannelId: CH1, Name: 'Dagsrevyen', StartDate: iso(T0 - 600_000), EndDate: iso(T0 + 1200_000), Overview: 'Nyheter', IsNews: true },
  { Id: id(202), ChannelId: CH1, Name: 'Debatten', StartDate: iso(T0 + 1200_000), EndDate: iso(T0 + 4800_000) },
  { Id: id(203), ChannelId: CH2, Name: 'NRK Super – direkte', StartDate: iso(T0 - 3600_000), EndDate: iso(T0 + 3600_000), Overview: PLACEHOLDER_DESC, IsKids: true },
];
let m3uBody = '#EXTM3U\n#EXTINF:-1 tvg-id="lokal.en" tvg-chno="1",Lokal En\nhttp://192.168.1.20/en.m3u8\n#EXTINF:-1,Lokal To\nhttp://192.168.1.20/to.m3u8\n';

const jellyfin = http.createServer((rq, rs) => {
  const url = new URL(rq.url ?? '/', 'http://x');
  const send = (d: unknown, s = 200, type = 'application/json') => {
    rs.writeHead(s, { 'content-type': type });
    rs.end(d === undefined ? '' : typeof d === 'string' ? d : JSON.stringify(d));
  };
  let body = '';
  rq.on('data', (c) => (body += c));
  rq.on('end', () => {
    const p = url.pathname;
    // test sources served by the same server
    if (p === '/liste.m3u') return send(m3uBody, 200, 'audio/x-mpegurl');
    if (p === '/epg.xml') return send('<?xml version="1.0"?><tv><channel id="lokal.en"><display-name>Lokal En</display-name></channel></tv>', 200, 'application/xml');
    if (p === '/ikke.xml') return send('<html></html>', 200, 'text/html');
    if (p === '/Users' && rq.method === 'GET') return send([]);
    if (p === '/Users/New') return send({ Id: 'jfuser1' });
    if (p === '/Users/AuthenticateByName') return send({ AccessToken: 'user-token' });
    if (/^\/Users\/[^/]+\/Policy$/.test(p)) return send(undefined, 204);
    if (/^\/Users\/[^/]+$/.test(p)) return send({ Id: 'jfuser1', Policy: {} });
    if (p === '/System/Configuration/livetv') return send({ TunerHosts: hosts, ListingProviders: providers });
    if (p === '/LiveTv/TunerHosts' && rq.method === 'POST') {
      const b = JSON.parse(body);
      const h = { ...b, Id: b.Id || `tuner${hosts.length + 1}` };
      const i = hosts.findIndex((x) => x.Id === h.Id);
      if (i >= 0) hosts[i] = h;
      else hosts.push(h);
      return send(h);
    }
    if (p === '/LiveTv/TunerHosts' && rq.method === 'DELETE') {
      const i = hosts.findIndex((x) => x.Id === url.searchParams.get('id'));
      if (i >= 0) hosts.splice(i, 1);
      return send(undefined, 204);
    }
    if (p === '/LiveTv/ListingProviders' && rq.method === 'POST') {
      const b = JSON.parse(body);
      const v = { ...b, Id: b.Id || `listing${providers.length + 1}` };
      const i = providers.findIndex((x) => x.Id === v.Id);
      if (i >= 0) providers[i] = v;
      else providers.push(v);
      return send(v);
    }
    if (p === '/LiveTv/ListingProviders' && rq.method === 'DELETE') {
      const i = providers.findIndex((x) => x.Id === url.searchParams.get('id'));
      if (i >= 0) providers.splice(i, 1);
      return send(undefined, 204);
    }
    if (p === '/ScheduledTasks') return send([{ Id: 'task-guide', Key: 'RefreshGuide', Name: 'Refresh Guide', State: 'Idle', LastExecutionResult: { Status: 'Completed', EndTimeUtc: iso(T0) } }]);
    if (p.startsWith('/ScheduledTasks/Running/')) {
      taskRuns.push(p.split('/').pop()!);
      return send(undefined, 204);
    }
    if (p === '/LiveTv/Channels') {
      return send({
        Items: [
          { Id: CH2, Name: 'NRK Super', ChannelNumber: '4', ImageTags: {} },
          { Id: CH1, Name: 'NRK1', ChannelNumber: '1', ImageTags: { Primary: 'tag1' } },
          { Id: CH9, Name: 'Fremmed', ChannelNumber: '77' },
        ],
      });
    }
    if (p === '/LiveTv/Programs') {
      const ids = (url.searchParams.get('channelIds') ?? '').split(',');
      const minEnd = Date.parse(url.searchParams.get('minEndDate') ?? '');
      const maxStart = Date.parse(url.searchParams.get('maxStartDate') ?? '');
      return send({ Items: programmesJf.filter((x) => ids.includes(x.ChannelId) && Date.parse(x.EndDate) > minEnd && Date.parse(x.StartDate) < maxStart) });
    }
    const prog = /^\/LiveTv\/Programs\/([0-9a-f]{32})$/.exec(p);
    if (prog) {
      const x = programmesJf.find((y) => y.Id === prog[1]);
      return x ? send(x) : send({ error: 'nei' }, 404);
    }
    const pi = /^\/Items\/([0-9a-f]{32})\/PlaybackInfo$/.exec(p);
    if (pi) {
      const b = JSON.parse(body);
      playbackBodies.push(b);
      return send({
        PlaySessionId: 'ps-live',
        MediaSources: [{ Id: id(301), LiveStreamId: 'live-1', TranscodingUrl: `/videos/${pi[1]}/master.m3u8?MediaSourceId=${id(301)}&LiveStreamId=live-1&api_key=hemmelig&TranscodeReasons=DirectPlayError` }],
      });
    }
    if (p === '/LiveStreams/Close') {
      closed.push(url.searchParams.get('liveStreamId') ?? '');
      return send(undefined, 204);
    }
    if (p === '/Videos/ActiveEncodings' || p.startsWith('/Sessions/')) return send(undefined, 204);
    if (/\/videos\/[0-9a-f]{32}\/master\.m3u8$/.test(p)) return send('#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=1\nmain.m3u8?api_key=hemmelig\n', 200, 'application/vnd.apple.mpegurl');
    send({ message: 'nope' }, 404);
  });
});

let app: FastifyInstance;
let admin = '';
let viewer = '';
let kid = '';
let base = '';
const req = async (method: string, url: string, body?: unknown, tok: string | null = admin) => {
  const res = await app.inject({ method: method as any, url, payload: body as any, headers: tok ? { authorization: `Bearer ${tok}` } : {} });
  let parsed: any = null;
  try {
    parsed = res.body ? JSON.parse(res.body) : null;
  } catch {
    /* text */
  }
  return { status: res.statusCode, body: parsed, raw: res.body, headers: res.headers };
};

describe('API and Jellyfin', () => {
  before(async () => {
    await new Promise<void>((r) => jellyfin.listen(0, '127.0.0.1', r));
    base = `http://127.0.0.1:${(jellyfin.address() as AddressInfo).port}`;
    const { updateSettings } = await import('../src/settings.js');
    updateSettings({ engineMode: 'jellyfin', jellyfinManaged: false });
    const { engineState } = await import('../src/engine/state.js');
    const { setTarget } = await import('../src/engine/jellyfin/client.js');
    Object.assign(engineState, { ready: true, serverId: 'srv1', version: '10.11.11', managed: false, startedAt: null });
    setTarget({ url: base, apiKey: 'jf-key' });
    const { createUser, issueToken, userFromToken, tokenFromRequest } = await import('../src/auth.js');
    const { run } = await import('../src/db.js');
    const { HttpError } = await import('../src/util/misc.js');
    admin = issueToken(createUser('admin', 'passord', true), 'Chrome', 'web');
    viewer = issueToken(createUser('seer', 'passord', false), 'Chrome', 'web');
    const kidId = createUser('barn', 'passord', false);
    run('UPDATE users SET is_kid = 1 WHERE id = ?', kidId);
    kid = issueToken(kidId, 'Chrome', 'web');
    const Fastify = (await import('fastify')).default;
    const { LIVETV_PUBLIC, default: livetvRoutes } = await import('../src/routes/livetv.js');
    app = Fastify();
    app.decorateRequest('user', null as any);
    app.addHook('onRequest', async (r) => {
      const u = userFromToken(tokenFromRequest(r));
      if (u) r.user = u;
      else if (!r.url.startsWith('/api/engine/s/') && !LIVETV_PUBLIC.test(r.url.split('?')[0]!)) throw new HttpError(401, 'Ikke innlogget');
    });
    app.setErrorHandler((err: any, _r, reply) => {
      reply.code(err instanceof HttpError ? err.statusCode : (err.statusCode ?? 500)).send({ error: err.message });
    });
    const { installInterceptor } = await import('../src/engine/router.js');
    const { registerPlayback } = await import('../src/engine/jellyfin/playback.js');
    installInterceptor(app);
    registerPlayback(app);
    await app.register(livetvRoutes);
    await app.ready();
  });

  after(async () => {
    await app.close();
    jellyfin.close();
  });

  test('no channels yet: empty list, system can hide «Direkte-TV»', async () => {
    const r = await req('GET', '/api/livetv/channels', undefined, viewer);
    assert.equal(r.status, 200);
    assert.deepEqual(r.body, []);
  });

  test('admin only', async () => {
    assert.equal((await req('GET', '/api/admin/livetv', undefined, viewer)).status, 403);
    assert.equal((await req('POST', '/api/admin/livetv/presets', { presetIds: ['nrk1'] }, viewer)).status, 403);
    assert.equal((await req('GET', '/api/admin/livetv/presets', undefined, null)).status, 401);
  });

  test('preset picker lists groups with legal notes; unknown presets are refused', async () => {
    const r = await req('GET', '/api/admin/livetv/presets');
    assert.equal(r.status, 200);
    assert.deepEqual(r.body.groups.map((g: any) => g.id), ['no', 'se', 'dk', 'int', 'pluto']);
    const nrk1 = r.body.groups[0].channels.find((c: any) => c.id === 'nrk1');
    assert.equal(nrk1.geoLabel, 'bare i Norge');
    assert.ok(nrk1.termsNote && nrk1.sourceUrl.startsWith('https://tv.nrk.no/'));
    assert.ok(r.body.notAvailable.some((n: any) => n.name === 'CNN'));
    assert.equal((await req('POST', '/api/admin/livetv/presets', { presetIds: ['cnn'] })).status, 400);
    assert.equal((await req('POST', '/api/admin/livetv/presets', { presetIds: [] })).status, 400);
  });

  test('adding presets keeps the suggested numbers; the M3U feed needs the key', async () => {
    const r = await req('POST', '/api/admin/livetv/presets', { presetIds: ['nrk1', 'nrksuper', 'dw-en'] });
    assert.equal(r.status, 200, r.raw);
    const nums = Object.fromEntries(r.body.channels.map((c: any) => [c.id, c.number]));
    assert.deepEqual(nums, { nrk1: 1, nrksuper: 4, 'dw-en': 31 });
    assert.equal((await req('GET', '/api/livetv/feed/presets.m3u?k=feil', undefined, null)).status, 404);
    const { feedKey } = await import('../src/livetv/store.js');
    const m3u = await req('GET', `/api/livetv/feed/presets.m3u?k=${feedKey()}`, undefined, null);
    assert.equal(m3u.status, 200);
    const list = parseM3u(m3u.raw);
    assert.deepEqual(list.map((c) => [c.tvgId, c.number]), [['skjold.nrk1', 1], ['skjold.nrksuper', 4], ['skjold.dw-en', 31]]);
    assert.ok(list.every((c) => c.url.includes('/api/livetv/feed/ch/') && c.url.endsWith(`.m3u8?k=${encodeURIComponent(feedKey())}`)));
  });

  test('channel validation: number range, duplicates (409), unknown channel', async () => {
    assert.equal((await req('PATCH', '/api/admin/livetv/channels/nrk1', { number: 0 })).status, 400);
    assert.equal((await req('PATCH', '/api/admin/livetv/channels/nrk1', { number: 'abc' })).status, 400);
    assert.equal((await req('PATCH', '/api/admin/livetv/channels/nrk1', { number: 4 })).status, 409);
    assert.equal((await req('PATCH', '/api/admin/livetv/channels/finnes-ikke', { enabled: false })).status, 404);
    const ok = await req('PATCH', '/api/admin/livetv/channels/dw-en', { number: 30, enabled: false });
    assert.equal(ok.status, 200);
    assert.deepEqual(ok.body.channels.find((c: any) => c.id === 'dw-en'), { ...ok.body.channels.find((c: any) => c.id === 'dw-en'), number: 30, enabled: false });
  });

  test('own source: URL / user agent validation, then the M3U is imported', async () => {
    const bad = [
      [{ name: 'X', m3uUrl: 'ftp://tv.eksempel.no/liste.m3u' }, /http/],
      [{ name: 'X', m3uUrl: 'ikke en adresse' }, /gyldig/],
      [{ name: '', m3uUrl: `${base}/liste.m3u` }, /Navn/],
      [{ name: 'X', m3uUrl: `${base}/liste.m3u`, userAgent: 'a\nb' }, /Brukeragent/],
      [{ name: 'X', m3uUrl: `${base}/liste.m3u`, xmltvUrl: `${base}/ikke.xml` }, /XMLTV/],
      [{ name: 'X', m3uUrl: `${base}/finnes-ikke.m3u` }, /svarte 404/],
    ] as const;
    for (const [body, re] of bad) {
      const r = await req('POST', '/api/admin/livetv/sources', body);
      assert.ok(r.status >= 400 && r.status < 600, JSON.stringify(body));
      assert.match(r.body.error, re);
    }
    const r = await req('POST', '/api/admin/livetv/sources', { name: 'Lokal', m3uUrl: `${base}/liste.m3u`, xmltvUrl: `${base}/epg.xml`, userAgent: 'SkjoldTest/1' });
    assert.equal(r.status, 200, r.raw);
    const src = r.body.sources.find((s: any) => s.kind === 'm3u');
    assert.equal(src.channelCount, 2);
    const own = r.body.channels.filter((c: any) => c.sourceId === src.id);
    // tvg-chno 1 is taken by NRK1 → next free number; the channel without a number starts at 100
    assert.deepEqual(own.map((c: any) => [c.name, c.number]).sort(), [['Lokal En', 2], ['Lokal To', 100]]);
    // reload keeps numbers and on/off; a channel that left the playlist is removed
    await req('PATCH', `/api/admin/livetv/channels/${own.find((c: any) => c.name === 'Lokal En').id}`, { number: 50 });
    m3uBody = '#EXTM3U\n#EXTINF:-1 tvg-id="lokal.en" tvg-chno="1",Lokal En\nhttp://192.168.1.20/en.m3u8\n';
    const re = await req('POST', `/api/admin/livetv/sources/${src.id}/reload`);
    assert.equal(re.status, 200, re.raw);
    assert.deepEqual(re.body.channels.filter((c: any) => c.sourceId === src.id).map((c: any) => [c.name, c.number]), [['Lokal En', 50]]);
    assert.equal((await req('DELETE', `/api/admin/livetv/channels/${own[0].id}`)).status, 400);
  });

  test('settings: internal address must be http(s); SVT key without spaces', async () => {
    assert.equal((await req('PATCH', '/api/admin/livetv/settings', { internalUrl: 'javascript:alert(1)' })).status, 400);
    assert.equal((await req('PATCH', '/api/admin/livetv/settings', { svtApiKey: 'med mellomrom' })).status, 400);
    const r = await req('PATCH', '/api/admin/livetv/settings', { internalUrl: 'http://192.168.1.20:7979/' });
    assert.equal(r.status, 200);
    assert.equal(r.body.settings.internalUrl, 'http://192.168.1.20:7979');
    await req('PATCH', '/api/admin/livetv/settings', { internalUrl: '' });
  });

  test('refresh: one Jellyfin M3U tuner + XMLTV listing per source, guide task started; stale Skjold tuners removed', async () => {
    hosts.push({ Id: 'gammel', Type: 'm3u', Url: 'http://127.0.0.1:7979/api/livetv/feed/borte.m3u?k=x' }, { Id: 'annen', Type: 'hdhomerun', Url: 'http://192.168.1.20' });
    const r = await req('POST', '/api/admin/livetv/refresh');
    assert.equal(r.status, 200, r.raw);
    assert.equal(r.body.tuners, 2);
    assert.equal(r.body.listings, 2);
    assert.deepEqual(hosts.map((h) => h.Id).sort(), ['annen', 'tuner3', 'tuner4'].sort());
    const preset = hosts.find((h) => String(h.Url).includes('/feed/presets.m3u'));
    assert.equal(preset.Type, 'm3u');
    assert.equal(preset.FriendlyName, 'Skjold: Ferdige kanaler');
    assert.ok(preset.Url.startsWith('http://127.0.0.1:'));
    const own = hosts.find((h) => h.FriendlyName === 'Skjold: Lokal');
    assert.equal(own.UserAgent, 'SkjoldTest/1');
    const presetListing = providers.find((p) => String(p.Path).includes('/feed/presets.xml'));
    assert.equal(presetListing.Type, 'xmltv');
    assert.deepEqual(presetListing.EnabledTuners, [preset.Id]);
    assert.equal(presetListing.EnableAllTuners, false);
    assert.equal(providers.find((p) => p.Path === `${base}/epg.xml`).EnabledTuners[0], own.Id);
    assert.ok(taskRuns.includes('task-guide'));
    // the guide status was written (DW has no guide → placeholders; NRK may fail without network)
    assert.ok(r.body.overview.status.guide.updatedAt);
    // a second sync changes nothing
    const before = JSON.stringify([hosts, providers]);
    await req('POST', '/api/admin/livetv/refresh');
    assert.equal(JSON.stringify([hosts, providers]), before);
  });

  test('XMLTV feed: channels with number as display name, placeholders for channels without a guide', async () => {
    const { feedKey } = await import('../src/livetv/store.js');
    const r = await req('GET', `/api/livetv/feed/presets.xml?k=${feedKey()}`, undefined, null);
    assert.equal(r.status, 200);
    const x = parseXmltv(r.raw);
    assert.deepEqual(x.channels.find((c) => c.id === 'skjold.nrk1')!.names, ['NRK1', '1']);
    assert.ok(!x.channels.some((c) => c.id === 'skjold.dw-en')); // turned off above
    assert.ok(x.programmes.length > 0);
  });

  test('channels: Skjold numbers, now/next, colours and geo labels; other tuners hidden; kids only see kids channels', async () => {
    const r = await req('GET', '/api/livetv/channels', undefined, viewer);
    assert.equal(r.status, 200, r.raw);
    assert.deepEqual(r.body.map((c: any) => [c.number, c.name]), [[1, 'NRK1'], [4, 'NRK Super']]);
    const nrk1 = r.body[0];
    assert.equal(nrk1.now.title, 'Dagsrevyen');
    assert.equal(nrk1.next.title, 'Debatten');
    assert.equal(nrk1.geoLabel, 'bare i Norge');
    assert.equal(nrk1.logoUrl, `/api/livetv/images/${CH1}?tag=tag1`);
    assert.equal(r.body[1].now.placeholder, true);
    const k = await req('GET', '/api/livetv/channels', undefined, kid);
    assert.deepEqual(k.body.map((c: any) => c.name), ['NRK Super']);
  });

  test('guide: window validation and programmes for the visible channels', async () => {
    assert.equal((await req('GET', '/api/livetv/guide?from=igår', undefined, viewer)).status, 400);
    assert.equal((await req('GET', `/api/livetv/guide?from=${iso(T0)}&to=${iso(T0 - 1)}`, undefined, viewer)).status, 400);
    assert.equal((await req('GET', `/api/livetv/guide?from=${iso(T0)}&to=${iso(T0 + 60 * 3600_000)}`, undefined, viewer)).status, 400);
    const r = await req('GET', `/api/livetv/guide?from=${iso(T0 - 3600_000)}&to=${iso(T0 + 3 * 3600_000)}`, undefined, viewer);
    assert.equal(r.status, 200, r.raw);
    assert.equal(r.body.channels.length, 2);
    assert.deepEqual(r.body.programs.map((p: any) => p.title).sort(), ['Dagsrevyen', 'Debatten', 'NRK Super – direkte']);
    const only = await req('GET', `/api/livetv/guide?channelIds=${CH2}`, undefined, viewer);
    assert.deepEqual(only.body.programs.map((p: any) => p.channelId), [CH2]);
    const kidGuide = await req('GET', `/api/livetv/guide?channelIds=${CH1}`, undefined, kid);
    assert.deepEqual(kidGuide.body.programs, []);
  });

  test('programme detail with its channel', async () => {
    const r = await req('GET', `/api/livetv/programs/${id(201)}`, undefined, viewer);
    assert.equal(r.status, 200, r.raw);
    assert.equal(r.body.title, 'Dagsrevyen');
    assert.equal(r.body.isNews, true);
    assert.equal(r.body.channel.name, 'NRK1');
    assert.equal((await req('GET', `/api/livetv/programs/${id(201)}`, undefined, kid)).status, 404);
  });

  test('playback: Jellyfin opens the live stream (HLS, no direct play), the proxy hides the key, stop closes the stream', async () => {
    const r = await req('POST', `/api/livetv/channels/${CH1}/playback`, { quality: 'original' }, viewer);
    assert.equal(r.status, 200, r.raw);
    const b = playbackBodies.at(-1);
    assert.equal(b.AutoOpenLiveStream, true);
    assert.equal(b.EnableDirectPlay, false);
    assert.equal(r.body.live, true);
    assert.equal(r.body.method, 'remux');
    assert.ok(r.body.url.startsWith(`/api/engine/s/${r.body.sessionId}/videos/${CH1}/master.m3u8`));
    assert.ok(!/api_key/.test(r.body.url));
    const pl = await req('GET', r.body.url, undefined, null);
    assert.equal(pl.status, 200, pl.raw);
    assert.ok(pl.raw.includes('main.m3u8') && !pl.raw.includes('hemmelig'));
    const stop = await req('DELETE', `/api/hls/${r.body.sessionId}`, undefined, viewer);
    assert.equal(stop.status, 200);
    await new Promise((res) => setTimeout(res, 100));
    assert.ok(closed.includes('live-1'));
    assert.equal((await req('POST', `/api/livetv/channels/${CH9}/playback`, {}, viewer)).status, 404);
    assert.equal((await req('POST', `/api/livetv/channels/${CH1}/playback`, {}, kid)).status, 404);
  });

  test('deleting a source removes its tuner and listing from Jellyfin', async () => {
    const ov = await req('GET', '/api/admin/livetv');
    const src = ov.body.sources.find((s: any) => s.kind === 'm3u');
    const r = await req('DELETE', `/api/admin/livetv/sources/${src.id}`);
    assert.equal(r.status, 200, r.raw);
    assert.ok(!hosts.some((h) => h.FriendlyName === 'Skjold: Lokal'));
    assert.ok(!providers.some((p) => p.Path === `${base}/epg.xml`));
    assert.ok(hosts.some((h) => h.Id === 'annen'));
  });
});

test('singleVariantPlaylist: one H.264 variant up to 6 Mbit/s and one (Nordic) audio track', () => {
  const master = [
    '#EXTM3U',
    '#EXT-X-VERSION:6',
    '#EXT-X-INDEPENDENT-SEGMENTS',
    '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="aud",NAME="English",LANGUAGE="en",DEFAULT=YES,AUTOSELECT=YES,URI="a-en.m3u8"',
    '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="aud",NAME="Norsk",LANGUAGE="nor",DEFAULT=NO,AUTOSELECT=NO,URI="a-no.m3u8"',
    '#EXT-X-MEDIA:TYPE=SUBTITLES,GROUP-ID="sub",NAME="Norsk",LANGUAGE="nor",URI="s.m3u8"',
    '#EXT-X-STREAM-INF:BANDWIDTH=64000,CODECS="mp4a.40.2",AUDIO="aud"',
    'audio-only.m3u8',
    '#EXT-X-STREAM-INF:BANDWIDTH=1200000,RESOLUTION=640x360,CODECS="avc1.4d401e,mp4a.40.2",AUDIO="aud",SUBTITLES="sub"',
    'v360.m3u8',
    '#EXT-X-STREAM-INF:BANDWIDTH=5500000,RESOLUTION=1920x1080,CODECS="avc1.640028,mp4a.40.2",AUDIO="aud",SUBTITLES="sub"',
    'v1080.m3u8',
    '#EXT-X-STREAM-INF:BANDWIDTH=12000000,RESOLUTION=3840x2160,CODECS="hvc1.2.4.L150,mp4a.40.2",AUDIO="aud"',
    'v2160-hevc.m3u8',
    '#EXT-X-I-FRAME-STREAM-INF:BANDWIDTH=200000,URI="iframe.m3u8"',
  ].join('\n');
  const out = singleVariantPlaylist(master);
  const lines = out.split('\n').filter(Boolean);
  assert.deepEqual(lines.filter((l) => !l.startsWith('#')), ['v1080.m3u8']);
  const media = lines.filter((l) => l.startsWith('#EXT-X-MEDIA'));
  assert.equal(media.length, 1);
  assert.match(media[0]!, /LANGUAGE="nor"/);
  assert.match(media[0]!, /DEFAULT=YES/);
  assert.ok(!out.includes('I-FRAME'));
  // A media playlist (no variants) is left alone
  const media1 = '#EXTM3U\n#EXT-X-TARGETDURATION:6\n#EXTINF:6,\nseg1.ts\n';
  assert.equal(singleVariantPlaylist(media1), media1);
  // Muxed audio (no AUDIO group): just the variant
  const muxed = '#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=2500000,RESOLUTION=1280x720\nhd.m3u8\n#EXT-X-STREAM-INF:BANDWIDTH=900000,RESOLUTION=640x360\nsd.m3u8\n';
  assert.deepEqual(singleVariantPlaylist(muxed).split('\n').filter((l) => l && !l.startsWith('#')), ['hd.m3u8']);
});

test('Free-TV: names without the list marks, YouTube pages left out, one source per country', async () => {
  const { cleanChannel, freeTvSource, freeTvCountry, FREE_TV_COUNTRIES } = await import('../src/livetv/freetv.js');
  assert.equal(cleanChannel({ name: 'NRK1 Ⓖ', url: 'https://nrk.eksempel.no/nrk1.m3u8' })!.name, 'NRK1');
  assert.equal(cleanChannel({ name: 'BBC Scotland Ⓢ Ⓖ', url: 'https://bbc.eksempel.no/s.m3u8' })!.name, 'BBC Scotland');
  assert.equal(cleanChannel({ name: 'Kanal 10 Ⓨ', url: 'https://www.youtube.com/watch?v=abc' }), null);
  assert.equal(cleanChannel({ name: 'Y', url: 'https://youtu.be/abc' }), null);
  const no = freeTvSource(freeTvCountry('no')!);
  assert.equal(no.name, 'Free-TV – Norge');
  assert.match(no.m3uUrl, /\/playlists\/playlist_norway\.m3u8$/);
  assert.match(no.xmltvUrl!, /NO1\.xml\.gz$/);
  assert.equal(freeTvSource(freeTvCountry('is')!).xmltvUrl, null);
  assert.equal(new Set(FREE_TV_COUNTRIES.map((c) => c.id)).size, FREE_TV_COUNTRIES.length);
});

test('NRK: the muxed stream is used first, the API only when it does not answer', async () => {
  const nrk1 = PRESETS.find((p) => p.id === 'nrk1')!;
  forgetResolved();
  const asked: string[] = [];
  const url = await resolveStream(nrk1, async (u) => {
    asked.push(u);
    return { status: 200, json: null };
  });
  assert.equal(url, 'https://nrk-live-no.akamaized.net/nrk1/muxed.m3u8');
  assert.deepEqual(asked, [url]);
  forgetResolved();
  const url2 = await resolveStream(nrk1, async (u) =>
    u.includes('muxed') ? { status: 403, json: null } : { status: 200, json: { playable: { assets: [{ url: 'https://nrk.eksempel.no/nrk1.m3u8', format: 'HLS' }] } } },
  );
  assert.equal(url2, 'https://nrk.eksempel.no/nrk1.m3u8');
  forgetResolved();
});

test('singleVariantPlaylist (NRK): aldri en ren lydvariant, helst lyd i samme spor, avc3 er H.264', () => {
  // Uten RESOLUTION og med avc3: den gamle utvelgelsen kunne ende på lydvarianten (den eneste under 6 Mbit/s)
  const noRes = [
    '#EXTM3U',
    '#EXT-X-STREAM-INF:BANDWIDTH=96000,CODECS="mp4a.40.2"',
    'audio.m3u8',
    '#EXT-X-STREAM-INF:BANDWIDTH=7000000,CODECS="avc3.640028,mp4a.40.2"',
    'v1080.m3u8',
    '#EXT-X-STREAM-INF:BANDWIDTH=6500000,CODECS="avc3.64001f,mp4a.40.2"',
    'v720.m3u8',
  ].join('\n');
  assert.deepEqual(singleVariantPlaylist(noRes).split('\n').filter((l) => l && !l.startsWith('#')), ['v720.m3u8']);
  // Lyd i eget spor (to spillelister for ffmpeg) vs. lyd i varianten: varianten med lyden i seg velges
  const mixed = [
    '#EXTM3U',
    '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="aac",NAME="Norsk",LANGUAGE="nor",DEFAULT=YES,URI="a.m3u8"',
    '#EXT-X-MEDIA:TYPE=SUBTITLES,GROUP-ID="sub",NAME="Norsk",LANGUAGE="nor",URI="s.m3u8"',
    '#EXT-X-STREAM-INF:BANDWIDTH=5000000,RESOLUTION=1280x720,CODECS="avc1.64001f,mp4a.40.2",AUDIO="aac",SUBTITLES="sub"',
    'split.m3u8',
    '#EXT-X-STREAM-INF:BANDWIDTH=4000000,RESOLUTION=1280x720,CODECS="avc1.64001f,mp4a.40.2",SUBTITLES="sub"',
    'muxed.m3u8',
  ].join('\n');
  const out = singleVariantPlaylist(mixed);
  assert.deepEqual(out.split('\n').filter((l) => l && !l.startsWith('#')), ['muxed.m3u8']);
  assert.ok(!out.includes('#EXT-X-MEDIA'));
  assert.ok(!out.includes('SUBTITLES='), 'undertekstgruppen er fjernet, så varianten viser ikke til den');
  // Bare lydvarianter: ingenting å velge – listen gis videre urørt
  const audioOnly = '#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=96000,CODECS="mp4a.40.2"\na.m3u8\n';
  assert.equal(singleVariantPlaylist(audioOnly), audioOnly);
});

/** Minste MPEG-TS med PAT og PMT (strømtypene i PMT). */
function tsWith(streamTypes: number[]): Buffer {
  const pkt = (pid: number, payload: number[]) => {
    const b = Buffer.alloc(188, 0xff);
    b[0] = 0x47;
    b[1] = 0x40 | (pid >> 8);
    b[2] = pid & 0xff;
    b[3] = 0x10;
    Buffer.from([0, ...payload]).copy(b, 4);
    return b;
  };
  const pat = [0x00, 0xb0, 13, 0, 1, 0xc1, 0, 0, 0, 1, 0xe1, 0x00, 0, 0, 0, 0];
  const es = streamTypes.flatMap((t, i) => [t, 0xe1, 0x01 + i, 0xf0, 0]);
  const pmt = [0x02, 0xb0, 13 + es.length, 0, 1, 0xc1, 0, 0, 0xe1, 0x01, 0xf0, 0, ...es, 0, 0, 0, 0];
  return Buffer.concat([pkt(0, pat), pkt(0x100, pmt), pkt(0x101, [])]);
}

test('Test kanalen: segmentene leses (MPEG-TS PAT/PMT, fMP4 init) og bildespor oppdages', async () => {
  const { inspectSegment, parseMediaPlaylist } = await import('../src/livetv/diagnose.js');
  assert.deepEqual(inspectSegment(tsWith([0x1b, 0x0f])), { format: 'ts', video: 'h264', audio: ['aac'], encrypted: false });
  assert.deepEqual(inspectSegment(tsWith([0x0f])), { format: 'ts', video: null, audio: ['aac'], encrypted: false });
  assert.equal(inspectSegment(tsWith([0xdb, 0xcf])).encrypted, true);
  const init = Buffer.concat([Buffer.from('\0\0\0\x18ftypiso6'), Buffer.alloc(8), Buffer.from('\0\0\0\x21hdlr\0\0\0\0\0\0\0\0vide'), Buffer.from('avc1....mp4a', 'latin1')]);
  const i = inspectSegment(init);
  assert.equal(i.format, 'fmp4');
  assert.equal(i.video, 'h264');
  assert.deepEqual(i.audio, ['aac']);
  const m = parseMediaPlaylist('#EXTM3U\n#EXT-X-TARGETDURATION:6\n#EXT-X-KEY:METHOD=SAMPLE-AES,URI="skd://x",KEYFORMAT="com.apple.streamingkeydelivery"\n#EXTINF:6,\ns1.ts\n', 'https://cdn.eksempel.no/a/v.m3u8');
  assert.equal(m.drm, true);
  assert.deepEqual(m.segments, ['https://cdn.eksempel.no/a/s1.ts']);
  assert.equal(parseMediaPlaylist('#EXTM3U\n#EXT-X-KEY:METHOD=AES-128,URI="k"\n#EXTINF:6,\ns.ts\n', 'https://x.no/v.m3u8').drm, false);
});

test('Test kanalen: hele veien fra hovedlisten til segmentet, med konklusjon', async () => {
  const { diagnoseStream } = await import('../src/livetv/diagnose.js');
  const master = '#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=96000,CODECS="mp4a.40.2"\naudio/a.m3u8\n#EXT-X-STREAM-INF:BANDWIDTH=3500000,RESOLUTION=1280x720,CODECS="avc1.64001f,mp4a.40.2"\nv720/v.m3u8\n';
  const media = '#EXTM3U\n#EXT-X-TARGETDURATION:6\n#EXTINF:6,\nseg1.ts\n#EXTINF:6,\nseg2.ts\n';
  const site = (segment: Buffer, variantStatus = 200) => async (url: string) => {
    const p = new URL(url).pathname;
    const body = p.endsWith('master.m3u8') ? Buffer.from(master) : p.endsWith('/v.m3u8') ? Buffer.from(media) : segment;
    return { status: p.endsWith('/v.m3u8') ? variantStatus : 200, url, type: '', body };
  };
  const good = await diagnoseStream('https://nrk.eksempel.no/nrk1/master.m3u8?token=hemmelig', { source: 'NRK muxed', fetcher: site(tsWith([0x1b, 0x0f])) });
  assert.equal(good.ok, true);
  assert.equal(good.hasVideo, true);
  assert.equal(good.address, 'https://nrk.eksempel.no/nrk1/master.m3u8', 'nøkkelen vises ikke');
  assert.deepEqual(good.variants.map((v) => v.chosen), [false, true]);
  assert.match(good.steps.find((s) => s.label === 'Valgt variant')!.detail, /1280x720, 3,5 Mbit\/s, avc1\.64001f, mp4a\.40\.2, lyd i samme spor/);
  assert.match(good.verdict, /bilde \(h264\) og lyd/);

  const noVideo = await diagnoseStream('https://nrk.eksempel.no/nrk1/master.m3u8', { source: 'NRK psapi', fetcher: site(tsWith([0x0f])) });
  assert.equal(noVideo.ok, false);
  assert.equal(noVideo.hasVideo, false);
  assert.match(noVideo.verdict, /ikke noe bildespor/);

  const blocked = await diagnoseStream('https://nrk.eksempel.no/nrk1/master.m3u8', { source: 'NRK psapi', fetcher: site(tsWith([0x1b]), 403) });
  assert.equal(blocked.ok, false);
  assert.match(blocked.steps.at(-1)!.detail, /svarte 403/);
});

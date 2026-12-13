// Kjør: node --experimental-strip-types --test test/*.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LokalLyrion, delOpp, isLan, lanId, parseLanId, spillerAv, utgangerPaNettet } from '../src/cast/lanLogikk.ts';
import type { Output } from '../src/types.ts';

// Utganger på nettet appen er på: falsk nett (fetch) med en Skjold-enhet og en Lyrion.
function falskNett(spillere: unknown[], skjold: Record<string, unknown> = {}) {
  const kall: { url: string; params?: unknown }[] = [];
  const fetchImpl = async (url: string, init?: { body?: string }) => {
    const params = init?.body ? JSON.parse(init.body).params : undefined;
    kall.push({ url, params });
    const u = new URL(url);
    const svar = (b: unknown) => ({ ok: true, status: 200, json: async () => b });
    if (u.pathname === '/jsonrpc.js' && u.host === '192.168.1.20:9000') {
      const cmd = params[1] as string[];
      if (cmd[0] === 'players') return svar({ result: { players_loop: spillere } });
      if (cmd[0] === 'status') return svar({ result: { mode: 'play', time: 5, duration: 200, playlist_cur_index: '0', 'mixer volume': 30, playlist_tracks: 0 } });
      return svar({ result: {} });
    }
    if (u.pathname === '/api/status' && skjold[u.host]) return svar(skjold[u.host]);
    throw new TypeError('fetch failed');
  };
  return { fetchImpl, kall };
}

test('id for utganger på dette nettet', () => {
  const id = lanId('http://192.168.1.20:9000', 'aa:bb:cc:00:00:01');
  assert.equal(id, 'lan:http://192.168.1.20:9000#aa:bb:cc:00:00:01');
  assert.ok(isLan(id));
  assert.deepEqual(parseLanId(id), { lyrion: 'http://192.168.1.20:9000', player: 'aa:bb:cc:00:00:01' });
  assert.equal(parseLanId('lan:tull'), null);
  assert.equal(parseLanId('lms:aa'), null);
  assert.equal(spillerAv('lms:AA:BB'), 'aa:bb');
});

test('finner Skjold-enheten (mDNS), Lyrion den bruker, og spillerne der', async () => {
  const { fetchImpl } = falskNett([
    { playerid: 'aa:bb:cc:00:00:01', name: 'squeezelite', ip: '192.168.1.30:41234', connected: 1 },
    { playerid: '00:04:20:12:34:56', name: 'Kjøkken', modelname: 'Squeezebox Radio', ip: '192.168.1.31:3483', connected: 1, isplaying: 1 },
  ], { '192.168.1.30:8765': { name: 'Stue', product: 's1', lyrion_player: 'AA:BB:CC:00:00:01', lyrion_server: '192.168.1.20:9000' } });
  const outs = await utgangerPaNettet(fetchImpl, [{ type: '_kipultamp._tcp', name: 'Stue', host: '192.168.1.30', port: 8765, txt: { product: 's1' } }], [], 200);
  assert.equal(outs.length, 2);
  assert.deepEqual(outs[0], { id: 'lan:http://192.168.1.20:9000#aa:bb:cc:00:00:01', name: 'Stue', kind: 'skjold', product: 's1', model: undefined, connected: true, playing: false, room: 'Stue', lan: true });
  assert.equal(outs[1].kind, 'squeezebox');
  assert.equal(outs[1].playing, true);
});

test('Lyrion fra UDP og mDNS uten Skjold-enheter, og ingenting når ingen svarer', async () => {
  const { fetchImpl } = falskNett([{ playerid: 'aa:bb:cc:00:00:09', name: 'Skjold Røst Bad', connected: 1 }]);
  const outs = await utgangerPaNettet(fetchImpl, [{ type: '_slimhttp._tcp', name: 'Lyrion', host: '192.168.1.20', port: 9000 }], [{ host: '192.168.1.20', port: 9000 }], 200);
  assert.equal(outs.length, 1); // samme Lyrion fra begge: én gang
  assert.equal(outs[0].product, 'rost');
  assert.deepEqual(await utgangerPaNettet(fetchImpl, [], [{ host: '192.168.1.99', port: 9000 }], 200), []);
});

test('hjemme: de samme spillerne står bare under «Hjemme»', () => {
  const o = (id: string): Output => ({ id, name: id, kind: 'skjold', connected: true, playing: false });
  const r = delOpp([o('lms:aa:bb:cc:00:00:01')], [o('lan:http://192.168.1.20:9000#aa:bb:cc:00:00:01'), o('lan:http://192.168.1.20:9000#aa:bb:cc:00:00:02')]);
  assert.deepEqual(r.lokale.map((x) => x.id), ['lan:http://192.168.1.20:9000#aa:bb:cc:00:00:02']);
  assert.equal(r.hjemme.length, 1);
});

test('styrer Lyrion på dette nettet direkte: spill, volum, status og koble fra', async () => {
  const { fetchImpl, kall } = falskNett([]);
  const l = new LokalLyrion(fetchImpl);
  const id = lanId('http://192.168.1.20:9000', 'aa:bb:cc:00:00:01');
  await l.playQueue(id, [{ url: 'https://musikk.eksempel.no/api/stream/x?t=lyd', title: 'Sang' }]);
  const cmds = kall.map((k) => (k.params as [string, string[]])[1]);
  assert.deepEqual(cmds[0].slice(0, 1), ['status']);
  assert.deepEqual(cmds[1], ['playlist', 'play', 'https://musikk.eksempel.no/api/stream/x?t=lyd', 'Sang']);
  await l.control(id, 'volume', 55);
  assert.deepEqual((kall.at(-1)!.params as [string, string[]])[1], ['mixer', 'volume', '55']);
  assert.deepEqual(await l.status(id), { playing: true, positionSec: 5, durationSec: 200, index: 0, volume: 30 });
  await l.control(id, 'release');
  assert.deepEqual((kall.at(-1)!.params as [string, string[]])[1], ['playlist', 'clear']);
});

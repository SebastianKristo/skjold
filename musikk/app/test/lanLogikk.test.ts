// Kjør: node --experimental-strip-types --test test/*.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lesSpilleko, medHuskedeRom, LokalLyrion, delOpp, isLan, lanId, parseLanId, spillerAv, utgangerPaNettet } from '../src/cast/lanLogikk.ts';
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
      if (cmd[0] === 'status') return svar({ result: { mode: 'play', time: Math.min(5, kall.length), duration: 200, playlist_cur_index: '0', 'mixer volume': 30, playlist_tracks: 0, playlist_loop: [{ title: 'Nordlys', artist: 'Eira' }] } });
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
  const l = new LokalLyrion(fetchImpl, async () => {});
  const id = lanId('http://192.168.1.20:9000', 'aa:bb:cc:00:00:01');
  await l.playQueue(id, [{ url: 'https://musikk.eksempel.no/api/stream/x?t=lyd', title: 'Sang' }]);
  const cmds = kall.map((k) => (k.params as [string, string[]])[1]);
  assert.deepEqual(cmds[0].slice(0, 1), ['status']);
  assert.deepEqual(cmds[1], ['playlist', 'play', 'https://musikk.eksempel.no/api/stream/x?t=lyd', 'Sang']);
  await l.control(id, 'volume', 55);
  assert.deepEqual((kall.at(-1)!.params as [string, string[]])[1], ['mixer', 'volume', '55']);
  assert.deepEqual(await l.status(id), { playing: true, positionSec: 5, durationSec: 200, index: 0, volume: 30, title: 'Nordlys', artist: 'Eira' });
  await l.control(id, 'release');
  assert.deepEqual((kall.at(-1)!.params as [string, string[]])[1], ['playlist', 'clear']);
});

test('TestFlight tillater Bonjour for Skjold, Lyrion og Chromecast', async () => {
  const { readFile } = await import('node:fs/promises');
  const plist = await readFile(new URL('../ios/SkjoldKlang/Info.plist', import.meta.url), 'utf8');
  const liste = plist.match(/<key>NSBonjourServices<\/key>\s*<array>([\s\S]*?)<\/array>/)?.[1];
  for (const type of ['_kipultamp._tcp', '_slimhttp._tcp', '_googlecast._tcp', '_CC1AD845._googlecast._tcp']) {
    assert.ok(liste?.includes(`<string>${type}</string>`), type);
  }
});

test('på hytta kan Skjold formidle både spillersøk og avspilling når Lyrion ikke svarer direkte', async () => {
  const player = 'aa:bb:cc:00:00:12';
  const bro = 'http://hytte.local:8765/api/lms/rpc';
  const kommandoer: string[][] = [];
  const nett = async (url: string, init?: { body?: string }) => {
    const svar = (j: unknown) => ({ ok: true, status: 200, json: async () => j });
    if (url.endsWith('/api/status')) return svar({ name: 'Hyttestue', product: 's1', lyrion_player: player, lyrion_server: 'lyrion.local:9000' });
    if (url !== bro) throw new Error('Ikke tilgjengelig');
    const { cmd, player: id } = JSON.parse(init!.body!);
    kommandoer.push([id, ...cmd]);
    return svar({ result: cmd[0] === 'players' ? { players_loop: [{ playerid: player, connected: 1 }] } : { mode: 'play', time: kommandoer.length } });
  };
  const ut = await utgangerPaNettet(nett, [{ type: '_kipultamp._tcp', name: 'Skjold', host: 'hytte.local', port: 8765 }], []);
  assert.equal(ut.length, 1);
  assert.equal(ut[0].name, 'Hyttestue');
  assert.equal(ut[0].id, lanId(bro, player));
  const lokal = new LokalLyrion(nett, async () => {});
  await lokal.playQueue(ut[0].id, [{ url: 'https://musikk.example.org/lyd', title: 'Sang' }]);
  assert.deepEqual(kommandoer[0], ['', 'players', 0, 100]);
  assert.deepEqual(kommandoer[2], [player, 'playlist', 'play', 'https://musikk.example.org/lyd', 'Sang']);
  assert.equal(parseLanId(lanId('http://hytte.local:8765/annen', player)), null);
});

test('frakoblet kopi på serveren skjuler ikke lokal spiller', () => {
  const lokal: Output = { id: lanId('http://lyrion.local:9000', 'ab'), kind: 'skjold', name: 'Hytte', connected: true, playing: false };
  for (const rad of [{ connected: false }, { tilgjengelig: false }]) {
    assert.deepEqual(delOpp([{ ...lokal, id: 'lms:AB', ...rad }], [lokal]), { lokale: [lokal], hjemme: [] });
  }
});

test('Squeezebox Radio uten Bonjour via lokal adresse og med Skjold i navnet', async () => {
  const { fetchImpl, kall } = falskNett([{ playerid: 'radio', model: 'baby', name: 'Skjold stue', connected: 1 }]);
  const adresse = 'http://192.168.1.20:9000';
  const direkte = await utgangerPaNettet(fetchImpl, [], [], 5000, adresse);
  assert.equal(kall.length, 1);
  assert.equal(kall[0].url, adresse + '/jsonrpc.js');
  assert.equal(direkte[0].kind, 'squeezebox');
  assert.equal(direkte[0].model, 'Squeezebox Radio');
  const auto = await utgangerPaNettet(fetchImpl, [], [{ host: '192.168.1.20', port: 9000 }]);
  assert.deepEqual(delOpp(auto, direkte), { hjemme: auto, lokale: [] });
});

test('Direkte oppslag skiller tilgangsfeil fra tom spillerliste', async () => {
  const url = 'http://192.168.1.20:9000';
  const avvist = async () => ({ ok: false, status: 401, json: async () => ({}) });
  await assert.rejects(utgangerPaNettet(avvist, [], [], 5000, url), /innlogging/);
  assert.deepEqual(await utgangerPaNettet(falskNett([]).fetchImpl, [], [], 5000, url), []);
});

test('husket Skjold-rom finner Lyrion uten Bonjour og slås sammen med nye treff', async () => {
  const rom = [{ vert: '192.168.1.12:8765', navn: 'Stue' }];
  const tjenester = medHuskedeRom([], rom);
  assert.deepEqual(medHuskedeRom(tjenester, rom), tjenester);
  const { fetchImpl } = falskNett([{ playerid: 'abc', name: 'Radio', connected: 1 }], {
    '192.168.1.12:8765': { lyrion_server: '192.168.1.20:9000', lyrion_player: 'annet' },
  });
  assert.deepEqual((await utgangerPaNettet(fetchImpl, tjenester, [])).map(o => o.name), ['Radio']);
});

test('Ta over leser hele køen uten å endre spilleren eller kopiere lydtoken', async () => {
  const kommandoer: string[][] = [];
  const ko = await lesSpilleko(async (_, init) => {
    const [, cmd] = JSON.parse(init!.body!).params;
    kommandoer.push(cmd);
    const spor = [{ title: 'Natt – Ida', url: 'https://musikk.example/api/stream/a%3A1?t=privat' },
      { title: 'Morgen', artist: 'Per', id: 2, url: 'file:///musikk/2.flac' }];
    return { ok: true, status: 200, json: async () => ({ result: {
      playlist_tracks: 2, playlist_timestamp: 9, playlist_cur_index: '1', time: 23, mode: 'play',
      'mixer volume': 40, playlist_loop: [spor[Number(cmd[1])]],
    } }) };
  }, lanId('http://lyrion.local:9000', 'stue'));
  assert.deepEqual(kommandoer.map(c => c.slice(0, 2)), [['status','0'],['status','1']]);
  assert.equal(ko.index, 1);
  assert.equal(ko.positionSec, 23);
  assert.equal(ko.volume, 0.4);
  assert.equal(ko.queue[0].id, 'a:1');
  assert.equal(ko.queue[0].artist, 'Ida');
  assert.equal(ko.queue[1].url, 'http://lyrion.local:9000/music/2/download');
  assert.equal(ko.flyttbar, true);
  assert.ok(!JSON.stringify(ko).includes('privat'));
});

test('En lukket kilde kan styres, men kan ikke flyttes. En tom kø avvises.', async () => {
  const id = lanId('http://lyrion.local:9000','stue');
  const hent = (n: number) => lesSpilleko(async () => ({ ok: true, status: 200, json: async () => ({ result: {
    playlist_tracks: n, playlist_cur_index: 0, mode: 'play', playlist_loop: [{ title: 'Låt', url: 'spotify:track:1' }],
  } }) }), id);
  assert.equal((await hent(1)).flyttbar, false);
  await assert.rejects(hent(0), /tom/);
});

test('Ikke bland spor fra to forskjellige køer under overtakelse', async () => {
  let versjon = 0;
  await assert.rejects(lesSpilleko(async () => ({ ok: true, status: 200, json: async () => ({ result: {
    playlist_tracks: 2, playlist_timestamp: ++versjon, playlist_cur_index: 0, mode: 'play',
    playlist_loop: [{ title: 'Sang' }],
  } }) }), lanId('http://lyrion.local:9000','stue')), /endret/);
});

test('Bonjour finner også Lyrions webtjeneste uten å spørre andre HTTP-tjenester', async () => {
  const { fetchImpl, kall } = falskNett([{ playerid: 'aa', connected: 1, model: 'baby' }]);
  const liste = await utgangerPaNettet(fetchImpl, [
    { type: '_http._tcp', name: 'Lyrion Music Server', host: '192.168.1.20', port: 9000 },
    { type: '_http._tcp', name: 'Printer', host: '192.168.1.21', port: 80 },
  ], []);
  assert.equal(liste.length, 1);
  assert.equal(kall.length, 1);
});

const radio = lanId('http://lyrion.local:9000', 'baby');
const ko = ['a','b'].map(title => ({ title, url: 'https://musikk.example/api/stream/' + title + '?t=test&lms=1' }));
function testRadio(mp3: boolean, vent = async () => {}) {
  const logg: string[][] = [];
  let tid = 0;
  const lokal = new LokalLyrion(async (_, init) => {
    const cmd = JSON.parse(init!.body!).params[1];
    logg.push(cmd);
    const spiller = mp3 && logg.some(c => c[2]?.includes('dlna=mp3'));
    return { ok: true, status: 200, json: async () => ({ result: spiller ? { mode: 'play', time: ++tid } : { mode: 'pause', time: 17 } }) };
  }, vent);
  return { lokal, logg };
}
test('pause med lagret posisjon sender aldri resten av køen', async () => {
  const { lokal, logg } = testRadio(false);
  await assert.rejects(lokal.playQueue(radio, ko, 17), /startet ikke/);
  assert.equal(logg.some(c => c[1] === 'add' || c[0] === 'time'), false);
  assert.deepEqual(logg.at(-1), ['stop']);
});
test('først etter fremdrift på MP3 spoles det og resten legges til som MP3', async () => {
  const { lokal, logg } = testRadio(true);
  await lokal.playQueue(radio, ko, 17);
  assert.deepEqual(logg.at(-2), ['time', '17']);
  assert.deepEqual(logg.at(-1), ['playlist', 'add', 'https://musikk.example/api/stream/b?t=test&dlna=mp3', 'b']);
  assert.equal(logg.filter(c => c[1] === 'play').length, 2);
});
test('avbrutt oppstart kan ikke starte reserve eller fylle køen', async () => {
  const { lokal, logg } = testRadio(true, async () => { await lokal.control(radio, 'release'); });
  await lokal.playQueue(radio, ko);
  assert.deepEqual(logg.at(-1), ['playlist', 'clear']);
  assert.equal(logg.filter(c => c[1] === 'play').length, 1);
});

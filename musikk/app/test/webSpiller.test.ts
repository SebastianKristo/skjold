import * as stokk from '../src/stokk.ts';
import * as musikkvalg from '../src/musikkvalg.ts';
import * as karaoke from '../src/karaoke.ts';
import * as pauseknapp from '../src/pauseknapp.ts';
import * as mp3 from '../src/mp3Start.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import * as session from '../src/playerSession.ts';
import * as varighet from '../src/varighet.ts';
import { lagYtDirekte } from '../src/ytDirekte.ts';

const kode = ts.transpileModule(readFileSync('src/player.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;

const rom = { remoteOut: {}, isChromecast: (id: string) => id.startsWith('cast:') };

const avslaatt = () => lagYtDirekte({ hent: async () => { throw Error('skal ikke kalles'); }, hls: false, paa: () => false });

function last(OS = 'web', bruker = 1, ytDirekte = avslaatt()) {
  const queue = ['a', 'b'].map(id => ({ id, title: id, artist: 'Test', durationMs: 200000 }));
  const lagret = session.snapshot({ queue, index: 1, positionSec: 73, context: 'playlist:123' }, { server: 'server', user: 1 });
  const lyd = { startet: 0, posisjon: 0, opprettet: 0, sjekket: [] };
  const events = {};
  const app = { currentState: 'active', addEventListener(navn, fn) { events[navn] = fn; } };
  const logg = [];
  const moduler = {
    './musikkvalg': musikkvalg, './karaoke': karaoke, './stokk': stokk,
    './api': { api: { subscribe() {}, ready: true, loggedIn: true, user: { id: bruker }, serverUrl: 'server', pickAddress: async () => {}, streamUrl: (id, rate) => rate ? id + '?maxBitRate=' + rate : id, mix: async () => ({ tracks: [] }), ytWarm() {}, fresh: (u) => u, maaFinneLyd: () => false, finnLyd: async () => {}, stripToken: (u) => u, health: async () => true, ytPrepare: async (id) => { lyd.sjekket.push(id); } } },
    'react-native': { Platform: { OS }, AppState: app },
    './feilsok': { logg: (kilde, tekst) => logg.push(kilde + ': ' + tekst) },
    './ytDirekteValg': { ytDirekte },
    './toast': { toast() {} },
    './storage': { getItem: async () => null },
    './cast/hoppVakt': { HoppVakt: class {} },
    './cast/remote': rom,
    './playerSession': session,
    './pauseknapp': pauseknapp,
    './varighet': varighet,
    './mp3Start': mp3,
    './offline': { offline: { localUri: () => null } },
    './playerSessionStore': { readSavedPlayer: () => JSON.stringify(lagret), writeSavedPlayer() {}, clearSavedPlayer() {} },
    'expo-audio': {
      setAudioModeAsync: async () => {},
      createAudioPlaylist() {
        lyd.opprettet++;
        return {
          addListener(navn, fn) { events[navn] = fn; },
          destroy() {}, release() {}, clear() { this.items = []; }, add(source) { this.items.push(source.uri); }, pause() {}, setActiveForLockScreen() {},
          insert(source, i) { this.items.splice(i, 0, source.uri); }, remove(i) { this.items.splice(i, 1); }, get trackCount() { return this.items.length; }, next() {}, previous() {}, items: [], currentStatus: { isLoaded: true },
          skipTo(i) { this.currentIndex = i; },
          play() { lyd.startet++; },
          async seekTo(tid) { lyd.posisjon = tid; },
        };
      },
    },
  };
  const modul = {};
  new Function('exports', 'require', kode)(modul, navn => moduler[navn] ?? {});
  return { player: modul.player, events, lyd, app, logg, api: moduler["./api"].api };
}

test('Nett viser riktig spor på pause og starter på lagret tid ved første trykk', async () => {
  const { player, lyd, events } = last();
  assert.equal(player.current.id, 'b');
  assert.equal(player.state.playing, false);
  assert.equal(player.state.positionSec, 73);
  assert.equal(player.state.durationSec, 200);
  assert.equal(player.state.context, 'playlist:123');
  assert.equal(lyd.opprettet, 0);
  player.toggle();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(lyd.startet, 1);
  events.playlistStatusUpdate({ currentIndex: 1, currentTime: 0, trackCount: 2, duration: 200, playing: false, isBuffering: false, isLoaded: true });
  assert.equal(lyd.posisjon, 73);
  player.stopForLogout();
  assert.equal(player.state.queue.length, 0);
});

test('Andre brukere får ikke køen, mobil beholder Fortsett', () => {
  assert.equal(last('web', 2).player.state.queue.length, 0);
  const { player } = last('android');
  assert.equal(player.state.queue.length, 0);
  assert.equal(player.state.resumable.title, 'b');
});

test('lukking av Android-minispiller fjerner aktiv kø og stopper avspillingen', () => {
  const { player } = last('android');
  player.state = { ...player.state, queue: [{id: 'x', title: 'Sang'}], index: 0, playing: true, volume: 0.6 };
  player.dismissMiniPlayer();
  assert.equal(player.current, undefined);
  assert.equal(player.state.playing, false);
  assert.equal(player.state.queue.length, 0);
  assert.equal(player.state.resumable, null);
  assert.equal(player.state.volume, 0.6);
});

for (const os of ['android', 'ios']) {
  test(os + ' fornyer en fastlåst spiller, beholder posisjon og ignorerer gamle hendelser', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const { player, events, lyd } = last(os);
    await player.playList([{ id: 'a' }, { id: 'b' }]);
    const status = { currentIndex: 0, currentTime: 45, trackCount: 2, duration: 200, playing: true, isLoaded: true };
    const old = events.playlistStatusUpdate;
    player.playlist.currentStatus = status;
    old(status);
    t.mock.timers.tick(12000);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(lyd.opprettet, 2);
    assert.equal(lyd.startet, 2);
    old({ ...status, playing: false, error: { code: 400 } });
    events.playlistStatusUpdate({ ...status, currentTime: 0 });
    assert.equal(lyd.posisjon, 45);
    assert.equal(player.current.id, 'a');
    player.toggle();
    t.mock.timers.tick(30000);
    assert.equal(lyd.opprettet, 2);
    player.stopForLogout();
  });

  test(os + ' går videre ved fastlåst overgang og lar ny kø overstyre feil', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const { player, events } = last(os);
    await player.playList([{ id: 'a' }, { id: 'b' }]);
    const status = { currentIndex: 0, currentTime: 200, duration: 200, trackCount: 2, isLoaded: true };
    player.playlist.currentStatus = status;
    events.playlistStatusUpdate({ ...status, playing: true });
    events.playlistStatusUpdate({ ...status, playing: false });
    t.mock.timers.tick(12000);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(player.current.id, 'b');
    assert.equal(player.playlist.currentIndex, 1);
    events.playlistStatusUpdate({ ...status, currentIndex: 1, playing: false, error: { code: 100 } });
    await player.playList([{ id: 'c' }]);
    assert.equal(player.current.id, 'c');
    assert.equal(player.playlist.currentIndex, 0);
    player.stopForLogout();
  });
}

test('iOS prøver samme spor på nytt og stopper ved gjentatt feil uten å spole gjennom køen', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { player, events, lyd } = last('ios');
  await player.playList([{ id: 'a' }, { id: 'b' }, { id: 'c' }], 1);
  const feil = { currentIndex: 1, currentTime: 0, trackCount: 3, playing: false, error: { code: 'item_failed' } };
  events.playlistStatusUpdate({ ...feil, currentIndex: 0 });
  assert.equal(lyd.opprettet, 1);
  for (let i = 1; i <= 3; i++) {
    const old = events.trackChanged;
    events.playlistStatusUpdate(feil);
    await new Promise(resolve => setImmediate(resolve));
    if (i < 3) old({ previousIndex: 1, currentIndex: 2 });
    assert.equal(player.current.id, 'b');
    if (i === 2) assert.deepEqual(player.playlist.items, ['a', 'b?maxBitRate=192&format=mp3', 'c']);
  }
  assert.equal(lyd.startet, 3);
  assert.equal(player.get().playing, false);
  events.trackChanged({ previousIndex: 1, currentIndex: 2 });
  assert.equal(player.current.id, 'b');
  player.next();
  assert.equal(player.current.id, 'c');
  player.previous();
  assert.equal(player.current.id, 'b');
  player.toggle();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(lyd.startet, 4);
  assert.equal(player.current.id, 'b');
  player.stopForLogout();
});

test('iOS ignorerer forsinkede sporbytter fra samme kø etter Neste og spoling', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { player, events } = last('ios');
  await player.playList([{ id: 'a' }, { id: 'b' }, { id: 'c' }]);
  const pl = player.playlist;
  pl.next = () => {
    pl.currentStatus = { currentIndex: ++pl.currentIndex };
    events.trackChanged({ previousIndex: 0, currentIndex: pl.currentIndex });
  };
  player.next();
  player.seek(43);
  events.trackChanged({ previousIndex: 1, currentIndex: 2 });
  events.trackChanged({ previousIndex: 2, currentIndex: 0 });
  assert.equal(player.current.id, 'b');
  assert.equal(player.get().positionSec, 43);
  player.stopForLogout();
});

test('ios lar spilleren være i bakgrunnen når den sier at den spiller, og fornyer først når appen er framme', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { player, events, lyd, app } = last('ios');
  await player.playList([{ id: 'a' }, { id: 'b' }]);
  const status = { currentIndex: 0, currentTime: 45, trackCount: 2, duration: 200, playing: true, isLoaded: true };
  player.playlist.currentStatus = status;
  events.playlistStatusUpdate(status);
  app.currentState = 'background';
  t.mock.timers.tick(12000);
  await new Promise(resolve => setImmediate(resolve));
  t.mock.timers.tick(12000);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(lyd.opprettet, 1);
  assert.equal(lyd.startet, 1);
  app.currentState = 'active';
  t.mock.timers.tick(12000);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(lyd.opprettet, 2);
  player.stopForLogout();
});

// ---------- kø, rom og sovetimer ----------
const vent = () => new Promise(r => setImmediate(r));
async function medRom() {
  const { player, lyd, events } = last('ios');
  const kall: unknown[][] = [];
  const { remoteOut } = rom;
  Object.assign(remoteOut, {
    play: async (id: string, q: { id: string }[], i: number, pos: number) => { kall.push(['play', id, q.map(x => x.id).join(''), i, pos]); return { base: i }; },
    add: async (id: string, t: { id: string }) => { kall.push(['add', id, t.id]); },
    control: async (id: string, h: string) => { kall.push([h, id]); },
    disconnect: async (id: string) => { kall.push(['disconnect', id]); },
    status: async () => null,
  });
  const sanger = ['a', 'b', 'c', 'd'].map(id => ({ id, title: id, artist: 'Test', durationMs: 200000 }));
  return { player, lyd, events, kall, sanger, ferdig: () => { clearInterval(player.poll); player.setSleepTimer(null); player.stopWatch(); clearTimeout(player.persistTimer); } };
}
const A = { id: 'lms:a', name: 'Kjøkken' }, B = { id: 'lms:b', name: 'Stue' };

test('Et helt album i tom kø gir hele albumet, i rekkefølge', async () => {
  const { player, sanger, ferdig } = await medRom();
  await player.addMany(sanger);
  assert.equal(player.state.queue.map(x => x.id).join(''), 'abcd');
  ferdig();
});

test('Bytte fra ett rom til et annet stopper det første før det nye starter', async () => {
  const { player, kall, sanger, ferdig } = await medRom();
  await player.playList(sanger, 1);
  await player.setOutput(A);
  await player.setOutput(B);
  assert.deepEqual(kall.map(k => k.slice(0, 2)), [['play', 'lms:a'], ['disconnect', 'lms:a'], ['play', 'lms:b']]);
  ferdig();
});

test('Koble fra et rom på pause starter ikke telefonen, og volumet er telefonens', async () => {
  const { player, lyd, sanger, ferdig } = await medRom();
  player.setVolume(0.8);
  await player.playList(sanger, 1, { context: 'playlist:1' });
  await player.setOutput(A);
  player.setVolume(0.2);
  player.set({ playing: false, positionSec: 40 });
  const for_ = lyd.startet;
  await player.setOutput(null);
  assert.equal(lyd.startet, for_);
  assert.equal(player.state.positionSec, 40);
  assert.equal(player.state.volume, 0.8);
  player.toggle();
  await vent();
  assert.equal(lyd.startet, for_ + 1);
  assert.equal(player.state.context, 'playlist:1');
  ferdig();
});

test('Koble fra et rom som spiller, fortsetter i samme rekkefølge på telefonen', async () => {
  const { player, lyd, sanger, ferdig } = await medRom();
  await player.playList(sanger, 1);
  await player.toggleShuffle();
  const ko = player.state.queue.map(x => x.id).join('');
  await player.setOutput(A);
  const for_ = lyd.startet;
  await player.setOutput(null);
  assert.equal(lyd.startet, for_ + 1);
  assert.equal(player.state.queue.map(x => x.id).join(''), ko);
  ferdig();
});

test('Sovetimeren setter rommet på pause', async () => {
  const { player, kall, sanger, ferdig } = await medRom();
  await player.playList(sanger, 0);
  await player.setOutput(A);
  player.setSleepTimer(0.0001);
  await new Promise(r => setTimeout(r, 40));
  assert.deepEqual(kall.at(-1), ['pause', 'lms:a']);
  assert.equal(player.state.sleepAt, null);
  ferdig();
});

test('Tilfeldig i et rom sender den stokkede køen, så visning og lyd er like', async () => {
  const { player, kall, sanger, ferdig } = await medRom();
  await player.playList(sanger, 2);
  await player.setOutput(A);
  await player.toggleShuffle();
  const siste = kall.at(-1)!;
  assert.equal(siste[2], player.state.queue.map(x => x.id).join(''));
  assert.equal(String(siste[2])[0], 'c');
  assert.equal(siste[3], 0);
  ferdig();
});

test('En sang lagt i kø mens tilfeldig er på, blir med når tilfeldig slås av', async () => {
  const { player, sanger, ferdig } = await medRom();
  await player.playList(sanger, 1);
  await player.toggleShuffle();
  await player.addToQueue({ id: 'ny', title: 'ny', artist: 'Test' });
  await player.toggleShuffle();
  assert.deepEqual(player.state.queue.map(x => x.id), ['b', 'c', 'd', 'ny', 'a']);
  ferdig();
});

test('Neste før «Fortsett» er lastet, tar ikke med plassen til neste sang', async () => {
  const { player, lyd, sanger, ferdig } = await medRom();
  await player.playList(sanger, 0, { startAt: 150 });
  player.next();
  player.set({ index: 1 });
  player.onStatus({ currentIndex: 1, currentTime: 0, trackCount: 4, duration: 200, playing: true, isBuffering: false, isLoaded: true });
  assert.equal(lyd.posisjon, 0);
  ferdig();
});

// ---------- YouTube rett til telefonen (prøve) ----------
const YT = ['aaaaaaaaaaa', 'bbbbbbbbbbb', 'ccccccccccc'].map((id) => ({ id: 'youtube:' + id, title: id, artist: 'Test', url: 'server/' + id }));
const direkte = (o: { paa?: boolean; nei?: string[] } = {}) => lagYtDirekte({
  hls: false, paa: () => o.paa ?? true,
  hent: async (_, k) => {
    const { videoId } = JSON.parse(String(k.body));
    if (o.nei?.includes(videoId)) return new Response('{}', { status: 403 });
    return new Response(JSON.stringify({ playabilityStatus: { status: 'OK' }, videoDetails: { videoId }, streamingData: { expiresInSeconds: '21540', adaptiveFormats: [{ mimeType: 'audio/mp4; codecs="mp4a.40.2"', url: 'https://r1.googlevideo.com/' + videoId }] } }));
  },
});
const ro = async () => { for (let i = 0; i < 12; i++) await new Promise((r) => setImmediate(r)); };
const RETT = (i: number) => 'https://r1.googlevideo.com/' + YT[i].title;

for (const os of ['android', 'ios']) {
  test(os + ' spiller YouTube rett fra telefonen, og gjør neste sang klar', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const { player, events, lyd, logg } = last(os, 1, direkte());
    await player.playList(YT);
    await ro();
    assert.deepEqual(player.playlist.items.slice(0, 1), [RETT(0)]);
    // Neste byttes når spilleren har meldt hvilken sang den er på.
    player.playlist.currentStatus = { currentIndex: 1, currentTime: 0, isLoaded: true };
    events.trackChanged({ previousIndex: 0, currentIndex: 1 });
    events.trackChanged({ previousIndex: 0, currentIndex: 1 });
    await ro();
    assert.equal(player.playlist.items.length, 3);
    assert.equal(player.playlist.items[2], RETT(2));
    assert.deepEqual(lyd.sjekket, []);
    // Køen i appen har fortsatt serverens adresser, til høyttalere og lagring.
    assert.deepEqual(player.state.queue.map((x) => x.url), YT.map((x) => x.url));
    assert.ok(!logg.some((l) => l.includes('googlevideo')));
    player.stopForLogout();
  });

  test(os + ' henter ny adresse og lar så serveren ta over når lyden fra YouTube ikke starter', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const { player, events } = last(os, 1, direkte());
    await player.playList([YT[0]]);
    assert.deepEqual(player.playlist.items, [RETT(0)]);
    const status = { currentIndex: 0, currentTime: 0, duration: 0, trackCount: 1, playing: true, isBuffering: true, isLoaded: false };
    player.playlist.currentStatus = status;
    events.playlistStatusUpdate(status);
    // Først hentes en ny adresse fra YouTube. Starter ikke den heller, tar serveren over.
    t.mock.timers.tick(7000);
    await ro();
    assert.deepEqual(player.playlist.items, [RETT(0)]);
    player.playlist.currentStatus = status;
    events.playlistStatusUpdate(status);
    t.mock.timers.tick(12000);
    await ro();
    assert.deepEqual(player.playlist.items, [YT[0].url]);
    player.stopForLogout();
  });

  test(os + ' bruker serveren når YouTube sier nei, og når valget er av', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const nei = last(os, 1, direkte({ nei: YT.map((x) => x.title) }));
    await nei.player.playList(YT);
    await ro();
    assert.deepEqual(nei.player.playlist.items, YT.map((x) => x.url));
    assert.deepEqual(nei.lyd.sjekket, [YT[1].title]);
    const av = last(os);
    await av.player.playList(YT);
    await ro();
    assert.deepEqual(av.player.playlist.items, YT.map((x) => x.url));
    assert.deepEqual(av.lyd.sjekket, [YT[1].title]);
    nei.player.stopForLogout();
    av.player.stopForLogout();
  });
}

test('loggen viser tiden fra trykk til lyd, og hvilken vei den kom', async () => {
  for (const [yt, vei] of [[direkte(), 'rett fra YouTube'], [avslaatt(), 'via serveren']] as const) {
    const { player, events, logg } = last('ios', 1, yt);
    await player.playList([YT[0]]);
    events.playlistStatusUpdate({ currentIndex: 0, currentTime: 0.5, duration: 200, trackCount: 1, playing: true, isLoaded: true });
    assert.equal(logg.filter((l) => /lyd \d+\.\d s etter trykket/.test(l) && l.endsWith(vei)).length, 1);
    player.stopForLogout();
  }
});


test('iOS fortsetter når autospill svarer etter siste sang i bakgrunnen', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { player, events, lyd, app, api } = last('ios');
  const miks = Promise.withResolvers();
  api.mix = () => miks.promise;
  await player.playList([{ id: 'a' }]);
  const pl = player.playlist;
  const status = { currentIndex: 0, currentTime: 190, trackCount: 1, duration: 200, playing: true, isLoaded: true };
  events.playlistStatusUpdate(status);
  app.currentState = 'background';
  pl.currentStatus = { ...status, currentTime: 200, playing: false };
  events.playlistStatusUpdate({ ...pl.currentStatus, didJustFinish: true });
  assert.equal(lyd.startet, 1);
  Object.defineProperty(pl.currentStatus, 'trackCount', { get: () => pl.items.length });
  miks.resolve({ tracks: [{ id: 'b' }] });
  await vent();
  assert.equal(pl.currentIndex, 1);
  assert.equal(lyd.startet, 2);
  player.stopForLogout();
});

test('iOS tar igjen manglende sporbytte når appen åpnes, uten dobbelthopp', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { player, events, lyd } = last('ios');
  await player.playList([{ id: 'a' }, { id: 'b' }, { id: 'c' }]);
  const pl = player.playlist;
  pl.currentStatus = { currentIndex: 0, currentTime: 200, trackCount: 3, duration: 200, playing: false, isLoaded: true };
  events.change('active');
  assert.equal(pl.currentIndex, 1);
  pl.currentStatus = { ...pl.currentStatus, currentIndex: 1, currentTime: 0, playing: true };
  events.change('active');
  assert.equal(lyd.startet, 2);
  player.stopForLogout();
});

test('iOS respekterer pause og sovetimer ved retur til appen', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { player, events, lyd } = last('ios');
  await player.playList([{ id: 'a' }, { id: 'b' }]);
  const slutt = { currentIndex: 0, currentTime: 200, trackCount: 2, duration: 200, playing: false, isLoaded: true };
  player.playlist.currentStatus = slutt;
  player.setSleepTimer('track');
  events.change('active');
  player.setSleepTimer(null);
  events.playlistStatusUpdate({ ...slutt, currentTime: 195, playing: true });
  player.toggle();
  events.change('active');
  assert.equal(lyd.startet, 1);
  player.stopForLogout();
});

test('iOS bruker MP3-hint på valgt sang, ikke ved automatisk bytte eller nytt forsøk', async () => {
  const { player, api } = last('ios');
  api.streamUrl = id => 'https://musikk.eksempel.no/api/stream/' + id;
  await player.playList(['a','b','c'].map(id => ({ id, quality: { codec: 'mp3' } })), 1);
  assert.deepEqual(player.playlist.items.map(uri => new URL(uri).hash), ['', '#skjold-mp3', '']);
  assert.equal(new URL(player.source(player.current, 1, true).uri).hash, '');
  player.stopForLogout();
});

for (const resultat of ['venter', 'spiller', 'pause', 'ny kø']) {
  test('iOS beholder spilleren ved feil på neste spor i bakgrunnen og respekterer ' + resultat, async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const { player, events, lyd, app } = last('ios');
    await player.playList([{ id: 'a' }, { id: 'b' }, { id: 'c' }]);
    const pl = player.playlist;
    const status = { currentIndex: 0, currentTime: 190, trackCount: 3, duration: 200, playing: true, isLoaded: true };
    events.playlistStatusUpdate(status);
    player.pinned = null;
    app.currentState = 'background';
    pl.currentStatus = { ...status, currentIndex: 1, currentTime: 0, duration: 0, playing: false, isLoaded: false, isBuffering: true };
    events.trackChanged({ previousIndex: 0, currentIndex: 1 });
    events.playlistStatusUpdate({ ...pl.currentStatus, error: { code: 'item_failed' } });
    await vent();
    assert.equal(lyd.opprettet, 1);
    assert.equal(lyd.startet, 2);
    assert.equal(pl.currentIndex, 1);
    pl.currentStatus = { ...pl.currentStatus, duration: 202, isLoaded: true, isBuffering: false };
    events.playlistStatusUpdate(pl.currentStatus);
    if (resultat === 'venter') t.mock.timers.tick(12000);
    if (resultat === 'spiller' || resultat === 'pause') {
      pl.currentStatus = { ...pl.currentStatus, playing: true, currentTime: 2 };
      events.playlistStatusUpdate(pl.currentStatus);
      if (resultat === 'pause') {
        player.toggle();
        pl.currentStatus = { ...pl.currentStatus, playing: false, currentTime: 0 };
      }
    }
    if (resultat === 'ny kø') await player.playList([{ id: 'ny' }]);
    const starter = lyd.startet;
    app.currentState = 'active';
    events.change('active');
    events.change('active');
    assert.equal(lyd.startet, starter + (resultat === 'venter' ? 1 : 0));
    assert.equal(player.current.id, resultat === 'ny kø' ? 'ny' : 'b');
    assert.equal(lyd.opprettet, 1);
    player.stopForLogout();
  });
}

test('iOS beholder lydøkten og posisjonen ved strømbrudd midt i sangen i bakgrunnen', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { player, events, lyd, app } = last('ios');
  await player.playList([{ id: 'a' }, { id: 'b' }]);
  const status = { currentIndex: 0, currentTime: 163, trackCount: 2, duration: 210, playing: true, isLoaded: true };
  events.playlistStatusUpdate(status);
  app.currentState = 'background';
  events.playlistStatusUpdate({ ...status, playing: false, error: { code: 'item_failed' } });
  await vent();
  assert.equal(lyd.opprettet, 1);
  assert.equal(lyd.startet, 2);
  events.playlistStatusUpdate({ ...status, currentTime: 0 });
  await vent();
  assert.equal(lyd.posisjon, 163);
  player.toggle();
  events.playlistStatusUpdate({ ...status, playing: false, error: { code: 'item_failed' } });
  await vent();
  assert.equal(lyd.startet, 2);
  player.stopForLogout();
});

for (const os of ['ios', 'android']) {
  test(os + ' viser pause ved sangstart og kan stoppe før første lyd', async () => {
    const { player, events, lyd } = last(os);
    try {
      await player.playList([{ id: 'a', title: 'A', artist: 'Test' }]);
      assert.equal(player.state.playing, false);
      assert.equal(player.state.visPause, true);
      events.playlistStatusUpdate({ currentIndex: 0, currentTime: 0, trackCount: 1, duration: 200,
        playing: false, isBuffering: true, isLoaded: false });
      assert.equal(player.state.visPause, true);
      let pauser = 0;
      player.playlist.pause = () => { pauser++; };
      player.toggle();
      assert.equal(pauser, 1);
      assert.equal(lyd.startet, 1);
      assert.equal(player.state.visPause, false);
    } finally { player.stopForLogout(); }
  });
}

test('lydprofilen følger ikke med når samme sang startes på nytt', async () => {
  const { player } = last('ios');
  const sang = { id: 'nd:a', sourceId: 'nd', title: 'A', artist: 'Test' };
  try {
    await player.playList([sang]);
    player.set({ profil: 'bass', karaoke: { id: 'nd:a', nivå: 100 } });
    await player.playList([sang]);
    assert.equal(player.state.profil, undefined);
    assert.equal(player.state.karaoke, undefined);
  } finally { player.stopForLogout(); }
});

test('iPhone demper vokalen selv: nivået endres uten ny lasting, og HLS byttes til en fil først', async () => {
  const sanger = direkte();
  const { player } = last('ios', 1, { ...sanger, adresse: (id: string) => { const a = sanger.adresse(id); return a && { ...a, type: 'hls' }; } });
  await player.playList([YT[0]]);
  const nivaa: number[] = [];
  player.playlist.setVocal = (v: number) => { nivaa.push(v); return true; };
  await player.settVokal(0.3);
  assert.deepEqual(player.playlist.items, [RETT(0)]);
  assert.deepEqual([player.state.karaoke, nivaa], [{ id: YT[0].id, nivå: 30 }, [0.3]]);
  const lastet = player.playGen;
  await player.settVokal(0.6);
  await player.settVokal(1);
  assert.equal(player.playGen, lastet); // ingen ny lasting
  assert.deepEqual([player.state.karaoke, nivaa], [undefined, [0.3, 0.6, 1]]);
  player.playlist.setVocal = () => false;
  await player.settVokal(0);
  assert.equal(player.state.karaoke, undefined);
  player.stopForLogout();
});

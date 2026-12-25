import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import * as session from '../src/playerSession.ts';
import * as varighet from '../src/varighet.ts';

const kode = ts.transpileModule(readFileSync('src/player.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;

function last(OS = 'web', bruker = 1) {
  const queue = ['a', 'b'].map(id => ({ id, title: id, artist: 'Test', durationMs: 200000 }));
  const lagret = session.snapshot({ queue, index: 1, positionSec: 73, context: 'playlist:123' }, { server: 'server', user: 1 });
  const lyd = { startet: 0, posisjon: 0, opprettet: 0 };
  const events = {};
  const app = { currentState: 'active' };
  const moduler = {
    './api': { api: { subscribe() {}, ready: true, loggedIn: true, user: { id: bruker }, serverUrl: 'server', pickAddress: async () => {}, streamUrl: (id, rate) => rate ? id + '?maxBitRate=' + rate : id, mix: async () => ({ tracks: [] }), ytWarm() {} } },
    'react-native': { Platform: { OS }, AppState: app },
    './feilsok': { logg() {} },
    './toast': { toast() {} },
    './storage': { getItem: async () => null },
    './cast/hoppVakt': { HoppVakt: class {} },
    './playerSession': session,
    './varighet': varighet,
    './offline': { offline: { localUri: () => null } },
    './playerSessionStore': { readSavedPlayer: () => JSON.stringify(lagret), writeSavedPlayer() {}, clearSavedPlayer() {} },
    'expo-audio': {
      setAudioModeAsync: async () => {},
      createAudioPlaylist() {
        lyd.opprettet++;
        return {
          addListener(navn, fn) { events[navn] = fn; },
          destroy() {}, release() {}, clear() { this.items = []; }, add(source) { this.items.push(source.uri); }, pause() {}, setActiveForLockScreen() {},
          skipTo(i) { this.currentIndex = i; },
          play() { lyd.startet++; },
          async seekTo(tid) { lyd.posisjon = tid; },
        };
      },
    },
  };
  const modul = {};
  new Function('exports', 'require', kode)(modul, navn => moduler[navn] ?? {});
  return { player: modul.player, events, lyd, app };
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

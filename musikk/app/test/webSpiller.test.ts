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
  const moduler = {
    './api': { api: { subscribe() {}, ready: true, loggedIn: true, user: { id: bruker }, serverUrl: 'server', streamUrl: id => id, ytWarm() {} } },
    'react-native': { Platform: { OS } },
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
          clear() {}, add() {}, pause() {}, setActiveForLockScreen() {},
          skipTo(i) { this.currentIndex = i; },
          play() { lyd.startet++; },
          async seekTo(tid) { lyd.posisjon = tid; },
        };
      },
    },
  };
  const modul = {};
  new Function('exports', 'require', kode)(modul, navn => moduler[navn] ?? {});
  return { player: modul.player, events, lyd };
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

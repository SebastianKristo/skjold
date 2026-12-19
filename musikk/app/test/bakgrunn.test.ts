import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import * as smartUtvalg from '../src/smartUtvalg.ts';

// Kjør den faktiske køen uten en React-visning. Bare telefonens tjenester og serveren er simulert.
test('Bakgrunnsjobb venter på filene, lagrer fremdrift og stopper ved nettbytte og utløp', async () => {
  const wifi = { type: 'WIFI', isConnected: true };
  const mobil = { type: 'CELLULAR', isConnected: true };
  let nett = mobil;
  let endreNett;
  let skrevet = '';
  let vent = false;
  let avbrutt = 0;
  let spor = 'a';
  const kall = [];
  class Fil {
    name = 'fil.mp3';
    write(data) { skrevet = data; }
    move() {}
    delete() {}
    static createDownloadTask(url, mappe, { signal }) {
      return { downloadAsync: async () => {
        kall.push(url);
        if (vent) await new Promise((ok, nei) => signal.addEventListener('abort', () => {
          avbrutt++;
          nei(Error('avbrutt'));
        }));
        return new Fil();
      }};
    }
  }
  const sang = id => ({ id, title: id, sourceId: 'musikk' });
  const api = {
    loggedIn: true, ready: true, user: { id: 1 }, serverUrl: 'test',
    pickAddress: async () => {}, streamUrl: id => id, lyrics: async () => ({}),
    playlist: async id => ({ id, name: 'Liste', tracks: [sang('liste')] }),
    history: async () => ({ items: [{ playedAt: new Date().toISOString(), track: sang(spor) }] }),
  };
  const moduler = {
    './api': { api }, './smartUtvalg': smartUtvalg, react: {},
    'react-native': { Platform: { OS: 'ios' }, AppState: {
      currentState: 'background', addEventListener: () => ({ remove() {} }),
    }},
    'expo-network': { NetworkStateType: { WIFI: 'WIFI' }, getNetworkStateAsync: async () => nett,
      addNetworkStateListener(fn) { endreNett = fn; return { remove() {} }; } },
    'expo-file-system': { File: Fil, Directory: class { create() {} delete() {} }, Paths: { availableDiskSpace: 2e9 } },
  };
  const kode = ts.transpileModule(readFileSync('src/offline.ts', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const modul = {};
  new Function('exports', 'require', kode)(modul, navn => moduler[navn]);
  const { offline, bakgrunnssynk, trengerBakgrunn } = modul;
  assert.equal(trengerBakgrunn(), false);
  offline.settSmart(7);
  offline.saveCollection('playlist', { name: 'Liste', id: 'p' }, []);
  assert.equal(trengerBakgrunn(), true);
  const jobb = new AbortController();
  await bakgrunnssynk(jobb.signal);
  assert.deepEqual(kall, []);
  nett = wifi;
  await bakgrunnssynk(jobb.signal);
  assert.ok(JSON.parse(skrevet).tracks.a.file);
  assert.ok(offline.isDownloaded('liste'));
  spor = 'b';
  vent = true;
  const synk = bakgrunnssynk(jobb.signal);
  await new Promise(ok => setImmediate(ok));
  endreNett(mobil);
  await synk;
  assert.equal(avbrutt, 1);
  assert.ok(offline.isDownloaded('a'));
  const neste = bakgrunnssynk(jobb.signal);
  await new Promise(ok => setImmediate(ok));
  jobb.abort();
  await neste;
  assert.equal(avbrutt, 2);
  vent = false;
  await bakgrunnssynk(new AbortController().signal);
  assert.ok(offline.isDownloaded('b'));
  assert.ok(!offline.isDownloaded('a'));
  api.user.id = 2;
  assert.equal(trengerBakgrunn(), false);
});

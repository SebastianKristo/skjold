import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import * as nett from '../src/backup/nett.ts';

test('Bilder sjekker aktiv rute ved tomt nettvarsel, VPN og feil fra Expo', async () => {
  let type = 'CELLULAR';
  let rute = 'CELLULAR';
  const moduler = {
    react: {}, 'react-native': { Platform: { OS: 'ios' } },
    './api': { api: { setLocalBase() {} } }, './storage': {}, './backup/nett': nett,
    'expo-network': { async getNetworkStateAsync() {
      if (type === 'feil') throw Error('Nettbytte');
      return { type, isConnected: type !== 'NONE' };
    } },
    'expo-modules-core': { requireOptionalNativeModule: () => ({ nettTransport: async () => rute }) },
  };
  const kode = ts.transpileModule(readFileSync('src/lokal.ts', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const modul = {};
  new Function('exports', 'require', kode)(modul, navn => moduler[navn]);
  assert.equal(await modul.naavaerendeNett(), 'cellular');
  rute = 'WIFI';
  for (type of ['NONE', 'CELLULAR', 'VPN', 'feil']) assert.equal(await modul.naavaerendeNett(), 'wifi');
  rute = 'CELLULAR';
  assert.equal(await modul.naavaerendeNett(), 'cellular');
  rute = type = 'NONE';
  assert.equal(await modul.naavaerendeNett(), 'none');
});

test('Bare Wi-Fi godtar en egen Wi-Fi-rute når standardruten er mobil eller VPN', async () => {
  for (const standard of ['cellular', 'other', 'unknown', 'none'] as const) {
    const rute = await nett.backupNett(standard, true, async () => true);
    assert.equal(rute, 'wifi');
    const krav = { wifiOnly: true, localOnly: false, chargingOnly: false, useLocal: false, lokal: null, lader: null };
    assert.equal(nett.hindring({ ...krav, nett: rute }), null);
    assert.equal(nett.hindring({ ...krav, nett: rute, localOnly: true }), 'Venter på lokalt nett');
    assert.equal(await nett.backupNett(standard, true, async () => false), standard);
    assert.equal(await nett.backupNett(standard, true, async () => { throw Error('Nettbytte'); }), standard);
  }
});

test('Backup beholder en godkjent standardrute uten å be om en ekstra nettmåling', async () => {
  let antall = 0;
  const les = async () => { antall++; return true; };
  assert.equal(await nett.backupNett('cellular', false, les), 'cellular');
  assert.equal(await nett.backupNett('wifi', true, les), 'wifi');
  assert.equal(await nett.backupNett('ethernet', true, les), 'ethernet');
  assert.equal(antall, 0);
});

test('egen Wi-Fi-rute bruker bare riktig lokal server og lar standardruten være i fred', async () => {
  const serverUrl = 'https://bilder.eksempel.no';
  const hjemme = 'http://192.168.1.20';
  let svar = 'annen';
  const moduler = {
    react: {}, 'react-native': { Platform: { OS: 'ios' } },
    './api': { api: { serverUrl } },
    './storage': { getJson: async (key, reserve) => reserve === null
      ? { serverUrl, serverId: 'min', localUrls: [hjemme] } : reserve },
    './backup/nett': nett,
  };
  const kode = ts.transpileModule(readFileSync('src/lokal.ts', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const modul = {};
  new Function('exports', 'require', 'fetch', kode)(modul, navn => moduler[navn],
    async () => ({ ok: true, json: async () => ({ server_id: svar }) }));
  assert.equal(await modul.lokalForBackup(), null);
  svar = 'min';
  assert.equal(await modul.lokalForBackup(), hjemme);
  assert.equal(modul.lokal.status.aktiv, null);
});

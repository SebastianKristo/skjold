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

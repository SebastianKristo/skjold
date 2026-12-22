import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import plugin from '../scripts/withWifi.cjs';

for (const [plattform, fil] of Object.entries(plugin.filer)) {
  test(plattform + ' velger aktiv Wi-Fi før VPN eller parallelt mobilnett ved gjentatte bygg', () => {
    const original = readFileSync('node_modules/expo-network/' + fil, 'utf8');
    const ny = plugin.rettNett(original, plattform);
    assert.equal(plugin.rettNett(ny, plattform), ny);
    assert.throws(() => plugin.rettNett('', plattform), /expo-network/);
    if (plattform === 'ios') assert.match(ny, /\.wifi,[\s\S]*\.cellular,[\s\S]*\.other,/);
    else {
      assert.match(ny, /TRANSPORT_WIFI\)[\s\S]*NOT_METERED[\s\S]*-> NetworkStateType.WIFI[\s\S]*-> NetworkStateType.CELLULAR/);
      assert.doesNotMatch(ny, /TRANSPORT_WIFI_AWARE/);
    }
  });
}

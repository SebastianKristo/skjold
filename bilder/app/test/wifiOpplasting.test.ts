import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import medWifiBackup from '../scripts/medWifiBackup.js';

test('iOS bygger filmodulen med mobildatasperre, også ved gjentatt prebuild', async t => {
  const app = JSON.parse(readFileSync('package.json', 'utf8'));
  assert.ok(app.expo.autolinking.ios.buildFromSource.includes('expo-file-system'));
  const projectRoot = mkdtempSync(join(tmpdir(), 'bilder-wifi-'));
  t.after(() => rmSync(projectRoot, { recursive: true, force: true }));
  const pakke = 'node_modules/expo-file-system';
  const mappe = join(projectRoot, pakke);
  mkdirSync(mappe, { recursive: true });
  for (const fil of ['package.json', 'ios/Legacy/FileSystemLegacyRecords.swift', 'ios/Legacy/NetworkingHelpers.swift']) {
    cpSync(join(pakke, fil), join(mappe, fil));
  }
  const bygg = medWifiBackup({ name: 'Bilder', slug: 'bilder' }).mods.ios.dangerous;
  for (let i = 0; i < 2; i++) await bygg({ modRequest: { projectRoot, platform: 'ios' } });
  const les = (fil: string) => readFileSync(join(mappe, 'ios/Legacy', fil), 'utf8');
  assert.equal(les('FileSystemLegacyRecords.swift').split('@Field var allowsCellularAccess: Bool = true').length, 2);
  assert.equal(les('NetworkingHelpers.swift').split('request.allowsCellularAccess = options.allowsCellularAccess').length, 2);
});

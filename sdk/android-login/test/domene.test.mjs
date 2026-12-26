// node --test mobil-start/sdk/android-login/test/domene.test.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const sdk = fileURLToPath(new URL('..', import.meta.url));
const pakker = JSON.parse(readFileSync(sdk + 'pakker.json', 'utf8'));
const java = readFileSync(sdk + 'common/no/kristo/skjold/login/Domene.java', 'utf8');

test('Domene.java og pakker.json har de samme appene', () => {
  const navn = [...java.match(/PAKKER = \{([\s\S]*?)\}/)[1].matchAll(/"([^"]+)"/g)].map(m => m[1]);
  assert.deepEqual(navn.map(n => /^(no|com)\./.test(n) ? n : 'no.kristo.skjold.' + n).sort(), [...pakker].sort());
  assert.equal(new Set(pakker).size, pakker.length);
});

for (const app of ['app', 'gruppe/app']) test('Expo-tillegget finner modulen når appen ligger i ' + app, () => {
  const rot = realpathSync(mkdtempSync(join(tmpdir(), 'domene-')));
  const prosjekt = join(rot, app), kopi = join(rot, 'sdk/android-login');
  cpSync(sdk, kopi, { recursive: true });
  mkdirSync(join(prosjekt, 'node_modules/expo'), { recursive: true });
  writeFileSync(join(prosjekt, 'node_modules/expo/config-plugins.js'), `
    const kjør = navn => (config, fn) => { config.steg[navn] = fn({ modResults: config.start[navn] }).modResults; return config; };
    module.exports = { withAndroidManifest: kjør('manifest'), withAppBuildGradle: kjør('gradle'), withMainApplication: kjør('main') };`);
  const config = { _internal: { projectRoot: prosjekt }, ios: { appleTeamId: 'TEAM' }, steg: {}, start: {
    manifest: { manifest: { application: [{}] } }, gradle: { contents: '' }, main: { contents: 'PackageList(this).packages.apply {' } } };
  createRequire(kopi + '/')('./withPasskey.js')(config);
  const m = config.steg.manifest.manifest;
  assert.deepEqual(m.queries[0].package.map(p => p.$['android:name']).sort(), [...pakker].sort());
  assert.equal(m.application[0].provider[0].$['android:authorities'], '${applicationId}.skjolddomene');
  const stier = [...config.steg.gradle.contents.match(/srcDirs\((.*)\)/)[1].matchAll(/"([^"]+)"/g)].map(x => x[1]);
  assert.equal(stier.length, 2);
  for (const sti of stier) assert.ok(existsSync(resolve(prosjekt, 'android/app', sti)), sti);
  assert.equal(config.extra.domeneGruppe, 'TEAM.no.kristo.skjold.installasjon');
});

test('Capacitor-tillegget registrerer domenet og appene, og kan kjøres to ganger', () => {
  const rot = mkdtempSync(join(tmpdir(), 'domene-')), app = join(rot, 'android/app'), kode = join(app, 'src/main/java/no/x');
  mkdirSync(kode, { recursive: true });
  writeFileSync(join(app, 'build.gradle'), '');
  writeFileSync(join(app, 'src/main/AndroidManifest.xml'), '<manifest><application></application></manifest>');
  writeFileSync(join(kode, 'MainActivity.java'), 'public class MainActivity extends BridgeActivity {}');
  for (let i = 0; i < 2; i++) assert.equal(spawnSync(process.execPath, [sdk + 'capacitor.mjs'], { cwd: rot }).status, 0);
  const xml = readFileSync(join(app, 'src/main/AndroidManifest.xml'), 'utf8');
  for (const p of pakker) assert.equal(xml.split(`"${p}"`).length, 2, p);
  assert.equal(readFileSync(join(kode, 'MainActivity.java'), 'utf8').split('DomenePlugin.class').length, 2);
});

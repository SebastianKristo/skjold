// Appene får versjonen fra den øverste «## [x.y.z]» i CHANGELOG.md, også i lokale bygg (Xcode og Gradle), ikke en fast «4.0».
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, cpSync, mkdirSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const versjon = read('CHANGELOG.md').match(/^## \[(\d+\.\d+\.\d+)\]/m)[1];

test('iOS: project.yml har ingen fast versjon og kjører versjon.sh før xcodegen', () => {
  const yml = read('apps/ios/project.yml');
  assert.doesNotMatch(yml, /^\s+MARKETING_VERSION:/m);
  assert.doesNotMatch(yml, /^\s+CURRENT_PROJECT_VERSION:/m);
  assert.match(yml, /preGenCommand: \.\/versjon\.sh/);
  assert.match(read('apps/ios/Config/Signing.xcconfig'), /#include\? "Versjon\.xcconfig"/);
  assert.match(read('.gitignore'), /apps\/ios\/Config\/Versjon\.xcconfig/);
});

test('iOS: versjon.sh skriver versjonen fra CHANGELOG.md', () => {
  const rot = mkdtempSync(join(tmpdir(), 'hl-versjon-'));
  mkdirSync(join(rot, 'apps/ios/Config'), { recursive: true });
  cpSync(new URL('../apps/ios/versjon.sh', import.meta.url), join(rot, 'apps/ios/versjon.sh'));
  writeFileSync(join(rot, 'CHANGELOG.md'), '# Endringslogg\n\n## [9.8.7] – 01.01.2027 · Test\n\n## [9.8.6] – 01.01.2027 · Eldre\n');
  execFileSync('sh', [join(rot, 'apps/ios/versjon.sh')], { stdio: 'pipe' });
  const xc = readFileSync(join(rot, 'apps/ios/Config/Versjon.xcconfig'), 'utf8');
  assert.match(xc, /^MARKETING_VERSION = 9\.8\.7$/m);
  assert.match(xc, /^CURRENT_PROJECT_VERSION = \d{6}\.\d{4}$/m);
});

test('Android: modulene bruker versjonen fra CHANGELOG.md når CI ikke setter den', () => {
  assert.match(read('apps/android/build.gradle.kts'), /CHANGELOG\.md/);
  for (const m of ['app', 'kalender', 'wear']) {
    const g = read(`apps/android/${m}/build.gradle.kts`);
    assert.match(g, /\?: rootProject\.extra\["appVersjon"\] as String/, m);
    assert.doesNotMatch(g, /\?: "4\.0"/, m);
  }
  assert.ok(versjon);
});

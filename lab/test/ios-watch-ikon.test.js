// App Store avviste TestFlight-opplastingen: «Missing Icons. No icons found for watch application … FinansHubWatch.app» og
// «CFBundleIconName is missing in the bundle 'no.kristo.finanshub.watchkitapp'». Klokka trenger eget AppIcon i en
// asset-katalog (watchOS, 1024 × 1024, uten gjennomsiktighet), og målet må peke på den.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

const rot = new URL('../apps/ios/', import.meta.url);
const sett = new URL('Watch/Resources/Assets.xcassets/AppIcon.appiconset/', rot);

test('klokka har AppIcon for watchOS i egen asset-katalog, uten alfakanal', () => {
  const c = JSON.parse(readFileSync(new URL('Contents.json', sett), 'utf8'));
  const bilde = c.images.find((i) => i.platform === 'watchos' && i.size === '1024x1024');
  assert.ok(bilde, 'watchOS-ikon 1024 × 1024');
  const png = new URL(bilde.filename, sett);
  assert.ok(existsSync(png));
  const b = readFileSync(png);
  assert.equal(b.readUInt32BE(16), 1024);
  assert.equal(b.readUInt32BE(20), 1024);
  assert.equal(b[25], 2, 'RGB uten alfakanal (App Store avviser gjennomsiktige klokkeikoner)');
  assert.ok(existsSync(new URL('Watch/Resources/Assets.xcassets/Contents.json', rot)));
});

test('HomelabWatch tar med ressursene og setter AppIcon', () => {
  const y = readFileSync(new URL('project.yml', rot), 'utf8');
  const w = y.slice(y.indexOf('\n  HomelabWatch:\n'));
  assert.match(w, /sources:\s*\n\s*- Watch\/Sources\s*\n(\s*#[^\n]*\n)?\s*- Watch\/Resources/);
  assert.match(w, /ASSETCATALOG_COMPILER_APPICON_NAME: AppIcon/);
});

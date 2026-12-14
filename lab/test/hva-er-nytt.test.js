// «Hva er nytt» (docs/nyheter.md): lista i shared/hva-er-nytt.json er felles for web, iOS og Android.
// Sjekker formen, at hver tegning finnes i alle klientene, og at alle klientene er koblet på.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const les = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const { nyheter } = JSON.parse(les('shared/hva-er-nytt.json'));
const TEGNINGER = ['skjold-konto', 'bevegelse', 'vaer', 'invitasjon', 'familieplan'];

test('lista har 2–8 nyheter med unike id-er og alle feltene', () => {
  assert.ok(nyheter.length >= 2 && nyheter.length <= 8, `${nyheter.length} nyheter`);
  assert.equal(new Set(nyheter.map((n) => n.id)).size, nyheter.length, 'id-ene må være unike');
  for (const n of nyheter) {
    assert.match(n.id, /^[a-z0-9-]+$/, n.id);
    assert.match(n.versjon, /^\d+\.\d+\.\d+$/, `${n.id}: versjon`);
    assert.ok(n.tittel && n.tittel.length <= 40, `${n.id}: kort tittel`);
    assert.ok(n.tekst && n.tekst.length <= 220, `${n.id}: kort tekst`);
    assert.ok(TEGNINGER.includes(n.illustrasjon), `${n.id}: ukjent tegning ${n.illustrasjon}`);
    assert.ok(Array.isArray(n.apper) && n.apper.length && n.apper.every((a) => ['skjoldlab', 'kalender', 'huske'].includes(a)), `${n.id}: apper`);
    assert.ok(Array.isArray(n.plattformer) && n.plattformer.every((p) => ['web', 'ios', 'mac', 'android'].includes(p)), `${n.id}: plattformer`);
  }
});

test('versjonene finnes i endringsloggen', () => {
  const logg = les('CHANGELOG.md');
  for (const n of nyheter) assert.ok(logg.includes(`## [${n.versjon}]`), `${n.id}: ${n.versjon} mangler i CHANGELOG.md`);
});

test('hver app får minst to nyheter', () => {
  for (const app of ['skjoldlab', 'kalender']) assert.ok(nyheter.filter((n) => n.apper.includes(app)).length >= 2, app);
});

test('alle tegningene finnes på web, iOS og Android', () => {
  const filer = ['public/js/hva-er-nytt.js', 'apps/ios/Kalender/Sources/HvaErNyttArk.swift',
    'apps/android/app/src/main/java/no/kristo/finanshub/ui/HvaErNyttArk.kt', 'apps/android/kalender/src/main/java/no/kristo/kalender/ui/HvaErNyttArk.kt'];
  for (const f of filer) {
    const kode = les(f);
    for (const t of TEGNINGER) assert.ok(kode.includes(`"${t}"`) || kode.includes(`'${t}'`) || kode.includes(`${t}:`), `${f}: mangler tegningen ${t}`);
  }
});

test('klientene leser den felles lista', () => {
  assert.match(les('server/system/hva-er-nytt.js'), /shared', 'hva-er-nytt\.json'/);
  assert.match(les('apps/ios/project.yml'), /shared\/hva-er-nytt\.json/);
  assert.match(les('apps/android/felles/build.gradle.kts'), /shared\/hva-er-nytt\.json/);
});

test('serveren sender lista uten veiledningen', async () => {
  const { HVA_ER_NYTT } = await import('../server/system/hva-er-nytt.js');
  assert.deepEqual(HVA_ER_NYTT.nyheter.map((n) => n.id), nyheter.map((n) => n.id));
  assert.equal(HVA_ER_NYTT._slik, undefined);
});

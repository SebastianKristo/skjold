// Testene for katalogen til Skjold Torget: node --test butikk/katalog/test/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  byggFraTittel, kanGjenbrukes, kommer, lesBadging, lesSertifikat, oppforing, passer, sjekkApper, velgFil, velgUtgivelse,
} from '../lib.mjs';

const BUTIKK = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

test('Torget ber om begge tillatelsene for oppdatering uten ekstra trykk', () => {
  const manifest = readFileSync(join(BUTIKK, 'android', 'app', 'src', 'main', 'AndroidManifest.xml'), 'utf8');
  const tillatelser = [...manifest.matchAll(/<uses-permission\s+android:name="([^"]+)"/g)].map(m => m[1]);
  assert.ok(tillatelser.includes('android.permission.REQUEST_INSTALL_PACKAGES'));
  assert.ok(tillatelser.includes('android.permission.UPDATE_PACKAGES_WITHOUT_USER_ACTION'));
});

test('glob med *', () => {
  assert.ok(passer('app-v0.1.268', 'app-v*'));
  assert.ok(passer('skjold-android-app-v0.1.268.apk', 'skjold-android-app-v*.apk'));
  assert.ok(!passer('skjold-wear-app-v0.1.268.apk', 'skjold-android-app-v*.apk'));
  assert.ok(passer('SkjoldMedia.apk', 'SkjoldMedia.apk'));
  assert.ok(!passer('SkjoldMediaTV.apk', 'SkjoldMedia.apk'));
  // Punktum er ikke «hvilket som helst tegn».
  assert.ok(!passer('SkjoldMediaXapk', 'SkjoldMedia.apk'));
});

test('byggnummeret i tittelen', () => {
  assert.equal(byggFraTittel('Skjold Drive for Android (bygg 3654281)'), 3654281);
  assert.equal(byggFraTittel('Skjold-appen app-v0.1.268'), null);
  assert.equal(byggFraTittel(undefined), null);
});

test('aapt2 dump badging', () => {
  const tekst = [
    "package: name='no.kristo.skjold.drive' versionCode='3654281' versionName='1.0.3654281' platformBuildVersionName='15'",
    "sdkVersion:'26'",
    "application-label:'Skjold Drive'",
  ].join('\n');
  assert.deepEqual(lesBadging(tekst), {
    pakke: 'no.kristo.skjold.drive', versjonskode: 3654281, versjon: '1.0.3654281', navn: 'Skjold Drive',
  });
  assert.deepEqual(lesBadging(''), { pakke: null, versjonskode: null, versjon: null, navn: null });
});

test('sertifikatet fra apksigner (alle formene)', () => {
  const fp = 'ab'.repeat(32);
  assert.equal(lesSertifikat(`Signer #1 certificate SHA-256 digest: ${fp}\n`), fp);
  assert.equal(lesSertifikat(`Signer (minSdkVersion=33, maxSdkVersion=2147483647) certificate SHA-256 digest: ${fp.toUpperCase()}`), fp);
  assert.equal(lesSertifikat('ingenting'), null);
});

const utgivelser = [
  { tag_name: 'app-v0.1.267', draft: false, published_at: '2026-12-01T10:00:00Z', assets: [{ name: 'skjold-android-app-v0.1.267.apk' }] },
  { tag_name: 'app-v0.1.268', draft: false, published_at: '2026-12-05T10:00:00Z', assets: [{ name: 'skjold-android-app-v0.1.268.apk' }] },
  { tag_name: 'app-v0.1.269', draft: true, published_at: '2026-12-06T10:00:00Z', assets: [{ name: 'skjold-android-app-v0.1.269.apk' }] },
  { tag_name: 'app-v0.1.270', draft: false, published_at: '2026-12-07T10:00:00Z', assets: [{ name: 'skjold-ios.ipa' }] },
  { tag_name: 'skjold-v0.1.327', draft: false, published_at: '2026-12-08T10:00:00Z', assets: [] },
];

test('den nyeste utgivelsen med prefikset og en APK (ikke utkast)', () => {
  const app = { utgivelse: 'app-v*', fil: 'skjold-android-app-v*.apk' };
  const u = velgUtgivelse(utgivelser, app);
  assert.equal(u.tag_name, 'app-v0.1.268');
  assert.equal(velgFil(u, app).name, 'skjold-android-app-v0.1.268.apk');
  assert.equal(velgUtgivelse(utgivelser, { utgivelse: 'finnes-ikke', fil: '*' }), null);
});

test('gjenbruk bare når fila er nøyaktig den samme', () => {
  const fil = { id: 7, updated_at: '2026-12-05T10:00:00Z' };
  const forrige = { kilde: { id: 7, oppdatert: '2026-12-05T10:00:00Z' }, sha256: 'x', versjonskode: 1 };
  assert.ok(kanGjenbrukes(forrige, fil));
  assert.ok(!kanGjenbrukes(forrige, { ...fil, id: 8 }));
  assert.ok(!kanGjenbrukes(forrige, { ...fil, updated_at: '2026-12-06T10:00:00Z' }));
  assert.ok(!kanGjenbrukes(undefined, fil));
  assert.ok(!kanGjenbrukes({ ...forrige, sha256: null }, fil));
});

test('oppføringen har feltene appen leser', () => {
  const app = { id: 'drive', navn: 'Skjold Drive', pakke: 'no.kristo.skjold.drive', beskrivelse: 'Filer.' };
  const fil = { id: 1, name: 'SkjoldDrive.apk', size: 1234, updated_at: 't', browser_download_url: 'https://github.com/x/y/releases/download/drive-android-latest/SkjoldDrive.apk' };
  const o = oppforing(app, { utgivelse: { html_url: 'https://github.com/x' }, fil, info: { versjonskode: 5, versjon: '1.0.5', sha256: 'aa', sertifikat: 'bb' }, ikonUrl: 'i' });
  for (const f of ['id', 'navn', 'pakke', 'beskrivelse', 'ikon', 'apk', 'versjonskode', 'versjon', 'storrelse', 'sha256', 'sertifikat']) {
    assert.ok(o[f] !== undefined, f);
  }
  assert.equal(o.kommer, false);
  assert.equal(o.tv, false);
  assert.equal(kommer(app, 'i').kommer, true);
});

test('apper.json er i orden, og alle ikonene finnes', () => {
  const liste = JSON.parse(readFileSync(join(BUTIKK, 'apper.json'), 'utf8'));
  assert.deepEqual(sjekkApper(liste), []);
  for (const a of liste.apper) assert.ok(existsSync(join(BUTIKK, 'ikoner', a.ikon)), `mangler ikoner/${a.ikon}`);
  // Torget selv har det pakkenavnet appen bygges med.
  assert.equal(liste.apper.find((a) => a.selv).pakke, 'no.kristo.skjold.butikk');
});

test('sjekkApper finner feil', () => {
  const feil = sjekkApper({ apper: [
    { id: 'a', navn: 'A', pakke: 'no.a', beskrivelse: 'x', utgivelse: 'u', fil: 'f', ikon: 'i', selv: true },
    { id: 'a', navn: 'B', pakke: 'no.a', beskrivelse: 'x', utgivelse: 'u', fil: 'f' },
  ] });
  assert.ok(feil.some((f) => f.includes('id-en er brukt to ganger')));
  assert.ok(feil.some((f) => f.includes('pakkenavnet')));
  assert.ok(feil.some((f) => f.includes('«ikon»')));
});

test('pakkene i appens <queries> stemmer med apper.json', () => {
  const liste = JSON.parse(readFileSync(join(BUTIKK, 'apper.json'), 'utf8'));
  const manifest = readFileSync(join(BUTIKK, 'android', 'app', 'src', 'main', 'AndroidManifest.xml'), 'utf8');
  for (const a of liste.apper) {
    if (a.selv) continue;
    assert.ok(manifest.includes(`<package android:name="${a.pakke}" />`), `${a.pakke} mangler i <queries>`);
  }
});

import { historikk } from '../lib.mjs';
import { kandidater, endringslogg } from '../arkiv.mjs';

test('historikk bevarer ulike bygg av samme versjon uten å gjenbruke latest', () => {
  const ny = { pakke: 'no.app', versjonskode: 12, sertifikat: 'a', versjon: '1.0' };
  const gammel = { ...ny, versjonskode: 11, apk: 'latest', arkiv: 'fast', endringer: 'Nye bilder',
    historikk: [{ ...ny, versjonskode: 10, apk: 'eldre' }, { ...ny, versjonskode: 11, apk: 'duplikat' }] };
  const liste = historikk(ny, gammel);
  assert.deepEqual(liste.map(b => b.apk), ['fast', 'eldre']);
  assert.equal(liste[0].endringer, 'Nye bilder');
  assert.deepEqual(historikk(ny, { ...ny, arkiv: 'nå', historikk: liste }), liste);
  assert.deepEqual(historikk(ny, { ...gammel, sertifikat: 'b' }), []);
  assert.deepEqual(historikk(ny, { ...gammel, pakke: 'no.feil' }), []);
  assert.deepEqual(historikk(ny, { ...gammel, arkiv: null, historikk: liste.slice(1) }).map(b => b.apk), ['eldre']);
});

test('import utelukker utløpte, nyere og fremmede bygg', () => {
  const a = { name: 'Skjoldlab-android-2', created_at: '2026-12-01', workflow_run: { head_branch: 'main' } };
  const liste = [a, { ...a, expired: true }, { ...a, name: 'Skjoldlab-web-2' },
    { ...a, created_at: '2026-12-04' }, { ...a, workflow_run: { head_branch: 'test' } }];
  assert.deepEqual(kandidater(liste, { id: 'huske', oppdatert: '2026-12-02' }, 'SkjoldHuske.apk'), [a]);
});

test('endringsloggen følger referansen til bygget', () => {
  assert.equal(endringslogg({ body: 'Bygget fra a123456. Last ned.' }, 'a/b', sti => {
    assert.equal(sti, 'repos/a/b/commits/a123456');
    return { commit: { message: 'Bedre lyd (#123)\n\nMer tekst' } };
  }), 'Bedre lyd');
});

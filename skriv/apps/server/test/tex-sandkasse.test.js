// Tester for tex-sandkassen: lite miljø, egen bruker når serveren er root, og at hele prosessgruppen stoppes.
// Bruker et falskt «TeX-program» (et skall-skript), så testen trenger ikke TeX.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, mkdirSync, statSync, rmSync, chmodSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { texMiljø, sandkasseBruker, giTil, kjørTex } from '../src/tex-sandkasse.js';

test('TeX får ikke serverens hemmeligheter, og bare arbeidsmappen', () => {
  const env = texMiljø('/tmp/x', { PATH: '/usr/bin', LANG: 'nb_NO.UTF-8', TEXMFHOME: '/t', KOBLING_ADMIN_PASSWORD: 'hemmelig', SMTP_PASS: 'p', SKJOLD_CLOUD_KEY: 'skk_x', DUCKDNS_TOKEN: 'd', HOME: '/root' });
  assert.equal(env.KOBLING_ADMIN_PASSWORD, undefined);
  assert.equal(env.SMTP_PASS, undefined);
  assert.equal(env.SKJOLD_CLOUD_KEY, undefined);
  assert.equal(env.DUCKDNS_TOKEN, undefined);
  assert.equal(env.HOME, '/tmp/x');
  assert.equal(env.openin_any, 'p');
  assert.equal(env.openout_any, 'p');
  assert.equal(env.shell_escape, 'f');
  assert.equal(env.TEXMFHOME, '/t');
});

test('egen bruker bare som root, og kan slås av', () => {
  const root = process.getuid?.() === 0;
  assert.equal(!!sandkasseBruker({}), root);
  assert.equal(sandkasseBruker({ SKRIV_TEX_SANDKASSE: 'av' }), null);
});

test('programmet ser ikke hemmelighetene i miljøet', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'sandkasse-'));
  process.env.SKRIV_TEST_HEMMELIG = 'ikke-for-tex';
  try {
    const r = await kjørTex('sh', ['-c', 'echo "[$SKRIV_TEST_HEMMELIG] $openin_any $HOME"; id -u'], dir, 5000);
    assert.equal(r.code, 0);
    assert.match(r.out, new RegExp(`^\\[\\] p ${dir}\\n`));
  } finally { delete process.env.SKRIV_TEST_HEMMELIG; rmSync(dir, { recursive: true, force: true }) }
});

test('som root: egen uid, mappen gis til den, og den når ikke datamappen', { skip: process.getuid?.() !== 0 && 'krever root' }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'sandkasse-')), data = mkdtempSync(join(tmpdir(), 'data-'));
  try {
    mkdirSync(join(dir, 'kapitler'));
    writeFileSync(join(dir, 'kapitler', 'a.tex'), 'x');
    writeFileSync(join(data, 'kobling.db'), 'hemmelig');
    chmodSync(data, 0o700);
    const b = sandkasseBruker({});
    await giTil(dir, b);
    assert.equal(statSync(join(dir, 'kapitler')).uid, b.uid);
    const r = await kjørTex('sh', ['-c', `id -u; touch kapitler/a.aux && echo skrev; cat ${join(data, 'kobling.db')} || echo stengt`], dir, 5000, b);
    assert.match(r.out, new RegExp(`^${b.uid}\\nskrev\\n`));
    assert.match(r.out, /stengt/);
    assert.doesNotMatch(r.out, /hemmelig/);
  } finally { rmSync(dir, { recursive: true, force: true }); rmSync(data, { recursive: true, force: true }) }
});

test('ved tidsavbrudd stoppes også barneprosessene', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'sandkasse-'));
  try {
    const t0 = Date.now();
    // Barnet (sleep) ville holdt røret åpent i 30 s hvis bare skallet ble drept.
    const r = await kjørTex('sh', ['-c', 'sleep 30 & wait'], dir, 300);
    assert.notEqual(r.code, 0);
    assert.ok(Date.now() - t0 < 5000);
  } finally { rmSync(dir, { recursive: true, force: true }) }
});

test('kompileringskøen slipper inn høyst maks om gangen, i rekkefølge', async () => {
  const { kø } = await import('../src/compile.js');
  const k = kø(1), logg = [];
  await k.inn();
  const b = k.inn().then(() => logg.push('b')), c = k.inn().then(() => logg.push('c'));
  assert.equal(k.venter(), 2);
  k.ut(); await b; k.ut(); await c;
  assert.deepEqual(logg, ['b', 'c']);
  k.ut();
  assert.ok(k.tom());
});

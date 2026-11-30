import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync, existsSync, utimesSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { Lager, LagerFeil, deler } from '../src/lager.js';
import { vaskKode } from '../src/klient.js';

async function lag(o = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'lager-'));
  const rot = join(dir, 'disk');
  mkdirSync(rot);
  const L = new Lager({ rot, ...o });
  await L.init();
  return { L, rot, dir, slutt: () => rmSync(dir, { recursive: true, force: true }) };
}
const tekst = async (s) => { const b = []; for await (const c of s) b.push(c); return Buffer.concat(b).toString(); };
const feil = (status) => (e) => e instanceof LagerFeil && e.status === status;

test('stiene kan ikke gå ut av disken', async () => {
  const { L, dir, rot, slutt } = await lag();
  writeFileSync(join(dir, 'hemmelig.txt'), 'nei');
  assert.throws(() => deler('/../hemmelig.txt'), feil(400));
  assert.throws(() => deler('/.skjold-papirkurv/x'), feil(403));
  await assert.rejects(L.stat('/a/../../hemmelig.txt'), feil(400));
  symlinkSync(dir, join(rot, 'ut'));
  await assert.rejects(L.stat('/ut/hemmelig.txt'), feil(403));
  await assert.rejects(L.skrivFil('/ut/ny.txt', Readable.from(['x'])), feil(403));
  const l = await L.list('/');
  assert.deepEqual(l.entries.map((e) => e.name), [], 'lenken ut av disken vises ikke');
  slutt();
});

test('liste, lese med område og skjulte filer', async () => {
  const { L, rot, slutt } = await lag();
  mkdirSync(join(rot, 'Bilder'));
  writeFileSync(join(rot, 'Bilder', 'a.txt'), '0123456789');
  writeFileSync(join(rot, '.DS_Store'), '');
  mkdirSync(join(rot, '.skjold-papirkurv'));
  const l = await L.list('/');
  assert.deepEqual(l.entries.map((e) => [e.name, e.type]), [['Bilder', 'folder']]);
  const b = await L.list('/Bilder');
  assert.equal(b.entries[0].path, '/Bilder/a.txt');
  assert.equal(b.entries[0].size, 10);
  const r = await L.les('/Bilder/a.txt', 3, 4);
  assert.equal(r.size, 10);
  assert.equal(await tekst(r.stream), '3456');
  await assert.rejects(L.list('/Bilder/a.txt'), feil(400));
  await assert.rejects(L.stat('/finnes-ikke'), feil(404));
  slutt();
});

test('skriving i biter, konflikt og endringstid', async () => {
  const { L, rot, slutt } = await lag();
  const a = await L.skrivFil('/fil.bin', Readable.from([Buffer.from('hei ')]), { offset: 0, total: 8 });
  assert.deepEqual(a, { offset: 4, size: 8, done: false });
  await assert.rejects(L.skrivFil('/fil.bin', Readable.from([Buffer.from('x')]), { offset: 2, total: 8 }), (e) => e.status === 409 && e.ekstra.offset === 4);
  const b = await L.skrivFil('/fil.bin', Readable.from([Buffer.from('alle')]), { offset: 4, total: 8, mtime: 1_700_000_000_000 });
  assert.equal(b.done, true);
  assert.equal(b.entry.mtime, 1_700_000_000_000);
  assert.equal(readFileSync(join(rot, 'fil.bin'), 'utf8'), 'hei alle');
  const c = await L.skrivFil('/fil.bin', Readable.from(['ny']), { conflict: 'rename' });
  assert.equal(c.entry.name, 'fil (2).bin');
  const d = await L.skrivFil('/fil.bin', Readable.from(['erstattet']));
  assert.equal(d.entry.size, 9);
  assert.deepEqual(readdirSync(rot).sort(), ['fil (2).bin', 'fil.bin']);
  slutt();
});

test('mapper, flytting, papirkurv og søk', async () => {
  const { L, rot, slutt } = await lag({ papirkurvDager: 1 });
  await L.mkdir('/Arkiv');
  await assert.rejects(L.mkdir('/Arkiv'), feil(409));
  writeFileSync(join(rot, 'rapport.pdf'), 'pdf');
  const m = await L.move('/rapport.pdf', '/Arkiv/Rapport 2026.pdf');
  assert.equal(m.path, '/Arkiv/Rapport 2026.pdf');
  await assert.rejects(L.move('/Arkiv', '/Arkiv/inni'), feil(400));
  const s = await L.søk('rapport');
  assert.deepEqual(s.entries.map((e) => e.path), ['/Arkiv/Rapport 2026.pdf']);
  await L.slett('/Arkiv');
  assert.ok(!existsSync(join(rot, 'Arkiv')));
  const kurv = readdirSync(join(rot, '.skjold-papirkurv'));
  assert.equal(kurv.length, 1);
  assert.equal(await L.tømPapirkurv(Date.now()), 0);
  assert.equal(await L.tømPapirkurv(Date.now() + 2 * 86_400_000), 1);
  slutt();
});

test('skrivebeskyttet disk', async () => {
  const { L, slutt } = await lag({ lesebeskyttet: true });
  await assert.rejects(L.mkdir('/x'), feil(403));
  await assert.rejects(L.skrivFil('/x', Readable.from(['x'])), feil(403));
  assert.ok((await L.plass()).total_bytes > 0);
  slutt();
});

test('koblingskoden vaskes', () => {
  assert.equal(vaskKode(' abcd-efgh '), 'ABCDEFGH');
});

test('treet i sider gir alt nøyaktig én gang', async () => {
  const { L, rot, slutt } = await lag();
  for (const d of ['a', 'a/b', 'a/b/c', 'z', 'm']) mkdirSync(join(rot, d), { recursive: true });
  for (const f of ['a/1.txt', 'a/b/2.txt', 'a/b/c/3.txt', 'z/4.txt', 'm/5.txt', '6.txt']) writeFileSync(join(rot, f), f);
  mkdirSync(join(rot, '.skjold-papirkurv'));
  const alle = (await L.tre()).entries.map((e) => e[0]);
  assert.equal(alle.length, 11);
  for (const g of [1, 2, 3, 5]) {
    const sett = [];
    let etter = '';
    for (let i = 0; i < 50; i++) {
      const s = await L.tre({ etter, grense: g });
      sett.push(...s.entries.map((e) => e[0]));
      if (!s.neste) break;
      etter = s.neste;
    }
    assert.deepEqual(sett, alle, `sidestørrelse ${g}`);
  }
  assert.deepEqual((await L.tre()).entries.find((e) => e[0] === 'a/b/2.txt').slice(1, 3), ['f', 9]);
  slutt();
});

test('klienten følger aldri videresendinger (nøkkelen går bare til egen Drive)', async () => {
  const { Klient } = await import('../src/klient.js');
  const dir = mkdtempSync(join(tmpdir(), 'lager-redirect-'));
  const kall = [];
  const falsk = async (url, o = {}) => {
    kall.push({ url, redirect: o.redirect });
    return new Response(JSON.stringify({ disk_id: 'd', token: 'lgr_x', name: 'D' }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  const k = new Klient({ driveUrl: 'https://drive.eksempel.no', kode: 'ABCD-EFGH', configFil: join(dir, 'l.json'), lager: { plass: async () => ({}) }, versjon: '0', fetch: falsk, logg: () => undefined });
  await k.lesConfig();
  assert.equal(await k.kobleTil(), true);
  await k.svarJson({ id: 'j1' }, { ok: true });
  await k.hentKropp({ id: 'j2' }).catch(() => undefined);
  assert.ok(kall.length >= 3);
  for (const c of kall) {
    assert.equal(c.redirect, 'error', c.url);
    assert.ok(c.url.startsWith('https://drive.eksempel.no/'));
  }
  rmSync(dir, { recursive: true, force: true });
});

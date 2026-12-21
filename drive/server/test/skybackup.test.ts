import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { addUser, enc, makeApp, setupAdmin, type TestApp } from './helpers.js';
import { klargjør } from '../src/skybackup.js';

const sti = '/api/admin/skybackup';
let t: TestApp, dir: string, id: string, mappe: string;
const plan = () => ({ mål: 'proton' as const, aktiv: false, timer: 24, utvalg: [{ bruker: id, bilder: true, mapper: [mappe] }] });
beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'skybackup-'));
  t = await makeApp({ env: { SKYBACKUP_DIR: dir, SKYBACKUP_MAAL: 'proton', LAAST_KDF_N: '16384' } });
  id = (await setupAdmin(t)).user.id;
  for (const navn of ['Tur/Fjell.JPG', 'Tur/a.txt', 'Turer/annet.png', 'Tur/borte.png', 'Tur/Privat/b.jpg']) {
    expect((await t.put('/api/files/upload?path=' + enc('/' + navn), navn)).status).toBe(200);
  }
  await t.api('DELETE', '/api/files?path=/Tur/borte.png');
  expect((await t.api('POST', '/api/laast', { path: '/Tur/Privat', passord: 'langt-testpassord' })).status).toBe(200);
  mappe = (await t.api('GET', '/api/files/info?path=/Tur')).json.id;
});
afterEach(async () => { await t.stop(); rmSync(dir, { force: true, recursive: true }); });

it('krever administrator, eksplisitte mapper og aktivt mål', async () => {
  const annen = await addUser(t, 'ola');
  for (const url of [sti, sti + '/mapper/' + id]) expect((await t.api('GET', url, undefined, annen.token)).status).toBe(403);
  expect((await t.api('POST', sti + '/start', {}, annen.token)).status).toBe(403);
  expect((await t.api('PUT', sti, plan(), annen.token)).status).toBe(403);
  expect((await t.api('GET', sti)).json.plan.aktiv).toBe(false);
  expect((await t.api('GET', sti + '/mapper/' + id)).json.map((m: any) => m.path)).toEqual(['/Tur', '/Turer']);
  for (const p of [{ mål: 'google' }, { timer: 0 }, { utvalg: [] }, { utvalg: [{ ...plan().utvalg[0], bruker: annen.user.id }] },
    { utvalg: [{ ...plan().utvalg[0], mapper: [] }] }, { utvalg: [{ ...plan().utvalg[0], mapper: ['../'] }] }]) {
    expect((await t.api('PUT', sti, { ...plan(), ...p })).status).toBe(400);
  }
  expect((await t.api('PUT', sti, { ...plan(), aktiv: true })).status).toBe(400);
  expect((await t.api('POST', sti + '/pause', {})).json.plan.aktiv).toBe(false);
});

it('kopierer bare utvalget, med egne filtre per eier', async () => {
  const annen = await addUser(t, 'ola');
  await t.put('/api/files/upload?path=/hei.txt', 'ola', {}, annen.token);
  const p = plan();
  p.utvalg.push({ bruker: annen.user.id, bilder: false, mapper: ['root'] });
  expect(await klargjør(t.app.ctx, p, dir, new AbortController().signal)).toBe(2);
  expect(readFileSync(join(dir, 'kari/Tur/Fjell.JPG'), 'utf8')).toBe('Tur/Fjell.JPG');
  expect(readFileSync(join(dir, 'ola/hei.txt'), 'utf8')).toBe('ola');
});

it('stopper ved symlenker og ved bortfall av en valgt mappe', async () => {
  const bilde = join(t.dir, 'filer/kari/Tur/Fjell.JPG');
  rmSync(bilde);
  symlinkSync(join(t.dir, 'filer/kari/Tur/a.txt'), bilde);
  await expect(klargjør(t.app.ctx, plan(), dir, new AbortController().signal)).rejects.toThrow();
  await t.api('DELETE', '/api/files?path=/Tur');
  expect((await t.api('PUT', sti, plan())).status).toBe(400);
});

it.runIf(process.env.TEST_SKYBACKUP === '1')('gjenoppretter en slettet original via faktisk Restic og en lokal rclone-konto', async () => {
  const arkiv = join(dir, 'arkiv');
  mkdirSync(arkiv);
  const env = { PATH: process.env.PATH, HOME: dir, RCLONE_CONFIG: join(dir, 'rclone.conf'),
    RESTIC_REPOSITORY: 'rclone:proton:SkjoldDrive', RESTIC_PASSWORD_FILE: join(dir, 'proton.pass') };
  writeFileSync(env.RCLONE_CONFIG, '[proton]\ntype = alias\nremote = ' + arkiv + '\n');
  writeFileSync(env.RESTIC_PASSWORD_FILE, randomBytes(32).toString('hex'));
  const restic = (...args: string[]) => execFileSync('restic', args, { env, encoding: 'utf8' });
  restic('init');
  await t.api('PUT', sti, plan());
  expect((await t.api('POST', sti + '/start', {})).json.kjører).toBe(true);
  await vi.waitFor(async () => expect((await t.api('GET', sti)).json.kjører).toBe(false), { timeout: 30000 });
  const siste = (await t.api('GET', sti)).json.siste;
  expect(siste.feil).toBeUndefined();
  expect(siste.filer).toBe(1);
  expect(readdirSync(join(t.dir, 'filer/.skjold/tmp')).filter(n => n.startsWith('sky-'))).toEqual([]);
  await t.api('DELETE', '/api/files?path=/Tur/Fjell.JPG');
  restic('restore', 'latest', '--target', join(dir, 'tilbake'), '--verify');
  expect(readFileSync(join(dir, 'tilbake/kari/Tur/Fjell.JPG'), 'utf8')).toBe('Tur/Fjell.JPG');
  expect(existsSync(join(dir, 'tilbake/kari/Tur/a.txt'))).toBe(false);
}, 60000);

it('starter automatisk, følger intervallet og respekterer pause', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
  const a = await makeApp({ env: { BACKGROUND: 'true', SKYBACKUP_DIR: dir, SKYBACKUP_MAAL: 'google,onedrive' } });
  try {
    const bruker = (await setupAdmin(a)).user.id;
    const p = { mål: 'onedrive', aktiv: true, timer: 6, utvalg: [{ bruker, bilder: true, mapper: ['root'] }] };
    expect((await a.api('PUT', sti, p)).status).toBe(200);
    const status = async () => (await a.api('GET', sti)).json;
    await vi.advanceTimersByTimeAsync(60000);
    await vi.waitFor(async () => expect((await status()).siste?.filer).toBe(0));
    const tid = (await status()).siste.tid;
    await vi.advanceTimersByTimeAsync(5 * 3600000);
    expect((await status()).siste.tid).toBe(tid);
    await vi.advanceTimersByTimeAsync(3600000 + 60000);
    await vi.waitFor(async () => expect((await status()).siste.tid).toBeGreaterThan(tid));
    const pause = (await a.api('POST', sti + '/pause', {})).json;
    await vi.advanceTimersByTimeAsync(7 * 3600000);
    expect((await status()).siste.tid).toBe(pause.siste.tid);
  } finally {
    await a.stop();
    vi.useRealTimers();
  }
});
